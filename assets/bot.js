"use strict";
// The bot of a host: one conversation, and from there tasks, projects, schedules and the bot itself. Everything shown
// comes from the bot service on that host; buttons call the service directly and never go through a model.
const BOT_PROTOCOL = 3;
const botSocket = (h) => (h.home || "") + "/.pi/agent/pi-bot/bot.sock";
const botCall = (h, method, params = {}) => call("coreRpc", { id: h.id, socket: botSocket(h), method, params });
// {host, stack: [{page, id}]}. It stays set while a terminal is open, so leaving the terminal returns here.
let botView = null;
const botOpen = () => !!botView;
const botPage = () => botView?.stack.at(-1);
const testid = (html, id, data = {}) => html.replace(/^<(\w+) /, (_, tag) => "<" + tag + ' data-testid="' + id + '" ' +
  Object.entries(data).map(([key, value]) => "data-" + key + '="' + esc(value) + '" ').join(""));
const tbtn = (id, content, fn, cls = "", label = "", data) => testid(btn(content, fn, cls, label), id, data);
/** What is kept on the phone belongs to one account on one computer, not to the entry in the list of hosts. */
const botWho = (h) => [h.id, h.user, h.addr, h.port, h.fp].map((x) => x ?? "").join("|");
const taskOf = (b, id) => b.tasks.find((t) => t.id === id);
const botClock = (at) => {
  const d = new Date(at), today = new Date().toDateString() === d.toDateString();
  return today ? d.getHours() + ":" + String(d.getMinutes()).padStart(2, "0") : (d.getMonth() + 1) + "/" + d.getDate();
};
/** One key per thing the user does, kept until the host has it: tapping again after a lost connection does nothing twice. */
const botKeys = new Map();
async function botDo(method, params, name = JSON.stringify(params)) {
  const mark = botView.host.id + method + name, key = botKeys.get(mark) ?? uid();
  botKeys.set(mark, key);
  const result = await botAct(method, { ...params, key });
  botKeys.delete(mark);
  return result;
}

// ---- time ----
const botDur = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000)), m = Math.floor(s / 60);
  return s < 60 ? s + " 秒" : m < 60 ? m + " 分 " + (s % 60) + " 秒" : Math.floor(m / 60) + " 小时 " + (m % 60) + " 分";
};
/** The time a task was worked on. It runs while somebody works and stands still while it waits for the user. */
const botTimer = (t) => t.clock.since ? '<time data-since="' + (t.clock.since - t.clock.worked - (botView?.host.bot.skew || 0)) + '">' + botDur(Date.now() + (botView?.host.bot.skew || 0) - t.clock.since + t.clock.worked) + "</time>"
  : t.status === "queued" ? "排队中" : t.clock.worked >= 1000 ? (t.view.live ? "" : "用了 ") + botDur(t.clock.worked) : "";
setInterval(() => { if (!document.hidden) for (const el of document.querySelectorAll("time[data-since]")) { const text = botDur(Date.now() - el.dataset.since); if (el.textContent !== text) el.textContent = text; } }, 1000);

// ---- the face: one bot, one face. Tasks have none ----
const botCalm = matchMedia("(prefers-reduced-motion:reduce)"), botMoves = () => !botCalm.matches;
const botEase = "cubic-bezier(.22,1,.36,1)";
/** A small dog with one ear folded. Every state has its own colour, eyes and mouth, so that a still picture tells them apart without colour too. */
const botPoses = {
  idle: ["#becddc", "M10 14v1 M22 14v1", "M13 24q3 2 6 0"], think: ["#8bcaff", "M10 10l4-1 M13 13v1 M23 11v1", "M17 25h4"],
  busy: ["#60b4ff", "M8 11l5 3.5L8 18 M19 11l5 3.5-5 3.5", "M13 25h6"], ask: ["#ffca55", "M12.5 14a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M18 11c0-4 7-4 7 0 0 2.5-3.5 2.5-3.5 4 M21.5 18v.1", "M16 25v1"],
  done: ["#61dc9f", "M6.8 15q3.2-6 6.4 0 M18.8 15q3.2-6 6.4 0", "M11 24l3.5 3 7-5"], stuck: ["#ff857b", "M7 11l6 6 M13 11l-6 6 M19 11l6 6 M25 11l-6 6", "M11 26q5-5 10 0"], off: ["#929faa", "M7 16h6 M19 16h6", "M12 26l8-4"],
};
function botDog(mood) {
  const [coat, eyes, mouth] = botPoses[mood], line = (d, width, name) => '<path class="' + name + '" d="' + d + '" fill="none" stroke="currentColor" stroke-width="' + width + '" stroke-linecap="round" stroke-linejoin="round"/>';
  return '<svg viewBox="0 0 32 32"><g class="dogHead"><path class="dogCoat" fill="' + coat + '" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round" d="M4 12Q1 14 1 11L3 6Q4 3 8 4L13 5Q16 4 20 5L26 1.6Q29 0 29 4L28 11Q31 15 31 20C31 27 24 30.6 16 30.6S1 27 1 20Q1 16 4 12Z"/>' +
    '<path fill="currentColor" opacity=".28" d="M2 11L4 6Q5 4 10 6L4 13Z M23 6L27 3.8 26.5 9Z"/><ellipse cx="16" cy="23.3" rx="7.9" ry="5.9" fill="#fff" opacity=".55"/>' + line(eyes, mood === "idle" ? 3.8 : 2.45, "dogEyes") +
    '<path fill="currentColor" d="M13.2 19.7Q13.2 18.7 16 18.7T18.8 19.7Q18.8 21 16 22Q13.2 21 13.2 19.7Z"/>' + line(mouth, 2.1, "") + "</g></svg>";
}
/** `--at` keeps a movement in step when the page around the face is painted anew. */
function botFace(size, host) {
  const mood = host ? botMood(host) : "idle";
  return '<span class="botFace" ' + (host ? 'data-host="' + esc(host.id) + '" ' : "") + 'data-mood="' + mood + '" style="--s:' + size + "px;--at:-" + Date.now() % 9600 + 'ms" aria-hidden="true">' + botDog(mood) + "</span>";
}
/** By what matters most: no connection, an answer on its way, trouble, the user's turn, a result not seen yet, at work, at rest. */
function botMood(h) {
  const b = h.bot, news = botNews(h);
  if (botView?.host === h && botPage()?.pose) return botPage().pose;
  if (!h.online || b.error || b.mismatch) return "off";
  if (b.answering || b.sending.some((m) => !m.failed)) return "think";
  if (b.tasks.some((t) => t.view.live && t.view.tone === "red") || news.some((c) => !wentWell(b, c))) return "stuck";
  return b.waiting.length ? "ask" : news.length ? "done" : b.mood in botPoses ? b.mood : "idle";
}
function paintFace(h) {
  if (!h.bot) return;
  const mood = botMood(h);
  for (const face of main.querySelectorAll('.botFace[data-host="' + CSS.escape(h.id) + '"]')) if (face.dataset.mood !== mood) { face.dataset.mood = mood; face.innerHTML = botDog(mood); }
}
const shownFace = () => document.hidden ? null : main.querySelector(".botFace[data-host]");
/** Once per result, when it comes. */
function botCheer() {
  if (botMoves()) shownFace()?.animate([{ transform: "none" }, { transform: "translateY(-22%)" }, { transform: "none" }], { duration: 420, easing: "ease-in-out" });
}
// At rest it only blinks now and then, and sometimes tilts its head. In between it costs nothing.
function botBlink() {
  const face = botMoves() ? shownFace() : null;
  if (face?.dataset.mood === "idle") {
    face.classList.add("blink");
    setTimeout(() => face.classList.remove("blink"), 150);
    if (Math.random() < .4) face.querySelector(".dogHead").animate([{ transform: "none" }, { transform: "rotate(-9deg)", offset: .25 }, { transform: "rotate(-9deg)", offset: .7 }, { transform: "none" }], { duration: 1500, easing: "ease-in-out" });
  }
  setTimeout(botBlink, 3600 + Math.random() * 3000);
}
setTimeout(botBlink, 4000);
document.addEventListener("click", (e) => {
  const face = e.target.closest?.(".botNow .botFace, .botBig .botFace");
  if (face && botMoves()) face.animate([{ transform: "none" }, { transform: "rotate(-13deg) scale(1.06)" }, { transform: "rotate(10deg)" }, { transform: "rotate(-5deg)" }, { transform: "none" }], { duration: 460, easing: "ease-out" });
});

