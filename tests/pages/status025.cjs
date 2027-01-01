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
      window.kept = {botAsk:true,botDone:true,island:true,agentAsk:true,agentDone:true};
      Android.notificationsAllowed = () => notificationEnabled;
      Android.noticeSettings = () => JSON.stringify(kept);
      Android.setNotice = (name, on) => { kept[name] = on; };
      Android.call = (n, op, body) => {
        if (op === "permission") window.answer = value => reply(n, value);
        else normalCall(n, op, body);
      };
      notificationSettings();
    });
    const names = ["等我处理","做完或没做完","等我回应","做完或出错"];
    // Without the permission nothing can pop up, whatever was chosen. The island is not a notice that pops up.
    for (const name of names) assert.equal(await toggle(name), "false");
    assert.equal(await toggle("超级岛显示进度"), "true");
    await tap("等我处理");
    await p.evaluate(() => answer(false));
    assert.equal(await toggle("等我处理"), "false");
    // A system-level grant with a disabled channel still cannot post.
    await tap("等我处理");
    await p.evaluate(() => answer(true));
    assert.equal(await toggle("等我处理"), "false");
    await tap("等我处理");
    await p.evaluate(() => {notificationEnabled = true; answer(true)});
    for (const name of names) await p.waitForFunction(n => document.querySelector('button[aria-label="' + n + '"]').getAttribute("aria-checked") === "true", name);
    console.log("PASS delayed grants, denials and disabled channels never enable an unavailable notification");
    // The bot and the terminals are switched on their own, and nothing else changes with them.
    await tap("做完或没做完");
    assert.equal(await toggle("做完或没做完"), "false");
    assert.equal(await toggle("做完或出错"), "true");
    assert.deepEqual(await p.evaluate(() => kept), {botAsk:true,botDone:false,island:true,agentAsk:true,agentDone:true});
    await tap("超级岛显示进度"); await tap("等我回应"); await tap("做完或没做完");
    await p.evaluate(() => answer(true));
    await p.waitForFunction(() => kept.botDone);
    assert.deepEqual(await p.evaluate(() => kept), {botAsk:true,botDone:true,island:false,agentAsk:false,agentDone:true});
    await p.evaluate(() => { notificationEnabled = false; document.dispatchEvent(new Event("visibilitychange")); });
    assert.equal(await toggle("做完或出错"), "false");
    await p.evaluate(() => { notificationEnabled = true; Android.call = normalCall; log.length = 0; document.dispatchEvent(new Event("visibilitychange")); });
    assert.equal(await toggle("做完或出错"), "true");
    await tap("系统通知设置"); await tap("发一条测试通知");
    await p.waitForFunction(() => log.length === 3);
    assert.deepEqual(await p.evaluate(() => log), [["notificationSettings",{}],["permission",{}],["testNotify",{}]]);
    if (process.argv[2]) { await p.evaluate(() => { toast(""); main.scrollTop = 0; }); await p.screenshot({path:process.argv[2] + "/notices.png"}); }
    console.log("PASS separate switches for the bot and the terminals");
    // What is on the page is told once each time it changes, and the demo tells nothing.
    const looks = await p.evaluate(() => {
      const told = []; Android.look = (...args) => told.push(args);
      const original = hosts, pc = {id:"pc"}, was = [demo, current, botView];
      demo = false; tellLook(); told.length = 0;
      current = {agent:true,id:"w1:p1",host:pc}; tellLook(); tellLook();
      current = {agent:false,id:"w1:p2",host:pc}; tellLook();
      current = null; botView = {host:pc,stack:[{page:"chat"}]}; tellLook();
      botView.stack.push({page:"task",id:7}); tellLook();
      botView.stack.push({page:"diff",id:7}); tellLook();
      botView.stack.length = 1; demo = true; tellLook();
      [demo, current, botView] = was; hosts = original;
      return told;
    });
    assert.deepEqual(looks, [["pc","AGENT","w1:p1"],["","",""],["pc","BOT",""],["pc","BOT","7"],["","",""]]);
    console.log("PASS the app knows what the user is looking at");
    await tap("返回");
    await p.evaluate(() => { log.length = 0; });
    await p.locator(".sRoot").getByRole("button",{name:"用量",exact:true}).tap();
    await tap("添加到桌面");
    await tap("显示用量标签");
    assert.deepEqual(await p.evaluate(() => log.slice(-2)), [["pinUsageWidget",{}],["clearUsageWidget",{}]]);
    assert.deepEqual(errors,[]);
    console.log("PASS widget pin request and cached summary cleared on tab disable");
  } finally { await browser.close() }
})().catch(e => { console.error(e); process.exitCode=1; });
