"use strict";
// Real button taps on the packaged UI. The Android bridge replies with synthetic
// data only. No shell command, user credential or network connection is used.
const assert = require("node:assert/strict");
const path = require("node:path");
const {chromium} = require("playwright");

function fixture() {
  const host = {
    id:"fixture", name:"Fixture", addr:"test.invalid", port:22, user:"test", home:"/test",
    socket:"/test/socket", online:true, backends:["Tmux"], lastGit:Date.now(),
  };
  const row = {id:"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",kind:"codex",cwd:"/test",title:"Saved",time:1000};
  function line(n,name,kind="codex",session="",server=888,cwd="/test") {
    return ["%"+n,"work",name,kind,cwd,kind==="bash"?"":"app="+kind+":state=idle","$0",
      "10"+n,"0",server,"@"+n,"88888","0","",session,"$A"].join("\t");
  }
  const origin=line(1,"Origin","claude");
  const result=line(9,"New","codex",row.id);
  window.stub={
    origin, result, row, owner:line(3,"Active","codex",row.id),
    shell:line(9,"Different","bash","",999), otherServer:line(9,"Replacement","codex",row.id,999),
    wrongSession:line(9,"Unrelated","codex","bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"),
    wrongPath:line(9,"Moved","codex",row.id,888,"/other"),
    wrongProgram:line(9,"Other","claude",row.id), noHint:line(9,"No hint"),
    lines:[origin], after:result, ops:[], receipt:"888:88888:$0:@9:%9:109:0"
  };
  window.Android={call(n,op,body){
    const {cmd=""}=JSON.parse(body);
    let result="", label=op;
    const answer=(value,error)=>queueMicrotask(()=>reply(n,value,error));
    if(op==="exec"){
      if(cmd.endsWith(" list")){
        label="list"; result=JSON.stringify([row]);
      } else if(cmd.includes(" preview '")){
        label="preview";
        result=JSON.stringify({directory:["1","2"],body:JSON.stringify({
          type:"response_item",payload:{type:"message",role:"user",content:"Preview"}
        })});
      } else if(cmd.includes(" launch '") || cmd.startsWith("tmux new-session")){
        if (!cmd.includes(tmuxIDFormat)) throw Error("Missing tmux creation identity");
        label=cmd.includes(" launch '")?"launch":"new";
        if(stub.conflict && label==="launch"){
          stub.ops.push(label);
          stub.lines.push(stub.conflict);
          if(stub.competitor)stub.lines.push(stub.result);
          if(stub.holdRefresh)stub.hold="inventory";
          return answer(null,"RESUME_ACTIVE\n");
        }
        result=stub.receipt;
        if([stub.shell,stub.otherServer].includes(stub.after))stub.lines=[];
        if(stub.competitor)stub.lines.push(stub.owner);
        stub.lines.push(stub.after);
      } else if(cmd.startsWith("if command -v tmux")){
        label="inventory";
        if(stub.moveHost && stub.ops.includes("launch"))host.port++;
        result="tmux\n"+stub.lines.join("\n")+"\n101 101\n103 103\n109 109\n";
      } else if(cmd.includes("__HEELER_CORE__"))label="core-check";
      else if(cmd.includes("capture-pane")){label="screen";result="Fixture";}
      else throw Error("Unexpected exec");
    } else if(!["open","close","resize"].includes(op)) throw Error("Unexpected "+op);
    stub.ops.push(label);
    if(stub.hold===label){stub.hold=null;stub.release=error=>answer(result,error);return;}
    answer(result);
  }};
  demo=false;
  hosts=[host];
  host.items=fromTmux(host,origin+"\n101 101\n");
  go(0);
}

