// Linux, Node 24, gcc, tmux, Python 3 with SQLite. All data and processes are synthetic.
// HEELER_IOS=/path/to/heeler node tests/functional/devin-pending.cjs
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), os = require("node:os"), vm = require("node:vm");
const {DatabaseSync} = require("node:sqlite");
const {withFixturePage} = require("../pages/approval032.cjs");
const {setTimeout:delay} = require("node:timers/promises");
const {execFileSync} = require("node:child_process");
const root = fs.mkdtempSync(path.join(os.tmpdir(),"heeler-devin-"));
const cwd = path.join(root,"工作区 'two'");
const store = path.join(root,"data/devin/cli");
const lock = path.join(store,"session_locks/active-1.lock");
const pendingDB = path.join(store,"sessions.db");
const binary = path.join(root,"devin");
const env = {HOME:root,TMUX_TMPDIR:root,TERM:"xterm-256color",LC_ALL:"C.UTF-8",SHELL:"/bin/bash",
  PATH:process.env.PATH,LOCK_PATH:lock,EXTRA_LOCK:path.join(store,"session_locks/second.lock")};
const run = (cmd,...args)=>execFileSync(cmd,args,{cwd,env,encoding:"utf8",timeout:8000,stdio:["ignore","pipe","pipe"]});
const tmux = (...args)=>run("tmux","-u","-f","/dev/null",...args);
const sh = cmd=>run("/bin/sh","-c",cmd);
const name = file=>path.join(cwd,file);
const screen = key=>fs.readFileSync(path.resolve(process.env.HEELER_IOS||"upstream",
  "Tests/HeelerTests/ChatFixtures/screens/devin/devin-"+key+".ansi"),"utf8").replace("/tmp/heeler-qa",cwd);
const host = {id:"fixture",online:true};
let ctx, db, pane, count=0, reads=0;
const Android = {call(id,op,raw){
  assert.equal(op,"exec");
  try {
    const cmd=JSON.parse(raw).cmd;
    assert.ok(cmd.includes("python3 -I -S -B -c") && !cmd.includes("send-keys"));
    reads++;
    const output=sh(cmd);
    assert.ok(!output.includes("PRIVATE_FIXTURE"),"transcript escaped probe");
    ctx.reply(id,output);
  } catch (e) {ctx.reply(id,null,e.message);}
}};
ctx = vm.createContext({Android,window:{Android}});
for (const file of ["remote","approval","devin-pending"])
  vm.runInContext(fs.readFileSync(path.resolve(__dirname,"../../assets/"+file+".js"),"utf8"),ctx);
