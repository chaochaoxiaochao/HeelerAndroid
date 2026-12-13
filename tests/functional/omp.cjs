// Linux, Node 24, Playwright, Chromium, tmux 3.5a, Bun 1.4.5 and OMP 19.6.0.
// HEELER_IOS=/path/to/heeler OMP_CLI=/path/to/omp node tests/functional/omp.cjs
// See omp.md. The model and Android's exec bridge are local test doubles.
"use strict";
const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const {setTimeout:delay} = require("node:timers/promises");
const {withFixturePage} = require("../pages/approval032.cjs");

assert.ok(process.env.HEELER_IOS, "Set HEELER_IOS to the upstream Heeler checkout");
const listenerPath = path.resolve(process.env.HEELER_IOS, "plugin/helper/tmux/pipe-reader.js");
const omp = process.env.OMP_CLI ? path.resolve(process.env.OMP_CLI) : "omp";
const output = process.env.OMP_QA;
const mobile = process.argv[2]==="--android-ci" ? path.resolve(process.argv[3],"mobile") : null;
if (mobile) {
  assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
  assert.ok(fs.statSync(mobile).isDirectory());
}
const cleanup = [];
if (output) fs.mkdirSync(output, {recursive:true});

async function waitFor(check, description, seconds=15) {
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    if (check()) return;
    await delay(60);
  }
  throw Error("Timeout waiting for " + description);
}

// OpenAI Chat Completions on a random loopback port. Only one tool is
// available per run. Answer the second turn after recording its actual result.
function modelServer(tool, calls) {
  const args = tool === "read" ? {path:"input.txt"} : {path:"result.txt",content:"WRITE-MARKER"};
  const id = "call_heeler_" + tool;
  return http.createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== "/v1/chat/completions") {
      res.writeHead(404).end(); // OMP probes optional local endpoint capabilities.
      return;
    }
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const data = JSON.parse(raw);
    const message = data.messages.at(-1);
    const result = message.role === "tool";
    calls.push({tools:data.tools.map(t => t.function.name), role:message.role,
      id:message.tool_call_id, result:result && message.content});
    const delta = result ? {content:"Finished."} : {tool_calls:[{
      index:0, id, type:"function", function:{name:tool,arguments:JSON.stringify(args)},
    }]};
    res.writeHead(200, {"Content-Type":"text/event-stream"});
    const chunk = (delta, finish_reason = null) => res.write("data: " + JSON.stringify({
      id:"chatcmpl-local", object:"chat.completion.chunk", model:data.model,
      created:Math.floor(Date.now()/1000), choices:[{index:0,delta,finish_reason}],
    }) + "\n\n");
    chunk({role:"assistant"});
    chunk(delta);
    chunk({}, result ? "stop" : "tool_calls");
    res.end("data: [DONE]\n\n");
  });
}

