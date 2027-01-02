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
/** An eye is one thick line with a bend, so every look flows into the next: start, bend, end around its centre, and the width. */
const botEyes = { open: [0, -9, 0, 0, 0, 9, 10], wide: [0, -8.5, 0, 0, 0, 8.5, 15], focus: [0, -4, 0, 0, 0, 4, 11], smile: [-8, 4, 0, -13, 8, 4, 7.5], worry: [-7, 5, 0, 0, 7, -5, 8], shut: [-8, 0, 0, 0, 8, 0, 6.5] };
/** Colour, eyes, and where the head turns: sideways, up or down, tilted. */
const botPoses = {
  idle: [[148, 156, 167], "open", .12, -.05, 0], think: [[122, 108, 240], "open", .34, -.42, -9], busy: [[35, 145, 255], "focus", 0, .36, 0], ask: [[238, 148, 18], "wide", 0, -.1, 9],
  done: [[34, 169, 88], "smile", 0, -.06, 0], stuck: [[229, 72, 77], "worry", 0, .12, -4], off: [[84, 91, 102], "shut", 0, .3, 0],
};
function botGoal(mood) {
  const [color, eyes, yaw, pitch, tilt] = botPoses[mood];
  return { yaw, pitch, tilt, lid: 1, sx: 1, sy: mood === "off" ? .9 : 1, y: 0, aerial: { off: 5, ask: 17 }[mood] || 13, bend: mood === "off" ? 12 : 0, ...Object.fromEntries([...botEyes[eyes].map((v, i) => ["e" + i, v]), ...color.map((v, i) => ["c" + i, v])]) };
}
const botRand = (a, b) => a + Math.random() * (b - a);
/** Stiffness and damping: lids are at once where they should be, the body swings a little past its place. */
const botSprings = { lid: [900, 52], y: [260, 15], sx: [300, 15], sy: [300, 15], yaw: [95, 15], pitch: [95, 15], tilt: [120, 12] };
/** The robot of one computer. It lives on when the page around its face is painted anew. */
class Robot {
  constructor(mood) { this.mood = mood; this.now = botGoal(mood); this.v = {}; this.extra = {}; this.next = botRand(.6, 2); this.blink = botRand(1, 4); this.shut = 0; }
  /** The colour changes at once, together with the words; a blend of two states would look like a third one. Only the body moves over. */
  set(mood) { if (mood === this.mood) return; this.mood = mood; this.extra = {}; this.next = .3; botPoses[mood][0].forEach((v, i) => { this.now["c" + i] = v; this.v["c" + i] = 0; }); if (mood === "stuck") this.v.tilt = 260; }
  hop(force = 1) { this.v.y = -330 * force; this.now.sy = .8; this.now.sx = 1.14; }
  poke() { this.hop(.9); this.v.tilt = Math.random() < .5 ? 320 : -320; this.shut = .16; }
  /** What it does by itself. Direction and time vary, so that it never looks like a loop. */
  live() {
    const x = this.extra, r = Math.random();
    if (this.mood === "idle") { if (r < .4) { x.yaw = botRand(-.5, .5); x.pitch = botRand(-.2, .16); x.tilt = x.yaw * 10; this.next = botRand(.9, 2.2); } else if (r < .8) { this.extra = {}; this.next = botRand(2.5, 6); } else { this.extra = { tilt: r < .9 ? 11 : -11, pitch: -.12 }; this.next = botRand(1, 1.8); } }
    else if (this.mood === "think") { x.yaw = x.yaw < 0 ? .05 : botRand(-.78, -.6); x.tilt = x.yaw < 0 ? 17 : 0; this.next = botRand(1.1, 2.1); }
    else if (this.mood === "busy") { x.yaw = botRand(-.34, .34); x.pitch = r < .16 ? -.42 : 0; this.next = botRand(.6, 1.4); }
    else if (this.mood === "ask") { this.hop(.5); x.tilt = x.tilt ? 0 : -18; this.next = botRand(2.4, 4); }
    else if (this.mood === "done") { x.tilt = botRand(-7, 7); this.next = botRand(2, 5); }
    else if (this.mood === "stuck") { x.yaw = botRand(-.25, .25); x.tilt = botRand(-4, 8); this.next = botRand(2, 4); }
    else this.next = 60;
  }
  /** Moves on by `dt` seconds. False once it is still: then nothing has to be drawn until `rest()` is over. */
  step(dt) {
    if ((this.next -= dt) < 0) this.live();
    if ((this.blink -= dt) < 0) { this.blink = Math.random() < .2 ? .3 : botRand(2, 5.5); if (["idle", "think", "busy", "ask"].includes(this.mood)) this.shut = .09; }
    const to = botGoal(this.mood);
    for (const k of ["yaw", "pitch", "tilt"]) to[k] += this.extra[k] || 0;
    if (this.shut > 0) { this.shut -= dt; to.lid = .08; }
    let moves = this.shut > 0;
    for (const k in to) {
      const [stiff, damp] = botSprings[k] || [150, 23], v = (this.v[k] || 0) + ((to[k] - this.now[k]) * stiff - (this.v[k] || 0) * damp) * dt, size = /^[ce]|tilt|^y$|aerial|bend/.test(k) ? .05 : .002;
      this.v[k] = v; this.now[k] += v * dt;
      if (Math.abs(to[k] - this.now[k]) > size || Math.abs(v) > size * 12) moves = true;
    }
    if (this.now.y > 2.5) { this.now.y = 2.5; this.v.y *= -.2; }
    return moves;
  }
  rest() { return Math.max(.03, Math.min(this.next, this.blink)); }
  still(mood) { this.mood = mood; this.now = botGoal(mood); this.v = {}; this.extra = {}; }
  /** The attributes of its parts, in the order of `botSVG`. */
  shape() {
    const n = this.now, w = 40 * n.sx, h = 34 * n.sy, cy = 90 - h + n.y, top = cy - h, fill = "rgb(" + [n.c0, n.c1, n.c2].map((v) => Math.max(0, Math.min(255, Math.round(v)))) + ")", transform = "rotate(" + n.tilt.toFixed(2) + " 50 " + (cy + h / 2).toFixed(2) + ")", f = (v) => v.toFixed(1);
    let d = "";
    for (let i = 0; i < 40; i++) { const a = i / 40 * 2 * Math.PI, c = Math.cos(a), z = Math.sin(a); d += (i ? "L" : "M") + f(50 + w * Math.sign(c) * Math.abs(c) ** .645) + " " + f(cy + h * Math.sign(z) * Math.abs(z) ** .645); }
    // The eyes sit on a ball: turned away they come closer together and get narrower.
    const eyes = [-1, 1].map((side) => { const a = n.yaw + side * .42, x = 50 + Math.sin(a) * w * .92, y = cy - h * .06 + Math.sin(n.pitch) * h * .72, narrow = Math.max(.35, Math.cos(a) / .913), px = (v) => f(x - side * v * narrow), py = (v) => (y + v * n.lid).toFixed(2);
      return { d: "M" + px(n.e0) + " " + py(n.e1) + "Q" + px(n.e2) + " " + py(n.e3) + " " + px(n.e4) + " " + (y + n.e5 * n.lid + .01).toFixed(2), "stroke-width": f(n.e6 * (.72 + .28 * narrow) * Math.max(.45, Math.min(1, n.lid * .6 + .4))), transform }; });
    const tip = 50 + n.bend + Math.max(-16, Math.min(16, -(this.v.tilt || 0) * .05 - (this.v.yaw || 0) * 4));
    return [{ d: "M50 " + f(top + 3) + "Q50 " + f(top - n.aerial / 2) + " " + f(tip) + " " + f(top - n.aerial), stroke: fill, transform }, { cx: f(tip), cy: f(top - n.aerial), fill, transform }, { d: d + "Z", fill, transform }, ...eyes];
  }
}
const botSVG = (robot) => { const parts = ['path fill="none" stroke-width="5" stroke-linecap="round"', 'circle r="5.5"', 'path class="botBody"', ...[1, 2].map(() => 'path class="botEye" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round"')]; return '<svg viewBox="0 0 100 100">' + robot.shape().map((part, i) => "<" + parts[i] + " " + Object.entries(part).map(([k, v]) => k + '="' + v + '"').join(" ") + "/>").join("") + "</svg>"; };
const botRobots = new Map(); // one per computer
function botRobot(h) { const mood = botMood(h); let robot = botRobots.get(h.id); if (!robot) botRobots.set(h.id, robot = new Robot(mood)); if (botMoves()) robot.set(mood); else robot.still(mood); return robot; }
function botFace(size, host) {
  const robot = host ? botRobot(host) : new Robot("idle");
  return '<span class="botFace" ' + (host ? 'data-host="' + esc(host.id) + '" ' : "") + 'data-mood="' + robot.mood + '" style="--s:' + size + 'px" aria-hidden="true">' + botSVG(robot) + "</span>";
}
const shownFaces = () => document.hidden || current ? [] : [...main.querySelectorAll(".botFace[data-host]")].filter((face) => botRobots.has(face.dataset.host));
let botDrawing = 0, botResting = 0, botDrawn = 0;
/** Draws while something moves, then sleeps until the robot wants to do something. */
function botWake() { clearTimeout(botResting); if (!botDrawing) { botDrawn = 0; botDrawing = requestAnimationFrame(botFrame); } }
function botFrame(t) {
  botDrawing = 0;
  const faces = shownFaces(), dt = Math.min(.034, botDrawn ? (t - botDrawn) / 1000 : .016);
  botDrawn = t;
  if (!faces.length) return;
  let moves = false, rest = 60;
  for (const face of faces) {
    const robot = botRobots.get(face.dataset.host);
    if (botMoves()) { moves = robot.step(dt / 2) || moves; moves = robot.step(dt / 2) || moves; rest = Math.min(rest, robot.rest()); }
    robot.shape().forEach((part, i) => { const el = face.firstChild.children[i]; for (const k in part) el.setAttribute(k, part[k]); });
  }
  if (moves) botDrawing = requestAnimationFrame(botFrame);
  else if (botMoves()) botResting = setTimeout(() => { for (const robot of botRobots.values()) { robot.next -= rest; robot.blink -= rest; } botWake(); }, rest * 1000);
}
/**
 * What the bot is at. Only what matters most is told: no connection, an answer on its way, trouble, the user's turn, a result
 * not seen yet, at work, at rest. The face, the line next to it and the home page all show this one in one colour. `tail` is
 * what else is going on, `end` the part of the words that a long title must not push out, and `hints` count what a more important state would hide.
 */