// ---- results the user has not seen yet ----
/** Whether the work behind a result was finished. An agent can also report a part, or that it cannot be done. */
const reportedWell = (t) => !t?.report?.status || t.report.status === "done";
const wentWell = (b, c) => reportedWell(taskOf(b, c.taskId));
const overWell = (t) => t.view.tone === "green" && reportedWell(t);
const newsMark = (c) => c.id + ":" + c.at, newsStore = (h) => "botSeen." + botWho(h);
function seenNews(h) { try { return JSON.parse(localStorage[newsStore(h)] || "null"); } catch { return null; } }
const keepSeen = (h, marks) => { try { localStorage[newsStore(h)] = JSON.stringify(marks); } catch { /* full: it is told once more */ } };
/** Merged work is no news: the user tapped it. What was there before this phone kept count is none either. */
function botNews(h) {
  const seen = seenNews(h);
  return seen ? h.bot.cards.filter((c) => c.kind === "done" && !c.outcome && !seen.includes(newsMark(c))) : [];
}
/** Seen is a result whose title stood on the open page for a few seconds, not one that was only loaded. */
let newsWatched = {};
setInterval(() => {
  const h = botView?.host, box = $("#botList"), watched = {};
  if (h?.bot && box && !current && !document.hidden && !overlay.childElementCount && ["chat", "task"].includes(botPage().page)) {
    const view = box.getBoundingClientRect(), done = [];
    for (const c of botNews(h)) {
      const at = box.querySelector('[data-card-id="' + c.id + '"] h2')?.getBoundingClientRect();
      if (!at || at.top < view.top - 4 || at.bottom > view.bottom + 4) continue;
      const mark = newsMark(c);
      if ((watched[mark] = (newsWatched[mark] || 0) + 1) >= 4) { done.push(mark); window.Android?.clearBotNotice?.(h.id, "done:" + c.id); }
    }
    if (done.length) { const there = new Set(h.bot.cards.map(newsMark)); keepSeen(h, [...seenNews(h).filter((m) => there.has(m)), ...done]); paintFace(h); paintSay(h); }
  }
  newsWatched = watched;
}, 1000);
/** The result in a few words. */
const newsLine = (b, c) => wentWell(b, c) ? "✓ " + (/^(做好|做完|完成|找到)/.test(c.headline) ? c.headline : "做好了：" + c.headline) : "没做完：" + c.headline;

// ---- data ----
function noteBot(h, present) {
  if (!present) {
    // The socket is only missing for a moment while the service restarts.
    if (h.bot && ++h.bot.misses > 2 && botView?.host !== h) h.bot = null;
    return;
  }
  h.bot ??= { tasks: [], decisions: [], cards: [], waiting: [], schedules: [], projects: [], messages: [], routes: [], sending: botUnsent(h), seq: -1, chat: -1, loaded: false };
  h.bot.misses = 0;
  followBot(h);
}
/** What was written and never confirmed by the host stays on the phone, also when the app ends. It goes out again when the user taps it. */
function botUnsent(h) {
  try { return JSON.parse(localStorage["botUnsent." + botWho(h)] || "[]").map((m) => ({ ...m, failed: true })); } catch { return []; }
}
function keepUnsent(h) {
  const list = h.bot.sending.filter((m) => !m.arrived).map(({ key, text, task, project, at }) => ({ key, text, task, project, at }));
  const name = "botUnsent." + botWho(h);
  if (list.length) try { localStorage[name] = JSON.stringify(list); } catch { toast("手机存储满了，这句只在 App 开着时留得住"); }
  else localStorage.removeItem(name);
}
// One request at a time: read what changed, then wait on the host for the next change.
async function followBot(h) {
  const b = h.bot;
  if (!b || b.following || demo) return;
  b.following = true;
  try {
    while (h.bot === b && h.online && hosts.includes(h) && !document.hidden) {
      await readBot(h);
      // Another version is only asked again with the next look at the host, until it is updated.
      if (b.mismatch) break;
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
  const talk = () => page && botCall(h, "chat.list", page).catch((e) => { failed = e; });
  // The version comes first: a service that does not match is asked for nothing else. After that both go together.
  const sure = b.loaded && !b.mismatch && !b.error;
  let [overview, chat] = await Promise.all([botCall(h, "bot.overview"), sure ? talk() : null]);
  if (!sure && overview.protocol === BOT_PROTOCOL) chat = await talk();
  if (h.bot !== b) return;
  const before = b.mismatch;
  b.mismatch = overview.protocol === BOT_PROTOCOL ? "" : (overview.protocol || 0) > BOT_PROTOCOL ? "app" : "computer";
  if (b.mismatch) {
    Object.assign(b, { version: overview.version, error: "", loaded: true, tasks: [], decisions: [], cards: [], waiting: [], schedules: [], projects: [], messages: [], routes: [], mood: "off" });
    window.Android?.setBotLive?.(h.id, "");
    if (botView?.host === h) { botView = null; render(); } else if (b.mismatch !== before && activeView() === "tab" && tab === 0) refresh();
    return;
  }
  const known = new Set(b.cards.map(newsMark)), pushed = (list) => list.filter((d) => d.kind === "push" && d.execute === "done").length;
  const fresh = overview.cards.filter((c) => c.kind === "done" && !known.has(newsMark(c)));
  const finished = b.loaded && (fresh.some((c) => wentWell(overview, c)) || pushed(overview.decisions) > pushed(b.decisions));
  Object.assign(b, overview, { error: "", loaded: true, skew: overview.now - Date.now() });
  if (!seenNews(h)) keepSeen(h, b.cards.map(newsMark));
  if (typeof window.Android?.setBotLive === "function") {
    const payload = JSON.stringify({ protocol: overview.protocol, waiting: overview.waiting, tasks: overview.tasks, busy: !!overview.busy });
    if (payload !== b.liveKey) { b.liveKey = payload; window.Android.setBotLive(h.id, payload); }
  }
  if (chat && page.task) {
    b.taskChat = chat;
    // A task that went on has a new number; the page follows it.
    if (view.id !== chat.task) { const old = draftKey(h, view); view.id = chat.task; if (botInputs[old]) { keepDraft(draftKey(h, view), botInputs[old]); keepDraft(old, ""); } }
  } else if (chat) {
    const there = new Set(chat.messages.map((m) => m.key));
    Object.assign(b, { messages: chat.messages, routes: chat.routes, chatLoaded: true });
    b.sending = b.sending.filter((m) => !there.has(m.key));
    keepUnsent(h);
  }
  if (botView?.host === h) paintBot();
  else if (activeView() === "tab" && tab === 0) refresh();
  if (finished && (botView ? botView.host === h && !current : true)) botCheer();
  if (failed) throw failed;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) { for (const h of hosts) if (h.bot) followBot(h); } });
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
  botView = { host: h, stack: [{ page, id }] };
  showBot();
}
function pushBot(page, id) {
  botView.stack.push({ page, id });
  showBot(1);
}
function showBot(from = 0) {
  if (typeof closeSwipe === "function") closeSwipe();
  toast(""); // it was about the page before
  main.className = "";
  paintBot();
  if (from && botMoves()) $("#botList")?.animate([{ opacity: 0, transform: "translateX(" + from * 24 + "px)" }, {}], { duration: 240, easing: botEase });
  readBot(botView.host).catch(() => {});
}
function botBack() {
  if (!botView) return false;
  if (botPage().page === "personaFile" && unsavedPersona()) return true;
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

// ---- keyed painting: a row whose data did not change is left alone ----
/** What is typed and not sent yet, also after the app was closed. */
const botInputs = (() => { try { return JSON.parse(localStorage.botDrafts || "{}"); } catch { return {}; } })();
function keepDraft(key, text) {
  if (text) botInputs[key] = text; else delete botInputs[key];
  try { localStorage.botDrafts = JSON.stringify(botInputs); } catch { /* full: it stays while the app is open */ }
}
function botReconcile(box, items) {
  const old = new Map(botRows(box).map((el) => [el.dataset.key, el])), keys = new Set(items.map((x) => x.key));
  for (const el of [...box.children]) if (el.leaving && keys.has(el.dataset.key)) el.gone();
  // Only what arrives while the user looks moves. A message that was just sent already did.
  const moves = box.settled && botMoves();
  const arrived = [];
  // First let go of what is gone, so that no other row moves.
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
      if (el) { if (next === el) next = fresh; mount(el, ""); el.replaceWith(fresh); }
      else if (!fresh.querySelector(".botSaid:not(.sending),.botEv")) arrived.push(fresh);
      el = fresh;
    }
    if (el === next) next = skip(next.nextElementSibling);
    else box.insertBefore(el, next);
  }
  // One or two new rows rise in. More than that is history or a reconnect: show it at once. Rows are visible and usable from the start.
  if (moves && arrived.length < 4) for (const el of arrived) el.animate([{ opacity: .35, transform: "translateY(14px)" }, {}], { duration: 380, easing: botEase });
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
  if (b.loaded && $("#botList") && (view.page === "chat" ? b.chatLoaded : view.page !== "task" || b.taskChat?.task === view.id)) $("#botList").settled = true;
  paintFace(h);
  const note = $("#botNote");
  const text = !h.online ? "连接断开了，正在重连。电脑上的活照常做。" : b.error ? "电脑上的 Bot 没有回应，正在重试。" : "";
  if (note && note.textContent !== text) note.textContent = text;
  if (note) note.hidden = !text;
}
const backButton = () => testid(ib("chevron-left", back, "返回", "round"), "back");
const botListHTML = (id, cls = "", data = "") => '<p id="botNote" role="status" hidden></p><div id="botList" class="' + cls + '" data-testid="' + id + '" ' + data + "></div>";
/** Above the terminal of a task or a helper, in place of the header of the user's own agents. */
const botTerminalHead = (p) => '<header class="botTop">' + testid(ib("chevron-left", leave, "返回", "round"), "back") + '<div class="botName still clip" data-testid="terminal-title"><b class="clip">' + esc(p.name) + ' · 终端</b></div><span class="grow"></span>' + ib("ellipsis", () => menu(p), "更多", "round") + "</header>";
const botHead = (title, more = "") => '<header class="botTop">' + backButton() + "<h1>" + esc(title) + "</h1>" + more + "</header>";

