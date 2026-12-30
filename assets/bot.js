"use strict";
// The bot of a host: home entry, conversation, task, activity and schedule
// pages. Everything shown comes from the bot service on that host; buttons
// call the service directly and never go through a model.
const botSocket = (h) => (h.home || "") + "/.pi/agent/pi-bot/bot.sock";
const botCall = (h, method, params = {}) => call("coreRpc", { id: h.id, socket: botSocket(h), method, params });
// {host, stack: [{page, id}]}. It stays set while a partner's terminal is open, so leaving the terminal returns here.
let botView = null;
const botOpen = () => !!botView;
const botPage = () => botView?.stack.at(-1);
const testid = (html, id, data = {}) => html.replace(/^<(\w+) /, (_, tag) => "<" + tag + ' data-testid="' + id + '" ' +
  Object.entries(data).map(([key, value]) => "data-" + key + '="' + esc(value) + '" ').join(""));
const tbtn = (id, content, fn, cls = "", label = "", data) => testid(btn(content, fn, cls, label), id, data);
const botAvatar = (size = "") => '<span class="botAvatar ' + size + '" aria-hidden="true"><i></i></span>';

// What each state is called, and whether it waits for the user. Only those get the strong colour.
const botStates = {
  queued: ["排队", "idle"], running: ["进行中", "running"], reviewing: ["验收中", "running"],
  awaiting_user: ["等你选", "blocked"], awaiting_merge: ["等你合入", "blocked"],
  unconfirmed: ["未确认", "idle"], done: ["已完成", "done"], merged: ["已合入", "done"], stopped: ["已停下", "idle"],
};
const botLive = (t) => !["done", "merged", "stopped"].includes(t.status);
const botState = (t) => t.merging ? ["正在合入", "running"] : botStates[t.status] || [t.status, "idle"];
const botStatus = (t) => { const [name, tone] = botState(t); return '<span class="botStatus" style="color:' + color({ status: tone }) + '">' + name + "</span>"; };
const botDiff = (t) => t.diff.files ? '<span class="botDiff">' + diff({ diff: [t.diff.added, t.diff.removed] }) + "</span>" : "";
const botBranch = (t) => [t.project, t.branch].filter(Boolean).join(" • ");
const lastReport = (t) => t.reports.at(-1);
const botPending = (b) => [
  ...b.decisions.map((d) => ({ kind: "decision", id: d.id, at: d.createdAt, d })),
  ...b.tasks.filter((t) => t.status === "awaiting_merge").map((t) => ({ kind: "merge", id: t.id, at: lastReport(t)?.at || t.updatedAt, t })),
].sort((a, b) => a.at - b.at);
const taskOf = (b, id) => b.tasks.find((t) => t.id === id);
const botClock = (at) => {
  const d = new Date(at), today = new Date().toDateString() === d.toDateString();
  return today ? d.getHours() + ":" + String(d.getMinutes()).padStart(2, "0") : (d.getMonth() + 1) + "/" + d.getDate();
};

// ---- data ----
function noteBot(h, present) {
  if (!present) {
    // The socket is only missing for a moment while the service restarts.
    if (h.bot && ++h.bot.misses > 2 && botView?.host !== h) h.bot = null;
    return;
  }
  h.bot ??= { tasks: [], decisions: [], schedules: [], messages: [], forwards: [], sending: [], seq: -1, chat: -1, loaded: false };
  h.bot.misses = 0;
  followBot(h);
}
// One request at a time: read what changed, then wait on the host for the next change.
async function followBot(h) {
  const b = h.bot;
  if (!b || b.following || demo) return;
  b.following = true;
  try {
    while (h.bot === b && h.online && hosts.includes(h) && !document.hidden) {
      await readBot(h);
      await botCall(h, "events.wait", { since: b.seq, chat: b.chat });
    }
  } catch (e) {
    b.error = e.message || String(e);
    if (botView?.host === h) paintBot();
  } finally {
    b.following = false;
  }
}
async function readBot(h) {
  const b = h.bot, view = botView?.host === h ? botPage() : null;
  const page = view?.page === "chat" ? {} : view?.page === "task" ? { task: view.id } : null;
  const [overview, chat] = await Promise.all([botCall(h, "bot.overview"), page && botCall(h, "chat.list", page)]);
  Object.assign(b, overview, { error: "", loaded: true });
  if (chat) {
    if (page.task) b.taskChat = { id: page.task, ...chat };
    else {
      Object.assign(b, { messages: chat.messages, forwards: chat.forwards, busy: chat.busy });
      const known = new Set(chat.messages.map((m) => m.text));
      b.sending = b.sending.filter((m) => m.failed || !known.has(m.text));
    }
  }
  for (const task of b.tasks) if (task.status !== "awaiting_merge") delete botInputs["merge-" + task.id];
  if (botView?.host === h) paintBot();
  else if (activeView() === "tab" && tab === 0) refresh();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) for (const h of hosts) if (h.bot) followBot(h); });
