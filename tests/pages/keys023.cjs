// Playwright exercises touch gestures on the Android HTML assets. Nothing is sent
// to a remote host. PTY assertions observe the real application's bridge payloads.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");
(async () => {
  const out = process.env.KEYS_QA;
  if (out) fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(3000);
    await p.route("**/*", (r) =>
      r.fulfill({ path: path.resolve(__dirname, "../../assets", path.basename(r.request().url())) }),
    );
    await p.goto("https://heeler.invalid/index.html");
    const key = (name) => p.getByRole("button", { name, exact: true }).first();
    const tap = async (name) => key(name).tap();
    const shot = async (name) => out && p.screenshot({ path: path.join(out, name + ".png") });
    const check = (value, description) => {
      assert.ok(value, description);
      console.log("PASS", description);
    };
    const sent = () => p.evaluate(() => writes.splice(0));
    const haptics = () => p.evaluate(() => feedback.splice(0).length);
    const center = async (name) => {
      const b = await key(name).boundingBox();
      return [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)];
    };
    const client = await p.context().newCDPSession(p);
    const touch = (type, x, y) =>
      client.send("Input.dispatchTouchEvent", { type, touchPoints: x == null ? [] : [{ x, y, id: 1 }] });
    const down = (x, y) => touch("touchStart", x, y);
    const move = (x, y) => touch("touchMove", x, y);
    const up = () => touch("touchEnd");
    const swipe = async (name, dx, dy = 0) => {
      const [x, y] = await center(name);
      await down(x, y);
      await move(x + dx, y + dy);
      await up();
      await p.waitForTimeout(260);
    };
    await tap("试用演示");
    await p.locator("#rows button.row").first().tap();
    check(await p.evaluate(() => directMode && !terminal.options.disableStdin), "Live terminal accepts direct input by default");
    await tap("显示输入框");
    check(await p.evaluate(() => !directMode && terminal.options.disableStdin && $(".xterm-helper-textarea").readOnly),
      "Composer isolates drafts from the terminal input stream");
    await p.fill("#draft", "保留的草稿");
    await tap("更多");
    await p.locator('#overlay [aria-label="终端键盘"]').tap();
    await p.evaluate(() => {
      window.writes = [];
      window.feedback = [];
      window.Android = {
        call(n, op) {
          if (op === "keyTap") feedback.push(op);
        },
      };
      // Disable demo echo only after opening the terminal. Avoid inventory refresh.
      window.originalInput = input;
      input = (s) => {
        demo = false;
        tid = "test";
        try {
          originalInput(s);
        } finally {
          demo = true;
          tid = "";
        }
      };
      const originalCall = call;
      call = async (op, payload) => {
        if (op === "input") writes.push(payload.text);
        else return originalCall(op, payload);
      };
    });
    const page = () => p.evaluate(() => controlPage);
    let [x, y] = await center("↑");
    await down(x, y);
    const style = () =>
      p.evaluate(() => {
        const e = document.querySelector(".key-down");
        if (!e) return {};
        const s = getComputedStyle(e);
        return { transform: s.transform, color: s.backgroundColor, property: s.transitionProperty };
      });
    await shot("01-down");
    check(
      (await style()).transform.includes("0.97") && (await haptics()) === 0,
      "Immediate 0.97 press scale, no feedback before activation",
    );
    await up();
    await p.waitForTimeout(130);
    check(
      (await sent()).join("") === "\x1b[A" && (await haptics()) === 1,
      "Single confirmed touch sends Up and triggers one haptic",
    );
    await swipe("↑", -36);
    check(
      (await page()) === "agent" && !(await sent()).length && !(await haptics()),
      "Short horizontal drag cancels activation and feedback",
    );
    await down(x, y);
    await move(x - 80, y);
    await shot("02-paging");
    await up();
    await p.waitForTimeout(260);
    await shot("03-terminal");
    check(
      (await page()) === "terminal" && !(await sent()).length && !(await haptics()),
      "Swipe left changes page without sending a key",
    );
    await tap("Ctrl");
    await tap("终端全键盘");
    check(await p.evaluate(() => ctrl), "Re-selecting active terminal page retains armed modifier");
    await swipe("g", 92);
    check(
      (await page()) === "agent" &&
        !(await sent()).length &&
        (await p.evaluate(() => !ctrl)) &&
        (await p.inputValue("#draft")) === "保留的草稿",
      "Swipe right clears modifiers and preserves draft",
    );
    await shot("04-agent");
    [x, y] = await center("退格");
    await down(x, y);
    await p.waitForTimeout(505);
    await up();
    await p.waitForTimeout(30);
    const count = (await sent()).filter((x) => x === "\x7f").length;
    await p.waitForTimeout(150);
    check(count >= 2 && !(await sent()).length, "Agent pad Backspace repeats, with no trailing key");
    await down(x, y);
    await move(x - 22, y);
    await p.waitForTimeout(365);
    await up();
    check(!(await sent()).length, "16 px movement threshold cancels hold inside large Backspace");
    await tap("终端全键盘");
    await p.waitForTimeout(260);
    [x, y] = await center("Ctrl");
    await down(x, y);
    check((await style()).transform === "none", "Toggle key retains size while held");
    await up();
    await tap("c");
    check((await sent()).join("") === "\x03" && (await p.evaluate(() => !ctrl)), "Ctrl+C is consumed once");
    await tap("⇧");
    await tap("↩");
    await tap("⇧");
    await tap("Tab");
    check((await sent()).join("") === "\n\x1b[Z", "Shift+Enter is Ctrl-J, Shift+Tab is Backtab");
    await tap("Ctrl");
    await tap("→");
    await tap("Alt");
    await tap("PgDn");
    await tap("Fn");
    await tap("⇧");
    await tap("F2");
    check(
      (await sent()).join("") === "\x1b[1;5C\x1b[6;3~\x1b[1;2Q",
      "Modified arrow, page and function keys encode modifiers",
    );
    await p.emulateMedia({ reducedMotion: "reduce" });
    [x, y] = await center("g");
    await down(x, y);
    check(
      (await style()).transform === "none" && (await style()).property === "none",
      "Reduce motion removes press scaling and easing",
    );
    await touch("touchCancel");
    check(
      !(await sent()).length && errors.length === 0,
      "Touch cancellation never writes to PTY; no JS exceptions",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