// ---- composer ----
const botComposer = (hint) => '<div class="botComposer">' + ib("plus", attachToBot, "添加附件", "round") +
  '<textarea id="botDraft" data-testid="bot-composer" rows="1" placeholder="' + hint + '"></textarea>' +
  ib("mic", dictateToBot, "语音", "round") + tbtn("bot-hush", '<i class="botSquare"></i>', () => botAct("chat.stop"), "round", "停止回答") + tbtn("bot-send", icon("arrow-up"), sendToBot, "round botGo", "发送") + "</div>";
const draftKey = (h, view) => "say-" + botWho(h) + "-" + view.page + (view.id ?? "");
const sayKey = () => draftKey(botView.host, botPage());
function bindComposer(h) {
  const d = $("#botDraft");
  if (!d) return;
  const key = d.dataset.key = sayKey();
  d.value = botInputs[key] || "";
  d.oninput = () => {
    keepDraft(key, d.value);
    d.style.height = "24px";
    d.style.height = Math.min(120, d.scrollHeight) + "px";
    d.closest(".botComposer").classList.toggle("nonempty", !!d.value.trim());
  };
  d.oninput();
}
/** Speech and uploads finish later: the text goes where it was started, also when another page is open by then. */
function addToDraft(text, key) {
  const d = $("#botDraft");
  if (!text) return;
  if (d?.dataset.key !== key) { keepDraft(key, (botInputs[key] || "") + text); return; }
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
  const d = $("#botDraft"), text = d.value.trim(), view = botPage();
  if (!text) return;
  // Kept as unsent before the box is emptied.
  const sent = sayToBot(text, view.page === "task" ? { task: view.id } : {});
  d.value = "";
  d.oninput();
  await sent;
}
/** The key stays the same on every try, so the host takes the words once. */
async function sayToBot(text, { task } = {}) {
  const h = botView.host, message = { key: uid(), text, task, at: Date.now(), ...(!task && botView.scope ? { project: botView.scope } : {}) };
  h.bot.sending.push(message);
  keepUnsent(h);
  if (!task) botView.scope = "";
  paintBot();
  botToBottom(true);
  await deliverToBot(h, message);
}
async function deliverToBot(h, message) {
  message.failed = false;
  paintBot();
  try {
    await (message.task ? botCall(h, "task.message", { id: message.task, text: message.text, key: message.key })
      : botCall(h, "chat.send", { text: message.text, key: message.key, ...(message.project ? { project: message.project } : {}) }));
    message.arrived = true;
    keepUnsent(h);
    await readBot(h).catch(() => {});
    if (message.task) h.bot.sending = h.bot.sending.filter((m) => m !== message);
  } catch (e) { message.failed = e.message || String(e); }
  paintBot();
}
function dropUnsent(h, message) {
  h.bot.sending = h.bot.sending.filter((m) => m !== message);
  keepUnsent(h);
  paintBot();
}
/** The words that are on their way to a task, whichever version they were written for. */
const unsentFor = (h, t) => h.bot.sending.filter((m) => m.task && (t.versions || [t.id]).includes(m.task));
/** For a task that is gone nothing can be sent; the words then go to the bot. */
const homeless = (h) => h.bot.loaded ? h.bot.sending.filter((m) => m.task && m.failed && !h.bot.tasks.some((t) => (t.versions || [t.id]).includes(m.task))) : [];
const sendingItems = (h, list) => list.map((m) => ({ at: Infinity, row: botItem("k-" + m.key, [m.text, m.failed], () => '<div class="botSaid sending">' + esc(m.text) + "</div>" +
  (m.failed ? '<div class="botFailed">' + tbtn("bot-resend", "没发出去，点这里重试", () => { if (homeless(h).includes(m)) { m.task = undefined; m.key = uid(); } return deliverToBot(h, m); }, "red") + btn("不发了", () => dropUnsent(h, m), "sub") + "</div>" : "")) }));