/** Runs an action on the host, then shows its result without waiting for the next event. */
async function botAct(method, params) {
  const h = botView.host;
  const result = await botCall(h, method, params);
  await readBot(h).catch(() => {});
  return result;
}

// ---- navigation ----
function openBot(h, page = "chat", id) {
  if (current) stopDetail();
  dismiss();
  botView = { host: h, stack: page === "chat" ? [{ page }] : [{ page: "chat" }, { page, id }] };
  if (page === "task") botView.stack.shift();
  showBot();
}
function pushBot(page, id) {
  botView.stack.push({ page, id });
  showBot();
}
function showBot() {
  main.className = "";
  paintBot();
  readBot(botView.host).catch(() => {});
}
function botBack() {
  if (!botView) return false;
  botView.stack.pop();
  if (botView.stack.length) showBot();
  else { botView = null; main.className = ""; render(); }
  return true;
}
function closeBot() { botView = null; }
async function openBotNotification({ host, pane }) {
  const h = hosts.find((x) => x.id === host);
  if (!h) return toast("找不到这台主机");
  // A cold start can deliver the tap before the first poll found the bot.
  noteBot(h, true);
  openBot(h);
  botView.focus = pane;
}

// ---- keyed painting: cards keep their inputs and focus while other rows change ----
const botInputs = {};
function botReconcile(box, items) {
  const old = new Map([...box.children].map((el) => [el.dataset.key, el]));
  let next = box.firstElementChild;
  for (const { key, sig, html } of items) {
    let el = old.get(key);
    old.delete(key);
    if (!el || el.sig !== sig) {
      const fresh = document.createElement("div");
      fresh.dataset.key = key;
      mount(fresh, html());
      fresh.sig = sig;
      for (const input of fresh.querySelectorAll("[data-draft]")) {
        input.value = botInputs[input.dataset.draft] || "";
        input.oninput = () => { botInputs[input.dataset.draft] = input.value; };
      }
      const focused = el?.contains(document.activeElement) && document.activeElement.dataset.draft;
      if (el) { if (next === el) next = el.nextElementSibling; mount(el, ""); el.replaceWith(fresh); }
      el = fresh;
      if (focused) el.querySelector('[data-draft="' + focused + '"]')?.focus();
    }
    if (el === next) next = next.nextElementSibling;
    else box.insertBefore(el, next);
  }
  for (const el of old.values()) { mount(el, ""); el.remove(); }
}
const botItem = (key, data, html) => ({ key, sig: JSON.stringify(data), html });
const botDraftInput = (id, key, placeholder) => '<input data-testid="' + id + '" data-draft="' + key + '" placeholder="' + placeholder + '" enterkeyhint="send">';
const takeBotDraft = (key, empty) => {
  const text = (botInputs[key] || "").trim();
  if (!text) throw Error(empty);
  return text;
};

function paintBot() {
  if (current || !botView) return;
  const { host: h } = botView, view = botPage(), b = h.bot, name = view.page + (view.id ?? "");
  if (!b) { botView = null; return render(); }
  if (main.className !== "botPage" || main.dataset.bot !== name) {
    main.className = "botPage";
    main.dataset.bot = name;
    nav.hidden = true;
    mount(main, botPages[view.page].frame(h, view));
    main.scrollTop = 0;
    bindComposer(h, view);
  }
  botPages[view.page].paint(h, b, view);
  const note = $("#botNote");
  const text = !h.online ? "连接断开了，正在重连。电脑上的任务不受影响。" : b.error ? "bot 服务没有响应，正在重试。" : b.loaded && b.ready === false ? "bot 正在启动…" : "";
  if (note && note.textContent !== text) note.textContent = text;
  if (note) note.hidden = !text;
}
const backButton = () => testid(ib("chevron-left", back, "返回", "round"), "back");
const botListHTML = (cls = "") => '<p id="botNote" role="status" hidden></p><div id="botList" class="' + cls + '"></div>';

