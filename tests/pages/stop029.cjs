/* Offline demo UI, then fake bridge results to check target changes and retry guards. */
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const output = process.env.STOP_QA || "build/ci/stop";
fs.mkdirSync(output, {recursive: true});

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM,args:["--no-sandbox"]});
  try {
    const page = await browser.newPage({viewport:{width:394,height:853},hasTouch:true,isMobile:true});
    const errors = [];
    page.on("pageerror", e=>errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.route("**/*", r=>{
      const u = new URL(r.request().url());
      return u.origin==="https://heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname)
        ? r.fulfill({path:path.join(__dirname,"../../assets",path.basename(u.pathname))}) : r.abort();
    });
    const tap = name=>page.getByRole("button",{name,exact:true}).first().tap();
    const label = ()=>page.locator(".composer .send").getAttribute("aria-label");
    const shot = name=>page.screenshot({path:path.join(output, name+".png")});
    await page.goto("https://heeler.invalid/index.html");
    await tap("试用演示");
    await page.locator("#rows button.row").filter({hasText:"Auth Service"}).first().tap();
    await tap("显示输入框");
    assert.equal(await label(),"停止");
    await shot("blank");
    await page.fill("#draft","   ");
    await page.keyboard.press("Control+Enter");
    assert.equal(await label(),"停止");
    await page.fill("#draft","test");
    assert.equal(await label(),"发送");
    await shot("text");
    await tap("发送");
    assert.equal(await label(),"发送");
    assert(await page.locator(".composer .send").isDisabled());
    await page.waitForFunction(()=>document.querySelector(".composer .send").getAttribute("aria-label")==="停止");
    console.log("PASS stop / whitespace / Ctrl+Enter / send / double tap hold");
    await tap("对话");
    assert.equal(await label(),"停止");
    await tap("停止");
    await page.waitForFunction(()=>current.status==="idle");
    assert.equal(await label(),"发送");
    await page.evaluate(()=>{current.status="blocked";updateComposerAction(current)});
    assert.equal(await label(),"发送");
    await page.evaluate(()=>{current.status="running";current.kind="grok";updateComposerAction(current)});
    assert.equal(await label(),"发送");
    console.log("PASS chat stop, idle, blocked, unsupported agent");

    const result = await page.evaluate(async()=>{
      const p=current;
      p.status="working";p.kind="codex";p.turn=1;
      p.backend="core";p.core={id:"c1"};p.id="t1";p.pid=42;
      demo=false;
      const calls=[];
      verifyPane=async()=>({...p});
      coreCheck=async()=>({...p});
      coreRPC=async(h,c,method,args)=>calls.push([method,args]);
      updateComposerAction(p);
      await Promise.all([composerAction(p),composerAction(p)]);
      const waiting=$(".send").getAttribute("aria-label");
      return {calls,waiting};
    });
    assert.deepEqual(result,{calls:[["terminal.interrupt",{terminal:"t1",timeout:2}]],waiting:"正在停止"});
    await page.waitForFunction(()=>!interrupting.size);
    const race=await page.evaluate(async()=>{
      const p=current, calls=[];
      verifyPane=async()=>({...p,turn:2});
      coreRPC=async()=>calls.push("wrong-turn");
      const failure=await composerAction(p).then(()=>false,()=>true);
      verifyPane=async()=>({...p});
      coreCheck=async()=>{ $("#draft").value="more";$("#draft").oninput(); return {...p}; };
      await composerAction(p).catch(()=>{});
      return {failure, calls, text:$("#draft").value, busy:interrupting.size};
    });
    assert.deepEqual(race,{failure:true,calls:[],text:"more",busy:0});
    console.log("PASS Core interrupt issued once, changed turn and mid-flight draft refused");
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