const command = "sleep 2 && echo HEELER_SCOPE_9";
const call = {id:"tool-a",name:"exec",arguments:{command}};
function stage(tool=call,metadata={}) {
  const row = {message_id:"assistant-a",role:"assistant",content:"PRIVATE_FIXTURE",metadata,
    tool_calls:Array.isArray(tool)?tool:[tool]};
  db.prepare("INSERT OR REPLACE INTO message_nodes VALUES ('active-1',2,1,?)").run(JSON.stringify(row));
}
async function until(predicate) {
  for (let i=0;i<160;i++) {if(predicate())return; await delay(25);}
  throw Error("Fixture timeout");
}
async function launch(variant="--process-model=in-process",menu="exec") {
  for(const file of ["ready","second"]) if(fs.existsSync(name(file))) fs.unlinkSync(name(file));
  fs.writeFileSync(name("menu"),screen(menu).replace(/\r?\n/g,"\r\n"));
  const args = pane?["respawn-pane","-k","-t","%0"]:["new-session","-d","-s","fixture","-x","144","-y","34"];
  tmux(...args,binary,variant);
  await until(()=>fs.existsSync(name(variant==="two-writers"?"second":"ready")) &&
    tmux("capture-pane","-p","-t","%0").includes("esc cancel"));
  pane = ctx.fromTmux(host,sh(ctx.tmuxInventoryCommand()))[0];
  assert.equal(pane.command,"devin");
  assert.equal(pane.tmuxStatus,"");
  assert.equal(pane.cwd,cwd);
}
async function blocked(description,p=pane) {
  assert.equal(await ctx.devinPending(p),null,description);
  console.log("PASS",++count,description,"blocked");
}
async function match(description,body) {
  const item=await ctx.devinPending(pane);
  assert.ok(item,description);
  assert.deepEqual(Object.keys(item).sort(),["binding","body"]);
  assert.match(item.binding,/^[0-9a-f]{64}$/);
  assert.equal(item.body,body);
  console.log("PASS",++count,description);
  return item.binding;
}
async function approvalUI(page,write) {
  page.setDefaultTimeout(9000);
  let swap, attempts=0, failed=0;
  await page.exposeFunction("privatePane",cmd=>{
    assert.ok(cmd.startsWith("/bin/sh -c ") && /tmux (list-panes|-N display-message)/.test(cmd));
    const send=cmd.includes("send-keys");
    if (send) {
      assert.ok(cmd.includes("session_locks") && cmd.includes("capture-pane"));
      attempts++;
      if (swap) stage(swap);
    }
    try { return sh(cmd); }
    catch (e) { if (send) failed++; throw e; }
  });
  const input = ()=>fs.readFileSync(name("bytes"),"hex");
  const cases=[
    ["exec",call,"enter"], ["exec",call,"esc"], ["write",write,"enter"], ["write",write,"esc"],
    ["exec",call,"mismatch"], ["exec",call,"stale"], ["exec",call,"swap-id"],
    ["exec",call,"swap-args"], ["write",write,"swap-content"],
  ];
  for (const [screenName,tool,action] of cases) {
    const prior=input(), sends=attempts, errors=failed;
    await launch("--process-model=in-process",screenName);
    const changed={...call,arguments:{command:"echo changed"}};
    stage(action==="mismatch"?changed:tool);
    swap = action==="swap-id"?{...call,id:"other-call"} : action==="swap-args"?changed :
      action==="swap-content"?{...write,arguments:{...write.arguments,content:"new text"}} : null;
    const detected=await page.evaluate(async serial=>{
      if (current) leave();
      dismiss();
      window.Android={call(id,op,raw){
        if (op==="resize" || op==="close") return reply(id,true);
        if (op!=="exec") return reply(id,null,"unexpected bridge request");
        privatePane(JSON.parse(raw).cmd).then(x=>reply(id,x),()=>reply(id,null,"guard failed"));
      }};
      demo=false;
      const host={id:"private-"+serial,online:true,demo:true,home:"/fixture",name:"Private tmux"};
      hosts=[host];
      host.items=fromTmux(host,await exec(host,tmuxInventoryCommand()));
      const p=host.items[0];
      if (!p?.foreground || p.tmuxStatus!=="" || p.status==="blocked") throw Error("Unexpected status hook");
      await discoverDevin(p);
      if (p.pendingCall) {
        openPane(p,"chat");
        clearInterval(poller);
        document.querySelector("#toast").textContent="";
      }
      return p.status;
    },action+screenName);
    if (action==="mismatch") assert.equal(detected,"idle");
    else {
      assert.equal(detected,"blocked");
      await page.locator("#blocked .answer").tap();
      const choices=page.locator(".approval button.cell");
      assert.deepEqual((await choices.allTextContents()).map(label=>label.trim()),["仅允许这一次 · Enter","取消 · Esc"]);
      assert.equal(input(),prior);
      if (action==="stale") stage({...call,id:"other-call"});
      await choices.nth(action==="esc"?1:0).tap();
      if (swap) await until(()=>failed===errors+1);
      else if (action==="stale") await page.waitForFunction(()=>document.querySelector("#toast").textContent.length>0);
      else await until(()=>input().length>prior.length);
    }
    const byte = action==="enter"?"0d":action==="esc"?"1b":"";
    assert.equal(attempts,sends+(byte||swap?1:0));
    assert.equal(input(),prior+byte);
    console.log("PASS",screenName,action,byte||"zero bytes");
  }
  assert.equal(input(),"0d1b0d1b");
  console.log("PASS",cases.length,"no-hook UI scenarios, 4 single-byte writes");
}
async function main(){
  fs.mkdirSync(cwd);fs.mkdirSync(path.dirname(lock),{recursive:true});
  run("gcc","-Wall","-Wextra","-Werror","-O2",path.resolve(__dirname,"devin-pending.c"),"-o",binary);
  db = new DatabaseSync(pendingDB);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA wal_autocheckpoint=0;
    CREATE TABLE sessions(id TEXT PRIMARY KEY, main_chain_id INTEGER);
    CREATE TABLE message_nodes(session_id TEXT, node_id INTEGER, parent_node_id INTEGER, chat_message TEXT,
                               PRIMARY KEY(session_id,node_id));
    CREATE TABLE subagent_heads(session_id TEXT, agent_id TEXT, chain_node_id INTEGER);
    INSERT INTO sessions VALUES ('active-1',1),('foreign',1);
    INSERT INTO message_nodes VALUES ('active-1',1,NULL,'{"role":"user","content":"PRIVATE_FIXTURE"}'),
                                    ('foreign',1,NULL,'{"role":"assistant","content":"PRIVATE_FIXTURE"}');
  `);
  await launch();
  await blocked("no pending call");
  stage();
  const first=await match("staged direct child in committed WAL",command);
  assert.equal(await match("stable binding",command),first);
  const direct = JSON.parse(sh(ctx.devinPendingCommand(pane)));
  assert.deepEqual(direct,{binding:first,body:command});
  stage({...call,id:"tool-b"});
  assert.notEqual(await match("new call ID",command),first);
  stage({...call,arguments:{command:"echo changed"}});
  assert.notEqual(await match("same ID new arguments","echo changed"),first);
  stage({...call,arguments:{command,env:{key:"PRIVATE_FIXTURE"}}});
  await blocked("extra arguments");
  stage([call,call]); await blocked("multiple calls");
  stage(call,{finish_reason:"stop"}); await blocked("finished assistant");
  stage(call,{extensions:{"subagent/agent_id":"child"}}); await blocked("subagent metadata");
  stage(); db.exec("INSERT INTO subagent_heads VALUES ('active-1','other',2)");
  await blocked("subagent head");
  db.exec("DELETE FROM subagent_heads; INSERT INTO message_nodes SELECT session_id,3,1,chat_message FROM message_nodes WHERE node_id=2");
  await blocked("ambiguous sibling");
  db.exec("DELETE FROM message_nodes WHERE node_id=3; UPDATE sessions SET main_chain_id=2 WHERE id='active-1'");
  await match("assistant already on main chain",command);
  db.exec(`INSERT INTO message_nodes VALUES ('active-1',3,2,'{"role":"tool","tool_call_id":"tool-a"}')`);
  await blocked("result already staged");
  db.exec("DELETE FROM message_nodes WHERE node_id=3");
  const file=path.join(cwd,"approval-b.txt");
  const write = {id:"write-a",name:"write",arguments:{file_path:file,content:"DEVIN_BETA\n"}};
  stage(write);
  const rows=ctx.approvalRows(screen("write"));
  const writeScreen=ctx.devinApproval(rows.map(r=>r.text),rows,cwd);
  await match("file path and full preview",writeScreen.body);
  stage({...write,arguments:{...write.arguments,file_path:cwd+"/../other.txt"}});
  await blocked("different directory");
  stage();
  await blocked("stale pane PID",{...pane,pid:"1"});
  await blocked("stale foreground",{...pane,foreground:"1"});
  await blocked("changed cwd",{...pane,cwd:root});
  const before=reads;
  await blocked("not a Devin command",{...pane,command:"node"});
  await blocked("copy mode",{...pane,inMode:"1"});
  assert.equal(reads,before);
  const owner = fs.readFileSync(lock,"utf8");
  fs.writeFileSync(lock,"1\n");
  await blocked("wrong lock owner");
  fs.writeFileSync(lock,owner);
  fs.renameSync(lock,lock+".old"); fs.writeFileSync(lock,owner);
  await blocked("replaced lock");
  await launch("two-writers"); await blocked("two direct ACP writers");
  await launch("two-locks"); await blocked("two open locks");
  await launch("--cloud"); await blocked("cloud client");
  await launch("shared"); await blocked("daemon writer");
  await launch();
  assert.notEqual(await match("new process",command),first);
  assert.equal(fs.readFileSync(name("bytes")).length,0);
  console.log("PASS",count,"probe scenarios, private tmux, no status hook, zero key bytes");
  await withFixturePage(page=>approvalUI(page,write));
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{
  try {tmux("kill-server");} catch {}
  db?.close();
  fs.rmSync(root,{recursive:true,force:true,maxRetries:20,retryDelay:100});
});