// ---- composer ----
const botComposers = {
  chat: ["bot-composer", "bot-send", "跟 Bot 说要做什么"],
  task: ["task-composer", "task-send", "直接给这个任务发消息"],
  schedule: ["schedule-composer", "schedule-send", "说一句就能新建定时"],
};
const botComposer = (page) => {
  const [input, send, hint] = botComposers[page];
  return '<div class="botComposer">' + ib("plus", attachToBot, "添加附件", "round") +
    '<textarea id="botDraft" data-testid="' + input + '" rows="1" placeholder="' + hint + '"></textarea>' +
    ib("mic", dictateToBot, "语音", "round") + tbtn(send, icon("arrow-up"), sendToBot, "round botGo", "发送") + "</div>";
};
function bindComposer(h, view) {
  const d = $("#botDraft");
  if (!d) return;
  const key = "say-" + h.id + "-" + view.page + (view.id ?? "");
  d.value = botInputs[key] || "";
  d.oninput = () => {
    botInputs[key] = d.value;
    d.style.height = "24px";
    d.style.height = Math.min(120, d.scrollHeight) + "px";
    d.closest(".botComposer").classList.toggle("nonempty", !!d.value.trim());
  };
  d.oninput();
}
function addToDraft(text) {
  const d = $("#botDraft");
  if (!d || !text) return;
  d.setRangeText(text, d.selectionStart, d.selectionEnd, "end");
  d.oninput();
  d.focus();
}
async function dictateToBot() {
  if (!await voiceConsent()) return;
  if (!window.Android) return toast("需要 Android 语音服务");
  addToDraft(await call("speech"));
}
const botUploads = new Set();
const paneUpload = window.uploadEvent;
window.uploadEvent = (token, event) => {
  if (!botUploads.has(token)) return paneUpload(token, event);
  if (event.path || event.error) botUploads.delete(token);
  if (event.path) { addToDraft(event.path + " "); toast("附件已上传"); }
  if (event.error) toast("上传失败：" + event.error);
};
function attachToBot() {
  const pick = (op) => async () => {
    const { host } = botView;
    dismiss();
    const files = await call(op, { id: host.id });
    for (const file of Array.isArray(files) ? files : []) botUploads.add(file.token);
    if (files?.length) toast("正在上传…");
  };
  sheet("添加附件", card(cell("camera", "拍照", pick("camera")) + cell("image", "从相册选择", pick("photos"), arrow, "图片与视频") +
    cell("paperclip", "上传文件", pick("upload"), arrow, "SFTP · 最多 64 MiB")));
}
async function sendToBot() {
  const d = $("#botDraft"), text = d.value.trim(), h = botView.host, view = botPage();
  if (!text) return;
  d.value = "";
  d.oninput();
  // The key stays the same on every retry, so the host accepts the message once.
  const message = { key: uid(), text, at: Date.now() };
  if (view.page === "task") {
    try { await botAct("task.message", { id: view.id, text, key: message.key }); }
    catch (e) { if (!d.value) { d.value = text; d.oninput(); } throw e; }
    return toast("已送到负责这个任务的对话");
  }
  h.bot.sending.push(message);
  if (view.page === "schedule") { botView.stack = [{ page: "chat" }]; showBot(); } else paintBot();
  botToBottom(true);
  await deliverToBot(h, message);
}
async function deliverToBot(h, message) {
  message.failed = false;
  paintBot();
  try { await botCall(h, "chat.send", { text: message.text, key: message.key }); readBot(h).catch(() => {}); }
  catch { message.failed = true; paintBot(); }
}

// ---- cards ----
const botTick = (text) => '<div class="botTick">' + icon("check") + "<span>" + esc(text) + "</span></div>";
const linkRow = (html, fn, label) => btn('<span class="grow">' + html + "</span>" + icon("chevron-right"), fn, "botLink", label);
const botFiles = (t) => t.diff.files + " 个文件 " + diff({ diff: [t.diff.added, t.diff.removed] });
const checkLine = (t) => t.check?.ok ? "检查通过：" + t.check.command : "";
const reviewLine = (t) => t.finalReview ? "总审通过" : t.review ? "审查做过了" + (t.review.summary ? "：" + t.review.summary : "") : "";
const ownDecisions = (t) => t.decisions.filter((d) => d.by === "bot");

