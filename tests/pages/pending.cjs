// Verify direct terminal typing does not block subsequent composer or chat sends.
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
    await tap("显示输入框");
    await p.fill("#draft","保留");
    await tap("发送");
    assert.equal(await p.evaluate(()=>overlay.childElementCount),0);
    assert.deepEqual(await sent(),[["保留",true]]);
    assert.equal(await p.inputValue("#draft"),"");
    console.log("PASS composer sends immediately after direct typing without warning");
    await tap("直接输入");
    await p.keyboard.type("second");
    await tap("对话");
    await p.fill("#draft","聊天");
    await tap("发送");
    assert.equal(await p.evaluate(()=>overlay.childElementCount),0);
    assert.equal(await p.inputValue("#draft"),"");
    console.log("PASS chat sends immediately after direct typing without warning");
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
