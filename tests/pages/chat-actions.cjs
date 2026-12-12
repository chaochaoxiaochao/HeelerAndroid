// Run with Playwright + Chromium. Selection menu callbacks are tested through
// WebView's JS interface; verify OS toolbar placement separately on a device.
const { chromium } = require("playwright");
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const assets = path.resolve(__dirname, "../../assets");
const out = process.env.CHAT_ACTIONS_QA;
if (out) fs.mkdirSync(out, {recursive:true});
let n = 0;
function ok(title) { console.log("PASS", ++n, title); }

async function run() {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || "/usr/bin/chromium",args:["--no-sandbox"]});
  try {
    const p = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(3500);
    const errors=[];
    p.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
    await p.route("**/*", r=>r.fulfill({path:path.join(assets,path.basename(r.request().url()))}));
    const shot = async name => {
      if (!out) return;
      await p.waitForTimeout(350);
      await p.screenshot({path:path.join(out,name+".png")});
    };
    const tap = label=>p.getByRole("button",{name:label,exact:true}).first().tap();
    await p.goto("https://heeler.invalid/index.html");
    await tap("试用演示");
    await p.locator("#rows button.row").first().tap();
    await tap("对话");
    await p.evaluate(()=>{
      window.copies = [];
      window.Android = {call(n,op,raw) {
        if (!n) return;
        if (op === "copy") {copies.push(JSON.parse(raw).text);reply(n,true)}
        else reply(n,null,"Unexpected "+op);
      }};
      window.choose = selector => {
        const node = document.querySelector(selector).firstChild;
        const sel = window.getSelection();
        sel.removeAllRanges();
        const r = document.createRange();
        r.setStart(node,0);
        r.setEnd(node,Math.min(node.length,5));
        sel.addRange(r);
        return chatSelectionToken();
      };
    });
    await shot("01-report-link");
    await p.locator(".chat-file").tap();
    await p.locator(".chat-file-preview pre").waitFor();
    assert.match(await p.locator(".chat-file-preview pre").innerText(),/12 项/);
    await shot("02-preview");
    await tap("文件操作");
    await shot("03-preview-menu");
    await tap("复制路径");
    assert.match(await p.evaluate(()=>copies.at(-1)),/^\/Users\/.*\/out\/report$/);
    await tap("完成");
    assert.equal(await p.inputValue("#draft"),"");
    ok("Open report → copy absolute path → Done leaves draft alone");
    await p.fill("#draft","请读XX，谢谢");
    await p.evaluate(()=>$("#draft").setSelectionRange(2,4));
    await p.locator(".chat-file").tap();
    await tap("文件操作");
    await tap("将路径添加到消息");
    assert.equal(await p.inputValue("#draft"),"请读out/report，谢谢");
    assert.equal(await p.locator("[data-message]").count(),2);
    await shot("04-insert-draft");
    ok("Insert relative path at current selection without sending");
    await p.locator(".chat-file").tap();
    await tap("文件操作");
    await p.evaluate(()=>{window.before=hosts;hosts=[]});
    await tap("将路径添加到消息");
    assert.equal(await p.inputValue("#draft"),"请读out/report，谢谢");
    await p.evaluate(()=>{hosts=window.before});
    ok("Removed host refuses insertion");
    const m=await p.evaluate(()=>choose(".chat-answer b"));
    assert.ok(m);
    assert.ok(await p.evaluate(key=>copyChatSelection(key,false),m));
    assert.ok(await p.evaluate(()=>copies.at(-1)===example));
    ok("Partial selection copies complete unmodified Markdown");
    const code=await p.evaluate(()=>choose(".chat-answer pre code"));
    assert.ok(code);
    await shot("05-code-selection");
    assert.ok(await p.evaluate(key=>copyChatSelection(key,true),code));
    assert.ok(await p.evaluate(()=>copies.at(-1)===$(".chat-answer pre code").textContent));
    ok("Code copy preserves indentation without fences or language label");
    assert.equal(await p.evaluate(()=>{
      choose(".me");
      window.getSelection().extend($(".chat-answer b").firstChild,1);
      return chatSelectionToken();
    }),"");
    ok("Cross-message selection gets no message action");
    const old=await p.evaluate(()=>choose(".me"));
    await tap("返回");
    await p.locator("#rows button.row").first().tap();
    await p.locator("#screen.chat").waitFor();
    await p.evaluate(()=>choose(".me"));
    assert.equal(await p.evaluate(key=>copyChatSelection(key,false),old),false);
    assert.equal(await p.evaluate(()=>copies.length),3);
    ok("Stale menu token refused even after reopening same conversation");
    const safety = await p.evaluate(()=>{
      const div=document.createElement("div");
      div.innerHTML = formatChat("## Hello\n\n**<script>**\n\n~~~<script>\n<img src=x>\n~~~\n\nsrc/code.js:12, ../escape.txt /etc/passwd https://a/x.txt \x60foo/../x\x60 ./lib/a.go \x60docs/README\x60");
      return [div.querySelectorAll("script,img").length,[...div.querySelectorAll(".chat-file")].map(x=>x.dataset.chatFile)];
    });
    assert.deepEqual(safety,[0,["src/code.js","lib/a.go","docs/README"]]);
    ok("HTML inert; rejects URLs, absolute paths and traversal");
    await fileReaderTest(p);
    await p.evaluate(()=>getSelection().removeAllRanges());
    for(const [width,height] of [[320,640],[844,390]]) {
      await p.setViewportSize({width,height});
      await p.locator(".chat-file").tap();
      await tap("文件操作");
      await shot("06-menu-"+width);
      assert.ok(await p.evaluate(()=>{const r=$(".chat-file-menu").getBoundingClientRect();return r.right<=innerWidth && r.left>=0 && r.bottom<=innerHeight}));
      await tap("完成");
      ok("Preview menu fits "+width+"x"+height);
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
}
async function fileReaderTest(p) {
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"chat file '"));
  try {
    const cwd=path.join(tmp,"work");
    fs.mkdirSync(cwd);
    fs.writeFileSync(path.join(tmp,"outside.txt"),"unrelated");
    fs.writeFileSync(path.join(cwd,"中文.txt"),"Hello 中文\n");
    fs.symlinkSync(path.join(tmp,"outside.txt"),path.join(cwd,"link.txt"));
    fs.symlinkSync(tmp,path.join(cwd,"other"));
    fs.writeFileSync(path.join(cwd,"bin.txt"),Buffer.from([0,1,2]));
    fs.writeFileSync(path.join(cwd,"big.txt"),Buffer.alloc(262145,65));
    const read=async rel=>{
      const cmd=await p.evaluate(([root,ref])=>chatFileCommand(root,ref),[cwd,rel]);
      return execFileSync("/bin/sh",["-c",cmd],{timeout:2000,encoding:"utf8",stdio:["ignore","pipe","pipe"]});
    };
    assert.equal(await read("中文.txt"),"Hello 中文\n");
    for(const rel of ["link.txt","other/outside.txt","../outside.txt","bin.txt","big.txt","/etc/passwd"]) await assert.rejects(read(rel));
    ok("Actual file command: UTF-8, quoted directory, symlinks, traversal, binary and size safety");
  } finally {fs.rmSync(tmp,{recursive:true,force:true})}
}
run().catch(e=>{console.error(e);process.exitCode=1});