async function scenario(page, tool, approve) {
  const name = tool + (approve ? "-once" : "-deny");
  if (mobile) {
    await waitFor(()=>fs.existsSync(path.join(mobile,name+".start")),"Android start "+name,240);
  }
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "heeler-omp-"));
  const cwd = path.join(home, "work");
  const config = path.join(home, ".omp/agent");
  const env = {PATH:process.env.PATH, HOME:home, TMUX_TMPDIR:mobile||home, TMPDIR:home,
    OMP_DAEMON_IDLE_GRACE_MS:"500", OMP_DAEMON_RESUME_LEASE_GRACE_MS:"500",
    SHELL:"/bin/bash", LC_ALL:"C.UTF-8", TERM:"xterm-256color", OMP_SKIP_SETUP:"1",
    HTTP_PROXY:"http://127.0.0.1:1", HTTPS_PROXY:"http://127.0.0.1:1", NO_PROXY:"127.0.0.1"};
  const run = (cmd, ...args) => execFileSync(cmd,args,{cwd,env,encoding:"utf8",timeout:5000,
    stdio:["ignore","pipe","pipe"]});
  const tmux = (...args) => run("tmux","-u","-f","/dev/null",...args);
  const status = () => tmux("display-message","-p","-t","%0","#{@heeler-status}").trim();
  const capture = () => tmux("capture-pane","-e","-p","-t","%0");
  const input = path.join(cwd,"input.txt"), result = path.join(cwd,"result.txt");
  const calls = [], sent = [];
  let dispatchError;
  const server = modelServer(tool, calls);
  try {
    fs.mkdirSync(config,{recursive:true});
    fs.mkdirSync(cwd);
    fs.writeFileSync(input,"READ-MARKER");
    await new Promise((resolve,reject) => server.once("error",reject).listen(0,"127.0.0.1",resolve));
    fs.writeFileSync(path.join(config,"models.yml"), JSON.stringify({providers:{heelerlocal:{
      baseUrl:"http://127.0.0.1:" + server.address().port + "/v1", api:"openai-completions",
      apiKey:"local-stub", models:[{id:"local-test",name:"Local Test",reasoning:false,
        input:["text"],contextWindow:32768,maxTokens:4096}],
    }}}));
    fs.writeFileSync(path.join(config,"config.yml"), JSON.stringify({
      startup:{setupWizard:false}, marketplace:{autoUpdate:"off"}, composer:{predictions:false},
      tools:{approval:{read:"prompt"}},
    }));
    const {tmuxPipeReaderListener} = await import(listenerPath);
    const command = omp.endsWith(".js") ? ["bun","--no-install",omp] : [omp];
    tmux("new-session","-d","-s","test","-x","120","-y","40",...command,"--offline","--no-title",
      "--no-session","--no-tools","--tools",tool,"--no-skills","--no-rules","--no-context-files",
      "--model","heelerlocal/local-test","--approval-mode","always-ask","Test local " + tool);
    // Use the upstream Heeler helper to turn the TUI's OSC 7501 reports
    // into @heeler-status. Never set blocked or done in the test.
    const [socket,serverPid,panePid] = tmux("display-message","-p","-t","%0",
      "#{socket_path}\t#{pid}\t#{pane_pid}").trim().split("\t");
    const executable = run("/bin/sh","-c","command -v tmux").trim();
    await tmuxPipeReaderListener().panesUpdated({socket,paths:{socket,executable},serverPid,
      panes:[{paneID:"%0",agentKind:"omp",panePid,hasPipe:false,pipeMark:""}]});
    await waitFor(() => status().startsWith("state=blocked:app=omp:kind=permission:") &&
      capture().includes("Allow tool: " + tool), "OMP permission");
    const before = status();
    if (mobile) {
      assert.equal(calls.length,1);
      assert.deepEqual(calls[0].tools,[tool]);
      assert.ok(!fs.existsSync(result));
      fs.writeFileSync(path.join(mobile,name+".ready"),"");
    } else {
      const bridge = "local_" + name.replace("-","_");
      await page.exposeFunction(bridge, cmd => {
        if (!cmd.startsWith("/bin/sh -c ") || !/tmux (list-panes|-N (display-message|capture-pane))/.test(cmd))
          throw Error("Unexpected exec request");
        if (cmd.includes("send-keys")) {
          assert.ok(cmd.includes("@heeler-status") && cmd.includes("capture-pane"));
          const key = approve ? "C-q" : "Escape";
          assert.match(cmd, new RegExp("send-keys.*%0.*" + key + "[\\\\']*$"));
          assert.equal(sent.length,0);
          sent.push(key);
        }
        try { return run("/bin/sh","-c",cmd); }
        catch (error) { dispatchError = error; throw error; }
      });
      await page.evaluate(async bridge => {
        window.Android = {call(id,op,raw){
          if (op === "resize" || op === "close") return reply(id,true);
          if (op !== "exec") return reply(id,null,"Unexpected bridge method");
          window[bridge](JSON.parse(raw).cmd).then(answer => reply(id,answer), e => reply(id,null,e.message));
        }};
        demo = false;
        const host = {id:bridge, online:true, demo:true, home:"/fixture", name:"Private tmux"};
        hosts = [host];
        host.items = fromTmux(host,await exec(host,tmuxInventoryCommand()));
        const [p] = host.items;
        if (host.items.length !== 1 || !p.foreground || !p.agent || p.kind !== "omp" ||
          p.status !== "blocked" || p.id !== "%0") throw Error("Unexpected OMP pane");
        openPane(p,"chat");
        clearInterval(poller);
      }, bridge);
      await page.locator("#blocked .answer").tap();
      const menu = page.locator(".approval");
      const buttons = menu.locator("button.cell");
      const labels = await buttons.allTextContents();
      assert.equal(labels.length,2,await menu.innerText());
      assert.match(labels[0],/Ctrl\+Q/);
      assert.match(labels[1],/Esc/);
      assert.ok((await menu.innerText()).includes(tool === "read" ? "input.txt" : "result.txt"));
      if (tool === "write") assert.ok((await menu.innerText()).includes("WRITE-MARKER"));
      if (output) {
        fs.writeFileSync(path.join(output,name + ".ansi"),capture());
        await page.screenshot({path:path.join(output,name + ".png"),animations:"disabled"});
      }
      assert.equal(status(),before);
      assert.equal(calls.length,1);
      assert.deepEqual(calls[0].tools,[tool]);
      assert.deepEqual(sent,[]);
      assert.ok(!fs.existsSync(result));
      await buttons.nth(approve ? 0 : 1).tap();
    }
    await waitFor(() => {
      if (dispatchError) throw dispatchError;
      return calls.length >= 2 && status().startsWith("state=done:app=omp:");
    }, "tool result",mobile ? 60 : 15);
    if (!mobile) assert.deepEqual(sent,[approve ? "C-q" : "Escape"]);
    assert.equal(calls.length,2);
    assert.equal(calls[1].role,"tool");
    assert.equal(calls[1].id,"call_heeler_" + tool);
    assert.equal(calls[1].result, !approve ? "Tool call denied by user: " + tool :
      tool === "read" ? "READ-MARKER" : "Successfully wrote 12 bytes to result.txt");
    assert.equal(fs.readFileSync(input,"utf8"),"READ-MARKER");
    if (tool === "write" && approve) assert.equal(fs.readFileSync(result,"utf8"),"WRITE-MARKER");
    else assert.ok(!fs.existsSync(result));
    if (mobile) fs.writeFileSync(path.join(mobile,name+".verified"),"");
    console.log("PASS",name,before,"->",mobile ? "Android SSH" : sent[0],"->",calls[1].result,"->",status());
  } catch (error) {
    console.error(name, page && await page.locator("#toast").textContent(), sent);
    try {console.error(status(),tmux("capture-pane","-p","-t","%0"));} catch {}
    throw error;
  } finally {
    if (page) await page.evaluate(() => {if (current) leave(); dismiss();}).catch(() => {});
    try {tmux("kill-server");} catch {}
    server.close();
    server.closeAllConnections();
    // The detached OMP daemon may still be starting when the prompt
    // completes. Give it time to release its socket and flush its final log.
    cleanup.push(delay(6000).then(() => fs.rmSync(home,{recursive:true,force:true})));
  }
}

async function suite(page) {
  for (const tool of ["read","write"]) {
    for (const approve of [true,false]) await scenario(page,tool,approve);
  }
}
(mobile ? suite(null) : withFixturePage(suite)).finally(() => Promise.all(cleanup)).catch(e => {console.error(e); process.exitCode = 1;});
