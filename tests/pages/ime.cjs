/** Mobile layout and composition-event regression for local APK assets.
 * No physical keyboard, Android system IME or remote host is involved. */
const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const output = process.env.IME_QA;
const assets = path.join(__dirname, "../../assets");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      locale: "zh-CN",
    });
    p.setDefaultTimeout(4000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin === "https://heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname))
        return r.fulfill({ path: path.join(assets, path.basename(u.pathname)) });
      errors.push(u.href);
      return r.abort();
    });
    const click = (name, root = p) => root.getByRole("button", { name, exact: true }).first().click();
    const shot = async (name) => {
      if (output) {
        fs.mkdirSync(output, { recursive: true });
        await p.screenshot({ path: path.join(output, name + ".png"), animations: "disabled" });
      }
    };
    const check = (success, message) => {
      console.log(success ? "PASS" : "FAIL", message);
      if (!success) errors.push(message);
    };
    await p.goto("https://heeler.invalid/index.html");
    await click("试用演示");
    await p.locator("#rows button.row").first().click();
    await click("对话");
    await p.fill("#draft", "输入中文");
    await p.dispatchEvent("#draft", "compositionstart");
    await p.keyboard.press("Control+Enter");
    check(
      (await p.locator(".send").isDisabled()) && (await p.inputValue("#draft")) === "输入中文",
      "IME composition blocks Ctrl+Enter and send",
    );
    await p.evaluate(() => {
      window.oldDraft = document.querySelector("#draft");
    });
    await p.locator(".chip").nth(1).click();
    await p.fill("#draft", "B");
    await p.evaluate(() => {
      window.oldDraft.value = "late";
      window.oldDraft.dispatchEvent(new Event("input"));
      window.oldDraft.dispatchEvent(new Event("compositionend"));
    });
    check(
      (await p.inputValue("#draft")) === "B" && !(await p.locator(".send").isDisabled()),
      "Detached IME events do not change the new editor",
    );
    await p.locator(".chip").first().click();
    check(
      (await p.inputValue("#draft")) === "输入中文",
      "Late composition events cannot overwrite previous pane draft",
    );
    await click("实时终端");
    await click("显示输入框");
    await click("工具");
    await click("先编辑再发送");
    await p.fill("#termText", "你好\n第二行👨‍👩‍👧‍👧");
    await p.uncheck("#append-return");
    check(
      (await p.textContent("#charCount")) === "2 行，7 个字符",
      "Count a composed emoji as one character",
    );
    await p.setViewportSize({ width: 812, height: 220 });
    await shot("landscape-edit");
    check(
      await p.evaluate(() =>
        ["#termText", ".confirmEdit", ".cancelEdit", "#append-return", "#paste-hint"].every((sel) => {
          const r = document.querySelector(sel).getBoundingClientRect();
          return r.y >= 0 && r.bottom <= innerHeight;
        }),
      ),
      "Landscape 812x220 keeps text, send, Return and paste warning visible",
    );
    await p.setViewportSize({ width: 390, height: 480 });
    await click("关闭");
    await click("工具");
    await click("先编辑再发送");
    check(!(await p.isChecked("#append-return")), "Restoring a draft preserves no trailing Return");
    await shot("portrait-edit");
    await click("关闭");
    await p.locator(".chip").nth(1).click();
    check(await p.evaluate(() => !directMode && mode === "terminal" && $("#draft")?.value === "B"),
      "Switching terminal chips retains composer mode and restores the target draft");
    await click("工具");
    await click("先编辑再发送");
    check(
      (await p.isChecked("#append-return")) && (await p.inputValue("#termText")) === "B",
      "Other pane retains its own draft and Return setting",
    );
    await click("关闭");
    await click("直接输入");
    await p.evaluate(() => window.imeDismissed?.());
    check(
      (await p.locator('button[aria-label="显示键盘"]').count()) === 1,
      "Android IME dismissal restores keyboard toggle",
    );
    await click("更多按键");
    await click("先编辑再发送");
    await p.evaluate(() => window.imeShown?.());
    await click("关闭");
    await click("显示键盘");
    await p.evaluate(() => window.imeDismissed?.());
    check(
      await p.evaluate(() => softOpen && document.activeElement.matches(".xterm-helper-textarea")),
      "Delayed overlay IME dismissal does not blur newly focused terminal",
    );
    await p.evaluate(() => {
      window.imeShown?.();
      window.imeDismissed?.();
    });
    check(
      (await p.locator('button[aria-label="显示键盘"]').count()) === 1,
      "Subsequent terminal IME dismissal still resets keyboard toggle",
    );
    if (await p.locator('button[aria-label="显示键盘"]').count()) await click("显示键盘");
    await p.evaluate(() => updateSoft(false));
    await click("显示键盘");
    check(await p.evaluate(() => softOpen && document.activeElement.matches(".xterm-helper-textarea")), "Explicit focus restores toolbar after lost window focus");
    await click("终端键盘");
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(() => {
      window.deleted = [];
      const oldInput = input;
      input = (s) => {
        if (s === "\x7f") window.deleted.push(performance.now());
        else oldInput(s);
      };
    });
    const del = p.locator('#keyDock [aria-label="⌫"]');
    await del.click();
    check(await p.evaluate(() => deleted.length === 1), "Single tap deletes once");
    const position = await del.boundingBox(),
      x = position.x + position.width / 2,
      y = position.y + position.height / 2;
    await p.mouse.move(x, y);
    // Count in the same event turn as the release so a timer tick between
    // Playwright messages cannot masquerade as an extra deletion.
    await p.evaluate(() =>
      window.addEventListener(
        "pointerup",
        () => {
          window.countAtRelease = deleted.length;
        },
        { once: true, capture: true },
      ),
    );
    await p.mouse.down();
    await p.waitForTimeout(560);
    await p.mouse.up();
    const n = await p.evaluate(() => window.countAtRelease);
    await p.waitForTimeout(135);
    check(
      n >= 3 && (await p.evaluate(() => deleted.length)) === n,
      "Long hold repeats without another deletion on release",
    );
    const m = await p.evaluate(() => deleted.length);
    await p.mouse.down();
    await p.mouse.move(x - 38, y);
    await p.waitForTimeout(490);
    await p.mouse.up();
    check((await p.evaluate(() => deleted.length)) === m, "Dragging off Backspace cancels hold");
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.evaluate(() => window.dispatchEvent(new Event("blur")));
    await p.waitForTimeout(330);
    await p.mouse.up();
    check((await p.evaluate(() => deleted.length)) === m, "Blur cancels hold and release");
    await click("显示输入框");
    await p.fill("#draft", "一次");
    await p.evaluate(() => {
      demo = false;
      window.sent = [];
      verifyPane = async (x) => x;
      promptAgent = async (x, t) => {
        sent.push(t);
        await new Promise((res) => (window.finishSend = res));
      };
    });
    await click("发送");
    await p.waitForFunction(() => window.sent.length === 1);
    await p.evaluate(() => {
      const fresh = { ...current };
      demo = true; // Continue without attempting any backend connection.
      openPane(fresh, "terminal");
      window.finishSend();
    });
    await p.waitForFunction(() => !dispatchingDraft.size);
    check(
      (await p.inputValue("#draft")) === "" && (await p.evaluate(() => sent.length === 1 && sent[0] === "一次")),
      "Replacing an inventory object during send does not restore an already sent draft",
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