function botNow(h) {
  const b = h.bot, waits = b.waiting.length;
  if (!h.online || b.error || b.mismatch) return { mood: "off", text: h.online ? "电脑上的 Bot 没有回应" : "连接断开了" };
  const live = b.tasks.filter((t) => t.view.live), red = live.filter((t) => t.view.tone === "red"), work = live.filter((t) => ["blue", "grey"].includes(t.view.tone));
  const news = botFresh(h), bad = news.filter((c) => !wentWell(b, c)), good = news.length - bad.length;
  const tail = (n) => n > 0 ? "另有 " + n + " 件在做" : "", say = (mood, text, more) => ({ mood, text, hints: [...(waits && mood !== "ask" ? [["ask", waits + " 项等你"]] : []), ...(good && mood !== "done" ? [["done", "✓ " + good + " 件"]] : [])], ...more });
  // `said` are the user's last words until the host is at them: reads that began earlier do not know them yet.
  if (b.answering || b.said || b.sending.some((m) => !m.failed && !m.arrived && !m.task)) return say("think", "正在想…");
  if (!b.loaded) return say("idle", "正在读取…");
  if (red.length) return say("stuck", red.length > 1 ? red.length + " 件卡住了" : red[0].title + "：" + red[0].view.words);
  if (bad.length) return say("stuck", bad.length > 1 ? bad.length + " 件没做完" : bad[0].title + "：没做完", { end: bad.length > 1 ? "" : "：没做完", at: bad.at(-1).at, card: bad[0] });
  if (waits) return say("ask", waits + " 项等你处理", { at: b.waiting.at(-1).at });
  if (good) return say("done", "✓ " + (good > 1 ? good + " 件" : news[0].title) + "做好了", { end: "做好了", at: news.at(-1).at, card: news[0], tail: tail(work.length) });
  if (live.length) { const first = work.find((t) => t.view.tone === "blue") || live[0]; return say("busy", first.title + "：" + first.view.words, { tail: tail(live.length - 1) }); }
  return b.mood === "think" ? say("think", "正在想…") : say("idle", "有事叫我");
}
const botMood = (h) => botView?.host === h && botPage()?.pose || botNow(h).mood;
function paintFace(h) {
  if (!h.bot) return;
  const { mood } = botRobot(h);
  for (const face of main.querySelectorAll('.botFace[data-host="' + CSS.escape(h.id) + '"]')) face.dataset.mood = mood;
  botWake();
}
/** Once per result, when it comes. */
function botCheer() {
  if (botMoves()) for (const face of shownFaces()) botRobots.get(face.dataset.host).hop(1.2);
  botWake();
}
document.addEventListener("click", (e) => {
  const face = e.target.closest?.(".botNow .botFace, .botBig .botFace"), robot = face && botMoves() && botRobots.get(face.dataset.host);
  if (robot) { robot.poke(); botWake(); }
});

// ---- results the user has not seen yet ----
/** Whether the work behind a result was finished. An agent can also report a part, or that it cannot be done. */
const reportedWell = (t) => !t?.report?.status || t.report.status === "done";
const wentWell = (b, c) => reportedWell(taskOf(b, c.taskId));
const overWell = (t) => t.view.tone === "green" && reportedWell(t);
const newsMark = (c) => c.id + ":" + c.at, newsStore = (h) => "botSeen." + botWho(h), newsSeen = new Map(); // also here, for a phone whose storage is full
function seenNews(h) { const name = newsStore(h); if (!newsSeen.has(name)) try { newsSeen.set(name, JSON.parse(localStorage[name] || "null")); } catch { newsSeen.set(name, null); } return newsSeen.get(name); }
const keepSeen = (h, marks) => { newsSeen.set(newsStore(h), marks); try { localStorage[newsStore(h)] = JSON.stringify(marks); } catch { /* full: it is told once more after the next start */ } };
/**
 * Merged work is no news: the user tapped it. What was there before this phone kept count is none either, nor is the result
 * of an earlier round: a task that goes on has a new number, and the list has only the newest.
 */
const isNews = (b, c) => c.kind === "done" && !c.outcome && !!taskOf(b, c.taskId);
function botNews(h) {
  const seen = seenNews(h);
  return seen ? h.bot.cards.filter((c) => isNews(h.bot, c) && !seen.includes(newsMark(c))) : [];
}
/** In the chat a result stays green for a moment after it was seen. That only changes the look: leaving loses nothing. */
const NEWS_GLOW = 2000;
function botFresh(h) {
  const news = botNews(h), { glow } = h.bot;
  if (!(glow?.until > Date.now()) || botView?.host !== h || botPage()?.page !== "chat") return news;
  return h.bot.cards.filter((c) => news.includes(c) || glow.marks.has(newsMark(c)) && isNews(h.bot, c));
}
const titleShows = (box, c) => { const at = box.querySelector('[data-card-id="' + c.id + '"] h2')?.getBoundingClientRect(), view = box.getBoundingClientRect(); return !!at && at.top >= view.top - 4 && at.bottom <= view.bottom + 4; };
/**
 * Opening the chat is seeing all its results, opening a task is seeing that one. In the open chat a new one counts when the
 * user follows at the end, or has its title on the screen. Nothing counts under a sheet, in the background or while the
 * page is not read yet; a notification leads to one thing and leaves the others.
 */
function seeNews() {
  const h = botView?.host, b = h?.bot, box = $("#botList"), view = botPage(), chat = view?.page === "chat";
  if (!b?.loaded || !h.online || b.error || !box || current || document.hidden || overlay.childElementCount || botView.focus) return;
  if (chat ? !b.chatLoaded : view.page !== "task" || b.taskChat?.task !== view.id) return;
  const seen = botNews(h).filter((c) => !chat ? c.taskId === view.id : botView.arriving || box.stick !== false && c.at - b.skew > botView.since || titleShows(box, c));
  if (botView.read) botView.arriving = false;
  if (!seen.length) return;
  const there = new Set(b.cards.map(newsMark)), marks = seen.map(newsMark);
  keepSeen(h, [...seenNews(h).filter((m) => there.has(m)), ...marks]);
  for (const c of seen) window.Android?.clearBotNotice?.(h.id, "done:" + c.id);
  if (!chat) return;
  for (const m of marks) botView.shown.add(m);
  b.glow = { marks: new Set([...(b.glow?.until > Date.now() ? b.glow.marks : []), ...marks]), until: Date.now() + NEWS_GLOW };
  const look = () => { if (botView?.host === h && !current) { paintFace(h); paintSay(h); } };
  look();
  setTimeout(look, NEWS_GLOW + 50);
}
setInterval(seeNews, 1000); // after a sheet closed, the app came back or the user scrolled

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
    if (botView?.host === h) paintBot(); else if (!botView && activeView() === "tab" && tab === 0) refresh();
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
  const page = view?.page === "chat" ? {} : view?.page === "task" ? { task: view.id } : null, heard = b.said?.arrived && b.said;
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
    if (botView?.host === h) { botView = null; render(); } else if (b.mismatch !== before && activeView() === "tab" && tab === 0) refresh();
    return;
  }
  const known = new Set(b.cards.map(newsMark)), pushed = (list) => list.filter((d) => d.kind === "push" && d.execute === "done").length;
  const fresh = overview.cards.filter((c) => c.kind === "done" && !known.has(newsMark(c)));
  const finished = b.loaded && (fresh.some((c) => wentWell(overview, c)) || pushed(overview.decisions) > pushed(b.decisions));
  // What these pages show can change while they are open, such as when the conversation was summed up.
  for (const page of botView?.host === h ? botView.stack : []) if (page.page === "context" && b.chat !== overview.chat || page.page === "bot" && b.last?.id !== overview.last?.id) page.stale = true;
  Object.assign(b, overview, { error: "", loaded: true, skew: overview.now - Date.now() });
  // The host answers now, or is through with it. Until then the words wait there, and its mood is "think".
  if (heard && b.said === heard && (overview.answering || overview.mood !== "think")) b.said = null;
  if (!seenNews(h)) keepSeen(h, b.cards.map(newsMark));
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
  if (botView?.host === h && chat && !page.task) botView.read = true;
  if (botView?.host === h) paintBot();
  else if (activeView() === "tab" && tab === 0) refresh();
  if (finished && (botView ? botView.host === h && !current : true)) botCheer();
  if (failed) throw failed;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) { botWake(); for (const h of hosts) if (h.bot) followBot(h); } });
