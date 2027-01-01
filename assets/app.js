"use strict";
const $ = (s) => document.querySelector(s),
  main = $("main"),
  nav = $("nav"),
  overlay = $("#overlay");
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const icon = (n) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true">' +
  (icons[n] || "") +
  "</svg>";
const arrow = '<span class="arrow">' + icon("chevron-right") + "</span>";
const actions = new Map();
let index = 0,
  toastTimer;
function act(fn) {
  actions.set(++index, fn);
  return 'data-action="' + index + '"';
}
const btn = (content, fn, cls = "", label = "") =>
  "<button " +
  act(fn) +
  ' class="' +
  cls +
  '" aria-label="' +
  esc(label || content.replace(/<[^>]+>/g, " ").trim()) +
  '">' +
  content +
  "</button>";
const ib = (n, fn, label, cls = "") => btn(icon(n), fn, cls, label);
const bubble = (html) => '<div class="bubble">' + html + "</div>";
const card = (s) => '<div class="card">' + s + "</div>";
const cell = (n, text, fn, right = arrow, sub = "") =>
  btn(
    (n ? '<span class="icon">' + icon(n) + "</span>" : "") +
      '<span class="grow">' +
      esc(text) +
      (sub ? "<small>" + esc(sub) + "</small>" : "") +
      "</span>" +
      right,
    fn,
    "cell",
    sub ? text + " " + sub : text,
  );
const field = (text, id, value = "", type = "text", placeholder = "") =>
  '<label class="field">' +
  esc(text) +
  '<input autocomplete="off" autocapitalize="off" spellcheck="false" id="' +
  id +
  '" type="' +
  type +
  '" value="' +
  esc(value) +
  '" placeholder="' +
  esc(placeholder) +
  '"></label>';
const segment = (arr, selected, fn) =>
  '<div class="segment">' +
  arr.map((s, i) => btn(s, () => fn(i), i === selected ? "on" : "")).join("") +
  "</div>";
const empty = (n, t, s, cta = "") =>
  '<div class="empty">' + icon(n) + "<b>" + esc(t) + "</b><p>" + esc(s) + "</p>" + cta + "</div>";
function toast(msg) {
  clearTimeout(toastTimer);
  $("#toast").textContent = msg;
  toastTimer = setTimeout(() => ($("#toast").textContent = ""), 3600);
}
function showError(e) {
  toast(e.message || String(e));
}
let modalRevision = 0;
let overlayClosedAt = 0;
function mount(el, content) {
  const hadOverlay = el === overlay && el.childElementCount > 0;
  if (el === overlay) modalRevision++;
  el.querySelectorAll("[data-action]").forEach((b) => actions.delete(+b.dataset.action));
  el.innerHTML = content;
  if (el === overlay) {
    if (hadOverlay && !el.childElementCount) overlayClosedAt = Date.now();
    // aria-modal alone does not stop WebView from activating a covered key.
    for (const background of [main, nav, $("#hostIssues")]) background.toggleAttribute("inert", !!el.childElementCount);
  }
  if (el === overlay || el.id === "dirPicker") {
    const sheet = el === overlay ? el.querySelector(".sheet") : el;
    if (sheet) {
      sheet.setAttribute("role","dialog");
      sheet.setAttribute("aria-modal","true");
      sheet.insertAdjacentHTML("beforeend", '<div class="sheetGrip" aria-hidden="true"></div>');
      sheet.tabIndex = -1;
      sheet.focus({ preventScroll: true });
    }
  }
}
document.addEventListener("click", async (e) => {
  if (e.target === overlay) return overlay.querySelector("[data-edited],[data-busy]") ? undefined : dismiss();
  if (overlay.childElementCount && !overlay.contains(e.target)) return;
  let b = e.target.closest("button[data-action]");
  if (!b || b.disabled) return;
  let fn = actions.get(+b.dataset.action);
  try {
    let result = fn?.();
    if (result?.then) {
      b.disabled = true;
      await result;
    }
  } catch (err) {
    showError(err);
  } finally {
    if (b.isConnected && b.classList.contains("primary") && b.closest(".sheet")) delete b.closest(".sheet").dataset.busy;
    if (b.isConnected && b.classList.contains("send")) $("#draft")?.oninput();
    else if (b.isConnected && b.classList.contains("confirmEdit")) $("#termText")?.oninput();
    else b.disabled = false;
  }
});
function sheet(title, content) {
  mount(
    overlay,
    '<section class="sheet"><div class="bar"><h2 class="grow">' +
      esc(title) +
      "</h2>" +
      ib("x", dismiss, "关闭", "round") +
      "</div>" +
      content +
      "</section>",
  );
}
function dismiss() {
  closeSwipe();
  const signIn = $("#signIn") && signInQueue[0];
  if (signIn && !signIn.answered) answerSignIn(signIn, null);
  if ($("#dirPicker")) return $("#dirPicker").closePicker();
  mount(overlay, "");
}
function question(title, text, action, fn) {
  sheet(
    title,
    '<p class="selectable">' +
      esc(text) +
      "</p>" +
      btn(
        action,
        () => {
          dismiss();
          return fn();
        },
        "primary",
      ) +
      btn("取消", dismiss, "plain"),
  );
}
function back() {
  if (overlay.childElementCount) return dismiss();
  if (closeSwipe()) return;
  if (typeof settingsBack==="function" && settingsBack()) return;
  if (main.classList.contains("hostDetail024")) return $("#content").returnToParent();
  if (current && more) return hideInput();
  if (current) return leave();
  if (typeof botBack === "function" && botBack()) return;
  if (tab !== 0) return go(0);
  if (window.Android) call("exit");
}
document.addEventListener("keydown", (e) => {
  if (!overlay.childElementCount || e.isComposing || e.keyCode === 229) return;
  if (e.key === "Escape") return back();
  if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey) return;
  // Keep external keyboards inside the current sheet, including older WebViews
  // without inert. A directory picker can be stacked above its parent form.
  const sheet = $("#dirPicker") || overlay.querySelector(".sheet");
  if (!sheet) return;
  const items = [...sheet.querySelectorAll("button,input,select,textarea,a[href],[tabindex]")]
    .filter(el => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length && !el.closest("[inert]"));
  const index = items.indexOf(document.activeElement);
  if (index < 0 || index === (e.shiftKey ? 0 : items.length - 1)) {
    e.preventDefault();
    (items[e.shiftKey ? items.length - 1 : 0] || sheet).focus();
  }
});
let hosts = [],
  pub = "",
  tab = 0,
  demo = false,
  filter = "",
  query = "",
  compact = false,
  byHost = false,
  collapsed = new Set(),
  current = null;
let usageID = "",
  usageRange = 2,
  metric = 0,
  ghTab = 0,
  ghKey = "",
  ghRows = null,
  ghError = "";
const pages = ["Agent", "终端", "GitHub", "用量", "主机", "设置"],
  symbols = ["agent-stars", "square-terminal", "git-branch", "usage-bars", "server", "settings"];
// A terminal of the bot's Herdr session has a host of its own: same SSH, another socket.
const rootHost = (h) => h?.parent || h;
const knownHost = (h) => hosts.includes(rootHost(h));
const all = () => hosts.flatMap((h) => (h.online ? h.items || [] : []));
const hostVisible = (h) => !filter || (filter instanceof Set ? filter.has(h.id) : h.id === filter);
const chosen = () => all().filter((p) => hostVisible(p.host));
// iOS AgentStatusPalette: working is yellow, done green, idle muted.
const palette = {
  error: "var(--st-red)",
  blocked: "var(--st-red)",
  running: "var(--st-yellow)",
  working: "var(--st-yellow)",
  done: "var(--st-green)",
};
const color = (p) => palette[p.status] || "var(--st-muted)";
const agentStatusLabels = new Map([
  ["blocked", "等待回应"], ["working", "运行中"], ["running", "运行中"],
  ["done", "已完成"], ["idle", "空闲"], ["error", "错误"], ["unknown", ""],
]);
const agentStatusTitle = (status) => agentStatusLabels.get(status) ?? status;
const dot = (p) => '<i class="dot" style="color:' + color(p) + '"></i>';
const diff = (p) =>
  p.diff?.some(Boolean)
    ? '<span class="green">+' +
      Number(p.diff[0]) +
      '</span> <span class="red">−' +
      Number(p.diff[1]) +
      "</span>"
    : "";
