// Offline regression for the native assets, including an out-of-order plugin report.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");
const assets = path.resolve(__dirname, "../../assets");
const out = path.resolve(process.argv[2] || path.join(assets, "../../QA-0.2.5/usage"));
fs.mkdirSync(out, { recursive: true });

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const errors = [];
    const p = await browser.newPage({
      viewport: { width: 440, height: 956 },
      hasTouch: true,
      isMobile: true,
      locale: "zh-CN",
    });
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(3500);
    await p.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin !== "https://heeler.invalid" || !/^\/[\w.-]+$/.test(u.pathname)) return r.abort();
      return r.fulfill({ path: path.join(assets, path.basename(u.pathname)) });
    });
    const click = (name) => p.getByRole("button", { name, exact: true }).first().click();
    const shot = async (name) => {
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: path.join(out, name + ".png"), animations: "disabled" });
      const overflow = await p.evaluate(() =>
        [...document.querySelectorAll("main,.card,.sheet,.cell,.segment,.week,.usage-switch,.bar")]
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.className),
      );
      assert.deepEqual(overflow, [], name);
    };
    await p.goto("https://heeler.invalid/index.html");
    await click("试用演示");
    await click("用量");
    for (const [width, height] of [
      [440, 956],
      [402, 812],
      [390, 844],
      [320, 640],
      [844, 390],
      [820, 1080],
    ]) {
      await p.setViewportSize({ width, height });
      await shot(width + "x" + height);
      assert.equal(await p.locator(".metric").innerText(), "$15,466.07");
      assert.equal(await p.locator(".week button").count(), 30);
      assert.equal(await p.locator(".usage-area").count(), 3);
      assert.equal(await p.locator(".usage-line").count(), 3);
      if (width === 440 || width === 402) {
        // The Android WebView begins below the status bar. Compare logical
        // content positions to iPhone 17 after removing its 62 pt top inset.
        for (const [selector, y, height] of [
          ["main > h1", 56, 40.67],
          [".usage-switch", 126.33, 32],
          [".usage-summary", 158.33, 117],
          [".usage-chips", 349.33, 56],
          [".chart", 417.33, 229],
          [".calendar", 662.33],
        ]) {
          const box = await p.locator(selector).boundingBox();
          console.log(selector, box);
          assert.ok(Math.abs(box.y - y) < 1, selector + " top");
          if (height) assert.ok(Math.abs(box.height - height) < 1, selector + " height");
        }
        assert.equal((await p.locator(".usage-plot").boundingBox()).height, 150);
      }
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await click("详情");
    await click("关闭");
    await click("Tokens");
    await click("7 天");
    const plot = p.locator(".usage-plot");
    const range = await p.locator(".metric").innerText();
    const rect = await plot.boundingBox();
    await p.mouse.move(rect.x + 1, rect.y + 55);
    await p.mouse.down();
    const first = await p.locator(".chart-value").innerText();
    await p.mouse.move(rect.x + rect.width - 1, rect.y + 55, { steps: 5 });
    await p.mouse.up();
    assert.notEqual(await p.locator(".chart-value").innerText(), first);
    assert.ok(
      (await p.locator(".chart-value").innerText()).startsWith(
        await p.locator("button.today").getAttribute("aria-label"),
      ),
    );
    assert.match(await p.locator(".chart-value").innerText(), /^\d{4}-\d\d-\d\d/);
    assert.equal(await p.locator("#cursor circle").count(), 3);
    const [day, amount] = (await p.locator(".chart-value").innerText()).split(" · ");
    assert.ok((await p.locator(".usage-summary").innerText()).includes(day));
    assert.ok((await p.locator(".metric").innerText()).includes(amount));
    await shot("reading");
    await p.locator(".chart-value").click();
    assert.match(await p.locator(".sheet").innerText(), /工作目录/);
    await click("关闭");
    await click("清除单日选择");
    assert.equal(await p.locator(".metric").innerText(), range);
    assert.equal(await p.locator("#cursor").getAttribute("visibility"), "hidden");
    await p.locator("button.today").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot("calendar");
    await p.locator("button.today").click();
    assert.match(await p.locator(".sheet").innerText(), /模型/);
    await click("关闭");
    await click("预估费用");
    await click("30 天");
    await p.locator("main .bar .words").click();
    await p.locator('.sheet button:has-text("Build Server")').click();
    assert.equal(await p.locator(".metric").innerText(), "$4,659.29");
    await p.setViewportSize({ width: 320, height: 640 });
    await p.evaluate((programs) => {
      const h = usageHost();
      h.name = "A long host name ".repeat(8);
      h.report = validateUsage(programs.reverse());
      go(3);
    }, require("../usage-fixture.cjs").programs);
    await shot("plugin");
    assert.equal(await p.locator(".week button").count(), 30);
    assert.equal(await p.locator(".calendar .today").count(), 0);
    assert.match(await p.locator("#content [role=status]").innerText(), /2024-02-29/);
    await click("今天");
    assert.match(await p.locator(".usage-summary").innerText(), /2024-02-29/);
    assert.doesNotMatch(await p.locator(".usage-summary").innerText(), /今天/);
    await click("30 天");
    await p.evaluate(() => {
      const h = usageHost();
      const mk = (program, amount, usedPercent, expired) => {
        const total = { tokens: { total: amount }, estimatedCostUSD: amount };
        return {
          program,
          tokenUsage: { daily: [{ date: "2024-02-29", ...total }], totals: { last30Days: total } },
          usageLimits: {
            windows: [{ id: "sevenDay", usedPercent, resetsAt: expired ? "2020-01-01" : null }],
          },
        };
      };
      h.report = validateUsage([
        mk("codex", 600, 91, false),
        mk("claude", 600, 78, false),
        mk("<img src=x>".repeat(15), 0, 100, true),
      ]);
      go(3);
    });
    await shot("stacked");
    assert.ok((await p.locator(".week .blank").count()) >= 29);
    assert.equal(await p.locator(".usage-chips .limit").count(), 2);
    assert.equal(await p.locator(".chart img").count(), 0);
    assert.equal(await p.locator(".usage-line").first().getAttribute("stroke"), "#8e8e93");
    assert.equal(await p.locator(".usage-line").last().getAttribute("stroke"), "#f2f2f7");
    assert.ok(
      Math.abs(
        (await p
          .locator("#cursor circle")
          .last()
          .evaluate((el) => Number(el.dataset.y.split(",").pop()))) - 52.8,
      ) < 0.01,
    );
    const chartBox = await p.locator(".usage-plot").boundingBox();
    const firstY = await p
      .locator(".usage-line")
      .last()
      .evaluate((el) => el.getPointAtLength(0).matrixTransform(el.getScreenCTM()).y);
    assert.ok(Math.abs(firstY - chartBox.y - 132) < 0.5, "curve on baseline");
    assert.deepEqual(errors, []);
    console.log(
      "PASS · usage layout, controls, per-day selection, historical dates, stacked totals and expired limits",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