/** Runs an action on the host, then shows its result without waiting for the next event. */
async function botAct(method, params) {
  const h = botView.host;
  const result = await botCall(h, method, params);
  await readBot(h).catch(() => {});
  return result;
}

// ---- navigation ----
/** `focus` is the one thing a notification is about. Without it the user comes to see everything. */
function openBot(h, page = "chat", id, focus = "") {
  if (current) stopDetail();
  dismiss();
  botView = { host: h, stack: [{ page, id }], focus, arriving: page === "chat" && !focus, since: Date.now(), shown: new Set() };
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
  openBot(h, "chat", undefined, pane);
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
  seeNews();
  const note = $("#botNote");
  const text = !h.online ? "连接断开了，正在重连。电脑上的活照常做。" : b.error ? "电脑上的 Bot 没有回应，正在重试。" : "";
  if (note && note.textContent !== text) note.textContent = text;
  if (note) note.hidden = !text;
}
const backButton = () => testid(ib("chevron-left", back, "返回", "round"), "back");
const botListHTML = (id, cls = "", data = "") => '<p id="botNote" role="status" hidden></p><div id="botList" class="' + cls + '" data-testid="' + id + '" ' + data + "></div>";
/** The task in this terminal is over: one can look, but words go through its page, where the Bot follows them. */
const onlyLooks = (p) => !!p?.host.parent?.bot?.tasks.some((t) => t.paneId === p.id && !t.view.live);
/** Above the terminal of a task or a helper, in place of the header of the user's own agents. */
const botTerminalHead = (p) => '<header class="botTop">' + testid(ib("chevron-left", leave, "返回", "round"), "back") + '<div class="botName still clip" data-testid="terminal-title"><b class="clip">' + esc(p.name) + ' · ' + (onlyLooks(p) ? "只能看" : "终端") + '</b></div><span class="grow"></span>' + ib("ellipsis", () => menu(p), "更多", "round") + "</header>";
const botHead = (title, more = "") => '<header class="botTop">' + backButton() + "<h1>" + esc(title) + "</h1>" + more + "</header>";

// ---- composer ----
const botComposer = (hint) => '<div class="botComposer">' + ib("plus", attachToBot, "添加附件", "round") +
  '<textarea id="botDraft" data-testid="bot-composer" rows="1" placeholder="' + hint + '"></textarea>' +
  ib("mic", dictateToBot, "语音", "round") + tbtn("bot-hush", '<i class="botSquare"></i>', () => botAct("chat.stop"), "round", "停止回答") + tbtn("bot-send", icon("arrow-up"), sendToBot, "round botGo", "发送") + '</div><div id="botModel"></div>';
