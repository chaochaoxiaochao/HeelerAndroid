// Selection offsets in WebView are UTF-16 code units. Use actual touch controls
// across remounts, with just the system speech recognizer replaced by a fixture.
"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"],
  });
  try {
    const p = await browser.newPage({
      viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:"zh-CN",
    });
    const errors = [];
    p.setDefaultTimeout(5000);
    p.on("pageerror", e => errors.push(e.message));
    await p.route("**/*", r => {
      const u = new URL(r.request().url());
      return u.origin === "https://heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname)
        ? r.fulfill({path:path.resolve(__dirname,"../../assets",path.basename(u.pathname))}) : r.abort();
    });
    const tap = (name, root = p) => root.getByRole("button", {name,exact:true}).first().tap();
    const read = () => p.locator("#draft").evaluate(d => [d.value,d.selectionStart,d.selectionEnd]);
    const select = (a,b) => p.locator("#draft").evaluate((d,[a,b]) => d.setSelectionRange(a,b),[a,b]);
    await p.goto("https://heeler.invalid/index.html");
    await tap("试用演示");
    await p.locator("#rows button.row").first().tap();
    await tap("显示输入框");
    await p.evaluate(() => {
      localStorage.voiceInput = "1";
      localStorage.snips = JSON.stringify(["替换词"]);
      window.Android = {call(n, op) {
        if (op === "speech") window.speechResult = value => reply(n, value);
        else reply(n,true);
      }};
    });
    const draft = "🙂测试内容\n保留第二行";
    await p.fill("#draft",draft);
    await select(2,4);
    const original = [draft,2,4];
    await tap("语音");
    await p.evaluate(() => speechResult(""));
    assert.deepEqual(await read(),original);
    await tap("直接输入");
    await tap("显示输入框");
    assert.deepEqual(await read(),original);
    await tap("对话");
    assert.deepEqual(await read(),original);
    await tap("实时终端");
    assert.deepEqual(await read(),original);
    await p.locator(".chip").nth(1).tap();
    assert.deepEqual(await read(),["",0,0]);
    await p.fill("#draft","另一会话");
    await select(1,1);
    await p.locator(".chip").first().tap();
    assert.deepEqual(await read(),original);
    await tap("工具");
    await tap("常用片段",p.locator("#overlay"));
    await tap("替换词",p.locator("#overlay"));
    assert.deepEqual(await read(),["🙂替换词内容\n保留第二行",5,5]);
    console.log("PASS cancelled dictation preserves draft and selection across modes, views and agents");
    await tap("语音");
    await tap("直接输入");
    await tap("显示输入框");
    await p.evaluate(() => speechResult("迟到结果"));
    assert.deepEqual(await read(),["🙂替换词内容\n保留第二行",5,5]);
    await p.locator(".chip").nth(1).tap();
    assert.deepEqual(await read(),["另一会话",1,1]);
    await tap("语音");
    await p.evaluate(() => speechResult("个"));
    assert.deepEqual(await read(),["另个一会话",2,2]);
    await tap("发送");
    assert.deepEqual(await read(),["",0,0]);
    await tap("直接输入");
    await tap("显示输入框");
    assert.deepEqual(await read(),["",0,0]);
    assert.deepEqual(errors,[]);
    console.log("PASS valid speech inserts at the caret, stale results are ignored and sending clears selection");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
