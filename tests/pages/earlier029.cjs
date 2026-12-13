/* Local JSONL and Chromium checks. No SSH, network, device or private logs. */
"use strict";
const fs = require("node:fs");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const path = require("node:path");
const os = require("node:os");
const {execFileSync} = require("node:child_process");
const {chromium} = require("playwright");
const assets = path.resolve(__dirname,"../../assets");
const max = 786432;
const row = (text, type = "user") => JSON.stringify({type, message:{role:type,content:text}}) + "\n";
const meta = n => JSON.stringify({type:"meta",value:"x".repeat(n)}) + "\n";
const item = i => "entry-" + String(i).padStart(4,"0");
const sequence = Array.from({length:1000},(_,i) => item(i) + " " + "x".repeat(920));
const full = sequence.map((text,i) => row(text, i%2?"assistant":"user")).join("");
const log = (...args) => console.log("PASS", ...args);

async function readTests() {
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"chat-history-汉字-'"));
  const dir=path.join(home, ".claude/projects/test");
  const file=path.join(dir,"fixture-local.jsonl");
  fs.mkdirSync(dir,{recursive:true});
  const pane={host:{id:"h",home},session:{agent:"claude",kind:"path",value:file}};
  const reads=[];
  const Android={call(n, op, data){
    const {cmd}=JSON.parse(data);
    assert.equal(op,"exec");
    assert(cmd.includes(home.replaceAll("'","'\\''")));
    const request=cmd.match(/head -c (\d+)/);
    if(request) {
      assert(Number(request[1])<=max);
      reads.push(Number(request[1]));
    }
    const output=execFileSync("/bin/sh",["-c",cmd],{maxBuffer:2*1024*1024,encoding:"utf8",timeout:3000});
    ctx.reply(n,output);
  }};
  const ctx=vm.createContext({window:{Android},Android,TextDecoder,TextEncoder,atob,console});
  vm.runInContext(fs.readFileSync(path.join(assets,"remote.js"),"utf8"),ctx);
  const texts=rows=>Array.from(rows||[],r=>r.text);
  const read=(state,older=false)=>ctx.transcript(pane,state,older);
  try {
    let state={};
    fs.writeFileSync(file,full);
    const initial=await read(state);
    assert.equal(initial.length,793);
    assert.equal(await read(state),initial);
    assert.deepEqual(reads,[max]);
    assert.deepEqual(texts(await read(state,true)),sequence);
    assert.equal(state.offset,0);
    assert.deepEqual(reads,[max,Buffer.byteLength(full)-max]);
    log("991000 bytes, 1000 rows. Tail 793, earlier 207, ordered and unique. Unchanged poll reads metadata only.");
    const extra=row("继续🙂").trimEnd();
    fs.appendFileSync(file,extra);
    assert.deepEqual(texts(await read(state)).slice(-2),[sequence.at(-1),"继续🙂"]);
    fs.appendFileSync(file,"\n"+row("继续🙂"));
    assert.deepEqual(texts(await read(state)),sequence.concat(["继续🙂","继续🙂"]));
    assert(reads.at(-1)<256);
    log("Incremental append, identical prompts preserved, no duplicate unterminated final line. Range bytes",reads);
    // Deliberately place the left byte of the first read inside the emoji.
    const first=row("最早");
    const split=row("跨页🙂没有乱码");
    const last=row("最新");
    const left=Buffer.from(split).indexOf("🙂")+2;
    const filler=max+left-Buffer.byteLength(split+meta(0)+last);
    fs.writeFileSync(file,first+split+meta(filler)+last);
    state={};
    assert.deepEqual(texts(await read(state)),["最新"]);
    assert.equal(state.offset,Buffer.byteLength(first)+left);
    assert.deepEqual(texts(await read(state,true)),["最早","跨页🙂没有乱码","最新"]);
    log("UTF-8 split inside emoji, byte-exact recovery");
    fs.writeFileSync(file,row("跨过元数据")+meta(max-80)+meta(max-80)+row("尾部"));
    state={};
    await read(state);
    for(let i=0; state.offset && i<5; ++i) await read(state,true);
    assert.deepEqual(texts(state.rows),["跨过元数据","尾部"]);
    fs.writeFileSync(file,row("更早")+meta(max*3)+row("末尾"));
    state={};
    await read(state);
    for(let i=0;state.offset&&i<6;++i) await read(state,true);
    assert.deepEqual(texts(state.rows),["更早","末尾"]);
    assert.equal(state.incomplete,true);
    log("Metadata-only ranges and oversized line do not hide the oldest valid row");
    fs.writeFileSync(file,full);
    state={};
    await read(state);
    fs.writeFileSync(file+".new",full.replaceAll("entry-","other-"));
    fs.renameSync(file+".new",file);
    await assert.rejects(read(state,true),/会话文件已变化/);
    const rotated=await read(state);
    assert(rotated.every(r=>r.text.startsWith("other-")));
    fs.writeFileSync(file,row("重置"));
    assert.deepEqual(texts(await read(state)),["重置"]);
    log("Same-size replacement and truncation reset the window");
    const codex=path.join(home,".codex/sessions/2026/rollout-test-sample-1234.jsonl");
    fs.mkdirSync(path.dirname(codex),{recursive:true});
    const message=text=>JSON.stringify({type:"response_item",payload:{type:"message",role:"assistant",content:[{type:"output_text",text}]}})+"\n";
    fs.writeFileSync(codex,message("第一条")+"null\n"+meta(max-60)+message("最后一条"));
    pane.session={agent:"codex",kind:"id",value:"sample-1234"};
    await read(state);
    while(state.offset) await read(state,true);
    assert.deepEqual(texts(state.rows),["第一条","最后一条"]);
    log("Codex lookup by ID, malformed rows ignored, no prior Claude rows");
  } finally {fs.rmSync(home,{recursive:true,force:true});}
}
async function uiTests() {
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium",args:["--no-sandbox","--disable-background-networking"]});
  const errors=[];
  try {
    const p=await browser.newPage({viewport:{width:394,height:811},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
    p.setDefaultTimeout(4000);
    p.on("pageerror",e=>errors.push(e.message));
    await p.route("**/*",r=>{
      const u=new URL(r.request().url());
      if(u.origin==="https://heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname))
        return r.fulfill({path:path.join(assets,path.basename(u.pathname))});
      errors.push("Unexpected request");return r.abort();
    });
    const fixture=row("最早一条 · 检查同步报告")+row("同步成功，日志和草稿都保留了。","assistant")+
      meta(398000)+meta(398000)+Array.from({length:16},(_,i)=>row(
        i%2?"第 "+i+" 次检查完成，没有重复处理。":"检查批次 "+i+"，保留回归结果。",i%2?"assistant":"user")).join("");
    let data=Buffer.from(fixture), slow=false, fail=false;
    const ranges=[];
    await p.exposeFunction("historyFixture",async cmd=>{
      const match=/^tail -c \+(\d+).*head -c (\d+)/.exec(cmd);
      const stamp="1:2:"+data.length+":2026-01-01\n";
      if(!match)return stamp;
      const start=Number(match[1])-1,count=Number(match[2]);
      ranges.push({start,count});
      assert(count<=max);
      if(fail) {fail=false;throw Error("fixture read failed");}
      const result=data.subarray(start,start+count).toString("base64")+"\n"+stamp;
      if(slow)await new Promise(resolve=>setTimeout(resolve,400));
      return result;
    });
    await p.goto("https://heeler.invalid/index.html");
    await p.getByRole("button",{name:"试用演示"}).tap();
    await p.evaluate(()=>{
      const pane=hosts.flatMap(h=>h.items).find(a=>a.name==="Auth Service");
      pane.session={agent:"claude",kind:"path",value:pane.host.home+"/.claude/projects/example.jsonl"};
      window.Android={call(id,op,raw){
        if(op!=="exec")return reply(id,null,"unexpected "+op);
        historyFixture(JSON.parse(raw).cmd).then(value=>reply(id,value),err=>reply(id,null,err.message));
      }};
      demo=false;
      window.testPane=pane;
      openPane(pane,"chat");
    });
    const top=async()=>p.locator("#screen").evaluate(e=>e.scrollTop=0);
    const button=p.locator(".chat-earlier");
    const first=p.locator("[data-message]").first();
    const shot=async name=>{
      if(!process.env.EARLIER_QA)return;
      fs.mkdirSync(process.env.EARLIER_QA,{recursive:true});
      await p.screenshot({path:path.join(process.env.EARLIER_QA,name+".png")});
    };
    await button.waitFor();
    await top();
    await p.fill("#draft","草稿不变");
    await p.locator("#draft").blur();
    await top();
    await shot("01-earlier");
    assert.equal(ranges.length,1);
    fail=true;
    await button.tap();
    await p.getByRole("button",{name:"重试加载更早的消息"}).waitFor();
    assert.equal(await p.locator("[data-message]").count(),16);
    const anchor=await first.boundingBox();
    const count=ranges.length;
    slow=true;
    await button.tap();
    assert(await button.isDisabled());
    await button.evaluate(e=>e.click());
    await p.getByText("最早一条 · 检查同步报告",{exact:true}).waitFor();
    slow=false;
    const aligned=await p.locator("[data-message]").nth(2).boundingBox();
    assert(Math.abs(aligned.y-anchor.y)<=1.1,"anchor drift "+(aligned.y-anchor.y));
    assert.equal(ranges.length,count+1);
    assert.equal(await button.count(),0);
    assert.equal(await p.inputValue("#draft"),"草稿不变");
    await top();await shot("02-first");
    log("Tap, retry, rapid second tap, draft intact, anchor drift",Math.abs(aligned.y-anchor.y),"CSS px");
    data=Buffer.from(full);
    await p.evaluate(()=>openPane(testPane,"chat"));
    await button.waitFor();
    let taps=0;
    while(await button.count()&&taps++<12) {
      await top();
      const before=await first.innerText();
      await button.tap();
      await p.waitForFunction(old=>document.querySelector("[data-message]")?.innerText!==old,before);
      assert((await p.locator("[data-message]").count())<=300);
    }
    await top();
    assert((await first.innerText()).startsWith("entry-0000"));
    assert.equal(await button.count(),0);
    assert(await p.locator(".chat-newer").count());
    await p.locator(".chat-newer").tap();
    assert((await first.innerText()).startsWith("entry-0100"));
    await p.locator(".chatJump [aria-label='下一条消息']").evaluate(e=>{
      e.dispatchEvent(new PointerEvent("pointerdown",{isPrimary:true,button:0,bubbles:true}));
    });
    await p.waitForFunction(()=>!document.querySelector(".chat-newer"));
    assert((await p.locator("[data-message]").last().innerText()).startsWith("entry-0999"));
    log("First row reachable after",taps,"taps, DOM ≤300 rows, newer page and long-press latest");
    data=Buffer.from(fixture);
    await p.evaluate(()=>openPane(testPane,"chat"));
    await button.waitFor();await top();slow=true;
    await button.tap();
    await p.evaluate(()=>{testPane.session.value=testPane.host.home+"/.claude/projects/different.jsonl";});
    await p.waitForTimeout(600);
    assert.equal(await p.locator("[data-message]").count(),0);
    assert.match(await p.locator("#screen").innerText(),/目标已改变/);
    slow=false;
    await p.evaluate(()=>openPane(testPane,"chat"));
    await button.waitFor();await top();slow=true;
    await button.tap();
    await p.evaluate(()=>{
      demo=true;
      openPane(hosts.flatMap(h=>h.items).find(a=>a.name==="Inventory"),"chat");
    });
    await p.waitForTimeout(600);
    assert.match(await p.locator("#screen").innerText(),/reconcile/);
    assert.doesNotMatch(await p.locator("#screen").innerText(),/检查同步报告/);
    assert.deepEqual(errors,[]);
    log("Changed session and switched pane reject late results, no page errors");
  } finally {await browser.close();}
}
(async()=>{await readTests();if(!process.env.READ_ONLY)await uiTests();})().catch(error=>{console.error(error);process.exitCode=1;});
