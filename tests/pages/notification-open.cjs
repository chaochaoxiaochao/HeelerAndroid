// Offline WebView fixture. Exercise the actual boot, inventory, draft and
// navigation functions. Android replies can be delayed to simulate races.
"use strict";
const assert = require("node:assert/strict");
const {withFixturePage} = require("./approval032.cjs");

function installBridge() {
  const schedule = window.setInterval;
  window.setInterval = (fn, delay, ...args) =>
    [2300, 5500].includes(delay) ? 0 : schedule(fn, delay, ...args);
  const snapshot = session => ({
    workspaces: [{workspace_id:"w1",label:"Test"}],
    panes: [{pane_id:"t1",workspace_id:"w1",terminal_id:"term7"}],
    agents: [{pane_id:"t1",agent:"codex",name:"Same",agent_status:"working",terminal_id:"term7",
      agent_session: session && {agent:"codex",kind:"id",value:session}}],
  });
  const f = window.fixture = {
    snapshots: {direct:snapshot(),via:snapshot("s1")},
    targets: {
      direct:{host:"direct",backend:"herdr",pane:"t1",kind:"codex",terminal:"term7"},
      via:{host:"via",backend:"herdr",pane:"t1",kind:"codex",terminal:"term7",session:"s1"},
    },
    core: {address:"t1",state:"live",created_ms:1,pid:42,turn:1,cwd:"/fixture",
      argv:["claude"],status:{app:"claude",state:"working"}},
    tmuxState:"working", foreground:43, posted:[], ready:[], calls:[], unexpected:[],
  };
  window.Android = {
    agentNotificationsReady() {
      f.ready.push({welcome:!!$(".welcome"),loaded:hosts.map(h => [h.id,h.online,h.connecting,h.items.length])});
    },
    call(n, op, raw) {
      const args = JSON.parse(raw), {id,method,cmd} = args;
      f.calls.push([id,method || op]);
      const ok = value => reply(n,structuredClone(value));
      if (op === "list") return ok({pub:"test",hosts:location.search ? [] :
        [{id:"direct",name:"One"},{id:"via",name:"Two",jump:"direct"}]});
      if (op === "connect") {
        const complete = () => ok({home:"/fixture",lastGit:Date.now(),socket:"/fixture/herdr.sock"});
        if (id === "via") f.connectVia = complete;
        else complete();
        return;
      }
      if (op === "notify") { f.posted.push(args); return ok(true); }
      if (op === "rpc" && method === "session.snapshot") {
        const result = structuredClone({snapshot:f.snapshots[id]});
        if (f.hold) {
          f.hold = false;
          f.finish = () => ok(result);
          return;
        }
        if (f.fail) return reply(n,null,"no snapshot");
        return ok(result);
      }
      if (op === "rpc" && method === "agent.read") return ok({read:{text:"output "+id}});
      if (op === "rpc" && method === "agent.focus") return ok(true);
      if (op === "open" || op === "resize" || op === "close") return ok(true);
      if (op === "exec" && cmd.includes("list-panes")) {
        const tmux = ["%3","session","Same","codex","/fixture","state="+f.tmuxState+":app=codex",
          "$1","42","0","41","@2","100","0","","hint","$A"].join("\t")+"\n42 "+f.foreground+"\n";
        if (cmd.includes("__HERDR__")) return ok((id === "via" ? "tmux\n"+tmux : "")+"__HERDR__\n");
        return ok(tmux);
      }
      if (op === "exec" && cmd.includes("capture-pane")) return ok("tmux output");
      if (op === "exec" && cmd.includes("__HEELER_CORE__"))
        return ok(id === "via" ? "\n__HEELER_CORE__\n/fixture/core.sock\n" : "");
      if (op === "coreRpc") {
        if (method === "server.status") return ok({core:{id:"core1"}});
        if (method === "terminal.list") return ok({terminals:[f.core]});
        if (method === "terminal.get") return ok(f.core);
        if (method === "terminal.read") return ok({text:"core output"});
      }
      // No terminal open, takeover, prompt or input is allowed.
      f.unexpected.push([op,args]);
      reply(n,null,"unexpected call");
    },
  };
}

