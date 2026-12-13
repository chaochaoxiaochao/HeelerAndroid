// Offline browser test. Use real rendering, scope changes and widget publication,
// replacing the SSH report reader and the native launcher with synthetic data.
"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");
const assets = path.resolve(__dirname, "../../assets");
const out = process.argv[2];
if (out) fs.mkdirSync(out, { recursive: true });

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-background-networking"],
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true, isMobile: true, locale: "zh-CN", timezoneId: "UTC",
    });
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.setDefaultTimeout(4500);
    await p.route("**/*", r => {
      const u = new URL(r.request().url());
      if (u.origin !== "https://heeler.invalid" || !/^\/[\w.-]+$/.test(u.pathname)) return r.abort();
      return r.fulfill({ path: path.join(assets, path.basename(u.pathname)) });
    });
    const click = (name, scope = "main") => p.locator(scope).getByRole("button", { name, exact: true }).click();
    const text = selector => p.locator(selector).innerText();
    const shot = async name => {
      if (out) await p.screenshot({ path: path.join(out, name + ".png"), animations: "disabled" });
      assert.deepEqual(await p.evaluate(() =>
        [...document.querySelectorAll("main,.card,.cell,.sheet,.bar,.segment")]
          .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className)), []);
    };
    await p.goto("https://heeler.invalid/index.html");
    await p.evaluate(() => {
      inventory = async () => {};
      hosts = ["Mac", "Linux", "Offline", "Broken"].map(id => ({
        id, name: id, items: [], online: id !== "Offline",
      }));
      hosts.push(hosts[0]); // duplicate discovery, same persistent host id
      window.widgets = [];
      window.reads = [];
      window.Android = {
        call(n, op, raw) {
          if (op === "usageWidget") widgets.push(JSON.parse(raw));
          queueMicrotask(() => reply(n, true));
        },
      };
      window.late = true;
      usageReport = async h => {
        reads.push(h.id);
        if (h.id === "Broken") throw Error("<img src=x>");
        if (h.id === "Linux" && late) await new Promise(resolve => { window.finish = resolve; });
        const mac = h.id === "Mac", value = mac ? 2 : 5;
        const row = n => {
          const part = { estimatedCostUSD: n, totalTokens: n * 10 };
          return {
            tokens: { total: n * 10 }, estimatedCostUSD: n, unpricedTokens: 1,
            models: [{ model: "shared-model", ...part }], directories: [{ path: "~/src", ...part }],
          };
        };
        const limits = (a, b) => ({ windows: [
          { id: "sevenDay", usedPercent: a }, { id: "fiveHour", usedPercent: b },
        ] });
        const totals = { today: row(value), last7Days: row(value * 2), last30Days: row(value * 3) };
        const today = usageToday(), before = dayString(new Date(Date.parse(today) - 86400000));
        const daily = [{ date: today, ...row(value) }, { date: before, ...row(value) }];
        const tokenUsage = { totals, daily: mac ? daily : daily.reverse() };
        return [{
          program: mac ? "codex" : "Codex", tokenUsage,
          usageLimits: mac ? limits(40, 60) : limits(70, 8),
          accounts: mac ? [
            { name: "Work", isDefault: true, tokenUsage },
            { name: "Home", usageLimits: limits(90, 2) },
          ] : [],
        }];
      };
      go(3);
    });
    assert.equal(await text("main .bar .words"), "所有主机");
    assert.equal(await text(".metric"), "$6.00");
    assert.match(await text("#content [role=status]"), /Linux.*正在读取/);
    await p.evaluate(() => { late = false; finish(); });
    await p.waitForFunction(() => document.querySelector(".metric")?.innerText === "$21.00");
    assert.deepEqual(await p.evaluate(() => reads), ["Mac", "Linux", "Broken"]);
    assert.match(await text("#content [role=status]"), /Offline.*已离线[\s\S]*Broken.*读取失败/);
    assert.equal(await p.locator("main img").count(), 0);
    assert.equal(await p.locator(".usage-line").count(), 1);
    assert.match(await text(".usage-summary"), /2 台主机.*210 tokens/);
    assert.deepEqual(await p.locator(".limit .mark").allTextContents(), ["90%", "70%", "60%"]);
    assert.match(await p.locator(".limit").first().innerText(), /Mac[\s\S]*Home/);
    await shot("01-all");
    await click("详情");
    assert.equal(await p.locator(".sheet .cell").count(), 6);
    assert.match(await text(".sheet"), /Work[\s\S]*Mac[\s\S]*Home[\s\S]*Linux/);
    await shot("02-limits");
    await click("关闭", "#overlay");
    await click("今天");
    assert.equal(await text(".metric"), "$7.00");
    await click("7 天");
    assert.equal(await text(".metric"), "$14.00");
    await click("Tokens");
    assert.match(await text(".metric"), /140 tokens/);
    await p.locator("button.today").click();
    const cells = p.locator(".sheet .cell");
    assert.equal(await cells.filter({ hasText: "shared-model" }).count(), 1);
    assert.match(await cells.filter({ hasText: "shared-model" }).innerText(), /70/);
    assert.equal(await cells.filter({ hasText: "~/src" }).count(), 2);
    await shot("03-day");
    await click("关闭", "#overlay");
    await click("预估费用");
    await click("所有主机");
    assert.equal(await p.locator(".sheet button:disabled").count(), 2);
    assert.match(await text(".sheet"), /Mac[\s\S]*\$6\.00[\s\S]*Linux[\s\S]*\$15\.00/);
    await shot("04-picker");
    await click("关闭", "#overlay");
    assert.deepEqual(await p.evaluate(() => widgets), []);
    console.log("PASS unique hosts, dates, totals, limits per account, directory ownership, offline and failed hosts");
    await p.evaluate(() => {
      hosts[1].report[0].tokenUsage.daily = [{ date: "2024-02-29", tokens: { total: 1 } }];
      hosts[2].online = false;
      usage();
    });
    assert.equal(await text(".metric"), "$4.00");
    assert.match(await text("#content [role=status]"), /Linux.*2024-02-29.*未计入/);
    await p.evaluate(() => {
      late = true;
      window.readAll = usage(true);
    });
    await click("Mac");
    assert.equal(await text("main .bar .words"), "Mac");
    await p.evaluate(async () => { late = false; finish(); await readAll; });
    assert.equal(await text(".metric"), "$4.00");
    assert.deepEqual(await p.evaluate(() => widgets.map(w => [w.id, w.cost, w.tokens])), [["Mac", 2, 20]]);
    await click("Mac");
    await click("所有主机", "#overlay");
    await p.evaluate(() => { hosts[1].online = false; refreshUsage(); });
    assert.match(await text("#content [role=status]"), /Linux.*已离线/);
    await p.evaluate(() => { hosts[1].online = true; refreshUsage(); });
    await p.waitForFunction(() => document.querySelector(".metric")?.innerText === "$14.00");
    assert.equal(await p.evaluate(() => widgets.length), 1);
    assert.deepEqual(errors, []);
    console.log("PASS incompatible dates, late responses, reconnection and single-host widget isolation");
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
