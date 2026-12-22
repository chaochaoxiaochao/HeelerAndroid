// Offline mobile Chromium. Exercise the real JS bridge boundary with local
// fixtures. No OS clipboard, Android IME, SSH or real Agent is involved.
const { chromium } = require("playwright");
const path = require("node:path");
const assert = require("node:assert/strict");
const assets = path.resolve(__dirname, "../../assets");

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "zh-CN",
    });
    p.setDefaultTimeout(4500);
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.route("**/*", r => {
      const u = new URL(r.request().url());
      return u.origin === "https://heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname)
        ? r.fulfill({ path: path.join(assets, path.basename(u.pathname)) }) : r.abort();
    });
    const cdp = await p.context().newCDPSession(p);
    const tap = (name, root = p) => root.getByRole("button", { name, exact: true }).first().tap();
    const dialog = p.locator("#overlay");
    const writes = () => p.evaluate(() => window.writes);
    const prompts = () => p.evaluate(() => window.prompts);
    const pending = () => p.evaluate(() => pendingDirect.has(targetID(current)));
    const paste = text => p.evaluate(text => {
      const data = new DataTransfer();
      data.setData("text/plain", text);
      document.activeElement.dispatchEvent(new ClipboardEvent("paste", {
        clipboardData: data, bubbles: true, cancelable: true,
      }));
    }, text);
    const open = async () => {
      await p.goto("https://heeler.invalid/index.html");
      await tap("试用演示");
      await p.locator("#rows button.row").first().tap();
      await tap("显示键盘");
      await p.evaluate(() => {
        window.writes = [];
        window.prompts = [];
        window.failure = "";
        demo = false;
        tid = "local-fixture";
        window.Android = {
          call(n, op, raw) {
            const req = JSON.parse(raw);
            if (op === "input") {
              writes.push(req.text);
              if (failure === "delay") {
                window.release = () => reply(n, true);
                return;
              }
              if (failure === "input") return reply(n, null, "simulated lost reply");
            }
            reply(n, op === "clipboard" ? "第一行\n第二行" : true);
          },
        };
        verifyPane = async x => {
          if (failure === "verify") throw Error("simulated stale inventory");
          return x;
        };
        promptAgent = async (x, text) => {
          prompts.push(text);
          if (failure === "delayed-unknown") {
            await new Promise(resolve => { window.release = resolve; });
            throw Object.assign(Error("simulated late reply"), { deliveryUnknown: true });
          }
          if (failure === "unknown" || failure === "refused") {
            throw Object.assign(Error("simulated outcome"), { deliveryUnknown: failure === "unknown" });
          }
        };
      });
    };
    const type = text => p.keyboard.insertText(text);
    const fail = mode => p.evaluate(mode => { window.failure = mode; }, mode);
    const openSheet = async () => {
      await tap("工具");
      await tap("先编辑再发送", dialog);
    };
    await open();
    await tap("更多按键");
    await tap("粘贴", dialog);
    assert.equal(await p.inputValue("#termText"), "第一行\n第二行");
    assert.deepEqual(await writes(), []);
    await tap("关闭", dialog);
    await tap("显示键盘");
    await paste("第一行\n第二行");
    assert.equal(await p.inputValue("#termText"), "第一行\n第二行");
    assert.equal(await p.isChecked("#append-return"), false);
    assert.deepEqual(await writes(), []);
    await tap("关闭", dialog);
    await tap("显示键盘");
    await paste("A\x1bB");
    assert.deepEqual(await writes(), []);
    await p.evaluate(() => document.activeElement.dispatchEvent(new InputEvent("beforeinput", {
      inputType: "insertFromPaste", data: "A\nB", bubbles: true, cancelable: true,
    })));
    assert.equal(await p.inputValue("#termText"), "A\nB");
    await tap("发送到终端", dialog);
    assert.deepEqual(await writes(), ["A\rB"]);
    assert.ok(await pending());
    console.log("PASS toolbar, paste and beforeinput review multiline text before any write, and reject ESC");

    await open();
    await type("第一行\n第二行");
    assert.equal(await p.inputValue("#termText"), "第一行\n第二行");
    assert.deepEqual(await writes(), []);
    await tap("关闭", dialog);
    console.log("PASS multiline IME insertText is reviewed before WebView can split it into separate lines");

    await open();
    await p.evaluate(() => new Promise(resolve => terminal.write("\x1b[?2004h", resolve)));
    await paste("尚未提交");
    assert.deepEqual(await writes(), ["\x1b[200~尚未提交\x1b[201~"]);
    assert.ok(await pending());
    await tap("显示输入框");
    await p.fill("#draft", "新消息");
    await tap("发送");
    await tap("取消", dialog);
    assert.deepEqual(await prompts(), []);
    assert.equal(await p.inputValue("#draft"), "新消息");
    console.log("PASS bracketed single-line paste warns before merging and cancellation retains the draft");

    await open();
    await cdp.send("Input.imeSetComposition", { text: "nihao", selectionStart: 5, selectionEnd: 5 });
    await tap("Enter");
    await tap("Enter");
    assert.deepEqual(await writes(), []);
    await type("你好");
    await p.waitForFunction(() => writes.length === 2);
    await p.waitForTimeout(100);
    assert.deepEqual(await writes(), ["你好", "\r"]);
    assert.equal(await pending(), false);
    await cdp.send("Input.imeSetComposition", { text: "zai", selectionStart: 3, selectionEnd: 3 });
    await tap("Enter");
    await p.waitForTimeout(1700);
    assert.deepEqual(await writes(), ["你好", "\r"]);
    await type("在");
    await p.waitForTimeout(100);
    assert.deepEqual(await writes(), ["你好", "\r", "在"]);
    console.log("PASS toolbar Enter waits for the IME commit once and is dropped if no commit follows");

    await open();
    await p.evaluate(() => {
      const helper = document.activeElement;
      helper.dispatchEvent(new CompositionEvent("compositionstart", { data: "", bubbles: true }));
      helper.value = "你好";
      helper.dispatchEvent(new CompositionEvent("compositionupdate", { data: "你好", bubbles: true }));
      helper.dispatchEvent(new CompositionEvent("compositionend", { data: "你好", bubbles: true }));
      document.querySelector('.quickFixed [aria-label="Enter"]').click();
    });
    await p.waitForFunction(() => writes.length >= 2);
    assert.deepEqual(await writes(), ["你好", "\r"]);
    console.log("PASS same-turn compositionend and toolbar Enter always deliver Chinese first");

    const compose = () => cdp.send("Input.imeSetComposition", { text: "nihao", selectionStart: 5, selectionEnd: 5 });
    for (const action of ["显示输入框", "收起键盘", "终端键盘", "imeDismissed"]) {
      await open();
      await compose();
      await p.evaluate(action => {
        document.activeElement.addEventListener("compositionend", () => {
          if (action === "imeDismissed") imeDismissed();
          else document.querySelector('#inputButtons [aria-label="' + action + '"]').click();
        }, {once: true});
      }, action);
      await type("你好");
      await p.waitForFunction(action => action === "显示输入框" ? document.activeElement.id === "draft" :
        action === "终端键盘" ? more : !softOpen, action);
      assert.deepEqual(await writes(), ["你好"], action);
      if (action === "显示输入框") assert.equal(await p.inputValue("#draft"), "");
      await open();
      await compose();
      if (action === "imeDismissed") await p.evaluate(() => imeDismissed());
      else await tap(action);
      await p.evaluate(() => new Promise(resolve => setTimeout(resolve, 25)));
      assert.deepEqual(await writes(), [], "uncommitted candidate on " + action);
    }
    console.log("PASS same-turn keyboard and composer transitions retain only committed IME text");

    for (const action of ["menu", "moreActions", "leave"]) {
      await open();
      await compose();
      await p.evaluate(action => {
        document.activeElement.addEventListener("compositionend", () => window[action](current), {once:true});
      }, action);
      await type("你好");
      await p.waitForFunction(action => action === "leave" ? !current : overlay.childElementCount, action);
      assert.deepEqual(await writes(), ["你好"], action);
    }
    console.log("PASS menu, key options and leaving an Agent preserve the last committed word");

    await open();
    await compose();
    await type("你好\n再见");
    assert.equal(await p.inputValue("#termText"), "你好\n再见");
    assert.deepEqual(await writes(), []);
    await tap("关闭", dialog);
    console.log("PASS multiline IME composition commits require review before terminal input");

    await open();
    await tap("显示输入框");
    await p.fill("#draft", "待发送");
    await p.evaluate(() => {
      verifyPane = x => new Promise(resolve => { window.resumeCheck = () => resolve(x); });
    });
    await tap("发送");
    await tap("终端键盘");
    await tap("终端全键盘");
    await tap("a", p.locator("#keyDock"));
    await p.evaluate(() => resumeCheck());
    await p.waitForFunction(() => !dispatchingDraft.size);
    assert.deepEqual(await writes(), ["a"]);
    assert.deepEqual(await prompts(), []);
    assert.equal(await p.inputValue("#draft"), "待发送");
    await tap("发送");
    await tap("取消", dialog);
    console.log("PASS new terminal input during verification prevents an unconfirmed merge");

    await open();
    await type("第一行");
    await p.waitForFunction(() => writes.length === 1);
    await fail("input");
    await tap("Enter");
    assert.ok(await pending());
    await fail("delay");
    await tap("Enter");
    await fail("");
    await type("第二行");
    await p.waitForFunction(() => writes.includes("第二行"));
    await p.evaluate(() => release());
    assert.ok(await pending());
    await tap("Enter");
    assert.equal(await pending(), false);
    console.log("PASS rejected or late Enter acknowledgement never clears newer unsubmitted text");

    await open();
    await tap("更多按键");
    await tap("先编辑再发送", dialog);
    await p.fill("#termText", "本地编辑");
    for (const key of ["Tab", "Shift+Tab"]) {
      for (let i = 0; i < 20; i++) {
        await p.keyboard.press(key);
        assert.ok(await p.evaluate(() => overlay.contains(document.activeElement)));
      }
    }
    await p.evaluate(() => document.querySelector('.quickFixed [aria-label="Enter"]').click());
    assert.deepEqual(await writes(), []);
    await p.keyboard.press("Escape");
    await tap("Enter");
    assert.deepEqual(await writes(), ["\r"]);
    console.log("PASS Tab, reverse Tab and programmatic background activation cannot escape the editor");

    await open();
    await tap("显示输入框");
    await p.fill("#draft", "请回复一次");
    await fail("verify");
    await tap("发送");
    assert.deepEqual(await prompts(), []);
    await fail("refused");
    await tap("发送");
    assert.equal((await prompts()).length, 1);
    await fail("unknown");
    await tap("发送");
    assert.equal((await prompts()).length, 2);
    assert.match(await p.textContent("#toast"), /结果不确定/);
    assert.equal(await p.inputValue("#draft"), "请回复一次");
    await fail("");
    await tap("发送");
    await tap("取消", dialog);
    assert.equal((await prompts()).length, 2);
    assert.equal(await p.inputValue("#draft"), "请回复一次");
    await tap("发送");
    await tap("确认重发", dialog);
    assert.equal((await prompts()).length, 3);
    assert.equal(await p.inputValue("#draft"), "");
    console.log("PASS inventory and known refusals do not prompt, lost replies require explicit retry");

    await p.fill("#draft", "再次验证");
    await openSheet();
    await fail("unknown");
    await tap("发送到终端", dialog);
    assert.equal(await p.inputValue("#termText"), "再次验证");
    assert.ok(await p.locator(".confirmEdit").isDisabled());
    assert.match(await p.textContent("#merge-warning"), /确认重发/);
    await tap("关闭", dialog);
    await fail("");
    await tap("发送");
    await tap("取消", dialog);
    assert.equal((await prompts()).length, 4);
    await openSheet();
    await p.check("#merge-draft");
    await tap("发送到终端", dialog);
    assert.equal((await prompts()).length, 5);
    assert.equal(await p.inputValue("#draft"), "");
    console.log("PASS expanded and inline editors share retry state and successful delivery clears it");

    await p.fill("#draft", "只粘贴");
    await openSheet();
    await p.uncheck("#append-return");
    await fail("input");
    await tap("发送到终端", dialog);
    assert.ok(await p.locator(".confirmEdit").isDisabled());
    await p.check("#merge-draft");
    await p.fill("#termText", "编辑过的内容");
    assert.equal(await p.isChecked("#merge-draft"), false);
    assert.equal(await p.locator("#merge-warning").isVisible(), false);
    await p.fill("#termText", "只粘贴");
    assert.ok(await p.locator(".confirmEdit").isDisabled());
    await fail("");
    await p.check("#merge-draft");
    await tap("发送到终端", dialog);
    assert.deepEqual(await writes(), ["只粘贴", "只粘贴"]);
    assert.equal(await p.inputValue("#draft"), "");
    console.log("PASS no-Return PTY retries require confirmation specific to the exact text");

    await open();
    await tap("显示输入框");
    await p.fill("#draft", "原草稿");
    await fail("delayed-unknown");
    await tap("发送");
    await p.waitForFunction(() => typeof window.release === "function");
    await p.fill("#draft", "新草稿");
    await p.evaluate(() => release());
    await p.waitForFunction(() => !dispatchingDraft.size);
    assert.equal(await p.inputValue("#draft"), "新草稿");
    await fail("");
    await p.fill("#draft", "原草稿");
    await tap("发送");
    await p.evaluate(() => {
      $("#draft").value = "新草稿";
      $("#draft").oninput();
    });
    await tap("确认重发", dialog);
    assert.deepEqual(await prompts(), ["原草稿"]);
    assert.equal(await p.inputValue("#draft"), "新草稿");
    await tap("发送");
    assert.deepEqual(await prompts(), ["原草稿", "新草稿"]);
    console.log("PASS a late error and stale confirmation never overwrite or resend edited drafts");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