const markNames = new Set([
  "agy",
  "amp",
  "claude",
  "cline",
  "codex",
  "copilot",
  "cursor",
  "devin",
  "gemini",
  "grok",
  "hermes",
  "kilo",
  "kimi",
  "kiro",
  "mastracode",
  "omp",
  "opencode",
  "pi",
  "qodercli",
  "qwen",
]);
function mark(p) {
  const raw = String(p.kind || "").toLowerCase();
  const kind =
    {
      "kiro-cli": "kiro",
      "claude-code": "claude",
      "oh-my-pi": "omp",
      "grok-build": "grok",
      antigravity: "agy",
      "github-copilot": "copilot",
    }[raw] || raw;
  const brand =
    {
      claude: "#e27858",
      codex: "#8b94ff",
      gemini: "#57abff",
      amp: "#f56143",
      pi: "#65b4dc",
      opencode: "#eeeeef",
    }[kind] || "#c5c5cb";
  const glyph = markNames.has(kind)
    ? '<i style="--img:url(' + kind + ".svg);--brand:" + brand + '"></i>'
    : icon("bot");
  const active = p.status === "working" || p.status === "running";
  return (
    '<span class="ring ' + (active ? "spin" : "") + '" style="--color:' +
    color(p) +
    ";--progress:" +
    (active ? "72%" : "100%") +
    '"><span class="mark">' +
    glyph +
    "</span></span>"
  );
}
function welcome() {
  main.className = "";
  nav.hidden = true;
  mount(
    main,
    '<section class="welcome"><img src="logo.png"><h1>Heeler</h1><p class="muted">连接自己的电脑，随时查看和操作编程 Agent。</p>' +
      [
        ["sparkles", "Agents", "在一个列表中查看多台主机上的工作进度。"],
        ["square-terminal", "实时终端", "在对话与终端之间切换，继续远程工作。"],
        ["server", "直接通过 SSH 连接", "设备密钥保存在本机，连接由你确认。"],
      ]
        .map(
          ([n, t, s]) =>
            '<div class="row">' + icon(n) + "<div><b>" + t + "</b><small>" + s + "</small></div></div>",
        )
        .join("") +
      "<br>" +
      btn(icon("scan-qr-code") + " 导入配对码", pairSheet, "primary") +
      btn("手动添加主机", () => addHost(), "secondary") +
      btn("试用演示", startDemo, "plain") +
      btn("电脑端设置", setupGuide, "sub") +
      "</section>",
  );
}
function resetMode() {
  filter = usageID = ghKey = ghError = query = "";
  ghRows = null;
  ghTab = 0;
  resetTouches();
  collapsed.clear();
  drafts.clear();
  draftSelections.clear();
  uncertainDrafts.clear();
}
function startDemo() {
  demo = true;
  if (localStorage.agentStatus === "1") updateAgentStatus(true);
  resetMode();
  hosts = [
    ["Studio Mac", "studio-mac.local", 2022, 1, ["Herdr TUI", "Herdr Core", "Tmux", "Rex"]],
    ["Build Server", "build-server.local", 47420, 17, ["build"]],
  ].map(([name, addr, port, ms, backends], i) => ({
    id: "demo" + i,
    name,
    addr,
    port,
    ms,
    user: "zingerbee",
    backends,
    home: "/Users/zingerbee",
    demo: true,
    online: true,
    items: [],
  }));
  const names = [
    "Storefront",
    "Auth Service",
    "Release CLI",
    "Inventory",
    "Analytics",
    "Notifications",
    "Admin Dashboard",
    "Search",
    "Payments API",
    "Docs",
    "Mobile App",
    "Sync Engine",
  ];
  const repos = [
    "checkout-retry",
    "login-lockout",
    "dry-run",
    "stock-reconcile",
    "weekly-retention",
    "quiet-hours",
    "csv-export",
    "search-ranking",
    "webhook-retries",
    "docs-site",
    "deep-links",
    "sync",
  ];
  names.forEach((name, i) => {
    let host = hosts[[1, 2, 6, 8].includes(i) ? 1 : 0],
      group = repos[i];
    let p = {
      name,
      group,
      host,
      cwd: "~/workspace/" + group,
      agent: true,
      kind: [5, 7, 9, 10].includes(i) ? "codex" : "claude",
      status: i === 0 ? "blocked" : i < 7 ? "running" : i === 7 ? "done" : "unknown",
      key: "demo" + i,
      diff: [[82, 2], [52, 2], [35, 1], [29, 1], null, [38, 2], null, [52, 7], [143, 8], null, [10, 1]][i],
    };
    host.items.push(p);
    if ([0, 3, 7, 9].includes(i))
      host.items.push({
        ...p,
        agent: false,
        group: name,
        name: i === 0 ? "tests" : i === 9 ? "git" : "shell",
        key: "term" + i,
      });
  });
  go(0);
}
async function boot() {
  demo = false;
  resetMode();
  hosts = [];
  filter = "";
  usageID = "";
  ghRows = null;
  ghKey = "";
  tab = 0;
  if (window.Android) {
    let data = await call("list");
    pub = data.pub;
    hosts = data.hosts;
    for (const h of hosts) {
      const pending = pendingHostStates.get(h.id);
      if (pending) {
        pendingHostStates.delete(h.id);
        applyHostState(pending);
      }
    }
  }
  if (!hosts.length) return welcome();
  render();
  await Promise.all(hosts.filter((h) => !h.jump).map(reconnect));
  await Promise.all(hosts.filter((h) => h.jump).map(reconnect));
}
function go(i) {
  closeSwipe();
  if (current) stopDetail();
  if (typeof closeBot === "function") closeBot();
  tab = i;
  query = "";
  main.scrollTop = 0;
  dismiss();
  render();
}
function render() {
  if (current) return;
  if (typeof botOpen === "function" && botOpen()) return paintBot();
  main.className = "home024 tab"+tab;
  nav.hidden = false;
  mount(
    nav,
    pages
      .map((s, i) =>
        (i === 2 && localStorage.githubTab !== "on") || (i === 3 && localStorage.usageTab === "off") || (i === 5 && settingsUnderHosts())
          ? ""
          : btn(icon(symbols[i]) + s, () => tab === i && main.classList.contains("home024") ? main.scrollTo({top:0,behavior:reduceMotion() ? "instant" : "smooth"}) : go(i), tab === i ? "selected" : "", s),
      )
      .join(""),
  );
  nav.querySelector(".selected")?.setAttribute("aria-current", "page");
  const choose = ib("list-filter", chooseFilter, "筛选主机", filter || (tab === 0 && statusFilter.size) ? "blue" : "");
  const tools = [
    () =>
      bubble(
        choose +
          ib(
            "machine-list",
            () => {
              sheet("Agent 列表",card(cell("search","搜索 Agent",() => {
                dismiss(); $(".search").hidden=false; $("#query").focus();
              })+cell("list",compact?"显示详细信息":"精简列表",()=>{
                compact=!compact; dismiss(); render();
              })+cell("server","按主机分组",()=>{
                localStorage.groupAgents=localStorage.groupAgents==="1"?"0":"1";
                dismiss();render();
              },localStorage.groupAgents==="1"?icon("check"):"")+cell("folder","按工作区分组",()=>{
                localStorage.groupWorkspaces=groupsSpaces()?"0":"1";
                dismiss();render();
              },groupsSpaces()?icon("check"):"")));
            },
            "切换列表",
          ) +
          ib("plus", startMenu, "新建"),
      ),
    () =>
      bubble(
        choose + ib("machine-list", () => {
          sheet("终端分组",card(cell("server","按主机排列",()=>{byHost=true;dismiss();render()},byHost?icon("check"):"")+
            cell("folder","按工作区排列",()=>{byHost=false;dismiss();render()},!byHost?icon("check"):"")+
            cell("list-filter","筛选主机",chooseFilter)));
        }, "切换分组") +
          ib("plus", () => newPane(false), "新建终端"),
      ),
    () =>
      bubble(
        ib(
          "refresh-cw",
          () => {
            ghRows = null;
            ghError = "";
            render();
          },
          "刷新",
        ),
      ),
    () => bubble(btn(esc(usageHost()?.name || "所有主机") + icon("chevron-down"), chooseUsage, "words")),
    () =>
      bubble(ib("scan-qr-code", pairSheet, "导入配对码") + ib("plus", () => addHost(), "手动添加")) +
      (settingsUnderHosts() ? ib("settings", settings, "设置", "round") : ""),
    () => "",
  ];
  const bar =
    '<div class="bar">' +
    (tab === 4 && hosts.length > 1 ? btn(
      '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 21V3L2 8M7 3l5 5m5-5v18l-5-5m5 5 5-5"/></svg>',
      sortHostsMenu, "round", "主机排序") : "") +
    (demo ? btn("演示 · 退出", boot, "sub") : "") +
    '<span class="grow"></span>' +
    tools[tab]() +
    "</div>";
  mount(main, bar + "<h1>" + pages[tab] + '</h1><div id="content"></div>');
  if (tab === 0) {
    mount(
      $("#content"),
      '<div class="search"'+(query?"":" hidden")+'>' +
        icon("search") +
        '<input id="query" placeholder="搜索 Agent" type="search" value="' +
        esc(query) +
        '">' + ib("x",()=>{query="";render()},"取消搜索") + '</div><div id="rows"></div>',
    );
    $("#query").oninput = (e) => {
      query = e.target.value;
      agents();
    };
    agents();
  } else if (tab === 1) terminals();
  else if (tab === 2) github();
  else if (tab === 3) usage();
  else if (tab === 5) mount($("#content"), settingsBody());
  else hostList();
  paintHostIssues();
}
// Project the same slots for the import preview and the list. Keep values
// as text until the last step, including terminal titles and plugin tokens.
function sidebarLines(p, layout) {
  const values = p.sidebar || { workspace: p.group, agent: p.name, terminal_title_stripped: p.name };
  function resolve(token) {
    if (token === "changes") {
      const html = diff(p);
      return html ? { token, html, text: "" } : null;
    }
    if (token === "status_badge") {
      const text = agentStatusTitle(p.status);
      return text ? { token, text, badge: true } : null;
    }
    if (token === "host") return p.host?.name ? { token, text: p.host.name } : null;
    let text;
    if (token.startsWith("$") || token.startsWith("label:")) {
      const key = token.slice(token.startsWith("$") ? 1 : 6);
      if (Object.prototype.hasOwnProperty.call(values.tokens || {}, key)) text = values.tokens[key];
    } else {
      switch (token) {
        case "status":
        case "state_text": text = agentStatusTitle(p.status); break;
        case "backend": text = p.backend === "herdr" ? "tui" : p.backend; break;
        case "directory": text = p.cwd?.split("/").filter(Boolean).pop(); break;
        case "path": text = p.cwd; break;
        case "kind": text = p.kind === "pi" ? "π" : p.kind; break;
        default: text = values[token];
      }
    }
    return typeof text === "string" && text.trim() ? { token, text } : null;
  }
  const project = (row) => {
    const items = (row || [])
      .map(item => {
        const hit = resolve(item.token);
        return hit ? { ...item, ...hit } : null;
      })
      .filter(Boolean);
    const marked = markNames.has(p.kind) && items.some(item => item.token !== "agent");
    return items.filter(item => !(marked && item.token === "agent" &&
      item.text.trim().toLowerCase() === p.kind));
  };
  const leading = [0, 1, 2].map(i => project(layout.rows?.[i]));
  const trailing = [0, 1, 2].map(i => project(layout.trailing?.[i]));
  if (!leading.some(r => r.length)) leading[0].push({ token: "agent", text: values.agent || p.name || "Agent" });
  return { leading, trailing };
}
function sidebarText(p, layout, concise = false, grouped = false, lines = sidebarLines(p, layout)) {
  const { leading, trailing } = lines;
  const title = Math.max(0, leading.findIndex(r => r.length));
  const renderItem = item => {
    if (item.html) return item.html;
    if (item.badge) return '<span class="statusBadge" style="--st:' + color(p) + '">' + esc(item.text) + "</span>";
    return item.dim ? '<span class="sidebarDim">' + esc(item.text) + "</span>" : esc(item.text);
  };
  const joinLead = row => row.map(renderItem).join(" · ");
  const filterTrail = row => row.filter(item => !(grouped && item.token === "host"));
  const joinTrail = row => row.map(renderItem).join("　");
  let headTrail = filterTrail(trailing[title]);
  if (concise) {
    const extraChanges = [0, 1, 2].filter(i => i !== title)
      .flatMap(i => trailing[i].filter(item => item.token === "changes"));
    if (extraChanges.length && !headTrail.some(item => item.token === "changes"))
      headTrail = [...headTrail, extraChanges[0]];
  }
  const meta = joinTrail(headTrail);
  let result = '<span class="grow clip agentText"><span class="agentHead"><b class="clip">' +
    joinLead(leading[title]) + '</b>' + pinMark(p) + (meta ? '<span class="sub clip">' + meta + '</span>' : '') + '</span>';
  if (!concise) {
    for (let i = title + 1; i < 3; i++) {
      const lead = leading[i], trail = filterTrail(trailing[i]);
      if (!lead.length && !trail.length) continue;
      result += '<span class="agentDetail"><small class="clip">' + joinLead(lead) + '</small>' +
        (trail.length ? '<span class="sub">' + joinTrail(trail) + '</span>' : '') + '</span>';
    }
  }
  return result + '</span>';
}
// Agents of one workspace fold together. What is folded is kept, so the list looks the same the next time.
const groupsSpaces = () => localStorage.groupWorkspaces !== "0";
const foldedSpaces = new Set((() => { try { const saved = JSON.parse(localStorage.foldedWorkspaces || "[]"); return Array.isArray(saved) ? saved : []; } catch { return []; } })());
const spaceKey = p => JSON.stringify([workspaceKey(p), p.group]);
function spaceHeader(items, key, several) {
  const first = items[0], open = !foldedSpaces.has(key), count = (...states) => items.filter(p => states.includes(normalStatus(p.status))).length;
  const parts = [["blocked", count("blocked", "error"), "个等你"], ["running", count("running"), "个在做"], ["done", count("done"), "个做完"]].filter(([, n]) => n)
    .map(([status, n, words]) => '<em style="color:' + palette[status] + '">' + n + " " + words + "</em>");
  return btn(icon(open ? "chevron-down" : "chevron-right") + '<b class="clip">' + esc(first.group || "未命名") + "</b>" + (isWorkspacePinned(first) ? '<span class="pinMark">' + icon("pin") + "</span>" : "") +
    '<span class="grow"></span><span class="sub">' + (several ? esc(first.host.name) + " · " : "") + (parts.join(" · ") || items.length + " 个") + "</span>", () => {
      if (open) foldedSpaces.add(key); else foldedSpaces.delete(key);
      if (!demo) try { localStorage.foldedWorkspaces = JSON.stringify([...foldedSpaces].slice(-200)); } catch { /* full: it holds until the app closes */ }
      refresh();
    }, "spaceHeader").replace("<button ", '<button aria-expanded="' + open + '" ');
}
/** The header has the workspace already. A row keeps it only when it has nothing else to say. */
const withoutSpace = lines => ({ ...lines, leading: lines.leading.map(row => { const rest = row.filter(item => item.token !== "workspace"); return rest.length ? rest : row; }) });
function agents() {
  let order = ["blocked", "running", "working", "done", "idle", "unknown"];
  const config = new Map(), lines = new Map();
  let rows = chosen().filter(p => {
    if (!p.agent || (statusFilter.size && !statusFilter.has(normalStatus(p.status)))) return false;
    if (!config.has(p.host)) config.set(p.host, agentLayout(p.host));
    const layout = config.get(p.host);
    const projected = sidebarLines(p, layout);
    lines.set(p, projected);
    return !query || [p.name, p.group, p.cwd, p.host.name, p.kind,
      ...projected.leading.flat().map(item => item.text),
      ...projected.trailing.flat().map(item => item.text)]
      .join(" ").toLowerCase().includes(query.toLowerCase());
  });
  // Where a workspace stands does not depend on what its agents are doing.
  const places = new Map();
  for (const p of rows) if (!places.has(spaceKey(p))) places.set(spaceKey(p), places.size);
  rows.sort(
    (a, b) =>
      pinOrder(a,b) ||
      workspaceOrder(a,b) ||
      (order.indexOf(a.status) + 1 || 10) - (order.indexOf(b.status) + 1 || 10) ||
      (demo ? parseInt(a.key.slice(4)) - parseInt(b.key.slice(4)) : 0),
  );
  const visible=[];
  const grouped=localStorage.groupAgents==="1";
  const byMachine=new Map();
  for (const p of rows) {
    const machine=grouped?p.host:null;
    if (!byMachine.has(machine)) byMachine.set(machine,[]);
    byMachine.get(machine).push(p);
  }
  let html="";
  for (const [machine,items] of byMachine) {
    if (machine) {
      const id = "agents:"+machine.id;
      html+=machineHeader(machine,id);
      if (collapsed.has(id) && !query) continue;
    }
    const draw = (p, inSpace) => {
      const host=p.host;
      const fields=config.get(host);
      visible.push(p);
      const gap = Math.min(fields.rowGap || 0, 3), line = lines.get(p);
      return listButton(p, btn(mark(p) + sidebarText(p, fields, compact, grouped, inSpace ? withoutSpace(line) : line) + arrow,
        () => openPane(p), "row sidebarGap" + gap).replace("<button ", '<button data-testid="own-agent-row" '));
    };
    const spaces = new Map();
    for (const p of items) { const key = spaceKey(p); if (!spaces.has(key)) spaces.set(key, []); spaces.get(key).push(p); }
    if (query || !groupsSpaces() || spaces.size < 2) { for (const p of items) html += draw(p, false); continue; }
    const several = !grouped && new Set(items.map(p => p.host)).size > 1, lifted = list => list.some(isPinned) || isWorkspacePinned(list[0]);
    // The rows are sorted, so pinned groups are in the order of their pins already.
    const sorted = [...spaces].filter(([, list]) => lifted(list)).concat([...spaces].filter(([, list]) => !lifted(list)).sort(([a], [b]) => places.get(a) - places.get(b)));
    for (const [key, list] of sorted) {
      html += spaceHeader(list, key, several);
      if (!foldedSpaces.has(key)) html += '<div class="spaceRows">' + list.map(p => draw(p, true)).join("") + "</div>";
    }
  }
  const bots = typeof botHome === "function" && !query ? botHome() : "";
  if (typeof updateRow === "function" && !query) html = updateRow() + html;
  if (bots) html = bots + (html && hosts.some((h) => h.bot) ? '<h3 class="botSection">我开的</h3>' : "") + html;
  // A Host still connecting or failing is not a known-empty inventory.
  mount($("#rows"), html || (!query && hostsPending() ? "" : empty("sparkles", query?"未找到匹配的 Agent":"暂无 Agent",
    query?"换个关键词试试":"连接运行 Herdr TUI 或 tmux 的主机。",query?"":btn("查看主机",()=>go(4),"blue"))));
  bindRows(visible);
}
function machineHeader(h,id) {
  return btn('<span class="machineIcon">'+icon("server")+'<i></i></span><b class="grow clip">'+esc(h.name)+'</b>'+
    icon(collapsed.has(id)?"chevron-right":"chevron-down"),()=>{
      if (collapsed.has(id)) collapsed.delete(id); else collapsed.add(id);
      refresh();
    },"machineHeader");
}
function group(name, sub, id, body, mark = "") {
  return (
    btn(
      "<b>" +
        esc(name) +
        "</b>" + mark + '<span class="sub grow clip">' +
        esc(sub) +
        "</span>" +
        icon(collapsed.has(id) ? "chevron-right" : "chevron-down"),
      () => {
        collapsed.has(id) ? collapsed.delete(id) : collapsed.add(id);
        render();
      },
      "group",
    ) + (collapsed.has(id) ? "" : card(body))
  );
}
function terminals() {
  let groups = new Map();
  for (const p of chosen()) {
    if (p.agent && (byHost || p.workspace==null)) continue;
    const id = JSON.stringify(byHost ? ["host",p.host.id] : ["workspace",p.host.id,p.backend,
      p.core?.session,p.core?.id,p.serverPid,p.serverStart,p.workspace ?? p.group,p.group]);
    if (!groups.has(id)) groups.set(id,{first:p,rows:[]});
    if (!p.agent) groups.get(id).rows.push(p);
  }
  let html = "";
  const displayed = [];
  for (const h of hosts.filter(hostVisible)) {
    const own=[...groups].filter(([,entry]) => entry.first.host===h);
    if (!own.length) continue;
    if (!byHost) own.sort(([,a],[,b]) => workspaceOrder(a.first,b.first));
    for (const [id,{first,rows}] of own) {
      if (!collapsed.has(id)) displayed.push(...rows);
      const target = byHost ? {host:h,cwd:h.home} : rows[0] || first;
      html += group(byHost?h.name:first.group,byHost?"":h.name,id,rows.map(p=>listButton(p,cell(
        "square-terminal", p.name, ()=>openPane(p), arrow, (byHost && p.backend ? p.backend+" · ":"") + p.cwd,
      ))).join("") + btn(icon("plus")+" 新建终端",()=>newPane(false,target),"cell muted"),
        !byHost && isWorkspacePinned(first) ? '<span class="pinMark">' + icon("pin") + "</span>" : "");
    }
  }
  mount(
    $("#content"),
    html || (hostsPending() ? "" :
      empty(
        "square-terminal",
        "暂无终端",
        "新建终端，或连接主机上的现有会话。",
        btn("新建终端", () => newPane(false), "blue"),
      )),
  );
  bindRows(displayed);
}
const hostOrderKey = () => (demo ? "demo." : "") + "hostOrder";
function hostOrder() {
  const key = hostOrderKey();
  const mode = localStorage[key + ".mode"];
  if (mode === "asc" || mode === "desc") return mode;
  const raw = localStorage[key] || "[]";
  try {
    const order=JSON.parse(raw);
    if (Array.isArray(order)) return order;
  } catch { /* Ignore malformed preferences. */ }
  return [];
}
function orderedHosts() {
  const order=hostOrder();
  const rows=hosts.slice();
  if (Array.isArray(order)) {
    const rank = h => order.includes(h.id) ? order.indexOf(h.id) : order.length;
    return rows.sort((a,b)=>rank(a)-rank(b));
  }
  return rows.sort((a,b)=>(order==="asc"?1:-1)*a.name.localeCompare(b.name,"zh-CN",{numeric:true}));
}
function sortHostsMenu() {
  const current=hostOrder();
  function edit(rows) {
    const move=(i,j)=>{
      if (j<0 || j>=rows.length) return;
      [rows[i],rows[j]]=[rows[j],rows[i]];
      edit(rows);
    };
    sheet("重新排列主机",card(rows.map((h,i)=>'<div class="cell"><span class="grow clip">'+esc(h.name)+'</span>'+
      (i?ib("arrow-up",()=>move(i,i-1),"上移 "+h.name):"")+
      (i<rows.length-1?ib("arrow-down",()=>move(i,i+1),"下移 "+h.name):"")+'</div>').join(""))+
      btn("完成",()=>{
        localStorage[hostOrderKey()]=JSON.stringify(rows.map(h=>h.id));
        localStorage.removeItem(hostOrderKey()+".mode");
        dismiss();hostList();
      },"primary"));
  }
  const option=(name,value)=>cell("",name,()=>{
    if (value) localStorage[hostOrderKey()+".mode"]=value;
    else localStorage.removeItem(hostOrderKey()+".mode");
    dismiss();hostList();
  },(value?current===value:Array.isArray(current))?icon("check"):"");
  sheet("主机排序",card(option("手动","")+option("名称（A–Z）","asc")+option("名称（Z–A）","desc")+
    cell("machine-list","重新排列主机",()=>edit(orderedHosts()))));
}
function hostList() {
  if (main.classList.contains("hostDetail024")) return refreshHostDetails();
  const displayed=[];
  let html = "";
  for (const online of [true, false]) {
    const rows = orderedHosts().filter((h) => !!h.online === online);
    if (!collapsed.has("host"+online)) displayed.push(...rows);
    if (rows.length)
      html += group(online ? "已连接" : "未连接", rows.length, "host" + online,
        rows.map(hostOverviewRow).join(""));
  }
  const body = $("#content");
  body.classList.add("hostOverview024");
  mount(body, html || empty("server", "添加主机", "通过 SSH 连接到你的电脑。", btn("手动添加", () => addHost(), "blue")));
  if (!demo) body.querySelectorAll(".paneRow > button").forEach((button,i)=>{
    const host=displayed[i];
    button.disabled=!!host.removing;
    paneButtons.set(button,{host});
  });
}
function activeView() {
  if (current) return "detail";
  if (typeof botOpen === "function" && botOpen()) return "bot";
  if (nav.hidden) return "welcome";
  if (main.classList.contains("hostDetail024")) return "hostDetail";
  if (main.classList.contains("sPage")) return "settingsSubpage";
  return "tab";
}
function refresh(hostStateChanged = false) {
  paintHostIssues();
  const view = activeView();
  if (view === "detail" || view === "welcome" || view === "settingsSubpage") return;
  if (view === "bot") return paintBot();
  if (!$("#content") || listBusy()) return;
  if (view === "hostDetail") return refreshHostDetails();
  if (tab === 0) agents();
  else if (tab === 1) terminals();
  else if (tab === 2 && hostStateChanged) render();
  else if (tab === 3) hostStateChanged ? render() : refreshUsage();
  else if (tab === 4) hostList();
}
const pendingHostStates = new Map();
function syncHostSession(h, connGen) {
  h.syncing = true;
  const run = (async () => {
    try {
      await inventory(h, true);
      if (h.online && (h.connGen || 0) === connGen && typeof resumeTerminal === "function") resumeTerminal(h);
    } finally {
      if (h.syncPromise === run) {
        h.syncing = false;
        h.syncPromise = null;
      }
    }
    refresh(true);
  })();
  h.syncPromise = run;
  return run;
}
// Single JS consumer of native HostConnectionManager state transitions.
function applyHostState(snap) {
  if (!snap?.id) return;
  const h = hosts.find((x) => x.id === snap.id);
  if (!h) {
    pendingHostStates.set(snap.id, snap);
    return;
  }
  const wasOnline = !!h.online;
  const wasProbing = !!h.probing;
  const prevConnGen = h.connGen || 0;
  h.wasOnline = !!snap.wasOnline || wasOnline;
  h.paused = snap.phase === "paused";
  h.connecting = snap.phase === "connecting";
  h.backingOff = snap.phase === "backingOff";
  h.probing = !!snap.probing;
  h.offline = !!snap.offline;
  if (snap.phase === "connected") {
    const nextConnGen = snap.connGen || prevConnGen;
    const freshSession = !wasOnline || (snap.connGen && snap.connGen !== prevConnGen);
    h.online = true;
    h.connGen = nextConnGen;
    if (snap.home) h.home = snap.home;
    if (snap.socket) h.socket = snap.socket;
    h.warning = "";
    if (freshSession) {
      invalidateUsage(h);
      syncHostSession(h, nextConnGen);
    } else if (wasProbing && !h.probing && typeof onHostProbeAlive === "function") {
      onHostProbeAlive(h);
    }
  } else {
    if (wasOnline) {
      if (typeof noteHostDrop === "function") noteHostDrop(h);
      invalidateUsage(h);
    }
    h.syncing = false;
    h.online = false;
    h.probing = false;
    h.warning = snap.phase === "paused" || snap.phase === "idle" ? "" : snap.error || "";
    if (snap.phase === "paused" || snap.phase === "idle") {
      if (typeof invalidateHostCaches === "function") invalidateHostCaches(h.id);
      h.items = [];
      h.detected = [];
    }
  }
  refresh(true);
}
window.hostState = (snap) => {
  if (!demo) applyHostState(snap);
};
async function reconnect(h, force = false) {
  if (h.demo || !hosts.includes(h)) return;
  const native = !!window.Android?.hasNativeHostManager?.();
  if (native) {
    try {
      const connection = await call("connect", { id: h.id, force: !!force });
      if (!hosts.includes(h)) return;
      Object.assign(h, connection);
      if (!h.online && connection?.connGen) {
        applyHostState({
          id: h.id,
          phase: "connected",
          connGen: connection.connGen,
          wasOnline: true,
          home: connection.home || h.home || "",
          socket: connection.socket || h.socket || "",
          error: "",
        });
      }
      if (h.syncPromise) await h.syncPromise;
      else if (h.online && !Array.isArray(h.items)) await syncHostSession(h, h.connGen || 0);
      else if (h.online && typeof resumeTerminal === "function") resumeTerminal(h);
    } catch (_) {
      // Native HostConnectionManager already published backingOff/failed via window.hostState.
    }
    return;
  }
  // Offline mock bridge (Playwright fixtures without native Kotlin runtime).
  if (h.connecting && !force) return;
  applyHostState({ id: h.id, phase: "connecting", connGen: h.connGen || 0, wasOnline: !!h.wasOnline, error: "" });
  try {
    const connection = await call("connect", { id: h.id, force: !!force });
    if (!hosts.includes(h)) return;
    Object.assign(h, connection);
    applyHostState({
      id: h.id,
      phase: "connected",
      connGen: (h.connGen || 0) + 1,
      wasOnline: true,
      home: connection.home || h.home || "",
      socket: connection.socket || h.socket || "",
      error: "",
    });
    if (h.syncPromise) await h.syncPromise;
  } catch (e) {
    if (!hosts.includes(h)) return;
    applyHostState({
      id: h.id,
      phase: "failed",
      connGen: h.connGen || 0,
      wasOnline: !!h.wasOnline,
      error: e.message || String(e),
    });
  }
}
document.addEventListener("visibilitychange", () => {
  if (demo || document.hidden) return;
  if (current) {
    const latest = currentAgentRecord(current) || current;
    if (typeof focusHerdrAgent === "function") focusHerdrAgent(latest);
    else if (latest.status === "done" && typeof markSeen === "function") markSeen(latest);
  }
});
// ConsoleHostStatusPresentation and ConsoleHostIssueCornerBadge in iOS.
const hostConditions = {
  paused: ["已暂停", "台已暂停", "paused"],
  connecting: ["连接中…", "台连接中", "pending"],
  reconnecting: ["重连中…", "台重连中", "reconnecting"],
  offline: ["无网络", "台无网络", "unavailable"],
  cannotConnect: ["无法连接", "台无法连接", "unavailable"],
  syncIssue: ["同步异常", "台同步异常", "warning"],
};
const toneRank = ["paused", "pending", "reconnecting", "warning", "unavailable"];
function hostIssue(h) {
  if (h.demo || h.removing) return null;
  let condition;
  if (h.paused) condition = "paused";
  else if (!h.online && h.offline) condition = "offline";
  else if (!h.online && h.wasOnline && (h.connecting || h.backingOff)) condition = "reconnecting";
  else if (!h.online && h.warning) condition = "cannotConnect";
  else if (h.connecting || h.backingOff || !h.online || (h.syncing && !h.items?.length)) condition = "connecting";
  else if (h.warning) condition = "syncIssue";
  else return null;
  const [status, count, tone] = hostConditions[condition];
  return {
    h, condition, status, count, tone,
    stationary: condition === "cannotConnect" || condition === "syncIssue" || condition === "offline",
    navigates: !(condition === "paused" || condition === "connecting"),
    message: condition === "reconnecting" ? "正在重新连接：" + h.warning
      : condition === "offline" ? "网络已断开，恢复后自动重连" : h.warning || status,
  };
}
const hostIssues = () => demo ? [] : hosts.filter(hostVisible).map(hostIssue).filter(Boolean);
const hostsPending = () =>
  hostIssues().length > 0 ||
  (!demo && hosts.filter(hostVisible).some((h) => h.online && (h.syncing || !Array.isArray(h.items))));
