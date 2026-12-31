"use strict";
// A list row can outlive an inventory refresh. Keep its original identity, not
// just its position or a pane number that a new session could have reused.
const paneButtons = new WeakMap();
const statusFilter = new Set();
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const normalStatus = s => s === "working" ? "running" : (s || "unknown");
let pins = [], workspacePins = [], swipe = null, gesture = null;
function resetTouches() {
  closeSwipe();
  statusFilter.clear();
  pins = [];
  workspacePins = [];
  if (!demo) {
    const load = key => {
      try {
        const saved = JSON.parse(localStorage[key] || "[]");
        if (Array.isArray(saved)) return saved.filter(k => typeof k === "string").slice(0,500);
      } catch {}
      return [];
    };
    pins = load("heelerPins");
    workspacePins = load("heelerWorkspacePins");
  }
}
// iOS PinnedWorkspacesStore: a pinned workspace lifts its Agents and
// Terminals above others, ranked by pin order, after individually pinned rows.
const workspaceKey = p => (p.workspace ?? p.group) == null ? "" :
  JSON.stringify([p.host.id,p.backend,p.core?.session,p.workspace ?? p.group]);
const isWorkspacePinned = p => !!workspaceKey(p) && workspacePins.includes(workspaceKey(p));
function workspaceOrder(a,b) {
  const pos = p => isWorkspacePinned(p) ? workspacePins.indexOf(workspaceKey(p)) : workspacePins.length;
  return pos(a) - pos(b);
}
function setWorkspacePin(p,on) {
  const key = workspaceKey(p);
  if (!key) return;
  workspacePins = workspacePins.filter(k => k !== key);
  if (on) workspacePins.unshift(key);
  workspacePins.length = Math.min(workspacePins.length,500);
  if (!demo) try { localStorage.heelerWorkspacePins = JSON.stringify(workspacePins); } catch { toast("置顶只在本次运行中生效"); }
}
const pinKey = p => JSON.stringify([p.host.id,p.backend,p.core?.session,p.key]);
const isPinned = p => p.agent && pins.includes(pinKey(p));
function pinOrder(a,b) {
  const pos = p => isPinned(p) ? pins.indexOf(pinKey(p)) : pins.length;
  return pos(a) - pos(b);
}
function setPin(p,on) {
  pins = pins.filter(k => k !== pinKey(p));
  if (on) pins.unshift(pinKey(p));
  pins.length = Math.min(pins.length,500);
  if (!demo) try { localStorage.heelerPins = JSON.stringify(pins); } catch { toast("置顶只在本次运行中生效"); }
}
const pinMark = p => isPinned(p) ? '<span class="pinMark">' + icon("pin") + '</span>' : "";
function liveRow(p,identity) {
  return knownHost(p.host) && p.host.online && targetID(p) === identity &&
    p.host.items?.find(other => targetID(other) === identity);
}
function liveTerminalRow(p,identity) {
  if (p?.agent) return liveRow(p,identity);
  if (!p || !knownHost(p.host) || !p.host.online || targetID(p) !== identity) return null;
  const tid = terminalIdentity(p);
  return p.host.items?.find(other => terminalIdentity(other) === tid);
}
function switcherItems(p) {
  const items = all().filter(x => x.agent === p.agent && (hostVisible(x.host) || targetID(x) === targetID(p)));
  if (!items.some(x => targetID(x) === targetID(p))) items.unshift(p);
  return items.sort(pinOrder);
}
function switcherHTML(items,p,view) {
  return items.map(x => {
    const selected = targetID(x) === targetID(p), id = targetID(x);
    return btn(pinMark(x) + dot(x) + esc(x.name), () => {
      if (selected) return;
      const next = liveRow(x,id);
      if (!next) return toast(staleAgent);
      switchTarget(next,view);
    }, "chip" + (selected ? " active" : ""), x.name);
  }).join("");
}
function bindChips(items) {
  document.querySelectorAll(".switcher .chip").forEach((b,i) => {
    const p = items[i];
    if (b.classList.contains("active")) b.setAttribute("aria-current","true");
    if (p.agent) paneButtons.set(b,{p,id:targetID(p),chip:true});
  });
}
function togglePin({p,id}) {
  if (!liveRow(p,id)) return toast(staleAgent);
  setPin(p,!isPinned(p));
  if (!current) return refresh();
  const items = switcherItems(current);
  mount($(".switcher"),switcherHTML(items,current,mode));
  bindChips(items);
  $(".chip.active")?.scrollIntoView({block:"nearest",inline:"center"});
}
function chooseFilter() {
  const selected = new Set(filter instanceof Set ? filter : filter ? [filter] : []);
  const states = new Set(statusFilter);
  const group = (items,set,all) => card([["",all],...items].map(([id,name]) =>
    cell("",name,() => {
      if (!id) set.clear();
      else if (set.has(id)) set.delete(id);
      else set.add(id);
      paint();
    }, (id ? set.has(id) : !set.size) ? icon("check") : "")
  ).join(""));
  function paint() {
    const y = $(".sheet")?.scrollTop || 0;
    sheet("筛选主机",group(hosts.map(h => [h.id,h.name]),selected,"全部主机") +
      (tab === 0 ? '<h3>Agent 状态</h3>' + group([["blocked","等待回应"],["running","运行中"],["done","已完成"],["idle","空闲"],["error","错误"],["unknown","未知"]],states,"全部状态") : "") +
      btn("完成",() => {
        filter = selected.size ? selected : "";
        statusFilter.clear();
        states.forEach(v => statusFilter.add(v));
        dismiss();
        render();
      },"primary"));
    $(".sheet").scrollTop = y;
  }
  paint();
}
function listButton(p,html) {
  return '<div class="paneRow' + (p.agent ? ' agentRow' : '') + '">' + html + '</div>';
}
function bindRows(items) {
  main.querySelectorAll(".paneRow > button").forEach((button,i) => {
    const p = items[i];
    if (p) paneButtons.set(button,{p,id:targetID(p)});
  });
}
const listBusy = () => !!gesture?.entry || !!swipe;
const canClose = p => demo || ["core","herdr","tmux"].includes(p.backend);
function confirmHostDelete(h) {
  if (demo || !hosts.includes(h) || h.removing) return;
  question("删除主机？",h.name+" · "+h.addr+"\n删除本机保存的配置和登录凭据。","删除",async()=>{
    if (demo || !hosts.includes(h) || h.removing) return;
    h.removing=true;
    refresh();
    try {
      await call("delete",{id:h.id});
      if (hosts.includes(h)) {
        h.online=false;
        hosts=hosts.filter(v=>v!==h);
        filter="";
      }
    } finally {
      h.removing=false;
      if (!current && !demo) refresh();
    }
  });
}
function rowMenu(entry) {
  if (entry.remove) {
    sheet(entry.title || "", card(cell("trash-2", "删除", () => { dismiss(); entry.remove(); }, "")));
    $(".sheet").classList.add("rowMenu");
    $(".rowMenu .cell:last-child").classList.add("danger");
    return;
  }
  if (entry.host) {
    const h=entry.host;
    if (!hosts.includes(h)||h.removing||demo) return;
    sheet(h.name,card(cell("square-pen","编辑主机",()=>{if(hosts.includes(h)&&!h.removing)addHost(h)},"")+
      cell("trash-2","删除主机",()=>confirmHostDelete(h),"")));
    $(".sheet").classList.add("rowMenu");
    $(".rowMenu .cell:last-child").classList.add("danger");
    return;
  }
  const {p,id,chip} = entry;
  if (!liveRow(p,id)) return toast(staleAgent);
  const pinned = isPinned(p);
  const option = (symbol,label,fn) => cell(symbol,label,() => {
    dismiss();
    const latest = liveRow(p,id);
    if (!latest) return toast(staleAgent);
    return fn(latest);
  },"");
  let body = p.agent ? option(pinned ? "pin-off" : "pin",pinned ? "取消置顶" : "置顶",() => togglePin(entry)) : "";
  if (!chip && workspaceKey(p)) {
    const on = isWorkspacePinned(p);
    body += option(on ? "pin-off" : "pin",on ? "取消置顶工作区" : "置顶工作区",v => {
      setWorkspacePin(v,!on);
      refresh();
    });
  }
  if (!chip) {
    if (canClose(p) && ((p.agent && p.backend !== "core") || p.backend === "tmux"))
      body += option("square-pen",p.backend === "tmux" ? "重命名窗口" : "重命名",v => renamePane(v,id));
    if (renamesTab(p)) body += option("square-pen","重命名标签",v => renameTab(v,id));
    if (!p.agent || p.host.backends?.some(b => ["Herdr TUI","Herdr Core","Tmux"].includes(b)))
      body += option("plus",p.agent ? "新建 Agent" : "在此目录新建终端",v => newPane(p.agent,v));
    const copy = text => call("copy",{text}).then(() => toast("已复制"));
    if (!p.agent && p.cwd) body += option("copy","复制目录路径",v => copy(v.cwd));
    if (p.id != null) body += option("copy","复制窗格 ID",v => copy(String(v.id)));
    if (canClose(p)) body += option("trash-2","关闭远端窗格",v => closePane(v,id));
  }
  sheet(p.name,'<small class="contextHost">'+esc(p.host.name)+'</small>'+card(body));
  $(".sheet").classList.add("rowMenu");
  $('.rowMenu [aria-label="关闭远端窗格"]')?.classList.add("danger");
}
function closeSwipe() {
  const state = swipe;
  if (!state) return false;
  swipe = null;
  state.button.style.removeProperty("transform");
  state.wrap.classList.remove("revealed");
  mount(state.tray,"");
  state.tray.remove();
  return true;
}
function swipeAction(state) {
  const {p,id} = state.entry;
  if (!closeSwipe()) return;
  if (state.entry.remove) return state.entry.remove();
  if (state.entry.host) return confirmHostDelete(state.entry.host);
  if (!liveRow(p,id)) return toast(staleAgent);
  if (state.right) togglePin(state.entry);
  else closePane(p,id);
}
function reveal(g,dx) {
  const right = dx > 0, {p} = g.entry;
  if (!dx || ((g.entry.host || g.entry.remove) ? right : right ? !p.agent : !canClose(p))) return closeSwipe();
  if (swipe && swipe.right !== right) closeSwipe();
  if (!swipe) {
    const wrap = g.button.parentElement, tray = document.createElement("div");
    const state = swipe = {wrap,entry:g.entry,button:g.button,right,tray};
    const text = right ? isPinned(p) ? "取消置顶" : "置顶" : (g.entry.host || g.entry.remove) ? "删除" : "关闭";
    tray.className = "swipeTray " + (right ? "leading" : "trailing");
    mount(tray,btn(icon(right ? isPinned(p) ? "pin-off" : "pin" : "trash-2") + esc(text),
      () => swipeAction(state),"",text));
    wrap.prepend(tray);
    wrap.classList.add("revealed");
  }
  const width = swipe.wrap.clientWidth;
  const shift = Math.min(Math.abs(dx),width);
  swipe.tray.style.width = shift+"px";
  swipe.button.style.transform = "translateX(" + (right ? shift : -shift) + "px)";
  swipe.full = shift >= Math.max(120,width*.63);
  swipe.tray.classList.toggle("full",swipe.full);
}
// xterm 6 does not scroll on touch. As iOS TerminalTouchScroll does, a
// vertical drag scrolls local scrollback on the normal screen, and otherwise
// becomes wheel reports when the program tracks the mouse, or arrow keys.
// Remote TUIs (herdr, Pi) own their history: one wheel notch per row.
function wheelRows(el,term,rows,x,y,cachedRect) {
  if (!rows) return;
  const r = cachedRect || el.querySelector(".xterm-screen")?.getBoundingClientRect();
  if (!r || !r.width || !r.height) return;
  // xterm drops a report from outside the grid. Clamp a finger on the margins.
  const inside = (v,start,size) => Math.max(start+2,Math.min(start+size-2,v));
  x = inside(x ?? r.left + r.width/2,r.left,r.width);
  y = inside(y ?? r.top + r.height/3,r.top,r.height);
  // The composer and key panel make xterm read-only, which also discards its
  // wheel reports. Reading history must work in every input mode.
  const locked = term.options.disableStdin;
  if (locked) term.options.disableStdin = false;
  term.scrolling = true;
  try {
    const mouse = term._core?.coreMouseService;
    if (mouse?.areMouseEventsActive && term.cols && term.rows) {
      // Direct coreMouseService wheel dispatch avoids DOM WheelEvent creation,
      // event bubbling, and repeated getBoundingClientRect() layout reflows.
      const col = Math.max(0, Math.min(term.cols - 1, Math.floor((x - r.left) / (r.width / term.cols))));
      const row = Math.max(0, Math.min(term.rows - 1, Math.floor((y - r.top) / (r.height / term.rows))));
      const px = Math.round((col + 0.5) * (r.width / term.cols));
      const py = Math.round((row + 0.5) * (r.height / term.rows));
      const action = rows < 0 ? 0 : 1;
      for (let i = Math.abs(rows); i > 0; i--)
        mouse.triggerMouseEvent({ col, row, x: px, y: py, button: 4, action, ctrl: false, alt: false, shift: false });
      return;
    }
    const screen = el.querySelector(".xterm-screen");
    if (!screen) return;
    for (let i = Math.abs(rows); i > 0; i--)
      screen.dispatchEvent(new WheelEvent("wheel",{deltaY:Math.sign(rows),deltaMode:WheelEvent.DOM_DELTA_LINE,
        clientX:x,clientY:y,bubbles:true,cancelable:true}));
  } finally {
    term.scrolling = false;
    if (locked) term.options.disableStdin = true;
  }
}
function findJumpBanner(term, row) {
  const line = term.buffer.active.getLine(term.buffer.active.viewportY + row);
  if (!line) return null;
  let s = "";
  const cols = [];
  for (let c = 0; c < term.cols; c++) {
    const cell = line.getCell(c);
    if (!cell || cell.getWidth() === 0) continue;
    const ch = cell.getChars() || " ";
    for (let k = 0; k < ch.length; k++) cols.push(c);
    s += ch;
  }
  const m = /↓\s*Jump to latest message(?:\s*·\s*\S+)?/.exec(s);
  if (!m) return null;
  const start = cols[m.index] ?? 0;
  const end = cols[Math.min(cols.length - 1, m.index + m[0].length - 1)] ?? start;
  return { start, end };
}
// Forward a tap to a mouse-tracking remote TUI without focusing xterm's
// textarea (so output-area taps work in every input mode without raising IME).
function tapMouse(el, term, x, y) {
  const screen = el.querySelector(".xterm-screen"), mouse = term._core?.coreMouseService;
  if (!screen || !mouse?.areMouseEventsActive || !term.cols || !term.rows) return false;
  const r = screen.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  const clamp = (v, max) => Math.max(0, Math.min(max - 1, v));
  let col = clamp(Math.floor((x - r.left) / (r.width / term.cols)), term.cols);
  let row = clamp(Math.floor((y - r.top) / (r.height / term.rows)), term.rows);
  let hitJumpBanner = false;
  for (const offset of [0, -1, 1]) {
    const candidate = row + offset;
    if (candidate < 0 || candidate >= term.rows) continue;
    const banner = findJumpBanner(term, candidate);
    if (banner && col >= banner.start - 2 && col <= banner.end + 2) {
      row = candidate;
      col = Math.max(banner.start, Math.min(banner.end, col));
      hitJumpBanner = true;
      break;
    }
  }
  const px = Math.round((col + 0.5) * (r.width / term.cols));
  const py = Math.round((row + 0.5) * (r.height / term.rows));
  const locked = term.options.disableStdin;
  term.options.disableStdin = false;
  term.scrolling = true;
  try {
    mouse.triggerMouseEvent({ col, row, x: px, y: py, button: 0, action: 1, ctrl: false, alt: false, shift: false });
    mouse.triggerMouseEvent({ col, row, x: px, y: py, button: 0, action: 0, ctrl: false, alt: false, shift: false });
  } finally {
    term.scrolling = false;
    term.options.disableStdin = locked;
  }
  if (hitJumpBanner && typeof noteJumpLive === "function") noteJumpLive(term);
  return hitJumpBanner;
}
function bindTerminalScroll(el,term) {
  let drag = null, rest = 0, glide = 0, dragRaf = 0, pendingDy = 0, lastRemoteEmit = 0;
  let cachedRect = null, cachedLine = 0;
  const stop = () => {
    if (glide) { cancelAnimationFrame(glide); glide = 0; }
    if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; }
    pendingDy = 0;
  };
  term.gliding = () => !!glide;
  const isLocalScroll = () =>
    term.buffer.active.type === "normal" && term.modes.mouseTrackingMode === "none";
  const remoteCadenceMs = () => {
    const rtt = typeof current === "object" ? current?.host?.ms || 0 : 0;
    return rtt >= 140 ? 48 : rtt >= 60 ? 36 : 28;
  };
  function refreshGeometry() {
    const screen = el.querySelector(".xterm-screen");
    if (!screen || !term.rows) { cachedRect = null; cachedLine = 0; return 0; }
    cachedRect = screen.getBoundingClientRect();
    cachedLine = cachedRect.height / term.rows;
    return cachedLine;
  }
  function scroll(dy,x,y,maxRemoteRows = 6) {
    const size = cachedLine || refreshGeometry();
    if (!size) return false;
    rest += dy;
    const rows = -Math.trunc(rest/size);
    rest += rows*size;
    if (!rows) return false;
    if (isLocalScroll()) {
      term.scrollLines(rows);
      return true;
    }
    wheelRows(el,term,Math.sign(rows)*Math.min(Math.abs(rows),maxRemoteRows),x,y,cachedRect);
    if (typeof noteRemoteScroll === "function") noteRemoteScroll(term,rows < 0);
    return true;
  }
  function flushDrag(now) {
    dragRaf = 0;
    if (!pendingDy || !drag?.at) { pendingDy = 0; return; }
    if (!isLocalScroll()) {
      const cadence = remoteCadenceMs();
      if (lastRemoteEmit && now - lastRemoteEmit < cadence) {
        dragRaf = requestAnimationFrame(flushDrag);
        return;
      }
      lastRemoteEmit = now;
    }
    const dy = pendingDy;
    pendingDy = 0;
    scroll(dy, drag.at[0], drag.at[1], 6);
  }
  el.addEventListener("touchstart",e => {
    stop();
    rest = 0;
    lastRemoteEmit = 0;
    if (e.target?.closest?.(".termHandle, .termSelectMenu")) return void (drag = null);
    refreshGeometry();
    const t = e.touches[0];
    const now = performance.now();
    drag = e.touches.length === 1
      ? {x:t.clientX,y:t.clientY,last:t.clientY,time:now,lastDy:0,axis:"",samples:[{y:t.clientY,t:now}]}
      : null;
  },{passive:true,capture:true});
  el.addEventListener("touchmove",e => {
    if (term.selecting) return void (drag = null);
    if (!drag || e.touches.length !== 1) return void (drag = null);
    const t = e.touches[0];
    if (!drag.axis) {
      const dx = t.clientX-drag.x, dy = t.clientY-drag.y;
      if (Math.hypot(dx,dy) < 8) return;
      drag.axis = Math.abs(dy) > Math.abs(dx) ? "y" : "x";
    }
    if (drag.axis !== "y") return;
    if (e.cancelable) e.preventDefault();
    const now = performance.now(), dy = t.clientY-drag.last;
    drag.last = t.clientY;
    drag.time = now;
    drag.lastDy = dy;
    drag.at = [t.clientX,t.clientY];
    drag.samples.push({y:t.clientY,t:now});
    while (drag.samples.length > 2 && now - drag.samples[0].t > 45) drag.samples.shift();
    pendingDy += dy;
    if (!dragRaf) dragRaf = requestAnimationFrame(flushDrag);
  },{passive:false,capture:true});
  el.addEventListener("touchend",() => {
    if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; }
    if (pendingDy && drag?.at) {
      const dy = pendingDy;
      pendingDy = 0;
      // Flush remaining accumulated pixels synchronously on lift (preserves
      // full distance on fast or synthetic gestures before inertia begins).
      const size = cachedLine || refreshGeometry();
      const approxRows = size ? Math.ceil(Math.abs(dy) / size) : 6;
      scroll(dy, drag.at[0], drag.at[1], Math.min(Math.max(6, approxRows), 16));
      lastRemoteEmit = performance.now();
    }
    const g = drag;
    drag = null;
    if (g?.axis !== "y" || !g.at || matchMedia("(prefers-reduced-motion:reduce)").matches) return;
    const now = performance.now();
    // If the finger paused or braked to rest before lifting, stop immediately
    // with zero trailing inertia.
    if (now - g.time > 45 || Math.abs(g.lastDy) < 0.5) return;
    const first = g.samples[0], last = g.samples[g.samples.length - 1];
    const span = Math.max(1, last.t - first.t);
    let v = (last.y - first.y) / span;
    const local = isLocalScroll();
    const minLaunch = local ? 0.25 : 0.35;
    if (Math.abs(v) < minLaunch) return;
    // Clamp peak velocity so a remote TUI never accumulates a post-stop redraw backlog.
    if (!local) v = Math.max(-2.6, Math.min(2.6, v));
    const tau = local ? 300 : 165;
    const stopV = local ? 0.025 : 0.12;
    const maxEnd = local ? Infinity : now + 420;
    const cadence = local ? 0 : remoteCadenceMs();
    let time = now, bucketDy = 0, lastEmit = now;
    const frame = ts => {
      if (!el.isConnected) { glide = 0; return; }
      const dt = Math.min(34, Math.max(1, ts - time));
      time = ts;
      bucketDy += v * dt;
      v *= Math.exp(-dt / tau);
      const done = Math.abs(v) <= stopV || ts >= maxEnd;
      if (local || done || ts - lastEmit >= cadence) {
        if (bucketDy) {
          scroll(bucketDy, g.at[0], g.at[1], 6);
          bucketDy = 0;
          lastEmit = ts;
        }
      }
      glide = done ? 0 : requestAnimationFrame(frame);
    };
    glide = requestAnimationFrame(frame);
  });
  el.addEventListener("touchcancel",() => { stop(); drag = null; });
}
// Extract clean visible screen or scrollback text from xterm, joining wrapped
// lines and trimming trailing padding spaces while preserving paragraph breaks.
function extractTerminalText(term, allLines = false) {
  const b = term?.buffer?.active;
  if (!b || !term.rows) return "";
  const start = allLines ? Math.max(0, b.length - 400) : b.viewportY;
  const end = allLines ? b.length : Math.min(b.length, b.viewportY + term.rows);
  const out = [];
  for (let i = start; i < end; i++) {
    const line = b.getLine(i);
    if (!line) continue;
    const text = line.translateToString(true);
    if (line.isWrapped && out.length) out[out.length - 1] += text;
    else out.push(text);
  }
  while (out.length && !out[0].trim()) out.shift();
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out.join("\n");
}
function copyTerminalScreen(term = terminal) {
  const text = extractTerminalText(term, false);
  if (!text) return toast("当前屏幕没有可复制的内容");
  return call("copy", { text }).then(() => {
    if (overlay.childElementCount) dismiss();
    toast("已复制当前屏幕");
  }, showError);
}
function openTerminalTextSelection(term = terminal) {
  const full = extractTerminalText(term, true);
  const visible = extractTerminalText(term, false);
  const text = full || visible;
  if (!text) return toast("当前屏幕没有可选择的文字");
  const hasMore = full.length > visible.length;
  sheet(
    "选择文本",
    '<div class="termTextSheet">' +
      '<div class="termTextActions">' +
      btn("复制本屏", () => copyTerminalScreen(term), "primary") +
      (hasMore
        ? btn("复制全部", () => call("copy", { text: full }).then(() => { dismiss(); toast("已复制全部输出"); }, showError), "secondary")
        : "") +
      "</div>" +
      '<pre class="termTextBody" tabindex="0">' + esc(text) + "</pre>" +
      '<p class="muted termTextHint">直接长按或拖选上方文字，可使用系统选区手柄精准复制。</p>' +
      "</div>",
  );
  const s = overlay.querySelector(".sheet");
  if (s) s.classList.add("textSelectSheet");
  const body = overlay.querySelector(".termTextBody");
  if (body) requestAnimationFrame(() => { body.scrollTop = body.scrollHeight; });
}
// Long press selects the word under the finger (with CJK word segmentation),
// shows draggable start/end handles to adjust the selection freely after lift,
// and offers Copy, Select Text (native iOS-style selection sheet), Copy Screen,
// and Select Visible.
const wordBreak = /[\s()[\]{}<>"'`,;|│，。！？；：（）【】《》“”‘’、…—]/;
const cjkRe = /[\u3400-\u9fff\uf900-\ufaff]/;
const zhWordSeg = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("zh", { granularity: "word" }) : null;
function bindTerminalSelect(el,term) {
  let hold = null, anchor = null, menu = null, handles = null, draggingHandle = null, selStart = null, selEnd = null, ended = 0;
  const screen = () => el.querySelector(".xterm-screen");
  const cellAt = (x,y) => {
    const r = screen().getBoundingClientRect(), b = term.buffer.active;
    const col = Math.max(0,Math.min(term.cols-1,Math.floor((x-r.left)/(r.width/term.cols))));
    const row = Math.max(0,Math.min(term.rows-1,Math.floor((y-r.top)/(r.height/term.rows))));
    return {col,row:row+b.viewportY};
  };
  const cellRect = (col, row) => {
    const sc = screen();
    if (!sc || !term.cols || !term.rows) return null;
    const r = sc.getBoundingClientRect(), b = term.buffer.active;
    const vr = row - b.viewportY;
    if (vr < 0 || vr >= term.rows) return null;
    const cw = r.width / term.cols, ch = r.height / term.rows;
    return { left: r.left + col * cw, top: r.top + vr * ch, width: cw, height: ch };
  };
  const word = ({col,row}) => {
    const line = term.buffer.active.getLine(row);
    const ch = i => line?.getCell(i)?.getChars() || " ";
    if (line?.getCell(col)?.getWidth() === 0 && col > 0) col--;
    const cur = ch(col);
    if (wordBreak.test(cur)) return {row,start:col,end:col};
    if (cjkRe.test(cur) && zhWordSeg) {
      let text = "", offsets = [];
      for (let i = 0; i < term.cols; i++) {
        const cell = line?.getCell(i);
        if (!cell || cell.getWidth() === 0) continue;
        const c = cell.getChars() || " ";
        const idx = text.length;
        text += c;
        for (let k = 0; k < c.length; k++) offsets.push({ col: i, w: cell.getWidth() || 1 });
      }
      const targetIdx = offsets.findIndex(o => o.col === col);
      if (targetIdx >= 0) {
        for (const seg of zhWordSeg.segment(text)) {
          const endIdx = seg.index + seg.segment.length;
          if (targetIdx >= seg.index && targetIdx < endIdx) {
            const first = offsets[seg.index];
            const last = offsets[Math.min(offsets.length - 1, endIdx - 1)];
            if (first && last) return { row, start: first.col, end: Math.min(term.cols - 1, last.col + last.w - 1) };
          }
        }
      }
    }
    let start = col, end = col;
    while (start > 0 && !wordBreak.test(ch(start-1))) start--;
    while (end < term.cols-1 && (line.getCell(end+1)?.getWidth() === 0 || !wordBreak.test(ch(end+1)))) end++;
    return {row,start,end};
  };
  const applySpan = (a,b) => {
    const [s,e] = a.row*term.cols+a.col <= b.row*term.cols+b.col ? [a,b] : [b,a];
    selStart = { col: s.col, row: s.row };
    selEnd = { col: e.col, row: e.row };
    term.select(s.col,s.row,(e.row-s.row)*term.cols+e.col-s.col+1);
  };
  const closeMenu = () => { menu?.remove(); menu = null; };
  const closeHandles = () => {
    if (handles) { handles.start.remove(); handles.end.remove(); handles = null; }
  };
  const clear = () => {
    closeMenu();
    closeHandles();
    selStart = selEnd = draggingHandle = null;
    term.clearSelection();
  };
  const copy = () => {
    const text = term.getSelection();
    clear();
    if (text) call("copy",{text}).then(() => toast("已复制"),showError);
  };
  const positionHandles = () => {
    if (!selStart || !selEnd || !term.hasSelection() || !el.isConnected) { closeHandles(); return; }
    const sr = cellRect(selStart.col, selStart.row);
    const er = cellRect(selEnd.col, selEnd.row);
    if (!sr && !er) { closeHandles(); return; }
    if (!handles) {
      const mk = (which) => {
        const d = document.createElement("div");
        d.className = "termHandle " + which;
        d.setAttribute("aria-label", which === "start" ? "选区起点" : "选区终点");
        const onStart = (e) => {
          e.stopPropagation();
          if (e.cancelable) e.preventDefault();
          draggingHandle = which;
          term.selecting = true;
          closeMenu();
        };
        d.addEventListener("touchstart", onStart, { passive: false });
        d.addEventListener("pointerdown", e => e.stopPropagation());
        el.append(d);
        return d;
      };
      handles = { start: mk("start"), end: mk("end") };
    }
    if (sr) {
      handles.start.hidden = false;
      handles.start.style.left = sr.left + "px";
      handles.start.style.top = (sr.top + sr.height) + "px";
    } else handles.start.hidden = true;
    if (er) {
      handles.end.hidden = false;
      handles.end.style.left = (er.left + er.width) + "px";
      handles.end.style.top = (er.top + er.height) + "px";
    } else handles.end.hidden = true;
  };
  const selectVisible = () => {
    const b = term.buffer.active;
    let first = -1, last = -1;
    for (let i = b.viewportY; i < Math.min(b.length, b.viewportY + term.rows); i++) {
      if (b.getLine(i)?.translateToString(true).trim()) {
        if (first < 0) first = i;
        last = i;
      }
    }
    if (first < 0) return clear();
    applySpan({ col: 0, row: first }, { col: term.cols - 1, row: last });
    positionHandles();
    const sr = cellRect(0, first);
    showMenu(sr ? sr.top : el.getBoundingClientRect().top + 48);
  };
  function showMenu(y) {
    closeMenu();
    if (!term.hasSelection() || !el.isConnected) return;
    positionHandles();
    menu = document.createElement("div");
    menu.className = "termSelectMenu";
    const items = [
      ["复制", copy],
      ["选择文本", () => { clear(); openTerminalTextSelection(term); }],
      ["复制本屏", () => { clear(); copyTerminalScreen(term); }],
      ["全选", selectVisible],
    ];
    for (const [label,fn] of items) {
      const b = document.createElement("button");
      b.textContent = label;
      b.setAttribute("aria-label",label);
      b.onclick = e => { e.stopPropagation(); fn(); };
      menu.append(b);
    }
    el.append(menu);
    const r = el.getBoundingClientRect();
    const sr = selStart ? cellRect(selStart.col, selStart.row) : null;
    const anchorY = sr ? sr.top : y;
    menu.style.left = r.left + r.width/2 + "px";
    const above = anchorY - menu.offsetHeight - 14;
    const top = above >= r.top + 8 ? above : Math.min(r.bottom - menu.offsetHeight - 8, (y || r.top + 60) + 34);
    menu.style.top = Math.max(r.top + 6, top) + "px";
  }
  const isHandleTarget = target => handles && (handles.start.contains(target) || handles.end.contains(target));
  el.addEventListener("touchstart",e => {
    clearTimeout(hold?.timer);
    hold = null;
    if (menu?.contains(e.target) || isHandleTarget(e.target)) return;
    if (term.hasSelection()) { clear(); ended = performance.now(); return; }
    if (e.touches.length !== 1 || !screen()) return;
    const t = e.touches[0], h = hold = {x:t.clientX,y:t.clientY};
    h.timer = setTimeout(() => {
      if (hold !== h || !el.isConnected) return;
      term.selecting = true;
      anchor = word(cellAt(h.x,h.y));
      applySpan({ col: anchor.start, row: anchor.row }, { col: anchor.end, row: anchor.row });
      positionHandles();
      haptic();
    },450);
  },{passive:true,capture:true});
  el.addEventListener("touchmove",e => {
    const t = e.touches[0];
    if (draggingHandle && t && selStart && selEnd) {
      if (e.cancelable) e.preventDefault();
      // Offset slightly upward so the finger does not cover the line being selected.
      const c = cellAt(t.clientX, t.clientY - 18);
      const fixed = draggingHandle === "start" ? selEnd : selStart;
      const before = c.row * term.cols + c.col <= fixed.row * term.cols + fixed.col;
      applySpan(c, fixed);
      draggingHandle = before ? "start" : "end";
      positionHandles();
      return;
    }
    if (term.selecting && anchor && t) {
      if (e.cancelable) e.preventDefault();
      const c = cellAt(t.clientX,t.clientY);
      const before = c.row < anchor.row || (c.row === anchor.row && c.col < anchor.start);
      applySpan(before ? {col:anchor.end,row:anchor.row} : {col:anchor.start,row:anchor.row},c);
      positionHandles();
      hold.y = t.clientY;
    } else if (hold && t && Math.hypot(t.clientX-hold.x,t.clientY-hold.y) > 10) {
      clearTimeout(hold.timer);
      hold = null;
    }
  },{passive:false,capture:true});
  const end = (e) => {
    clearTimeout(hold?.timer);
    if (draggingHandle) {
      if (e?.cancelable) e.preventDefault();
      draggingHandle = null;
      term.selecting = false;
      ended = performance.now();
      const sr = selStart ? cellRect(selStart.col, selStart.row) : null;
      showMenu(sr ? sr.top : 0);
      return;
    }
    if (term.selecting) {
      if (e?.cancelable) e.preventDefault();
      term.selecting = false;
      ended = performance.now();
      showMenu(hold?.y ?? 0);
    }
    hold = anchor = null;
  };
  el.addEventListener("touchend",end,{passive:false,capture:true});
  el.addEventListener("touchcancel",end,{passive:false,capture:true});
  // Block synthetic mouse/click events that Chromium fires after touchend so
  // xterm does not clear the fresh selection, focus the keyboard, or forward a
  // click to the remote program.
  for (const type of ["mousedown", "mouseup", "click"]) {
    el.addEventListener(type, e => {
      if ((term.selecting || performance.now() - ended < 700) && !menu?.contains(e.target) && !isHandleTarget(e.target)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);
  }
  // xterm moves and focuses its textarea on contextmenu, which opens the
  // keyboard; Android fires it for every long press.
  el.addEventListener("contextmenu",e => { e.preventDefault(); e.stopPropagation(); },true);
  return term.onScroll(() => { closeMenu(); closeHandles(); });
}
function bindTerminalTaps(el,term,p) {
  const viewport = el.querySelector(".xterm-viewport");
  let scrolled = -Infinity, tap = null;
  viewport?.addEventListener("scroll",() => { scrolled = performance.now(); },{passive:true});
  const allowed = y => {
    const screen = el.querySelector(".xterm-screen");
    if (!screen || !term.rows) return false;
    const rect = screen.getBoundingClientRect(), b = term.buffer.active;
    const alt = b.type === "alternate", line = rect.height / term.rows;
    const row = b.baseY + b.cursorY - b.viewportY;
    const local = y - rect.top;
    if (alt && local >= rect.height*.75 && local <= rect.height) return true;
    if (row < 0 || row >= term.rows) return false;
    const height = Math.min(rect.height, Math.max(line,alt ? 132 : 44));
    const start = Math.max(0,Math.min((row+.5)*line - height/2,rect.height-height));
    return local >= start && local <= start + height;
  };
  el.addEventListener("pointerdown",e => {
    const start = performance.now();
    tap = e.isPrimary && e.button === 0 && start-scrolled >= 110 && !term.hasSelection() &&
      !term.gliding?.() && !e.target.closest(".termSelectMenu, .termHandle")
      ? {x:e.clientX,y:e.clientY,start} : null;
  },true);
  const moved = e => Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>10;
  el.addEventListener("pointermove",e => { if (tap && moved(e)) tap=null; },true);
  el.addEventListener("pointercancel",()=>{tap=null;});
  const validTap = e => current === p && tap && !term.hasSelection() &&
    performance.now()-tap.start < 500 && !moved(e);
  const canFocus = e => validTap(e) && allowed(e.clientY);
  // xterm focuses on synthetic mouse-down after a touch. Keep mousedown from
  // focusing outside allowed rows, and forward mouse-tracking clicks via
  // tapMouse() on click so they work in any input mode without raising IME.
  el.addEventListener("mousedown",e => {
    if (!directMode || more || !canFocus(e) || term.modes.mouseTrackingMode !== "none") e.stopPropagation();
  },true);
  el.addEventListener("click",e => {
    if (validTap(e)) {
      const hitBanner = term.modes.mouseTrackingMode !== "none" && tapMouse(el, term, e.clientX, e.clientY);
      if (!hitBanner && allowed(e.clientY)) focusInput();
    }
    tap = null;
  });
}


// Unified button tap, press-feedback, hold, and click-suppression layer.
// One contact owns the press; fixed/floating chrome commits on touch release
// with generous thumb-drift tolerance so WebView never drops fast edge taps,
// while scrollable list/sheet buttons keep a tighter scroll-cancel threshold.
const KEY_BUTTON_SELECTOR = ".keyline button,.shortcuts button,.chat-controls button";
const FIXED_BUTTON_SELECTOR = "#termFloat > button,nav button,.caption button,#inputCard button:not(.chip)";
const SCROLL_TAP_DRIFT = 9;
const FIXED_TAP_DRIFT = 24;
let suppressed = null;
function haptic() {
  window.Android?.call(0, "keyTap", "{}");
}
function suppressClick(target = null, ms = 650) {
  suppressed = { target, until: performance.now() + ms };
}
function clearSuppressedClick(target = null) {
  if (suppressed && (!target || suppressed.target === target)) suppressed = null;
}
function commitTouchTap(button, { haptic: pulse = false } = {}) {
  if (!button?.isConnected || button.disabled) return false;
  suppressClick(null, 450);
  if (pulse) haptic();
  button.click();
  return true;
}
// Composable press-or-hold button (used by chat jump up/down).
function bindHoldTap(button, { holdMs = 350, onHold, onTap }) {
  let press = null;
  const clear = () => {
    if (!press) return;
    clearTimeout(press.timer);
    button.classList.remove("tracking");
    press = null;
  };
  button.dataset.customTap = "1";
  button.oncontextmenu = e => e.preventDefault();
  button.addEventListener("pointerdown", e => {
    if (!e.isPrimary || e.button !== 0 || button.disabled) return;
    clear();
    clearSuppressedClick();
    const p = press = { id: e.pointerId, x: e.clientX, y: e.clientY, held: false, cancelled: false };
    button.classList.add("tracking");
    p.timer = setTimeout(() => {
      if (press !== p || !button.isConnected || button.hidden || button.disabled) return;
      p.held = true;
      button.classList.remove("tracking");
      suppressClick(button);
      onHold?.();
    }, holdMs);
  });
  button.addEventListener("pointermove", e => {
    const p = press;
    if (!p || e.pointerId !== p.id || p.held || p.cancelled) return;
    const dist = Math.hypot(e.clientX - p.x, e.clientY - p.y);
    if (dist > 10) clearTimeout(p.timer);
    if (dist >= FIXED_TAP_DRIFT) {
      p.cancelled = true;
      button.classList.remove("tracking");
      suppressClick(button);
    }
  });
  const end = e => {
    const p = press;
    if (!p || e.pointerId !== p.id) return;
    clear();
    if (p.held || p.cancelled) return;
    if (e.type === "pointerup") {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) >= FIXED_TAP_DRIFT) {
        suppressClick(button);
        return;
      }
      if (e.pointerType === "touch") commitTouchTap(button);
    }
  };
  button.addEventListener("pointerup", end);
  button.addEventListener("pointercancel", end);
  button.addEventListener("click", e => {
    if (!button.disabled) onTap?.(e);
  });
}
// Composable edge-docked group: quick tap commits the child button (with 24px
// thumb-drift tolerance), while a 400ms hold lifts and slides along the edge.
function bindEdgeLift(group, { holdMs = 400, onMove, onDrop } = {}) {
  let press = null;
  group.dataset.customTap = "1";
  group.oncontextmenu = e => e.preventDefault();
  group.addEventListener("pointerdown", e => {
    if (!e.isPrimary || e.button !== 0) return;
    clearSuppressedClick();
    const btn = e.target.closest("button");
    const p = press = {
      id: e.pointerId, x: e.clientX, y: e.clientY,
      top: group.offsetTop, btn, lifted: false, cancelled: false,
    };
    btn?.classList.add("tracking");
    p.timer = setTimeout(() => {
      if (press !== p || !group.isConnected || group.hidden) return;
      p.lifted = true;
      p.btn?.classList.remove("tracking");
      group.classList.add("lifted");
      navigator.vibrate?.(12);
      try { group.setPointerCapture(p.id); } catch {}
    }, holdMs);
  });
  group.addEventListener("pointermove", e => {
    const p = press;
    if (!p || e.pointerId !== p.id) return;
    const dy = e.clientY - p.y, dist = Math.hypot(e.clientX - p.x, dy);
    if (!p.lifted) {
      if (dist > 10) clearTimeout(p.timer);
      if (dist >= FIXED_TAP_DRIFT && !p.cancelled) {
        p.cancelled = true;
        p.btn?.classList.remove("tracking");
        suppressClick(p.btn || group);
      }
      return;
    }
    onMove?.(p.top + dy);
  });
  const end = e => {
    const p = press;
    if (!p || e.pointerId !== p.id) return;
    clearTimeout(p.timer);
    p.btn?.classList.remove("tracking");
    press = null;
    if (!p.lifted) {
      if (e.type === "pointerup" && !p.cancelled && p.btn && !p.btn.hidden &&
          Math.hypot(e.clientX - p.x, e.clientY - p.y) < FIXED_TAP_DRIFT &&
          e.pointerType === "touch") {
        commitTouchTap(p.btn);
      }
      return;
    }
    suppressClick(null, 600);
    group.classList.remove("lifted");
    onDrop?.(e.type === "pointerup");
  };
  group.addEventListener("pointerup", end);
  group.addEventListener("pointercancel", end);
}
function cancelGesture() {
  if (!gesture) return;
  const g = gesture;
  gesture = null;
  clearTimeout(g.timer);
  g.button?.classList.remove("tracking");
  g.surface?.style.removeProperty("transform");
  if (g.kind === "row" && g.dragging) closeSwipe();
}
function blockClick(g) {
  suppressClick(g.held || g.dragging ? null : g.button);
}
document.addEventListener("click", e => {
  if (e.detail) {
    if (e.isTrusted && suppressed && performance.now() < suppressed.until &&
        (!suppressed.target || suppressed.target.contains(e.target))) {
      suppressed = null;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    const keyBtn = e.target.closest(KEY_BUTTON_SELECTOR);
    if (keyBtn && (e.pointerType === "touch" || e.sourceCapabilities?.firesTouchEvents || keyBtn.disabled || overlay.childElementCount)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
  }
  const button = e.target.closest(".paneRow > button,.paneRow > .botSwipeBody,.switcher .chip");
  const entry = paneButtons.get(button);
  if (entry && !entry.remove && (entry.host ? !hosts.includes(entry.host) || entry.host.removing : !liveRow(entry.p,entry.id))) {
    e.stopImmediatePropagation();
    toast(staleAgent);
    refresh();
  }
},true);
document.addEventListener("mousedown",e=>{
  if (e.isTrusted && suppressed && performance.now() < suppressed.until &&
      (!suppressed.target || suppressed.target.contains(e.target))) {
    e.preventDefault();
    return;
  }
  if (e.target.closest(
    ".shortcuts button,#inputButtons button,.composer button,.terminal-pad button,.kbd-tabs button,.shellBar button,.switcher .chip,#inputCard .composerGrip,#termFloat button,.chatJump button"
  )) e.preventDefault();
},true);
function holdMenu(g) {
  if (gesture!==g || g.held || !g.button.isConnected || overlay.childElementCount) return;
  g.held = true;
  blockClick(g);
  haptic();
  rowMenu(g.entry);
}
document.addEventListener("contextmenu",e=>{
  const b = e.target.closest(".paneRow > button,.paneRow > .botSwipeBody,.switcher .chip");
  const entry = paneButtons.get(b);
  if (!entry) return;
  e.preventDefault();
  if (gesture?.button===b) holdMenu(gesture);
  else if (!overlay.childElementCount) rowMenu(entry);
});
document.addEventListener("pointerdown",e=>{
  cancelGesture();
  if (!e.isPrimary || e.button!==0) return;
  clearSuppressedClick();
  const rawBtn=e.target.closest("button"), swipeBody=e.target.closest(".paneRow > .botSwipeBody");
  const button=paneButtons.has(rawBtn) ? rawBtn : (swipeBody && paneButtons.has(swipeBody) ? swipeBody : rawBtn);
  const entry=paneButtons.get(button);
  const g={x:e.clientX,y:e.clientY,pointer:e.pointerId,started:performance.now(),entry,button};
  if (swipe && e.target.closest(".swipeTray")) {
    if (button) {
      g.kind = "tray";
      gesture = g;
      button.classList.add("tracking");
    }
    return;
  }
  if (swipe && !e.target.closest(".swipeTray")) {
    const tappedOpenRow = swipe.wrap.contains(e.target);
    closeSwipe();
    if (tappedOpenRow) return blockClick(g);
  }
  if (button?.disabled || e.target.closest(".keyline,.shortcuts,.chat-controls,.key-pages,[data-custom-tap]")) return;
  const sheet=e.target.closest(".sheet");
  const inTop = sheet && !button && !e.target.closest("input,select,textarea") &&
    (e.clientY-sheet.getBoundingClientRect().top<28 || e.target.closest(".editNav,.bar"));
  if (inTop && sheet.scrollTop<=1) {
    g.kind="sheet"; g.surface=sheet;
  } else if (!overlay.childElementCount && entry) {
    g.kind=entry.chip ? "chip":"row";
    g.timer=setTimeout(()=>holdMenu(g),480);
  } else if (current && !overlay.childElementCount && e.target.closest(".composerGrip")) {
    g.kind="grip"; g.surface=$("#inputCard");
  } else if (current && !overlay.childElementCount && !button && e.clientX<=24 && e.target.closest("#screen")) {
    g.kind="back"; g.surface=main; g.page=current;
  } else if (button && button.matches(FIXED_BUTTON_SELECTOR)) {
    g.kind="fixed";
  } else if (!button) return;
  gesture=g;
  button?.classList.add("tracking");
},true);
document.addEventListener("pointermove", e=>{
  const g=gesture;
  if (!g || e.pointerId!==g.pointer || g.held) return;
  const dx=e.clientX-g.x,dy=e.clientY-g.y;
  if (g.kind==="tray" || g.kind==="fixed") {
    if (Math.hypot(dx,dy)>=FIXED_TAP_DRIFT) {
      if (g.button) blockClick(g);
      cancelGesture();
    }
    return;
  }
  if (!g.dragging) {
    if (Math.hypot(dx,dy)<SCROLL_TAP_DRIFT) return;
    clearTimeout(g.timer);
    g.button?.classList.remove("tracking");
    if (!g.kind || g.kind==="chip" ||
        (["row","back"].includes(g.kind) ? Math.abs(dx)<Math.abs(dy)*1.15 : dy<Math.abs(dx))) {
      if (g.button) blockClick(g);
      cancelGesture();
      return;
    }
    g.dragging=true;
  }
  if (g.kind==="row") {
    if (!g.button.isConnected) return cancelGesture();
    reveal(g,dx);
  } else if (g.kind==="back") {
    if (!reduceMotion()) main.style.transform="translateX("+ Math.max(0,dx)+"px)";
  } else if (g.surface?.isConnected) {
    const amount=Math.max(0,dy);
    const offset = g.kind==="grip" ? 18*(1-1/(1+.55*amount/18)) : amount;
    if (!reduceMotion()) g.surface.style.transform="translateY("+offset+"px)";
  }
},true);
document.addEventListener("pointerup", e=>{
  const g=gesture;
  if (!g || e.pointerId!==g.pointer) return;
  clearTimeout(g.timer);
  gesture=null;
  g.button?.classList.remove("tracking");
  if (g.kind==="tray") {
    const active = swipe;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    const hit = active && active.tray.contains(g.button) &&
      (Math.hypot(dx, dy) < FIXED_TAP_DRIFT || g.button.contains(document.elementFromPoint(e.clientX, e.clientY)));
    if (hit) {
      suppressClick(null);
      swipeAction(active);
    }
    return;
  }
  if (g.kind==="fixed") {
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    const hit = g.button?.isConnected && !g.button.disabled &&
      (Math.hypot(dx, dy) < FIXED_TAP_DRIFT || g.button.contains(document.elementFromPoint(e.clientX, e.clientY)));
    if (!hit) return blockClick(g);
    if (e.pointerType === "touch") commitTouchTap(g.button);
    return;
  }
  if (g.held) return blockClick(g);
  if (!g.dragging) {
    if (g.button && !g.button.contains(document.elementFromPoint(e.clientX,e.clientY))) blockClick(g);
    return;
  }
  blockClick(g);
  const dx=e.clientX-g.x,dy=e.clientY-g.y;
  g.surface?.style.removeProperty("transform");
  if (g.kind==="row" && swipe) {
    if (swipe.full && Math.abs(dx)>=swipe.wrap.clientWidth*.63) swipeAction(swipe);
    else if (Math.abs(dx)<36) closeSwipe();
    else {
      swipe.tray.style.width="82px";
      swipe.button.style.transform="translateX("+(swipe.right ? 82 : -82)+"px)";
    }
  }
  if (g.kind==="back" && current===g.page && dx>=72 && Math.abs(dy)<=dx*.75 && !overlay.childElementCount) leave();
  if (g.kind==="grip" && g.surface.isConnected &&
      (dy>=44 || (dy>=15 && dy*200/Math.max(1,performance.now()-g.started)>=120))) hideInput();
  if (g.kind==="sheet" && g.surface.isConnected && dy>=Math.min(96,g.surface.clientHeight*.32) &&
      !g.surface.matches("[data-edited],[data-busy]")) dismiss();
},true);
document.addEventListener("pointercancel", e=>{
  if (gesture?.pointer===e.pointerId) cancelGesture();
},true);
window.addEventListener("blur",cancelGesture);
document.addEventListener("visibilitychange",()=>{if(document.hidden) cancelGesture();});
main.addEventListener("scroll",()=>{if(!gesture) closeSwipe();},{passive:true});
overlay.addEventListener("input",e=>{
  const sheet=e.target.closest(".sheet");
  if (sheet?.querySelector("#addr")) sheet.dataset.edited="true";
});