withFixturePage(async page => {
  await page.addInitScript(installBridge);
  await page.goto("https://heeler.invalid/index.html?empty");
  assert.deepEqual(await page.evaluate(async () => {
    await openAgentNotification({});
    return [fixture.ready, !!$(".welcome")];
  }), [[{welcome:true,loaded:[]}],true]);
  await page.goto("https://heeler.invalid/index.html");
  await page.waitForFunction(() => !!fixture.connectVia);
  assert.deepEqual(await page.evaluate(() => fixture.ready), []);
  await page.evaluate(() => fixture.connectVia());
  await page.waitForFunction(() => fixture.ready.length);
  assert.deepEqual(await page.evaluate(() => fixture.ready),
    [{welcome:false,loaded:[["direct",true,false,1],["via",true,false,3]]}]);
  console.log("PASS ready once after welcome or both direct and jump inventories");

  const posted = await page.evaluate(async () => {
    localStorage.notify = "1";
    fixture.snapshots.via.agents[0].agent_status = "done";
    fixture.tmuxState = fixture.core.status.state = "blocked";
    await inventory(hosts[1]);
    localStorage.notify = "0";
    return fixture.posted.map(t => {
      const pane = hosts[1].items.find(p => p.key === t.id);
      return [t.host,t.backend,t.pane,t.kind,t.terminal,t.session,t.identity === targetID(pane)];
    });
  });
  assert.deepEqual(posted, [
    ["via","herdr","t1","codex","term7","s1",true],
    ["via","tmux","%3","codex","","",true],
    ["via","core","t1","claude","t1","",true],
  ]);

  // Verify iOS-aligned concise notification copy, Done toggle, and foreground suppression.
  const alertChecks = await page.evaluate(async () => {
    const first = fixture.posted[0];
    const second = fixture.posted[1];
    const copy = [first.title, first.text, second.title, second.text];
    const beforeLen = fixture.posted.length;
    localStorage.notify = "1";
    localStorage.notifyDone = "0";
    fixture.snapshots.direct.agents[0].agent_status = "done";
    await inventory(hosts[0]);
    const doneSuppressed = fixture.posted.length === beforeLen;
    fixture.snapshots.direct.agents[0].agent_status = "blocked";
    await inventory(hosts[0]);
    const blockedSent = fixture.posted.length === beforeLen + 1;
    // Foreground suppression when already viewing that exact Agent.
    fixture.snapshots.direct.agents[0].agent_status = "working";
    await inventory(hosts[0]);
    openPane(hosts[0].items[0], "chat");
    const lenWhileViewing = fixture.posted.length;
    fixture.snapshots.direct.agents[0].agent_status = "blocked";
    await inventory(hosts[0]);
    const suppressedViewing = fixture.posted.length === lenWhileViewing;
    leave();
    fixture.snapshots.direct.agents[0].agent_status = "working";
    await inventory(hosts[0]);
    fixture.posted.length = beforeLen;
    localStorage.notify = "0";
    localStorage.removeItem("notifyDone");
    return { copy, doneSuppressed, blockedSent, suppressedViewing };
  });
  assert.deepEqual(alertChecks, {
    copy: ["Test · codex", "已完成", "session · codex", "等待回应 — 需要你确认"],
    doneSuppressed: true,
    blockedSent: true,
    suppressedViewing: true,
  });
  console.log("PASS iOS-aligned alert copy, Done toggle, and active-Agent suppression");

  const observed = await page.evaluate(async () => {
    const f = fixture, seen = [];
    agentPreference("surface","terminal");
    filter = "direct";
    go(5);
    hosts[1].busy = true;
    hosts[1].items = hosts[1].items.filter(p => p.backend !== "herdr");
    // Default terminal preference opens directly into live terminal.
    await openAgentNotification(f.targets.via);
    const termMode = mode;
    // Chat preference opens into chat and preserves draft & selection.
    agentPreference("surface","chat");
    for (const target of [f.targets.via, f.targets.direct, ...f.posted]) {
      await openAgentNotification(target);
      const d = $("#draft");
      seen.push([current?.host.id,current?.backend,current?.id,mode,d?.value,d?.selectionStart,d?.selectionEnd]);
      if (seen.length === 1) {
        d.value = "unsent 草稿";
        d.oninput();
        d.setSelectionRange(1,4);
      }
    }
    // Path-valued Herdr session (e.g. pi) opens with pathSession: true and empty session.
    const savedVia = structuredClone(f.snapshots.via);
    f.snapshots.via.agents[0].agent = "pi";
    f.snapshots.via.agents[0].agent_session = { agent: "pi", kind: "path", value: "/private/pi.jsonl" };
    agentPreference("surface","terminal");
    await openAgentNotification({
      host: "via", backend: "herdr", pane: "t1", kind: "pi", terminal: "term7", session: "", pathSession: true,
    });
    const piOpened = current?.kind === "pi" && mode === "terminal";
    f.snapshots.via = savedVia;
    hosts[1].busy = false;
    back();
    return {termMode,piOpened,seen,preference:agentPreference("surface"),tab,current};
  });
  assert.deepEqual(observed, {termMode:"terminal",piOpened:true,seen:[
    ["via","herdr","t1","chat","",0,0],
    ["direct","herdr","t1","chat","",0,0],
    ["via","herdr","t1","chat","unsent 草稿",1,4],
    ["via","tmux","%3","chat","",0,0],
    ["via","core","t1","chat","",0,0],
  ],preference:"terminal",tab:0,current:null});
  console.log("PASS exact host, backend and pane, empty cache, hidden host, draft and selection");

  await page.evaluate(async () => {
    const f = fixture, h = hosts[1], t = f.targets.via;
    filter = "";
    const reject = window.rejectTap = async (name, target) => {
      toast("");
      await openAgentNotification(target);
      if (current || tab !== 0 || !$("#rows") || !$("#toast").textContent.includes("通知中的 Agent"))
        throw Error("unsafe or silent fallback: "+name);
    };
    const before = f.calls.length;
    for (const target of [{},null,{...t,host:"removed"},{...t,backend:"ssh"},{...t,terminal:""},
        {...t,pane:42},{...t,session:{}},{...f.posted[1],identity:""},{...f.posted[2],identity:""}])
      await reject(JSON.stringify(target),target);
    h.online = false;
    await reject("disconnected",t);
    h.online = true;
    setHostService(h,"Herdr TUI",false);
    await reject("disabled",t);
    if (f.calls.length !== before) throw Error("unexpected connection or probe");
    await setHostService(h,"Herdr TUI",true);

    for (const field of ["pane","kind","terminal","session"]) await reject(field,{...t,[field]:"changed"});
    await reject("session omitted",{...t,session:""});
    await reject("wrong identity",{...t,identity:"other"});
    f.fail = true;
    await reject("snapshot rejected",t);
    f.fail = false;
    const saved = f.snapshots.via;
    for (const [name, mutate] of [
      ["exit",s => s.panes = []],
      ["shell",s => s.agents = []],
      ["ambiguous panes",s => s.panes.push(s.panes[0])],
      ["ambiguous agents",s => s.agents.push(s.agents[0])],
      ["inconsistent terminal",s => s.agents[0].terminal_id = "term8"],
      ["reused pane",s => s.panes[0].terminal_id = s.agents[0].terminal_id = "term8"],
      ["reused session",s => s.agents[0].agent_session.value = "s2"],
      ["session type",s => s.agents[0].agent_session.kind = "path"],
      ["missing session",s => delete s.agents[0].agent_session],
    ]) {
      mutate(f.snapshots.via = structuredClone(saved));
      await reject(name,t);
    }
    f.snapshots.via = saved;
    f.foreground++;
    f.core.created_ms++;
    await reject("reused tmux process",f.posted[1]);
    await reject("reused Core terminal",f.posted[2]);
    f.foreground = 0;
    delete f.core.created_ms;
    for (const target of f.posted.slice(1)) {
      const row = await freshPane(h,target.backend,target.pane);
      await reject("incomplete "+target.backend+" identity",{...target,identity:targetID(row)});
    }
  });
  console.log("PASS invalid and stale identities, disabled services, disconnection and read errors");

  const final = await page.evaluate(async () => {
    const f = fixture, {direct,via} = f.targets;
    f.hold = true;
    let pending = openAgentNotification(direct);
    await openAgentNotification(via);
    f.finish();
    await pending;
    if (current?.host.id !== "via" || (drafts.get(targetID(current)) || "") !== "unsent 草稿") throw Error("older tap won");

    f.hold = true;
    pending = openAgentNotification(direct);
    go(4);
    f.finish();
    await pending;
    if (current || tab !== 4) throw Error("manual navigation lost");

    f.hold = true;
    pending = openAgentNotification(via);
    hosts[1].items = hosts[1].items.map(p => p.backend === "herdr" ? {...p,status:"working"} : p);
    f.finish();
    await pending;
    if (current?.status !== "working") throw Error("newer poll overwritten");

    f.hold = true;
    pending = rejectTap("disabled while reading",direct);
    setHostService(hosts[0],"Herdr TUI",false);
    f.finish();
    await pending;

    f.hold = true;
    pending = rejectTap("poll superseded snapshot",via);
    hosts[1].items = [];
    f.finish();
    await pending;
    return [f.ready.length,f.unexpected];
  });
  assert.deepEqual(final,[1,[]]);
  console.log("PASS later tap and manual navigation win, concurrent service and inventory changes, no writes");

  // Native Herdr done: keep server status verbatim; clear via agent.focus on foreground return.
  const nativeDoneChecks = await page.evaluate(async () => {
    const f = fixture;
    await setHostService(hosts[0], "Herdr TUI", true);
    const h = hosts[0];
    const focusCalls = () => f.calls.filter(([id, m]) => id === "direct" && m === "agent.focus").length;
    const setAgent = (agent_status) => {
      f.snapshots.direct = {
        workspaces: [{ workspace_id: "w1", label: "Test" }],
        panes: [{ pane_id: "t2", workspace_id: "w1", terminal_id: "term9" }],
        agents: [{ pane_id: "t2", agent: "pi", name: "NativePi", agent_status, terminal_id: "term9" }],
      };
    };

    setAgent("working");
    await inventory(h);
    openPane(h.items.find(p => p.id === "t2"), "chat");

    // Pane finishes natively to "done" while in background; returning to foreground calls agent.focus.
    setAgent("done");
    await inventory(h);
    const beforeResume = h.items.find(p => p.id === "t2")?.status;
    const focusBefore = focusCalls();
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise(r => setTimeout(r, 20));
    const afterResumeRow = h.items.find(p => p.id === "t2")?.status;
    const afterResumeCurrent = current?.status;
    const focusDelta = focusCalls() - focusBefore;
    leave();
    return { beforeResume, afterResumeRow, afterResumeCurrent, focusDelta };
  });
  assert.deepEqual(nativeDoneChecks, {
    beforeResume: "done",
    afterResumeRow: "idle",
    afterResumeCurrent: "idle",
    focusDelta: 1,
  });
  console.log("PASS native Herdr done clears via agent.focus on foreground return");
  console.log("PASS Agent notification routing");
}).catch(error => { console.error(error); process.exitCode = 1; });