let issueSeen = new Set(), issueOpen = false, issueTimer = 0;
function expandHostIssues(open = true) {
  clearTimeout(issueTimer);
  issueOpen = open;
  if (open) issueTimer = setTimeout(() => expandHostIssues(false), 3000);
  paintHostIssues();
}
function paintHostIssues() {
  const tile = $("#hostIssues");
  const issues = hostIssues();
  const keys = new Set(issues.map(i => i.h.id + (i.stationary ? "!" : "")));
  const fresh = [...keys].some(k => !issueSeen.has(k));
  issueSeen = keys;
  if (!issues.length) {
    clearTimeout(issueTimer);
    issueOpen = false;
    delete tile.dataset.key;
    return mount(tile, "");
  }
  if (fresh) return expandHostIssues();
  const many = issues.length > 1, first = issues[0];
  const ranked = issues.slice().sort((a, b) => toneRank.indexOf(b.tone) - toneRank.indexOf(a.tone));
  const tone = many ? ranked[0].tone : first.tone;
  const stationary = issues.some(i => i.stationary);
  const moving = !stationary && issues.some(i => i.condition !== "paused");
  const title = many ? issues.length + (issues.some(i => i.h.online) ? " 台主机未就绪" : " 台主机未连接") : first.h.name;
  const status = many ? "" : first.status;
  const badge = many ? String(issues.length) : stationary && !issueOpen ? "!" : "";
  const key = JSON.stringify([title, status, tone, moving, badge, issueOpen, issues.map(i => [i.h.id, i.condition])]);
  if (tile.dataset.key === key) return;
  tile.dataset.key = key;
  const back = tab;
  const open = h => hostInfo(h, () => go(back));
  const action = many
    ? () => sheet(title, card(ranked.map(i => cell("server", i.h.name, () => { dismiss(); open(i.h); }, i.status, i.message)).join("")))
    : first.navigates ? () => open(first.h) : () => expandHostIssues(!issueOpen);
  const label = many
    ? title + "，" + [...new Set(ranked.map(i => i.condition))]
      .map(c => ranked.filter(i => i.condition === c).length + hostConditions[c][1]).join("，")
    : first.h.name + " · " + first.message;
  mount(tile, btn(icon("server") +
    (issueOpen ? '<span class="clip"><b>' + esc(title) + "</b>" + (status ? " · " + esc(status) : "") + "</span>" : "") +
    '<i class="issueBar' + (moving ? " moving" : "") + '"><i></i></i>' +
    (badge ? '<span class="issueBadge" aria-hidden="true">' + badge + "</span>" : ""),
    action, "tone-" + tone + (issueOpen ? " open" : ""), label));
}
function hostInfo(h, returnToParent) {
  if (!hosts.includes(h) || h.removing) return;
  if ((!returnToParent && tab !== 4) || current) go(4);
  closeSwipe();
  main.className = "hostDetail024";
  main.scrollTop = 0;
  mount(main, '<div id="content"></div>');
  const page = $("#content");
  page.machine = h;
  page.returnToParent = returnToParent || (() => go(4));
  if (!h.coreVersion && !h.scanWarning) hostCoreVersion(h);
  hostPluginState(h);
  refreshHostDetails();
}
function guardDemo() {
  if (!demo) return false;
  sheet(
    "演示模式",
    "<p>连接真实主机前，请先退出演示。</p>" +
      btn(
        "退出演示",
        () => {
          dismiss();
          return boot();
        },
        "primary",
      ),
  );
  return true;
}
function pairSheet() {
  if (guardDemo()) return;
  sheet(
    "导入配对码",
    '<p class="muted">在电脑上运行 herdr plugin action invoke heeler.pair，选择二维码截图或粘贴配对码。</p>' +
      btn(
        icon("scan-qr-code") + " 扫描二维码",
        async () => {
          const field = $("#code");
          let text = await call("scan");
          if (field.isConnected && text) addHost(pairing(text));
        },
        "primary",
      ) +
      btn(
        icon("files") + " 从相册选择二维码",
        async () => {
          const field = $("#code");
          let text = await call("qr");
          if (field.isConnected && text) addHost(pairing(text));
        },
        "secondary",
      ) +
      '<label class="field">配对码<textarea id="code" rows="3" placeholder="HERDR-PAIR:…"></textarea></label>' +
      btn("继续", () => addHost(pairing($("#code").value)), "primary"),
  );
}
function addHost(h = {}) {
  if (guardDemo()) return;
  let pair = !!h.addrs;
  if (h.seed && h.exp * 1000 <= Date.now()) throw Error("配对码已过期，请生成新码");
  sheet(
    h.id ? "编辑主机" : "添加主机",
    field("名称", "name", h.name, "text", "默认使用地址") +
      (pair
        ? '<label class="field">地址<select id="addr">' +
          h.addrs.map((x) => "<option>" + esc(x) + "</option>").join("") +
          "</select></label>"
        : field("地址", "addr", h.addr, "text", "192.168.1.42")) +
      '<div class="flex"><div class="grow">' +
      field("SSH 用户", "user", h.user) +
      '</div><div style="width:30%">' +
      field("端口", "port", h.port || 22, "number") +
      "</div></div>" +
      (pair ? '<p class="selectable">' + esc(h.user + " · " + h.fp) + "</p>" : "") +
      (h.seed
        ? "<p>连接后会将本设备公钥注册到主机。</p>"
        : field(
            h.hasPassword ? "密码（留空保留已保存的密码）" : "密码（可选，留空使用设备密钥）",
            "pass",
            "",
            "password",
          ) +
          (h.hasPassword
            ? '<label class="flex"><input id="deviceOnly" type="checkbox" style="width:auto">改用设备密钥并移除密码</label>'
            : "") +
          btn(
            "复制设备公钥",
            () => {
              if (pub) return call("copy", { text: pub }).then(() => toast("公钥已复制"));
            },
            "blue",
          )) +
      '<label class="field">跳板机<select id="jump"><option value="">直接连接</option>' +
      (h.jump && !hosts.some((v) => v.id === h.jump && v.online && !v.jump)
        ? '<option selected value="' + esc(h.jump) + '">已配置的跳板机（未连接）</option>'
        : "") +
      hosts
        .filter((v) => v.id !== h.id && !v.jump && v.online)
        .map(
          (v) =>
            '<option value="' +
            esc(v.id) +
            '" ' +
            (v.id === h.jump ? "selected" : "") +
            ">" +
            esc(v.name) +
            "</option>",
        )
        .join("") +
      "</select></label>" +
      (pair
        ? ""
        : field("Herdr Socket（可选）", "socket", h.sock, "text", "~/.config/herdr/herdr.sock") +
          field("Herdr Core 会话（可选）", "coreSession", h.coreSession, "text", "default")) +
      btn(
        "连接并保存",
        async () => {
          let addr = $("#addr").value.trim(),
            user = $("#user").value.trim(),
            port = Number($("#port").value);
          if (!addr || !user || !Number.isInteger(port) || port < 1 || port > 65535)
            throw Error("请填写地址、用户名和有效端口");
          if (pair && (user !== h.user || port !== h.port)) throw Error("用户名和端口必须与配对码一致");
          let data = {
            id: h.id || uid(),
            jump: $("#jump").value,
            name: $("#name").value.trim() || addr,
            addr,
            user,
            port,
            password: $("#deviceOnly")?.checked ? "" : $("#pass")?.value || "",
            keepPassword: !!h.hasPassword && !$("#deviceOnly")?.checked && !$("#pass")?.value,
            fp: pair || (addr === h.addr && port === h.port) ? h.fp : "",
            seed: h.seed,
            exp: h.exp,
            sock: pair ? h.sock : $("#socket").value.trim(),
            herdr: h.herdr,
            coreSession: $("#coreSession")?.value.trim() || "default",
          };
          if (data.jump && !hosts.some((v) => v.id === data.jump && v.online))
            throw Error("请先连接跳板机或选择其他路线");
          if (data.sock && !data.sock.startsWith("/")) throw Error("Socket 需要绝对路径");
          await saveHost(data);
        },
        "primary",
      ),
  );
}
async function saveHost(data) {
  toast("正在连接…");
  const source = modalRevision;
  const form = $("#addr")?.closest(".sheet");
  const controls = form ? [...form.querySelectorAll("input,select,button.primary")].filter(b => !b.disabled) : [];
  if (form) form.dataset.busy = "true";
  controls.forEach(b => b.disabled = true);
  let result;
  try {
    result = await call("connect", data);
  } catch (error) {
    if (source === modalRevision) throw error;
    return;
  } finally {
    controls.forEach(b => b.disabled = false);
    if (form) delete form.dataset.busy;
  }
  if (demo || (result.verify && source !== modalRevision)) return;
  if (result.verify) {
    toast("");
    return question(
      "核对 SSH 主机指纹",
      data.addr + ":" + data.port + "\n" + result.verify + "\n请与电脑上的主机指纹核对。",
      "信任并继续",
      () => saveHost({ ...data, fp: result.verify }),
    );
  }
  let h = { ...result, online: true, wasOnline: true, items: [] };
  const replaced = hosts.find(old => old.id === h.id);
  if (replaced) {
    replaced.online = false;
    replaced.items = [];
    ghKey = "";
    ghRows = null;
    ghError = "";
  }
  hosts = hosts.filter((x) => x.id !== h.id);
  hosts.push(h);
  if (source === modalRevision) go(4);
  toast("SSH 已连接");
  await inventory(h, true);
  refresh();
}
function settingsUnderHosts() {
  return localStorage.githubTab === "on" && localStorage.usageTab !== "off";
}
function settings() {
  if (tab === 5) {
    dismiss();
    render();
    main.scrollTop = 0;
  } else settingsPage("设置", settingsBody(), () => go(4), true);
}
function toggleTab(key) {
  const off = key === "githubTab" ? localStorage[key] !== "on" : localStorage[key] === "off";
  localStorage[key] = off ? "on" : "off";
  if (key === "usageTab" && !off && window.Android) call("clearUsageWidget").catch(showError);
  if (key === "githubTab" && !off) {
    ghRows = null;
    ghKey = ghError = "";
    ghTab = 0;
  }
  if (!settingsUnderHosts()) return go(5);
  go(4);
  settings();
}
function settingsBody() {
  return settingsHome();
}
// Read-only directory picker. Keep the launch form mounted until the user selects a folder.
function directoryCommand(path) {
  if (!path.startsWith("/") || path.includes("\0")) throw Error("请输入绝对路径");
  return (
    "CDPATH=; export CDPATH; cd " +
    quote(path) +
    " && test -r . && test -x . || exit 1; " +
    'n=0; for d in * .[!.]* ..?*; do [ -d "$d" ] || continue; ' +
    'if [ "$n" -ge 1000 ]; then printf "T\\0"; break; fi; ' +
    'if [ -L "$d" ]; then printf "L%s\\0" "$d"; else printf "D%s\\0" "$d"; fi; n=$((n+1)); done'
  );
}
function chooseDirectory(h) {
  const field = $("#cwd"),
    origin = field.closest(".sheet");
  const home = h.home || "/";
  let path = field.value || home;
  if (path === "~" || path.startsWith("~/")) path = home + path.slice(1);
  if (!path.startsWith("/")) path = home;
  const root = document.createElement("section");
  origin.hidden = true;
  root.className = "sheet dirPicker";
  root.id = "dirPicker";
  overlay.appendChild(root);
  let generation = 0;
  function close() {
    ++generation;
    mount(root, "");
    root.remove();
    origin.hidden = false;
  }
  root.closePicker = close;
  function select() {
    if (!h.online || !hosts.includes(h)) return toast("主机已断开，请刷新");
    if (/[\r\n\0]/.test(path)) return toast("目录名包含换行或空字符，无法放入单行路径框");
    field.value = path;
    close();
  }
  async function read(next) {
    const turn = ++generation;
    path = next.replace(/\/+$/, "") || "/";
    const parent = path.slice(0, path.lastIndexOf("/")) || "/";
    mount(
      root,
      '<div class="bar">' +
        btn("取消", close, "blue", "取消选目录") +
        '<h2 class="grow">浏览目录</h2>' +
        btn("选择", select, "blue dirConfirm", "选择目录") +
        "</div>" +
        '<p class="selectable">' +
        esc(path) +
        '</p><div class="dirNav">' +
        btn("主目录", () => read(home), "blue") +
        (path !== "/" ? btn("上一级", () => read(parent), "blue") : "") +
        '<label><input type="checkbox" id="dotFolders"> 显示隐藏目录</label></div>' +
        '<label class="field"><input id="dirQuery" type="search" placeholder="筛选文件夹" aria-label="筛选文件夹" autocomplete="off"></label><div id="dirResults">正在读取文件夹…</div>',
    );
    root.scrollTop = 0;
    const out = $("#dirResults"),
      query = $("#dirQuery"),
      dots = $("#dotFolders"),
      ok = $(".dirConfirm");
    dots.checked = localStorage.showDotFolders === "1";
    ok.disabled = true;
    try {
      if (!h.online || !hosts.includes(h)) throw Error("主机已断开");
      const raw = h.demo
        ? path === home
          ? "Dworkspace\0DDocuments\0D.config\0"
          : path === home + "/workspace"
            ? "Dcheckout-retry\0Dstock-reconcile\0Ddocs-site\0"
            : path === "/"
              ? "DUsers\0"
              : path === "/Users"
                ? "Dzingerbee\0"
                : ""
        : await exec(h, directoryCommand(path));
      if (turn !== generation || !root.isConnected) return;
      const names = raw
        .split("\0")
        .filter((s) => /^[DL][^/\0]+$/.test(s) && ![".", ".."].includes(s.slice(1)))
        .sort((x, y) => x.slice(1).localeCompare(y.slice(1)));
      function renderRows() {
        const filter = query.value.toLocaleLowerCase();
        const visible = names.filter(
          (s) => (dots.checked || s[1] !== ".") && s.slice(1).toLocaleLowerCase().includes(filter),
        );
        mount(
          out,
          (visible.length
            ? card(
                visible
                  .map((s) =>
                    cell(
                      "folder",
                      s.slice(1),
                      () => read((path === "/" ? "" : path) + "/" + s.slice(1)),
                      arrow,
                      s[0] === "L" ? "符号链接" : "",
                    ),
                  )
                  .join(""),
              )
            : "<small>" + (filter ? "没有匹配的文件夹" : "可选择当前目录") + "</small>") +
            (raw.endsWith("T\0") ? "<small>仅显示前 1,000 个文件夹，筛选仅搜索已加载的内容。</small>" : ""),
        );
      }
      dots.onchange = () => {
        localStorage.showDotFolders = dots.checked ? "1" : "0";
        renderRows();
      };
      query.oninput = renderRows;
      ok.disabled = false;
      renderRows();
    } catch (e) {
      if (turn === generation && root.isConnected)
        mount(
          out,
          "<p>" + esc(e.message || "无法读取目录") + "</p>" + btn("重试", () => read(path), "secondary"),
        );
    }
  }
  read(path);
}
function sameCreationGroup(a, b) {
  return (
    a.host === b.host &&
    a.backend === b.backend &&
    a.workspace === b.workspace &&
    a.serverPid === b.serverPid &&
    a.serverStart === b.serverStart &&
    a.core?.id === b.core?.id &&
    a.core?.session === b.core?.session
  );
}

