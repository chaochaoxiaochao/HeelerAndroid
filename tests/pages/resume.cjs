// Touch regressions for the two iOS resume recordings, using bundled demo data.
const {chromium}=require("playwright"),path=require("node:path"),assert=require("node:assert/strict"),fs=require("node:fs");
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium",args:["--no-sandbox"]});
 const out=process.env.RESUME_QA;
 try {
  for(const [width,height] of [[390,844],[320,640],[844,390]]) {
   const p=await b.newPage({viewport:{width,height},hasTouch:true,isMobile:true,locale:"zh-CN"});
   const errors=[];
   p.on("pageerror",e=>errors.push(e.message));
   const shot=async name=>{
    await p.waitForTimeout(245);
    if(out) {fs.mkdirSync(out,{recursive:true});await p.screenshot({path:path.join(out,width+"-"+name+".png")})}
   };
   try {
    p.setDefaultTimeout(3500);
    await p.route("**/*",r=>r.fulfill({path:path.resolve(__dirname,"../../assets",path.basename(r.request().url()))}));
    await p.goto("https://heeler.invalid/index.html");
    const tap=name=>p.getByRole("button",{name,exact:true}).first().tap();
    await tap("试用演示");await tap("新建");await shot("01-create");
    await tap("恢复对话");await shot("02-list");
    await p.fill("#historySearch","测试");
    assert.equal(await p.locator("#historyList .cell").count(),1);
    await p.locator("#historyList .cell").first().tap();
    await shot("03-preview");
    await tap("返回对话列表");
    assert.equal(await p.inputValue("#historySearch"),"测试");
    await tap("关闭");
    assert.equal(await p.locator("#rows .row").count(),12);
    console.log("PASS",width,"Search / preview / back / cancel without launch");
    await p.locator("#rows .row").first().tap();
    await tap("对话");
    // Real Chromium composition, including the race after inserting a path.
    const ime=await p.context().newCDPSession(p);
    await p.locator(".chat-file").first().tap();
    await tap("文件操作");await tap("将路径添加到消息");
    assert.equal(await p.inputValue("#draft"),"out/report");
    await p.fill("#draft","/");
    await ime.send("Input.imeSetComposition",{text:"re",selectionStart:2,selectionEnd:2});
    assert.equal(await p.evaluate(()=>document.querySelector("#draft").composing),true);
    assert.equal(await p.locator(".send").isDisabled(),true);
    assert.equal(await p.evaluate(()=>current.messages.length),2);
    await shot("04-command");await tap("/resume");
    assert.equal(await p.inputValue("#draft"),"/resume");
    assert.equal(await p.evaluate(()=>current.messages.length),2);
    assert.equal(await p.locator(".send").isEnabled(),true);
    console.log("PASS",width,"IME prediction during /re, explicit completion alone does not send");
    await tap("发送");
    assert.equal(await p.evaluate(()=>current.messages.length),2);
    assert.equal(await p.locator("#historyList .cell:disabled").count(),1);
    await shot("05-picker");
    await p.locator("#historyList .cell:enabled").first().tap();
    await shot("06-confirm"); await tap("确认恢复"); await shot("07-resumed");
    assert.equal(await p.evaluate(()=>current.name),"修复导出中的引号");
    assert.equal(await p.inputValue("#draft"),"");
    await tap("返回");
    assert.equal(await p.locator("#rows .row").count(),13);
    console.log("PASS",width,"Slash suggestion / current locked / switch once / draft isolated");
    const opened=await p.evaluate(()=>targetID(hosts[0].items[0]));
    const held=p.locator("#historyList .cell").filter({hasText:"前往 Agent · 修复导出中的引号"});
    await tap("新建");await tap("恢复对话");
    assert.equal(await held.count(),1);
    await held.tap();
    assert.equal(await p.evaluate(()=>targetID(current)),opened);
    assert.equal(await p.evaluate(()=>mode),"chat");
    assert.equal(await p.locator("#historyPreview").count(),0);
    const slash=async()=>{await p.fill("#draft","/resume");await tap("发送")};
    await slash();
    assert.equal(await p.locator("#historyList .cell:disabled").count(),1);
    assert.match(await p.locator("#historyList .cell:disabled").innerText(),/当前对话/);
    await p.locator("#historyList .cell:enabled").first().tap();
    await tap("确认恢复");
    const second=await p.evaluate(()=>targetID(current));
    assert.notEqual(second,opened);
    await slash();
    // Replace the occupant, keeping its pane key, title and conversation ID.
    await p.evaluate(()=>{
      const h=current.host,i=h.items.findIndex(x=>x.session?.value==="rounding");
      h.items[i]={...h.items[i],terminal:"replacement"};
    });
    await held.tap();
    assert.equal(await p.evaluate(()=>targetID(current)),second);
    assert.match(await p.locator("#toast").textContent(),/目标已改变/);
    await p.locator("#toast:empty").waitFor({state:"attached",timeout:5500});
    assert.equal(await p.locator("#historyList").count(),1);
    await tap("关闭");await slash();
    // An inventory poll can replace JS objects without changing their identity.
    await p.evaluate(()=>{current.host.items=current.host.items.map(x=>({...x}))});
    await held.tap();
    assert.equal(await p.evaluate(()=>current.terminal),"replacement");
    assert.equal(await p.evaluate(()=>mode),"chat");
    assert.equal(await p.evaluate(()=>current.host.items.filter(x=>x.agent).length),10);
    await tap("返回");
    console.log("PASS",width,"Jump to occupied conversation, stale terminal rejected, fresh identity accepted");
    await tap("新建");await tap("恢复对话");
    assert.equal(await p.locator("#historyList .cell").filter({hasText:"前往 Agent"}).count(),2);
    await p.selectOption("#historyHost","1");
    await p.locator("#historyList .cell").first().tap();
    await tap("确认恢复");
    assert.equal(await p.evaluate(()=>current.host.name),"Build Server");
    assert.deepEqual(errors,[]);
    console.log("PASS",width,"Host selection / active session isolated / confirmed launch on selected host");
    if(width===390) {
     assert.deepEqual(await p.evaluate(()=>{
       const h={id:"owner-host"},id="abcde123-1234-1234-1234-123456789abc";
       const tmux=fromTmux(h,["%3","work","Claude","claude","/x","app=claude:state=running","$0",
         "72","0","123","@7","900","0","",JSON.stringify({session:id.toUpperCase(),pid:72,start:"Thu Nov 12 06:01:00 2026"})].join("\t"))[0];
       const pathPane={host:h,agent:true,kind:"codex",session:{agent:"codex",kind:"path",value:"/x/rollout-2026-"+id+".jsonl"}};
       const count=kind=>historyOwners(h,{kind,id}).length;
       h.items=[tmux,pathPane,{...pathPane,host:{id:"elsewhere"}}];
       const counts=[count("claude"),count("codex")];
       h.items.push({...tmux,key:"duplicate"});
       counts.push(count("claude"));
       h.items=[{...tmux,tmuxSession:"{broken"},{...pathPane,session:{...pathPane.session,value:"/x/unrelated-"+id+".jsonl"}}];
       return [...counts,count("claude"),count("codex")];
     }),[1,1,2,0,0]);
     console.log("PASS",width,"tmux JSON hint, path, agent kind, host, case, malformed and duplicate records");
    }
   }catch(e){await shot("failure");console.error(errors);throw e}
   finally{await p.close()}
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
