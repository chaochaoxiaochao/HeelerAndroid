// Run with SKILLS_QA set to save the mobile views. All hosts are local fixtures.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const out = process.env.SKILLS_QA;
const assets = path.resolve(__dirname, "../../assets");

(async () => {
  if (out) fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "zh-CN",
    });
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route("https://heeler.invalid/*", r =>
      r.fulfill({ path: path.join(assets, path.basename(r.request().url())) }));
    await page.goto("https://heeler.invalid/index.html");
    const tap = name => page.getByRole("button", { name, exact: true }).first().tap();
    const open = async (name, first = false) => {
      await page.locator("#rows .row").filter({ hasText: name }).first().tap();
      if (first) await tap("对话");
      await page.locator("#screen.chat").waitFor();
    };
    const draft = page.locator("#draft"), menu = page.locator("#commandMenu");
    const rows = menu.locator(".commandRow");
    const shot = async name => {
      if (out) await page.screenshot({ path: path.join(out, name + ".png") });
    };
    await tap("试用演示");
    await open("Payments API", true);
    const count = await page.evaluate(() => current.messages.length);
    await draft.fill("/better");
    await rows.first().waitFor();
    assert.deepEqual(await rows.locator("span").allTextContents(),
      ["/better-accessibility", "/better-colors", "/better-interface", "/better-layout"]);
    for (const [width,height] of [[390,844], [440,553], [320,440], [844,390]]) {
      await page.setViewportSize({ width,height });
      await page.evaluate(() => document.fonts.ready);
      const area = await menu.boundingBox();
      const input = await draft.boundingBox();
      assert.ok(area.y >= 0 && area.y + area.height <= input.y + 1 && input.y + input.height < height);
      assert.ok(await menu.locator(".commandRows").evaluate(e =>
        e.clientHeight <= 176 && e.scrollWidth === e.clientWidth && e.scrollHeight > e.clientHeight));
      await shot(width + "-" + height + "-skills");
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await draft.fill("/BETTER-c");
    assert.equal(await rows.count(), 1);
    await tap("/better-colors");
    assert.equal(await draft.inputValue(), "/better-colors ");
    assert.ok(await draft.evaluate(d => d === document.activeElement && d.selectionStart === d.value.length));
    assert.ok(await menu.isHidden());
    assert.equal(await page.evaluate(() => current.messages.length), count);
    await shot("completed");
    console.log("PASS four viewports, prefix filtering, completion retains focus without sending");

    await draft.fill("/bet");
    await tap("收起建议");
    await draft.fill("/better");
    assert.ok(await menu.isHidden());
    for (const text of ["", "/not-found", "path/review", "/review/", "/review ", "text /re"]) {
      await draft.fill(text);
      assert.ok(await menu.isHidden());
    }
    await draft.fill("/re");
    assert.deepEqual(await rows.locator("span").allTextContents(), ["/resume", "/review"]);
    await tap("/review");
    assert.equal(await draft.inputValue(), "/review ");
    await draft.fill("");
    await tap("工具"); await tap("Skills"); await tap("review");
    assert.equal(await draft.inputValue(), "/review ");
    await tap("返回");
    await open("Notifications");
    await draft.fill("请查看 $rev");
    await tap("$review");
    assert.equal(await draft.inputValue(), "请查看 $review ");
    console.log("PASS dismissal resets on new token, /resume coexistence, explicit picker, Codex prefix");

    // Run the exact read-only SSH script against an isolated skill tree.
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "heeler-skills-"));
    try {
      const fixture = (dir, summary) => {
        const dest = path.join(root, dir);
        fs.mkdirSync(dest, { recursive: true });
        fs.writeFileSync(path.join(dest, "SKILL.md"), "---\ndescription: " + summary + "\n---\nBODY\n");
      };
      fixture("project/.agents/skills/example", '"<b>Local summary</b>"');
      fixture(".claude/skills/example", "Duplicate");
      fixture(".agents/skills/second", ">-\n  Folded summary");
      const cmd = await page.evaluate(async root => {
        window.Android = { call(id, op, payload) {
          window.skillCmd = JSON.parse(payload).cmd;
          reply(id, "");
        } };
        demo = false;
        const pending = skillCatalog({ host: current.host, cwd: root + "/project" });
        demo = true;
        await pending;
        return window.skillCmd;
      }, root);
      const output = execFileSync("/bin/sh", ["-c", cmd], { env: { PATH: "/usr/bin:/bin", HOME: root }, encoding: "utf8" });
      assert.ok(!output.includes("BODY"));
      const catalog = await page.evaluate(async output => {
        window.Android.call = id => reply(id, output);
        demo = false;
        const list = await skillCatalog(current);
        demo = true;
        return list;
      }, output);
      assert.deepEqual(catalog, [["example", "<b>Local summary</b>"], ["second", "Folded summary"]]);
      console.log("PASS local SKILL.md script, duplicate precedence and metadata only");
      await tap("返回");
      await open("Inventory");
      await page.evaluate(() => {
        window.requests = [];
        window.Android.call = (id, op) => { if (op === "exec") window.requests.push(id); };
        demo = false;
      });
      await draft.fill("/exam");
      await draft.fill("/sec");
      assert.equal(await page.evaluate(() => window.requests.length), 1);
      await page.evaluate(output => {
        demo = true;
        reply(window.requests[0], output);
      }, output);
      assert.deepEqual(await rows.locator("span").allTextContents(), ["/second"]);
      await draft.fill("/exam");
      assert.equal(await rows.locator("small").innerText(), "<b>Local summary</b>");
      assert.equal(await rows.locator("b").count(), 0);
      await tap("返回"); await open("Auth Service");
      await page.evaluate(() => { demo = false; });
      await draft.fill("/exam");
      await page.evaluate(() => { demo = true; });
      await tap("返回"); await open("Release CLI");
      await draft.fill("/bet");
      await page.evaluate(output => reply(window.requests[1], output), output);
      assert.equal(await rows.count(), 4);
      assert.equal(await draft.inputValue(), "/bet");
      console.log("PASS one remote lookup, latest filter, escaped summary and stale pane isolation");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
