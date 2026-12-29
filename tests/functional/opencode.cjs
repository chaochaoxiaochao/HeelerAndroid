// Official OpenCode TUI + tmux + the production Android page. See opencode.md.
// 2.x uses Heeler's upstream session plugin and OSC 7501 reader. Only the
// optional 1.x comparison needs an explicit status marker.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const {execFileSync} = require("node:child_process");
const {DatabaseSync} = require("node:sqlite");
const {once} = require("node:events");
const {setTimeout:delay} = require("node:timers/promises");
const {withFixturePage} = require("../pages/approval032.cjs");
const app = process.env.OPENCODE_BIN || "opencode";
const helper = path.resolve(process.env.HEELER_IOS || "upstream","plugin/helper");
const out = process.env.OPENCODE_QA;
const contents = "Heeler approval probe";
// In CI the instrumented mobile app reads the real remote pane through
// SSH. Coordinate via empty marker files only, never inject an approval.
const device = process.argv[2] === "--android-ci" ? path.resolve(process.argv[3], "mobile") : null;
if (device) {
  assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
  fs.mkdirSync(device,{mode:0o700}); // must be a new, isolated tmux server
}
if (out) fs.mkdirSync(out,{recursive:true});

async function waitFor(test, message, seconds = 12) {
  const deadline = Date.now() + seconds*1000;
  do {
    const result = test();
    if (result) return result;
    await delay(80);
  } while (Date.now() < deadline);
  throw Error(message);
}

// An OpenAI-compatible streaming provider. Only one fixed tool call is
// emitted. Title generation and the request after tool execution get text.
function provider(tool, filePath, v2) {
  let asked = false, sawContent = false;
  const server = http.createServer(async (req,res) => {
    if (req.method !== "POST" || req.url !== "/v1/chat/completions")
      return res.writeHead(404).end();
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const {tools,messages} = JSON.parse(raw);
    if (messages.some(m=>m.role==="tool" && JSON.stringify(m.content).includes(contents))) sawContent = true;
    const call = !asked && tools?.some(t=>t.function.name===tool);
    const input = v2 ? {path:filePath} : {filePath};
    if (tool==="write") input.content = contents+"\n";
    const delta = call ? {role:"assistant",tool_calls:[{index:0,id:"call_heeler",type:"function",
      function:{name:tool,arguments:JSON.stringify(input)}}]} : {role:"assistant",content:"Complete"};
    if (call) asked = true;
    const frame = (delta, finish_reason=null) => "data: "+JSON.stringify({
      id:"chatcmpl-heeler",object:"chat.completion.chunk",created:Math.floor(Date.now()/1000),
      model:"fixture",choices:[{index:0,delta,finish_reason}]
    })+"\n\n";
    res.writeHead(200,{"Content-Type":"text/event-stream"});
    res.end(frame(delta)+frame({},call?"tool_calls":"stop")+"data: [DONE]\n\n");
  });
  return {server, received:()=>sawContent};
}