(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium",args:["--no-sandbox"]});
  try {
    const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:"zh-CN"});
    p.setDefaultTimeout(4500);
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    await p.route("**/*",r=>{
      const url=new URL(r.request().url());
      if(url.host!=="heeler.invalid")return r.abort();
      return r.fulfill({path:path.resolve(__dirname,"../../assets",path.basename(url.pathname))});
    });
    await p.goto("https://heeler.invalid/index.html");
    const tap=name=>p.getByRole("button",{name,exact:true}).first().tap();
    const ops=()=>p.evaluate(()=>stub.ops);
    const first=()=>p.locator("#rows .row").first().tap();
    const preview=async()=>{
      await tap("新建");await tap("恢复对话");await p.locator("#historyList .cell").first().tap();
      await p.locator("#resumeAction button").waitFor();
    };
    const create=async()=>{
      await tap("新建");await tap("新建 Agent");
      await p.selectOption("#kind","codex");await p.fill("#title","New");await tap("创建");
    };
    const idle=()=>p.waitForFunction(()=>!overlay.childElementCount);
    // The terminal attaches after its font loads. Give a wrong attach the same time to show.
    const attached=expected=>expected?p.waitForFunction(()=>stub.ops.includes("open")):p.waitForTimeout(350);
    const reset=async()=>{
      if(await p.evaluate(()=>!!current))await tap("返回");
      await p.evaluate(fixture);
    };

    await tap("试用演示");await first();await tap("对话");
    await p.fill("#draft","Draft A");await tap("Auth Service");
    assert.equal(await p.inputValue("#draft"),"");
    await p.fill("#draft","Draft B");await tap("Storefront");
    assert.equal(await p.inputValue("#draft"),"Draft A");
    await p.evaluate(()=>{const h=hosts[1];h.items=h.items.map(x=>({...x,terminal:"replacement"}))});
    await tap("Auth Service");
    assert.equal(await p.inputValue("#draft"),"Draft A");
    assert.match(await p.locator("#toast").innerText(),/目标已改变/);
    console.log("PASS cross-host drafts isolated and replaced switch target rejected");

    assert.deepEqual(await p.evaluate(()=>{
      const h={};
      const core={id:"c1",socket:"/test.sock",session:"default"};
      const record={id:"1",core,terminal:"t1",workspace:"w1"};
      const check=(backend,change={})=>{
        h.items=[{...record,host:h,agent:true,kind:"codex",cwd:"/test",backend,...change}];
        return !!createdPane(h,record,backend,"/test","codex");
      };
      return [check("herdr"),check("herdr",{terminal:"t2"}),check("herdr",{workspace:"w2"}),
        check("core"),check("core",{core:{...core,id:"c2"}}),check("core",{core:{...core,socket:"/new.sock"}})];
    }),[true,false,false,true,false,false]);
    console.log("PASS Herdr terminal/workspace and Core server/socket identity checks");

    for(const variant of ["shell","otherServer","wrongSession","wrongPath","wrongProgram","badReceipt","competitor","moveHost","result"]){
      await reset();await preview();
      await p.evaluate(v=>{
        if(v==="badReceipt")stub.receipt="%9";
        else if(v==="competitor" || v==="moveHost")stub[v]=true;
        else stub.after=stub[v];
      },variant);
      await tap("确认恢复");
      if(variant==="badReceipt" || variant==="moveHost") {
        await p.waitForFunction(()=>/无法确认|目标已改变/.test(document.querySelector("#resumeAction")?.innerText));
        await tap("关闭");
      } else await idle();
      await attached(variant==="result");
      const events=await ops();
      assert.ok(events.indexOf("inventory")>=0 && events.indexOf("inventory")<events.indexOf("launch"));
      assert.equal(events.filter(x=>x==="launch").length,1);
      assert.equal(events.includes("open"),variant==="result",variant);
      assert.equal(await p.evaluate(()=>current?.name||""),variant==="result"?"New":"");
      console.log("PASS resume",variant);
    }
    for(const variant of ["shell","otherServer","wrongPath","wrongProgram","result"]){
      await reset();await p.evaluate(v=>stub.after=stub[v],variant);await create();await idle();await attached(variant==="result");
      assert.equal((await ops()).includes("open"),variant==="result",variant);
      console.log("PASS new Agent",variant);
    }
    await reset();await preview();await p.evaluate(()=>stub.lines.push(stub.owner));await tap("确认恢复");
    await p.locator("#historyList .cell").filter({hasText:"前往 Agent"}).waitFor();
    assert.ok(!(await ops()).includes("launch"));
    await p.locator("#historyList .cell").first().tap();
    assert.equal(await p.evaluate(()=>current.name),"Active");
    console.log("PASS new owner at confirmation offered for explicit jump without duplicate launch");

    for(const hint of ["owner","noHint","multiple"]){
      await reset();await preview();await p.evaluate(k=>{
        stub.conflict=k==="noHint"?stub.noHint:stub.owner;
        stub.competitor=k==="multiple";
      },hint);
      await tap("确认恢复");
      assert.ok(!await p.evaluate(()=>!!current));
      if(hint==="owner"){
        const link=p.locator("#historyList .cell").filter({hasText:"前往 Agent"});
        await link.waitFor();
        assert.ok(!(await ops()).includes("open"));
        await link.tap();
        assert.equal(await p.evaluate(()=>current.name),"Active");
      }else if(hint==="multiple"){
        await p.locator("#historyList .cell:disabled").filter({hasText:"多个 Agent"}).waitFor();
        assert.equal(await p.locator("#historyList .cell:enabled").count(),0);
        assert.ok(!(await ops()).includes("open"));
        await tap("关闭");
      }else{
        await p.locator("#resumeAction").filter({hasText:"正在运行"}).waitFor();
        assert.equal(await p.locator("#resumeAction button").count(),0);
        assert.ok(!(await ops()).includes("open"));
        await tap("返回对话列表");
        await p.locator("#historyList .cell").first().tap();
        await p.locator("#resumeAction button").waitFor();
        await tap("关闭");
      }
      assert.equal((await ops()).filter(x=>x==="launch").length,1);
      console.log("PASS cross-device conflict without implicit retry or jump",hint);
    }

    for(const variant of ["close","moveHost","offline"]){
      await reset();await preview();
      await p.evaluate(()=>{stub.conflict=stub.owner;stub.holdRefresh=true});
      await tap("确认恢复");await p.waitForFunction(()=>!!stub.release);
      assert.equal(await p.locator("#resumeAction button").count(),0);
      if(variant==="close"){await tap("关闭");await first()}
      await p.evaluate(v=>{
        if(v==="moveHost")hosts[0].port++;
        stub.release(v==="offline"?"Disconnected":null);
      },variant);
      await p.waitForFunction(()=>!resumeInFlight.size);
      if(variant==="close"){
        assert.equal(await p.evaluate(()=>current.name),"Origin");
        assert.equal(await p.locator(".sheet").count(),0);
      }else{
        assert.match(await p.locator("#resumeAction").innerText(),/正在运行/);
        assert.equal(await p.locator("#resumeAction button").count(),0);
        assert.ok(!await p.evaluate(()=>!!current));
        await tap("关闭");
      }
      assert.equal((await ops()).filter(x=>x==="launch").length,1);
      await attached(variant==="close");
      assert.equal((await ops()).filter(x=>x==="open").length,variant==="close"?1:0);
      console.log("PASS conflict refresh cannot reopen a dismissed sheet or re-enable launch",variant);
    }

    await reset();await preview();await p.evaluate(()=>stub.conflict=stub.owner);
    await tap("确认恢复");
    const occupied=p.locator("#historyList .cell").filter({hasText:"前往 Agent"});
    await occupied.waitFor();
    await p.evaluate(()=>{stub.conflict=null;stub.lines=[stub.origin];return inventory(hosts[0])});
    await occupied.tap();
    assert.ok(!await p.evaluate(()=>!!current));
    await p.fill("#historySearch","Saved");
    await p.locator("#historyList .cell").first().tap();
    await p.locator("#resumeAction button").waitFor();
    assert.equal((await ops()).filter(x=>x==="launch").length,1);
    await tap("确认恢复");await idle();
    assert.equal((await ops()).filter(x=>x==="launch").length,2);
    assert.equal(await p.evaluate(()=>current.name),"New");
    console.log("PASS vanished owner rejects a stale jump and allows fresh preview and explicit retry");

    // Two hosts can have identical tmux identities and the same transcript UUID.
    await reset();await p.evaluate(()=>{
      hosts.push({...hosts[0],id:"second",name:"Second",addr:"second.invalid",items:[]});
      stub.hold="launch";stub.after=stub.noHint;
    });
    await preview();await tap("确认恢复");await p.waitForFunction(()=>!!stub.release);
    await tap("返回对话列表");await p.selectOption("#historyHost","1");
    await p.evaluate(()=>stub.release());await p.waitForFunction(()=>!resumeInFlight.size);
    await p.evaluate(()=>Promise.all(hosts.map(inventory)));
    assert.equal(await p.inputValue("#historyHost"),"1");
    await p.fill("#historySearch","Saved");
    await p.locator("#historyList .cell:enabled").waitFor();
    await p.selectOption("#historyHost","0");
    await p.locator("#historyList .cell:disabled").filter({hasText:"已请求恢复"}).waitFor();
    assert.equal((await ops()).filter(x=>x==="launch").length,1);
    assert.ok(!(await ops()).includes("open"));
    await tap("关闭");
    console.log("PASS late receipt tracks the original host after switching to an identical pane elsewhere");

    await reset();await preview();await p.evaluate(()=>stub.after=stub.noHint);await tap("确认恢复");
    await idle();assert.equal(await p.evaluate(()=>current.name),"No hint");await tap("返回");
    await tap("新建");await tap("恢复对话");await p.locator("#historyList .cell:disabled").waitFor();
    assert.equal((await ops()).filter(x=>x==="launch").length,1);
    await tap("关闭");console.log("PASS matching live tmux pane without session hint prevents repeat launch");

    for(const hold of ["inventory","launch"]){
      await reset();await preview();await p.evaluate(label=>stub.hold=label,hold);await tap("确认恢复");
      await p.waitForFunction(()=>!!stub.release);await tap("关闭");await first();
      await p.evaluate(()=>stub.release());await p.waitForTimeout(80);
      assert.equal(await p.evaluate(()=>current.name),"Origin");
      assert.equal((await ops()).includes("launch"),hold==="launch");
      assert.equal((await ops()).filter(x=>x==="open").length,1);
      console.log("PASS canceled",hold,"does not hijack a later selection");
    }
    await reset();await first();
    if(await p.locator('[aria-label="对话"]').count())await tap("对话");
    await p.fill("#draft","/resume");await tap("发送");
    await p.locator("#historyList .cell:enabled").first().tap();await tap("确认恢复");await idle();
    assert.deepEqual(await p.evaluate(()=>[current.name,mode]),["New","terminal"]);
    assert.deepEqual(errors,[]);
    console.log("PASS slash resume preserves origin through fresh inventory and opens matching pane");
  } finally { await b.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
