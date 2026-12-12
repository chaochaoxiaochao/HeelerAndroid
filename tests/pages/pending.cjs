// Exercise the two input paths and the confirmation boundary with actual taps.
// Uses only demo terminal output and observes commits made by the UI.
const {chromium} = require("playwright"), path = require("node:path"), assert = require("node:assert/strict");
(async () => {
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium",args:["--no-sandbox"]});
  try {
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(4500);
    const errors=[];
    p.on("pageerror",e=>errors.push(String(e)));
    await p.route("**/*",r=>r.fulfill({path:path.resolve(__dirname,"../../assets",path.basename(r.request().url()))}));
    await p.goto("https://heeler.invalid/index.html");
    const tap=name=>p.getByRole("button",{name,exact:true}).first().tap();
    const sent=()=>p.evaluate(()=>window.sends);
    await tap("试用演示");
    await p.locator("#rows .row").filter({hasText:"Search"}).tap();
    await p.evaluate(()=>{
      const original=echoDraft;
      window.sends=[];
      echoDraft=(s,enter)=>{sends.push([s,enter]);original(s,enter)};
    });
    await tap("显示键盘");
    await p.keyboard.insertText("未提交");
    await p.waitForFunction(()=>pendingDirect.has(targetID(current)));
    await tap("显示输入框");
    await p.fill("#draft","保留");
    await tap("发送");
    await tap("取消");
    assert.equal(await p.inputValue("#draft"),"保留");
    assert.deepEqual(await sent(),[]);
    console.log("PASS cancel keeps draft and sends nothing");
    await p.locator(".chip:not(.active)").first().tap();
    await p.fill("#draft","另一个会话");
    await tap("发送");
    assert.deepEqual(await sent(),[["另一个会话",true]]);
    console.log("PASS no warning on another Agent");
    await p.locator('.switcher [aria-label="Search"]').tap();
    assert.equal(await p.inputValue("#draft"),"保留");
    await tap("发送");
    await tap("仍然发送");
    assert.deepEqual(await sent(),[["另一个会话",true],["保留",true]]);
    assert.equal(await p.inputValue("#draft"),"");
    console.log("PASS confirm delivers once and clears the draft");
    await tap("直接输入");
    await p.keyboard.type("test");
    await p.keyboard.press("Enter");
    await tap("显示输入框");
    await p.fill("#draft","新行");
    await tap("发送");
    assert.equal((await sent()).length,3);
    console.log("PASS direct Enter clears the warning for the next message");
    await tap("直接输入");
    await p.keyboard.type("second");
    await tap("对话");
    await p.fill("#draft","聊天");
    await tap("发送");
    await tap("取消");
    assert.equal(await p.inputValue("#draft"),"聊天");
    console.log("PASS switching to Chat still warns and can cancel");
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
