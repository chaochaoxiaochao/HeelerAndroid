const {chromium} = require("playwright");
const {spawn} = require("node:child_process");
const assert = require("node:assert/strict");
const path = require("node:path");
const readline = require("node:readline");
const {once} = require("node:events");
const fs = require("node:fs");
const [dir, port, fp] = process.argv.slice(2);
const out = process.env.OUTPUT || "../QA/keyfeed";
fs.mkdirSync(out,{recursive:true});

(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || "/usr/bin/chromium",args:["--no-sandbox"]});
  let child;
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(6500);
    await page.route("**/*",r=>r.request().url().startsWith("https://heeler.invalid/") ?
      r.fulfill({path:path.join("assets",path.basename(r.request().url()))}) : r.abort());
    const errors=[], writes=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.goto("https://heeler.invalid/index.html");
    const cp = [dir, "libs/*", process.env.JSON_JAR, process.env.KOTLIN_STDLIB].filter(Boolean).join(":");
    child = spawn("java",["-cp",cp,"dev.heeler.KeyFeed",dir,port,fp],
      {stdio:["pipe","pipe","inherit"]});
    await page.exposeFunction("writeLine",p=>{
      writes.push(p.text);
      child.stdin.write(JSON.stringify({text:p.text})+"\n");
    });
    await page.evaluate(()=>{
      window.Android = {call: async (id,op,json)=>{
        let p=JSON.parse(json);
        if(op==="input") await window.writeLine(p);
        if(!["open","resize","input","close"].includes(op)) return reply(id,null,"Unexpected "+op);
        reply(id,true);
      }};
      const h={id:"loopback",name:"Local OpenSSH",online:true,home:"/tmp",items:[]};
      hosts=[h];
      go(0);
      shell(h,"/tmp");
      window.seen=""; window.decoder=new TextDecoder();
    });
    const lines=readline.createInterface({input:child.stdout});
    lines.on("line",data=>page.evaluate(data=>{
      window.seen+=window.decoder.decode(decode64(data),{stream:true});
      stream(tid,data);
    },data).catch(e=>errors.push(e.message)));
    const echoed = text=>page.waitForFunction(text=>window.seen.includes(text),text);
    const button = name=>page.getByRole("button",{name,exact:true}).first().click();
    await echoed("PTY ready");
    assert(await page.evaluate(()=>directMode && !softOpen && !terminal.options.disableStdin));
    await page.getByRole("button",{name:"显示键盘",exact:true}).tap();
    assert(await page.evaluate(()=>softOpen && document.activeElement.matches(".xterm-helper-textarea")));
    assert.equal(writes.length,0);
    await page.keyboard.type("live");
    await page.keyboard.press("Enter");
    await echoed("ECHO>live");
    assert.equal(writes.join(""),"live\r");
    console.log("PASS keyboard button -> direct input -> xterm -> production JSch PTY -> OpenSSH echo");
    const cdp = await page.context().newCDPSession(page);
    const ime = text => cdp.send("Input.imeSetComposition", {
      text, selectionStart:text.length, selectionEnd:text.length
    });
    const sent = writes.length;
    const expected = [];
    for (let i=0; i<12; i++) {
      const label = "line"+i+"-";
      const candidate = i%2 ? "你好" : "你好，世界";
      await page.keyboard.type(label);
      await ime("ni");
      await ime("nihao");
      await page.keyboard.insertText(candidate);
      await page.keyboard.press("Enter");
      expected.push(label+candidate);
      await echoed("ECHO>"+label+candidate);
    }
    assert.equal(writes.slice(sent).join(""), expected.join("\r")+"\r");
    const received = (await page.evaluate(()=>window.seen)).split(/\r?\n/).filter(s=>s.startsWith("ECHO>"));
    assert.deepEqual(received,["ECHO>live",...expected.map(line=>"ECHO>"+line)]);
    console.log("PASS 12 immediate Chinese commits in a row echoed exactly once in order via SSH");
    const n=writes.length;
    await button("更多按键");
    await button("先编辑再发送");
    await page.fill("#termText","第一行\n第二行");
    await button("关闭");
    await button("更多按键");
    await button("先编辑再发送");
    assert.equal(await page.inputValue("#termText"),"第一行\n第二行");
    assert.equal(writes.length,n);
    await page.waitForTimeout(350);
    await page.screenshot({path:path.join(out,"draft.png")});
    await button("发送到终端");
    await echoed("ECHO>第二行");
    assert.equal(writes.length,n+1);
    assert.equal(writes[n],"第一行\r第二行\r");
    assert((await page.evaluate(()=>window.seen)).includes("ECHO>第一行"));
    console.log("PASS restored Chinese multiline draft stays local until one PTY write; both lines echoed");
    await button("更多按键");
    await button("先编辑再发送");
    await page.fill("#termText","暂存");
    await page.uncheck("#append-return");
    await button("发送到终端");
    await page.waitForTimeout(350);
    assert.equal(writes.at(-1),"暂存");
    assert(!(await page.evaluate(()=>window.seen)).includes("ECHO>暂存"));
    await button("直接输入");
    await page.keyboard.press("Enter");
    await echoed("ECHO>暂存");
    await page.waitForTimeout(400);
    await page.screenshot({path:path.join(out,"echo.png")});
    assert.deepEqual(errors,[]);
    console.log("PASS no trailing Return; only a subsequent direct Enter submitted the pending line");
    console.log(await page.evaluate(()=>window.seen));
    const done=once(child,"exit");
    child.stdin.end();
    assert.equal((await done)[0],0);
  }finally{
    if(child && child.exitCode===null) child.kill();
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