function mergeCard(t) {
  const key = "merge-" + t.id, mine = ownDecisions(t).filter((d) => d.status === "answered").length;
  return '<section class="botCard" data-testid="card-merge" data-task-id="' + t.id + '"><h2>' + esc(t.title) + "</h2>" +
    '<p class="botSummary selectable">' + esc(lastReport(t)?.summary || "") + "</p>" +
    [checkLine(t), reviewLine(t)].filter(Boolean).map(botTick).join("") +
    (t.notice ? '<p class="botNotice">' + esc(t.notice) + "</p>" : "") +
    '<div class="botLinks">' + (mine ? linkRow("替你定了 " + mine + " 件事", () => pushBot("task", t.id)) : "") +
    linkRow(botFiles(t), () => pushBot("diff", t.id), "看改动") + "</div>" +
    tbtn("merge-confirm", t.merging ? "正在合入…" : "合入 " + esc(t.base), () => botAct("task.merge", { id: t.id }), "botPrimary" + (t.merging ? " busy" : "")) +
    '<div class="botReply">' + botDraftInput("sendback-text", key, "哪里不对，告诉它") +
    tbtn("sendback-send", "退回", async () => {
      await botAct("task.sendBack", { id: t.id, reason: takeBotDraft(key, "先写哪里不对") });
      delete botInputs[key];
      toast("已退回，伙伴接着改");
    }, "botSecondary") + "</div></section>";
}
function choiceCard(d, t) {
  const key = "choice-" + d.id;
  let always = false;
  const answer = (params) => botAct("decision.answer", { id: d.id, ...params, ...(always ? { always } : {}) });
  return '<section class="botCard" data-testid="card-choice" data-decision-id="' + d.id + '">' +
    (t ? '<div class="botAbout">' + esc(t.title) + "</div>" : "") + '<h2 class="selectable">' + esc(d.question) + "</h2>" +
    d.options.map((o) => tbtn("choice-option", '<span class="grow"><b>' + esc(o.label) + "</b>" +
      (o.detail ? "<small>" + esc(o.detail) + "</small>" : "") + "</span>" + (o.id === d.recommended ? "<em>Bot 建议</em>" : ""),
      () => answer({ option: o.id }), "botOption" + (o.id === d.recommended ? " suggested" : ""), "", { "option-id": o.id })).join("") +
    (d.reason ? '<p class="botReason">' + (d.system ? "" : "理由：") + esc(d.reason) + "</p>" : "") +
    (d.system ? "" : botToggle("choice-always", "以后这种都按我选的来", () => always, (on) => { always = on; })) +
    (d.system ? "" : '<div class="botReply">' + botDraftInput("choice-text", key, "都不对，我来说") +
      tbtn("choice-send", "发送", () => answer({ text: takeBotDraft(key, "先写你的决定") }), "botSecondary") + "</div>") + "</section>";
}
function confirmCard(d, t) {
  const [question, ...command] = d.question.split("\n");
  return '<section class="botCard" data-testid="card-confirm" data-decision-id="' + d.id + '">' +
    (t ? '<div class="botAbout">' + esc(t.title) + "</div>" : "") + "<h2>" + esc(question) + "</h2>" +
    '<pre class="selectable">' + esc(command.join("\n")) + "</pre>" + '<p class="botReason">' + esc(d.reason) + "</p>" +
    '<div class="botPair">' + tbtn("confirm-deny", "不允许", () => botAct("decision.answer", { id: d.id, option: "deny" }), "botSecondary") +
    tbtn("confirm-allow", "允许这一次", () => botAct("decision.answer", { id: d.id, option: "allow" }), "botPrimary") + "</div></section>";
}
/** A switch. `get` reads the current value, `set` changes it and may be async. */
function botToggle(id, text, get, set, sub = "") {
  const label = '<span class="grow">' + text + (sub ? "<small>" + sub + "</small>" : "") + "</span>";
  return tbtn(id, label + '<i class="botSwitch"></i>', async () => {
    const el = document.activeElement?.closest?.('[role="switch"]');
    await set(!get());
    el?.setAttribute("aria-checked", String(get()));
  }, "botToggle").replace("<button ", '<button role="switch" aria-checked="' + get() + '" ');
}
document.addEventListener("click", (e) => e.target.closest?.('[role="switch"]')?.focus({ preventScroll: true }), true);
const pendingItem = (b, p) => p.kind === "merge" ? botItem("merge-" + p.id, p.t, () => mergeCard(p.t))
  : botItem("decision-" + p.id, [p.d, taskOf(b, p.d.taskId)?.title], () => (p.d.kind === "confirm" ? confirmCard : choiceCard)(p.d, taskOf(b, p.d.taskId)));

