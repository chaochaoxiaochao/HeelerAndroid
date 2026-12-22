// Exercise the production UI with a local demo and no remote bridge.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const assets = path.resolve(__dirname, "../../assets");
const output = process.argv[2] || path.resolve(__dirname, "../../../QA-0.2.4/settings");
fs.mkdirSync(output, { recursive: true });
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 394, height: 811 },
      locale: "zh-CN",
      isMobile: true,
      hasTouch: true,
      colorScheme: "dark",
    });
    p.setDefaultTimeout(3000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    await p.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin === "https://heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname))
        return r.fulfill({ path: path.join(assets, path.basename(u.pathname)) });
      errors.push(u.href);
      return r.abort();
    });
    const click = (name, scope = "main") =>
      p
        .locator(scope + ' button[aria-label="' + name + '"]')
        .first()
        .click();
    const snap = async (name) => {
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: path.join(output, name + ".png") });
      assert.equal(await p.evaluate(() => main.scrollWidth), await p.evaluate(() => main.clientWidth));
    };
    await p.goto("https://heeler.invalid/index.html");
    await click("试用演示");
    await click("设置", "nav");
    await snap("01-settings");
    assert.deepEqual(await p.evaluate(() => agentFields(hosts[0])), ["host", "diff", "group", "kind", "tab"]);
    await click("Agent 列表字段");
    await snap("02-hosts");
    await click("Studio Mac");
    await click("第 1 行右侧：主机");
    await click("移除", "#overlay");
    await click("第 1 行左侧：标签页");
    await click("移除", "#overlay");
    await click("添加到第 3 行左侧");
    await click("工作目录 directory", "#overlay");
    await snap("03-fields");
    assert.deepEqual(await p.evaluate(() => agentFields(hosts[0])), ["diff", "group", "cwd", "kind"]);
    assert.deepEqual(
      await p.evaluate(() => agentFields(hosts[1])),
      ["host", "diff", "group", "cwd", "terminal_title_stripped"],
    );
    await click("返回");
    await p.evaluate(() => back());
    await click("外观");
    await snap("04-appearance");
    assert.deepEqual(
      await p.evaluate(() => [themeName(), appearanceTheme(true), getComputedStyle($(".sSample")).fontSize]),
      ["Vesper", "Default", "15px"],
    );
    await click("增大终端字号");
    await click("增大对话字号");
    await p.locator("main .sGroup").nth(1).locator("button").first().click();
    await click("IBM Plex Mono", "#overlay");
    await click("深色模式");
    await snap("05-themes");
    await click("Solarized");
    await click("模式");
    await click("浅色", "#overlay");
    await snap("06-light");
    assert.deepEqual(await p.evaluate(() => [themeName(), appearanceTheme(false)]), ["Default", "Solarized"]);
    await click("模式");
    await click("跟随系统", "#overlay");
    assert.equal(await p.evaluate(() => themeName()), "Solarized");
    await p.emulateMedia({ colorScheme: "light" });
    await p.waitForFunction(() => themeName() === "Default");
    await click("返回");
    await click("语音输入");
    await click("系统语音识别");
    await click("返回");
    await click("通知");
    await click("运行时状态通知");
    await click("返回");
    await click("GitHub");
    assert.equal(await p.locator('nav button[aria-label="GitHub"]').count(), 1);
    await click("返回");
    await click("设置", "main");
    await click("GitHub");
    assert.equal(await p.locator('nav button[aria-label="GitHub"]').count(), 0);
    await click("用量");
    await click("显示用量标签");
    assert.equal(await p.locator('nav button[aria-label="用量"]').count(), 0);
    await click("用量");
    await click("显示用量标签");
    await p.reload();
    await click("试用演示");
    assert.deepEqual(
      await p.evaluate(() => [
        agentFields(hosts[0]),
        face(),
        +localStorage.size,
        localStorage.chatOffset,
        localStorage.notify,
        localStorage.voiceInput,
        themeName(),
        appearanceTheme(false),
      ]),
      [["diff", "group", "cwd", "kind"], "IBM Plex Mono", 9, "-1", "1", "1", "Default", "Solarized"],
    );
    await click("设置", "nav");
    await click("外观");
    await p.setViewportSize({ width: 320, height: 620 });
    await snap("07-compact");
    await p
      .locator('button[aria-label="恢复默认外观"]')
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await click("恢复默认外观");
    await click("恢复默认", "#overlay");
    assert.equal(await p.evaluate(() => themeName()), "Default");
    await click("返回");
    await click("Agent 列表字段");
    await click("Studio Mac");
    await click("恢复默认");
    assert.deepEqual(await p.evaluate(() => agentFields(hosts[0])), ["host", "diff", "group", "kind", "tab"]);
    await p.evaluate(() => {
      const h = hosts[0], agent = h.items.find(x => x.agent);
      agent.kind = "pi";
      agent.name = "Pi fixture";
      editAgentFields(h);
    });
    assert.ok(await p.evaluate(() => agentFields(hosts[0]).includes("kind")));
    await click("第 2 行左侧：Agent 名称");
    await click("移除", "#overlay");
    await click("Agent", "nav");
    await p.locator("#rows .row").first().waitFor();
    assert.ok(!(await p.locator("#rows .row").allInnerTexts()).some(text => text.includes("π")));
    console.log("PASS disabling Agent type removes the Pi prefix");
    assert.deepEqual(errors, []);
    console.log(
      "PASS settings, per-host fields, appearance, automatic mode, preferences, switches, Android back, compact screen, reload and reset",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
