// Offline only. Run index.html, including loadChat, blockedCard, agentKey,
// verifyPane and each transport's key serializer. No command is executed.
"use strict";
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const assets = path.resolve(__dirname, "../../assets");

const claude = [
  " Bash command", "  swift test", " Do you want to proceed?",
  " ❯ 1. Yes", "   2. Yes, and don't ask again for swift test", "   3. No",
  "", " Esc to cancel · Tab to amend",
].join("\n");
const codex = [
  "  Would you like to run the following command?", "", "  Environment: local",
  "  Reason: 检查测试结果", "  $ swift test", "",
  "› 1. Yes, proceed (y)",
  "  2. Yes, and don't ask again for commands that start with swift test (p)",
  "  3. No, and tell Codex what to do differently (esc)", "",
  "  Press enter to confirm or esc to cancel",
].join("\n");
const agy = [
  "Command", "─────────────────────────", "Requesting permission for:", "   echo fixture",
  "Run this command?", "> 1. Yes, run command",
  "  2. Yes, and always allow in this conversation for commands that start with 'echo'",
  "  3. Yes, and always allow for commands that start with 'echo' (Persist to settings.json)",
  "  4. No, cancel", "  ↑/↓ Navigate · tab Amend · ctrl+g edit/expand command",
  "esc to cancel                            Gemini 4 Argon · high",
].join("\n");
const grok = [
  "  ┃", "  ┃  ›  Print fixture", "  ┃  │ echo fixture", "  ┃  ← → narrow scope  ·  e edit pattern",
  "  ┃", "  ┃  1 (○) Yes, and don't ask again for anything (always-approve mode)",
  "  ┃  2 (○) Always allow: echo fixture", "  ┃  3 (●) Yes, proceed",
  "  ┃  4 (○) No, reject (type to add feedback)", "  ┃  5 (○) Never allow: echo",
  "  ┃", "  1/5:select  │  Tab:next option  │  ←/→:scope  │  e:edit pattern  │  Ctrl+o:always-approve  │  Ctrl+c:cancel  │  Esc:scrollback",
].join("\n");
// An unsupported program must not inherit Claude's digit bindings, even
// if it prints a complete, plausible-looking Claude question.
const wrongFormat = ["pi","gemini","cursor","devin","cline","omp","mastracode","opencode",
  "copilot","kimi","kiro","droid","amp","hermes","kilo","qodercli","maki","muse","qwen","aider"];
const terminalExamples = {
  omp:"╭─ Allow tool: bash ───╮\n│ Command: echo fixture │\n│ Ctrl+Q approve · Esc deny · Ctrl+O details · type to steer instead │",
  opencode:"┃ △ Permission required\n┃ → Read fixture.txt\n┃ Allow once   Always allow   Reject   ctrl+f fullscreen  ⇆ select  enter confirm",
  droid:"Tool to approve · high impact\n↳ qa -> fixture\n│ Yes, allow │\n│ No, cancel │\n↑↓ navigate   Enter select   Esc cancel",
  devin:"⏺ Running command\n└ $ echo fixture\n❭ Allow   ← ◼◼◼◼ → Once   Exec(echo)\n  Bypass mode\n  Deny\n↑↓ select · ←→ 1-4 scope · e edit · ↵ confirm · esc cancel",
};

