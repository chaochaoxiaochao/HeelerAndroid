// The bot pages against a stateful fake of the bot service. It follows docs/protocol.md of pi-bot: every request with a key
// has one effect, and the page only shows what the service says. RESULT gets the cases, each set after its assertions held.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { withFixturePage } = require("./approval032.cjs");
const shots = process.argv[2];
const cases = {};
const save = () => { if (process.env.RESULT) fs.writeFileSync(process.env.RESULT, JSON.stringify({ cases })); };
save();
async function show(name, work) { await work(); cases[name] = true; save(); console.log("PASS " + name); }

function installBridge() {
  const query = new URLSearchParams(location.search), now = Date.now(), GIF = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  const plan = (names, at, state = "now") => names.map((name, i) => ({ name, state: i < at ? "done" : i === at ? state : "" }));
  const steps = { 1: ["找页面", "改颜色", "测试", "合入"], 2: ["看日志", "找原因", "给结论"], 3: ["画", "合成", "交付"] };
  const task = (id, title, project, status, words, more = {}) => ({ id, title, project, status, words, at: 1, goal: title + "的要求", base: "main", readonly: id === 2, paneId: "w9:p" + id, clock: { worked: 60000 * id, since: status === "running" ? now - 5000 : null }, context: 10 * id, started: true, model: "agy/neon", modelName: "Gemini 4 Neon", thinking: "high", nextModel: null, session: null, merging: false, ...more });
  const f = window.fixture = {
    calls: [], failed: 0, dropped: 0, seq: 5, chat: 1, waiting: [], bot: query.get("s") !== "install", plain: query.get("s") === "plain", install: [], busy: false, answering: false, protocol: 3, keys: {}, sent: {}, n: 100, compacted: 0,
    tasks: [task(1, "深色模式", "HeelerAndroid", "running", "在改颜色"), task(2, "CI 为什么红", "pi-toolkit", "running", "在看日志"), task(3, "鹈鹕动图", null, "running", "在画第 6 帧"), task(4, "旧网页", null, "done", "做好了")],
    decisions: [], cards: [], routes: [{ message: 1, taskId: 1, how: "new" }, { message: 1, taskId: 2, how: "new" }, { message: 1, taskId: 3, how: "new" }],
    kits: [{ name: "pi-web-access", text: "搜网页、读链接", pack: true, tools: ["web_search", "fetch_content"], skills: [], on: true }, { name: "web-browser", text: "打开网页、点按、截图", on: true }, { name: "tapd", text: "查和改 TAPD 需求、缺陷", warning: "它能改 TAPD 上的线上数据，隔离环境拦不住。" }, { name: "pdlog", text: "解压和查看日志" }, { name: "pi-codex-edit", text: "改文件", never: "改项目要走任务" }],
    messages: [{ id: "a", role: "user", text: "给 Heeler 加深色模式，CI 红了也查下，再把鹈鹕做成动图", at: now - 600000, message: 1, key: "k1" }, { id: "b", role: "assistant", text: "好，三件一起做，有要你定的再问你。", at: now - 599000 }],
    log: { 1: [{ id: "s1", kind: "event", text: "新会话，读了项目规矩", at: 1 }, { id: "s2", kind: "user", text: "给 Heeler 加深色模式", at: 2 }, { id: "s3", kind: "agent", text: "开始了。", at: 3 }] },
    helpers: [{ name: "查页面", status: "completed", paneId: null, step: 0 }, { name: "查主题", status: "running", paneId: "w9:p8", step: 1 }],
    schedules: [{ id: 1, title: "看 CI", when: "每天 9:00", enabled: true, nextTime: "1月1日 9:00", project: "pi-toolkit", last: { time: "12月31日 9:00", summary: "没有变化" } }, { id: 2, title: "总结这周", when: "每周五 17:00", enabled: false, nextTime: "1月8日 17:00", project: null, last: null }],
    projects: { HeelerAndroid: { memory: ["签名文件不进 Git"], rules: ["改界面要在模拟器上截图看过", "合入前跑 ci/test.sh"] }, "pi-toolkit": { memory: [], rules: [] } },
    botModel: { model: "codex/astra", modelName: "GPT-6.3 Astra", thinking: "medium" },
    models: [["codex/sol", "GPT-6.2 Sol", "OpenAI Codex"], ["codex/astra", "GPT-6.3 Astra", "OpenAI Codex"], ["codex/luna", "GPT-6 Luna", "OpenAI Codex"], ["agy/neon", "Gemini 4 Neon", "Antigravity", ["low", "medium", "high"], true], ...Array.from({ length: 40 }, (_, i) => ["zen/" + i, "Zen " + i, "OpenCode Zen", ["off"]])].map(([model, name, provider, levels = ["low", "medium", "high", "xhigh", "max"], own = false]) => ({ model, name, provider, levels, own, window: 500000 })),
    persona: { "SOUL.md": "# 你是谁\n", "USER.md": "- 叫我老马\n- 结论先说\n", "AGENTS.md": "" }, tone: "短句",
    change() { f.seq++; f.chat++; for (const wake of f.waiting.splice(0)) wake(); },
    get: (id) => f.tasks.find((t) => t.id === +id), id: () => ++f.n,
    ask(taskId, question, reason, options, more = {}) { const t = f.get(taskId); if (t) Object.assign(t, { status: "awaiting_user", words: "在等你回话", clock: { worked: 65000 * taskId, since: null } }); const d = { id: f.id(), taskId: taskId || null, title: t?.title ?? null, project: t?.project ?? null, kind: "choice", type: null, question, reason, options: options.map(([label, detail, id], i) => ({ id: id || "option-" + (i + 1), label, detail })), recommended: taskId ? "option-1" : null, status: "pending", answer: null, createdAt: Date.now(), answeredAt: null, closed: false, change: false, execute: null, ...more }; f.decisions.push(d); return d; },
    settle(d, option, text) { const o = d.options.find((x) => x.id === option); Object.assign(d, { status: "answered", answer: option || text, answerLabel: o?.label || text, answeredAt: Date.now(), change: d.kind === "choice" && !d.type }); return o; },
    card(taskId, more) { const t = f.get(taskId), c = { id: f.id(), taskId, title: t.title, project: t.project, base: "main", kind: "done", headline: "做好了", summary: "", points: [], code: null, next: null, deviations: null, notes: [], notice: null, check: null, review: null, diff: { files: 0, added: 0, removed: 0 }, repos: [], files: [], clock: { worked: t.clock.worked + 1000 }, at: Date.now(), outcome: null, merging: false, readonly: t.readonly, ...more }; Object.assign(t, c.kind === "merge" ? { status: "awaiting_merge", words: "做好了，等你合入" } : { status: "done", words: c.headline }, { clock: { worked: c.clock.worked, since: null } }); f.cards.push(c); return c; },
  };
  const stopped = (t) => { if (["done", "merged", "stopped"].includes(t.status)) return; Object.assign(t, { status: "stopped", words: "停下了，改动留着", clock: { worked: 90000, since: null } }); for (const d of f.decisions) if (d.taskId === t.id && d.status === "pending") Object.assign(d, { status: "answered", answer: "x", answerLabel: "已停下，不用选了", closed: true, answeredAt: Date.now() }); };
  const tone = { unconfirmed: "red", running: "blue", awaiting_user: "amber", awaiting_merge: "amber", queued: "grey", stopped: "grey", done: "green", merged: "green" };
  const seen = (t) => { const over = ["done", "merged", "stopped"].includes(t.status), names = steps[t.id] || ["开始", "在做", "交付"]; return { ...t, view: { name: t.status, tone: tone[t.status], live: !over, words: t.words, terminal: t.status !== "queued", plan: plan(names, t.status === "queued" ? -1 : ["done", "merged"].includes(t.status) ? 9 : t.status === "awaiting_merge" ? names.length - 1 : t.at, ["awaiting_user", "awaiting_merge"].includes(t.status) ? "wait" : over ? "" : "now") } }; };
  const log = (id, kind, text) => (f.log[id] ??= []).push({ id: "s" + f.id(), kind, text, at: Date.now() });
  const wish = (id, text) => { let t = f.get(id); if (["done", "merged", "stopped"].includes(t.status)) { t = { ...t, id: f.id(), versions: [...t.versions || [t.id], +id], status: "running", words: "接着改", at: 0, clock: { worked: 0, since: Date.now() } }; f.log[t.id] = [...f.log[id] || []]; f.tasks = f.tasks.map((x) => x.id === +id ? t : x); f.moved = { from: +id, to: t.id }; log(t.id, "event", "接着上次的会话"); } log(t.id, "user", text); (f.sent[t.title] ??= []).push(text); return t; };
  // What the real bot decides with a model, here with a few words.
  const said = (text, project, key) => {
    const message = f.id(), reply = (words) => setTimeout(() => { f.messages.push({ id: "r" + f.id(), role: "assistant", text: words, at: Date.now() }); f.change(); }, 30);
    f.messages.push({ id: "m" + message, role: "user", text, at: Date.now(), message, key });
    if (/^停/.test(text)) return f.ask(0, "停哪件？", "停下的改动会留着，随时能接着做。", [...f.tasks.filter((t) => seen(t).view.live).map((t) => [t.title, t.words, "task-" + t.id]), ["全部停下", "改动都留着", "all"]], { type: "stop" });
    if (/^(合入|推送|可以)/.test(text)) return reply("合入和推送要你点卡片，打字不算。");
    if (/^以后/.test(text)) { const name = /Heeler/.test(text) ? "HeelerAndroid" : null; if (name) f.projects[name].memory.push(text); else f.persona["USER.md"] += "- " + text + "\n"; return f.decisions.push({ id: f.id(), taskId: null, kind: "memory", question: text, options: [], status: "answered", project: name, createdAt: Date.now() }); }
    if (/背景/.test(text)) { wish(1, text); f.routes.push({ message, taskId: 1, how: "continue" }); return reply("好，加上。"); }
    if (/番茄|启动慢/.test(text)) { const id = f.id(); f.tasks.unshift(task(id, text.slice(0, 6), project || null, "queued", "排队中", { made: message })); f.routes.push({ message, taskId: id, how: "new" }); return reply("好，做完一件就开始。"); }
    reply("在呢。");
  };
  const once = (work) => (p) => { if (p.key && f.keys[p.key]) return { ok: true }; const result = work(p); if (p.key) f.keys[p.key] = 1; f.change(); return result || { ok: true }; };
  const lines = () => f.persona["USER.md"].split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2));
  const methods = {
    "bot.main": () => ({ protocol: f.protocol }),
    "bot.overview": () => {
      if (f.protocol !== 3) return { protocol: f.protocol, version: "0.2.0", tasks: [{ odd: true }] };
      const tasks = f.tasks.map(seen), live = tasks.filter((t) => t.view.live), waiting = [...f.cards.filter((c) => c.kind === "merge" && !c.outcome && !c.merging).map((c) => ({ key: "card:" + c.id, target: "card-" + c.id, taskId: c.taskId, at: c.at, title: c.title, text: "等你合入" })), ...f.decisions.filter((d) => d.status === "pending").map((d) => ({ key: "decision:" + d.id, target: "decision-" + d.id, taskId: d.taskId, at: d.createdAt, title: d.title || "Bot", text: d.question }))].sort((a, b) => a.at - b.at);
      return { protocol: 3, version: "0.3.0", now: Date.now(), tasks, decisions: f.decisions, cards: f.cards, waiting, line: live.length ? live.length + " 件在做" : "现在没在做事", mood: f.busy ? "think" : waiting.length ? "ask" : live.length ? "busy" : "idle", busy: f.busy, answering: f.answering, ...(f.plainContext ? {} : { model: f.botModel }), last: null, schedules: f.schedules,
        projects: Object.keys(f.projects).map((name) => ({ name, dir: "/home/u/" + name, aliases: f.projects[name].aliases || [], tasks: f.tasks.filter((t) => t.project === name).length })), herdrSession: "bot", seq: f.seq, chat: f.chat };
    },
    "chat.list": ({ task: id }) => { if (id) { if (f.moved?.from === id) id = f.moved.to; return { task: id, log: [...f.log[id] || [], ...f.decisions.filter((d) => d.taskId === id && d.kind === "choice").map((d) => ({ id: "d" + d.id, kind: "ask", at: d.createdAt, decision: d })), ...f.cards.filter((c) => c.taskId === id).map((c) => ({ id: "r" + c.id, kind: "result", at: c.at, card: c }))].sort((a, b) => a.at - b.at), helpers: id === 1 ? f.helpers : [], ...(f.oldTalk ? {} : { talk: [...(f.talk?.[id] || []), ...(f.log[id] || []).map((x) => ({ ...x, side: { user: "user", event: "event" }[x.kind] || "agent" })), ...f.decisions.filter((d) => d.taskId === id && d.kind === "choice").map((d) => ({ id: "d" + d.id, side: "agent", kind: "ask", at: d.createdAt, decision: d })), ...f.cards.filter((c) => c.taskId === id).map((c) => ({ id: "r" + c.id, side: "agent", kind: "report", at: c.at, card: c, report: { status: "done", headline: c.headline, summary: c.summary, points: c.points, verification: "跑了 npm test", deviations: "" } }))].sort((a, b) => a.at - b.at) }) }; } return { messages: f.messages, routes: f.routes.map((r) => ({ ...r, title: f.get(r.taskId)?.title || "旧的", project: f.get(r.taskId)?.project })), busy: f.busy }; },
    "chat.send": once(({ text, project, key }) => { said(text, project, key); }),
    "chat.stop": once(() => { f.answering = f.busy = false; }),
    "chat.retry": once(({ id }) => { delete f.messages.find((m) => m.id === id).error; }),
    "chat.move": once(({ message, task: to, from }) => { const text = f.messages.find((m) => m.message === message).text, old = f.get(from); f.routes = f.routes.filter((r) => r.message !== message || r.taskId !== from); f.sent[old.title] = (f.sent[old.title] || []).filter((x) => x !== text); if (old.made === message) stopped(old); if (to) { wish(to, text); f.routes.push({ message, taskId: to, how: "continue" }); } }),
    "task.message": once(({ id, text }) => { wish(id, text); }),
    "task.merge": once(({ id, report }) => { const c = f.cards.find((x) => x.id === report); c.outcome = "merged"; f.merges = (f.merges || 0) + 1; Object.assign(f.get(id), { status: "merged", words: "已合入，还没推送" }); f.decisions.push({ ...f.ask(0, "推送到远端吗？", "已在你电脑的 main 上，远端还没有。", []), kind: "push", taskId: id, title: c.title, project: c.project, id: f.id() }); f.decisions.splice(-2, 1); }),
    "task.sendBack": once(({ id, reason, report }) => { f.cards.find((x) => x.id === report).outcome = "again"; Object.assign(f.get(id), { status: "running", words: "接着改" }); log(id, "user", reason); }),
    "task.stop": once(({ id, ids }) => { for (const t of f.tasks) if ((ids || [id]).includes(t.id)) stopped(t); }),
    "task.session": once(({ id, action }) => { const t = f.get(id); if (action === "new") { t.context = 2; log(id, "event", "新会话，带上了之前的摘要"); } else { t.context = 5; log(id, "event", "整理过上下文"); } }),
    "task.delete": once(({ id }) => { f.tasks = f.tasks.filter((t) => t.id !== id); }),
    "task.open": ({ id }) => { const t = f.get(id); t.paneId = "w9:p" + id; return { task: seen(t) }; },
    "task.diff": () => ({ diff: "diff --git a/style.css b/style.css\n--- a/style.css\n+++ b/style.css\n@@ -1,2 +1,2 @@\n // rules <b>\n-#fff\n+var(--bg)" + "x".repeat(300) + "\n" }),
    "decision.answer": once(({ id, option, text }) => { const d = f.decisions.find((x) => x.id === id), t = f.get(d.taskId); f.settle(d, option, text); if (d.kind === "push") { d.execute = option === "allow" ? "done" : "denied"; if (option === "allow") { f.pushes = (f.pushes || 0) + 1; t.words = "已合入并推送"; } } else if (d.type === "stop") { for (const x of f.tasks) if (option === "all" || option === "task-" + x.id) stopped(x); } else if (t) { Object.assign(t, { status: "running", words: "按你选的接着做" }); (f.sent[t.title] ??= []).push(d.answerLabel); } }),
    "decision.change": once(({ id, option, text }) => { const d = f.decisions.find((x) => x.id === id); f.settle(d, option, text); (f.sent[d.title] ??= []).push("改成" + d.answerLabel); }),
    "memory.undo": once(({ id }) => { const d = f.decisions.find((x) => x.id === id); d.status = "undone"; if (d.project) f.projects[d.project].memory = f.projects[d.project].memory.filter((x) => x !== d.question); else f.persona["USER.md"] = f.persona["USER.md"].replace("- " + d.question + "\n", ""); }),
    "memory.forget": once(({ text, project }) => { if (project) f.projects[project].memory = f.projects[project].memory.filter((x) => x !== text); else f.persona["USER.md"] = f.persona["USER.md"].replace("- " + text + "\n", ""); }),
    "project.aliases": ({ name, aliases }) => { f.projects[name].aliases = aliases.map((x) => x.trim()).filter(Boolean); f.change(); return {}; },
    "project.remove": once(({ name }) => { delete f.projects[name]; }),
    "project.get": ({ name }) => ({ name, dir: "/home/u/" + name, ...f.projects[name] }),
    "bot.context": () => ({ ...methods.contextNow(), ...(f.plainContext ? {} : { kits: f.kits.filter((k) => k.on).map((k) => k.name) }) }),
    contextNow: () => f.plainContext ? { percent: 30, summary: null } : { limit: 40000, auto: 30000, most: 485616, rest: { tokens: 20000, minutes: 60 }, ...f.limits, ...(f.renewed ? { percent: 9, tokens: 3600, parts: { rules: 3600, summary: 0, chat: 0, tasks: 0 }, summary: null } : f.compacted ? { percent: 11, tokens: 4400, parts: { rules: 3400, summary: 1000, chat: 0, tasks: 0 }, summary: "三件事在做" } : { percent: 30, tokens: 12000, parts: { rules: 3400, summary: 0, chat: 600, tasks: 8000 }, summary: null }) },
    "bot.limits": ({ auto, rest, minutes }) => { const old = { auto: 30000, rest: { tokens: 20000, minutes: 60 }, ...f.limits }, now = auto ?? old.auto; f.limits = { auto: now, limit: now + 10000, rest: { tokens: Math.min(rest ?? old.rest.tokens, now - 5000), minutes: minutes ?? old.rest.minutes } }; return methods["bot.context"](); },
    "model.list": () => ({ models: f.models, bot: f.botModel, tasks: f.taskModel || null, pi: { model: "agy/neon", modelName: "Gemini 4 Neon", thinking: "high" } }),
    "model.set": ({ of, model, thinking }) => { const named = { model, modelName: f.models.find((m) => m.model === model)?.name, thinking }; if (of === "bot") f.botModel = named; else if (of === "tasks") f.taskModel = model && { model, thinking }; else { const t = f.get(of); if (t.status === "running") t.nextModel = named; else Object.assign(t, named); } f.change(); return { ok: true }; },
    "bot.new": once(() => { f.renewed = true; f.messages.push({ id: "n" + f.id(), role: "event", text: "开了新会话，前面的聊天 Bot 不再带着", at: Date.now() }); return { done: true }; }),
    "bot.compact": once(() => { f.compacted++; f.messages.push({ id: "c" + f.id(), role: "event", text: "整理了前面的对话，记录都在上面", at: Date.now() }); return { done: true, before: 30, ...methods["bot.context"]() }; }),
    "kits.list": () => ({ kits: f.kits.map((k) => ({ from: "", pack: false, tools: [], skills: [k.name], never: null, on: false, fresh: [], warning: null, ...k })) }),
    "kits.add": ({ name }) => { Object.assign(f.kits.find((k) => k.name === name), { on: true, fresh: [] }); return methods["kits.list"](); },
    "kits.remove": ({ name }) => { f.kits.find((k) => k.name === name).on = false; return methods["kits.list"](); },
    "persona.reset": ({ name }) => { f.persona[name] = "出厂的\n"; return { file: { name, text: f.persona[name] } }; },
    "persona.list": () => ({ resets: ["SOUL.md", "AGENTS.md"], files: Object.entries(f.persona).map(([name, text]) => ({ name, text })), tone: f.tone, memory: lines() }),
    "persona.save": ({ name, text }) => { f.persona[name] = text; return { file: { name, text } }; },
    "persona.tone": ({ name }) => { f.tone = name; return { tone: name }; },
    "schedule.toggle": once(({ id, enabled }) => { f.schedules.find((s) => s.id === id).enabled = enabled; }),
    "schedule.delete": once(({ id }) => { f.schedules = f.schedules.filter((s) => s.id !== id); }),
  };
  const pane = (id, workspace, terminal, name) => ({ workspaces: [{ workspace_id: workspace, label: name, tab_count: 1 }], tabs: [], panes: [{ pane_id: id, workspace_id: workspace, terminal_id: terminal }], agents: [{ pane_id: id, workspace_id: workspace, terminal_id: terminal, agent: "pi", name, agent_status: "working", terminal_title: name }] });
  const join = (all) => ({ snapshot: Object.fromEntries(["workspaces", "tabs", "panes", "agents"].map((key) => [key, all.flatMap((x) => x[key])])) });
  window.Android = {
    call(n, op, raw) {
      const p = JSON.parse(raw), ok = (value) => setTimeout(() => reply(n, structuredClone(value))), no = (text) => setTimeout(() => reply(n, null, text));
      if (op !== "coreRpc" || p.method !== "events.wait") f.calls.push([op, p.method || p.cmd || "", p]);
      if (op === "list") return ok({ pub: "test", hosts: [{ id: "pc", name: "电脑", addr: "pc", user: "u" }] });
      if (op === "connect") return ok({ home: "/home/u", lastGit: Date.now(), socket: "/home/u/.config/herdr/herdr.sock" });
      if (op === "exec" && p.cmd.includes("list-panes")) return ok("__HERDR__\n" + (f.plain ? "" : f.bot ? "__BOT__\n" : "__NOBOT__\n"));
      if (op === "exec" && p.cmd.includes("pi-bot-install/log")) { const text = f.install.shift(); if (text?.includes("__DONE__")) { f.bot = true; f.protocol = f.after ?? 3; } return text === undefined ? no("lost") : ok(text); }
      if (op === "exec") return ok("");
      if (op === "rpc" && p.method === "session.snapshot") return ok(p.socket ? join([1, 2, 3, 4, 8].map((i) => pane("w9:p" + i, "w9", "term" + i, "p" + i))) : join([pane("w1:p1", "w1", "term0", "search-ranking")]));
      if (op === "rpc") return ok({ read: { text: "" } });
      if (op === "updateFile") return f.refuse ? no(f.refuse) : ok("0.3.0-bot.2");
      if (op === "updateInfo") return ok({ version: "0.3.0-bot.1", code: 23, leftover: [] });
      if (op === "updateInstall") return ok("cancelled");
      if (op === "picture") return p.path.includes("太大") ? no("too large") : ok(GIF);
      if (op === "coreRpc") {
        if (f.failed) { f.failed--; return no("connection refused"); }
        if (f.broken === p.method) return no("cannot read");
        if (f.slow?.[p.method]) { const wait = f.slow[p.method].shift(), old = structuredClone(methods[p.method](p.params)); if (wait) return void setTimeout(() => ok(old), wait); }
        if (p.method === "events.wait") { if (p.params.since !== f.seq || p.params.chat !== f.chat) return ok({}); return void f.waiting.push(() => ok({})); }
        if (!methods[p.method]) return no("no method " + p.method);
        const result = methods[p.method](p.params);
        // The host did it, and the answer got lost on the way.
        if (f.dropped && p.params.key) { f.dropped--; return no("connection lost"); }
        return ok(result);
      }
      return ok(true);
    },
  };
}