async function exercise(tool, allow, width, changeFocus = false) {
  const name = tool+"-"+(changeFocus?"changed-focus":allow?"allow":"reject");
  const root = fs.mkdtempSync(path.join(os.tmpdir(),"oc-"));
  const home = path.join(root,"home"), cwd = path.join(root,"work");
  fs.mkdirSync(home); fs.mkdirSync(cwd);
  const target = path.join(cwd,"demo.txt");
  if (tool==="read") fs.writeFileSync(target,contents+"\n");
  const env = {
    HOME:home, PATH:process.env.PATH, TMUX_TMPDIR:device||root, TERM:"xterm-256color",
    LC_ALL:"C.UTF-8", SHELL:"/bin/bash", TMPDIR:root, npm_config_offline:"true",
    OPENCODE_DISABLE_MODELS_FETCH:"true", OPENCODE_DISABLE_AUTOUPDATE:"true",
    OPENCODE_DISABLE_DEFAULT_PLUGINS:"true", OPENCODE_DISABLE_LSP_DOWNLOAD:"true",
    OPENCODE_DISABLE_EXTERNAL_SKILLS:"true", OPENCODE_DISABLE_SHARE:"true",
    HTTP_PROXY:"http://127.0.0.1:1", HTTPS_PROXY:"http://127.0.0.1:1", NO_PROXY:"127.0.0.1"
  };
  const run = (program,...args)=>execFileSync(program,args,{cwd,env,encoding:"utf8",
    timeout:10000,stdio:["ignore","pipe","pipe"]});
  const tmux = (...args)=>run("tmux","-u","-f","/dev/null",...args);
  const capture = ()=>tmux("capture-pane","-ept","%0");
  const info = format=>tmux("display-message","-p","-t","%0",format).trim();
  const status = ()=>info("#{@heeler-status}");
  const save = (suffix,text)=>{
    if (out) fs.writeFileSync(path.join(out,name+suffix),text);
  };
  let db,server;
  try {
    const version = run(app,"--version").trim();
    const v2 = version==="opencode v2.5.1";
    if (!v2) assert.equal(version,"1.19.6");
    const model = provider(tool,target,v2);
    server = model.server;
    const received = model.received;
    server.listen(0,"127.0.0.1");
    await once(server,"listening");
    const baseURL = "http://127.0.0.1:"+server.address().port+"/v1";
    const config = path.join(home,".config/opencode");
    fs.mkdirSync(config,{recursive:true});
    let reader;
    if (v2) {
      const plugin = path.join(config,"heeler-opencode");
      fs.cpSync(path.join(helper,"extensions/opencode"),plugin,{recursive:true});
      fs.writeFileSync(path.join(config,"cli.json"),JSON.stringify({plugins:[plugin]}));
      const {tmuxPipeReaderListener} = await import(path.join(helper,"tmux/pipe-reader.js"));
      reader = tmuxPipeReaderListener();
    }
    fs.writeFileSync(path.join(config,"opencode.json"),JSON.stringify({
      model:"local/fixture",small_model:"local/fixture",enabled_providers:["local"],
      provider:{local:{npm:"@ai-sdk/openai-compatible",name:"Local",options:{baseURL},
        models:{fixture:{name:"Fixture",limit:{context:32768,output:2048}}}}},
      permission:{"*":"deny",read:"ask",edit:"ask"},autoupdate:false,share:"disabled",lsp:false,formatter:false,
    }));
    const args = v2 ? ["--standalone"] : ["--pure","--model","local/fixture"];
    tmux("new-session","-d","-x",String(width),"-y","32","-s","heeler",app,...args,...(v2?[]:["--prompt",tool+" demo.txt"]));
    const [socket,serverPid,panePid] = info("#{socket_path}\t#{pid}\t#{pane_pid}").split("\t");
    if (v2) {
      const executable = run("/bin/sh","-c","command -v tmux").trim();
      await reader.panesUpdated({socket,paths:{socket,executable},serverPid,
        panes:[{paneID:"%0",agentKind:"opencode",panePid,hasPipe:false,pipeMark:""}]});
      await waitFor(()=>{
        const plain=capture().replace(/\x1b\[[0-9;]*m/g,"");
        return plain.includes("Fixture") && plain.includes("Local") && info("#{@heeler-piped}")==="opencode:"+panePid;
      },"No local fixture model",18);
      tmux("send-keys","-t","%0","-l",tool+" demo.txt");
      await waitFor(()=>capture().includes("demo.txt"),"Initial prompt did not arrive");
      tmux("send-keys","-t","%0","Enter");
    }
    await waitFor(()=>capture().includes("Allow once"),"No OpenCode permission menu",45);
    let session;
    if (v2) {
      await waitFor(()=>status().startsWith("state=blocked:app=opencode:kind=permission:") &&
        info("#{@heeler-session}"),"No native OpenCode permission status or session");
      session = JSON.parse(info("#{@heeler-session}"));
      assert.equal(String(session.pid),panePid);
      assert.equal(info("#{@heeler-piped}"),"opencode:"+panePid);
      assert.match(status(),/:turn=0:blocked=1$/);
    } else {
      // 1.x has no OSC 7501. This path exercises the old menu only.
      tmux("set-option","-p","-t","%0","@heeler-status","state=blocked:app=opencode:turn=1");
    }
    const before = status();
    const saveStatus = ()=>save("-host.json",JSON.stringify({version,session,before,after:status()},null,2)+"\n");
    db = new DatabaseSync(path.join(home,".local/share/opencode/opencode.db"),{readOnly:true});
    const query = db.prepare(v2 ? "SELECT session_id,data FROM session_part WHERE type='tool'" :
      "SELECT data FROM part WHERE json_extract(data,'$.type')='tool'");
    function state() {
      const rows = query.all();
      assert.equal(rows.length,1);
      const record = JSON.parse(rows[0].data);
      if (v2) assert.equal(rows[0].session_id,session.session);
      assert.equal(v2?record.name:record.tool,tool);
      assert.equal(v2?record.state.input.path:record.state.input.filePath,target);
      return record.state;
    }
    assert.equal(state().status,"running");
    assert.equal(fs.existsSync(target),tool==="read");
    assert.equal(received(),false);
    save("-before.ansi",capture());
    const writes = [];
    let dispatchError;
    if (device) {
      assert(v2 && !changeFocus);
      fs.writeFileSync(path.join(device,name+".ready"),"");
      await waitFor(()=>["completed","error"].includes(state().status),"No Android approval",60);
    } else await withFixturePage(async page=>{
      await page.exposeFunction("privateTmux",async cmd=>{
        assert(cmd.startsWith("/bin/sh -c ") && /tmux (list-panes|-N (capture-pane|display-message))/.test(cmd));
        if (cmd.includes("send-keys")) {
          assert(cmd.includes("@heeler-status") && cmd.includes("sha256sum"));
          assert(cmd.endsWith((allow?"Enter":"Escape")+"'\\'''"),"Unexpected approval key: "+cmd.slice(-90));
          writes.push(cmd);
          if (changeFocus) {
            // Simulate another terminal moving to the persistent scope
            // after the page has re-read the menu but before the shell runs.
            const row = ()=>capture().split("\n").find(s=>s.includes("Allow once"));
            const before = row();
            tmux("send-keys","-t","%0","Right");
            const after = await waitFor(()=>{
              const current = row();
              return current!==before && current;
            },"OpenCode focus did not move");
            const plain = s=>s.replace(/\x1b\[[0-9;]*m/g,"");
            assert.equal(plain(after),plain(before));
          }
        }
        try { return run("/bin/sh","-c",cmd); }
        catch (e) {
          dispatchError = Error(e.stderr || e.message);
          throw dispatchError;
        }
      });
      await page.evaluate(async home=>{
        window.Android = {call(id,op,raw){
          if (op==="resize" || op==="close") return reply(id,true);
          if (op!=="exec") return reply(id,null,"unexpected bridge method");
          privateTmux(JSON.parse(raw).cmd).then(x=>reply(id,x),err=>reply(id,null,err.message));
        }};
        demo = false;
        const host = {id:"local",home,name:"OpenCode",online:true,demo:true};
        hosts = [host];
        host.items = fromTmux(host,await exec(host,tmuxInventoryCommand()));
        const [p] = host.items;
        if (host.items.length!==1 || !p.foreground || p.kind!=="opencode" ||
            p.command!=="opencode" || p.status!=="blocked") throw Error("Unexpected OpenCode pane");
        openPane(p,"chat");
        clearInterval(poller);
      },home);
      await page.locator("#blocked .answer").tap();
      const choices = page.locator(".approval .cell");
      const card = await page.locator(".approval").innerText();
      assert(card.includes("demo.txt"),card);
      assert.equal(await choices.count(),2,card);
      assert.equal(writes.length,0);
      assert.equal(state().status,"running");
      if (out) await page.screenshot({path:path.join(out,name+".png"),animations:"disabled"});
      await choices.filter({hasText:allow?"仅允许这一次":"拒绝"}).tap();
      if (changeFocus) {
        await waitFor(()=>dispatchError,"The approval guard did not stop a changed focus");
        assert.match(dispatchError.message,/审批内容或焦点已改变/);
        assert.equal(writes.length,1);
        assert.equal(state().status,"running");
        assert.equal(received(),false);
        assert(capture().includes("Allow once"));
        assert.equal(status(),before);
        saveStatus();
        save("-after.ansi",capture());
        console.log("PASS",version,name,width+"x32","Enter blocked before dispatch");
        return;
      }
      try {
        await waitFor(()=>{
          if (dispatchError) throw dispatchError;
          return ["completed","error"].includes(state().status);
        },"Tool did not finish, send commands="+writes.length);
      } catch (error) {
        console.error(await page.locator("#toast").innerText());
        throw error;
      }
      assert.equal(writes.length,1);
    });
    if (changeFocus) return;
    {
      const final = state();
      assert.equal(final.status,allow?"completed":"error");
      if (!allow) assert.match(v2?final.error.message:final.error,/user (rejected permission|declined this tool call)/i);
      if (tool==="read" && allow) {
        assert((v2?JSON.stringify(final.content):final.output).includes(contents));
        await waitFor(received,"The model did not receive the approved file");
      } else assert.equal(received(),false);
      if (tool==="read" || allow) assert.equal(fs.readFileSync(target,"utf8"),contents+"\n");
      else assert.equal(fs.existsSync(target),false);
      await waitFor(()=>!capture().includes("Allow once"),"Menu still open");
      if (v2) {
        await waitFor(()=>status()==="state=idle:app=opencode:turn=1:blocked=1","Missing idle status");
        assert.equal(db.prepare("SELECT count(*) AS n FROM permission").get().n,0);
      }
      saveStatus();
      save("-after.ansi",capture());
      save(".json",JSON.stringify(final,null,2)+"\n");
      console.log("PASS",version,name,width+"x32",allow?"Enter":"Escape",final.status,
        v2?"native blocked->idle":"legacy marker",
        "file="+fs.existsSync(target),"readResult="+received());
      if (device) fs.writeFileSync(path.join(device,name+".verified"),"");
    }
  } catch (error) {
    try { save("-failure.ansi",capture()); } catch {}
    throw error;
  } finally {
    db?.close();
    try { tmux("kill-server"); } catch {}
    server?.closeAllConnections();
    server?.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:20,retryDelay:100});
  }
}

(async()=>{
  if (device) {
    for (const tool of ["read","write"]) for (const allow of [true,false]) {
      const name = tool+"-" + (allow ? "allow" : "reject");
      await waitFor(()=>fs.existsSync(path.join(device,name+".start")),"Missing Android test signal",180);
      await exercise(tool,allow,100);
    }
    return;
  }
  for (const tool of ["read","write"]) {
    await exercise(tool,true,100);
    await exercise(tool,false,132);
  }
  await exercise("read",true,100,true);
})().catch(error=>{console.error(error); process.exitCode=1;});