// ---- conversation ----
const botSaid = (m) => m.role === "user" ? '<div class="botSaid selectable">' + esc(m.text) + "</div>"
  : m.error ? '<p class="botNotice">模型报错：' + esc(m.error) + "</p>" : '<div class="botText selectable">' + formatChat(m.text) + "</div>";
const botOutcome = { merged: "已合入 ", stopped: "已停下，分支保留" };
function chatItems(b) {
  const rows = [
    ...b.messages.map((m) => ({ at: m.at, row: botItem("m-" + m.id, m, () => botSaid(m)) })),
    ...b.forwards.map((f) => ({ at: f.at, row: botItem("f-" + f.at, f, () => tbtn("bot-forwarded", icon("arrow-right") + "已转给「" + esc(f.title) + "」", () => pushBot("task", f.taskId), "botEvent")) })),
    ...b.tasks.filter((t) => botOutcome[t.status]).map((t) => ({ at: t.updatedAt, row: botItem("o-" + t.id, [t.title, t.status], () =>
      btn(icon(t.status === "merged" ? "check" : "power") + "「" + esc(t.title) + "」" + botOutcome[t.status] + (t.status === "merged" ? esc(t.base) : ""), () => pushBot("task", t.id), "botEvent")) })),
  ].sort((x, y) => x.at - y.at).map((x) => x.row);
  // Whatever waits for the user stays last, next to the thumb.
  return [...rows, ...botPending(b).map((p) => pendingItem(b, p)),
    ...b.sending.map((m) => botItem("s-" + m.key, [m.text, m.failed], () => '<div class="botSaid sending">' + esc(m.text) + "</div>" +
      (m.failed ? btn("没发出去，点这里重试", () => deliverToBot(botView.host, m), "botRetry") : ""))),
    ...(b.busy ? [botItem("busy", 1, () => '<div class="botTyping" aria-label="Bot 正在处理"><i></i><i></i><i></i></div>')] : [])];
}
function botToBottom(force) {
  const box = $("#botList");
  if (!box || !force && box.stick === false) return;
  // A card taller than the screen starts at its title: the result comes first.
  const last = box.lastElementChild, tall = last?.querySelector(".botCard") && last.offsetHeight > box.clientHeight - 24;
  if (tall && box.tallCard === last.dataset.key) return;
  box.tallCard = tall ? last.dataset.key : "";
  box.scrollTop = tall ? last.offsetTop - box.offsetTop - 6 : box.scrollHeight;
}
function stopAllSheet() {
  const h = botView.host, live = h.bot.tasks.filter(botLive);
  sheet("全部停下？", "<p>" + live.length + " 个任务会马上停下：" + live.map((t) => "「" + esc(t.title) + "」").join("") + "。分支都会保留。</p>" +
    tbtn("stop-all-confirm", "全部停下", async () => {
      await botAct("task.stop", { all: true });
      dismiss();
      toast("都停下了");
    }, "primary danger") + btn("取消", dismiss, "plain"));
}
const botPages = {
  chat: {
    frame: () => '<header class="botTop">' + backButton() + '<div class="botWho">' + botAvatar() + "<b>Bot</b></div>" +
      testid(ib("clock", () => pushBot("activity"), "Bot 的动态", "round"), "bot-activity-open") + "</header>" +
      '<div id="botBar" hidden></div>' + botListHTML("botChat").replace("<div ", '<div data-testid="bot-chat" ') + botComposer("chat"),
    paint(h, b) {
      const box = $("#botList"), live = b.tasks.filter(botLive), bar = $("#botBar");
      box.onscroll ??= () => { box.stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60; };
      const count = live.length + "";
      bar.hidden = !live.length;
      if (bar.dataset.count !== count) {
        bar.dataset.count = count;
        mount(bar, "<span>" + live.length + " 个任务没结束</span>" + tbtn("bot-stop-all", "全部停下", stopAllSheet));
      }
      const items = chatItems(b);
      if (!items.length && b.loaded) items.push(botItem("empty", 1, () => empty("sparkles", "说一句话就能派活", "Bot 会找到项目、启动伙伴、盯进度，需要你定的事会出现在这里。")));
      botReconcile(box, items);
      if (botView.focus && b.loaded) {
        const card = [...box.children].find((el) => el.dataset.key === botView.focus);
        if (card || ++botView.focusTries > 3) { botView.focus = ""; box.stick = false; card?.scrollIntoView({ block: "center" }); return; }
        botView.focusTries ??= 0;
      }
      botToBottom();
    },
  },
  task: {
    frame: (h, { id }) => '<header class="botTop task">' + backButton() + '<div id="botTitle" class="grow clip"></div>' +
      tbtn("task-terminal", "进终端", () => openBotTerminal(h, id), "botPill") + "</header>" +
      botListHTML("botTask").replace("<div ", '<div data-testid="task-page" data-task-id="' + id + '" ') + '<div id="botAsk"></div>' + botComposer("task"),
    paint(h, b, { id }) {
      const t = taskOf(b, id);
      if (!t) return b.loaded ? mount($("#botList"), empty("circle-help", "找不到这个任务", "它可能在另一台主机上。")) : undefined;
      const title = "<b>" + esc(t.title) + "</b><small>" + esc(botBranch(t)) + "</small>";
      if ($("#botTitle").innerHTML !== title) $("#botTitle").innerHTML = title;
      main.querySelector('[data-testid="task-terminal"]').hidden = !botLive(t) || (t.status === "queued" && !t.partnerSession);
      const report = lastReport(t), mine = ownDecisions(t), talk = b.taskChat?.id === id ? b.taskChat.messages : [];
      const step = t.steps.find((s) => s.status === "running"), passed = t.steps.filter((s) => s.status === "passed").length;
      const progress = t.finalReview ? "全部 " + t.steps.length + " 步做完了" : step ? "第 " + step.index + " 步，共 " + t.steps.length + " 步" : "完成 " + passed + " 步，共 " + t.steps.length + " 步";
      botReconcile($("#botList"), [
        botItem("goal", t.goal, () => '<div class="botFrom">' + botAvatar("small") + '由 Bot 发出</div><div class="botSaid goal selectable">' + esc(t.goal) + "</div>"),
        botItem("result", [report, t.status, t.notice, t.merging], () => '<div class="botText selectable"><p>' + botStatus(t) + "</p>" +
          (report ? formatChat(report.summary) : "<p>伙伴还没有汇报。</p>") + (t.notice ? '<p class="botNotice">' + esc(t.notice) + "</p>" : "") + "</div>"),
        ...(t.steps.length ? [botItem("steps", [t.steps, progress], () => '<section class="botPanel" data-testid="task-steps"><h3>' + progress + "</h3>" +
          t.steps.map((s) => '<div class="botStep ' + s.status + '"><i>' + (s.status === "passed" ? icon("check") : s.index) + '</i><span class="grow">' + esc(s.text) +
            (s.result ? "<small>" + esc(s.result) + "</small>" : "") + "</span></div>").join("") + "</section>")] : []),
        ...(mine.length ? [botItem("mine", mine, () => '<section class="botPanel"><h3>Bot 替你定的</h3>' + mine.map((d) => '<div class="botMine"><span class="grow">' +
          esc(d.answer && d.answer !== d.question ? d.question + " → " + d.answerLabel : d.question) + (d.reason ? "<small>" + esc(d.reason) + "</small>" : "") + "</span>" +
          (d.status === "overturned" ? "<em>已推翻</em>" : botLive(t) ? tbtn("task-overturn", "推翻", () => overturnSheet(d), "blue", "推翻：" + d.question, { "decision-id": d.id }) : "") + "</div>").join("") + "</section>")] : []),
        ...(t.review || t.finalReview && report ? [botItem("review", [t.review, t.finalReview, report?.summary], () => '<section class="botPanel"><h3>' + (t.finalReview ? "总审" : "审查做过了") + '</h3><p class="selectable">' +
          esc(t.finalReview ? report.summary : t.review.summary || "另一个 Agent 看过这次改动。") + "</p></section>")] : []),
        ...(t.branch ? [botItem("files", t.diff, () => '<section class="botPanel">' + tbtn("task-diff", '<span class="grow">' + (t.diff.files ? botFiles(t) : "还没有改动") + '</span><span class="blue">看改动</span>' + icon("chevron-right"), () => pushBot("diff", id), "botLink") + "</section>")] : []),
        ...talk.map((m) => botItem("m-" + m.id, m, () => botSaid(m))),
        ...(talk.length ? [] : t.messages.map((m) => botItem("u-" + m.at, m, () => '<div class="botSaid selectable">' + esc(m.text) + "</div>"))),
      ]);
      const waits = t.status === "awaiting_merge" ? "等你合入 " + t.base : t.status === "awaiting_user" ? "等你选" : "", ask = $("#botAsk");
      if (ask.dataset.text !== waits) {
        ask.dataset.text = waits;
        mount(ask, waits ? btn('<span class="grow">' + esc(waits) + "</span>去决定" + icon("chevron-right"), () => {
          const d = h.bot.decisions.find((x) => x.taskId === id);
          botView.stack = [{ page: "chat" }];
          botView.focus = d ? "decision-" + d.id : "merge-" + id;
          showBot();
        }, "botAsk") : "");
      }
      $(".botComposer").hidden = !botLive(t);
    },
  },
  diff: {
    frame: (h, { id }) => '<header class="botTop task">' + backButton() + '<div class="grow clip"><b>改动</b><small>' + esc(taskOf(h.bot, id)?.title || "") + "</small></div></header>" +
      botListHTML("botDiffs").replace("<div ", '<div data-testid="task-diff-view" '),
    paint(h, b, view) {
      if (view.asked) return;
      view.asked = true;
      const box = $("#botList");
      mount(box, '<p class="sub">正在读取…</p>');
      botCall(h, "task.diff", { id: view.id }).then(({ diff: text, truncated }) => {
        if (box.isConnected) mount(box, diffHTML(text) + (truncated ? '<p class="sub">改动太大，只显示前 1 MB。进终端看全部。</p>' : ""));
      }, (e) => { if (box.isConnected) mount(box, empty("circle-help", "读不到改动", e.message, btn("重试", () => { view.asked = false; paintBot(); }, "blue"))); });
    },
  },
  activity: {
    frame: () => '<header class="botTop activity">' + backButton() + '<div class="botWho">' + botAvatar("large") + "<h1>Bot 的动态</h1></div>" +
      testid(ib("clock", () => pushBot("schedule"), "定时", "round"), "schedule-open") + "</header>" + botListHTML("botActivity").replace("<div ", '<div data-testid="bot-activity" '),
    paint(h, b) {
      const row = (title, sub, right, fn) => btn('<span class="grow clip"><b class="clip">' + title + '</b><small class="clip">' + sub + "</small></span>" + right + icon("chevron-right"), fn, "botRow");
      const doing = (t) => t.steps.find((s) => s.status === "running")?.text;
      const about = (t) => b.decisions.find((d) => d.taskId === t.id)?.question.split("\n")[0] || t.notice || (t.status === "running" && doing(t)) || lastReport(t)?.summary || t.goal;
      const items = [
        ...b.tasks.map((t) => botItem("t-" + t.id, [t.title, about(t), botState(t)], () => row(esc(t.title), esc(about(t)), botStatus(t), () => pushBot("task", t.id)))),
        ...b.schedules.map((s) => botItem("s-" + s.id, s, () => row(esc(s.title) + icon("clock"), esc(s.last ? s.last.time + "，" + s.last.summary : "还没跑过"),
          '<span class="sub">' + (s.enabled ? esc(s.when.split(" ")[0]) : "已关") + "</span>", () => pushBot("schedule")))),
      ];
      botReconcile($("#botList"), items.length || !b.loaded ? items : [botItem("empty", 1, () => empty("sparkles", "还没有任务", "回到对话里，说一句话就能派活。"))]);
    },
  },
  schedule: {
    frame: () => '<header class="botTop task">' + backButton() + '<h1 class="grow">定时</h1></header>' + botListHTML("botSchedules").replace("<div ", '<div data-testid="schedule-page" ') + botComposer("schedule"),
    paint(h, b) {
      const items = b.schedules.map((s) => botItem("s-" + s.id, s, () => '<section class="botPanel" data-testid="schedule-row" data-schedule-id="' + s.id + '">' +
        botToggle("schedule-toggle", "<b>" + esc(s.title) + "</b>", () => s.enabled, async (on) => { s.enabled = (await botCall(h, "schedule.toggle", { id: s.id, enabled: on })).schedule.enabled; },
          esc(s.when) + (s.project ? " · " + esc(s.project) : "")) +
        '<div class="botLast" data-testid="schedule-last">' + (s.last ? esc(s.last.time) + "，" + esc(s.last.summary) : "还没跑过") +
        "<small>" + (s.enabled ? "下次：" + esc(s.nextTime) : "已关，不会再跑") + "</small></div></section>"));
      botReconcile($("#botList"), [...items, botItem("note", !items.length, () => items.length ? '<p class="sub">电脑关机时错过的，开机后补跑一次。</p>'
        : empty("clock", "还没有定时", "例如说：每天 9:00 看一下 CI，红了告诉我。"))]);
    },
  },
};
function overturnSheet(d) {
  sheet("推翻这个决定", "<p>" + esc(d.question) + '</p><label class="field">改成什么<textarea id="overturnText" data-testid="overturn-text" rows="3" placeholder="写清楚要怎么做"></textarea></label>' +
    tbtn("overturn-send", "推翻，让伙伴重做", async () => {
      const text = $("#overturnText").value.trim();
      if (!text) throw Error("先写改成什么");
      await botAct("decision.overturn", { id: d.id, text });
      dismiss();
      toast("已推翻，伙伴接着改");
    }, "primary") + btn("取消", dismiss, "plain"));
}
function diffHTML(text) {
  if (!text.trim()) return empty("files", "还没有改动", "伙伴提交后会显示在这里。");
  return text.split(/^(?=diff --git )/m).filter(Boolean).map((part) => {
    const lines = part.trimEnd().split("\n"), at = lines.findIndex((l) => l.startsWith("@@"));
    const name = (lines.find((l) => l.startsWith("+++ b/"))?.slice(6)) || lines[0].replace(/^diff --git a\/.* b\//, "");
    const body = at < 0 ? '<span class="sub">' + (lines.some((l) => l.startsWith("deleted")) ? "已删除" : "没有可显示的文字改动") + "</span>"
      : lines.slice(at).map((l) => '<span class="' + (l[0] === "+" ? "add" : l[0] === "-" ? "del" : l[0] === "@" ? "hunk" : "") + '">' + (esc(l) || " ") + "</span>").join("");
    return '<section class="botPanel"><h3 class="selectable">' + esc(name) + '</h3><pre class="selectable">' + body + "</pre></section>";
  }).join("");
}

// ---- a partner's terminal: the same SSH connection, the bot's own Herdr session ----
async function botPanes(h) {
  h.botHost ??= Object.create(h, { parent: { value: h }, items: { value: [], writable: true }, socket: { value: "", writable: true } });
  h.botHost.socket = h.home + "/.config/herdr/sessions/" + h.bot.herdrSession + "/herdr.sock";
  h.botHost.items = fromSnapshot(h.botHost, (await rpc(h.botHost, "session.snapshot")).snapshot);
  for (const pane of h.botHost.items) pane.name = h.bot.tasks.find((t) => t.paneId === pane.id)?.title || pane.name;
  return h.botHost.items;
}
async function openBotTerminal(h, id) {
  let task = taskOf(h.bot, id);
  if (!task.paneId) { toast("正在打开终端…"); task = (await botCall(h, "task.open", { id })).task; toast(""); }
  const pane = (await botPanes(h)).find((p) => p.id === task.paneId);
  if (!pane) throw Error("终端已经关了，请再试一次");
  if (botView?.host === h && botPage()?.id === id) openPane(pane, "terminal");
}
setInterval(() => { if (current?.host.parent && current.host.online && !document.hidden) botPanes(current.host.parent).catch(() => {}); }, 6000);

// ---- home ----
function botHome() {
  const owners = hosts.filter((h) => h.online && h.bot && hostVisible(h));
  if (!owners.length) return "";
  let rows = "";
  const entries = owners.map((h) => {
    const b = h.bot, waits = botPending(b), first = waits.at(-1);
    const line = first ? (first.kind === "merge" ? first.t.title + "做好了，等你合入" : first.d.question.split("\n")[0]) : b.last?.text?.split("\n")[0] || (b.loaded ? "说一句话就能派活" : "正在读取…");
    const at = first?.at || b.last?.at;
    for (const t of b.tasks.filter(botLive)) rows += tbtn("bot-task-row", mark({ kind: "pi", status: botState(t)[1] }) +
      '<span class="grow clip agentText"><span class="agentHead"><b class="clip">' + esc(t.title) + "</b>" + botStatus(t) + '</span><span class="agentDetail"><small class="clip">' +
      esc(botBranch(t)) + "</small>" + botDiff(t) + "</span></span>", () => openBot(h, "task", t.id), "row", t.title + " " + botState(t)[0], { "task-id": t.id, status: t.status });
    return tbtn("bot-entry", botAvatar() + '<span class="grow clip"><b>Bot' + (owners.length > 1 ? " · " + esc(h.name) : "") + '</b><small class="clip">' + esc(line) + "</small></span>" +
      '<span class="botEnd"><small>' + (at ? botClock(at) : "") + "</small>" + (waits.length ? '<em data-testid="bot-badge" aria-label="' + waits.length + ' 件事等你处理">' + waits.length + "</em>" : "") + "</span>",
      () => openBot(h), "botEntry", "Bot");
  }).join("");
  return entries + (rows && '<h3 class="botSection">Bot 派的任务</h3>' + rows);
}