// ---- cards ----
const botPlan = (t) => '<span class="botPlan' + (overWell(t) ? " good" : "") + '">' + t.view.plan.map((s) => '<span class="' + esc(s.state) + '">' + esc(s.name) + "</span>").join("") + "</span>";
const botBar = (t) => '<span class="botBar' + (overWell(t) ? " good" : "") + '">' + t.view.plan.map((s) => '<i class="' + esc(s.state) + '"></i>').join("") + "</span>";
/** How a task ended. What goes on says so in its own words. */
const botEnded = (t) => t.view.live ? "" : overWell(t) ? '<em class="botDone">✓ ' + esc(t.view.name) + "</em>" : '<em class="botOver">' + (t.view.tone === "green" ? "没全做完" : esc(t.view.name)) + "</em>";
const terminalButton = (h, t) => t.view.terminal ? tbtn("task-terminal", ">_", () => openBotTerminal(h, t.id), "round mono", t.title + " 的终端") : "";
const fileKinds = { html: "网页", htm: "网页", svg: "图片", png: "图片", jpg: "图片", jpeg: "图片", gif: "动图", webp: "图片", apk: "安装包" };
const fileKind = (path) => fileKinds[path.split(".").pop().toLowerCase()] || "文件";
const isPicture = (path) => ["图片", "动图"].includes(fileKind(path));
async function openBotFile(h, path) {
  toast("正在打开…");
  await call("preview", { id: h.id, path, dark: !document.documentElement.classList.contains("sLight") });
  toast("");
}
/** What a task made for the user to look at: the first picture is shown, the rest are rows. One that cannot be shown is a row too. */
const botPictures = new Map(); // a card's picture -> its data, "" while it loads, null when it cannot be shown
const pictureMark = (h, c, path) => h.id + ":" + c.id + ":" + path;
function pictureHTML(h, c, path) {
  const mark = pictureMark(h, c, path), src = botPictures.get(mark), name = path.split("/").pop();
  if (src === undefined) {
    botPictures.set(mark, "");
    if (botPictures.size > 24) botPictures.delete(botPictures.keys().next().value);
    call("picture", { id: h.id, path }).then((data) => {
      if (typeof data !== "string" || !data.startsWith("data:image/")) throw Error("no picture");
      botPictures.set(mark, data);
      for (const el of document.querySelectorAll('[data-picture="' + CSS.escape(mark) + '"]')) showPicture(el, data);
    }).catch(() => { botPictures.set(mark, null); if (botView?.host === h) paintBot(); });
  }
  return tbtn("bot-picture", src ? '<img alt="" src="' + esc(src) + '">' : "", () => openBotFile(h, path), "botPicture" + (src ? "" : " empty"), "打开 " + name, { picture: mark });
}
function showPicture(el, src) {
  el.classList.remove("empty");
  el.innerHTML = '<img alt="" src="' + esc(src) + '">';
  el.querySelector("img").onload = () => botToBottom();
}
const fileRows = (h, files) => files.map((f) => { const name = f.path.split("/").pop(), apk = fileKind(f.path) === "安装包"; return tbtn("bot-file", icon(isPicture(f.path) ? "eye" : "files") + '<span class="grow clip"><b class="clip">' + esc(name) + "</b><small>" + fileKind(f.path) + (apk ? " · 点一下安装" : " · 点开看") + "</small></span>" + icon("chevron-right"), () => (apk ? installFile : openBotFile)(h, f.path), "botFile", (apk ? "安装 " : "打开 ") + name, { path: f.path }); }).join("");
/** A bot message: the app's usual formatting, and addresses the user can tap. */
const botAddress = /(<[^>]+>)|\[([^\]<\n]+)\]\((https?:\/\/[^\s<>()]+)\)|(https?:\/\/(?:(?!&(?:quot|#39|lt|gt);)[^\s<>"'，。；：、！？（）【】「」《》“”‘’])+)/g;
const botRich = (text) => formatChat(text).replace(botAddress, (all, tag, name, named, bare) => {
  if (tag) return tag;
  const url = named || bare.replace(/[.,:;!?)\]*_]+$/, "");
  return '<a href="' + url + '">' + (name || url) + "</a>" + (bare ? bare.slice(url.length) : "");
});
document.addEventListener("click", (e) => {
  const link = e.target.closest?.(".botPage a[href]");
  if (!link) return;
  e.preventDefault();
  if (!window.getSelection()?.toString()) call("link", { url: link.getAttribute("href") }).catch(showError);
});
const botCard = (id, data, about, right, body, before = "") => '<section class="botCard" data-testid="' + id + '" ' + data + ">" + before +
  (about?.title ? tbtn("card-task", "<b>" + esc(about.title) + "</b>" + (about.project ? "<span>" + esc(about.project) + "</span>" : "") + "<em>" + right + "</em>", () => openTaskPage(about.taskId), "botAbout", about.title) : "") + '<div class="botBody">' + body + "</div></section>";
const openTaskPage = (id) => { if (botPage().page !== "task" || botPage().id !== id) pushBot("task", id); };
const botAnswer = (text, off, more = "") => '<div class="botAns' + (off ? " off" : "") + '" data-testid="answered">' + (off ? "" : "<span>你选了</span>") + "<b>" + esc(text) + "</b>" + more + "</div>";
/** Words of the user's own, for a card. */
function wordsSheet(title, hint, action, send, draft) {
  toast("");
  sheet(title, '<label class="field">' + esc(hint) + '<textarea id="botWords" data-testid="words-text" rows="3">' + esc(botInputs[draft] || "") + "</textarea></label>" + tbtn("words-send", action, async () => {
    const box = $("#botWords"), text = box.value.trim();
    if (!text) throw Error("先写几个字");
    // What is being sent does not change under way. It stays as a draft until the computer has it.
    box.readOnly = true;
    try { await send(text); } finally { box.readOnly = false; }
    keepDraft(draft, "");
    if (box.isConnected) dismiss();
  }, "primary"));
  $("#botWords").oninput = (e) => keepDraft(draft, e.target.value);
}
function choiceCard(h, d) {
  const b = h.bot, redo = b.redo === d.id && d.change, open = d.status === "pending" || redo, own = !d.type;
  const answer = async (params) => { b.redo = 0; await botDo(redo ? "decision.change" : "decision.answer", { id: d.id, ...params }, d.id + "-" + (d.answeredAt || 0)); };
  const options = d.options.map((o) => tbtn("choice-option", "<i></i><span><b>" + esc(o.label) + "</b>" + (o.id === d.recommended ? "<em>建议</em>" : "") + (o.detail ? "<small>" + esc(o.detail) + "</small>" : "") + "</span>", () => answer({ option: o.id }),
    "botOption" + (redo && o.id === d.answer ? " on" : ""), "", { "option-id": o.id })).join("");
  return botCard("card-choice", 'data-decision-id="' + d.id + '" data-type="' + (d.type || "ask") + '"', d, open ? "等你选" : "", '<h2 class="selectable">' + esc(d.question) + "</h2>" + (d.reason ? '<p class="botWhy">' + esc(d.reason) + "</p>" : "") +
    (open ? options + (own || d.type === "which" ? tbtn("choice-other", "都不是，我来说", () => wordsSheet(d.question, "写你的决定", "就这样", (text) => answer({ text }), botWho(h) + "-choice-" + d.id), "botOther") : "") + (redo ? btn("不改了", () => { b.redo = 0; paintBot(); }, "botOther") : "")
      : botAnswer(d.answerLabel, d.closed, d.change ? tbtn("choice-change", "改", () => { b.redo = d.id; paintBot(); }, "blue", "改答案") : "")));
}
function confirmCard(h, d) {
  const [question, ...command] = d.question.split("\n");
  return botCard("card-confirm", 'data-decision-id="' + d.id + '"', d, d.status === "pending" ? "等你点" : "", "<h2>" + esc(question) + '</h2><pre class="selectable">' + esc(command.join("\n")) + '</pre><p class="botWhy">' + esc(d.reason) + "</p>" + (d.status === "pending"
    ? tbtn("confirm-allow", "允许这一次", () => botDo("decision.answer", { id: d.id, option: "allow" }), "botPrimary") + tbtn("confirm-deny", "不允许", () => botDo("decision.answer", { id: d.id, option: "deny" }), "botOther") : botAnswer(d.answerLabel, d.closed)));
}
function pushCard(h, d) {
  const state = { wanted: "正在推送…", started: "正在推送…", done: "已推送", failed: "没推上去", denied: "先不推" }[d.execute] || d.answerLabel;
  return botCard("card-push", 'data-decision-id="' + d.id + '"', d, d.status === "pending" ? "等你点" : "", "<h2>" + esc(d.question) + "</h2>" + (d.status === "pending" ? '<p class="botWhy">' + esc(d.reason) + "</p>" +
    tbtn("push-allow", "推送", () => botDo("decision.answer", { id: d.id, option: "allow" }), "botPrimary") + tbtn("push-deny", "先不推", () => botDo("decision.answer", { id: d.id, option: "deny" }), "botOther") : botAnswer(state, true)));
}
const memoryCard = (h, d) => d.status === "undone" ? '<div class="botEv">没有记</div>' : botCard("card-memory", 'data-decision-id="' + d.id + '"', null, "", "<h2>记住了</h2>" + '<p class="botWhy selectable">' + esc(d.question) + '</p><div class="botRow2"><span>' + (d.project ? "只在 " + esc(d.project) + " 里用" : "所有项目都用") + "</span>" +
  tbtn("memory-undo", "不用记", () => botAct("memory.undo", { id: d.id }), "blue") + "</div>");
const codeHTML = (code) => '<div class="botCode selectable">' + esc(code.file) + "\n" + code.text.split("\n").map((l) => /^[-+]/.test(l) ? "<" + (l[0] === "+" ? "u" : "s") + ">" + esc(l) + "</" + (l[0] === "+" ? "u" : "s") + ">" : esc(l)).join("\n") + "</div>";
function resultCard(h, c) {
  const picture = c.files.find((f) => isPicture(f.path) && botPictures.get(pictureMark(h, c, f.path)) !== null), others = c.files.filter((f) => f !== picture), merge = c.kind === "merge", open = merge && !c.outcome;
  const checks = [c.check?.ok ? "检查通过" : "", c.review ? "审查过了" : "", ...c.notes].filter(Boolean).join(" · ");
  const body = "<h2>" + esc(c.headline) + "</h2>" + (c.summary ? '<div class="botWhy selectable">' + botRich(c.summary) + "</div>" : "") + (c.points.length ? "<ul>" + c.points.map((p) => "<li>" + esc(p) + "</li>").join("") + "</ul>" : "") +
    (c.code ? codeHTML(c.code) : "") + (c.deviations ? '<p class="botWhy">和你说的不同：' + esc(c.deviations) + "</p>" : "") + (c.notice ? '<p class="botNotice">' + esc(c.notice) + "</p>" : "") + fileRows(h, others) + (checks ? '<div class="botRow2"><span>' + esc(checks) + "</span></div>" : "") +
    (merge || c.diff.files || c.repos.length ? tbtn("task-diff", "<span>" + (c.diff.files ? Number(c.diff.files) + " 个文件 " + diff({ diff: [c.diff.added, c.diff.removed] }) : c.repos.length + " 个仓库有改动") + '</span><span class="blue">看改动 ›</span>', () => pushBot("diff", c.taskId), "botRow2") : "") +
    (c.next && !c.outcome ? tbtn("card-next", "<span>还没改，只是查</span>" + '<span class="blue">让它改 ›</span>', () => nextStep(c), "botRow2", c.next) : "") +
    (!open ? c.outcome ? botAnswer({ merged: "已合入 " + c.base, again: "接着改了", stopped: "已停下" }[c.outcome] || c.outcome, true) : ""
      : c.merging ? '<div class="botAns off" data-testid="merging" role="status"><b>正在合入 ' + esc(c.base) + "…</b></div>"
        : tbtn("merge-confirm", "合入 " + esc(c.base), () => botDo("task.merge", { id: c.taskId, report: c.id }), "botPrimary") + tbtn("merge-again", "再改改", () => wordsSheet("哪里要改？", "直接说", "让它接着改", (reason) => botDo("task.sendBack", { id: c.taskId, reason, report: c.id }, "back-" + c.id), botWho(h) + "-again-" + c.id), "botOther"));
  return botCard(merge ? "card-merge" : "card-done", 'data-task-id="' + c.taskId + '" data-card-id="' + c.id + '"', c, open ? "等你点" : (c.outcome === "merged" || !merge && !c.outcome && wentWell(h.bot, c) ? '<i class="botDone">✓</i> ' : "") + (c.clock.worked >= 1000 ? "用了 " + botDur(c.clock.worked) : ""), body, picture ? pictureHTML(h, c, picture.path) : "");
}
/** Said in the chat, so that the bot starts it as work that may change something. */
async function nextStep(c) {
  if (botPage().page !== "chat") { botView.stack = [{ page: "chat" }]; showBot(-1); }
  await sayToBot(c.next);
}
const decisionCard = (h, d) => ({ choice: choiceCard, confirm: confirmCard, push: pushCard, memory: memoryCard })[d.kind](h, d);
const decisionItem = (h, d) => ({ at: d.createdAt, row: botItem("decision-" + d.id, [d, h.bot.redo === d.id], () => decisionCard(h, d)) });
const resultItem = (h, c) => ({ at: c.at, row: botItem("card-" + c.id, [c, c.files.map((f) => botPictures.get(pictureMark(h, c, f.path)) === null)], () => resultCard(h, c)) });

// ---- conversation ----
const routeWords = (r) => esc(r.title) + " · " + (r.how === "new" ? "新的事" : "接着做") + (r.project ? " · " + esc(r.project) : "");
/** Where the user's words went. One place is a line; several are a card with how far each is. */
function routeHTML(h, message, routes) {
  const b = h.bot, move = (r) => () => moveSheet(message, r);
  if (routes.length === 1) return '<div class="botRoute">' + tbtn("route-label", "↩ " + routeWords(routes[0]), () => openTaskPage(routes[0].taskId), "clip") + tbtn("route-change", "改", move(routes[0]), "blue", "改这句的归属") + "</div>";
  return '<section class="botCard botLive" data-testid="live-card">' + routes.map((r) => {
    const t = taskOf(b, r.taskId);
    return tbtn("live-row", '<span class="botTwo"><b class="clip">' + esc(r.title) + "</b><small>" + esc(r.project || "") + "</small></span>" + (t ? '<span class="botTwo"><small class="clip">' + esc(t.view.words) + "</small><small>" + botTimer(t) + "</small></span>" + (t.view.live ? botBar(t) : "") : '<span class="botTwo"><small>已经有新的一版</small></span>'),
      () => openTaskPage(r.taskId), "", r.title, { "task-id": r.taskId });
  }).join("") + tbtn("route-change", "分错了，改一下", () => sheet("哪件分错了？", '<div class="botBox">' + routes.map((r) => tbtn("route-pick", '<span class="grow">' + esc(r.title) + "</span>" + arrow, move(r), "botLine")).join("") + "</div>"), "botOther") + "</section>";
}
function moveSheet(message, route) {
  const h = botView.host, others = h.bot.tasks.filter((t) => t.id !== route.taskId), once = uid();
  const to = (task) => async () => { await botDo("chat.move", { message: message.message, from: route.taskId, ...(task ? { task } : {}) }, once + (task || "new")); dismiss(); };
  sheet("这句应该算哪件事？", '<p class="sub">“' + esc(message.text) + '”</p><div class="botBox">' + others.map((t) => tbtn("move-to", '<span class="grow clip">' + esc(t.title) + '<small class="clip">' + esc([t.project, t.view.words].filter(Boolean).join(" · ")) + "</small></span>", to(t.id), "botLine", t.title, { "task-id": t.id })).join("") +
    (route.how === "new" ? "" : tbtn("move-new", '<span class="grow">都不是，新的事</span>', to(0), "botLine")) + "</div>");
}
function chatItems(h) {
  const b = h.bot;
  const rows = [
    ...b.messages.map((m) => {
      if (m.role === "event") return { at: m.at, row: botItem("m-" + m.id, m, () => '<div class="botEv">' + esc(m.text) + "</div>") };
      if (m.role !== "user") return { at: m.at, row: botItem("m-" + m.id, m, () => '<div class="botText botBubble selectable">' + botRich(m.text) + "</div>") };
      const routes = b.routes.filter((r) => r.message === m.message), live = routes.length > 1 ? routes.map((r) => { const t = taskOf(b, r.taskId); return t && [t.view.words, t.view.plan, t.clock]; }) : 0;
      return { at: m.at, row: botItem("m-" + (m.message ? "u" + m.message : m.id), [m.text, m.error, routes, live], () => '<div class="botSaid selectable">' + esc(m.text) + "</div>" + (routes.length ? routeHTML(h, m, routes) : "") +
        (m.error ? '<div class="botFailed" data-testid="unanswered"><span>没处理成：' + esc(m.error) + "</span>" + tbtn("bot-retry", "再试一次", () => botAct("chat.retry", { id: m.id }), "blue") + "</div>" : "")) };
    }),
    ...b.decisions.filter((d) => !d.taskId || d.status === "pending" || !d.closed).map((d) => decisionItem(h, d)), ...b.cards.map((c) => resultItem(h, c)),
  ].sort((x, y) => x.at - y.at).flatMap((x, i, all) => {
    // The time stands above the first row after a pause.
    if (i && x.at - all[i - 1].at < 30 * 60000) return [x.row];
    const today = new Date().toDateString() === new Date(x.at).toDateString();
    return [botItem("at-" + x.at, today, () => '<div class="botEv">' + (today ? "今天 " : botClock(x.at) + " ") + new Date(x.at).toTimeString().slice(0, 5) + "</div>"), x.row];
  });
  return [...rows, ...sendingItems(h, [...h.bot.sending.filter((m) => !m.task), ...homeless(h)]).map((x) => x.row)];
}
function botToBottom(force) {
  const box = $("#botList");
  if (!box || !force && box.stick === false || !["chat", "task"].includes(botPage()?.page)) return;
  // A card taller than the screen starts at its title: the result comes first.
  const last = botRows(box).at(-1), tall = last?.querySelector(".botCard") && last.offsetHeight > box.clientHeight - 24;
  if (tall && box.tallCard === last.dataset.key) return;
  box.tallCard = tall ? last.dataset.key : "";
  box.scrollTop = tall ? last.offsetTop - box.offsetTop - 6 : box.scrollHeight;
}
function botShow(key) {
  const box = $("#botList"), row = botRows(box).find((el) => el.dataset.key === key);
  if (!row) return false;
  box.stick = false;
  box.scrollTop = row.offsetTop - box.offsetTop - 8;
  return true;
}
/** Takes the user to the first thing that waits; answering it brings the next one here. */
const jumpToWaiting = () => { const first = botView.host.bot.waiting[0]; if (first && !botShow(first.target)) toast("这件事已经处理过了"); };
let botTicks = 0;
/** The line next to the face: what waits, or in turn what each task is doing. */
function sayLine(h) {
  const b = h.bot, live = b.tasks.filter((t) => t.view.live), t = live[botTicks % (live.length || 1)];
  if (b.answering || b.sending.some((m) => !m.failed && !m.task)) return "正在想…";
  if (b.waiting.length) return b.waiting.length + (b.decisions.some((d) => d.status === "pending" && d.kind === "choice") ? " 件在等你回话 ↑" : " 件等你点 ↑");
  const news = botNews(h);
  if (news.length) return news.length > 1 ? (news.every((c) => wentWell(b, c)) ? "✓ " + news.length + " 件做好了" : news.length + " 件有结果了") : newsLine(b, news[0]);
  return t ? t.title + "：" + t.view.words : "有事叫我";
}
/** What the line is about: the first thing that waits, or a result that was not seen, or everything in hand. */
function followSay() {
  const h = botView.host, news = botNews(h)[0];
  if (h.bot.waiting.length) jumpToWaiting();
  else if (!news || !botShow("card-" + news.id)) workSheet();
}
function paintSay(h) {
  const say = $("#botSay");
  if (!say) return;
  const text = sayLine(h);
  if (say.textContent !== text) say.textContent = text;
  say.classList.toggle("waits", text.endsWith("↑"));
  say.classList.toggle("good", text.startsWith("✓"));
}
setInterval(() => { if (!document.hidden && botPage()?.page === "chat" && !current) { botTicks++; paintSay(botView.host); } }, 2600);
const byProject = (b, list) => [...b.projects.map((p) => p.name), null].map((name) => [name, list.filter((t) => t.project === name)]).filter(([, tasks]) => tasks.length);
/** Everything in hand, with the way to each terminal. The one place that stops all of it. */
function workSheet() {
  const h = botView.host, b = h.bot, live = b.tasks.filter((t) => t.view.live), news = new Set(botNews(h).map((c) => c.taskId)), list = live.length ? b.tasks.filter((t) => t.view.live || news.has(t.id)) : b.tasks.slice(0, 8);
  sheet(live.length ? "手上的事" : "最近的事", list.length ? '<div class="botWork" data-testid="work-sheet">' + byProject(b, list).map(([name, tasks]) =>
    (name ? btn(icon("folder") + esc(name) + "<span>项目 ›</span>", () => { dismiss(); pushBot("project", name); }, "botGroup") : '<div class="botGroup">不属于项目</div>') + tasks.map((t) =>
      '<div class="botJob" data-task-id="' + t.id + '"><div>' + tbtn("work-task", "<b>" + esc(t.title) + botEnded(t) + "</b><small>" + esc(t.view.words) + "　" + botTimer(t) + "</small>", () => { dismiss(); openTaskPage(t.id); }, "grow", t.title) + terminalButton(h, t) + "</div>" + botPlan(t) + "</div>").join("")).join("") + "</div>" +
    (live.length > 1 ? tbtn("bot-stop-all", "全部停下", stopAllSheet, "botOther red") : "") : '<p class="sub">还没有事。回到聊天里说一句就行。</p>');
}
function stopAllSheet() {
  // One confirmation is about the tasks it names, and its key is its own: a later one is another request.
  const live = botView.host.bot.tasks.filter((t) => t.view.live), once = uid();
  sheet("全部停下？", "<p>" + live.length + " 件会马上停下：" + live.map((t) => "「" + esc(t.title) + "」").join("") + "。改动都留着。</p>" + tbtn("stop-all-confirm", "全部停下", async () => { await botDo("task.stop", { ids: live.map((t) => t.id) }, once); dismiss(); toast("都停下了"); }, "primary danger") + btn("取消", dismiss, "plain"));
}
const stopSheet = (t) => sheet("停下这件？", "<p>「" + esc(t.title) + "」会马上停下，改动都留着，随时能接着做。" + "</p>" + tbtn("stop-confirm", "停下", async () => { await botDo("task.stop", { id: t.id }); dismiss(); }, "primary danger") + btn("取消", dismiss, "plain"));

/** The steps of a task and the helpers its agent called for each. */
function stepsSheet(h, t) {
  const helpers = h.bot.taskChat?.task === t.id ? h.bot.taskChat.helpers : [];
  sheet(t.title, '<div data-testid="steps-sheet">' + t.view.plan.map((s, i) => '<div class="botStep ' + esc(s.state) + '"><i>' + ({ done: "✓", now: "●", wait: "●" }[s.state] || "○") + "</i><div>" + esc(s.name) + helpers.filter((x) => x.step === i).map((x) =>
    x.paneId && x.status === "running" ? tbtn("helper-terminal", "帮手 " + esc(x.name) + " ›", () => openBotTerminal(h, t.id, x.paneId), "blue") : "<small>帮手 " + esc(x.name) + "　" + ({ completed: "做完了", failed: "没做成", cancelled: "停了" }[x.status] || "在做") + "</small>").join("") + "</div></div>").join("") +
    '<p class="sub selectable">' + esc(t.goal) + "</p></div>");
}
/** Its session looks after itself: it goes on, also days later, and sums itself up when it gets long. A new one is for an agent that is on the wrong track. */
function taskMenu(h, t) {
  const once = uid();
  sheet(t.title, '<div class="botBox" data-testid="task-menu">' + tbtn("session-new", '<span class="grow">换新会话<small>它越做越偏时用。会带上目标、你的决定和做好的东西</small></span>' + (t.session === "new" ? icon("check") : ""), async () => {
    await botDo("task.session", { id: t.id, action: "new" }, once);
    dismiss();
    toast(t.view.live ? "换了新会话" : "下次接着改时用新会话");
  }, "botLine") + "</div>" + (t.context === null ? "" : '<p class="sub">这段会话用了 ' + Number(t.context) + "%，太长会自己整理。</p>"));
}
/** What the agent of a finished task said and did. */
function historyHTML(items) {
  return items.map((x) => x.kind === "event" ? '<div class="botEv">' + esc(x.text) + "</div>" : x.kind === "user" ? '<div class="botSaid selectable">' + esc(x.text) + "</div>"
    : x.kind === "agent" ? '<div class="botText botBubble selectable">' + botRich(x.text) + "</div>"
    : '<details class="botStepDone" data-testid="history-' + esc(x.kind) + '"><summary' + (x.failed ? ' class="failed"' : "") + ">" + esc(x.kind === "told" ? "Bot 交代的：" + x.text.split("\n")[0] : x.text.split("\n")[0]) + (x.failed ? "<em>失败</em>" : "") + '</summary><pre class="selectable">' + esc(x.kind === "told" ? x.text : [x.text.includes("\n") ? x.text : "", x.output].filter(Boolean).join("\n\n") || "没有输出") + "</pre></details>").join("");
}

// ---- lists on the other pages ----
const botBox = (rows, none = "还没有") => '<div class="botBox">' + (rows.join("") || '<div class="botLine sub">' + none + "</div>") + "</div>";
const taskRows = (tasks) => tasks.map((t) => '<div class="paneRow botSwipeRow"' + (t.view.live ? "" : ' data-bot-del-task="' + t.id + '"') + ">" + tbtn("task-row", '<span class="grow clip"><span class="clip">' + esc(t.title) + botEnded(t) + '</span><small class="clip">' + esc(t.view.words) + "</small></span><small>" + botTimer(t) + "</small>", () => pushBot("task", t.id), "botLine", t.title, { "task-id": t.id }) + "</div>");
const scheduleRows = (h, list, project) => list.map((s) => '<div class="paneRow botSwipePanel" data-bot-del-schedule="' + s.id + '">' + '<div class="botLine botSwipeBody" data-testid="schedule-row" data-schedule-id="' + s.id + '"><span class="grow">' + esc(s.title) + "<small>" + esc(s.when) + (project && s.project ? " · " + esc(s.project) : "") + "<br>" +
  (s.last ? esc(s.last.time) + "，" + esc(s.last.summary) : s.enabled ? "下次 " + esc(s.nextTime) : "还没跑过") + "</small></span>" + tbtn("schedule-toggle", '<i class="botSwitch"></i>', () => botAct("schedule.toggle", { id: s.id, enabled: !s.enabled }), "", s.title).replace("<button ", '<button role="switch" aria-checked="' + s.enabled + '" ') + "</div></div>");
const memoryRows = (lines, project, view) => lines.map((line) => '<div class="botLine" data-testid="memory-row"><span class="grow selectable">' + esc(line) + "</span>" + tbtn("memory-forget", icon("x"), async () => { await botAct("memory.forget", { text: line, ...(project ? { project } : {}) }); view.data = null; paintBot(); }, "sub", "删掉：" + line) + "</div>");
/** Reads what a page needs besides the overview, once, and again after `view.data = null`. */
function botNeeds(h, view, read) {
  if (view.data || view.asking) return view.data;
  view.asking = true;
  read().then((data) => { view.data = data; }, (e) => {
    // The user may be somewhere else by now.
    const box = botPage() === view && !current && $("#botList");
    if (box) { mount(box, empty("circle-help", "读不到", e.message || String(e), btn("重试", () => { box.sig = ""; paintBot(); }, "blue"))); box.sig = ""; }
  }).finally(() => { view.asking = false; if (view.data && botPage() === view) paintBot(); });
}
const botSection = (title, body) => (title ? '<p class="botSec">' + title + "</p>" : "") + body;
/** A page without rows of its own to keep: painted as one, and only when something in it changed. */
function paintWhole(h, data, html) {
  const box = $("#botList"), sig = JSON.stringify(data);
  box.onscroll ??= () => { if (typeof closeSwipe === "function" && !gesture) closeSwipe(); };
  if (box.sig === sig) return;
  box.sig = sig;
  const top = box.scrollTop;
  mount(box, html());
  box.scrollTop = top;
  bindBotSwipeRows(box, h.bot);
}
const botContext = (h) => Promise.all([botCall(h, "persona.list"), botCall(h, "bot.context")]).then(([persona, context]) => ({ ...persona, ...context }));
const botPages = {
  chat: {
    frame: (h) => '<header class="botTop">' + backButton() + tbtn("bot-about", "<b>Bot</b>" + icon("chevron-right"), () => pushBot("bot"), "botName still", "Bot 的性格和记忆") + '<span class="grow"></span>' +
      tbtn("projects-open", icon("folder"), () => pushBot("projects"), "round", "项目") + tbtn("schedule-open", icon("clock"), () => pushBot("schedules"), "round", "定时") + "</header>" + botListHTML("bot-chat") +
      '<div class="botNow">' + botFace(32, h) + tbtn("bot-say", "", followSay, "grow clip", "现在在做什么").replace("<button ", '<button id="botSay" ') + tbtn("work-open", "", workSheet, "", "手上的事") + '</div><div id="botScope"></div>' + botComposer("跟 Bot 说…"),
    paint(h, b) {
      const box = $("#botList"), items = chatItems(h), live = b.tasks.filter((t) => t.view.live).length, count = $('[data-testid="work-open"]');
      box.onscroll ??= () => { box.stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60; };
      if (!items.length && b.chatLoaded) items.push(botItem("empty", b.projects.length, () => '<div class="empty"><b>想做什么，直接说</b><p>' + (b.projects.length ? "例如“做一个番茄钟网页”，或者说说项目里哪里要改。" : "例如“做一个番茄钟网页”。要改你的项目，先告诉我管哪个目录，例如“管 ~/code/shop”。") + "</p></div>"));
      botReconcile(box, items);
      paintSay(h);
      if (count.textContent !== (live ? live + " 件 ›" : "全部 ›")) count.textContent = live ? live + " 件 ›" : "全部 ›";
      const scope = $("#botScope");
      if (scope.dataset.name !== (botView.scope || "")) { scope.dataset.name = botView.scope || ""; mount(scope, botView.scope ? '<div class="botScope" data-testid="scope">在 ' + esc(botView.scope) + " 里说" + ib("x", () => { botView.scope = ""; paintBot(); }, "取消") + "</div>" : ""); }
      $(".botComposer").classList.toggle("answering", !!b.answering);
      if (botView.focus && b.chatLoaded) {
        botView.focusTries = (botView.focusTries || 0) + 1;
        const there = botShow(botView.focus);
        if (!there && botView.focusTries > 3) toast("这件事已经处理过了");
        if (there || botView.focusTries > 3) { botView.focus = ""; botView.focusTries = 0; return; }
      }
      botToBottom();
    },
  },
  task: {
    frame: () => '<header class="botTop">' + backButton() + '<div class="botName still clip"><b id="botTitle" class="clip"></b></div><span class="grow"></span><span id="botTools"></span></header><button id="botFlow" data-testid="task-steps" aria-label="步骤和帮手"></button>' + botListHTML("task-page") + '<div id="botState"></div>' + botComposer("补充一句…"),
    paint(h, b, view) {
      const t = taskOf(b, view.id), box = $("#botList"), chat = b.taskChat?.task === view.id ? b.taskChat : null;
      if (!t) return b.loaded && !chat ? mount(box, empty("circle-help", "找不到这件事", "它的记录可能已经删了。")) : undefined;
      box.dataset.taskId = view.id;
      box.onscroll ??= () => { box.stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60; };
      if ($("#botTitle").textContent !== t.title) $("#botTitle").textContent = t.title;
      const piece = (el, sig, html) => { if (el.dataset.sig !== sig) { el.dataset.sig = sig; mount(el, html()); } };
      piece($("#botTools"), [t.view.terminal, t.view.history, t.view.live].join(), () => terminalButton(h, t) + (t.view.history ? tbtn("task-history", "看过程", () => pushBot("history", view.id), "botPill") : "") + (t.view.live ? tbtn("task-stop", '<i class="botSquare"></i>', () => stopSheet(taskOf(h.bot, view.id)), "round", "停下这件") : "") + tbtn("task-more", icon("ellipsis"), () => taskMenu(h, taskOf(h.bot, view.id)), "round", "更多"));
      piece($("#botFlow"), JSON.stringify(t.view.plan), () => botPlan(t));
      $("#botFlow").onclick = () => stepsSheet(h, taskOf(h.bot, view.id));
      piece($("#botState"), JSON.stringify([t.view.words, t.clock]), () => '<div class="botNow" data-testid="task-state"><span class="grow clip" data-testid="task-words">' + esc(t.view.words) + "</span><span>" + botTimer(t) + "</span></div>");
      const hint = t.view.live ? "补充一句…" : "接着改…";
      if ($("#botDraft").placeholder !== hint) $("#botDraft").placeholder = hint;
      // Without a connection the page may have no log yet. What the user just wrote still shows.
      botReconcile(box, [...(chat?.log || []).map((x) => x.kind === "ask" ? decisionItem(h, x.decision).row : x.kind === "result" ? resultItem(h, x.card).row
        : botItem(x.id, x.text, () => x.kind === "event" ? '<div class="botEv">' + esc(x.text) + "</div>" : x.kind === "user" ? '<div class="botSaid selectable">' + esc(x.text) + "</div>" : '<div class="botText botBubble selectable">' + botRich(x.text) + "</div>")), ...sendingItems(h, unsentFor(h, t)).map((x) => x.row)]);
      botToBottom();
    },
  },
  history: {
    frame: () => botHead("过程") + botListHTML("history-page", "botHistory"),
    paint(h, b, view) {
      const box = $("#botList"), data = botNeeds(h, view, () => botCall(h, "task.history", { id: view.id })), before = box.scrollHeight - box.scrollTop, first = !box.sig?.includes("items");
      paintWhole(h, data ? ["items", data.from, data.items.length] : null, () => !data ? '<p class="sub">正在读取…</p>' : (data.from ? tbtn("history-older", "看更早的", async () => {
        const older = await botCall(h, "task.history", { id: view.id, before: view.data.from });
        view.data = { from: older.from, items: [...older.items, ...view.data.items] };
        if (botPage() === view) paintBot();
      }, "botOther") : "") + (historyHTML(data.items) || '<p class="sub">没有留下记录。</p>') + '<p class="botSec">只能看。要改就回上一页直接说，它会接着这段做。</p>');
      // It begins at the end, like a terminal. What is read above it moves nothing.
      if (data && view.shown !== data.from) { box.scrollTop = first && view.shown === undefined ? box.scrollHeight : box.scrollHeight - before; view.shown = data.from; }
    },
  },
  diff: {
    frame: () => botHead("改动") + botListHTML("task-diff-view", "botDiffs"),
    paint(h, b, view) {
      const data = botNeeds(h, view, () => botCall(h, "task.diff", { id: view.id }));
      paintWhole(h, !!data, () => data ? diffHTML(data.diff) + (data.truncated ? '<p class="sub">改动太大，只显示前 1 MB。进终端看全部。</p>' : "") : '<p class="sub">正在读取…</p>');
    },
  },
  schedules: {
    frame: () => botHead("定时") + botListHTML("schedule-page"),
    paint: (h, b) => paintWhole(h, b.schedules, () => botBox(scheduleRows(h, b.schedules, true), "还没有定时") + '<p class="botSec">到点先看一眼，没变化就不吵你。左滑可以删除。<br>想加就跟 Bot 说，比如“每天 9:00 看一下 CI，红了告诉我”。</p>'),
  },
  projects: {
    frame: () => botHead("项目") + botListHTML("projects-page"),
    paint(h, b) {
      const loose = b.tasks.filter((t) => !t.project);
      paintWhole(h, [b.projects, loose.map((t) => [t.id, t.title, t.view, t.clock])], () => botBox(b.projects.map((p) => tbtn("project-row", '<span class="sub">' + icon("folder") + '</span><span class="grow clip">' + esc(p.name) + '<small class="clip">' + Number(p.tasks) + " 件事 · " + esc(p.dir) + "</small></span>" + arrow, () => pushBot("project", p.name), "botLine", p.name, { name: p.name })), "还没有。跟 Bot 说“管 ~/code/shop”就加上了") +
        botSection("不属于项目的", botBox(taskRows(loose))) + '<p class="botSec">项目就是电脑上的一个目录，不是另一个 Bot。在 Herdr 里是一个 workspace，每件事是里面的一个 tab。</p>');
    },
  },
  project: {
    frame: (h, view) => botHead(view.id) + botListHTML("project-page"),
    paint(h, b, view) {
      const data = botNeeds(h, view, () => botCall(h, "project.get", { name: view.id })), p = b.projects.find((x) => x.name === view.id), tasks = b.tasks.filter((t) => t.project === view.id), schedules = b.schedules.filter((s) => s.project === view.id);
      if (!p) return b.loaded ? mount($("#botList"), empty("circle-help", "没有这个项目", "它可能已经移除了。")) : undefined;
      paintWhole(h, [p, data, schedules, tasks.map((t) => [t.id, t.title, t.view, t.clock])], () => '<p class="botSec">' + esc(p.dir) + " · Herdr workspace</p>" + tbtn("project-scope", "跟 Bot 说这个项目的事", () => { botView.scope = view.id; botView.stack = [{ page: "chat" }]; showBot(-1); $("#botDraft")?.focus(); }, "botPrimary") +
        botSection("做过的事", botBox(taskRows(tasks))) + (data ? botSection("规矩（写在项目的 AGENTS.md）", botBox([...data.rules.slice(0, view.all ? undefined : 5).map((r) => '<div class="botLine">' + esc(r) + "</div>"), ...(data.rules.length > 5 && !view.all ? [btn("全部 " + data.rules.length + " 条", () => { view.all = true; $("#botList").sig = ""; paintBot(); }, "botLine blue")] : [])])) +
        botSection("Bot 记住的，只在这个项目用", botBox(memoryRows(data.memory, view.id, view))) : "") + (schedules.length ? botSection("定时", botBox(scheduleRows(h, schedules))) : ""));
    },
  },
  bot: {
    frame: (h) => botHead("Bot") + botListHTML("bot-page"),
    paint(h, b, view) {
      const data = botNeeds(h, view, () => botContext(h)), again = () => { view.data = null; };
      paintWhole(h, [data, view.pose, view.compacting, h.online], () => '<div class="botBig">' + botFace(84, h) + "</div>" + botSection("它的表情（点着看）", '<div class="botChips" data-testid="bot-poses">' + Object.entries({ idle: "空闲", think: "在想", busy: "在做", ask: "等你", done: "做完了", stuck: "卡住了", off: "断线" }).map(([pose, name]) =>
        tbtn("bot-pose", name, () => { view.pose = view.pose === pose ? "" : pose; paintBot(); }, view.pose === pose ? "on" : "", "", { pose })).join("") + "</div>") + (!data ? '<p class="sub">正在读取…</p>' :
        botSection("说话方式", '<div class="botChips" data-testid="bot-tones">' + ["短句", "详细点", "活泼"].map((name) => tbtn("bot-tone", name, async () => { await botCall(h, "persona.tone", { name }); again(); paintBot(); }, data.tone === name ? "on" : "")).join("") + "</div>") +
        botSection("记住你的，所有项目都用", botBox(memoryRows(data.memory, "", view), "还没有。跟 Bot 说“以后……”就会记下")) +
        botSection("聊天的上下文", '<div class="botBox botMeterBox" data-testid="bot-context">约 ' + Number(data.percent) + '%<div class="botMeter"><i style="width:' + Number(data.percent) + '%"></i></div><small>满了会自己整理成摘要，聊天记录不会少。每件事另有自己的会话，不占这里。</small><div class="botPair">' + tbtn("bot-compact", view.compacting ? "正在整理…" : "现在整理", () => compactBot(h, view), "botSecondary") +
          tbtn("bot-summary", "看摘要", () => sheet("Bot 现在记着这些", data.summary ? '<div class="botText selectable">' + botRich(data.summary) + "</div>" : '<p class="sub">还没整理过，前面聊的都还原样记着。</p>'), "botSecondary") + "</div></div>") +
        botSection("更多", botBox([tbtn("persona-open", '<span class="grow">直接改文件<small>SOUL.md、USER.md、AGENTS.md</small></span>' + arrow, () => pushBot("persona"), "botLine")]))));
      paintFace(h);
    },
  },
  persona: {
    frame: () => botHead("直接改文件") + botListHTML("persona-page"),
    paint(h, b, view) {
      const data = botNeeds(h, view, () => botCall(h, "persona.list"));
      paintWhole(h, data?.files, () => data ? botBox(data.files.map((f) => tbtn("persona-file", '<span class="grow clip">' + personaNames[f.name][0] + '<small class="clip">' + personaNames[f.name][1] + "</small></span>" + arrow,
        () => { botView.stack.push({ page: "personaFile", id: f.name, before: f.text, text: f.text }); showBot(1); }, "botLine", personaNames[f.name][0], { name: f.name }))) + '<p class="botSec">存好后，下一句话就生效。更新 Bot 不会改掉这些。</p>' : '<p class="sub">正在读取…</p>');
    },
  },
  personaFile: {
    frame: (h, view) => botHead(personaNames[view.id][0], '<span class="grow"></span>' + tbtn("persona-save", "保存", savePersona, "botName still")) + '<p id="botNote" role="status" hidden></p><textarea id="personaText" data-testid="persona-text" aria-label="' + personaNames[view.id][0] + '" spellcheck="false"></textarea>',
    paint(h, b, view) {
      const text = $("#personaText");
      if (text.oninput) return;
      text.value = view.text;
      text.oninput = () => { view.text = text.value; };
    },
  },
};
async function compactBot(h, view) {
  view.compacting = true;
  paintBot();
  try {
    const { done, before, percent } = await botCall(h, "bot.compact");
    sheet(done ? "整理好了" : "不用整理", done ? "<p>" + Number(before) + "% → " + Number(percent) + "%。留下了没做完的事、你定过的、做好的结果。聊天记录都在。</p>" : "<p>聊得还不多，都原样记着。</p>");
  } finally { view.compacting = false; view.data = null; if (botPage() === view) paintBot(); }
}
const personaNames = { "SOUL.md": ["Bot 的性格", "名字、说话的口气"], "USER.md": ["你的偏好", "你说过“记住”和“以后都这样”的事"], "AGENTS.md": ["补充规则", "想让它一直照做的事"] };
async function savePersona() {
  const h = botView.host, view = botPage();
  const box = $("#personaText");
  box.readOnly = true; // what is typed while it is on its way would be lost
  // The host refuses when the file changed on the computer meanwhile.
  try { await botCall(h, "persona.save", { name: view.id, text: view.text, before: view.before }); } finally { box.readOnly = false; }
  if (botPage() !== view) return;
  leavePersona();
  toast("存好了，下一句话就生效");
}
function leavePersona() {
  botView.stack.pop();
  for (const view of botView.stack) view.data = null;
  showBot(-1);
}
function confirmDeleteBotTask(t) {
  question("删除这件事的记录？", "「" + t.title + "」\n只删 Bot 里的记录，不删电脑上的文件或分支。", "删除", async () => {
    await botAct("task.delete", { id: t.id });
    toast("已删除");
  });
}
function confirmDeleteBotSchedule(s) {
  question("删除定时？", "「" + s.title + "」\n删掉后不再按时运行。", "删除", async () => {
    await botAct("schedule.delete", { id: s.id });
    toast("已删除");
  });
}
function bindBotSwipeRows(box, b) {
  if (typeof paneButtons === "undefined") return;
  for (const wrap of box.querySelectorAll("[data-bot-del-task]")) {
    const id = Number(wrap.dataset.botDelTask), t = taskOf(b, id), el = wrap.querySelector(":scope > button");
    if (el && t && !t.view.live) paneButtons.set(el, { title: t.title, remove: () => confirmDeleteBotTask(t) });
  }
  for (const wrap of box.querySelectorAll("[data-bot-del-schedule]")) {
    const id = Number(wrap.dataset.botDelSchedule), s = b.schedules.find((x) => x.id === id);
    const el = wrap.querySelector(":scope > button, :scope > .botSwipeBody");
    if (el && s) paneButtons.set(el, { title: s.title, remove: () => confirmDeleteBotSchedule(s) });
  }
}
/** True when leaving has to wait for an answer about what was typed. */
function unsavedPersona() {
  const view = botPage();
  if (view.text === view.before) return false;
  sheet("还没保存", "<p>刚才改的内容要存下来吗？</p>" + btn("保存", async () => { dismiss(); await savePersona(); }, "primary") + btn("不保存", () => { dismiss(); leavePersona(); }, "plain danger"));
  return true;
}
function diffHTML(text) {
  if (!text.trim()) return empty("files", "还没有改动", "它提交后会显示在这里。");
  return text.split(/^(?=diff --git )/m).filter(Boolean).map((part) => {
    const lines = part.trimEnd().split("\n"), at = lines.findIndex((l) => l.startsWith("@@"));
    const name = (lines.find((l) => l.startsWith("+++ b/"))?.slice(6)) || lines[0].replace(/^diff --git a\/.* b\//, "");
    const body = at < 0 ? '<span class="sub">' + (lines.some((l) => l.startsWith("deleted")) ? "已删除" : "没有可显示的文字改动") + "</span>"
      : lines.slice(at).map((l) => '<span class="' + (l[0] === "+" ? "add" : l[0] === "-" ? "del" : l[0] === "@" ? "hunk" : "") + '">' + (esc(l) || " ") + "</span>").join("");
    return '<section class="botPanel"><h3 class="selectable">' + esc(name) + " " + diff({ diff: ["+", "-"].map((sign) => lines.slice(Math.max(at, 0)).filter((l) => at >= 0 && l[0] === sign).length) }) + '</h3><pre class="selectable">' + body + "</pre></section>";
  }).join("");
}

// ---- terminals: the same SSH connection, the bot's own Herdr session ----
async function botPanes(h) {
  h.botHost ??= Object.create(h, { parent: { value: h }, items: { value: [], writable: true }, socket: { value: "", writable: true } });
  h.botHost.socket = h.home + "/.config/herdr/sessions/" + h.bot.herdrSession + "/herdr.sock";
  h.botHost.items = fromSnapshot(h.botHost, (await rpc(h.botHost, "session.snapshot")).snapshot);
  for (const pane of h.botHost.items) pane.name = h.bot.tasks.find((t) => t.paneId === pane.id)?.title || h.bot.taskChat?.helpers?.find((x) => x.paneId === pane.id)?.name || pane.name;
  return h.botHost.items;
}
async function openBotTerminal(h, id, paneId) {
  let task = taskOf(h.bot, id);
  if (!paneId && !task.paneId) { toast("正在打开终端…"); task = (await botCall(h, "task.open", { id })).task; toast(""); }
  const pane = (await botPanes(h)).find((p) => p.id === (paneId || task.paneId));
  if (!pane) throw Error(paneId ? "这个帮手的终端已经关了" : "终端已经关了，请再试一次");
  dismiss();
  if (botView?.host === h) openPane(pane, "terminal");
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
    '<div class="botSetup">' + botFace(72) + "</div><p>" + (has ? "会更新到最新版并重启 Bot。正在做的活不受影响。"
      : "会在「" + esc(h.name) + "」上装一个常驻的小服务，电脑开着就能接活。派活会用你在 Pi 里登录的模型额度。") + "</p>" +
    '<p class="sub selectable">pi ' + (has ? "update " : "install ") + botPackage + "<br>pi-bot install</p>" +
    tbtn("bot-install", has ? "更新" : "安装", () => runBotSetup(h), "primary") +
    (has ? btn("取消", dismiss, "plain") : btn("不用，别再提示", () => { localStorage["noBot." + h.id] = "1"; dismiss(); refresh(); }, "plain")));
}
async function runBotSetup(h) {
  const title = h.bot ? "正在更新 Bot" : "正在安装 Bot";
  sheet(title, '<div class="botSetup">' + botFace(72) + '</div><p role="status">一般不到一分钟。关掉这个页面也会继续装。</p><pre class="botLog selectable"></pre>');
  const panel = $(".sheet"), failed = (text) => {
    if (!panel.isConnected) return toast("Bot 没有装好");
    sheet("没有装好", '<div class="botSetup">' + botFace(72) + '</div><pre class="botLog selectable">' + esc(text) + "</pre>" + btn("再试一次", () => runBotSetup(h), "primary"));
  };
  let log = "", stays = "";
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
        const ready = await botCall(h, "bot.main").then((x) => { stays = x.protocol === BOT_PROTOCOL ? "" : "更新过了，但和这个 App 还是对不上。" + (x.protocol > BOT_PROTOCOL ? "先更新 App。" : "配套的新版还没发布，过几天再试。"); return !stays; }, () => false);
        if (stays) return failed(stays);
        if (ready) { noteBot(h, true); await readBot(h).catch(() => {}); if (panel.isConnected) { dismiss(); openBot(h); } else toast("Bot 装好了"); return; }
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      return failed("已经装好，但 Bot 没有启动。\n在电脑上看原因：journalctl --user -u pi-bot -n 30\n常见的是模型没有登录，模型写在 ~/.pi/agent/pi-bot.json。");
    }
    failed(log.slice(-600) || "等了 5 分钟还没有装完");
  } catch (e) { failed(e.message || String(e)); }
}