// ---- models ----
const levelOrder = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
const sayModel = (m) => m.modelName + (m.thinking && m.thinking !== "off" ? " · " + m.thinking : "");
/** A session changes its model when it rests. One that is over does so when it goes on. */
const switchWhen = (t) => t.view?.live === false ? "下次接着做时" : "这轮完了";
/** The model of this page, below what one writes. An older service tells none. */
function paintModel(now, next, open) {
  const el = $("#botModel"), text = now?.modelName ? sayModel(now) + (next ? "　" + switchWhen(now) + "换成 " + sayModel(next) : "") : "";
  if (!el || el.dataset.text === text) return;
  el.dataset.text = text;
  mount(el, text ? tbtn("model-open", '<span class="clip">' + esc(text) + "</span>" + icon("chevron-down"), open, "botModel", "换模型，现在是 " + text) : "");
}
/** A row that slides sideways starts where the chosen one is. */
function showChosen(row) { const on = row?.querySelector(".on"); if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2; }
/** Up and down chooses the model, sideways how deep it thinks. Nothing counts before the button. */
async function modelSheet(h, { of, title, note, fits = () => true }) {
  toast("正在读取…");
  const all = await botCall(h, "model.list"); toast("");
  const models = all.models.filter(fits), own = of === "bot" ? all.bot : of === "tasks" ? all.tasks || all.pi : { model: taskOf(h.bot, of)?.nextModel?.model || taskOf(h.bot, of)?.model || all.pi?.model, thinking: taskOf(h.bot, of)?.nextModel?.thinking || taskOf(h.bot, of)?.thinking };
  const providers = [...new Set(models.map((m) => m.provider))], order = levelOrder;
  let model = models.find((m) => m.model === own?.model) || models[0], level = own?.thinking || all.pi?.thinking || "medium", follows = of === "tasks" && !!all.pi && !all.tasks; // new tasks can follow Pi
  if (!model) return toast("电脑上的 Pi 还没登录能用的模型");
  // A model without this level takes the nearest one below.
  const levelFor = (m) => m.levels.includes(level) ? level : m.levels.filter((x) => order.indexOf(x) <= order.indexOf(level)).at(-1) || m.levels[0];
  sheet(title, '<div data-testid="model-sheet"><div class="botChips oneRow modelFrom"></div><div class="modelWheel" role="listbox" aria-label="模型"></div><div class="modelLevel"></div><p class="sub">' + esc(note) + '</p><div class="modelUse">' +
    tbtn("model-use", "就用它", async () => {
      await botCall(h, "model.set", follows ? { of, model: null } : { of, model: model.model, thinking: levelFor(model) });
      await modelChosen(h, of, follows ? null : { model: model.model, modelName: model.name, thinking: levelFor(model) });
    }, "primary") + "</div></div>");
  const panel = $(".sheet"), wheel = panel.querySelector(".modelWheel"), row = 46;
  const paintLevel = () => {
    const now = levelFor(model), at = model.levels.indexOf(now);
    mount(panel.querySelector(".modelLevel"), model.levels.length < 2 ? '<p class="sub">这个模型不能调思考深度</p>' : '<label class="botSlide" data-testid="model-level"><span>思考深度<b>' + now + '</b></span><input type="range" min="0" max="' + (model.levels.length - 1) + '" step="1" value="' + at + '" aria-label="思考深度" aria-valuetext="' + now + '"></label><div class="modelEnds">' + model.levels.map((x) => "<span>" + x + "</span>").join("") + "</div>");
    const input = panel.querySelector(".modelLevel input");
    if (input) input.oninput = () => { level = model.levels[input.value]; input.closest("label").querySelector("b").textContent = level; input.setAttribute("aria-valuetext", level); };
  };
  const choose = (m) => {
    if (m === model && wheel.querySelector('[aria-selected="true"]')) return;
    model = m;
    for (const el of wheel.querySelectorAll("button")) el.setAttribute("aria-selected", el.dataset.model === m.model);
    paintLevel();
  };
  const paintFrom = () => {
    const standard = of === "tasks" && all.pi ? tbtn("model-default", "Default（" + esc(sayModel(all.pi)) + "）", () => { follows = true; paintFrom(); }, follows ? "on" : "") : "";
    mount(panel.querySelector(".modelFrom"), standard + (providers.length < 2 && !standard ? "" : providers.map((name) => tbtn("model-from", esc(name), () => { follows = false; if (name !== model.provider) model = models.find((m) => m.provider === name); paintFrom(); }, !follows && name === model.provider ? "on" : "", "", { from: name })).join("")));
    showChosen(panel.querySelector(".modelFrom"));
    wheel.hidden = follows;
    if (follows) { wheel.onscroll = null; mount(panel.querySelector(".modelLevel"), '<p class="sub">跟随电脑上 Pi 的默认设置。在 Pi 里改了默认模型，新任务也跟着变。</p>'); return; }
    const list = models.filter((m) => m.provider === model.provider), first = model;
    mount(wheel, list.map((m, i) => tbtn("model-row", esc(m.name), () => wheel.scrollTo({ top: i * row, behavior: botMoves() ? "smooth" : "auto" }), "", "", { model: m.model }).replace("<button ", '<button role="option" ')).join(""));
    wheel.onscroll = () => choose(list[Math.max(0, Math.min(list.length - 1, Math.round(wheel.scrollTop / row)))]);
    wheel.scrollTop = list.indexOf(first) * row;
    choose(first);
    paintLevel();
  };
  paintFrom();
}
/** Tells what came of it, not what was asked for: a session can refuse, and the connection can be lost. */
async function modelChosen(h, of, chosen) {
  for (const page of botView?.stack || []) if (page.page === "bot") page.data = null;
  const read = await readBot(h).then(() => true, () => false), t = taskOf(h.bot, of), name = chosen ? sayModel(chosen) : "Default";
  dismiss();
  if (botView?.host === h) paintBot();
  toast(of === "tasks" ? "新任务默认用 " + name : of === "bot" ? "Bot 换成 " + name + " 了" : !read || !t ? "已经告诉电脑了，还没收到结果" : !t.started ? "开始做时就用 " + name : t.nextModel ? switchWhen(t) + "就换成 " + name : t.model === chosen.model ? "换成 " + name + " 了" : "没换成 " + name + "，还用原来的");
}
const botModelSheet = (h) => modelSheet(h, { of: "bot", title: "Bot 用的模型", note: "下一句起一直用它。前面的聊天都在，它会重新读一遍，会多花些额度。", fits: (m) => !m.own });
const taskModelSheet = (h, t) => modelSheet(h, { of: t.id, title: "这件事用的模型", note: "只管这件事，不改默认。" + (t.started ? "会话不断，它会把前面的重新读一遍" + (t.context > 30 ? "，这件聊得长了，会多花些额度。" : "。") : "") });
const newTaskModelSheet = (h) => modelSheet(h, { of: "tasks", title: "新任务默认用的模型", note: "只管以后新派的任务，已经有的不变。派活时你点名了别的模型，就听你的。" });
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
  if (!message.task) h.bot.said = message;
  paintBot();
  try {
    await (message.task ? botCall(h, "task.message", { id: message.task, text: message.text, key: message.key })
      : botCall(h, "chat.send", { text: message.text, key: message.key, ...(message.project ? { project: message.project } : {}) }));
    message.arrived = true;
    keepUnsent(h);
    await readBot(h).catch(() => {});
    if (message.task) h.bot.sending = h.bot.sending.filter((m) => m !== message);
  } catch (e) { message.failed = e.message || String(e); if (h.bot?.said === message) h.bot.said = null; }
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
  const body = "<h2>" + esc(c.headline) + "</h2>" + (c.summary ? '<div class="botText selectable">' + botRich(c.summary) + "</div>" : "") + (c.points.length ? "<ul>" + c.points.map((p) => "<li>" + esc(p) + "</li>").join("") + "</ul>" : "") +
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
  return '<section class="botCard botLive" data-testid="live-card">' + liveRows(b, routes) + tbtn("route-change", "分错了，改一下", () => sheet("哪件分错了？", '<div class="botBox">' + routes.map((r) => tbtn("route-pick", '<span class="grow">' + esc(r.title) + "</span>" + arrow, move(r), "botLine")).join("") + "</div>"), "botOther") + "</section>";
}
function liveRows(b, routes) {
  return routes.map((r) => {
    const t = taskOf(b, r.taskId);
    return tbtn("live-row", '<span class="botTwo"><b class="clip">' + esc(r.title) + "</b><small>" + esc(r.project || "") + "</small></span>" + (t ? '<span class="botTwo"><small class="clip">' + esc(t.view.words) + "</small><small>" + botTimer(t) + "</small></span>" + (t.view.live ? botBar(t) : "") : '<span class="botTwo"><small>已经有新的一版</small></span>'),
      () => openTaskPage(r.taskId), "", r.title, { "task-id": r.taskId });
  }).join("");
}
function moveSheet(message, route) {
  const h = botView.host, others = h.bot.tasks.filter((t) => t.id !== route.taskId), once = uid();
  const to = (task) => async () => { await botDo("chat.move", { message: message.message, from: route.taskId, ...(task ? { task } : {}) }, once + (task || "new")); dismiss(); };
  sheet("这句应该算哪件事？", '<p class="sub">“' + esc(message.text) + '”</p><div class="botBox">' + others.map((t) => tbtn("move-to", '<span class="grow clip">' + esc(t.title) + '<small class="clip">' + esc([t.project, t.view.words].filter(Boolean).join(" · ")) + "</small></span>", to(t.id), "botLine", t.title, { "task-id": t.id })).join("") +
    (route.how === "new" ? "" : tbtn("move-new", '<span class="grow">都不是，新的事</span>', to(0), "botLine")) + "</div>");
}
/** The service tells events only in words. */
const startsAfresh = (m) => m.role === "event" && m.text.startsWith("开了新会话");
/** What the bot no longer knows is folded away, except what still waits for the user, is being done, or was not seen before this visit. */
function foldOlder(b, rows, line, unseen) {
  const at = rows.indexOf(line), waits = new Set([...b.waiting.map((w) => w.target), ...b.cards.filter((c) => unseen.has(newsMark(c))).map((c) => "card-" + c.id)]), old = rows.slice(0, at), after = rows.slice(at + 1);
  const kept = old.filter((x) => waits.has(x.row.key)).map((x) => ({ ...x, at: line.at }));
  const inHand = (list) => new Set(list.flatMap((x) => x.routes || []).map((r) => r.taskId)), shown = new Set([...inHand(after), ...b.waiting.map((w) => w.taskId)]);
  const live = [...inHand(old)].map((id) => taskOf(b, id)).filter((t) => t?.view.live && !shown.has(t.id));
  if (live.length) kept.push({ at: line.at, row: botItem("still", live.map((t) => [t.id, t.title, t.view, t.clock]), () => '<section class="botCard botLive" data-testid="still-live">' + liveRows(b, live.map((t) => ({ taskId: t.id, title: t.title, project: t.project }))) + "</section>") });
  const open = { at: line.at, row: botItem("older", 0, () => tbtn("chat-older", "看之前的聊天 ›", showOlder, "botOther")) };
  return [...(old.length > kept.length ? [open] : []), line, ...kept, ...after];
}
function showOlder() {
  const box = $("#botList"), key = botRows(box).find((el) => el.querySelector(".botFresh")).dataset.key;
  botView.older = true;
  paintBot();
  botShow(key);
  box.scrollTop -= box.clientHeight / 2; // what came before is in sight
}
function chatItems(h, older = botView.older) {
  const b = h.bot, fresh = b.messages.findLast(startsAfresh);
  let rows = [
    ...b.messages.map((m) => {
      if (startsAfresh(m)) return { at: m.at, id: m.id, line: true, row: botItem("m-" + m.id, m, () => '<div class="botEv botFresh" data-testid="chat-fresh"><span>新会话 ' + (new Date().toDateString() === new Date(m.at).toDateString() ? "" : botClock(m.at) + " ") + new Date(m.at).toTimeString().slice(0, 5) + "</span></div>") };
      if (m.role === "event") return { at: m.at, row: botItem("m-" + m.id, m, () => '<div class="botEv">' + esc(m.text) + "</div>") };
      if (m.role !== "user") return { at: m.at, row: botItem("m-" + m.id, m, () => '<div class="botText botBubble selectable">' + botRich(m.text) + "</div>" + (m.files?.length ? '<div class="botMade">' + fileRows(h, m.files) + "</div>" : "")) };
      const routes = b.routes.filter((r) => r.message === m.message), live = routes.length > 1 ? routes.map((r) => { const t = taskOf(b, r.taskId); return t && [t.view.words, t.view.plan, t.clock]; }) : 0;
      return { at: m.at, routes, row: botItem("m-" + (m.message ? "u" + m.message : m.id), [m.text, m.error, routes, live], () => '<div class="botSaid selectable">' + esc(m.text) + "</div>" + (routes.length ? routeHTML(h, m, routes) : "") +
        (m.error ? '<div class="botFailed" data-testid="unanswered"><span>没处理成：' + esc(m.error) + "</span>" + tbtn("bot-retry", "再试一次", () => botAct("chat.retry", { id: m.id }), "blue") + "</div>" : "")) };
    }),
    ...b.decisions.filter((d) => !d.taskId || d.status === "pending" || !d.closed).map((d) => decisionItem(h, d)), ...b.cards.map((c) => resultItem(h, c)),
  ].sort((x, y) => x.at - y.at);
  if (fresh && !older) rows = foldOlder(b, rows, rows.find((x) => x.line && x.id === fresh.id), new Set([...botNews(h).map(newsMark), ...botView.shown]));
  rows = rows.flatMap((x, i, all) => {
    // The time stands above the first row after a pause. A new conversation tells its own.
    if (x.line || x.row.key === "older" || i && x.at - all[i - 1].at < 30 * 60000) return [x.row];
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
  const box = $("#botList"), find = () => botRows(box).find((el) => el.dataset.key === key);
  let row = find();
  if (!row && botPage()?.page === "chat" && !botView.older) {
    const all = chatItems(botView.host, true);
    if (all.some((x) => x.key === key)) { botView.older = true; botReconcile(box, all); row = find(); }
  }
  if (!row) return false;
  box.stick = false;
  box.scrollTop = row.offsetTop - box.offsetTop - 8;
  return true;
}
/** Takes the user to the first thing that waits; answering it brings the next one here. */
const jumpToWaiting = () => { const first = botView.host.bot.waiting[0]; if (first && !botShow(first.target)) toast("这件事已经处理过了"); };
/** What the line is about: the first thing that waits, or a result that was not seen, or everything in hand. */
function followSay() {
  const { mood, card } = botNow(botView.host);
  if (mood === "ask") jumpToWaiting();
  else if (!card || !botShow("card-" + card.id)) workSheet();
}
function paintSay(h) {
  const say = $("#botSay");
  if (!say) return;
  const { mood, text, end = "", hints = [] } = botNow(h), line = text + (mood === "ask" ? " ↑" : ""), box = $("#botHints"), sig = JSON.stringify(hints);
  if (say.textContent !== line) mount(say, '<span class="clip">' + esc(line.slice(0, line.length - end.length)) + "</span>" + (end ? "<b>" + esc(end) + "</b>" : ""));
  say.dataset.mood = mood;
  // How many are at work stands at the end of the line already.
  if (box.dataset.sig !== sig) { box.dataset.sig = sig; mount(box, hints.map(([kind, words]) => tbtn("bot-hint", words, kind === "ask" ? jumpToWaiting : () => { const c = botFresh(h).find((c) => wentWell(h.bot, c)); if (c) botShow("card-" + c.id); }, "", "", { mood: kind })).join("")); }
}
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
  sheet(t.title, '<div class="botBox" data-testid="task-menu">' + tbtn("session-new", '<span class="grow">这件事换新会话<small>它越做越偏时用。保留目标、你的决定和做好的东西</small></span>' + (t.session === "new" ? icon("check") : ""), async () => {
    await botDo("task.session", { id: t.id, action: "new" }, once);
    dismiss();
    toast(t.view.live && t.started ? "换了新会话" : t.view.live ? "还没开始，开始时就是新会话" : "下次接着改时用新会话");
  }, "botLine") + "</div>" + (t.context === null ? "" : '<p class="sub">这段会话用了 ' + Number(t.context) + "%，太长会自动压缩。</p>"));
}
/** What went back and forth: on the left who told the agent something, on the right what the agent of the task answered. */
function talkItem(h, x) {
  if (x.side === "event") return botItem(x.id, x.text, () => '<div class="botEv">' + esc(x.text) + "</div>");
  const row = x.decision ? decisionItem(h, x.decision).row : x.card ? resultItem(h, x.card).row : botItem(x.id, x, () => talkBody(x));
  const who = x.side === "agent" ? "任务" : x.side === "user" ? "你" : "Bot", what = { dispatch: "派活", return: "退回", pass: "核对", plan: { new: "计划", changed: "计划改了" }[x.how] || "进度", ask: "提问", report: "汇报" }[x.kind];
  const proof = x.card && x.report?.verification ? '<details class="botMore"><summary>怎么验证的</summary><p class="selectable">' + esc(x.report.verification) + "</p></details>" : "";
  return { key: row.key, sig: row.sig + who + proof, html: () => '<div class="botTalk ' + x.side + '" data-testid="talk-' + esc(x.kind) + '"><p class="botWho">' + who + (what ? " · " + what : "") + "　" + new Date(x.at).toTimeString().slice(0, 5) + "</p>" + row.html() + proof + "</div>" };
}
/** What an agent still says after a report mostly repeats it. That is folded, until somebody says something new to it. */
function foldClosing(talk) {
  let reported = false;
  return talk.map((x) => {
    if (x.kind === "report") reported = true;
    else if (x.side === "user" || ["dispatch", "return", "note", "plan", "ask"].includes(x.kind)) reported = false;
    return reported && x.kind === "agent" ? { ...x, closing: true } : x;
  });
}
function talkBody(x) {
  const more = (title, text) => text ? '<details class="botMore"><summary>' + title + '</summary><p class="selectable">' + esc(text) + "</p></details>" : "";
  if (x.side === "user") return '<div class="botSaid selectable">' + esc(x.text) + "</div>";
  if (x.kind === "plan") {
    const at = x.step ?? x.at; // an older service has only `at`
    const list = '<ol class="botStepsSaid">' + x.steps.map((name, i) => '<li class="' + (i < at ? "done" : i === at ? "now" : "") + '">' + esc(name) + "</li>").join("") + "</ol>", done = x.steps[at - 1];
    // The plan is shown once. After that only what moved, unless the plan itself changed.
    return '<div class="botBubble selectable">' + (x.how !== "step" ? list : (done ? '<b class="botDone">✓ ' + esc(done) + "</b>" : "") + (x.note || !x.steps[at] ? "" : "　接着" + esc(x.steps[at]))) + (x.note ? '<p class="botStepNote">' + esc(x.note) + "</p>" : "") + "</div>";
  }
  if (x.kind === "report") {
    const r = x.report, state = x.checking ? "Bot 在核对" : "没通过，接着改了";
    return '<section class="botCard"><div class="botBody"><h2>' + esc(r.headline || r.summary) + "</h2>" + (r.headline ? '<div class="botText selectable">' + botRich(r.summary) + "</div>" : "") + (r.points.length ? "<ul>" + r.points.map((p) => "<li>" + esc(p) + "</li>").join("") + "</ul>" : "") +
      (r.deviations ? '<p class="botWhy">和要求不同：' + esc(r.deviations) + "</p>" : "") + '<div class="botRow2"><span>' + state + "</span></div></div></section>" + more("怎么验证的", r.verification);
  }
  if (x.closing) return '<details class="botMore" data-testid="talk-closing"><summary>收尾的话</summary><div class="botText botBubble selectable">' + botRich(x.text) + "</div></details>";
  return '<div class="botText botBubble selectable">' + botRich(x.text) + "</div>" + (x.kind === "pass" ? more("为什么通过", x.reason) : "") + (x.full && x.full !== x.text ? more("看发出去的原文", x.full) : "");
}

// ---- lists on the other pages ----
const botBox = (rows, none = "还没有") => '<div class="botBox">' + (rows.join("") || '<div class="botLine sub">' + none + "</div>") + "</div>";
const taskRows = (tasks) => tasks.map((t) => '<div class="paneRow botSwipeRow"' + (t.view.live ? "" : ' data-bot-del-task="' + t.id + '"') + ">" + tbtn("task-row", '<span class="grow clip"><span class="clip">' + esc(t.title) + botEnded(t) + '</span><small class="clip">' + esc(t.view.words) + "</small></span><small>" + botTimer(t) + "</small>", () => pushBot("task", t.id), "botLine", t.title, { "task-id": t.id }) + "</div>");
const scheduleRows = (h, list, project) => list.map((s) => '<div class="paneRow botSwipePanel" data-bot-del-schedule="' + s.id + '">' + '<div class="botLine botSwipeBody" data-testid="schedule-row" data-schedule-id="' + s.id + '"><span class="grow">' + esc(s.title) + "<small>" + esc(s.when) + (project && s.project ? " · " + esc(s.project) : "") + "<br>" +
  (s.last ? esc(s.last.time) + "，" + esc(s.last.summary) : s.enabled ? "下次 " + esc(s.nextTime) : "还没跑过") + "</small></span>" + tbtn("schedule-toggle", '<i class="botSwitch"></i>', () => botAct("schedule.toggle", { id: s.id, enabled: !s.enabled }), "", s.title).replace("<button ", '<button role="switch" aria-checked="' + s.enabled + '" ') + "</div></div>");
const memoryRows = (lines, project, view) => lines.map((line) => '<div class="botLine" data-testid="memory-row"><span class="grow selectable">' + esc(line) + "</span>" + tbtn("memory-forget", icon("x"), async () => { await botAct("memory.forget", { text: line, ...(project ? { project } : {}) }); view.data = null; paintBot(); }, "sub", "删掉：" + line) + "</div>");
/** Reads what a page needs besides the overview, once, and again after `view.data = null`, or behind what it shows when `stale`. */
function botNeeds(h, view, read) {
  if (view.data && !view.stale || view.asking) return view.data;
  const mark = view.mark;
  view.asking = true;
  view.stale = false;
  // What the user set meanwhile is newer than this answer.
  read().then((data) => { if (view.mark === mark) view.data = data; }, (e) => {
    if (view.data) return; // the next change asks again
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
const botContext = (h) => Promise.all([botCall(h, "persona.list"), botCall(h, "bot.context"), h.bot.model ? botCall(h, "model.list") : null]).then(([persona, context, models]) => ({ ...persona, ...context, models }));
const botPages = {
  chat: {
    frame: (h) => '<header class="botTop">' + backButton() + tbtn("bot-about", "<b>Bot</b>" + icon("chevron-right"), () => pushBot("bot"), "botName still", "Bot 的性格和记忆") + '<span class="grow"></span>' +
      tbtn("projects-open", icon("folder"), () => pushBot("projects"), "round", "项目") + tbtn("schedule-open", icon("clock"), () => pushBot("schedules"), "round", "定时") + "</header>" + botListHTML("bot-chat") +
      '<div class="botNow">' + botFace(32, h) + tbtn("bot-say", "", followSay, "grow clip", "现在在做什么").replace("<button ", '<button id="botSay" ') + '<span id="botHints"></span>' + tbtn("work-open", "", workSheet, "", "手上的事") + '</div><div id="botScope"></div>' + botComposer("跟 Bot 说…"),
    paint(h, b) {
      const box = $("#botList"), items = chatItems(h), live = b.tasks.filter((t) => t.view.live).length, count = $('[data-testid="work-open"]');
      box.onscroll ??= () => { box.stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60; };
      if (!items.length && b.chatLoaded) items.push(botItem("empty", b.projects.length, () => '<div class="empty"><b>想做什么，直接说</b><p>' + (b.projects.length ? "例如“做一个番茄钟网页”，或者说说项目里哪里要改。" : "例如“做一个番茄钟网页”。要改你的项目，先告诉我管哪个目录，例如“管 ~/code/shop”。") + "</p></div>"));
      botReconcile(box, items);
      paintSay(h);
      paintModel(b.model, null, () => botModelSheet(h));
      if (count.textContent !== (live ? "进行中 " + live + " ›" : "全部 ›")) count.textContent = live ? "进行中 " + live + " ›" : "全部 ›";
      const scope = $("#botScope");
      if (scope.dataset.name !== (botView.scope || "")) { scope.dataset.name = botView.scope || ""; mount(scope, botView.scope ? '<div class="botScope" data-testid="scope">在 ' + esc(botView.scope) + " 里说" + ib("x", () => { botView.scope = ""; paintBot(); }, "取消") + "</div>" : ""); }
      $(".botComposer").classList.toggle("answering", !!b.answering);
      if (botView.focus && b.chatLoaded) {
        botView.focusTries = (botView.focusTries || 0) + 1;
        const there = botShow(botView.focus);
        if (!there && botView.focusTries > 3) toast("这件事已经处理过了");
        if (there || botView.focusTries > 3) { botView.focus = ""; botView.focusTries = 0; return; }
      }
      const first = botView.arriving && b.chatLoaded && botNews(h)[0];
      botToBottom(!!first);
      if (first && !titleShows(box, first)) botShow("card-" + first.id);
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
      piece($("#botTools"), [t.view.terminal, t.view.live].join(), () => terminalButton(h, t) + (t.view.live ? tbtn("task-stop", '<i class="botSquare"></i>', () => stopSheet(taskOf(h.bot, view.id)), "round", "停下这件") : "") + tbtn("task-more", icon("ellipsis"), () => taskMenu(h, taskOf(h.bot, view.id)), "round", "更多"));
      piece($("#botFlow"), JSON.stringify(t.view.plan), () => botPlan(t));
      $("#botFlow").onclick = () => stepsSheet(h, taskOf(h.bot, view.id));
      piece($("#botState"), JSON.stringify([t.view.words, t.clock]), () => '<div class="botNow" data-testid="task-state"><span class="grow clip" data-testid="task-words">' + esc(t.view.words) + "</span><span>" + botTimer(t) + "</span></div>");
      paintModel(t.modelName ? t : b.model && { modelName: "Pi 默认模型" }, t.nextModel, () => taskModelSheet(h, taskOf(h.bot, view.id)));
      const hint = t.view.live ? "补充一句…" : "接着改…";
      if ($("#botDraft").placeholder !== hint) $("#botDraft").placeholder = hint;
      // Without a connection the page may have no log yet. What the user just wrote still shows. An older service has only the log.
      botReconcile(box, [...foldClosing(chat?.talk || (chat?.log || []).map((x) => ({ ...x, side: x.kind === "user" || x.kind === "event" ? x.kind : "agent", ...(x.kind === "result" ? { kind: "report", report: null } : {}) }))).map((x) => talkItem(h, x)), ...sendingItems(h, unsentFor(h, t)).map((x) => x.row)]);
      botToBottom();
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
        botSection("Bot 记住的，只在这个项目用", botBox(memoryRows(data.memory, view.id, view))) : "") + (schedules.length ? botSection("定时", botBox(scheduleRows(h, schedules))) : "") +
        botSection("更多", botBox([tbtn("project-aliases", '<span class="grow clip">别的叫法<small class="clip">' + esc((p.aliases || []).join("、") || "还没有，例如“商城”") + "</small></span>" + arrow, () => aliasSheet(h, p), "botLine")])) +
        tbtn("project-remove", "不再管这个项目", () => question("不再管这个项目？", "「" + p.name + "」\n只是 Bot 不再管它，电脑上的目录和代码都不动。Bot 给它记住的事会删掉。", "移除", async () => { await botDo("project.remove", { name: p.name }); back(); toast("已移除"); }), "botOther red"));
    },
  },
  bot: {
    frame: (h) => botHead("Bot") + botListHTML("bot-page"),
    paint(h, b, view) {
      const data = botNeeds(h, view, () => botContext(h)), again = () => { view.data = null; };
      paintWhole(h, [data, view.pose, view.compacting, h.online], () => '<div class="botBig">' + botFace(84, h) + "</div>" + (!data ? '<p class="sub">正在读取…</p>' :
        (data.models ? botSection("模型", botBox([["bot", "Bot 自己", h.bot.model, botModelSheet], ["tasks", "新任务默认", data.models.tasks ? { modelName: data.models.models.find((m) => m.model === data.models.tasks.model)?.name || data.models.tasks.model, thinking: data.models.tasks.thinking } : data.models.pi, newTaskModelSheet]].map(([of, name, m, open]) => [of, name, !m ? "还没设" : of === "tasks" && !data.models.tasks ? "Default（" + sayModel(m) + "）" : sayModel(m), open]).map(([of, name, text, open]) =>
          tbtn("model-" + of, '<span class="grow">' + name + "<small>" + esc(text) + "</small></span>" + arrow, () => open(h), "botLine")))) : "") +
        botSection("聊天的上下文", botBox([tbtn("context-open", '<span class="grow">用了 ' + usedPercent(data) + "%<small>看用量、压缩" + (data.parts ? "、Bot 开新会话" : "") + "</small></span>" + arrow, () => pushBot("context"), "botLine")])) +
        (data.kits ? botSection("工具", botBox([tbtn("kits-open", '<span class="grow clip">能用的工具<small class="clip">' + esc(data.kits.join("、") || "还没有") + "</small></span>" + arrow, () => pushBot("kits"), "botLine")])) : "") +
        botSection("说话方式", '<div class="botChips" data-testid="bot-tones">' + ["短句", "详细点", "活泼"].map((name) => tbtn("bot-tone", name, async () => { await botCall(h, "persona.tone", { name }); again(); paintBot(); }, data.tone === name ? "on" : "")).join("") + "</div>") +
        botSection("记住你的，所有项目都用", botBox(memoryRows(data.memory, "", view), "还没有。跟 Bot 说“以后……”就会记下")) +
        botSection("更多", botBox([tbtn("persona-open", '<span class="grow">直接改文件<small>SOUL.md、USER.md、AGENTS.md</small></span>' + arrow, () => pushBot("persona"), "botLine")])) +
        botSection("Bot 的表情，点着看", '<div class="botPoses">' + botFace(42, h) + '<div class="botChips oneRow" data-testid="bot-poses">' + Object.entries({ idle: "空闲", think: "在想", busy: "在做", ask: "等你", done: "做完了", stuck: "卡住了", off: "断线" }).map(([pose, name]) =>
          tbtn("bot-pose", name, () => { view.pose = view.pose === pose ? "" : pose; paintBot(); }, view.pose === pose ? "on" : "", "", { pose })).join("") + "</div></div>")));
      showChosen($(".botPoses .oneRow"));
      paintFace(h);
    },
  },
  context: {
    frame: () => botHead("聊天的上下文") + botListHTML("context-page"),
    paint(h, b, view) {
      const data = botNeeds(h, view, () => botCall(h, "bot.context"));
      paintWhole(h, [data, view.compacting], () => {
        if (!data) return '<p class="sub">正在读取…</p>';
        const count = (n) => Number(n).toLocaleString("en-US"), parts = data.parts ? [["rules", "规则、习惯和工具"], ["summary", "前面聊天的摘要"], ["chat", "你和 Bot 说的话"], ["tasks", "任务的状态和汇报"]].filter(([name]) => data.parts[name] > 0) : []; // an older service tells only the percentage
        return '<div class="botBox botMeterBox" data-testid="bot-context"><b class="botUsed">' + usedPercent(data) + "%</b>" + (parts.length ? "<small>已用 " + count(data.tokens) + " / " + count(data.auto) + " token（" + aboutSize(data.tokens) + "）</small>" : "") +
          '<div class="botMeter">' + (parts.length ? parts.map(([name]) => '<i class="' + name + '" style="width:' + data.parts[name] / Math.max(data.auto, data.tokens) * 100 + '%"></i>').join("") : '<i style="width:' + Number(data.percent) + '%"></i>') + "</div>" +
          parts.map(([name, label]) => '<p class="botPart"><i class="' + name + '"></i><span class="grow">' + label + "</span>约 " + count(data.parts[name]) + "</p>").join("") + "</div>" +
          '<div class="botPair">' + tbtn("bot-compact", view.compacting ? "正在压缩…" : "现在压缩", () => compactBot(h, view), "botSecondary") + (data.parts ? tbtn("bot-new", "Bot 开新会话", () => newBotTalk(h, view), "botSecondary") : "") + "</div>" + (data.parts ? '<p class="botSec">Bot 开新会话：不再带着前面的聊天，之前的会收起来，不会删除。任务、项目和记住的习惯都保留。</p>' : "") +
          (data.most ? contextLimits(h, view, data) : "") + '<p class="botSec">' + (data.most ? "压缩就是把较早的聊天写成摘要，最近说的保留原话。阈值越大，记得越全，也越费额度。" : "满了会自动压缩成摘要。") + "聊天记录一直都在。每件事的会话是分开的，这里只有它的状态和汇报。</p>" +
          botSection("摘要", data.summary ? '<div class="botBox botMeterBox"><div class="botText selectable" data-testid="bot-summary">' + botRich(data.summary) + "</div></div>" : botBox([], "还没压缩过，前面聊的都原样记着"));
      });
    },
  },
  kits: {
    frame: () => botHead("Bot 的工具", '<span class="grow"></span>' + tbtn("kits-more", icon("plus") + "添加", () => pushBot("kitsAdd"), "botName still")) + botListHTML("kits-page"),
    paint(h, b, view) {
      const data = botNeeds(h, view, () => botCall(h, "kits.list")), used = data?.kits.filter((k) => k.on);
      paintWhole(h, [data, view.gone], () => !data ? '<p class="sub">正在读取…</p>' : botBox(used.map((k) => '<div class="paneRow botSwipeRow" data-bot-del-kit="' + esc(k.name) + '">' + tbtn("kit-row", '<span class="grow clip">' + esc(k.name) + '<small class="clip">' + esc(k.text) + "</small></span>" + (k.fresh.length ? '<em class="botNew">有新内容</em>' : ""), () => kitSheet(h, k), "botLine", k.name) + "</div>"), "还没有。点右上角添加") +
        '<p class="botSec">左滑删除，只是 Bot 不再用，Pi 里还在。下一句话生效。</p>' + (view.gone ? '<div class="botGone" data-testid="kit-gone"><span class="grow">已删除 ' + esc(view.gone) + "</span>" + tbtn("kit-undo", "撤销", () => changeKit(h, "add", view.gone), "blue") + "</div>" : ""));
    },
  },
  kitsAdd: {
    frame: () => botHead("添加工具") + '<input id="kitFind" class="botFind" data-testid="kit-find" type="search" placeholder="搜索" aria-label="搜索工具" autocomplete="off">' + botListHTML("kits-add-page"),
    paint(h, b, view) {
      const data = botNeeds(h, view, () => botCall(h, "kits.list")), find = $("#kitFind"), q = (view.find || "").trim().toLowerCase();
      if (!find.oninput) { find.value = view.find || ""; find.oninput = () => { view.find = find.value; paintBot(); }; }
      const all = data?.kits.filter((k) => !q || (k.name + k.text).toLowerCase().includes(q)), never = all?.filter((k) => k.never);
      paintWhole(h, [data, q, view.never], () => !data ? '<p class="sub">正在读取…</p>' : botBox(all.filter((k) => !k.never).map((k) => '<div class="botLine">' + tbtn("kit-about", "<span>" + esc(k.name) + "<small>" + esc(k.text) + "</small></span>", () => kitSheet(h, k), "grow", k.name) +
        (k.on ? '<span class="botIn">已添加</span>' : tbtn("kit-add", "添加", () => k.warning ? kitSheet(h, k, true) : changeKit(h, "add", k.name), "botAdd", "添加 " + k.name)) + "</div>"), "没有找到能加的") +
        (never.length ? tbtn("kit-never", "不能加的 " + never.length + " 项<span>" + icon(view.never ? "chevron-down" : "chevron-right") + "</span>", () => { view.never = !view.never; paintBot(); }, "botGroup") + (view.never ? botBox(never.map((k) => '<div class="botLine"><span class="grow">' + esc(k.name) + "<small>" + esc(k.never) + "</small></span></div>")) : "") : ""));
    },
  },
  persona: {
    frame: () => botHead("直接改文件") + botListHTML("persona-page"),
    paint(h, b, view) {
      const data = botNeeds(h, view, () => botCall(h, "persona.list"));
      paintWhole(h, data?.files, () => data ? botBox(data.files.map((f) => tbtn("persona-file", '<span class="grow clip">' + personaNames[f.name][0] + '<small class="clip">' + personaNames[f.name][1] + "</small></span>" + arrow,
        () => { botView.stack.push({ page: "personaFile", id: f.name, before: f.text, text: f.text, reset: data.resets?.includes(f.name) }); showBot(1); }, "botLine", personaNames[f.name][0], { name: f.name }))) + '<p class="botSec">存好后，下一句话就生效。你改过的，更新 Bot 时不会覆盖。</p>' : '<p class="sub">正在读取…</p>');
    },
  },
  personaFile: {
    frame: (h, view) => botHead(personaNames[view.id][0], '<span class="grow"></span>' + tbtn("persona-save", "保存", savePersona, "botName still")) + '<p id="botNote" role="status" hidden></p><textarea id="personaText" data-testid="persona-text" aria-label="' + personaNames[view.id][0] + '" spellcheck="false"></textarea>' +
      (view.id === "USER.md" ? '<p class="botSec">每条以“- ”开头，才会一起带给任务。</p>' : view.reset ? tbtn("persona-reset", "恢复出厂", () => resetPersona(h, view), "botOther") : ""),
    paint(h, b, view) {
      const text = $("#personaText");
      if (text.oninput) return;
      text.value = view.text;
      text.oninput = () => { view.text = text.value; };
    },
  },
};
/** When it is summed up by itself. The steps grow with the size; letting go of a slider counts at once. */
const contextSizes = [1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100].map((n) => n * 10000);
/** Nobody can say exactly: a token is about one Chinese character (3 bytes) or four letters. */
const aboutSize = (tokens) => { const kb = tokens * 3.3 / 1000; return "约 " + (kb >= 1000 ? (kb / 1000).toFixed(1) + " MB" : kb >= 50 ? Math.round(kb / 10) * 10 + " KB" : Math.round(kb) + " KB"); };
/** Above full it is summed up with the next words. An older service tells only a percentage of its own. */
const usedPercent = (data) => data.auto ? Math.min(data.tokens < data.auto ? 99 : 100, Math.round(data.tokens / data.auto * 100)) : Number(data.percent);
const sayLimit = (name, n) => name !== "minutes" ? Math.round(n / 1000) / 10 + " 万 token（" + aboutSize(n) + "）" : n === 0 ? "关闭" : n % 60 ? n + " 分钟" : n / 60 + " 小时";
function contextLimits(h, view, data) {
  const { auto, most, rest } = data, top = Math.floor(most / 10000) * 10000;
  const row = (title, name, now, list) => {
    const stops = [...new Set([...list, now])].sort((a, b) => a - b), say = sayLimit(name, now);
    return '<label class="botSlide" data-testid="limit-' + name + '"><span>' + title + "<b>" + say + '</b></span><input type="range" min="0" max="' + (stops.length - 1) + '" step="1" value="' + stops.indexOf(now) + '" data-limit="' + name + '" data-stops="' + stops.join() + '" aria-label="' + title + '" aria-valuetext="' + say + '"' + (stops.length > 1 ? "" : " disabled") + "></label>";
  };
  const group = (id, title, note, rows) => '<div class="botBox botMeterBox botRule" data-testid="' + id + '"><b>' + title + "</b><small>" + note + "</small>" + rows + "</div>";
  return botSection("上下文压缩配置", group("rule-full", "聊得太多时压缩", "超过这个数，下次说话时就压缩。", row("用量超过", "auto", auto, top < 20000 ? [] : [...contextSizes.filter((n) => n >= 20000 && n <= top), top])) +
    group("rule-rest", "空闲时提前压缩", rest.minutes ? "下面两条都满足才压缩。任务的汇报也算新消息。" : "已关闭，只按上面那条压缩。",
      row("没有新消息满", "minutes", rest.minutes, [0, 15, 30, 60, 120, 180, 360, 720, 1440]) +
      (rest.minutes ? row("并且用量达到", "rest", rest.tokens, contextSizes.filter((n) => n <= auto - 5000)) : "")));
}
const limitAt = (el) => Number(el.dataset.stops.split(",")[el.value]);
document.addEventListener("input", (e) => {
  const el = e.target;
  if (!el.dataset?.limit) return;
  const say = sayLimit(el.dataset.limit, limitAt(el));
  el.closest("label").querySelector("b").textContent = say;
  el.setAttribute("aria-valuetext", say);
});
document.addEventListener("change", async (e) => {
  const el = e.target, view = botPage();
  if (!el.dataset?.limit || view?.page !== "context") return;
  const { host } = botView;
  try { view.data = await botCall(host, "bot.limits", { [el.dataset.limit]: limitAt(el) }); view.mark = (view.mark || 0) + 1; } catch (error) { view.data = null; showError(error); } // the page shows again what counts
  for (const page of botView?.stack || []) if (page.page === "bot") page.data = null;
  if (botPage() === view) { $("#botList").sig = ""; paintBot(); }
});
async function compactBot(h, view) {
  const was = view.data && usedPercent(view.data);
  view.compacting = true;
  paintBot();
  try {
    const after = await botCall(h, "bot.compact"), { done } = after, before = was ?? after.before, percent = usedPercent(after);
    sheet(done ? "压缩好了" : "不用压缩", done ? "<p>" + Number(before) + "% → " + Number(percent) + "%。留下了没做完的事、你定过的、做好的结果。聊天记录都在。</p>" : "<p>聊得还不多，都原样记着。</p>");
  } finally { view.compacting = false; contextChanged(view); }
}
/** The pages below show how full it is, too. */
function contextChanged(view) {
  for (const page of botView?.stack || []) if (["bot", "context"].includes(page.page)) page.data = null;
  if (botPage() === view) paintBot();
}
function newBotTalk(h, view) {
  question("Bot 开新会话？", "Bot 不再带着前面的聊天，从头开始。\n之前的聊天会收起来，不会删除。任务、项目和记住的习惯都留着。", "开新会话", async () => {
    const { done } = await botCall(h, "bot.new");
    if (botView) { botView.older = false; botView.shown.clear(); } // what was seen is folded away with the rest
    toast(done ? "开好了，直接说就行" : "现在就是新的");
    contextChanged(view);
  });
}
const personaNames = { "SOUL.md": ["它是谁", "SOUL.md · 定位、口气"], "USER.md": ["关于你", "USER.md · 你的习惯和偏好"], "AGENTS.md": ["怎么做事", "AGENTS.md · 什么自己做、什么派出去、怎么核对"] };
/** Adds or removes one kit. Every page that shows the list gets the answer. */
async function changeKit(h, how, name) {
  dismiss();
  const now = await botCall(h, "kits." + how, { name });
  for (const view of botView?.stack || []) {
    if (view.page === "bot") view.data = null;
    if (!["kits", "kitsAdd"].includes(view.page)) continue;
    view.mark = (view.mark || 0) + 1; // a list asked for before is older than this one
    view.data = now;
    view.gone = how === "remove" ? name : "";
  }
  paintBot();
}
/** What a kit is made of. `ask`: it was tapped to be added, and there is something to know first. */
function kitSheet(h, k, ask = false) {
  const part = (title, names) => '<div class="botLine"><b>' + title + '</b><span class="grow">' + (names.length ? names.length + " 个<small>" + names.map(esc).join("、") + "</small>" : "没有") + "</span></div>";
  sheet((ask ? "添加 " : "") + k.name + (ask ? "？" : ""), "<p>" + esc(k.text) + "</p>" + (k.warning ? '<p class="botNotice">' + esc(k.warning) + "</p>" : "") +
    (k.fresh.length ? "<p>更新后多了：" + esc(k.fresh.join("、")) + "。你同意后 Bot 才会用。</p>" : "") +
    (k.pack ? "<p>这是一个包，整个一起加、一起删。里面有：</p>" + '<div class="botBox botParts">' + part("工具", k.tools) + part("Skill", k.skills) + "</div>" : '<p class="sub">单独一个 ' + (k.skills.length ? "Skill" : "Extension") + "</p>") +
    (k.fresh.length ? tbtn("kit-agree", "也给 Bot 用", () => changeKit(h, "add", k.name), "primary") : "") +
    (k.on ? tbtn("kit-remove", "删除", () => changeKit(h, "remove", k.name), "plain danger") : tbtn("kit-confirm", "添加", () => changeKit(h, "add", k.name), "primary")));
}
function aliasSheet(h, p) {
  sheet("别的叫法", '<p>你平时怎么叫「' + esc(p.name) + '」，用顿号隔开。</p><input id="aliasText" class="botFind inSheet" data-testid="alias-text" aria-label="别的叫法" autocomplete="off">' + tbtn("alias-save", "保存", async () => {
    await botCall(h, "project.aliases", { name: p.name, aliases: $("#aliasText").value.split(/[、，,]/) });
    dismiss();
    await readBot(h);
  }, "primary"));
  $("#aliasText").value = (p.aliases || []).join("、");
}
function resetPersona(h, view) {
  question("恢复出厂？", "「" + personaNames[view.id][0] + "」里你改过的内容会换成原来的。", "恢复", async () => {
    const { file } = await botCall(h, "persona.reset", { name: view.id });
    view.before = view.text = file.text;
    leavePersona();
    toast("恢复好了，下一句话就生效");
  });
}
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
  question("删除这件事的记录？", "「" + t.title + "」\n会关掉它的终端，删掉 Bot 里的记录。做出来的文件和分支都留着。", "删除", async () => {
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
  for (const wrap of box.querySelectorAll("[data-bot-del-kit]")) {
    const name = wrap.dataset.botDelKit;
    paneButtons.set(wrap.querySelector(":scope > button"), { title: name, remove: () => changeKit(botView.host, "remove", name).catch(showError) });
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
  if (!paneId && !task.paneId) { toast("正在打开终端…"); task = (await botCall(h, "task.open", { id })).task; h.bot.tasks = h.bot.tasks.map((t) => t.id === task.id ? task : t); toast(""); }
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
  const owners = hosts.filter((h) => h.bot && hostVisible(h)); // also without a connection: then it says so
  const offers = hosts.filter(offersBot).map((h) => tbtn("bot-offer", botFace(48) + '<span class="grow clip"><b>安装 Bot</b><small class="clip">说一句话，它在「' + esc(h.name) + "」上派活、盯进度</small></span>" + arrow, () => botSetup(h), "botEntry", "安装 Bot")).join("");
  setTimeout(() => owners.forEach(paintFace));
  return owners.map((h) => {
    const b = h.bot, name = "<b>Bot" + (owners.length > 1 ? " · " + esc(h.name) : "") + "</b>";
    if (b.mismatch === "app") return tbtn("bot-entry", botFace(48, h) + '<span class="grow">' + name + "<small>电脑上的 Bot 更新，先更新这个 App</small></span>" + arrow, () => openUpdate(), "botEntry", "更新 App", { mismatch: "app" });
    if (b.mismatch) return tbtn("bot-entry", botFace(48, h) + '<span class="grow">' + name + "<small>电脑上的 Bot 要更新，点一下就行</small></span>" + arrow, () => botSetup(h), "botEntry", "更新 Bot", { mismatch: "computer" });
    const { mood, text, at, tail = "", end = "", hints = [] } = botNow(h);
    return tbtn("bot-entry", botFace(48, h) + '<span class="grow clip"><span class="botTwo">' + name + "<small>" + (at ? botClock(at) : "") + '</small></span><span class="botTwo"><small class="botIs" data-mood="' + mood + '"><span class="clip">' + esc(text.slice(0, text.length - end.length)) + "</span>" + (end ? "<b>" + esc(end) + "</b>" : "") + (tail ? "<i>" + esc(tail) + "</i>" : "") + '</small><span class="botEnd">' + hints.map(([kind, words]) => '<em data-testid="bot-hint" data-mood="' + kind + '">' + esc(words) + "</em>").join("") + "</span></span></span>", () => openBot(h), "botEntry", "Bot");
  }).join("") + offers;
}
