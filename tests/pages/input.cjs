/** Mobile web content regression. Runs against the local APK assets without a remote bridge. */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const dir = path.resolve(__dirname, "../../assets");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
    });
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    await p.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin === "https://heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname))
        return r.fulfill({ path: path.join(dir, path.basename(u.pathname)) });
      errors.push(u.href);
      return r.abort();
    });
    const click = (name, root = p) => root.getByRole("button", { name, exact: true }).first().click();
    const openAgent = () => p.locator("#rows button.row").first().tap();
    const checkDirect = async (message) => {
      assert.ok(await p.evaluate(() =>
        current.agent && mode === "terminal" && directMode && !softOpen && !more &&
        !!document.querySelector("main.agent-term .xterm-screen") && !document.querySelector("#draft") &&
        !terminal.options.disableStdin && !document.querySelector(".xterm-helper-textarea").readOnly
      ), message);
      assert.ok(await p.getByRole("button", { name: "显示输入框", exact: true }).isVisible());
      console.log("PASS", message);
    };
    await p.goto("https://heeler.invalid/index.html");
    await p.evaluate(()=>localStorage.agentInput = "composer");
    await click("试用演示");
    await openAgent();
    await checkDirect("Agent row opens the live terminal ready for direct input with the keyboard closed");
    await p.getByRole("button", { name: "显示键盘", exact: true }).tap();
    assert.ok(await p.evaluate(() => softOpen && directMode &&
      document.activeElement.matches(".xterm-helper-textarea") && !$("#draft")));
    await p.keyboard.type("hello");
    await p.keyboard.insertText("你好");
    await p.waitForFunction(() => {
      const b = terminal.buffer.active;
      return b.getLine(b.baseY + b.cursorY).translateToString(true).endsWith("❯ hello你好");
    });
    await p.locator(".chip").nth(1).tap();
    assert.ok(await p.evaluate(() => softOpen && directMode &&
      document.activeElement.matches(".xterm-helper-textarea")));
    await p.locator(".chip").first().tap();
    await click("收起键盘");
    console.log("PASS Keyboard button sends Latin and Chinese text directly, chip switching keeps direct focus");
    await click("对话");
    assert.ok(await p.locator("#screen.chat").isVisible());
    assert.equal(await p.locator("#screen").evaluate((e) => getComputedStyle(e).fontSize), "15px");
    const initial = "先看这处改动\n确认再提交";
    await p.fill("#draft", initial);
    await click("实时终端");
    await checkDirect("Returning from Chat restores direct input without sending the draft");
    await click("显示输入框");
    assert.equal(await p.inputValue("#draft"), initial);
    assert.deepEqual(await p.evaluate(() => [themeName(), face(), terminal.options.fontSize]), [
      "Default",
      "JetBrains Mono",
      8 * 4 / 3,
    ]);
    assert.ok(await p.evaluate(async () => (await document.fonts.load('8pt "JetBrains Mono"')).length));
    console.log(
      "PASS Chat uses 15px, terminal uses Default and JetBrains Mono 8pt, draft follows Chat to terminal",
    );
    await click("工具");
    await click("先编辑再发送");
    assert.equal(await p.inputValue("#termText"), initial);
    await p.setViewportSize({ width: 390, height: 440 });
    await p.fill("#termText", initial + "🙂");
    assert.equal(await p.textContent("#charCount"), "2 行，" + [...(initial + "🙂")].length + " 个字符");
    await p.locator(".editSheet").evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    for (const el of ["#termText", ".confirmEdit", ".cancelEdit", "#append-return"]) {
      const b = await p.locator(el).boundingBox();
      assert.ok(b.y >= 0 && b.y + b.height <= 440, el);
    }
    await click("关闭");
    assert.equal(await p.inputValue("#draft"), initial + "🙂");
    await p.evaluate(() => composeTerminal(current, "clipboard", true));
    assert.equal(await p.inputValue("#termText"), "clipboard");
    assert.equal(await p.isChecked("#append-return"), false);
    await click("关闭");
    assert.equal(await p.inputValue("#draft"), initial + "🙂");
    await p.setViewportSize({ width: 390, height: 844 });
    console.log(
      "PASS Reduced viewport, multiline + Unicode count, cancel and clipboard review preserve local draft",
    );
    await click("返回");
    await openAgent();
    assert.ok(await p.evaluate(() => !directMode && mode === "terminal" && !softOpen && terminal.options.disableStdin));
    console.log("PASS Reopening an Agent remembers the pen without opening the keyboard");
    await click("对话");
    await click("返回");
    await openAgent();
    assert.ok(await p.locator("#screen.chat").isVisible());
    await click("实时终端");
    assert.equal(await p.inputValue("#draft"), initial + "🙂");
    console.log("PASS Chat preference and terminal composer are independent");
    await click("显示键盘");
    await click("终端键盘");
    await p.locator("#draft").tap();
    assert.ok(await p.evaluate(() => softOpen && !more && document.activeElement.id === "draft" && !$("#keyDock").offsetHeight));
    console.log("PASS Tapping draft dismisses custom panel before entering system input");
    await click("直接输入");
    await click("终端键盘");
    const dock = p.locator("#keyDock");
    assert.ok(
      await p.evaluate(
        () =>
          document.querySelector('.quickScroll [aria-label="⌫"]').getBoundingClientRect().right <=
          document.querySelector(".quickFixed").getBoundingClientRect().left,
      ),
    );
    await click("⇧", dock);
    await click("!", dock);
    assert.equal(await dock.locator(".pressed").count(), 0);
    await p.waitForFunction(() =>
      terminal.buffer.active
        .getLine(terminal.buffer.active.baseY + terminal.buffer.active.cursorY)
        .translateToString(true)
        .endsWith("!"),
    );
    await click("Fn", dock);
    assert.ok(await dock.getByRole("button", { name: "F12", exact: true }).isVisible());
    await click("收起键盘");
    await click("更多按键");
    await click("终端外观");
    await p.selectOption("#fontFace", "IBM Plex Mono");
    await p.fill("#size", "13");
    await click("完成");
    await p.waitForFunction(
      () => terminal.options.fontFamily.includes("IBM Plex Mono") && terminal.options.fontSize === 13 * 4 / 3,
    );
    // Simulate a user upgrading from a version that persisted the composer preference.
    await p.evaluate(() => { localStorage.agentInput = "composer"; });
    await p.reload();
    await click("试用演示");
    await openAgent();
    await checkDirect("Legacy composer preference cannot override direct entry after reload");
    assert.deepEqual(await p.evaluate(() => [directMode, face(), terminal.options.fontSize]), [
      true,
      "IBM Plex Mono",
      13 * 4 / 3,
    ]);
    assert.ok(await p.evaluate(async () => (await document.fonts.load('13pt "IBM Plex Mono"')).length));
    console.log(
      "PASS Backspace visible at 390px, Shift + 1 emits ! once, Fn, reload retains direct mode and font",
    );
    await click("返回");
    for (const kind of await p.evaluate(() => [...markNames])) {
      assert.ok(fs.existsSync(path.join(dir, kind + ".svg")));
      assert.ok((await p.evaluate((kind) => mark({ kind }), kind)).includes(kind + ".svg"));
    }
    assert.ok(!(await p.evaluate(() => mark({ kind: "unknown" }))).includes(".svg"));
    console.log("PASS Agent icon selection and asset presence, neutral fallback for unknown kinds");
    for (const order of [
      ["tmux", "core"],
      ["core", "tmux"],
    ]) {
      await p.evaluate((order) => {
        const h = {
          id: "local",
          name: "Loop",
          home: "/home",
          online: true,
          backends: ["Tmux", "Herdr Core"],
        };
        h.items = order.map((backend) => ({
          host: h,
          name: "shell-" + backend,
          agent: false,
          key: backend,
          cwd: "/tmp/" + backend,
          backend,
          group: "dev",
          workspace: "id-" + backend,
        }));
        hosts = [h];
        filter = "";
        byHost = false;
        go(1);
      }, order);
      assert.equal(await p.locator("#content .group").count(), 2);
      for (const backend of order) {
        const card = p.locator("#content .card").filter({ hasText: "shell-" + backend });
        await click("新建终端", card);
        assert.equal(await p.inputValue("#backend"), backend === "tmux" ? "Tmux" : "Herdr Core");
        assert.equal(await p.inputValue("#cwd"), "/tmp/" + backend);
        await click("关闭");
      }
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS Same-named tmux/Core workspaces in both orders select the correct backend and directory in the create form",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