// ---- home ----
/** One way in per computer. What the bot has in hand is inside. */
function botHome() {
  const owners = hosts.filter((h) => h.online && h.bot && hostVisible(h));
  const offers = hosts.filter(offersBot).map((h) => tbtn("bot-offer", botFace(48) + '<span class="grow clip"><b>安装 Bot</b><small class="clip">说一句话，它在「' + esc(h.name) + "」上派活、盯进度</small></span>" + arrow, () => botSetup(h), "botEntry", "安装 Bot")).join("");
  setTimeout(() => owners.forEach(paintFace));
  return owners.map((h) => {
    const b = h.bot, waits = b.waiting.length, name = "<b>Bot" + (owners.length > 1 ? " · " + esc(h.name) : "") + "</b>";
    if (b.mismatch === "app") return tbtn("bot-entry", botFace(48, h) + '<span class="grow">' + name + "<small>电脑上的 Bot 更新，先更新这个 App</small></span>" + arrow, () => openUpdate(), "botEntry", "更新 App", { mismatch: "app" });
    if (b.mismatch) return tbtn("bot-entry", botFace(48, h) + '<span class="grow">' + name + "<small>电脑上的 Bot 要更新，点一下就行</small></span>" + arrow, () => botSetup(h), "botEntry", "更新 Bot", { mismatch: "computer" });
    const live = b.tasks.some((t) => t.view.live), news = botNews(h), latest = b.cards.filter((c) => !c.outcome || c.outcome === "merged").at(-1), result = news.length ? news.at(-1) : latest?.kind === "done" && latest.at > (b.last?.at || 0) ? latest : null;
    const at = b.waiting.at(-1)?.at || result?.at || b.last?.at, good = result && wentWell(b, result), count = news.length ? (news.every((c) => wentWell(b, c)) ? "✓ " + news.length + " 件做好了" : news.length + " 件有结果了") : "";
    const line = live || waits ? [count, live ? b.line : waits + " 件等你点"].filter(Boolean).join(" · ") : news.length > 1 ? count : result ? newsLine(b, result) : b.last?.text?.split("\n")[0] || (b.loaded ? "想做什么，直接说" : "正在读取…");
    return tbtn("bot-entry", botFace(48, h) + '<span class="grow clip">' + name + '<small class="clip' + (good && line.startsWith("✓") ? " botDone" : "") + '">' + esc(line) + "</small></span>" +
      '<span class="botEnd"><small>' + (at ? botClock(at) : "") + "</small>" + (waits ? '<em data-testid="bot-badge" aria-label="' + waits + ' 件在等你">' + waits + "</em>" : "") + "</span>", () => openBot(h), "botEntry", "Bot");
  }).join("") + offers;
}
