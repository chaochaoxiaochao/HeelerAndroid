// Offline fixtures matching the Codex rollout and Claude Code JSONL envelopes.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {chromium} = require("playwright");
const assets = path.resolve(__dirname, "../../assets");
const secret = "PRIVATE_MARKER<img src=x>";
const line = r => JSON.stringify(r) + "\n";
const response = payload => line({type:"response_item",payload});
const event = payload => line({type:"event_msg",payload});
const item = item => event({type:"item_completed",turn_id:"turn-1",item});
const message = (role, text, phase) => response({type:"message", role, phase,
  content:[{type:role==="user"?"input_text":"output_text",text}]});
const call = (call_id, name) => response({type:"function_call",call_id,name,arguments:secret});
const output = call_id => response({type:"function_call_output",call_id,output:secret});
const claude = (type, content, extra={}) => line({type,message:{role:type,content},...extra});
const text = text => ({type:"text",text});
const invoke = (id,name) => ({type:"tool_use",id,name,input:{command:secret,file_path:secret}});
const result = (tool_use_id,is_error=false) => ({type:"tool_result",tool_use_id,is_error,content:[text(secret)]});
const changes = {
  [secret]:{type:"update",unified_diff:"@@ -2 +2 @@\n-old\n+"+secret+"\n"},
  "another":{type:"add",content:"line 1\nline 2\n"},
};
const patch = response({type:"custom_tool_call",call_id:"patch",name:"apply_patch",input:secret}) +
  event({type:"patch_apply_end",call_id:"patch",changes,success:true,stdout:secret}) +
  response({type:"custom_tool_call_output",call_id:"patch",output:secret});
const context = vm.createContext({window:{},TextDecoder,TextEncoder,atob,console});
vm.runInContext(fs.readFileSync(path.join(assets,"remote.js"),"utf8"),context);
function decode(data, codex=true) {
  const rows = Array.from(context.transcriptMessages(data,codex));
  assert.doesNotMatch(JSON.stringify(rows),/PRIVATE_MARKER/);
  return rows;
}
const legacy = message("user","检查") + event({type:"user_message",message:"检查"}) +
  event({type:"agent_message",message:"准备检查",phase:"commentary"}) + message("assistant","准备检查") +
  call("cmd","exec_command") + output("cmd") + patch;
const claudeLog = claude("user","修改文件") +
  claude("assistant",[text("正在检查"),invoke("a","Bash"),invoke("b","Edit"),invoke("c",secret)]) +
  claude("user",[result("b")],{toolUseResult:{filePath:secret,structuredPatch:[{lines:["-old","+"+secret]}]}}) +
  claude("user",[result("a",true),result("c")]) +
  claude("assistant",[text(secret)],{isSidechain:true}) + claude("user",[text(secret)],{isMeta:true}) +
  claude("assistant","完成");
function parserTests() {
  assert.deepEqual(decode(legacy).map(r=>r.text),
    ["检查","准备检查","执行命令 · 已返回","应用补丁 · 2 个文件 · +3 −1 · 已返回"]);
  assert.deepEqual(decode(claudeLog,false).map(r=>r.text),
    ["修改文件","正在检查","执行命令 · 失败","编辑文件 · +1 −1 · 已返回","工具调用 · 已返回","完成"]);
  const modern = item({type:"UserMessage",id:"u",content:[text("检查")]}) +
    item({type:"CommandExecution",id:"cmd",command:[secret],aggregated_output:secret,status:"completed",exit_code:7}) +
    item({type:"FileChange",id:"f",changes,status:"completed"}) +
    item({type:"AgentMessage",id:"r",phase:"final_answer",content:[{type:"Text",text:"检查结束"}]}) +
    event({type:"turn_complete",turn_id:"turn-1"});
  const rows = decode(modern);
  assert.deepEqual(rows.map(r=>r.text),["检查","执行命令 · 失败","应用补丁 · 2 个文件 · +3 −1 · 已返回","检查结束"]);
  assert.equal(rows.at(-1).ending,"done");
  assert.equal(decode(message("user","重复").repeat(2)).length,2);
  for(const output of ["Chunk ID: ab12\nWall time: 0s\nProcess exited with code 7\nOutput:\n"+secret,
    "Exit code: 1\nOutput:\n"+secret,JSON.stringify({metadata:{exit_code:2},output:secret})]) {
    const row = decode(call("a","exec_command")+response({type:"function_call_output",call_id:"a",output}))[0];
    assert.equal(row.status,"失败");
  }
  assert.equal(decode(event({type:"user_message",kind:"user_instructions",message:secret})).length,0);
  assert.equal(decode(response({type:"reasoning",content:secret}) + event({type:"agent_reasoning",text:secret})).length,0);
  console.log("PASS Claude, legacy and paginated Codex calls, patch counts, errors and redaction");
}

