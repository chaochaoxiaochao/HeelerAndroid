// Offline Chromium test of the JS/native boundary. Does not request OS permissions.
"use strict";
const { chromium } = require("playwright");
const path = require("node:path");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"],
  });
  try {
    const p = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.route("**/*", r => r.fulfill({path:path.resolve(__dirname,"../../assets",path.basename(r.request().url()))}));
    await p.goto("https://heeler.invalid/index.html");
    p.setDefaultTimeout(4200);
    const tap = text => p.locator("button[aria-label=\"" + text + "\"]").first().tap();
    await tap("试用演示");
    await p.evaluate(() => {
      window.log = [];
      window.Android = {call(n, op, body) {
        window.log.push([op, JSON.parse(body)]);
        queueMicrotask(() => reply(n, true));
      }};
    });
    await tap("设置");
    await tap("通知");
    const toggle = name => p.locator('button[aria-label="' + name + '"]').getAttribute("aria-checked");
    await p.evaluate(() => {
      window.normalCall = Android.call;
      window.notificationEnabled = false;
      Android.notificationsAllowed = () => notificationEnabled;
      Android.call = (n, op, body) => {
        if (op === "permission") window.answer = value => reply(n, value);
        else normalCall(n, op, body);
      };
    });
    for (const key of ["运行时状态通知", "状态摘要"]) {
      await tap(key);
      assert.equal(await toggle(key), "false");
      await p.evaluate(() => answer(false));
      assert.equal(await toggle(key), "false");
    }
    // A system-level grant with a disabled channel still cannot post.
    await tap("状态摘要");
    await p.evaluate(() => answer(true));
    assert.deepEqual(await p.evaluate(() => [localStorage.notify, localStorage.agentStatus, log]), [undefined,undefined,[]]);
    await tap("运行时状态通知");
    await p.evaluate(() => {notificationEnabled = true; answer(true)});
    assert.equal(await toggle("运行时状态通知"), "true");
    await p.evaluate(() => {
      notificationEnabled = false;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.equal(await toggle("运行时状态通知"), "false");
    await tap("系统通知设置");
    assert.deepEqual(await p.evaluate(() => log.splice(0)), [["notificationSettings",{}]]);
    await p.evaluate(() => {
      notificationEnabled = true;
      Android.call = normalCall;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.equal(await toggle("运行时状态通知"), "true");
    await tap("运行时状态通知");
    assert.equal(await p.evaluate(() => localStorage.notify), "0");
    console.log("PASS delayed grants, denials and disabled channels never enable an unavailable notification");
    await tap("状态摘要");
    assert.deepEqual(await p.evaluate(() => log),[
      ["permission",{}],["agentStatus",{hosts:0,blocked:0,running:0,done:0}],
    ]);
    console.log("PASS demo does not publish real-time counts");
    const rows = await p.evaluate(() => {
      const original = hosts;
      log.length = 0;
      demo = false;
      hosts = [
        {id:"A",online:true,items:[
          {agent:true,name:"secret1",status:"working"},
          {agent:true,name:"secret2",status:"blocked"},
          {agent:false,status:"done"},
        ]},
        {id:"B",online:true,items:[{agent:true,status:"done"}]},
        {id:"C",online:false,items:[{agent:true,status:"running"}]},
      ];
      updateAgentStatus();
      updateAgentStatus();
      hosts[0].items[0].status = "done";
      updateAgentStatus();
      demo = true;
      hosts = original;
      return log;
    });
    assert.deepEqual(rows,[
      ["agentStatus",{hosts:2,blocked:1,running:1,done:1}],
      ["agentStatus",{hosts:2,blocked:1,running:0,done:2}],
    ]);
    console.log("PASS only counts for online agent panes, unchanged refresh suppressed");
    await tap("状态摘要");
    assert.equal(await p.evaluate(() => log.at(-1)[1].hosts),0);
    await tap("返回");
    await p.locator(".sRoot").getByRole("button",{name:"用量",exact:true}).tap();
    await tap("添加到桌面");
    await tap("显示用量标签");
    assert.deepEqual(await p.evaluate(() => log.slice(-2)), [["pinUsageWidget",{}],["clearUsageWidget",{}]]);
    assert.deepEqual(errors,[]);
    console.log("PASS status disabled, widget pin request and cached summary cleared on tab disable");
  } finally { await browser.close() }
})().catch(e => { console.error(e); process.exitCode=1; });
