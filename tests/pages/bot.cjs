// The bot pages against a stateful fake of the bot service: cards, task,
// changes, activity and schedules, plus delivery after a lost connection.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {withFixturePage} = require("./approval032.cjs");
const shots = process.argv[2];

function installBridge() {
  const at = Date.now() - 600000;
  const task = (id, title, project, branch, status, more = {}) => ({
    id, title, project, branch, status, goal: title + "。找到原因并修复，补上测试，不改接口。", worktree: "/w/" + id, readonly: false,
    conversation: "/s/main.jsonl", partnerSession: "/s/p" + id, paneId: "w9:p" + id, returns: 0, steps: [], reports: [], decisions: [],
    diff: {files: 0, added: 0, removed: 0}, bot: "main", notice: null, merging: false, base: "main", big: false, finalReview: false,
    check: null, review: null, messages: [], files: [], repos: [], createdAt: at, updatedAt: at, ...more,
  });
  // What the service says about each state. The page shows it and works out nothing.
  const looks = {
    running: ["进行中", "blue", "working", "伙伴正在干活"], awaiting_user: ["等你选", "amber", "look", "有个问题要你定"], awaiting_merge: ["等你合入", "amber", "look", "做好了，看过就能合入"],
    merged: ["已合入", "green", "happy", "已经在 main 里"], stopped: ["已停下", "grey", "sleep", "做过的改动都留着"], done: ["已完成", "green", "happy", "做完了"], trouble: ["出问题了", "red", "trouble", "不确定做没做完"],
  };
  const seen = (t) => {
    const [name, tone, face, words] = t.merging ? ["正在合入", "blue", "working", "收到，合好了告诉你"] : looks[t.status], live = !["merged", "stopped", "done"].includes(t.status);
    return {...t, view: {name, tone, face, live, words: t.status === "running" && t.doing || words, notes: t.notes || [], card: t.status === "awaiting_merge", stale: t.status === "running" && t.reports.length > 0, terminal: live,
      outcome: {merged: "已合入 main", stopped: "已停下", done: "做完了"}[t.status] || null, track: t.steps.map((s) => ({name: null, state: s.status === "pending" ? "" : s.status})), progress: t.steps.length ? "第 2 步，共 3 步" : null}};
  };
  const f = window.fixture = {
    calls: [], failed: 0, seq: 5, chat: 1, waiting: [], bot: location.search !== "?install", plain: location.search === "?plain", install: [],
    messages: [
      {id: "a", role: "user", text: "商城的优惠券叠加算错了，看下", at},
      {id: "b", role: "assistant", text: "好，在 **shop-api** 里开始查了。", at: at + 1},
      {id: "c", role: "assistant", text: "修好了，检查和审查都过了，等你合入。", at: at + 9},
    ],
    forwards: [{taskId: 4, title: "后台换登录", at: at + 5}],
    tasks: [
      task(1, "优惠券叠加算错", "shop-api", "bot/1-fix-coupon", "awaiting_merge", {
        notes: ["没审查"], diff: {files: 3, added: 52, removed: 8}, check: {ok: true, command: "npm test"}, review: {at, summary: "提了 1 个问题：金额可能为负。已修。"},
        reports: [{id: 7, status: "done", summary: "满减和折扣的计算顺序写反了，和项目规则不一致，已改正。", at: at + 8}],
        decisions: [
          {id: 21, taskId: 1, kind: "choice", question: "沿用现有的舍入方式", reason: "项目里其他金额都这样算", options: [], by: "bot", status: "answered", answer: "沿用现有的舍入方式"},
          {id: 22, taskId: 1, kind: "choice", question: "多补 1 个边界测试", reason: "金额减到 0 时原来没测", options: [], by: "bot", status: "answered", answer: "多补 1 个边界测试"},
        ],
      }),
      task(2, "修登录闪退", "admin", "bot/2-fix-login", "awaiting_user", {diff: {files: 1, added: 14, removed: 6}}),
      task(3, "更新安装说明", "docs-site", "bot/3-install-guide", "running", {doing: "正在改 install.md", diff: {files: 1, added: 18, removed: 4}}),
      task(4, "后台换登录", "admin", "bot/4", "running", {big: true, steps: [
        {index: 1, text: "先搭登录接口", status: "passed", result: "接口好了"}, {index: 2, text: "再换页面", status: "running", result: null}, {index: 3, text: "清理旧代码", status: "pending", result: null}]}),
      task(5, "推个分支", "admin", "bot/5", "awaiting_user"),
      task(6, "旧任务", "admin", "bot/6", "merged"),
      task(7, "番茄钟", null, null, "done", {files: [{path: "/home/u/.pi/agent/pi-bot/files/tomato/番茄 钟.html"}], reports: [{id: 9, status: "done", summary: "做好了", at: at + 4}]}),
    ],
    decisions: [
      {id: 31, taskId: 2, kind: "choice", question: "连点登录时，第二次点击怎么处理？", reason: "用户感觉不到变化", by: "user", status: "pending", system: false, recommended: "ignore", createdAt: at + 20,
        options: [{id: "ignore", label: "忽略第二次", detail: "改动最小，用户感觉不到变化"}, {id: "replace", label: "取消第一次，用第二次", detail: "密码改过再点时更准，但要多改接口"}]},
      {id: 32, taskId: 5, kind: "confirm", question: "伙伴要推送，允许吗？\ngit push origin HEAD:refs/heads/next", reason: "在 /w/5 执行。允许后由 bot 服务执行一次。", by: "user", status: "pending", system: false, createdAt: at + 30,
        options: [{id: "allow", label: "允许这一次"}, {id: "deny", label: "不允许"}]},
    ],
    persona: {"SOUL.md": "# 你是谁\n", "USER.md": "- 用两格缩进\n", "AGENTS.md": ""},
    schedules: [
      {id: 1, title: "看 CI", when: "每天 9:00", enabled: true, nextTime: "12月31日 9:00", project: "shop-api", last: {time: "12月30日 9:00", summary: "没有变化", wokeBot: false}},
      {id: 2, title: "跟进 PR 评论", when: "每 30 分钟", enabled: false, nextTime: "12月31日 9:00", project: null, last: null},
    ],
    change() { f.seq++; for (const wake of f.waiting.splice(0)) wake(); },
  };
  const get = (id) => f.tasks.find((t) => t.id === id);
  const drop = (id) => { f.decisions = f.decisions.filter((d) => d.id !== id); };
  const methods = {
    "bot.overview": () => {
      if (f.old) return {tasks: f.tasks, decisions: f.decisions, schedules: f.schedules, ready: true, seq: f.seq, chat: f.chat};
      const tasks = f.tasks.map(seen), waiting = [...tasks.filter((t) => t.view.card && !t.merging).map((t) => ({key: "m" + t.id, target: "merge-" + t.id, taskId: t.id, at: t.updatedAt, title: t.title, text: "等你合入 main"})), ...f.decisions.map((d) => ({key: "d" + d.id, target: "decision-" + d.id, taskId: d.taskId, at: d.createdAt, title: "x", text: "等你选"}))];
      const works = tasks.filter((t) => t.view.tone === "blue").length;
      return {tasks, decisions: f.decisions, waiting, line: [waiting.length && waiting.length + " 个等你", works && works + " 个进行中"].filter(Boolean).join(" · ") || "现在没有任务", mood: waiting.length ? "look" : works ? "working" : "idle", schedules: f.schedules, ready: true, last: f.messages.at(-1), herdrSession: "bot", seq: f.seq, chat: f.chat};
    },
    "persona.list": () => ({files: Object.entries(f.persona).map(([name, text]) => ({name, text}))}),
    "persona.save": ({name, text}) => { f.persona[name] = text; return {file: {name, text}}; },
    "chat.list": ({task}) => task ? {messages: [], forwards: [], busy: false} : {messages: f.messages, forwards: f.forwards, busy: false},
    "chat.send": ({text, key}) => { if (!f.keys?.[key]) { (f.keys ??= {})[key] = 1; f.messages.push({id: key, role: "user", text, at: Date.now()}); } f.chat++; f.change(); return {ok: true}; },
    "chat.retry": () => { f.messages = f.messages.filter((m) => !m.error); f.chat++; f.change(); return {ok: true}; },
    "task.merge": ({id}) => { Object.assign(get(id), {status: "merged", updatedAt: Date.now()}); f.change(); return {task: get(id)}; },
    "task.sendBack": ({id}) => { get(id).status = "running"; f.change(); return {task: get(id)}; },
    "task.stop": () => { for (const t of f.tasks) if (t.status !== "merged") t.status = "stopped"; f.decisions = []; f.change(); return {ok: true}; },
    "task.delete": ({id}) => { f.tasks = f.tasks.filter((t) => t.id !== id); f.change(); return {ok: true}; },
    "schedule.delete": ({id}) => { f.schedules = f.schedules.filter((s) => s.id !== id); f.change(); return {ok: true}; },
    "task.message": ({id, text}) => { get(id).messages.push({text, at: Date.now()}); f.change(); return {ok: true}; },
    "task.diff": () => ({diff: "diff --git a/coupon.mjs b/coupon.mjs\n--- a/coupon.mjs\n+++ b/coupon.mjs\n@@ -1,2 +1,2 @@\n // rules <b>\n-a * r - o\n+(a - o) * r" + "x".repeat(300) + "\n"}),
    "decision.answer": ({id}) => { const d = f.decisions.find((x) => x.id === id); drop(id); get(d.taskId).status = "running"; f.change(); return {decision: d}; },
    "decision.overturn": ({id}) => { const d = get(1).decisions.find((x) => x.id === id); d.status = "overturned"; f.change(); return {decision: d}; },
    "schedule.toggle": ({id, enabled}) => { const s = f.schedules.find((x) => x.id === id); s.enabled = enabled; f.change(); return {schedule: s}; },
  };
  const pane = (id, workspace, terminal, name) => ({
    snapshot: {workspaces: [{workspace_id: workspace, label: name, tab_count: 1}], tabs: [], panes: [{pane_id: id, workspace_id: workspace, terminal_id: terminal}],
      agents: [{pane_id: id, workspace_id: workspace, terminal_id: terminal, agent: "pi", name, agent_status: "working", terminal_title: name}]}});
  window.Android = {
    call(n, op, raw) {
      const p = JSON.parse(raw), ok = (value) => setTimeout(() => reply(n, structuredClone(value))), no = (text) => setTimeout(() => reply(n, null, text));
      if (op !== "coreRpc" || p.method !== "events.wait") f.calls.push([op, p.method || p.cmd || "", p]);
      if (op === "list") return ok({pub: "test", hosts: [{id: "pc", name: "电脑", addr: "pc", user: "u"}]});
      if (op === "connect") return ok({home: "/home/u", lastGit: Date.now(), socket: "/home/u/.config/herdr/herdr.sock"});
      if (op === "exec" && p.cmd.includes("list-panes")) return ok("__HERDR__\n" + (f.plain ? "" : f.bot ? "__BOT__\n" : "__NOBOT__\n"));
      if (op === "exec" && p.cmd.includes("pi-bot-install/log")) { const log = f.install.shift(); if (log?.includes("__DONE__")) f.bot = true; return log === undefined ? no("lost") : ok(log); }
      if (op === "exec") return ok("");
      if (op === "rpc" && p.method === "session.snapshot") return ok(p.socket ? pane("w9:p3", "w9", "term9", "伙伴") : pane("w1:p1", "w1", "term1", "search-ranking"));
      if (op === "rpc") return ok({read: {text: ""}});
      if (op === "coreRpc") {
        if (f.failed) { f.failed--; return no("connection refused"); }
        if (f.broken === p.method) return no("cannot read");
        if (f.slow?.[p.method]) { const wait = f.slow[p.method].shift(), old = structuredClone(methods[p.method](p.params)); if (wait) return void setTimeout(() => ok(old), wait); }
        if (p.method === "events.wait") { if (p.params.since !== f.seq || p.params.chat !== f.chat) return ok({}); return void f.waiting.push(() => ok({})); }
        return methods[p.method] ? ok(methods[p.method](p.params)) : no("no method " + p.method);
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
    const see = (sel) => p.locator(sel).first().waitFor();
    const tap = (sel) => p.locator(sel).first().click();
    const text = (sel) => p.locator(sel).first().innerText();
    const calls = (method) => p.evaluate((m) => fixture.calls.filter((c) => c[1] === m).map((c) => c[2].params), method);
    const shot = async (name) => {
      const wide = await p.evaluate(() => [document.documentElement, main, document.querySelector("#botList")].filter(Boolean).map((e) => e.scrollWidth - e.clientWidth));
      assert.ok(wide.every((n) => n <= 0), name + " overflows: " + wide);
      if (shots) { fs.mkdirSync(shots, {recursive: true}); await p.waitForTimeout(150); await p.screenshot({path: path.join(shots, name + ".png")}); }
    };
    const amber = (sel) => p.locator(sel).first().evaluate((e) => getComputedStyle(e).color);

    await p.emulateMedia({colorScheme: "dark"});
    await p.addInitScript(installBridge);
    await p.goto("https://heeler.invalid/index.html?plain");
    await see(T("own-agent-row"));
    assert.equal(await p.locator(T("bot-entry")).count(), 0);
    assert.equal(await p.locator(".botSection").count(), 0);
    console.log("PASS A host without a bot looks as before");

    await p.goto("https://heeler.invalid/index.html?install");
    await see(T("bot-offer"));
    assert.match(await text(T("own-agent-row")), /search-ranking/, "own agents stay on the page");
    await shot("install-offer");
    await tap(T("bot-offer"));
    await shot("install-ask");
    assert.equal(await p.evaluate(() => fixture.calls.filter((c) => c[1].includes("pi-bot-install")).length), 0, "nothing runs before the user agrees");
    await p.evaluate(() => { fixture.install = ["缺少 git。装好后再试\n__FAILED__\n"]; });
    await tap(T("bot-install"));
    await p.getByText("没有装好").waitFor();
    assert.match(await text(".botLog"), /缺少 git/);
    assert.doesNotMatch(await text(".botLog"), /__FAILED__/);
    await p.evaluate(() => { fixture.install = ["Installing npm:@maxiaochao/pi-bot...\n", "Installed\n已安装并启动\n__DONE__\n"]; });
    await p.getByText("再试一次").click();
    await p.getByText("Installing npm").waitFor();
    await shot("install-running");
    await p.locator(T("card-merge")).first().waitFor({timeout: 10000});
    console.log("PASS A computer without the bot gets it with one tap");
    await p.evaluate(() => localStorage.clear());

    await p.goto("https://heeler.invalid/index.html");
    await see(T("bot-task-row"));
    assert.equal(await text(T("bot-badge")), "3");
    assert.equal(await p.locator(T("bot-task-row")).count(), 5, "finished tasks leave the home page");
    assert.match(await text(T("own-agent-row")), /search-ranking/);
    assert.match(await text(T("bot-entry")), /3 个等你 · 2 个进行中/);
    const status = (id) => `${T("bot-task-row")}[data-task-id="${id}"] .botStatus`;
    assert.equal(await text(status(1)), "等你合入");
    assert.equal(await amber(status(1)), await amber(status(2)));
    assert.notEqual(await amber(status(1)), await amber(status(3)), "only what waits for the user stands out");
    await shot("home");
    console.log("PASS Home: entry, count, bot tasks apart from own agents");

    await tap(T("bot-entry"));
    await see(T("card-merge"));
    const merge = `${T("card-merge")}[data-task-id="1"]`;
    const card = await text(merge);
    for (const part of [/优惠券叠加算错/, /计算顺序写反了/, /检查通过/, /审查做过了/, /替你定了 2 件事/, /没审查/, /3 个文件/, /\+52/, /合入 main/]) assert.match(card, part);
    assert.ok(card.indexOf("计算顺序") < card.indexOf("检查通过"), "the result comes first");
    assert.doesNotMatch(await text(merge + " " + T("merge-confirm")), /推送/);
    assert.match(await text(T("bot-forwarded")), /已转给「后台换登录」/);
    const confirm = T("card-confirm");
    assert.match(await text(confirm), /git push origin HEAD:refs\/heads\/next/);
    assert.equal(await p.locator(confirm + " " + T("merge-confirm")).count(), 0);
    await p.locator(merge).scrollIntoViewIfNeeded(); await shot("chat-merge");
    await p.locator(T("card-choice")).scrollIntoViewIfNeeded(); await shot("chat-choice");
    await p.locator(confirm).scrollIntoViewIfNeeded(); await shot("chat-confirm");
    console.log("PASS Conversation shows merge, choice, confirm cards and the forward note");

    await p.locator(T("sendback-text")).fill("名字不对");
    await p.evaluate(() => { fixture.tasks[2].title = "更新安装说明 2"; fixture.messages.push({id: "d", role: "assistant", text: "还有一件事。", at: Date.now()}); fixture.chat++; fixture.change(); });
    await p.getByText("还有一件事。").waitFor();
    assert.equal(await p.locator(T("sendback-text")).inputValue(), "名字不对", "a refresh keeps what was typed");
    assert.equal(await p.evaluate(() => document.activeElement.dataset.testid), "sendback-text", "and the focus");
    // A card above goes away while the user types in the one below.
    const face = () => p.locator(".botTop .botAvatar").getAttribute("data-mood");
    assert.equal(await face(), "look", "the bot looks at what waits");
    const choice = T("card-choice") + " " + T("choice-text");
    await p.locator(choice).fill("都不要");
    await p.locator(choice).evaluate((e) => { e.setSelectionRange(1, 1); window.typed = e; });
    await p.evaluate(() => { window.kept = fixture.tasks[0].status; fixture.tasks[0].status = "running"; fixture.change(); });
    await p.locator(merge).waitFor({state: "detached"});
    assert.deepEqual(await p.evaluate(() => [document.activeElement === typed, typed.value, typed.selectionStart]), [true, "都不要", 1], "typing goes on when another card leaves");
    await p.evaluate(() => { fixture.tasks[0].status = kept; fixture.change(); });
    await see(merge);
    // A card that is back before it has folded away exists once.
    await p.evaluate(() => { const b = hosts[0].bot, t = b.tasks[0]; t.status = "running"; paintBot(); t.status = "awaiting_merge"; paintBot(); });
    assert.equal(await p.locator(merge).count(), 1);
    // A merge that is under way asks for nothing.
    await p.evaluate(() => { fixture.tasks[0].merging = true; fixture.change(); });
    await p.locator(merge + ".calm").waitFor();
    assert.equal(await p.locator(merge + " button" + T("merge-confirm")).count(), 0);
    assert.match(await text("#botBar"), /2 个等你 · 3 个进行中/);
    await shot("chat-merging");
    await p.evaluate(() => { fixture.tasks[0].merging = false; fixture.change(); });
    await see(merge + " button" + T("merge-confirm"));
    // An answer that was asked for earlier arrives later.
    await p.evaluate(async () => {
      const h = hosts[0];
      fixture.slow = {"bot.overview": [250]};
      const old = readBot(h);
      fixture.tasks[2].title = "更新安装说明 3";
      await readBot(h);
      await old;
    });
    assert.equal(await p.evaluate(() => hosts[0].bot.tasks[2].title), "更新安装说明 3", "an older answer never wins");
    // The conversation cannot be read: tasks still follow.
    await p.evaluate(async () => {
      fixture.broken = "chat.list";
      fixture.tasks[2].title = "更新安装说明 4";
      await readBot(hosts[0]).catch(() => {});
      window.follows = hosts[0].bot.tasks[2].title;
      fixture.broken = "";
      await readBot(hosts[0]);
    });
    assert.equal(await p.evaluate(() => follows), "更新安装说明 4");
    console.log("PASS Cards leave without disturbing others; late answers and running merges are told apart");
    await tap(T("choice-always"));
    assert.equal(await p.locator(T("choice-always")).getAttribute("aria-checked"), "true");
    await tap(`${T("choice-option")}[data-option-id="ignore"]`);
    await p.locator(T("card-choice")).waitFor({state: "detached"});
    assert.deepEqual(await calls("decision.answer"), [{id: 31, option: "ignore", always: true}]);
    await tap(T("confirm-deny"));
    await p.locator(confirm).waitFor({state: "detached"});
    assert.deepEqual((await calls("decision.answer"))[1], {id: 32, option: "deny"});
    await tap(T("merge-confirm"));
    await p.locator(merge).waitFor({state: "detached"});
    assert.deepEqual(await calls("task.merge"), [{id: 1, report: 7}]);
    await p.getByText("「优惠券叠加算错」已合入 main").waitFor();
    assert.equal(await face(), "happy");
    await p.waitForFunction(() => document.querySelector(".botTop .botAvatar").dataset.mood === "working");
    console.log("PASS Choose with a rule, deny a push, merge; typed text survives refreshes");

    await p.evaluate(() => { fixture.failed = 99; });
    await p.locator(T("bot-composer")).fill("再看下登录");
    await tap(T("bot-send"));
    await p.getByText("没发出去，点这里重试").waitFor();
    await p.evaluate(() => { fixture.failed = 0; });
    await p.getByText("没发出去，点这里重试").click();
    await p.getByText("没发出去，点这里重试").waitFor({state: "detached"});
    const sent = await calls("chat.send");
    assert.equal(new Set(sent.map((x) => x.key)).size, 1, "a retry keeps its key");
    await p.waitForTimeout(300);
    assert.equal(await p.getByText("再看下登录").count(), 1);
    await p.locator(T("bot-composer")).fill("第二句");
    await tap(T("bot-send"));
    await p.locator(".botSaid", {hasText: "第二句"}).waitFor();
    console.log("PASS A message that failed is retried once");

    await tap(T("back"));
    await see(T("bot-entry"));
    await tap(`${T("bot-task-row")}[data-task-id="4"]`);
    await see(`${T("task-page")}[data-task-id="4"]`);
    assert.match(await text(T("task-steps")), /第 2 步，共 3 步/);
    assert.match(await text(T("task-state")), /进行中/);
    await shot("task-steps");
    await tap(T("back"));
    await tap(`${T("bot-task-row")}[data-task-id="3"]`);
    assert.match(await text(T("task-state")), /正在改 install\.md/);
    const state = await p.locator(T("task-state")).elementHandle();
    await p.evaluate(() => { fixture.tasks[2].doing = "正在跑 npm test"; fixture.change(); });
    await p.getByText("正在跑 npm test").waitFor();
    assert.ok(await state.evaluate((e) => e.isConnected), "only the words change");
    await shot("task-running");
    await tap(T("back"));
    await tap(`${T("bot-task-row")}[data-task-id="4"]`);
    await p.locator(T("task-composer")).fill("按钮放右边");
    await tap(T("task-send"));
    await p.getByText("按钮放右边").waitFor();
    assert.equal((await calls("task.message"))[0].id, 4);
    await tap(T("back"));

    await p.evaluate(() => { Object.assign(fixture.tasks[0], {status: "awaiting_merge"}); fixture.change(); });
    await tap(`${T("bot-task-row")}[data-task-id="1"]`);
    await see(T("task-overturn"));
    assert.equal(await p.locator(T("task-overturn")).count(), 2);
    await shot("task");
    await tap(T("task-diff"));
    await see(T("task-diff-view") + " .add");
    assert.match(await text(T("task-diff-view")), /coupon\.mjs/);
    assert.match(await text(T("task-diff-view")), /rules <b>/);
    await shot("diff");
    await tap(T("back"));
    await tap(`${T("task-overturn")}[data-decision-id="21"]`);
    await p.locator(T("overturn-text")).fill("向上取整");
    await shot("overturn");
    await tap(T("overturn-send"));
    await p.getByText("已推翻", {exact: true}).waitFor();
    await p.evaluate(() => { fixture.tasks[0].status = "running"; fixture.change(); });
    await p.getByText("上次汇报").waitFor();
    await p.evaluate(() => { fixture.tasks[0].status = "awaiting_merge"; fixture.change(); });
    await p.getByText("上次汇报").waitFor({state: "detached"});
    assert.deepEqual(await calls("decision.overturn"), [{id: 21, text: "向上取整"}]);
    await p.getByText("去决定").click();
    await see(merge);
    console.log("PASS Task page: steps, message, own decisions, overturn, changes, way to the card");
    await tap(T("back"));

    await tap(`${T("bot-task-row")}[data-task-id="3"]`);
    await tap(T("task-terminal"));
    await see(".xterm");
    const open = await p.evaluate(() => fixture.calls.find((c) => c[0] === "open")[2].cmd);
    assert.match(open, /sessions\/bot\/herdr\.sock/, "the terminal uses the bot's own Herdr session");
    await p.evaluate(() => back());
    await see(`${T("task-page")}[data-task-id="3"]`);
    await p.evaluate(() => back());
    await see(T("bot-entry"));
    console.log("PASS A partner's terminal opens over the same host and returns to its task");

    await tap(T("bot-entry"));
    const actSvg = await p.locator(T("bot-activity-open") + " svg").innerHTML();
    await tap(T("bot-activity-open"));
    await see(T("bot-activity"));
    const schedSvg = await p.locator(T("schedule-open") + " svg").innerHTML();
    assert.notEqual(actSvg, schedSvg, "activity and schedule buttons use distinct icons");
    const activity = await text(T("bot-activity"));
    for (const part of [/优惠券叠加算错/, /旧任务/, /看 CI/, /每天/]) assert.match(activity, part);
    await shot("activity");
    // Swipe left on a finished task to delete its ledger record.
    const doneRow = p.locator('[data-bot-del-task="6"] > button');
    await doneRow.scrollIntoViewIfNeeded();
    const doneBox = await doneRow.boundingBox();
    await p.mouse.move(doneBox.x + doneBox.width - 24, doneBox.y + doneBox.height / 2);
    await p.mouse.down();
    await p.mouse.move(doneBox.x + doneBox.width - 140, doneBox.y + doneBox.height / 2, {steps: 6});
    await p.mouse.up();
    await p.locator('[data-bot-del-task="6"] .swipeTray button').click();
    await p.getByText("删除任务记录？").waitFor();
    await p.locator('#overlay button', {hasText: "删除"}).click();
    await doneRow.waitFor({state: "detached"});
    assert.deepEqual(await calls("task.delete"), [{id: 6}]);
    await tap(T("schedule-open"));
    const row = `${T("schedule-row")}[data-schedule-id="1"]`;
    assert.match(await text(row + " " + T("schedule-last")), /9:00.*没有变化/);
    await shot("schedule");
    await tap(row + " " + T("schedule-toggle"));
    await p.locator(row + ' [aria-checked="false"]').waitFor();
    assert.deepEqual(await calls("schedule.toggle"), [{id: 1, enabled: false}]);
    // Swipe left on a schedule panel to delete it.
    const sched2 = p.locator(`${T("schedule-row")}[data-schedule-id="2"]`);
    await sched2.scrollIntoViewIfNeeded();
    const sBox = await sched2.boundingBox();
    await p.mouse.move(sBox.x + sBox.width - 24, sBox.y + sBox.height / 2);
    await p.mouse.down();
    await p.mouse.move(sBox.x + sBox.width - 140, sBox.y + sBox.height / 2, {steps: 6});
    await p.mouse.up();
    await p.locator('[data-bot-del-schedule="2"] .swipeTray button').click();
    await p.getByText("删除定时？").waitFor();
    await p.locator('#overlay button', {hasText: "删除"}).click();
    await sched2.waitFor({state: "detached"});
    assert.deepEqual(await calls("schedule.delete"), [{id: 2}]);
    await tap(T("back"));
    await tap(T("back"));
    console.log("PASS Activity and schedules (distinct icons + swipe delete)");

    await p.evaluate(() => { fixture.messages.push({id: "e", role: "assistant", text: "", error: "额度用完了，15:29 恢复", at: Date.now()}); fixture.chat++; fixture.change(); });
    await p.getByText("模型现在用不了").waitFor();
    await shot("model-error");
    await tap(T("bot-retry"));
    await p.getByText("模型现在用不了").waitFor({state: "detached"});
    console.log("PASS A model error can be tried again without typing it again");

    // Addresses go to the browser, files open in a window of their own; markup in a message stays text.
    await p.evaluate(() => { fixture.messages.push({id: "l", role: "assistant", at: Date.now(), text: "看 https://example.invalid/a?b=1&c=2。还有 [文档](https://example.invalid/doc)，`https://example.invalid/code` <img src=x onerror=alert(1)> javascript:alert(1)"}); fixture.chat++; fixture.change(); });
    const links = T("bot-chat") + " a[href]";
    await see(links);
    assert.deepEqual(await p.locator(links).evaluateAll((all) => all.map((a) => [a.getAttribute("href"), a.textContent])), [["https://example.invalid/a?b=1&c=2", "https://example.invalid/a?b=1&c=2"], ["https://example.invalid/doc", "文档"], ["https://example.invalid/code", "https://example.invalid/code"]]);
    assert.equal(await p.locator(T("bot-chat") + " img").count(), 0);
    await tap(links);
    await tap(T("bot-file"));
    const native = await p.evaluate(() => fixture.calls.filter((c) => ["link", "preview"].includes(c[0])).map((c) => [c[0], c[2].url || c[2].path]));
    assert.deepEqual(native, [["link", "https://example.invalid/a?b=1&c=2"], ["preview", "/home/u/.pi/agent/pi-bot/files/tomato/番茄 钟.html"]]);
    await shot("links-and-files");
    console.log("PASS Links and files open outside the page; markup stays text");

    await tap(T("bot-activity-open"));
    await tap(T("persona-open"));
    await p.getByText("这些只管 Bot，写代码的伙伴仍看项目里的 AGENTS.md").waitFor();
    await tap(T("persona-file") + '[data-name="SOUL.md"]');
    await p.locator(T("persona-text")).fill("短一点");
    const wide = await p.locator(T("persona-text")).evaluate((e) => [e.getBoundingClientRect().right, innerWidth]);
    assert.ok(wide[0] < wide[1], "the editor fits the screen");
    await shot("persona");
    await tap(T("back"));
    await p.getByText("还没保存").waitFor();
    await p.getByText("不保存").click();
    await tap(T("persona-file") + '[data-name="SOUL.md"]');
    assert.equal(await p.locator(T("persona-text")).inputValue(), "# 你是谁\n", "not saved means not saved");
    await p.locator(T("persona-text")).fill("短一点");
    await tap(T("persona-save"));
    await see(T("persona-file"));
    assert.deepEqual(await calls("persona.save"), [{name: "SOUL.md", text: "短一点", before: "# 你是谁\n"}]);
    await tap(T("back"));
    await tap(T("back"));
    console.log("PASS The bot's files can be read and changed; nothing typed is lost by accident");

    await tap(T("bot-stop-all"));
    await shot("stop-all");
    await tap(T("stop-all-confirm"));
    await p.locator(T("bot-stop-all")).waitFor({state: "hidden"});
    assert.deepEqual(await calls("task.stop"), [{all: true}]);
    console.log("PASS Stop everything asks once, then stops");

    await p.evaluate(() => { Object.assign(fixture.tasks[0], {status: "awaiting_merge"}); fixture.change(); go(0); openAgentNotification({host: "pc", backend: "bot", pane: "merge-1", kind: "bot"}); });
    await see(merge);
    await p.emulateMedia({colorScheme: "light", reducedMotion: "reduce"});
    await p.locator(":root.sLight").waitFor({state: "attached"});
    await shot("light-chat");
    await p.setViewportSize({width: 320, height: 568});
    await shot("small-chat");
    await p.evaluate(() => { back(); });
    await see(T("bot-entry"));
    await shot("light-home");
    // A computer that still runs 0.1.0.
    await p.evaluate(() => { fixture.old = true; fixture.change(); });
    await p.getByText("Bot 要更新").waitFor();
    assert.equal(await p.locator(T("bot-task-row")).count(), 0);
    await tap(T("bot-entry"));
    await see(T("bot-install"));
    assert.deepEqual(errors, []);
    console.log("PASS A notification opens its card; light theme and a small screen fit");
  });
})().catch((e) => { console.error(e); process.exitCode = 1; });
