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
const botAvatar = (size = "", mood = "idle", host = "") => '<span class="botAvatar ' + size + '" data-mood="' + mood + '" data-face="' + esc(host) + '" aria-hidden="true"><i><u></u></i><i><u></u></i></span>';

// What each state is called, and whether it waits for the user. Only those get the strong colour.
const botStates = {
  queued: ["排队", "idle"], running: ["进行中", "running"], reviewing: ["验收中", "running"],
  awaiting_user: ["等你选", "blocked"], awaiting_merge: ["等你合入", "blocked"],
  unconfirmed: ["未确认", "idle"], done: ["已完成", "done"], merged: ["已合入", "done"], stopped: ["已停下", "idle"],
};
const botLive = (t) => !["done", "merged", "stopped"].includes(t.status);
const botState = (t) => t.merging ? ["正在合入", "running"] : t.decided ? ["处理中", "running"] : botStates[t.status] || [t.status, "idle"];
const botStatus = (t) => { const [name, tone] = botState(t); return '<span class="botStatus" style="color:' + (tone === "blocked" ? "var(--bot-amber)" : tone === "done" ? "var(--bot-done, var(--st-green))" : "var(--muted)") + '">' + name + "</span>"; };
const botDiff = (t) => t.diff.files ? '<span class="botDiff">' + diff({ diff: [t.diff.added, t.diff.removed] }) + "</span>" : "";
const botBranch = (t) => [t.project, t.branch].filter(Boolean).join(" • ");
const lastReport = (t) => t.reports.at(-1);
const botPending = (b) => [
  ...b.decisions.map((d) => ({ kind: "decision", id: d.id, at: d.createdAt, d })),
  ...b.tasks.filter((t) => t.status === "awaiting_merge").map((t) => ({ kind: "merge", id: t.id, at: lastReport(t)?.at || t.updatedAt, t })),
].sort((a, b) => a.at - b.at);
// A merge that is under way keeps its card but needs nobody.
const botWaits = (b) => botPending(b).filter((p) => !p.t?.merging);
const taskOf = (b, id) => b.tasks.find((t) => t.id === id);
const botClock = (at) => {
  const d = new Date(at), today = new Date().toDateString() === d.toDateString();
  return today ? d.getHours() + ":" + String(d.getMinutes()).padStart(2, "0") : (d.getMonth() + 1) + "/" + d.getDate();
};