// A concurrent periodic poll may have started before the user confirmed.
// Wait for it to settle, then request our own snapshot instead of using it.
async function refreshLaunchTargets(h, active) {
  for (let wait = 0; h.busy && active() && wait < 40; wait++)
    await new Promise(resolve => setTimeout(resolve, 50));
  if (!active() || !h.online || h.busy) return false;
  await inventory(h);
  return active() && h.online;
}
// One snapshot is enough to find a new Herdr shell; a full inventory also
// walks tmux, Core and Git. Let an older poll finish so it cannot drop the row.
async function listCreated(h, created, backend, active) {
  if (backend !== "herdr") return false;
  for (let wait = 0; h.busy && active() && wait < 40; wait++)
    await new Promise(resolve => setTimeout(resolve, 50));
  if (!active() || !h.online || h.busy) return false;
  const p = await freshPane(h, backend, created.id).catch(() => null);
  if (!p || !active() || !h.online) return false;
  h.items = [...h.items.filter(x => x.key !== p.key), p];
  return true;
}
function createdPane(h, created, backend, cwd, kind) {
  const candidates = h.items.filter(p => p.host === h && p.backend === backend && p.id === created.id);
  if (candidates.length !== 1) return;
  const p = candidates[0];
  const program = value => String(value || "").toLowerCase().replace(/^claude-code$/, "claude");
  if (p.cwd !== cwd || p.agent !== !!kind || (kind && program(p.kind) !== program(kind))) return;
  if (backend === "tmux") {
    if (tmuxIdentity(p) !== created.identity || p.dead !== "0") return;
    if (kind && ![program(kind), "node", "bun"].includes(program(p.command))) return;
  } else if (backend === "herdr") {
    if (!created.terminal || p.terminal !== created.terminal || p.workspace !== created.workspace) return;
  } else if (backend === "core") {
    if (!created.core?.id || p.core?.id !== created.core.id || p.core.socket !== created.core.socket ||
        p.core.session !== created.core.session) return;
  } else return;
  return p;
}
function newPane(agent, base) {
  let online = hosts.filter((h) => h.online && hostVisible(h));
  if (!online.length) return go(4);
  if (agent)
    online = online.filter((v) => v.backends?.some((b) => ["Herdr TUI", "Herdr Core", "Tmux"].includes(b)));
  if (!online.length) return sheet("新建 Agent", "需要 Herdr TUI 或 tmux。");
  if (base?.host && !online.includes(base.host)) return toast("当前主机不支持该操作");
  let h = online.includes(base?.host) ? base.host : online[0];
  function form() {
    const initialPath = base?.host === h ? base.cwd || h.home : h.home;
    if (/[\r\n\0]/.test(initialPath)) return sheet("工作目录无效", "<p>目录名包含换行或空字符，无法放入单行路径框。</p>");
    let choices = (h.backends || []).filter((b) => ["Herdr TUI", "Herdr Core", "Tmux"].includes(b));
    if (!agent) choices.push("SSH");
    if (!choices.length) return sheet("新建 Agent", "需要 Herdr TUI 或 tmux。");
    sheet(
      agent ? "新建 Agent" : "新建终端",
      '<label class="field">主机<select id="machine">' +
        online
          .map(
            (v, i) =>
              '<option value="' + i + '" ' + (v === h ? "selected" : "") + ">" + esc(v.name) + "</option>",
          )
          .join("") +
        "</select></label>" +
        '<label class="field">服务<select id="backend">' +
        choices
          .map(
            (b) =>
              "<option " +
              (base?.backend === (b === "Herdr Core" ? "core" : b.toLowerCase().split(" ")[0])
                ? "selected"
                : "") +
              ">" +
              b +
              "</option>",
          )
          .join("") +
        "</select></label>" +
        (agent
          ? '<label class="field">程序<select id="kind"><option>claude</option><option>codex</option><option>gemini</option><option>opencode</option><option>pi</option></select></label>'
          : "") +
        field("名称", "title", "", "text", agent ? "Agent" : "shell") +
        field("工作目录", "cwd", initialPath) +
        btn(icon("folder") + " 浏览目录", () => chooseDirectory(h), "blue browseDir", "浏览目录") +
        btn(
          "创建",
          async () => {
            const source = $("#machine"),
              targetHost = h;
            source.closest(".sheet").dataset.busy = "true";
            if (!hosts.includes(h) || !h.online) throw Error("主机已断开，请刷新");
            let kind = $("#kind")?.value,
              name = $("#title").value.trim() || kind || "shell",
              cwd = $("#cwd").value || h.home;
            let backend =
              $("#backend").value === "Herdr Core" ? "core" : $("#backend").value.toLowerCase().split(" ")[0];
            const hasBase = base?.host === h && backend === base.backend && base.workspace != null;
            if (hasBase && !h.items.some((p) => sameCreationGroup(base, p)))
              throw Error("工作区已改变，请刷新后重试");
            if (demo) {
              let p = {
                backend,
                host: h,
                key: uid(),
                name,
                agent,
                kind,
                cwd,
                group: base?.host === h ? base.group || name : name,
                status: "running",
              };
              h.items.unshift(p);
              return openPane(p);
            }
            if (!cwd.startsWith("/")) throw Error("请输入绝对路径");
            if (backend === "ssh") return shell(h, cwd);
            const identity = historyIdentity(h);
            const active = () => source.isConnected && h === targetHost && hosts.includes(h) &&
              historyIdentity(h) === identity;
            const created = await createPane(h, backend, cwd, kind, name, hasBase ? base.workspace : undefined, true);
            let fresh = await listCreated(targetHost, created, backend, active) ||
              await refreshLaunchTargets(targetHost, active);
            // The backend can list a new pane a moment after creating it.
            if (fresh && !createdPane(h, created, backend, cwd, kind)) {
              await new Promise(resolve => setTimeout(resolve, 800));
              fresh = await refreshLaunchTargets(targetHost, active);
            }
            if (!active()) return;
            dismiss();
            refresh();
            const p = fresh && createdPane(h, created, backend, cwd, kind);
            if (p && !kind && backend === "herdr") p.fresh = true;
            if (p && (!hasBase || (backend === "core" ? p.core.id === base.core?.id : sameCreationGroup(base,p))))
              openPane(p);
            else toast("已请求创建，无法确认新窗格，请在列表核对");
          },
          "primary",
        ),
    );
    $("#machine").onchange = (e) => {
      h = online[+e.target.value];
      form();
    };
  }
  form();
}
function shell(host, cwd) {
  openPane({ host, cwd, key: uid(), name: "SSH · " + host.name, agent: false, backend: "ssh" });
}
setInterval(async () => {
  if (demo || document.hidden || (!current && nav.hidden && activeView() !== "bot")) return;
  await Promise.all(hosts.map(inventory));
  if (current) {
    if (!current.agent && current.backend !== "ssh" && mode === "terminal" && typeof promoteShellToAgent === "function") {
      const promoted = liveTerminalRow(current, attachedIdentity || targetID(current));
      if (promoted?.agent) promoteShellToAgent(promoted);
    }
    updateComposerAction(current);
    const latest = currentAgentRecord(current);
    if (latest) {
      if (!document.hidden && latest.status === "done" && typeof markSeen === "function") markSeen(latest);
      const meta = $(".agentMeta");
      if (meta) mount(meta, liveStatusControls(latest));
    }
  }
  updateAgentStatus();
  refresh();
}, 5500);
let statusKey = "", statusTime = 0, liveSyncKey = "";
function updateAgentStatus(force = false) {
  if (!window.Android) return;
  const hasLiveBridge = typeof window.Android.setLiveAgents === "function";
  const summaryOn = localStorage.agentStatus === "1";
  if (!force && !summaryOn && !hasLiveBridge) return;
  const state = {hosts: 0, blocked: 0, running: 0, done: 0};
  const live = [];
  if (!demo) {
    state.hosts = hosts.filter(h => h.online).length;
    for (const pane of all()) {
      if (!pane.agent) continue;
      if (pane.status === "blocked") state.blocked++;
      if (pane.status === "done") state.done++;
      if (pane.status === "working" || pane.status === "running") state.running++;
      if (["blocked", "working", "running", "done"].includes(pane.status)) {
        live.push({
          host: pane.host?.id || "",
          label: typeof agentAlertTitle === "function" ? agentAlertTitle(pane)
            : typeof agentAlertLabel === "function" ? agentAlertLabel(pane)
            : pane.name || pane.kind || "Agent",
          kind: pane.kind || "",
          status: pane.status,
        });
      }
    }
  }
  if (hasLiveBridge) {
    const lk = JSON.stringify(live);
    if (force || lk !== liveSyncKey) {
      liveSyncKey = lk;
      window.Android.setLiveAgents(lk);
    }
  }
  if (!force && !summaryOn) return;
  const summaryState = summaryOn ? state : {hosts: 0, blocked: 0, running: 0, done: 0};
  const key = JSON.stringify(hasLiveBridge ? [summaryState, live] : summaryState);
  if (!force && key === statusKey && Date.now() - statusTime < 45000) return;
  statusTime = Date.now();
  statusKey = key;
  call("agentStatus", summaryState).catch(() => { statusKey = ""; });
}