// This function runs in the page. All calls have synchronous replies except
// when a test deliberately holds a snapshot to interleave another UI action.
function connectFixture({text, kind, backend, serial, cwd="/fixture", session=true}) {
  const host = {id:"fixture-"+serial, name:"Fixture", home:"/fixture", socket:"/fixture/herdr.sock",
    addr:"test.invalid", online:true, demo:true}; // Suppress background discovery.
  const styled = ["omp","opencode","devin","droid"].includes(kind);
  const agent_session = session && styled ? {agent:kind, kind:"id", value:"fixture-"+serial} : undefined;
  const snapshot = {
    workspaces:[{workspace_id:"w1",label:"Fixture"}],
    panes:[{pane_id:"p3",workspace_id:"w1",terminal_id:"t7"}],
    agents:[{pane_id:"p3",agent:kind,agent_status:"blocked",cwd,agent_session}],
  };
  const core = host.core = {socket:"/fixture/core.sock",session:"default",id:"fixture"};
  const record = {address:"t7",state:"live",created_ms:1,pid:42,turn:1,cwd,argv:[kind],status:{app:kind,state:"blocked"}};
  const tmux = ["%3","session","fixture",kind,cwd,"state=blocked:app="+kind+":turn=1",
    "$1","42","0","41","@2","100","0","","fixture","$A"].join("\t")+"\n42 43\n";
  const f = window.fixture = {snapshot,record,tmux,text,host,writes:[],events:[],unexpected:[],checks:0,reads:0};
  demo = false;
  hosts = [host];
  host.items = backend==="tmux" ? fromTmux(host,tmux) :
    backend==="core" ? [corePane(host,core,record)] : fromSnapshot(host,snapshot);
  window.Android = {call(n, op, raw) {
    const {id,method,params,cmd,socket} = JSON.parse(raw);
    const ok = value=>reply(n,value);
    const reject = error=>reply(n,null,error);
    const unexpected = () => { f.unexpected.push([op,method,cmd]); reject("unexpected fixture call"); };
    if (op==="resize" || op==="close" || (op==="rpc" && method==="agent.focus")) return ok(true);
    if (id!==host.id) return unexpected();
    f.events.push(method || op);
    if (op==="open" && f.allowOpen) return ok(true);
    if (op==="rpc") {
      if (method==="session.snapshot") {
        f.checks++;
        if (f.hold===f.checks) { f.resume=()=>ok({snapshot}); return; }
        return ok({snapshot});
      }
      if (["agent.read","pane.read"].includes(method)) {
        if (styled && (params.strip_ansi !== false || params.source !== "visible" || params.format !== "ansi")) return unexpected();
        f.reads++;
        if (f.readError) return reject("fixture read failed");
        return ok({read:{text:f.text}});
      }
      if (method==="agent.send_keys") {
        f.writes.push({method,params});
        if (f.lostAck) return reject("fixture timeout after dispatch");
        return ok(true);
      }
    }
    if (op==="exec") {
      if (backend==="core" && cmd.includes("__HEELER_CORE__")) return ok("\n__HEELER_CORE__\n"+core.socket+"\n");
      if (backend==="tmux") {
        if (cmd.includes("send-keys")) { f.writes.push(cmd); return ok(""); }
        if (cmd.includes("capture-pane")) { f.reads++; return ok(f.text); }
        if (cmd.includes("list-panes")) { f.checks++; return ok(f.tmux); }
      }
    }
    if (op==="coreRpc" && socket===core.socket) {
      if (method==="server.status") return ok({core:{id:core.id}});
      if (method==="terminal.list") { f.checks++; return ok({terminals:[record]}); }
      if (method==="terminal.get") {
        if (f.afterList && f.checks>=2) record.status.state="working";
        return ok(record);
      }
      if (method==="terminal.read") {
        if (styled && params.lines!==0) return unexpected();
        f.reads++; return ok({text:f.text,...(f.coreReadInfo ?? {how:"screen",complete:true})});
      }
      if (method==="terminal.keys") { f.writes.push({method,params}); return ok(true); }
    }
    unexpected();
  }};
  $("#toast").textContent = "";
  if (!openPane(host.items[0],"chat")) throw Error("fixture unavailable");
  clearInterval(poller); // Each scenario controls its own reads.
}

async function withFixturePage(run) {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || "/usr/bin/chromium",
    args:["--no-sandbox","--disable-background-networking"]});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,
      reducedMotion:"reduce",serviceWorkers:"block"});
    page.setDefaultTimeout(3000);
    const errors = [];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*", route=>{
      const url = new URL(route.request().url());
      if (url.origin==="https://heeler.invalid" && /^\/[\w.-]+$/.test(url.pathname))
        return route.fulfill({path:path.join(assets,path.basename(url.pathname))});
      errors.push(url.href);
      return route.abort();
    });
    await page.goto("https://heeler.invalid/index.html");
    await run(page);
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
}
module.exports = {withFixturePage,connectFixture};