async function uiTests() {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium",
    args:["--no-sandbox","--disable-background-networking"]});
  try {
    const p = await browser.newPage({viewport:{width:355,height:780},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror",e=>errors.push(e.message));
    await p.route("**/*",route=>{
      const u = new URL(route.request().url());
      if (u.origin==="https://heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname))
        return route.fulfill({path:path.join(assets,path.basename(u.pathname))});
      errors.push(u.href);
      return route.abort();
    });
    // Put a call and its result on opposite sides of the SSH window.
    let data = Buffer.from(message("user","之前") + call("old","Bash") +
      line({type:"meta",filler:"x".repeat(400000)}).repeat(2) + output("old") +
      message("assistant","已经完成") + legacy + call("new",secret));
    await p.exposeFunction("fixture",cmd=>{
      const range = /^tail -c \+(\d+).*head -c (\d+)/.exec(cmd);
      const stat = "1:1:"+data.length+":fixture\n";
      if (!range) return stat;
      const start = Number(range[1])-1;
      return data.subarray(start,start+Number(range[2])).toString("base64")+"\n"+stat;
    });
    await p.goto("https://heeler.invalid/index.html");
    await p.getByRole("button",{name:"试用演示"}).tap();
    await p.evaluate(()=>{
      const pane = hosts.flatMap(h=>h.items).find(a=>a.name==="Auth Service");
      pane.session = {agent:"codex",kind:"path",value:pane.host.home+"/.codex/sessions/rollout-test.jsonl"};
      pane.status = "running";
      window.Android = {call(n,op,raw){
        if(op!=="exec") return reply(n,null,"unexpected "+op);
        fixture(JSON.parse(raw).cmd).then(v=>reply(n,v),err=>reply(n,null,err.message));
      }};
      const interval = window.setInterval;
      window.setInterval = (fn,ms,...args)=>{
        if (ms===2300) {window.refreshChat=fn;return 0;}
        return interval(fn,ms,...args);
      };
      demo = false;
      openPane(pane,"chat");
    });
    const append = async chunk=>{
      data=Buffer.concat([data,Buffer.from(chunk)]);
      await p.evaluate(()=>refreshChat());
    };
    const tools = p.locator("#screen .chatTool"), turns = p.locator(".chatSteps");
    const groups = p.locator(".chatTools");
    const visible = text=>p.getByText(text,{exact:true}).isVisible();
    const shot = async name=>{
      if(!process.argv[2]) return;
      fs.mkdirSync(process.argv[2],{recursive:true});
      await p.screenshot({path:path.join(process.argv[2],name+".png")});
    };
    await p.locator(".chat-earlier").waitFor();
    assert.equal(await tools.count(),4);
    assert.equal(await turns.count(),0);
    assert.equal(await groups.locator(".chatTool").count(),2);
    assert.ok(await visible("工具调用 · 已调用"));
    await p.locator(".chat-earlier").tap();
    await p.getByText("之前",{exact:true}).waitFor();
    assert.equal(await tools.count(),4);
    assert.equal(await tools.first().textContent(),"执行命令 · 已返回");
    assert.equal(await turns.count(),1);
    await append(output("new").trimEnd());
    assert.ok(await visible("工具调用 · 已返回"));
    await append("\n"+message("assistant","第一部分","final_answer")+message("assistant","第二部分","final_answer"));
    assert.equal(await tools.count(),4);
    assert.equal(await turns.count(),1);
    await append(event({type:"task_complete",turn_id:"turn-1"}));
    assert.equal(await turns.count(),2);
    assert.ok(await visible("第一部分") && await visible("第二部分"));
    assert.ok(!await visible("准备检查"));
    await shot("01-closed");
    await turns.last().locator(":scope > summary").tap();
    assert.ok(await visible("准备检查"));
    assert.equal(await groups.getAttribute("open"),null);
    await groups.locator("summary").tap();
    assert.ok(await visible("应用补丁 · 2 个文件 · +3 −1 · 已返回"));
    await append(message("user","下一项") + call("last","Read") + message("assistant","尚未完成") +
      event({type:"turn_aborted",turn_id:"turn-2"}));
    assert.equal(await turns.count(),2);
    assert.ok(await visible("应用补丁 · 2 个文件 · +3 −1 · 已返回"));
    assert.ok(await visible("读取文件 · 已调用"));
    assert.doesNotMatch(await p.locator("#screen").innerHTML(),/PRIVATE_MARKER/);
    assert.ok(await p.locator("#screen").evaluate(e=>e.scrollWidth<=e.clientWidth));
    await shot("02-expanded");
    console.log("PASS Earlier call matches later result, no duplicate after replay, live tail visible, nested state persists, aborted stays open");
    await p.evaluate(log=>{
      localStorage.foldFinishedTurns="0";
      const el=$("#screen");
      el.innerHTML=chatRows(el,transcriptMessages(log,false),true);
    },claudeLog);
    assert.equal(await turns.count(),0);
    assert.equal(await groups.count(),1);
    assert.equal(await p.locator(".me").count(),1);
    assert.equal(await groups.locator("summary").innerText(),"3 次工具调用 · 1 次失败");
    assert.deepEqual(errors,[]);
    console.log("PASS Fold preference, Claude result is not a prompt, group failure count, no unexpected requests");
  } finally {await browser.close();}
}
parserTests();
uiTests().catch(e=>{console.error(e);process.exitCode=1;});
