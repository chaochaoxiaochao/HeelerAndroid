// Render the shipped assets offline, then exercise the same controls against a mock SSH bridge.
const { chromium } = require("playwright");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const path = require("node:path");
const output = path.resolve(process.argv[2] || "../QA-0.2.5/changes");
const assets = path.resolve(__dirname, "../../assets");
fs.mkdirSync(output, { recursive: true });
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] });
  const errors = [];
  try {
    const page = await browser.newPage({ hasTouch: true, isMobile: true, locale: "zh-CN" });
    page.setDefaultTimeout(4000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (r) => r.fulfill({ path: path.join(assets, path.basename(r.request().url())) }));
    await page.goto("https://heeler.invalid/index.html");
    const click = (label) => page.locator(".gitPage").getByRole("button", { name: label, exact: true }).click();
    const shot = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(output, name + ".png"), animations: "disabled" });
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".gitPage,.gitPage .card,.gitPage .cell,.gitPage pre,.gitPage .bar")]
        .filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className)), [], name);
    };
    await page.evaluate(() => startDemo());
    for (const [width, height] of [[320,640],[390,844],[440,956],[844,390],[820,1080]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => changes(all()[0]));
      const size = width + "x" + height;
      await shot(size + "-changes");
      assert.deepEqual(await page.locator(".gitLabel span").allTextContents(), ["3","3","3"]);
      assert.equal(await page.locator(".gitName .gitCounts").textContent(), "+163−1");
      assert.doesNotMatch(await page.locator(".gitList").innerText(), /−0/);
      await click("test/dead-letter.test.js");
      await page.locator(".gitDiff pre").waitFor();
      await click("返回列表");
      await click("src/retry.js");
      await shot(size + "-diff");
      assert.equal(await page.locator(".gitLine.added").count(), 4);
      assert.equal(await page.locator(".gitLine.removed").count(), 1);
      if (width >= 760) {
        assert.equal(await page.locator(".gitPair").count(), 4);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.locator(".gitPair").first().waitFor({state: "detached"});
        await page.setViewportSize({ width, height });
        await page.locator(".gitPair").first().waitFor();
        await click("统一");
        assert.equal(await page.locator(".gitPair").count(), 0);
      }
      await click("返回列表");
      await click("历史");
      await shot(size + "-history");
      await page.locator(".gitLatest").click();
      await click("返回列表");
      assert.equal(await page.locator(".gitPage .segment .on").textContent(), "历史");
      await click("关闭");
      console.log("PASS", size, "changes, diff, history, commit navigation");
    }
    await page.evaluate(() => diffSheet("empty.txt", "", dismiss));
    assert.equal(await page.locator(".gitDiff .segment").count(), 0);
    assert.match(await page.locator(".gitDiff").innerText(), /没有可显示的差异/);
    await click("返回列表");
    console.log("PASS empty diff and orientation change");
    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate(async () => {
      demo = false;
      window.commands = [];
      window.Android = { call(id, op, args) {
        const { cmd } = JSON.parse(args);
        window.commands.push(cmd);
        const cases = {
          "rev-parse": "/nested/repo name\n",
          "status --porcelain": "MM folder/a'b.txt\0 D image.bin\0?? new.txt\0",
          "branch --show-current": "very-long-branch-name-".repeat(5),
          "log -1": "ace1234\t12345\t<subject>" + "long".repeat(50),
          "--numstat -z --cached": "1\t0\tfolder/a'b.txt\0",
          "--numstat -z --": "3\t2\tfolder/a'b.txt\0-\t-\timage.bin\0",
          "--literal-pathspecs": "--- a/example\n+++ b/example\n@@ -5,2 +9,2 @@\n same\n-old\n+++new <tag>\n@@ -100 +150 @@\n-last\n+" + "x".repeat(160),
        };
        const key = Object.keys(cases).find((token) => cmd.includes(token));
        reply(id, cases[key] || "", null);
      }};
      await changes({ host: {id:"fake"}, cwd: "/nested/repo name/sub" });
    });
    await shot("mock-changes");
    assert.equal(await page.locator(".gitName .gitCounts").textContent(), "+4−2");
    assert.match(await page.locator(".gitList").innerText(), /二进制/);
    assert.equal(await page.locator(".gitSummary subject").count(), 0);
    await page.locator(".gitFile").first().click();
    await shot("mock-diff");
    assert.equal(await page.locator(".gitInfo .gitCounts").textContent(), "+2−2");
    assert.deepEqual(await page.locator(".added .gitGutter").allTextContents(), ["10","150"]);
    assert.match(await page.locator(".sheet pre").innerText(), /\+\+\+new <tag>/);
    assert.match(await page.evaluate(() => window.commands.at(-1)), /--cached -- 'folder\/a'\\''b.txt'/);
    assert.deepEqual(errors, []);
    console.log("PASS repository root, staged + unstaged, binary, escaping, hunk resets and counts");
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