if (require.main===module) withFixturePage(async page=>{
    const output = process.argv[2] || process.env.APPROVAL_QA;
    if (output) fs.mkdirSync(output, {recursive:true});
    const failures = [];
    const shot = async name=>{
      if (output) await page.screenshot({path:path.join(output,name+".png"),animations:"disabled"});
    };
    const choices = page.locator(".sheet button.cell");
    const fallback = page.getByRole("button",{name:"查看实时终端",exact:true});
    const writes = ()=>page.evaluate(()=>fixture.writes);
    let serial = 0;
    async function scenario(name, run, text=claude, kind="claude", backend="herdr") {
      try {
        await page.evaluate(connectFixture,{text,kind,backend,serial:++serial});
        await page.locator("#blocked button").tap();
        assert.deepEqual(await writes(),[],"opening sent a key");
        await run();
        assert.deepEqual(await page.evaluate(()=>fixture.unexpected),[],"unhandled bridge calls");
        console.log("PASS",name);
      } catch (error) {
        failures.push(name);
        console.error("FAIL",name,error.message);
        await shot("failed-"+name);
      }
    }
    const herdr = key=>[{method:"agent.send_keys",params:{target:"p3",keys:[key]}}];
    for (const [kind,text] of [["claude",claude],["codex",codex]]) {
      for (const key of ["1","2","3"]) await scenario(kind+"-"+key,async()=>{
        assert.equal(await choices.count(),3);
        assert.match(await choices.nth(0).innerText(),/1\. Yes/);
        assert.match(await choices.nth(1).innerText(),/2\. Yes, and don't ask again/);
        assert.match(await choices.nth(2).innerText(),/3\. No/);
        assert.match(await page.locator(".sheet").innerText(),/swift test/);
        if (key==="1") await shot(kind);
        await choices.nth(Number(key)-1).tap();
        assert.deepEqual(await writes(),herdr(key));
        const events = await page.evaluate(()=>fixture.events);
        assert.deepEqual(events.slice(0,5),["agent.read","session.snapshot","agent.read","session.snapshot","agent.send_keys"]);
      },text,kind);
    }
    for (const [kind,text,keys] of [["agy",agy,"1234"],["grok",grok,"234"]]) {
      for (const key of keys) await scenario(kind+"-"+key,async()=>{
        const labels = await choices.allTextContents();
        assert.deepEqual(labels.map(label=>label.trim()[0]),Array.from(keys));
        if (key===keys[0]) await shot(kind);
        await choices.nth(keys.indexOf(key)).tap();
        assert.deepEqual(await writes(),herdr(key));
      },text,kind);
    }
    await scenario("core",async()=>{
      await choices.last().tap();
      assert.deepEqual(await writes(),[{method:"terminal.keys",params:{terminal:"t7",keys:["3"]}}]);
    },codex,"codex","core");
    await scenario("tmux",async()=>{
      await choices.first().tap();
      const commands = await writes();
      assert.equal(commands.length,1);
      const command = commands[0].replaceAll("'\\''","'");
      assert.match(command,/pane_in_mode.*synchronize-panes/);
      assert.match(command,/#\{@heeler-status\}/);
      assert.match(command,/state=blocked:app=claude:turn=1/);
      assert.match(command,/tmux -N send-keys -t '\$1:@2\.%3' '1''$/);
    },claude,"claude","tmux");

    for (const [name, mutate, backend] of [
      ["new-question",()=>fixture.text=fixture.text.replace("swift test","swift build")],
      ["unblocked",()=>fixture.snapshot.agents[0].agent_status="running"],
      ["agent-gone",()=>fixture.snapshot.agents=[]],
      ["pane-reused",()=>fixture.snapshot.panes[0].terminal_id="t8"],
      ["disconnected",()=>fixture.host.online=false],
      ["read-error",()=>fixture.readError=true],
      ["core-new-turn",()=>fixture.record.turn++,"core"],
      ["core-last-check",()=>fixture.afterList=true,"core"],
      ["tmux-new-process",()=>fixture.tmux=fixture.tmux.replace("42 43","42 44"),"tmux"],
      ["tmux-new-turn",()=>fixture.tmux=fixture.tmux.replace("turn=1","turn=2"),"tmux"],
      ["tmux-unblocked",()=>fixture.tmux=fixture.tmux.replace("state=blocked","state=working"),"tmux"],
    ]) await scenario(name,async()=>{
      await page.evaluate(mutate);
      await choices.first().tap();
      assert.deepEqual(await writes(),[]);
      assert.ok(await page.locator("#toast").textContent(),"missing visible rejection");
    },claude,"claude",backend);

    // Hold the final snapshot while identity or the active dialog changes.
    for (const [name, change] of [
      ["local-reuse",()=>fixture.host.items=[{...current,terminal:"replacement"}]],
      ["remote-reuse",()=>fixture.snapshot.panes[0].terminal_id="replacement"],
      ["dismiss",()=>dismiss()],
      ["navigation",()=>openPane(current,"chat")],
    ]) await scenario(name,async()=>{
      await page.evaluate(()=>fixture.hold=2);
      await choices.first().tap();
      await page.waitForFunction(()=>fixture.resume!==undefined);
      await page.evaluate(change);
      await page.evaluate(()=>fixture.resume());
      assert.deepEqual(await writes(),[]);
    });
    await scenario("rapid-conflicting-taps",async()=>{
      await page.evaluate(()=>fixture.hold=1);
      await choices.first().tap();
      await page.evaluate(()=>{
        const buttons = document.querySelectorAll(".sheet button.cell");
        buttons[0]?.click();
        buttons[2]?.click();
        fixture.resume();
      });
      assert.deepEqual(await writes(),herdr("1"));
    });
    await scenario("stale-card-same-text",async()=>{
      await page.evaluate(()=>{
        fixture.record.turn++;
        const row = corePane(fixture.host,fixture.host.core,fixture.record);
        fixture.host.items = [row];
        blockedCard(current,fixture.text,row);
      });
      await choices.first().tap();
      assert.deepEqual(await writes(),[]);
      await page.getByRole("button",{name:"关闭",exact:true}).tap();
      await page.locator("#blocked button").tap();
      await choices.last().tap();
      assert.deepEqual(await writes(),[{method:"terminal.keys",params:{terminal:"t7",keys:["3"]}}]);
    },claude,"claude","core");
    for (const lostAck of [false,true]) await scenario(lostAck?"lost-ack":"reopen-submitted",async()=>{
      await page.evaluate(lost=>fixture.lostAck=lost,lostAck);
      await choices.first().tap();
      assert.deepEqual(await writes(),herdr("1"));
      if (await page.locator(".sheet").isVisible()) {
        await choices.first().evaluateAll(buttons=>buttons[0]?.click());
        await page.getByRole("button",{name:"关闭",exact:true}).tap();
      }
      await page.locator("#blocked button").tap();
      assert.equal(await choices.count(),0);
      assert.ok(await fallback.isVisible());
      assert.deepEqual(await writes(),herdr("1"));
    });
    await scenario("prefix-list",async()=>{
      // Fail closed or offer only the real, final block.
      const labels = await choices.allTextContents();
      if (labels.length) {
        assert.equal(labels.length,3);
        assert.match(labels[0],/1\. Yes/);
        assert.match(labels[1],/2\. Yes/);
        assert.match(labels[2],/3\. No/);
      }
      assert.deepEqual(await writes(),[]);
    },"1. Draft\n2. Verify\n"+claude);

    for (const [name,text,kind] of [
      ["claude-truncated",claude.replace("  swift test","  swift …")],
      ["codex-truncated",codex.replace("$ swift test","$ swift …"),"codex"],
      ["grok-truncated-command",grok.replace("│ echo fixture","│ echo …"),"grok"],
      ["agy-no-path",["Accept this file edit?","> 1. Yes, accept this change","2. No, reject this change",
        "↑/↓ Navigate · f full diff","esc to cancel"].join("\n"),"agy"],
      ["ordinary-list","Checks\n1. Draft\n2. Verify\nDone."],
      ["missing-index",claude.replace("3. No","4. No")],
      ["duplicate-index",claude.replace("3. No","2. No")],
      ["multiple-cursors",claude.replace("   2."," ❯ 2.")],
      ["trailing-output",claude+"\nTask finished\n$ "],
      ["unsafe-html","<img src=x><button>Answer</button>\n1. item\n2. item"],
      ["unknown-agent",claude,"unknown"],
      ["claude-cropped",claude.slice(claude.indexOf(" Do you want to proceed?"))],
      ["codex-missing-command",codex.replace("  $ swift test",""),"codex"],
      ["grok-missing-command",grok.replace("  ┃  │ echo fixture",""),"grok"],
      ["agy-wrong-footer",agy.replace("tab Amend · ctrl+g edit/expand command","f full diff"),"agy"],
      ["grok-no-focus",grok.replace("●","○"),"grok"],
      ["grok-truncated",grok.split("\n").slice(0,-1).join("\n"),"grok"],
      ["agy-multiselect","Select tools?\n> 1. [x] A\n  2. [ ] B\n  ↑/↓ Navigate · space Toggle · enter Submit","agy"],
      ...wrongFormat.map(kind=>["fallback-"+kind,claude,kind]),
      ...Object.entries(terminalExamples).map(([kind,text])=>["native-format-"+kind,text,kind]),
    ]) await scenario(name,async()=>{
      assert.ok(await fallback.isVisible());
      assert.equal(await choices.count(),0);
      assert.equal(await page.locator(".sheet img").count(),0);
      assert.deepEqual(await writes(),[]);
    },text,kind);
    await scenario("terminal-fallback",async()=>{
      assert.equal(await choices.count(),0);
      await shot("fallback");
      await page.evaluate(()=>fixture.allowOpen=true);
      await fallback.tap();
      await page.locator("#screen .xterm").waitFor();
      await page.waitForFunction(()=>fixture.events.includes("open"));
      assert.deepEqual(await writes(),[]);
    },"Waiting for input\nSelect in terminal");
    assert.deepEqual(failures,[]);
    console.log("PASS",serial,"offline approval scenarios");
}).catch(error=>{ console.error(error); process.exitCode=1; });