(async () => {
  const T = (id) => `[data-testid="${id}"]`;
  await withFixturePage(async (p) => {
    p.setDefaultTimeout(6000);
    const errors = [];
    p.on("pageerror", (e) => { errors.push(e.message); console.error("page error:", e.stack); });
    const see = (sel) => p.locator(sel).first().waitFor(), gone = (sel) => p.locator(sel).first().waitFor({ state: "detached" });
    const tap = (sel) => p.locator(sel).first().click(), text = (sel) => p.locator(sel).first().innerText(), count = (sel) => p.locator(sel).count();
    const calls = (method) => p.evaluate((m) => fixture.calls.filter((c) => c[1] === m).map((c) => c[2].params), method);
    const words = (value) => p.getByText(value).first().waitFor(), run = (work, value) => p.evaluate(work, value);
    const shot = async (name) => {
      const wide = await run(() => [document.documentElement, main, document.querySelector("#botList"), document.querySelector(".sheet")].filter(Boolean).map((e) => e.scrollWidth - e.clientWidth));
      const past = await run(() => [...document.querySelectorAll("main *, .sheet *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map((e) => e.tagName + "." + e.className + "#" + e.id + " " + Math.round(e.getBoundingClientRect().left) + "-" + Math.round(e.getBoundingClientRect().right)));
      assert.ok(wide.every((n) => n <= 0), name + " overflows: " + wide + " " + past.join(" | "));
      if (shots) { fs.mkdirSync(shots, { recursive: true }); await p.waitForTimeout(150); await p.screenshot({ path: path.join(shots, name + ".png") }); }
    };
    const say = async (value) => { await p.locator(T("bot-composer")).fill(value); await tap(T("bot-send")); };
    const open = async (query = "") => { await p.goto("https://heeler.invalid/index.html" + query); };
    const fresh = async () => { await run(() => localStorage.clear()); await open(); await see(T("bot-entry")); await tap(T("bot-entry")); await see(T("live-card")); };
    const card = (title, id = "card-choice") => `${T(id)}:has(.botAbout[aria-label="${title}"])`;
    // The terminal is on screen a moment before it connects.
    const opened = async (n) => { await p.waitForFunction((k) => fixture.calls.filter((c) => c[0] === "open").length >= k, n); return run((k) => fixture.calls.filter((c) => c[0] === "open")[k - 1][2].cmd, n); };
    const three = () => run(() => { const f = fixture;
      f.ask(1, "默认跟随系统，还是默认浅色？", "12 个页面改好了 7 个，写开关前要先定。", [["跟随系统", "手机切深色，App 跟着变"], ["默认浅色", "要自己去开"]]);
      f.ask(2, "能重跑一次 CI 吗？", "只红过一次，重跑能确认是不是必现。", [["跑这一次", "约 4 分钟"], ["先别跑", "按时区问题下结论"]]);
      f.ask(3, "要动图还是视频？", "GIF 放不了声音。", [["就要动图", "微信里能直接发"], ["改成视频", "文件大约 3 MB"]]); f.change(); });
    const done = () => run(() => { const f = fixture;
      f.card(2, { headline: "找到了：测试写死了年份", summary: "跨年那天就会失败，和代码改动无关。", code: { file: "tests/when.test.mjs:42", text: "- assert.equal(year, 2026)\n+ assert.equal(year, now.getUTCFullYear())" }, next: "修一下 CI 的测试" });
      f.card(3, { headline: "动图做好了", summary: "踏板、车轮、围巾会动。", files: [{ path: "/home/u/files/鹈鹕.gif" }, { path: "/home/u/files/原图.html" }] });
      f.card(1, { kind: "merge", headline: "深色模式改好了", points: ["12 个页面支持深色", "设置里多了一个开关"], check: { ok: true, command: "npm test" }, notes: ["没找人审查"], diff: { files: 12, added: 186, removed: 74 } }); f.change(); });

    await p.emulateMedia({ colorScheme: "dark" });
    await p.addInitScript(installBridge);
    await open("?s=plain");
    await see(T("own-agent-row"));
    assert.equal(await count(T("bot-entry")) + await count(".botSection"), 0, "a computer without a bot looks as before");
    await open("?s=install");
    await see(T("bot-offer"));
    await tap(T("bot-offer"));
    assert.equal(await run(() => fixture.calls.filter((c) => c[1].includes("pi-bot-install")).length), 0, "nothing runs before the user agrees");
    await run(() => { fixture.install = ["缺少 git。装好后再试\n__FAILED__\n"]; });
    await tap(T("bot-install"));
    await words("没有装好");
    assert.match(await text(".botLog"), /缺少 git/);
    await run(() => { fixture.install = ["Installing npm:@maxiaochao/pi-bot...\n", "Installed\n已安装并启动\n__DONE__\n"]; });
    await p.getByText("再试一次").click();
    await words("Installing npm");
    await see(T("live-card"));
    console.log("PASS A computer without the bot gets it with one tap");

    await fresh();
    await show("chat-cards", async () => {
      assert.equal(await count(T("live-row")), 3);
      assert.match(await text(T("live-row")), /深色模式[\s\S]*HeelerAndroid[\s\S]*在改颜色/);
      assert.equal(await count(".botPage .botFace"), 1, "one bot, one face; tasks have none");
      assert.equal(await count(`${T("live-card")} .botFace, .botCard .botFace`), 0);
      await shot("chat-live");
      await done();
      await see(T("card-merge"));
      const merge = await text(T("card-merge")), found = await text(card("CI 为什么红", "card-done")), gif = await text(card("鹈鹕动图", "card-done"));
      for (const part of [/深色模式改好了/, /12 个页面支持深色/, /检查通过 · 没找人审查/, /12 个文件 \+186 -74|12 个文件\s*\+186\s*[-−]74/, /合入 main/]) assert.match(merge, part);
      for (const part of [/写死了年份/, /when\.test\.mjs:42/, /- assert\.equal\(year, 2026\)/, /让它改/]) assert.match(found, part);
      assert.match(gif, /原图\.html/);
      await see(T("bot-picture") + " img");
      assert.doesNotMatch(gif, /鹈鹕\.gif/, "a picture that is shown is not listed again");
      await shot("chat-done");
      await p.locator(card("CI 为什么红", "card-done")).scrollIntoViewIfNeeded(); await shot("chat-found");
      await tap(T("card-merge") + " " + T("task-diff"));
      await see(T("task-diff-view") + " .add");
      assert.match(await text(T("task-diff-view")), /rules <b>/);
      await shot("diff");
      await tap(T("back"));
      await tap(T("card-next"));
      await words("修一下 CI 的测试");
      assert.equal((await calls("chat.send")).at(-1).text, "修一下 CI 的测试");
      await tap(T("bot-file"));
      await run(() => { fixture.card(4, { headline: "大图做好了", files: [{ path: "/home/u/files/太大.gif" }] }); fixture.change(); });
      await p.locator(card("旧网页", "card-done") + " " + T("bot-file"), { hasText: "太大.gif" }).waitFor();
      // A package is installed, not shown: fetched from the computer it lies on, and refused in words.
      await run(() => { fixture.card(4, { headline: "新版做好了", files: [{ path: "/home/u/files/Heeler.apk" }] }); fixture.change(); });
      const apk = card("旧网页", "card-done") + " " + T("bot-file") + '[aria-label="安装 Heeler.apk"]';
      assert.match(await text(apk), /安装包 · 点一下安装/);
      await shot("chat-package");
      await tap(apk);
      await words("没有安装，现在的版本照常能用");
      assert.deepEqual(await run(() => fixture.calls.filter((c) => /^update(File|Install|Fetch)$/.test(c[0])).map((c) => [c[0], c[2].id, c[2].path])), [["updateFile", "pc", "/home/u/files/Heeler.apk"], ["updateInstall", undefined, undefined]]);
      await run(() => { fixture.refuse = "签名和现在的不一样，没有安装"; });
      await tap(apk);
      await p.locator(T("update-failed"), { hasText: "签名和现在的不一样" }).waitFor();
      await run(() => { fixture.refuse = ""; dismiss(); });
      await run(() => { fixture.messages.push({ id: "l", role: "assistant", at: Date.now(), text: "看 https://example.invalid/a?b=1&c=2。还有 [文档](https://example.invalid/doc) <img src=x onerror=alert(1)> [坏](javascript:alert(1))" }); fixture.change(); });
      const links = T("bot-chat") + " a[href]";
      await see(links);
      assert.deepEqual(await p.locator(links).evaluateAll((all) => all.map((a) => a.getAttribute("href"))), ["https://example.invalid/a?b=1&c=2", "https://example.invalid/doc"]);
      assert.equal(await count(".botBubble img"), 0, "markup in a message stays text");
      await tap(links);
      assert.deepEqual(await run(() => fixture.calls.filter((c) => ["link", "preview"].includes(c[0])).map((c) => c[2].url || c[2].path)), ["/home/u/files/原图.html", "https://example.invalid/a?b=1&c=2"]);
      // What the bot made itself stands under its words and opens like a file on a card.
      await run(() => { fixture.messages.push({ id: "made", role: "assistant", at: Date.now(), text: "做好了：骰子", files: [{ path: "/home/u/files/dice/骰子.html" }] }); fixture.change(); });
      const made = T("bot-chat") + " .botMade " + T("bot-file");
      await see(made);
      assert.match(await text(made), /骰子\.html[\s\S]*网页 · 点开看/);
      await shot("chat-made");
      await tap(made);
      assert.equal(await run(() => fixture.calls.filter((c) => c[0] === "preview").at(-1)[2].path), "/home/u/files/dice/骰子.html");
    });

    await fresh();
    await show("three-asks", async () => {
      await three();
      await see(card("鹈鹕动图"));
      assert.equal(await count(T("card-choice")), 3);
      assert.match(await text(card("深色模式")), /HeelerAndroid[\s\S]*等你选[\s\S]*默认跟随系统[\s\S]*12 个页面改好了 7 个[\s\S]*跟随系统[\s\S]*建议[\s\S]*App 跟着变/);
      assert.match(await text(T("bot-say")), /3 项等你处理/);
      await shot("asks");
      const visible = (sel) => p.locator(sel).evaluate((e) => { const a = e.getBoundingClientRect(), b = document.querySelector("#botList").getBoundingClientRect(); return a.top >= b.top - 2 && a.top < b.bottom - 60; });
      await tap(T("bot-say"));
      assert.ok(await visible(card("深色模式")), "a tap goes to the first that waits");
      await tap(card("鹈鹕动图") + ' [data-option-id="option-2"]');
      await see(card("鹈鹕动图") + " " + T("answered"));
      assert.deepEqual(await run(() => fixture.sent), { 鹈鹕动图: ["改成视频"] }, "only its own task hears it");
      await say("可以");
      await words("要你点卡片");
      assert.equal(await run(() => fixture.decisions.filter((d) => d.status === "pending").length), 2, "OK answers nothing");
    });
    await show("answered-stays", async () => {
      const answered = await text(card("鹈鹕动图"));
      for (const part of [/要动图还是视频/, /GIF 放不了声音/, /你选了\s*改成视频/]) assert.match(answered, part);
      assert.equal(await count(card("鹈鹕动图") + " " + T("choice-option")), 0);
      await p.locator(card("鹈鹕动图")).scrollIntoViewIfNeeded(); await shot("answered");
    });
    await show("change-answer", async () => {
      await tap(card("鹈鹕动图") + " " + T("choice-change"));
      await tap(card("鹈鹕动图") + ' [data-option-id="option-1"]');
      await p.locator(card("鹈鹕动图") + " " + T("answered"), { hasText: "就要动图" }).waitFor();
      assert.equal((await calls("decision.change")).length, 1);
      assert.deepEqual(await run(() => fixture.sent.鹈鹕动图), ["改成视频", "改成就要动图"]);
      await tap(card("深色模式") + " " + T("choice-other"));
      await p.locator(T("words-text")).fill("按时间自动");
      await tap(T("words-send"));
      await p.locator(card("深色模式") + " " + T("answered"), { hasText: "按时间自动" }).waitFor();
    });

    await fresh();
    await show("route-label", async () => {
      await say("背景再深一点");
      await see(T("route-label"));
      assert.equal(await text(T("route-label")), "↩ 深色模式 · 接着做 · HeelerAndroid");
      await say("帮我做一个番茄钟");
      await p.locator(T("route-label")).nth(1).waitFor();
      assert.equal(await p.locator(T("route-label")).nth(1).innerText(), "↩ 帮我做一个番 · 新的事");
      await words("做完一件就开始");
      await shot("routes");
    });
    await show("move-route", async () => {
      await tap(T("route-change") + '[aria-label="改这句的归属"]');
      assert.equal(await count(T("move-to") + '[data-task-id="1"]'), 0, "not where it is already");
      await shot("move");
      await tap(T("move-to") + '[data-task-id="3"]');
      await p.locator(T("route-label"), { hasText: "鹈鹕动图 · 接着做" }).waitFor();
      assert.deepEqual(await run(() => fixture.sent), { 深色模式: [], 鹈鹕动图: ["背景再深一点"] });
      assert.equal((await calls("chat.move")).length, 1);
    });
    await show("stop-which", async () => {
      await say("停一下");
      const which = `${T("card-choice")}[data-type="stop"]`;
      await see(which);
      assert.match(await text(which), /停哪件[\s\S]*深色模式[\s\S]*CI 为什么红[\s\S]*鹈鹕动图[\s\S]*全部停下/);
      assert.equal(await run(() => fixture.tasks.filter((t) => t.status === "stopped").length), 0);
      await p.locator(which).scrollIntoViewIfNeeded(); await shot("stop-which");
      await tap(which + ' [data-option-id="task-2"]');
      await see(which + " " + T("answered"));
      assert.deepEqual(await run(() => fixture.tasks.filter((t) => t.status === "stopped").map((t) => t.id)), [2]);
      await run(() => { fixture.busy = fixture.answering = true; fixture.change(); });
      await tap(T("bot-hush"));
      await p.locator(T("bot-hush")).waitFor({ state: "hidden" });
      assert.deepEqual(await run(() => fixture.tasks.filter((t) => t.status === "stopped").map((t) => t.id)), [2], "cutting an answer short stops no task");
    });

    await fresh();
    await show("typed-merge-refused", async () => {
      await done();
      await see(T("merge-confirm"));
      for (const value of ["合入", "可以", "推送"]) await say(value);
      await p.locator(".botBubble", { hasText: "打字不算" }).nth(2).waitFor();
      assert.equal(await count(T("merge-confirm")), 1, "the card still waits");
      assert.equal(await run(() => (fixture.merges || 0) + (fixture.pushes || 0)), 0);
      assert.equal((await calls("task.merge")).length, 0);
    });
    await show("merge-then-push", async () => {
      await tap(T("merge-confirm"));
      await see(T("push-allow"));
      assert.match(await text(T("card-merge")), /已合入 main/);
      assert.match(await text(T("card-push")), /深色模式[\s\S]*推送到远端吗[\s\S]*远端还没有/);
      assert.equal(await run(() => fixture.pushes), undefined, "a merge pushes nothing");
      await shot("push");
      await tap(T("push-allow"));
      await p.locator(T("card-push"), { hasText: "已推送" }).waitFor();
      assert.deepEqual(await run(() => [fixture.merges, fixture.pushes]), [1, 1]);
    });

    await fresh();
    await show("work-sheet", async () => {
      await tap(T("work-open"));
      await see(T("work-sheet"));
      assert.equal(await count(T("work-sheet") + " .botJob"), 3);
      assert.match(await text(T("work-sheet")), /HeelerAndroid[\s\S]*深色模式[\s\S]*找页面\s*改颜色\s*测试\s*合入[\s\S]*pi-toolkit[\s\S]*CI 为什么红[\s\S]*不属于项目[\s\S]*鹈鹕动图/);
      assert.deepEqual(await p.locator('.botJob[data-task-id="1"] .botPlan span').evaluateAll((all) => all.map((e) => e.className)), ["done", "now", "", ""]);
      assert.equal(await count(T("work-sheet") + " .botFace"), 0);
      await shot("work");
      await tap(T("bot-stop-all"));
      await tap(".sheet .plain");
      assert.equal((await calls("task.stop")).length, 0, "stopping everything asks once more");
    });
    await show("terminal", async () => {
      await tap(T("work-open"));
      await tap('.botJob[data-task-id="2"] ' + T("task-terminal"));
      await see(".xterm");
      assert.match(await opened(1), /sessions\/bot\/herdr\.sock.*attach 'w9:p2'/, "the terminal of this task, in the bot's own Herdr session");
      assert.equal(await text(T("terminal-title")), "CI 为什么红 · 终端");
      assert.deepEqual([await count(".caption"), await count(".switcher .chip"), await count('[aria-label="工作区终端"]')], [0, 0, 0], "no way from here into the user's own agents");
      const [head, screen] = await run(() => [".botTop", "#screen"].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.top, r.bottom]; }));
      assert.ok(head[1] <= screen[0] + 1, "the header covers no line: " + head + " / " + screen);
      await shot("terminal");
      await tap('.botTop [aria-label="更多"]');
      const more = await text(".sheet");
      assert.match(more, /复制本屏/);
      assert.doesNotMatch(more, /关闭远端窗格|重命名|工作区终端|返回列表|新建终端/, "nothing that would get in the Bot's way");
      await run(() => dismiss());
      await tap(T("back"));
      await see(T("bot-chat"));
      // The user's own agent keeps its page.
      await run(() => openPane(hosts[0].items[0], "terminal"));
      await see(".caption");
      assert.deepEqual([await count(".botTop"), await count(".switcher .chip"), await run(() => main.classList.contains("bot-term"))], [0, 1, false]);
      await run(() => { leave(); openBot(hosts[0]); });
      await see(T("bot-chat"));
    });
    await show("task-page", async () => {
      await tap(T("live-row") + '[data-task-id="1"]');
      await words("新会话，读了项目规矩");
      assert.match(await text(T("task-steps")), /找页面[\s\S]*改颜色/);
      assert.equal(await count(".botPage .botFace"), 0, "a task has no face");
      await shot("task");
      await say("字大一点");
      await p.locator(T("task-page") + " .botSaid", { hasText: "字大一点" }).waitFor();
      assert.deepEqual((await calls("task.message")).map(({ id, text }) => [id, text]), [[1, "字大一点"]]);
      await tap(T("task-steps"));
      assert.match(await text(T("steps-sheet")), /找页面[\s\S]*帮手 查页面\s*做完了[\s\S]*帮手 查主题/);
      await shot("steps");
      await tap(T("helper-terminal"));
      await see(".xterm");
      assert.match(await opened(3), /attach 'w9:p8'/, "the helper's own terminal");
      await run(() => back());
      await see(T("task-page"));
      await tap(T("task-stop"));
      await tap(T("stop-confirm"));
      await gone(T("task-stop"));
      assert.deepEqual((await calls("task.stop")).map(({ id }) => id), [1]);
      await say("接着改大一点");
      await words("接着上次的会话");
      assert.equal(await run(() => fixture.tasks.filter((t) => t.title === "深色模式").length), 1, "it goes on as the same thing");
    });
    await show("task-talk", async () => {
      // On the left what the bot told the agent, on the right what the agent answered, each in full.
      await run(() => { const report = (headline, verification) => ({ status: "done", headline, summary: "一页能看", points: ["会动"], verification, deviations: "" });
        fixture.talk = { 4: [{ id: "o1", side: "bot", kind: "dispatch", text: "做一个网页，手机竖着看。", full: "任务 #4：旧网页\n\n做完用 task_report 汇报。", at: 10 }, { id: "s90", side: "agent", kind: "plan", steps: ["设计", "编写", "验证"], how: "new", step: 0, at: 11 }, { id: "s91", side: "agent", kind: "plan", steps: ["设计", "编写", "验证"], how: "step", note: "配色定了深蓝", step: 1, at: 12 }, { id: "r91", side: "agent", kind: "report", report: report("第一版", "只看了一眼"), checking: false, card: null, at: 30 }, { id: "o2", side: "bot", kind: "return", text: "少了返回按钮", full: "退回：少了返回按钮\n\n改完后重新汇报。", at: 40 }] };
        fixture.card(4, { headline: "网页做好了", summary: "加了返回按钮" }); fixture.change(); pushBot("task", 4); });
      await see(T("talk-return"));
      assert.match(await text(T("talk-dispatch")), /Bot · 派活[\s\S]*做一个网页，手机竖着看/);
      assert.match(await text(T("talk-plan")), /任务 · 计划[\s\S]*设计[\s\S]*编写[\s\S]*验证/);
      const step = await p.locator(T("talk-plan")).nth(1).innerText();
      assert.match(step, /任务 · 进度[\s\S]*✓ 设计[\s\S]*配色定了深蓝/); assert.doesNotMatch(step, /验证/, "progress does not repeat the plan");
      const reports = p.locator(T("talk-report"));
      assert.match(await reports.first().innerText(), /第一版[\s\S]*没通过，接着改了/, "what was sent back can still be read");
      assert.match(await reports.last().innerText(), /网页做好了/);
      await reports.last().locator("summary").click();
      assert.match(await reports.last().innerText(), /跑了 npm test/);
      await p.locator(T("talk-dispatch") + " summary").click();
      assert.match(await text(T("talk-dispatch")), /任务 #4：旧网页/, "the text as it was sent");
      const edge = (sel) => run((q) => { const list = document.querySelector("#botList").getBoundingClientRect(), e = document.querySelector(q).getBoundingClientRect(); return [Math.round(e.left - list.left), Math.round(list.right - e.right)]; }, sel);
      const bot = await edge(T("talk-dispatch") + " .botBubble"), agent = await edge(T("talk-plan") + " .botBubble");
      assert.ok(bot[0] < 20 && bot[1] > 20, "the bot is on the left: " + bot); assert.ok(agent[1] < 20 && agent[0] > 20, "the agent on the right: " + agent);
      await p.locator(T("talk-dispatch")).scrollIntoViewIfNeeded(); await shot("task-talk");
      await reports.last().scrollIntoViewIfNeeded(); await shot("task-talk-end");
      // What it still says after its report is folded; why the bot let it pass can be opened.
      await run(() => { fixture.talk[4].push({ id: "p92", side: "bot", kind: "pass", text: "核对过了，没问题。", reason: "返回按钮有了，手机上也放得下", at: Date.now() + 1 }, { id: "s99", side: "agent", kind: "agent", text: "已通过 task_report 汇报，再说一遍结果。", at: Date.now() + 2 }); fixture.change(); return readBot(hosts[0]); });
      const closing = p.locator(T("talk-closing")), passed = p.locator(T("talk-pass")).last();
      await closing.waitFor();
      assert.equal(await closing.locator(".botBubble").isVisible(), false, "folded");
      assert.equal(await p.getByText("返回按钮有了").isVisible(), false);
      await closing.scrollIntoViewIfNeeded(); await shot("task-talk-folded");
      await closing.locator("summary").click(); await passed.locator("summary").click();
      assert.match(await closing.innerText(), /再说一遍结果/); assert.match(await passed.innerText(), /核对过了[\s\S]*为什么通过[\s\S]*返回按钮有了/);
      await closing.scrollIntoViewIfNeeded(); await shot("task-talk-open");
      await run(() => { fixture.talk[4].push({ id: "s100", side: "user", kind: "user", text: "再改", at: Date.now() + 3 }, { id: "s101", side: "agent", kind: "agent", text: "好，接着改。", at: Date.now() + 4 }); fixture.change(); return readBot(hosts[0]); });
      await words("好，接着改。"); assert.equal(await closing.count(), 1, "an answer to something new is not folded");
      // A service from before this has only the log.
      await run(() => { fixture.oldTalk = true; fixture.change(); return readBot(hosts[0]); });
      await see(card("旧网页", "card-done"));
      await run(() => { fixture.oldTalk = false; fixture.talk = null; fixture.cards = []; fixture.change(); });
      await tap(T("back"));
    });
    await show("sessions", async () => {
      assert.doesNotMatch(await text(T("task-state")), /上下文/, "the session looks after itself and asks nothing");
      await tap(T("task-more"));
      assert.match(await text(T("task-menu")), /这件事换新会话/);
      assert.doesNotMatch(await text(".sheet"), /接着用|整理一下/);
      await shot("session");
      await tap(T("session-new"));
      await words("新会话，带上了之前的摘要");
      assert.match(await text(T("task-page")), /给 Heeler 加深色模式/, "what was said stays");
      assert.deepEqual((await calls("task.session")).map(({ action }) => action), ["new"]);
    });
    await fresh();
    await show("models", async () => {
      const wheel = ".modelWheel", chosen = () => run(() => [document.querySelector('.modelWheel [aria-selected="true"]').textContent, document.querySelector(".modelLevel b")?.textContent]);
      const drag = async (el, from, to) => { const cdp = await p.context().newCDPSession(p), touch = (type, at) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: at[0], y: at[1] }] }); await touch("touchStart", from); for (let i = 1; i <= 8; i++) { await touch("touchMove", from.map((v, k) => v + (to[k] - v) * i / 8)); await p.waitForTimeout(16); } await p.waitForTimeout(120); await touch("touchEnd"); await p.waitForTimeout(500); };
      assert.equal(await text(T("model-open")), "GPT-6.3 Astra · medium");
      await tap(T("model-open")); await see(T("model-sheet"));
      assert.deepEqual(await chosen(), ["GPT-6.3 Astra", "medium"], "it opens on what is used now");
      assert.doesNotMatch(await text(T("model-sheet")), /Antigravity/, "one that cannot be the bot is not offered");
      const r = await p.locator(wheel).boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      await drag(wheel, [x, y], [x, y - 46]);
      assert.deepEqual(await chosen(), ["GPT-6 Luna", "medium"], "up and down is the model");
      const s = await p.locator(T("model-level") + " input").boundingBox();
      await drag("", [s.x + 8 + (s.width - 16) / 4, s.y + s.height / 2], [s.x + s.width - 8, s.y + s.height / 2]);
      assert.deepEqual(await chosen(), ["GPT-6 Luna", "max"], "sideways is how deep it thinks");
      assert.equal((await calls("model.set")).length, 0, "nothing counts before the button");
      assert.equal(await text(".modelEnds"), "low\nmedium\nhigh\nxhigh\nmax");
      assert.equal(await count(T("model-default")), 0, "only new tasks follow Pi");
      await shot("model");
      const sheetFits = () => run(() => { const use = document.querySelector('[data-testid="model-use"]').getBoundingClientRect(), from = document.querySelector(".modelFrom"); return [use.bottom <= innerHeight && use.top >= 0, from.clientHeight < 60]; });
      assert.deepEqual(await sheetFits(), [true, true], "the button is in sight and the sources take one row");
      assert.ok(await run(() => document.querySelector('[data-testid="model-sheet"] > .sub').getBoundingClientRect().bottom <= document.querySelector('[data-testid="model-use"]').getBoundingClientRect().top), "it covers no words when there is room");
      await p.setViewportSize({ width: 320, height: 520 }); assert.deepEqual(await sheetFits(), [true, true], "also on a small screen"); await shot("model-small"); await p.setViewportSize({ width: 390, height: 844 });
      await tap('[data-from="OpenCode Zen"]');
      assert.deepEqual(await chosen(), ["Zen 0", undefined]);
      await words("这个模型不能调思考深度");
      await tap('[data-from="OpenAI Codex"]');
      assert.deepEqual(await chosen(), ["GPT-6.2 Sol", "max"], "the depth is kept");
      await tap(T("model-use"));
      await p.locator(T("model-open"), { hasText: "GPT-6.2 Sol · max" }).waitFor();
      // A task at work changes after this turn.
      await tap(T("live-row") + '[data-task-id="1"]');
      await p.locator(T("model-open"), { hasText: "Gemini 4 Neon · high" }).waitFor();
      await tap(T("model-open")); await words("只管这件事，不改默认");
      await tap('[data-from="OpenAI Codex"]'); await tap(T("model-use"));
      await p.locator(T("model-open"), { hasText: "这轮完了换成 GPT-6.2 Sol · high" }).waitFor();
      await words("这轮完了就换成 GPT-6.2 Sol · high");
      await shot("model-task");
      await tap(T("back"));
      await tap(T("bot-about"));
      assert.match(await text(T("model-tasks")), /Default（Gemini 4 Neon · high）/);
      await tap(T("model-tasks"));
      assert.equal(await text(T("model-default") + ".on"), "Default（Gemini 4 Neon · high）", "it opens on what counts now");
      assert.deepEqual([await count(".modelWheel:not([hidden])"), await count(T("model-level"))], [0, 0], "nothing to choose below it");
      assert.ok(await run(() => { const top = (id) => document.querySelector('[data-testid="' + id + '"]').getBoundingClientRect().top; return top("model-bot") < top("context-open") && top("context-open") < top("bot-tones") && top("bot-tones") < top("persona-open") && top("persona-open") < top("bot-poses"); }), "what one sets often comes first");
      assert.ok(await run(() => { const r = document.querySelector('[data-testid="model-default"]').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }));
      await shot("model-default");
      await tap('[data-from="OpenAI Codex"]'); await tap(T("model-use"));
      await p.locator(T("model-tasks"), { hasText: "GPT-6.2 Sol · high" }).waitFor();
      await shot("model-defaults");
      await tap(T("model-tasks")); assert.equal(await count(T("model-default") + ".on"), 0); await tap(T("model-default")); await tap(T("model-use"));
      await p.locator(T("model-tasks"), { hasText: "Default（" }).waitFor();
      // One that waits in the queue and follows Pi can be changed as well; one that refused is not called changed.
      await run(() => { Object.assign(fixture.get(3), { status: "queued", started: false, model: null, modelName: null, thinking: null }); fixture.change(); pushBot("task", 3); });
      await p.locator(T("model-open"), { hasText: "Pi 默认模型" }).waitFor();
      await tap(T("model-open")); await tap('[data-from="OpenAI Codex"]'); await tap(T("model-use"));
      await words("开始做时就用 GPT-6.2 Sol · high");
      await run(() => { Object.assign(fixture.get(3), { status: "awaiting_user", started: true, model: "agy/neon", modelName: "Gemini 4 Neon" }); fixture.change(); return modelChosen(hosts[0], 3, { model: "codex/sol", modelName: "GPT-6.2 Sol", thinking: "high" }); });
      await words("没换成 GPT-6.2 Sol · high，还用原来的");
      await tap(T("back"));
      assert.deepEqual((await calls("model.set")).filter(({ of }) => of !== 3), [{ of: "bot", model: "codex/sol", thinking: "max" }, { of: 1, model: "codex/sol", thinking: "high" }, { of: "tasks", model: "codex/sol", thinking: "high" }, { of: "tasks", model: null }]);
      await tap(T("back"));
    });
    await fresh();
    await show("finished-terminal", async () => {
      // Its terminal is still there, or opens again with the same session. One can look and scroll, not type.
      await run(() => { fixture.get(4).paneId = null; fixture.change(); return readBot(hosts[0]); });
      await run(() => pushBot("task", 4));
      await see(T("task-terminal"));
      await shot("task-over");
      await tap('#botTools ' + T("task-terminal"));
      await see(".xterm");
      assert.equal((await calls("task.open")).length, 1, "it was closed");
      assert.equal(await text(T("terminal-title")), "旧网页 · 只能看");
      assert.deepEqual(await run(() => ["#inputCard", ".agentMeta", "#keyDock"].map((s) => document.querySelector(s)?.getClientRects().length || 0)), [0, 0, 0]);
      const inputs = () => run(() => fixture.calls.filter((c) => c[0] === "input").map((c) => c[2].text)), before = await inputs();
      await p.locator("#screen").tap();
      await p.keyboard.type("rm x\n");
      await run(() => { input("x"); terminalKey("\r"); setDirect(current, true); terminal.input("y"); });
      assert.deepEqual(await inputs(), before, "no key reaches it, whatever the input mode");
      await shot("terminal-over");
      await tap('.botTop [aria-label="更多"]');
      assert.match(await text(".sheet"), /复制本屏/);
      assert.doesNotMatch(await text(".sheet"), /先编辑再发送|终端键盘/);
      await run(() => dismiss());
      await run(() => { scrollInput("\x1b[<64;5;5M"); });
      await p.waitForFunction((n) => fixture.calls.filter((c) => c[0] === "input").length > n, before.length);
      await tap(T("back")); await see(T("task-page"));
      // It ends while its terminal is open.
      await run(() => { fixture.get(4).status = "running"; fixture.change(); return readBot(hosts[0]); });
      await tap('#botTools ' + T("task-terminal")); await see(".xterm");
      assert.equal(await run(() => document.querySelector("#inputCard").getClientRects().length > 0), true);
      await run(() => { fixture.get(4).status = "done"; fixture.change(); return readBot(hosts[0]); });
      const now = await inputs();
      await run(() => input("x"));
      assert.deepEqual(await inputs(), now);
      await tap(T("back")); await see(T("task-page"));
      await tap(T("back"));
    });

    await fresh();
    await show("reading", async () => {
      // A reply with everything an agent writes: each part has its own look, and a drawing of characters keeps its columns.
      const fence = "\x60\x60\x60", seq = "sequenceDiagram\n  participant B as 盒子\n  participant I as IotCenter\n  participant N as 导航\n  I->>N: 去待梯\n  N-->>I: 接近/到达\n  B->>I: 本层到达\n  I-->>B: 确认\n  Note over I: 转下一段";
      const reply = ["# 结论", "盒子先报到层，**IotCenter 确认后**才进梯，见 \x60Elevator.kt\x60。", "## 谁发给谁", "- 第一条", "  - 里面一条", "1. 先这样", "> 引用一句", "| 步骤 | 谁 |\n|---|:-:|\n| 呼梯 | 盒子 \\| IoT |\n| 进梯 | <b>x</b> |", fence + "mermaid\n" + seq + "\n" + fence, fence + "\n盒子        IoT\n |--连接成功>|\n |<--确认----|\n |<--abc-----|\n" + fence, fence + "mermaid\nsequenceDiagram\n A->>\n" + fence, fence + "js\nconst a = 1;\n" + fence].join("\n\n");
      assert.equal(await run(() => !!window.pele), false, "the renderer is not loaded before there is something to draw");
      await run((text) => { fixture.messages.push({ id: "z", role: "assistant", text, at: Date.now() }); fixture.change(); return readBot(hosts[0]); }, reply);
      const box = T("bot-chat") + " .botText";
      await p.locator(box + " .chat-diagram svg").waitFor();
      const drawn = await p.locator(box + " .chat-diagram").innerText();
      for (const word of ["盒子", "IotCenter", "导航", "去待梯", "转下一段"]) assert.ok(drawn.includes(word), word);
      assert.equal(await p.locator(box + " [data-pending]").count(), 0);
      await p.locator(box + " pre", { hasText: "画不出来" }).waitFor();
      assert.deepEqual(await run((sel) => [...document.querySelectorAll(sel + " tbody tr")].map((r) => [...r.cells].map((c) => c.textContent)), box), [["呼梯", "盒子 | IoT"], ["进梯", "<b>x</b>"]]);
      const look = await run((sel) => { const px = (q) => { const c = getComputedStyle(document.querySelector(sel + " " + q)); return [c.fontSize, c.lineHeight]; }; const list = [...document.querySelectorAll(sel + " .chatItem")].map((e) => e.getBoundingClientRect().left); return { h1: px("[aria-level='1']")[0], h2: px("[aria-level='2']")[0], p: px(".chat-paragraph"), code: px("pre:not(.chat-grid)"), nested: list[1] - list[0], b: document.querySelector(sel + " .chat-paragraph b code, " + sel + " .chat-paragraph code").textContent }; }, box);
      assert.deepEqual(look, { h1: "21px", h2: "19px", p: ["16px", "24px"], code: ["13px", "19px"], nested: 16, b: "Elevator.kt" });
      // The right border of the drawing stands in one line, however wide the phone draws a Chinese character.
      const right = await run((sel) => { const code = document.querySelector(sel + " .chat-grid code"), walk = document.createTreeWalker(code, NodeFilter.SHOW_TEXT), ends = []; for (let n; (n = walk.nextNode());) for (let i = 0; i < n.data.length; i++) if (n.data[i] === "|") { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); ends.push(r.getBoundingClientRect().left); } return ends; }, box);
      assert.equal(right.length, 6);
      assert.ok(Math.max(right[1], right[3], right[5]) - Math.min(right[1], right[3], right[5]) < 1, "columns: " + right);
      await shot("reading-end");
      await run((sel) => { document.querySelector("#botList").stick = false; document.querySelector(sel + " [aria-level='1']").scrollIntoView(); }, box); await shot("reading");
      assert.ok(await run(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector("#botList").scrollWidth <= document.querySelector("#botList").clientWidth), "nothing makes the page wider");
      await run((sel) => document.querySelector(sel + " .chat-diagram").scrollIntoView(), box);
      await p.locator(box + " .chat-diagram").tap();
      await p.locator(".diagram-view .diagram-canvas svg").waitFor();
      const size = () => run(() => { const r = document.querySelector(".diagram-canvas svg").getBoundingClientRect(), v = document.querySelector(".diagram-canvas svg").viewBox.baseVal, name = [...document.querySelectorAll(".diagram-canvas text")].find((t) => t.textContent.includes("IotCenter")).getBoundingClientRect(); return { w: r.width, h: r.height, in: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, name: name.width }; });
      const whole = await size();
      assert.ok(whole.w > 250 && whole.in, "all of it, as large as the screen allows: " + JSON.stringify(whole));
      await shot("diagram");
      // Two fingers apart.
      const cdp = await p.context().newCDPSession(p), fingers = (type, gap) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 195 - gap, y: 300, id: 1 }, { x: 195 + gap, y: 300, id: 2 }] });
      await fingers("touchStart", 30); for (const gap of [45, 60, 75, 90]) await fingers("touchMove", gap); await fingers("touchEnd");
      await p.waitForTimeout(300);
      assert.ok((await size()).name > whole.name * 1.8, "two fingers make it larger: " + JSON.stringify(await size()));
      await shot("diagram-zoomed");
      await run(() => back());
      await p.locator(".diagram-view").waitFor({ state: "detached" });
      await see(T("bot-chat"));
      await run(() => { fixture.card(4, { headline: "画好了", summary: fixture.messages.at(-1).text }); fixture.change(); return readBot(hosts[0]); });
      await p.locator(card("旧网页", "card-done") + " .chat-diagram svg").waitFor();
    });
    await fresh();
    await show("timers", async () => {
      const time = () => text(T("live-row") + '[data-task-id="1"] time'), first = await time();
      assert.match(first, /^1 分 \d+ 秒$/);
      await p.waitForTimeout(1300);
      assert.notEqual(await time(), first, "it runs while somebody works");
      await run(() => { fixture.ask(1, "?", "", [["a", ""], ["b", ""]]); fixture.change(); });
      await p.locator(T("live-row") + '[data-task-id="1"] time').waitFor({ state: "detached" });
      const still = await text(T("live-row") + '[data-task-id="1"]');
      await p.waitForTimeout(1300);
      assert.equal(await text(T("live-row") + '[data-task-id="1"]'), still, "and stands still while it waits for the user");
      await run(() => { fixture.card(3, {}); fixture.change(); });
      await see(card("鹈鹕动图", "card-done"));
      assert.match(await text(card("鹈鹕动图", "card-done")), /用了 3 分 1 秒/);
    });

    await fresh();
    await show("projects", async () => {
      await tap(T("projects-open"));
      await see(T("project-row"));
      assert.match(await text(T("projects-page")), /HeelerAndroid[\s\S]*1 件事[\s\S]*pi-toolkit[\s\S]*不属于项目的[\s\S]*鹈鹕动图[\s\S]*不是另一个 Bot/);
      assert.equal(await count(".botPage .botFace"), 0, "a project has no face");
      await shot("projects");
      const old = p.locator('[data-bot-del-task="4"] > button'), box = await old.boundingBox();
      await p.mouse.move(box.x + box.width - 24, box.y + box.height / 2); await p.mouse.down(); await p.mouse.move(box.x + box.width - 140, box.y + box.height / 2, { steps: 6 }); await p.mouse.up();
      await p.locator('[data-bot-del-task="4"] .swipeTray button').click();
      await p.locator("#overlay button", { hasText: "删除" }).click();
      await old.waitFor({ state: "detached" });
      assert.deepEqual((await calls("task.delete")).map(({ id }) => id), [4]);
      await tap(T("project-row") + '[data-name="HeelerAndroid"]');
      await words("签名文件不进 Git");
      const page = await text(T("project-page"));
      for (const part of [/Herdr workspace/, /深色模式/, /合入前跑 ci\/test\.sh/]) assert.match(page, part);
      assert.doesNotMatch(page, /鹈鹕|CI 为什么红/);
      await shot("project");
      await tap(T("project-aliases"));
      await p.locator(T("alias-text")).fill("手机端、 App ，");
      await shot("project-aliases");
      await tap(T("alias-save"));
      await p.locator(T("project-aliases"), { hasText: "手机端、App" }).waitFor();
      // Taking one off the list asks first, and says that the code stays.
      await run(() => { fixture.projects["old-site"] = { memory: [], rules: [] }; fixture.change(); back(); });
      await tap(T("project-row") + '[data-name="old-site"]');
      await tap(T("project-remove"));
      await words("目录和代码都不动");
      assert.equal((await calls("project.remove")).length, 0);
      await p.locator("#overlay button", { hasText: "移除" }).click();
      await p.locator(T("project-row") + '[data-name="old-site"]').waitFor({ state: "detached" });
      await see(T("project-row"));
      await tap(T("project-row") + '[data-name="HeelerAndroid"]');
      await tap(T("memory-forget"));
      await p.getByText("签名文件不进 Git").waitFor({ state: "detached" });
      await tap(T("project-scope"));
      assert.match(await text(T("scope")), /在 HeelerAndroid 里说/);
      await say("查一下启动慢");
      await p.locator(T("route-label"), { hasText: "新的事 · HeelerAndroid" }).waitFor();
      assert.equal((await calls("chat.send")).at(-1).project, "HeelerAndroid");
      assert.equal(await count(T("scope")), 0, "for one sentence only");
      await say("以后 Heeler 的按钮都用圆角");
      await see(T("card-memory"));
      assert.match(await text(T("card-memory")), /只在 HeelerAndroid 里用/);
      await tap(T("memory-undo"));
      await words("没有记");
      assert.deepEqual(await run(() => fixture.projects.HeelerAndroid.memory), []);
    });
    await show("schedules", async () => {
      await tap(T("schedule-open"));
      const row = (id) => `${T("schedule-row")}[data-schedule-id="${id}"]`;
      await see(row(1));
      assert.match(await text(row(1)), /看 CI[\s\S]*每天 9:00 · pi-toolkit[\s\S]*没有变化/);
      await shot("schedules");
      await tap(row(1) + " " + T("schedule-toggle"));
      await p.locator(row(1) + ' [aria-checked="false"]').waitFor();
      assert.deepEqual((await calls("schedule.toggle")).map(({ id, enabled }) => [id, enabled]), [[1, false]]);
      const box = await p.locator(row(2)).boundingBox();
      await p.mouse.move(box.x + box.width - 80, box.y + 12); await p.mouse.down(); await p.mouse.move(box.x + box.width - 200, box.y + 12, { steps: 6 }); await p.mouse.up();
      await p.locator('[data-bot-del-schedule="2"] .swipeTray button').click();
      await p.locator("#overlay button", { hasText: "删除" }).click();
      await gone(row(2));
      await tap(T("back"));
    });
    await show("persona", async () => {
      await tap(T("bot-about"));
      await words("结论先说");
      await shot("bot");
      await p.locator(T("bot-tone"), { hasText: "活泼" }).click();
      await p.locator(T("bot-tone") + ".on", { hasText: "活泼" }).waitFor();
      assert.equal(await run(() => fixture.tone), "活泼");
      await p.locator('[aria-label="删掉：叫我老马"]').click();
      await p.getByText("叫我老马").waitFor({ state: "detached" });
      await tap(T("persona-open"));
      await tap(T("persona-file") + '[data-name="SOUL.md"]');
      await p.locator(T("persona-text")).fill("短一点");
      await shot("persona-file");
      await tap(T("back"));
      await words("还没保存");
      await p.getByText("不保存").click();
      await tap(T("persona-file") + '[data-name="SOUL.md"]');
      assert.equal(await p.locator(T("persona-text")).inputValue(), "# 你是谁\n", "not saved means not saved");
      await p.locator(T("persona-text")).fill("短一点");
      await tap(T("persona-save"));
      await see(T("persona-file"));
      assert.deepEqual(await calls("persona.save"), [{ name: "SOUL.md", text: "短一点", before: "# 你是谁\n" }]);
      await tap(T("persona-file") + '[data-name="SOUL.md"]');
      await tap(T("persona-reset"));
      await p.getByRole("button", { name: "恢复", exact: true }).click();
      await see(T("persona-file"));
      assert.equal(await run(() => fixture.persona["SOUL.md"]), "出厂的\n");
      await tap(T("back"));
    });
    await show("kits", async () => {
      assert.match(await text(T("kits-open")), /pi-web-access、web-browser/);
      await tap(T("kits-open"));
      const names = () => p.locator(T("kit-row")).evaluateAll((all) => all.map((e) => e.getAttribute("aria-label")));
      await see(T("kit-row"));
      assert.deepEqual(await names(), ["pi-web-access", "web-browser"]);
      await shot("kits");
      await tap(T("kit-row") + '[aria-label="pi-web-access"]');
      await words("整个一起加、一起删");
      await words("web_search、fetch_content");
      await shot("kit-parts");
      await run(() => dismiss());
      const row = await p.locator('[data-bot-del-kit="web-browser"] > button').boundingBox(), cdp = await p.context().newCDPSession(p), y = row.y + row.height / 2;
      const touch = (type, x) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y }] });
      await touch("touchStart", 300); for (let x = 285; x >= 200; x -= 15) await touch("touchMove", x); await touch("touchEnd");
      await p.locator('[data-bot-del-kit="web-browser"] .swipeTray button').click();
      await see(T("kit-gone"));
      assert.deepEqual(await names(), ["pi-web-access"]);
      await tap(T("kit-undo"));
      await p.locator('[data-bot-del-kit="web-browser"]').waitFor();
      await tap(T("kits-more"));
      await p.locator(T("kit-find")).fill("日志");
      await tap('[aria-label="添加 pdlog"]');
      await words("已添加");
      assert.equal(await p.locator(T("kit-find")).inputValue(), "日志", "what was typed stays");
      await p.locator(T("kit-find")).fill("");
      await tap('[aria-label="添加 tapd"]');
      await words("线上数据");
      assert.equal(await run(() => !!fixture.kits.find((k) => k.name === "tapd").on), false, "nothing is added before the user knows");
      await shot("kit-warning");
      await run(() => dismiss());
      await tap(T("kit-never"));
      await words("改项目要走任务");
      await shot("kits-add");
      await tap(T("back"));
      assert.deepEqual(await names(), ["pi-web-access", "web-browser", "pdlog"]);
      await tap(T("back"));
      assert.match(await text(T("kits-open")), /pdlog/);
    });
    await show("context", async () => {
      assert.match(await text(T("context-open")), /用了 40%/);
      await tap(T("context-open"));
      assert.match(await text(T("bot-context")), /40%[\s\S]*已用 12,000 \/ 30,000 token（约 40 KB）[\s\S]*规则、习惯和工具\s*约 3,400[\s\S]*你和 Bot 说的话\s*约 600[\s\S]*任务的状态和汇报\s*约 8,000/);
      assert.match(await text(T("context-page")), /上下文压缩配置[\s\S]*聊得太多时压缩[\s\S]*空闲时提前压缩[\s\S]*两条都满足才压缩[\s\S]*还没压缩过/);
      const bar = await run(() => { const m = document.querySelector(".botMeter").getBoundingClientRect(), parts = [...document.querySelectorAll(".botMeter i")].reduce((n, e) => n + e.getBoundingClientRect().width, 0); return parts / m.width; });
      assert.ok(Math.abs(bar - .4) < .01, "as full as it says: " + bar);
      await shot("context");
      const slides = () => run(() => [...document.querySelectorAll(".botSlide")].map((e) => [e.querySelector("b").textContent, e.querySelector("input").dataset.stops.split(",").at(-1)]));
      assert.deepEqual(await slides(), [["3 万 token（约 100 KB）", "480000"], ["1 小时", "1440"], ["2 万 token（约 70 KB）", "25000"]], "up to what the model can read; the last one stays below the first");
      // A finger drags it: the number follows, and only letting go is sent.
      const slide = async (name, to, held) => {
        const el = p.locator(T("limit-" + name) + " input"); await el.scrollIntoViewIfNeeded();
        const r = await el.boundingBox(), { max, value } = await el.evaluate((e) => ({ max: +e.max, value: +e.value })), x = (v) => r.x + 8 + (r.width - 16) * v / max, y = r.y + r.height / 2, index = await el.evaluate((e, n) => e.dataset.stops.split(",").indexOf(String(n)), to);
        const cdp = await p.context().newCDPSession(p), touch = (type, at) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: at, y }] });
        await touch("touchStart", x(value)); for (let i = 1; i <= 6; i++) await touch("touchMove", x(value + (index - value) * i / 6));
        if (held) await held();
        await touch("touchEnd");
      };
      await slide("auto", 60000, async () => {
        await p.locator(T("limit-auto") + " b", { hasText: "6 万" }).waitFor();
        assert.equal((await calls("bot.limits")).length, 0, "nothing is sent while it is held");
      });
      await p.locator(T("bot-context"), { hasText: "/ 60,000" }).waitFor();
      assert.equal(await count(T("rule-rest") + " .botSlide"), 2, "the two that belong together stand together");
      await shot("context-slide");
      await slide("minutes", 0);
      await p.waitForFunction(() => !document.querySelector('[data-testid="limit-rest"]'));
      await slide("minutes", 180); await see(T("limit-rest")); await slide("auto", 30000);
      await p.locator(T("bot-context"), { hasText: "/ 30,000" }).waitFor();
      assert.deepEqual(await calls("bot.limits"), [{ auto: 60000 }, { minutes: 0 }, { minutes: 180 }, { auto: 30000 }]);
      // Summed up while the page is open: it shows that by itself.
      await run(() => { fixture.compacted = 1; fixture.change(); });
      await p.locator(T("bot-context"), { hasText: "15%" }).waitFor();
      await run(() => { fixture.compacted = 0; fixture.change(); });
      await p.locator(T("bot-context"), { hasText: "40%" }).waitFor();
      await tap(T("bot-compact"));
      await words("40% → 15%");
      await run(() => dismiss());
      await p.locator(T("bot-context"), { hasText: "15%" }).waitFor();
      assert.match(await text(T("bot-summary")), /三件事在做/);
      await tap(T("bot-new"));
      assert.equal((await calls("bot.new")).length, 0, "it asks once more");
      await words("之前的聊天会收起来，不会删除");
      await tap(".sheet .primary");
      await p.locator(T("bot-context"), { hasText: "已用 3,600" }).waitFor();
      assert.equal((await calls("bot.new")).length, 1);
      await tap(T("back"));
      await p.locator(T("context-open"), { hasText: "用了 12%" }).waitFor();
      // A computer with an older bot tells only the percentage.
      await run(() => { fixture.plainContext = true; pushBot("context"); });
      await p.locator(T("bot-context"), { hasText: "30%" }).waitFor();
      assert.deepEqual([await count(T("bot-new")), await count(T("bot-compact"))], [0, 1]);
      await run(() => { fixture.plainContext = false; });
      await tap(T("back"));
      await tap(T("back"));
      // The screen starts where the bot starts. What is in hand stays in sight, the rest is one tap away.
      await p.locator(T("chat-fresh"), { hasText: /新会话 \d\d:\d\d/ }).waitFor();
      assert.equal(await p.locator(".botSaid").count(), 0, "what was said before is folded away");
      const waits = await run(() => hosts[0].bot.waiting.map((w) => w.target)), keys = () => run(() => botRows(document.querySelector("#botList")).map((el) => el.dataset.key));
      assert.ok((await keys()).filter((k) => waits.includes(k)).length === waits.length, "what waits stays below the line");
      const live = await run(() => hosts[0].bot.tasks.filter((t) => t.view.live && !hosts[0].bot.waiting.some((w) => w.taskId === t.id)).length);
      assert.ok(live > 0); assert.equal(await p.locator(T("still-live") + " " + T("live-row")).count(), live, "so does what is being done");
      await shot("chat-fresh");
      await tap(T("chat-older"));
      await words("整理了前面的对话，记录都在上面");
      await words("三件一起做");
      assert.deepEqual([await count(T("chat-older")), await count(T("still-live"))], [0, 0], "nothing twice");
      await shot("chat-older");
      // Something folded away that a notification points at is opened.
      await run(() => { botView.older = false; paintBot(); });
      await p.locator(T("chat-older")).waitFor();
      assert.ok(await run(() => botShow("m-" + (hosts[0].bot.messages.find((m) => m.role === "user").message ? "u" + hosts[0].bot.messages.find((m) => m.role === "user").message : hosts[0].bot.messages.find((m) => m.role === "user").id))));
    });

    await fresh();
    await show("face-states", async () => {
      await p.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
      const now = ".botNow .botFace", look = async () => { await p.waitForTimeout(1100); return run((sel) => { const e = document.querySelector(sel); return [e.dataset.mood, e.querySelector(".botBody").getAttribute("fill"), botPoses[e.dataset.mood][1]]; }, now); };
      const all = [];
      const is = async (mood, color) => { const f = await look(); assert.deepEqual([f[0], f[1]], [mood, "rgb(" + color + ")"]); all.push(f); };
      await is("busy", "35,145,255");
      await run(() => { fixture.busy = fixture.answering = true; fixture.change(); }); await is("think", "122,108,240");
      await run(() => { fixture.busy = true; fixture.answering = false; fixture.change(); });
      assert.notEqual((await look())[0], "idle", "work goes on while the bot looks at a report");
      await run(() => { fixture.busy = false; fixture.ask(1, "?", "", [["a", ""], ["b", ""]]); fixture.change(); }); await is("ask", "238,148,18");
      await run(() => { fixture.card(3, { headline: "动图做好了" }); fixture.change(); });
      assert.equal((await look())[0], "ask", "what waits for the user comes before a result");
      await run(() => { fixture.decisions = []; fixture.tasks = fixture.tasks.filter((t) => t.id >= 3); fixture.routes = []; fixture.change(); });
      await p.waitForFunction((sel) => document.querySelector(sel).dataset.mood === "idle", now, { timeout: 9000 }); await is("idle", "148,156,167");
      // At rest it blinks by itself, and a repaint starts nothing again.
      await p.waitForFunction((sel) => botRobots.get(hosts[0].id).now.lid < .5, now, { timeout: 12000, polling: 30 });
      await p.waitForFunction(() => !botDrawing && botResting, null, { timeout: 12000, polling: 20 }); // at rest it costs no frames
      await run(() => { hosts[0].online = false; paintBot(); }); await is("off", "84,91,102");
      await words("连接断开了");
      await run(() => { hosts[0].online = true; followBot(hosts[0]); paintBot(); });
      await tap(T("bot-about"));
      for (const pose of ["idle", "think", "busy", "ask", "done", "stuck", "off"]) { await tap(`${T("bot-pose")}[data-pose="${pose}"]`); await p.locator(`.botBig .botFace[data-mood="${pose}"]`).waitFor(); await p.waitForTimeout(700); await shot("face-" + pose); }
      assert.ok(await run(() => new Set(Object.values(botPoses).map((x) => x.slice(1).join())).size) === 7, "each state has a look of its own, so that colour is not all there is");
      await tap(T("back"));
    });
    await fresh();
    await show("one-hop", async () => {
      await run(() => { window.hops = []; const old = Robot.prototype.hop; Robot.prototype.hop = function (force) { if (force > 1) hops.push(force); return old.call(this, force); }; });
      await p.waitForTimeout(600);
      assert.deepEqual(await run(() => hops), [], "work alone never hops");
      await run(() => { fixture.card(3, { headline: "动图做好了" }); fixture.change(); setTimeout(() => { fixture.change(); paintBot(); }, 250); });
      await p.waitForTimeout(1200);
      assert.deepEqual(await run(() => hops), [1.2], "it leaves the ground once when something is done, also when the page is painted meanwhile");
      await run(() => { fixture.get(2).report = { status: "blocked" }; fixture.card(2, { headline: "没有权限" }); fixture.change(); });
      await p.waitForTimeout(600);
      assert.equal(await run(() => hops.length), 1, "not for work that could not be done");
      // Done while the app is in the background: nothing moves and nothing breaks.
      await run(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); fixture.card(4, { headline: "后台做完的" }); fixture.change(); return readBot(hosts[0]).then(() => { botCheer(); botWake(); }); });
      await run(() => { delete document.hidden; });
      assert.equal(await run(() => hops.length), 1);
      await p.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
      await run(() => { fixture.card(4, {}); fixture.change(); });
      await p.waitForTimeout(600);
      assert.equal(await run(() => hops.length), 1, "not at all when the phone asks for less motion");
      const still = () => run(() => document.querySelector(".botNow .botFace").innerHTML), was = await still(); await p.waitForTimeout(900); assert.equal(await still(), was);
      await p.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
    });
    await fresh();
    // The face, the words and their colour on the home page or in the chat are one state.
    const colours = { idle: "--bot-dim", off: "--bot-dim", think: "--bot-think", busy: "--bot-word", ask: "--bot-amber", done: "--bot-add", stuck: "--bot-del" };
    const coloured = async (sel, mood) => assert.ok(await run(([sel, name]) => { const e = document.querySelector(sel), x = document.createElement("i"); x.style.color = "var(" + name + ")"; e.parentElement.append(x); const same = getComputedStyle(x).color === getComputedStyle(e).color; x.remove(); return same; }, [sel, colours[mood]]), mood + " words have the colour of the face");
    const homeIs = async (mood, line, tail = "") => {
      await p.locator(T("bot-entry") + ` .botIs[data-mood="${mood}"]`, { hasText: line }).waitFor();
      assert.deepEqual(await run(() => { const e = document.querySelector('[data-testid="bot-entry"]'); return [e.querySelector(".botFace").dataset.mood, e.querySelector(".botIs i")?.textContent || ""]; }), [mood, tail]);
      await p.waitForFunction((m) => document.querySelector('[data-testid="bot-entry"] .botBody').getAttribute("fill") === "rgb(" + botPoses[m][0] + ")", mood, { timeout: 200 });
      await coloured(T("bot-entry") + " .botIs", mood);
    };
    const chatIs = async (mood, line) => {
      await p.locator(`#botSay[data-mood="${mood}"]`, { hasText: line }).waitFor();
      assert.equal(await p.locator(".botNow .botFace").getAttribute("data-mood"), mood);
      await coloured("#botSay", mood);
      assert.ok(await run(() => document.querySelector("#botSay > .clip").getBoundingClientRect().left - document.querySelector(".botNow .botFace").getBoundingClientRect().right < 24), "the words stand next to the face");
      assert.ok(await run(() => { const end = document.querySelector("#botSay > b"); return !end || end.getBoundingClientRect().left - document.querySelector("#botSay > .clip").getBoundingClientRect().right < 2; }), "one sentence, without a gap");
    };
    const change = (work, value) => p.evaluate(([code, v]) => { (0, eval)("(" + code + ")")(v); fixture.change(); return readBot(hosts[0]); }, [String(work), value]);
    const home = () => run(() => go(0)), hints = (where) => p.locator(where + ' [data-testid="bot-hint"]').allInnerTexts();
    await show("one-state", async () => {
      await change(() => { fixture.tasks = fixture.tasks.filter((t) => t.id === 4); fixture.routes = []; fixture.card(4, { headline: "旧网页好了" }); });
      await run(() => keepSeen(hosts[0], hosts[0].bot.cards.map(newsMark)));
      await home(); await homeIs("idle", "有事叫我");
      assert.doesNotMatch(await text(T("bot-entry")), /旧网页/, "a result that was seen is not told again");
      await shot("home-idle");
      await tap(T("bot-entry"));
      await run(() => { fixture.answering = fixture.busy = true; });
      await say("做个番茄钟");
      await chatIs("think", "正在想…");
      await home(); await homeIs("think", "正在想…");
      await shot("home-think");
      // It was sent from the chat, which is closed now: the words that arrived do not keep it thinking.
      await change(() => { fixture.answering = fixture.busy = false; fixture.tasks = fixture.tasks.filter((t) => t.id === 4); Object.assign(fixture.get(4), { status: "running", words: "在画界面" }); });
      await homeIs("busy", "旧网页：在画界面");
      await change(() => { fixture.ask(4, "?", "", [["a", ""], ["b", ""]]); }); await homeIs("ask", "1 项等你处理");
      await change(() => { fixture.decisions = []; fixture.card(4, { headline: "番茄钟好了" }); }); await homeIs("done", "✓ 旧网页做好了");
      await run(() => { hosts[0].bot.error = "x"; refresh(); }); await homeIs("off", "没有回应");
      await run(() => { hosts[0].bot.error = ""; hosts[0].online = false; refresh(); }); await homeIs("off", "连接断开了");
      await run(() => { hosts[0].online = true; refresh(); }); await homeIs("done", "✓ 旧网页做好了");
    });
    await fresh();
    await show("thinking-without-a-gap", async () => {
      // From the moment the words are sent until the answer is there it thinks, whatever older reads bring meanwhile.
      await change(() => { fixture.tasks = fixture.tasks.filter((t) => t.id === 4); fixture.routes = []; });
      await chatIs("idle", "有事叫我");
      await run(() => {
        window.moods = []; window.late = [];
        const paint = paintSay; paintSay = (h) => { const { mood } = botNow(h); if (moods.at(-1) !== mood) moods.push(mood); paint(h); };
        const real = window.Android.call, answer = window.reply, held = new Set();
        window.Android.call = (n, op, raw) => { if (window.holding && op === "coreRpc" && JSON.parse(raw).method === "bot.overview") { held.add(n); window.holding = false; } return real.call(window.Android, n, op, raw); };
        window.reply = (n, ...rest) => { if (held.delete(n)) late.push(() => answer(n, ...rest)); else answer(n, ...rest); };
        window.holding = true; readBot(hosts[0]).catch(() => {});
      });
      await p.waitForFunction(() => late.length === 1);
      await run(() => { fixture.busy = fixture.answering = true; });
      await say("做个番茄钟");
      await p.waitForFunction(() => hosts[0].bot.sending.some((m) => m.arrived));
      await run(() => late.shift()());
      await p.waitForFunction(() => hosts[0].bot.answering);
      assert.deepEqual(await run(() => moods), ["idle", "think"].slice((await run(() => moods[0])) === "idle" ? 0 : 1), "an older read does not make it rest");
      // The computer has the words and has not begun to answer: other work does not show through.
      await change(() => { fixture.busy = fixture.answering = false; Object.assign(fixture.get(4), { status: "running", words: "在画界面" }); });
      await chatIs("busy", "旧网页");
      await run(() => { moods.length = 0; fixture.busy = true; });
      await say("再做一个");
      await p.waitForTimeout(600);
      await change(() => { fixture.answering = true; }); await chatIs("think", "正在想…");
      await change(() => { fixture.busy = fixture.answering = false; }); await chatIs("busy", "旧网页");
      assert.deepEqual(await run(() => moods.filter((m, i) => i || m !== "busy")), ["think", "busy"]);
    });
    await fresh();
    await show("result-seen", async () => {
      const stop = (...ids) => change((list) => { for (const id of list) Object.assign(fixture.get(id), { status: "stopped", words: "停下了", clock: { worked: 9000 } }); }, ids);
      // All done: green first, also after the app starts again, until the user comes to the chat.
      await home(); await stop(1, 2);
      await change(() => { fixture.card(3, { headline: "鹈鹕会骑车了" }); });
      await homeIs("done", "✓ 鹈鹕动图做好了");
      const restart = async () => { const kept = await run(() => ({ tasks: fixture.tasks, cards: fixture.cards })); await open(); await see(T("bot-entry")); await change((had) => { Object.assign(fixture, structuredClone(had)); }, kept); };
      await p.waitForTimeout(3200); await homeIs("done", "✓ 鹈鹕动图做好了");
      await shot("home-done");
      await restart(); await homeIs("done", "✓ 鹈鹕动图做好了");
      await tap(T("bot-entry"));
      await chatIs("done", "✓ 鹈鹕动图做好了");
      await shot("chat-result-new");
      await chatIs("idle", "有事叫我");
      await see(card("鹈鹕动图", "card-done") + " .botDone");
      await tap(T("work-open"));
      assert.match(await text('.botJob[data-task-id="3"]'), /鹈鹕动图\s*✓ done/);
      assert.equal(await count('.botJob[data-task-id="1"] .botDone, .botJob[data-task-id="1"] .botPlan.good'), 0, "what was stopped is not green");
      await shot("work-ended"); await run(() => dismiss());
      await home(); await homeIs("idle", "有事叫我");
      await restart(); await homeIs("idle", "有事叫我");
      // Not finished is red until it was seen.
      await change(() => { fixture.get(2).report = { status: "partial" }; fixture.card(2, { headline: "只查了一半" }); });
      await homeIs("stuck", "CI 为什么红：没做完");
      await tap(T("bot-entry")); await chatIs("stuck", "没做完"); await chatIs("idle", "有事叫我");
      assert.equal(await count(card("CI 为什么红", "card-done") + " .botDone"), 0, "the card still does not say done");
    });
    await fresh();
    await show("state-order", async () => {
      // One done and others at work: green, then blue. Leaving while it is still green loses nothing.
      await home(); await homeIs("busy", "深色模式：在改颜色", "另有 2 件在做");
      await change(() => { fixture.card(3, {}); }); await homeIs("done", "✓ 鹈鹕动图做好了", "另有 2 件在做");
      await shot("home-done-busy");
      await change(() => { fixture.card(2, {}); }); await homeIs("done", "✓ 2 件做好了", "另有 1 件在做");
      await tap(T("bot-entry")); await chatIs("done", "✓ 2 件做好了");
      await home(); await homeIs("busy", "深色模式：在改颜色");
      // It goes on before anybody looked: the earlier round is no result any more.
      await change(() => { Object.assign(fixture.get(2), { status: "running", words: "在看日志" }); fixture.card(3, {}); }); await homeIs("done", "✓ 鹈鹕动图做好了", "另有 2 件在做");
      await change(() => { Object.assign(fixture.get(3), { id: 103, status: "running", words: "接着改" }); }); await homeIs("busy", "深色模式：在改颜色", "另有 2 件在做");
      await change(() => { fixture.card(103, {}); }); await homeIs("done", "✓ 鹈鹕动图做好了", "另有 2 件在做");
      // A task's page is about that task only.
      await change(() => { fixture.card(2, {}); }); await homeIs("done", "✓ 2 件做好了", "另有 1 件在做");
      await run(() => openBot(hosts[0], "task", 103)); await see(T("task-page")); await p.waitForFunction(() => botNews(hosts[0]).length === 1);
      await home(); await homeIs("done", "✓ CI 为什么红做好了", "另有 1 件在做");
      // What waits comes first and stays; the results it hides are counted next to it, and go when they were seen.
      await change(() => { fixture.ask(1, "?", "", [["a", ""], ["b", ""]]); }); await homeIs("ask", "1 项等你处理");
      assert.deepEqual(await hints(T("bot-entry")), ["✓ 1 件"]);
      await shot("home-ask-done");
      await tap(T("bot-entry")); await chatIs("ask", "1 项等你处理");
      await p.waitForFunction(() => !document.querySelector("#botHints").childElementCount);
      await chatIs("ask", "1 项等你处理");
      // A long title is cut, not what came of it.
      await home();
      await change(() => { fixture.decisions = []; fixture.get(1).status = "running"; fixture.get(2).title = "一件名字特别特别长长到一行放不下的任务"; fixture.card(2, {}); });
      await homeIs("done", "做好了", "另有 1 件在做");
      assert.ok(await run(() => { const e = document.querySelector('[data-testid="bot-entry"] .botIs'), box = e.getBoundingClientRect(), [end, tail] = [e.querySelector("b"), e.querySelector("i")].map((x) => x.getBoundingClientRect()); return end.width > 30 && end.right <= tail.left && tail.right <= box.right + 1; }));
      await shot("home-long");
      await change(() => { fixture.get(2).title = "CI 为什么红"; fixture.ask(1, "?", "", [["a", ""], ["b", ""]]); });
      await tap(T("bot-entry"));
      await p.waitForFunction(() => !botFresh(hosts[0]).length);
      // Stuck before waiting, with what waits next to it.
      await change(() => { fixture.get(2).status = "unconfirmed"; fixture.get(2).words = "卡住了"; });
      await chatIs("stuck", "CI 为什么红：卡住了"); assert.deepEqual(await hints("#botHints"), ["1 项等你"]);
      await shot("chat-stuck-ask");
    });
    await fresh();
    await show("seen-only-when-looked-at", async () => {
      const talk = () => change(() => { for (let i = 0; i < 40; i++) fixture.messages.push({ id: "long" + i, role: "assistant", text: "一句话 " + i, at: Date.now() - 1000 }); });
      const unseen = () => run(() => botNews(hosts[0]).map((c) => c.title));
      await talk();
      // At the end of the chat it is green for a moment.
      await change(() => { fixture.card(3, {}); }); await chatIs("done", "✓ 鹈鹕动图做好了"); await chatIs("busy", "深色模式");
      // Reading further up: it stays green until the user is back.
      await run(() => { document.querySelector("#botList").scrollTop = 0; }); await p.waitForTimeout(200);
      await change(() => { fixture.card(2, {}); }); await p.waitForTimeout(3300);
      await chatIs("done", "✓ CI 为什么红做好了");
      await run(() => { const b = document.querySelector("#botList"); b.scrollTop = b.scrollHeight; }); await chatIs("busy", "深色模式");
      // In the background, and under a sheet, nothing is seen.
      await run(() => Object.defineProperty(document, "hidden", { configurable: true, get: () => true }));
      await change(() => { fixture.card(4, {}); }); await p.waitForTimeout(1500); assert.deepEqual(await unseen(), ["旧网页"]);
      await run(() => { delete document.hidden; workSheet(); }); await p.waitForTimeout(1500); assert.deepEqual(await unseen(), ["旧网页"]);
      await run(() => dismiss()); await chatIs("done", "✓ 旧网页做好了"); await chatIs("busy", "深色模式");
      // A second one while the first is still green gets its own time.
      await change(() => { Object.assign(fixture.get(3), { id: 203 }); fixture.card(203, {}); }); await chatIs("done", "✓ 鹈鹕动图做好了");
      await change(() => { Object.assign(fixture.get(2), { id: 202 }); fixture.card(202, {}); }); await chatIs("done", "✓ 2 件做好了"); await chatIs("busy", "深色模式");
      // A notification leads to one result. Another one that is not on the screen stays new.
      await home();
      await change(() => { Object.assign(fixture.get(4), { id: 204 }); fixture.card(204, { summary: Array.from({ length: 60 }, (_, i) => "第 " + i + " 行").join("\n\n") }); });
      await change(() => { Object.assign(fixture.get(203), { id: 303 }); fixture.card(303, {}); });
      await run(() => openBotNotification({ host: hosts[0].id, pane: "card-" + fixture.cards.at(-1).id }));
      await p.waitForFunction(() => botNews(hosts[0]).length === 1); assert.deepEqual(await unseen(), ["旧网页"]);
      await p.waitForTimeout(2500); await chatIs("done", "✓ 旧网页做好了");
      await tap(T("bot-say")); await chatIs("busy", "深色模式");
      // A new conversation folds what was before, but not a result nobody saw.
      await home();
      await change(() => { Object.assign(fixture.get(303), { id: 403 }); fixture.card(403, { at: Date.now() - 500 }); fixture.messages.push({ id: "fresh", role: "event", text: "开了新会话，前面的聊天 Bot 不再带着", at: Date.now() }); });
      await homeIs("done", "✓ 鹈鹕动图做好了", "另有 1 件在做");
      await tap(T("bot-entry")); await see(T("chat-fresh")); await chatIs("done", "✓ 鹈鹕动图做好了"); await chatIs("busy", "深色模式");
      await see(card("鹈鹕动图", "card-done"));
      // One that was seen is folded away when the user starts a new conversation in the same visit.
      await tap(T("bot-about")); await tap(T("context-open")); await tap(T("bot-new")); await tap(".sheet .primary");
      await p.waitForFunction(() => hosts[0].bot.messages.at(-1)?.role === "event" || fixture.renewed);
      await tap(T("back")); await tap(T("back")); await see(T("chat-older"));
      await gone(card("鹈鹕动图", "card-done"));
      // Without storage it is still told once only.
      await run(() => { Storage.prototype.setItem = () => { throw new Error("full"); }; });
      await change(() => { Object.assign(fixture.get(403), { id: 503 }); fixture.card(503, {}); }); await chatIs("done", "✓ 鹈鹕动图做好了"); await chatIs("busy", "深色模式");
    });

    await fresh();
    await show("offline-draft", async () => {
      await run(() => { fixture.failed = 9999; });
      await say("再看下登录");
      await words("没发出去，点这里重试");
      const key = (await calls("chat.send"))[0].key;
      await p.locator(T("bot-composer")).fill("还没写完");
      await open();
      await see(T("bot-entry"));
      await tap(T("bot-entry"));
      await see(T("live-card"));
      assert.equal(await p.locator(T("bot-composer")).inputValue(), "还没写完", "what was only typed is there too");
      await p.locator(T("bot-composer")).fill("");
      await words("没发出去，点这里重试");
      await p.locator(".botSaid", { hasText: "再看下登录" }).waitFor();
      assert.equal((await calls("chat.send")).length, 0, "after a restart it waits for the user");
      await tap(T("bot-resend"));
      await gone(T("bot-resend"));
      assert.equal(await p.locator(".botSaid", { hasText: "再看下登录" }).count(), 1);
      // It is kept until the host has it, and not longer.
      await p.waitForFunction(() => !Object.keys(localStorage).some((name) => name.startsWith("botUnsent.")));
      assert.deepEqual((await calls("chat.send")).map((x) => [x.text, x.key]), [["再看下登录", key]], "with the key it had before");
      await run(() => { fixture.failed = 9999; });
      await say("算了");
      await words("没发出去，点这里重试");
      await run(() => { fixture.failed = 0; });
      await p.getByText("不发了").click();
      await p.locator(".botSaid", { hasText: "算了" }).waitFor({ state: "detached" });
      // Written for a finished task that goes on under a new number meanwhile: the words are still on its page.
      await run(() => { fixture.failed = 9999; pushBot("task", 4); });
      await say("换个颜色");
      await see(T("bot-resend"));
      await run(() => { fixture.failed = 0; const t = fixture.tasks.find((x) => x.id === 4); Object.assign(t, { id: 44, versions: [44, 4], status: "running" }); fixture.moved = { from: 4, to: 44 }; fixture.log[44] = []; fixture.change(); return readBot(hosts[0]); });
      await p.waitForFunction(() => botPage().id === 44);
      await see(T("bot-resend"));
      // Another account behind the same entry never gets them.
      await run(() => { hosts[0].user = "somebody"; hosts[0].bot = null; noteBot(hosts[0], true); });
      assert.equal(await run(() => hosts[0].bot.sending.length), 0);
    });
    await show("retry-key", async () => {
      // The host took it, only the answer got lost.
      await fresh();
      await run(() => { fixture.dropped = 1; fixture.broken = "chat.list"; });
      await say("背景再深一点");
      await see(T("bot-resend"));
      assert.equal(await run(() => fixture.sent.深色模式.length), 1, "the host has it already");
      await run(() => { fixture.broken = ""; });
      await tap(T("bot-resend"));
      await gone(T("bot-resend"));
      await p.locator(T("route-label"), { hasText: "深色模式" }).waitFor();
      const own = async (method, pick) => (await calls(method)).filter(pick);
      const chat = await own("chat.send", (x) => x.text === "背景再深一点");
      assert.deepEqual([chat.length, new Set(chat.map((x) => x.key)).size, !!chat[0].key], [2, 1, true]);
      assert.equal(await run(() => fixture.sent.深色模式.length), 1);
      await tap(T("live-row") + '[data-task-id="1"]');
      await words("新会话，读了项目规矩");
      await run(() => { fixture.dropped = 1; });
      await say("字大一点");
      await tap(T("bot-resend"));
      await gone(T("bot-resend"));
      const task = await calls("task.message");
      assert.deepEqual([task.length, new Set(task.map((x) => x.key)).size], [2, 1]);
      assert.deepEqual(await run(() => fixture.sent.深色模式), ["背景再深一点", "字大一点"]);
      await tap(T("back"));
      await three();
      await see(card("深色模式"));
      await run(() => { fixture.slow = { "bot.overview": [900] }; fixture.dropped = 1; });
      await tap(card("深色模式") + ' [data-option-id="option-1"]');
      await p.waitForTimeout(100);
      if (await count(card("深色模式") + ' [data-option-id="option-1"]')) await tap(card("深色模式") + ' [data-option-id="option-1"]');
      await see(card("深色模式") + " " + T("answered"));
      const keys = await calls("decision.answer");
      assert.deepEqual([keys.length >= 2, new Set(keys.map((x) => x.key)).size], [true, 1]);
      assert.equal((await run(() => fixture.sent.深色模式)).filter((x) => x === "跟随系统").length, 1);
      await tap(T("work-open")); await tap(T("bot-stop-all"));
      await run(() => { fixture.dropped = 1; });
      await tap(T("stop-all-confirm"));
      await p.waitForTimeout(100);
      await tap(T("stop-all-confirm"));
      await words("都停下了");
      const stops = await calls("task.stop");
      assert.deepEqual([stops.length, new Set(stops.map((x) => x.key)).size], [2, 1]);
      assert.deepEqual([...stops[0].ids].sort(), [1, 2, 3], "the tasks that were named");
      assert.deepEqual(await run(() => fixture.tasks.filter((t) => t.status === "stopped").map((t) => t.id)), [1, 2, 3]);
      // Later work: a second confirmation is another request, and what comes after it was opened goes on.
      await run(() => { for (const id of [1, 2]) Object.assign(fixture.get(id), { status: "running", words: "又在做" }); fixture.change(); return readBot(hosts[0]); });
      await tap(T("work-open")); await tap(T("bot-stop-all"));
      await run(() => { Object.assign(fixture.get(3), { status: "running", words: "刚开始" }); fixture.change(); });
      await tap(T("stop-all-confirm"));
      await p.waitForFunction(() => fixture.get(1).status === "stopped" && fixture.get(2).status === "stopped");
      assert.equal(await run(() => fixture.get(3).status), "running");
      assert.equal(new Set((await calls("task.stop")).map((x) => x.key)).size, 2);
      await run(() => { Object.assign(fixture.messages.find((m) => m.message === 1), { error: "模型额度用完了。" }); fixture.change(); });
      await say("在吗");
      await words("在呢");
      assert.match(await text(T("unanswered")), /没处理成：模型额度用完了/, "still there after a later answer");
      await tap(T("bot-retry"));
      await gone(T("unanswered"));
      assert.deepEqual((await calls("chat.retry")).map(({ id }) => id), ["a"]);
    });

    await fresh();
    await p.locator(T("bot-composer")).fill("写到一半");
    await run(() => { fixture.messages.push({ id: "z", role: "assistant", text: "还有一件事。", at: Date.now() }); fixture.change(); });
    await words("还有一件事。");
    assert.equal(await p.locator(T("bot-composer")).inputValue(), "写到一半", "a refresh keeps what was typed");
    await run(async () => { const h = hosts[0]; fixture.slow = { "bot.overview": [250] }; const old = readBot(h); fixture.tasks[0].words = "新的"; await readBot(h); await old; });
    assert.equal(await run(() => hosts[0].bot.tasks[0].words), "新的", "an older answer never wins");
    await three();
    await see(card("鹈鹕动图"));
    const target = await run(() => "decision-" + fixture.decisions[1].id);
    await run((pane) => { go(0); openAgentNotification({ host: "pc", backend: "bot", pane, kind: "bot" }); }, target);
    await see(card("CI 为什么红"));
    assert.ok(await run((key) => { const a = document.querySelector(`[data-key="${key}"]`).getBoundingClientRect(), b = document.querySelector("#botList").getBoundingClientRect(); return a.top >= b.top && a.top < b.bottom - 60; }, target));
    // An answer that comes late and is an error does not wipe the page the user went to.
    await run(() => { go(0); openBot(hosts[0]); fixture.broken = "project.get"; pushBot("project", "HeelerAndroid"); back(); });
    await p.waitForTimeout(300);
    assert.ok(await count(T("bot-chat") + " .botSaid") > 0 && await p.getByText("读不到").count() === 0);
    await run(() => { fixture.broken = ""; });
    console.log("PASS A notification opens its card; refreshes disturb nobody");

    await show("version-mismatch", async () => {
      for (const [protocol, words, mismatch] of [[undefined, /电脑上的 Bot 要更新/, "computer"], [4, /先更新这个 App/, "app"]]) {
        await run((value) => { go(0); fixture.protocol = value ?? 2; fixture.change(); }, protocol);
        await see(`${T("bot-entry")}[data-mismatch="${mismatch}"]`);
        assert.match(await text(T("bot-entry")), words);
        const asked = () => run(() => fixture.calls.filter((c) => c[1] === "bot.overview").length), once = await asked();
        await p.waitForTimeout(700);
        assert.ok(await asked() - once <= 1, "another version is not asked over and over");
        const before = await run(() => fixture.calls.length);
        await tap(T("bot-entry"));
        if (mismatch === "computer") {
          await see(T("bot-install"));
          assert.deepEqual(await run((from) => fixture.calls.slice(from).filter((c) => c[0] === "coreRpc" && !["bot.overview", "bot.main"].includes(c[1])).map((c) => c[1]), before), [], "it asks an old service for nothing else");
          await run(() => { fixture.after = 2; fixture.install = ["__DONE__\n"]; });
          await tap(T("bot-install"));
          await words_("还是对不上");
          await run(() => { fixture.after = 3; fixture.install = ["__DONE__\n"]; });
          await p.getByText("再试一次").click();
          await see(T("bot-chat"));
        } else assert.match(await text(".sheet"), /检查更新|没查到|有新版|最新/);
        await run(() => dismiss());
      }
      async function words_(value) { await p.getByText(value).first().waitFor({ timeout: 10000 }); }
    });

    await run(() => { fixture.protocol = 3; });
    await fresh();
    await show("width-320", async () => {
      await p.setViewportSize({ width: 320, height: 568 });
      await three(); await see(card("鹈鹕动图")); await shot("small-asks");
      await done(); await see(T("card-merge")); await shot("small-done");
      for (const c of await p.locator(".botCard").all()) { await c.scrollIntoViewIfNeeded(); const over = await c.evaluate((e) => [...e.querySelectorAll("button,h2,p,span,b")].filter((x) => x.getBoundingClientRect().right > innerWidth + 1).length); assert.equal(over, 0); }
      await tap(T("work-open")); await shot("small-work"); await run(() => dismiss());
      for (const [name, args] of [["task", ["task", 1]], ["projects", ["projects"]], ["project", ["project", "HeelerAndroid"]], ["schedules", ["schedules"]], ["bot", ["bot"]], ["persona", ["persona"]]]) { await run((a) => pushBot(...a), args); await p.waitForTimeout(250); await shot("small-" + name); await tap(T("back")); }
    });
    await show("light", async () => {
      await p.setViewportSize({ width: 390, height: 844 });
      await p.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
      await p.locator(":root.sLight").waitFor({ state: "attached" });
      await p.waitForTimeout(300);
      const low = await run(() => {
        const rgb = (v) => { const m = v.match(/[\d.]+/g).map(Number); return m.length < 4 ? [...m, 1] : m; }, lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
        const behind = (e) => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3] === 1) return c; } return [255, 255, 255]; };
        return [...document.querySelectorAll(".botPage *")].filter((e) => e.offsetParent && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).map((e) => { const a = lum(rgb(getComputedStyle(e).color).slice(0, 3)), b = lum(behind(e).slice(0, 3)); return [e.textContent.slice(0, 20), +((Math.max(a, b) + .05) / (Math.min(a, b) + .05)).toFixed(2)]; }).filter(([, ratio]) => ratio < 4.4);
      });
      assert.deepEqual(low, [], "every text is readable on white");
      await shot("light-done");
      // Sheets take their colours from the app: each of ours has to be readable too.
      const sheets = { work: () => workSheet(), session: () => taskMenu(hosts[0], hosts[0].bot.tasks[0]), steps: () => stepsSheet(hosts[0], hosts[0].bot.tasks[0]), move: () => moveSheet(hosts[0].bot.messages[0], { taskId: 1, how: "continue" }) };
      for (const [name, open] of Object.entries(sheets)) {
        await run(`(${open})()`);
        await see(".sheet");
        const bad = await run(() => { const rgb = (v) => { const m = v.match(/[\d.]+/g).map(Number); return m.length < 4 ? [...m, 1] : m; }, lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; }, behind = (e) => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3] > .9) return c; } return [255, 255, 255]; };
          return [...document.querySelectorAll(".sheet *")].filter((e) => e.offsetParent && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).map((e) => { const a = lum(rgb(getComputedStyle(e).color).slice(0, 3)), b = lum(behind(e).slice(0, 3)); return [e.textContent.slice(0, 16), +((Math.max(a, b) + .05) / (Math.min(a, b) + .05)).toFixed(2)]; }).filter(([, ratio]) => ratio < 3.9); });
        assert.deepEqual(bad, [], name + " in light");
        await shot("light-" + name);
        await run(() => dismiss());
      }
      await run(() => { go(0); });
      await see(T("bot-entry"));
      await shot("light-home");
    });
    assert.deepEqual(errors, []);
  });
})().catch((e) => { console.error(e); process.exitCode = 1; });