// ---- the face: what it does says what the bot does ----
const botCalm = matchMedia("(prefers-reduced-motion:reduce)"), botMoves = () => !botCalm.matches;
botCalm.addEventListener("change", () => { if (botCalm.matches && botOpen()) for (const move of main.getAnimations({ subtree: true })) if (!(move instanceof CSSAnimation)) move.finish(); });
const botEase = "cubic-bezier(.22,1,.36,1)";
function botMood(h) {
  const b = h.bot;
  if (!h.online || b.error) return "off";
  if (b.react) return b.react;
  if (b.busy || b.sending.some((m) => !m.failed)) return "thinking";
  if (botView?.host === h && $(".botComposer.nonempty")) return "listen";
  if (botWaits(b).length) return "look";
  return b.tasks.some((t) => botState(t)[1] === "running") ? "working" : "idle";
}
/** A short reaction; afterwards the face shows the state again. */
function botReact(h, mood, ms) {
  const b = h.bot;
  clearTimeout(b.reacting);
  b.react = mood;
  b.reacting = setTimeout(() => { b.react = ""; paintFace(h); }, ms);
  paintFace(h);
}
/** Every face of this host's bot that is on screen: home, page header, empty conversation. */
function paintFace(h) {
  if (!h.bot) return;
  const mood = botMood(h);
  for (const face of main.querySelectorAll('.botAvatar[data-face="' + CSS.escape(h.id) + '"]')) if (face.dataset.mood !== mood) turnFace(face, mood);
}
function turnFace(face, mood) {
  face.dataset.mood = mood;
  delete face.dataset.look;
  if (!botMoves()) return;
  if (mood === "sent") face.animate([{}, { transform: "translateY(-9%)" }, {}], { duration: 300, easing: "ease-in-out" });
  if (mood === "happy") face.animate([{}, { transform: "translateY(-10%) scale(1.09)" }, {}], { duration: 440, easing: "ease-in-out" });
}
// Partners look grey, and amber while they wait for the user. Their eyes tell the rest.
const partnerFace = (t, size = "") => {
  const tone = botState(t)[1];
  return botAvatar("partner " + size + (tone === "blocked" ? " waits" : ""), { blocked: "look", running: "working", done: "happy" }[tone] || "sleep");
};
// Blinks and glances. Timed here, not as endless CSS animations, so that a resting face costs no frames.
setInterval(() => {
  if (document.hidden || !botMoves()) return;
  for (const face of document.querySelectorAll('.botAvatar:is([data-mood="idle"],[data-mood="look"],[data-mood="listen"],[data-mood="working"])')) {
    const dice = Math.random(), works = face.dataset.mood === "working";
    if (dice < .22) for (const eye of face.querySelectorAll("u")) eye.animate([{}, { transform: "scaleY(.08)" }, {}], { duration: 190, easing: "ease-in-out" });
    else if (works) face.dataset.look = (+(face.dataset.look || 0) + 1 + Math.floor(Math.random() * 2)) % 3;
    else if (dice < .32) face.dataset.look = Math.floor(Math.random() * 3);
    else if (dice > .8) delete face.dataset.look;
  }
}, 900);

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
/** One read at a time, so an older answer never replaces a newer one. Whoever asks meanwhile shares the next read. */
function readBot(h) {
  const b = h.bot;
  if (b.reading) return b.nextRead ??= b.reading.catch(() => {}).then(() => { b.nextRead = null; if (h.bot === b) return readBot(h); });
  return b.reading = readBotOnce(h, b).finally(() => { b.reading = null; });
}
async function readBotOnce(h, b) {
  const view = botView?.host === h ? botPage() : null;
  const page = view?.page === "chat" ? {} : view?.page === "task" ? { task: view.id } : null;
  let failed;
  const [overview, chat] = await Promise.all([botCall(h, "bot.overview"), page && botCall(h, "chat.list", page).catch((e) => { failed = e; })]);
  if (h.bot !== b) return;
  // The user has answered and the computer is still at it: nothing waits here any more.
  for (const t of overview.tasks) t.decided = t.status === "awaiting_user" && !overview.decisions.some((d) => d.taskId === t.id);
  const finished = b.loaded && overview.tasks.some((t) => botStates[t.status]?.[1] === "done" && botLive(taskOf(b, t.id) || t));
  Object.assign(b, overview, { error: "", loaded: true });
  if (chat) {
    if (page.task) b.taskChat = { id: page.task, ...chat };
    else {
      Object.assign(b, { messages: chat.messages, forwards: chat.forwards, busy: chat.busy, chatLoaded: true });
      b.sending = b.sending.filter((m) => m.failed || saidTimes(b, m.text) <= m.before);
    }
  }
  const open = new Set(b.tasks.filter((t) => t.status === "awaiting_merge").map((t) => mergeKey(h, t)));
  for (const key of Object.keys(botInputs)) if (key.startsWith(h.id + "-merge-") && !open.has(key)) delete botInputs[key];
  if (finished) botReact(h, "happy", 1900);
  if (botView?.host === h) paintBot();
  else if (activeView() === "tab" && tab === 0) refresh();
  if (failed) throw failed;
}
/** How often the user has said this, so that a message on its way is told from an earlier one with the same words. */
const saidTimes = (b, text) => b.messages.filter((m) => m.role === "user" && m.text === text).length;
// What the user writes about a report is not used for the next one.
const mergeKey = (h, t) => h.id + "-merge-" + t.id + "-" + (lastReport(t)?.id ?? 0);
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
  showBot(1);
}
function showBot(from = 0) {
  toast(""); // it was about the page before
  main.className = "";
  paintBot();
  if (from && botMoves()) $("#botList")?.animate([{ opacity: 0, transform: "translateX(" + from * 24 + "px)" }, {}], { duration: 240, easing: botEase });
  readBot(botView.host).catch(() => {});
}
function botBack() {
  if (!botView) return false;
  botView.stack.pop();
  if (botView.stack.length) showBot(-1);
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
  const old = new Map(botRows(box).map((el) => [el.dataset.key, el])), keys = new Set(items.map((x) => x.key));
  for (const el of [...box.children]) if (el.leaving && keys.has(el.dataset.key)) el.gone();
  // Only what arrives while the user looks moves. A message that was just sent already did.
  const moves = box.settled && botMoves();
  const arrived = [];
  // First let go of what is gone, so that no other row moves and no input loses its focus.
  for (const [key, el] of old) if (!keys.has(key)) botLeave(el, moves);
  const skip = (el) => { while (el?.leaving) el = el.nextElementSibling; return el; };
  let next = skip(box.firstElementChild);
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
      const typing = el?.contains(document.activeElement) && document.activeElement.dataset.draft ? document.activeElement : null;
      const focused = typing?.dataset.draft, caret = [typing?.selectionStart, typing?.selectionEnd];
      if (el) { if (next === el) next = fresh; mount(el, ""); el.replaceWith(fresh); }
      else if (!fresh.querySelector(".botSaid:not(.sending),.botTime")) arrived.push(fresh);
      el = fresh;
      const again = focused && el.querySelector('[data-draft="' + CSS.escape(focused) + '"]');
      if (again) { again.focus({ preventScroll: true }); again.setSelectionRange(...caret); }
    }
    if (el === next) next = skip(next.nextElementSibling);
    else box.insertBefore(el, next);
  }
  // One or two new rows rise in. More than that is history or a reconnect: show it at once. Rows are visible and usable from the start.
  if (moves && arrived.length < 4) for (const el of arrived) {
    el.className = "botNew";
    el.animate([{ opacity: .35, transform: "translateY(14px)" }, {}], { duration: 380, easing: botEase });
  }
}
/** Removes a row. A card that is dealt with folds away where it stands; it is out of use at once. */
function botLeave(el, moves) {
  el.gone = () => { mount(el, ""); el.remove(); };
  // WebView before 102 has no inert: without it a folding card could still be used.
  if (!moves || !el.querySelector(".botCard") || !("inert" in HTMLElement.prototype)) return el.gone();
  el.leaving = el.inert = true;
  for (const b of el.querySelectorAll("[data-action]")) { actions.delete(+b.dataset.action); delete b.dataset.action; }
  el.style.overflow = "hidden";
  const box = el.parentElement, done = () => { if (!el.isConnected) return; el.gone(); if (box.stick !== false && box.id === "botList") botToBottom(); };
  el.animate([{ height: el.offsetHeight + "px" }, { height: 0, marginBottom: 0, opacity: 0, transform: "scale(.96)" }], { duration: 260, easing: botEase, fill: "forwards" }).finished.then(done, done);
}
const botRows = (box) => [...box.children].filter((el) => !el.leaving);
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
    bindComposer(h);
  }
  botPages[view.page].paint(h, b, view);
  // What the first complete read brings is not news.
  if (b.loaded && $("#botList") && (view.page === "chat" ? b.chatLoaded : view.page !== "task" || b.taskChat?.id === view.id)) $("#botList").settled = true;
  paintFace(h);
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
const sayKey = () => "say-" + botView.host.id + "-" + botPage().page + (botPage().id ?? "");
function bindComposer(h) {
  const d = $("#botDraft");
  if (!d) return;
  const key = d.dataset.key = sayKey();
  d.value = botInputs[key] || "";
  d.oninput = () => {
    botInputs[key] = d.value;
    d.style.height = "24px";
    d.style.height = Math.min(120, d.scrollHeight) + "px";
    d.closest(".botComposer").classList.toggle("nonempty", !!d.value.trim());
    if (h.bot) paintFace(h);
  };
  d.oninput();
}
/** Speech and uploads finish later: the text goes where it was started, also when another page is open by then. */
function addToDraft(text, key) {
  const d = $("#botDraft");
  if (!text) return;
  if (d?.dataset.key !== key) { botInputs[key] = (botInputs[key] || "") + text; return; }
  d.setRangeText(text, d.selectionStart, d.selectionEnd, "end");
  d.oninput();
  d.focus();
}
async function dictateToBot() {
  if (!await voiceConsent()) return;
  if (!window.Android) return toast("需要 Android 语音服务");
  const key = sayKey();
  addToDraft(await call("speech"), key);
}
const botUploads = new Map(); // token -> the draft it belongs to
const paneUpload = window.uploadEvent;
window.uploadEvent = (token, event) => {
  if (!botUploads.has(token)) return paneUpload(token, event);
  const key = botUploads.get(token);
  if (event.path || event.error) botUploads.delete(token);
  if (event.path) { addToDraft(event.path + " ", key); toast("附件已上传"); }
  if (event.error) toast("上传失败：" + event.error);
};
function attachToBot() {
  const pick = (op) => async () => {
    const { host } = botView, key = sayKey();
    dismiss();
    const files = await call(op, { id: host.id });
    for (const file of Array.isArray(files) ? files : []) botUploads.set(file.token, key);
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
  const b = h.bot, message = { key: uid(), text, at: Date.now(), before: saidTimes(b, text) + b.sending.filter((m) => m.text === text).length };
  if (view.page === "task") {
    try { await botAct("task.message", { id: view.id, text, key: message.key }); }
    catch (e) { if (!d.value) { d.value = text; d.oninput(); } throw e; }
    return;
  }
  h.bot.sending.push(message);
  botReact(h, "sent", 460);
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
const botDots = '<span class="botTyping"><i></i><i></i><i></i></span>';
const botTick = (text) => '<div class="botTick">' + icon("check") + "<span>" + esc(text) + "</span></div>";
const linkRow = (html, fn, label) => btn('<span class="grow">' + html + "</span>" + icon("chevron-right"), fn, "botLink", label);
const botFiles = (t) => !t.diff.files && t.repos?.length ? t.repos.length + " 个仓库有改动" : t.diff.files + " 个文件 " + diff({ diff: [t.diff.added, t.diff.removed] });
const checkLine = (t) => t.check?.ok ? "检查通过：" + t.check.command + (t.check.replaces ? "（换掉了 " + t.check.replaces + "）" : t.check.added ? "（伙伴新补的，合入后一直用）" : "") : "";
/** What nobody has checked. Said on the card, without a tick. */
const uncheckedLine = (t) => [
  t.check?.later ? "检查是这个任务开始后才加的，合入前会跑" : t.check || !t.diff.files ? "" : "这个项目还没有自动检查，只靠审查",
  t.repos?.length ? "里面 " + t.repos.length + " 个仓库的改动没有自动检查" : "",
].filter(Boolean).map((line) => '<p class="botReason">' + line + "</p>").join("");
const reviewLine = (t) => lastReport(t)?.final ? "总审通过" : t.review ? "审查做过了" + (t.review.summary ? "：" + t.review.summary : "") : "";
const ownDecisions = (t) => t.decisions.filter((d) => d.by === "bot");

function mergeCard(t) {
  const key = mergeKey(botView.host, t), seen = lastReport(t) ? { report: lastReport(t).id } : {}, mine = ownDecisions(t).filter((d) => d.status === "answered").length;
  return '<section class="botCard' + (t.merging ? " calm" : "") + '" data-testid="card-merge" data-task-id="' + t.id + '"><h2>' + esc(t.title) + "</h2>" +
    '<p class="botSummary selectable">' + esc(lastReport(t)?.summary || "") + "</p>" +
    [checkLine(t), reviewLine(t)].filter(Boolean).map(botTick).join("") + uncheckedLine(t) +
    (t.notice ? '<p class="botNotice">' + esc(t.notice) + "</p>" : "") +
    '<div class="botLinks">' + (mine ? linkRow("替你定了 " + mine + " 件事", () => pushBot("task", t.id)) : "") +
    linkRow(botFiles(t), () => pushBot("diff", t.id), "看改动") + "</div>" +
    (t.merging ? '<div class="botMerging" data-testid="merge-confirm" role="status">' + botDots + "正在合入 " + esc(t.base) + "</div></section>"
      : tbtn("merge-confirm", "合入 " + esc(t.base), () => botAct("task.merge", { id: t.id, ...seen }), "botPrimary") +
    '<div class="botReply">' + botDraftInput("sendback-text", key, "哪里不对，告诉它") +
    tbtn("sendback-send", "退回", async () => {
      await botAct("task.sendBack", { id: t.id, reason: takeBotDraft(key, "先写哪里不对"), ...seen });
      delete botInputs[key];
      toast("已退回，伙伴接着改");
    }, "botSecondary") + "</div></section>");
}
function choiceCard(d, t) {
  const key = botView.host.id + "-choice-" + d.id;
  let always = false;
  const answer = async (params) => {
    await botAct("decision.answer", { id: d.id, ...params, ...(always ? { always } : {}) });
    delete botInputs[key];
  };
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
  : m.error ? '<p class="botNotice">模型报错：' + esc(m.error) + "</p>" : '<div class="botText botBubble selectable">' + formatChat(m.text) + "</div>";
/** One line about everything under way, and whether anything moves. */
function botLine(b) {
  const works = b.tasks.filter((t) => botState(t)[1] === "running"), waits = botWaits(b).length, rest = b.tasks.filter((t) => t.status === "queued").length, lost = b.tasks.filter((t) => t.status === "unconfirmed").length;
  if (works.length === 1 && !waits && !rest && !lost) return [works[0].title + "：" + botDoing(works[0]), true];
  const parts = [works.length && works.length + " 个进行中", waits && waits + " 个等你", rest && rest + " 个排队", lost && lost + " 个未确认"].filter(Boolean);
  return [parts.join(" · ") || "现在没有任务", !!works.length];
}
const botOutcome = { merged: "已合入 ", stopped: "已停下，分支保留" };
function chatItems(b) {
  const waits = botPending(b), sending = b.sending.map((m) => ({ at: m.at, row: botItem("s-" + m.key, [m.text, m.failed], () => '<div class="botSaid sending">' + esc(m.text) + "</div>" +
    (m.failed ? btn("没发出去，点这里重试", () => deliverToBot(botView.host, m), "botRetry") : "")) }));
  const rows = [
    // Without a card below, a message being sent already stands where it will stay.
    ...(waits.length ? [] : sending),
    ...b.messages.map((m) => ({ at: m.at, row: botItem("m-" + m.id, m, () => botSaid(m)) })),
    ...b.forwards.map((f) => ({ at: f.at, row: botItem("f-" + f.at, f, () => tbtn("bot-forwarded", icon("arrow-right") + "已转给「" + esc(f.title) + "」", () => pushBot("task", f.taskId), "botEvent")) })),
    ...b.tasks.filter((t) => botOutcome[t.status]).map((t) => ({ at: t.updatedAt, row: botItem("o-" + t.id, [t.title, t.status], () =>
      btn(icon(t.status === "merged" ? "check" : "power") + "「" + esc(t.title) + "」" + botOutcome[t.status] + (t.status === "merged" ? esc(t.base) : ""), () => pushBot("task", t.id), "botEvent")) })),
  ].sort((x, y) => x.at - y.at).flatMap((x, i, all) => {
    // The time stands above the first row after a pause.
    if (i && x.at - all[i - 1].at < 30 * 60000) return [x.row];
    const today = new Date().toDateString() === new Date(x.at).toDateString();
    return [botItem("at-" + x.at, today, () => '<div class="botTime">' + (today ? "今天 " : botClock(x.at) + " ") + new Date(x.at).toTimeString().slice(0, 5) + "</div>"), x.row];
  });
  // Whatever waits for the user stays last, next to the thumb.
  return [...rows, ...waits.map((p) => pendingItem(b, p)), ...(waits.length ? sending.map((x) => x.row) : []),
    ...(b.busy ? [botItem("busy", 1, () => '<div class="botThinking" role="status">' + botDots + "<span>正在想</span></div>")] : [])];
}
function botToBottom(force) {
  const box = $("#botList");
  if (!box || !force && box.stick === false) return;
  // A card taller than the screen starts at its title: the result comes first.
  const last = botRows(box).at(-1), tall = last?.querySelector(".botCard") && last.offsetHeight > box.clientHeight - 24;
  if (tall && box.tallCard === last.dataset.key) return;
  box.tallCard = tall ? last.dataset.key : "";
  box.scrollTop = tall ? last.offsetTop - box.offsetTop - 6 : box.scrollHeight;
}
function stopAllSheet() {
  const h = botView.host, live = h.bot.tasks.filter(botLive);
  toast("");
  sheet("全部停下？", "<p>" + live.length + " 个任务会马上停下：" + live.map((t) => "「" + esc(t.title) + "」").join("") + "。分支都会保留。</p>" +
    tbtn("stop-all-confirm", "全部停下", async () => {
      await botAct("task.stop", { all: true });
      dismiss();
      toast("都停下了");
    }, "primary danger") + btn("取消", dismiss, "plain"));
}
/** What happens with a task now, in a few words. */
const botDoing = (t) => t.merging ? "已经收到，合入后告诉你" : t.decided ? "已经按你说的去做" : {
  queued: "等空位，轮到就开始", running: t.doing || "伙伴正在干活", reviewing: "伙伴交活了，正在验收", awaiting_user: "有个问题要你定",
  awaiting_merge: "做好了，看过就能合入", unconfirmed: "没法确认做完了，看下面的说明", done: "做完了", merged: "已经在 " + t.base + " 里", stopped: t.branch ? "分支保留着" : "不会再动它",
}[t.status] || "";
/** The head of the task page: the partner's face, its state, and how far the task is. */
function taskState(t) {
  const [name, tone] = botState(t), over = tone === "done", held = ["stopped", "unconfirmed"].includes(t.status);
  // Large tasks count their own steps, others the way from work to main. A task that changes nothing has no last part.
  // Without steps a question or a stop does not tell how far it was: then there is no track.
  const unknown = !t.steps.length && (held || t.status === "awaiting_user");
  const names = t.steps.length ? null : ["干活", "验收", ...(t.branch ? ["合入"] : [])];
  const now = t.steps.length ? t.steps.findIndex((s) => s.status !== "passed") : { running: 0, reviewing: 1, awaiting_merge: 2 }[t.status] ?? -1;
  const passed = (i) => over || (t.steps.length ? t.steps[i].status === "passed" : i < now);
  const parts = (names || t.steps).map((x, i) => '<span class="' + (passed(i) ? "passed" : i === now && !held && t.status !== "queued" ? tone === "blocked" ? "waits" : "running" : "") + '"><i></i>' + (names ? "<em>" + x + "</em>" : "") + "</span>").join("");
  return '<section class="botState" data-testid="task-state" data-status="' + t.status + '">' + partnerFace(t, "big") +
    '<div class="grow clip"><b class="' + tone + '">' + name + '</b><small class="clip' + (tone === "running" ? " botShine" : "") + '">' + esc(botDoing(t)) + "</small></div>" +
    '<span class="botSince">' + botClock(t.createdAt) + " 派出" + (t.returns ? "<br>退回过 " + t.returns + " 次" : "") + '</span>' + (unknown ? "" : '<div class="botTrack" aria-hidden="true">' + parts + "</div>") + "</section>";
}
const botPages = {
  chat: {
    frame: () => '<header class="botTop">' + backButton() + '<div class="botWho">' + botAvatar("", botMood(botView.host), botView.host.id) + "<b>Bot</b></div>" +
      testid(ib("clock", () => pushBot("activity"), "Bot 的动态", "round"), "bot-activity-open") + "</header>" +
      '<div id="botBar"></div>' + botListHTML("botChat").replace("<div ", '<div data-testid="bot-chat" ') + botComposer("chat"),
    paint(h, b) {
      const box = $("#botList"), bar = $("#botBar");
      box.onscroll ??= () => { box.stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60; };
      // Always there, so that nothing below jumps when the first task starts.
      const live = b.tasks.filter(botLive).length, line = b.loaded ? botLine(b) : ["", false], sum = JSON.stringify([line, !live]);
      if (bar.dataset.sum !== sum) {
        const known = bar.dataset.live === String(!!live) && bar.querySelector(".botLine");
        bar.dataset.sum = sum;
        bar.dataset.live = !!live;
        const words = (line[1] ? '<i class="botDot botPulse"></i>' : "") + esc(line[0]);
        if (known) known.innerHTML = words;
        else mount(bar, '<span class="botLine clip">' + words + "</span>" + (live ? tbtn("bot-stop-all", "全部停下", stopAllSheet) : ""));
      }
      const items = chatItems(b);
      if (!items.length && b.chatLoaded) items.push(botItem("empty", b.projects === 0, () => '<div class="empty">' + botAvatar("large", botMood(h), h.id) + (b.projects === 0 ? "<b>先说要管哪些项目</b><p>例如“管 ~/code/shop”，或者“新建一个叫 notes 的项目”。Bot 只动你说过的目录。</p></div>"
        : "<b>说一句话就能派活</b><p>Bot 会找到项目、启动伙伴、盯进度，需要你定的事会出现在这里。</p></div>")));
      botReconcile(box, items);
      if (botView.focus && b.loaded) {
        const card = botRows(box).find((el) => el.dataset.key === botView.focus);
        botView.focusTries = (botView.focusTries || 0) + 1;
        if (!card && botView.focusTries > 3) toast("这件事已经处理过了");
        if (card || botView.focusTries > 3) { botView.focus = ""; botView.focusTries = 0; box.stick = false; card?.scrollIntoView({ block: card.offsetHeight > box.clientHeight - 24 ? "start" : "center" }); return; }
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
      const report = lastReport(t), stale = report && ["queued", "running"].includes(t.status), mine = ownDecisions(t), talk = b.taskChat?.id === id ? b.taskChat.messages : [];
      const step = t.steps.find((s) => s.status === "running"), passed = t.steps.filter((s) => s.status === "passed").length;
      const progress = t.finalReview ? t.steps.length + " 步都做完了" + (report?.final ? "" : "，正在总审") : step ? "第 " + step.index + " 步，共 " + t.steps.length + " 步" : "完成 " + passed + " 步，共 " + t.steps.length + " 步";
      botReconcile($("#botList"), [
        botItem("state", [t.status, t.merging, t.returns, t.steps.map((s) => s.status), t.finalReview, t.base, t.decided], () => taskState(t)),
        ...(report || t.notice ? [botItem("result", [report, t.notice, stale], () => '<div class="botText selectable">' + (stale ? '<div class="botAgo">上次汇报</div>' : "") +
          (report ? formatChat(report.summary) : "") + (t.notice ? '<p class="botNotice">' + esc(t.notice) + "</p>" : "") + "</div>")] : []),
        ...(t.steps.length ? [botItem("steps", [t.steps, progress], () => '<section class="botPanel" data-testid="task-steps"><h3>' + progress + "</h3>" +
          t.steps.map((s) => '<div class="botStep ' + s.status + '"><i' + (s.status === "running" ? ' class="botPulse"' : "") + ">" + (s.status === "passed" ? icon("check") : s.index) + '</i><span class="grow">' + esc(s.text) +
            (s.result ? "<small>" + esc(s.result) + "</small>" : "") + "</span></div>").join("") + "</section>")] : []),
        ...(mine.length ? [botItem("mine", mine, () => '<section class="botPanel"><h3>Bot 替你定的</h3>' + mine.map((d) => '<div class="botMine"><span class="grow">' +
          esc(d.answer && d.answer !== d.question ? d.question + " → " + d.answerLabel : d.question) + (d.reason ? "<small>" + esc(d.reason) + "</small>" : "") + "</span>" +
          (d.status === "overturned" ? "<em>已推翻</em>" : botLive(t) ? tbtn("task-overturn", "推翻", () => overturnSheet(d), "blue", "推翻：" + d.question, { "decision-id": d.id }) : "") + "</div>").join("") + "</section>")] : []),
        ...(t.review || report?.final ? [botItem("review", [t.review, report?.final, report?.summary], () => '<section class="botPanel"><h3>' + (report?.final ? "总审" : "审查做过了") + '</h3><p class="selectable">' +
          esc(report?.final ? report.summary : t.review.summary || "另一个 Agent 看过这次改动。") + "</p></section>")] : []),
        ...(t.branch ? [botItem("files", [t.diff, t.repos], () => '<section class="botPanel">' + tbtn("task-diff", '<span class="grow">' + (t.diff.files || t.repos?.length ? botFiles(t) : "还没有改动") + '</span><span class="blue">看改动</span>' + icon("chevron-right"), () => pushBot("diff", id), "botLink") + "</section>")] : []),
        botItem("goal", t.goal, () => '<div class="botFrom">' + botAvatar("small") + '由 Bot 发出</div><div class="botSaid goal selectable">' + esc(t.goal) + "</div>"),
        ...talk.map((m) => botItem("m-" + m.id, m, () => botSaid(m))),
        // What the user just wrote shows at once, until the conversation has it.
        ...(t.messages.filter((m) => !talk.some((x) => x.text.includes(m.text))).map((m) => botItem("u-" + m.at, m, () => '<div class="botSaid selectable">' + esc(m.text) + "</div>"))),
      ]);
      // Changes often: only the words change, the state above them keeps moving.
      const doing = $(".botState small");
      if (doing && doing.textContent !== botDoing(t)) doing.textContent = botDoing(t);
      const waits = t.merging || t.decided ? "" : t.status === "awaiting_merge" ? "等你合入 " + t.base : t.status === "awaiting_user" ? "等你选" : "", ask = $("#botAsk");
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
    frame: () => '<header class="botTop activity">' + backButton() + '<div class="botWho">' + botAvatar("large", botMood(botView.host), botView.host.id) + "<h1>Bot 的动态</h1></div>" +
      testid(ib("clock", () => pushBot("schedule"), "定时", "round"), "schedule-open") + "</header>" + botListHTML("botActivity").replace("<div ", '<div data-testid="bot-activity" '),
    paint(h, b) {
      const row = (face, title, sub, right, fn) => btn(face + '<span class="grow clip"><b class="clip">' + title + '</b><small class="clip">' + sub + "</small></span>" + right + icon("chevron-right"), fn, "botRow");
      const step = (t) => t.steps.find((s) => s.status === "running")?.text;
      const about = (t) => b.decisions.find((d) => d.taskId === t.id)?.question.split("\n")[0] || t.notice || (t.status === "running" && (t.doing || step(t))) || lastReport(t)?.summary || t.goal;
      const part = (name, rows) => rows.length ? [botItem("part-" + name, 1, () => '<h3 class="botSection">' + name + "</h3>"), ...rows] : [];
      const waits = (t) => botState(t)[1] === "blocked";
      const tasks = (which) => b.tasks.filter(which).map((t) => botItem("t-" + t.id, [t.title, about(t), botState(t)], () => row(partnerFace(t), esc(t.title), esc(about(t)), botStatus(t), () => pushBot("task", t.id))));
      const items = [
        ...part("等你处理", tasks(waits)),
        ...part("没结束的", tasks((t) => botLive(t) && !waits(t))),
        ...part("定时", b.schedules.map((s) => botItem("s-" + s.id, s, () => row('<span class="botClock">' + icon("clock") + "</span>", esc(s.title), esc(s.last ? s.last.time + "，" + s.last.summary : "还没跑过"),
          '<span class="sub">' + (s.enabled ? esc(s.when.split(" ")[0]) : "已关") + "</span>", () => pushBot("schedule"))))),
        ...part("结束了的", tasks((t) => !botLive(t))),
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
  toast("");
  sheet("推翻这个决定", "<p>" + esc(d.question) + '</p><label class="field">改成什么<textarea id="overturnText" data-testid="overturn-text" rows="3" placeholder="写清楚要怎么做"></textarea></label>' +
    tbtn("overturn-send", "推翻，让伙伴重做", async () => {
      const text = $("#overturnText").value.trim();
      if (!text) throw Error("先写改成什么");
      await botAct("decision.overturn", { id: d.id, text });
      dismiss();
    }, "primary") + btn("取消", dismiss, "plain"));
}
function diffHTML(text) {
  if (!text.trim()) return empty("files", "还没有改动", "伙伴提交后会显示在这里。");
  return text.split(/^(?=diff --git )/m).filter(Boolean).map((part) => {
    const lines = part.trimEnd().split("\n"), at = lines.findIndex((l) => l.startsWith("@@"));
    const name = (lines.find((l) => l.startsWith("+++ b/"))?.slice(6)) || lines[0].replace(/^diff --git a\/.* b\//, "");
    const body = at < 0 ? '<span class="sub">' + (lines.some((l) => l.startsWith("deleted")) ? "已删除" : "没有可显示的文字改动") + "</span>"
      : lines.slice(at).map((l) => '<span class="' + (l[0] === "+" ? "add" : l[0] === "-" ? "del" : l[0] === "@" ? "hunk" : "") + '">' + (esc(l) || " ") + "</span>").join("");
    return '<section class="botPanel"><h3 class="selectable">' + esc(name) + " " + diff({ diff: ["+", "-"].map((sign) => lines.slice(Math.max(at, 0)).filter((l) => at >= 0 && l[0] === sign).length) }) + '</h3><pre class="selectable">' + body + "</pre></section>";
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

// ---- getting the bot onto a computer ----
const botPackage = "npm:@maxiaochao/pi-bot";
// One script installs, updates and restarts. It goes on when the phone disconnects, so its output is in a file.
const botInstall = () => {
  const script = 'b="$HOME/.pi/agent/npm/node_modules/@maxiaochao/pi-bot/bin/pi-bot"\n' +
    'if { if test -e "$b"; then pi update ' + botPackage + "; else pi install " + botPackage + '; fi; } && node "$b" install; then echo __DONE__; else echo __FAILED__; fi\n';
  return 'd="$HOME/.cache/pi-bot-install"; mkdir -p "$d"; if ! { test -e "$d/pid" && kill -0 "$(cat "$d/pid")" 2>/dev/null; }; then ' +
    "printf %s " + quote(script) + ' > "$d/run"; : > "$d/log"; ' +
    // The login shell knows where pi, node and herdr are.
    'nohup setsid "${SHELL:-/bin/bash}" -lic "bash \\"$d/run\\"" </dev/null >"$d/log" 2>&1 & echo $! > "$d/pid"; fi';
};
const botInstallLog = 'tail -c 6000 "$HOME/.cache/pi-bot-install/log"';
const offersBot = (h) => h.online && !h.bot && h.botOffer && hostVisible(h) && !h.demo && localStorage["noBot." + h.id] !== "1";
function botSetup(h) {
  const has = !!h.bot;
  sheet(has ? "更新 Bot" : "安装 Bot",
    '<div class="botSetup">' + botAvatar("large", has ? "idle" : "listen") + "</div><p>" + (has ? "会更新到最新版并重启 Bot。正在干活的伙伴不受影响。"
      : "会在「" + esc(h.name) + "」上装一个常驻的小服务，电脑开着就能接活。派活会用你在 Pi 里登录的模型额度。") + "</p>" +
    '<p class="sub selectable">pi ' + (has ? "update " : "install ") + botPackage + "<br>pi-bot install</p>" +
    tbtn("bot-install", has ? "更新" : "安装", () => runBotSetup(h), "primary") +
    (has ? btn("取消", dismiss, "plain") : btn("不用，别再提示", () => { localStorage["noBot." + h.id] = "1"; dismiss(); refresh(); }, "plain")));
}
async function runBotSetup(h) {
  const title = h.bot ? "正在更新 Bot" : "正在安装 Bot";
  sheet(title, '<div class="botSetup">' + botAvatar("large", "working") + '</div><p role="status">一般不到一分钟。关掉这个页面也会继续装。</p><pre class="botLog selectable"></pre>');
  const panel = $(".sheet"), failed = (text) => {
    if (!panel.isConnected) return toast("Bot 没有装好");
    sheet("没有装好", '<div class="botSetup">' + botAvatar("large", "off") + '</div><pre class="botLog selectable">' + esc(text) + "</pre>" + btn("再试一次", () => runBotSetup(h), "primary"));
  };
  let log = "";
  try {
    await exec(h, botInstall());
    for (let i = 0; i < 150; i++) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      // A lost connection does not stop the installation; ask again.
      log = await exec(h, botInstallLog).catch(() => log);
      const lines = log.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "").split("\n").filter((line) => line.trim() && !/no job control|cannot set terminal process group|^To run a command as administrator|^See "man sudo_root"/.test(line));
      if (panel.isConnected) panel.querySelector(".botLog").textContent = lines.slice(-4).join("\n");
      if (lines.includes("__FAILED__")) return failed(lines.filter((line) => line !== "__FAILED__").slice(-8).join("\n"));
      if (!lines.includes("__DONE__")) continue;
      delete localStorage["noBot." + h.id];
      for (let j = 0; j < 30; j++) {
        const ready = await botCall(h, "bot.overview").then((x) => x.ready, () => false);
        if (ready) { noteBot(h, true); await readBot(h).catch(() => {}); if (panel.isConnected) { dismiss(); openBot(h); } else toast("Bot 装好了"); return; }
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      return failed("服务已经装好，但 Bot 的对话没有启动。\n在电脑上看原因：journalctl --user -u pi-bot -n 30\n常见的是模型没有登录，模型写在 ~/.pi/agent/pi-bot.json。");
    }
    failed(log.slice(-600) || "等了 5 分钟还没有装完");
  } catch (e) { failed(e.message || String(e)); }
}

// ---- home ----
function botHome() {
  const owners = hosts.filter((h) => h.online && h.bot && hostVisible(h));
  const offers = hosts.filter(offersBot).map((h) => tbtn("bot-offer", botAvatar("", "sleep") + '<span class="grow clip"><b>安装 Bot</b><small class="clip">说一句话，它在「' + esc(h.name) + "」上派活、盯进度</small></span>" + arrow, () => botSetup(h), "botEntry", "安装 Bot")).join("");
  if (!owners.length) return offers;
  let rows = "";
  const entries = owners.map((h) => {
    const b = h.bot, waits = botWaits(b), first = waits.at(-1);
    const line = first ? (first.kind === "merge" ? first.t.title + "做好了，等你合入" : first.d.question.split("\n")[0]) : b.last?.text?.split("\n")[0] || (b.loaded ? "说一句话就能派活" : "正在读取…");
    const at = first?.at || b.last?.at;
    for (const t of b.tasks.filter(botLive)) rows += tbtn("bot-task-row", partnerFace(t) +
      '<span class="grow clip agentText"><span class="agentHead"><b class="clip">' + esc(t.title) + "</b>" + botStatus(t) + '</span><span class="agentDetail"><small class="clip">' +
      esc(t.status === "running" && t.doing ? t.project + " • " + t.doing : botBranch(t)) + "</small>" + botDiff(t) + "</span></span>", () => openBot(h, "task", t.id), "row", t.title + " " + botState(t)[0], { "task-id": t.id, status: t.status });
    return tbtn("bot-entry", botAvatar("", botMood(h), h.id) + '<span class="grow clip"><b>Bot' + (owners.length > 1 ? " · " + esc(h.name) : "") + '</b><small class="clip">' + esc(line) + "</small></span>" +
      '<span class="botEnd"><small>' + (at ? botClock(at) : "") + "</small>" + (waits.length ? '<em data-testid="bot-badge" aria-label="' + waits.length + ' 件事等你处理">' + waits.length + "</em>" : "") + "</span>",
      () => openBot(h), "botEntry", "Bot");
  }).join("");
  return entries + offers + (rows && '<h3 class="botSection">Bot 派的任务</h3>' + rows);
}
