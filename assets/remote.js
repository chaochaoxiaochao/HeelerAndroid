"use strict";
const callbacks = new Map();
let serial = 0;
function call(op, p = {}) {
  return new Promise((resolve, reject) => {
    if (!window.Android) return reject(Error("请在 Android 客户端中连接主机"));
    const port = tmuxPorts.get(p.tid);
    if (port) {
      if (op === "close") forgetTmux(p.tid);
      else if (op === "open" || op === "resize") {
        port.cols = p.cols;
        port.rows = p.rows;
        if (op === "resize") {
          if (!port.ready) return resolve(false);
          op = "input";
          p = { tid: p.tid, text: tmuxResize(port) };
        }
      } else if (op === "input") {
        try {
          if (!port.ready) throw Error(port.failed ? tmuxChanged : "正在连接 tmux，请稍候");
          p = { tid: p.tid, text: tmuxEncodedInput(port.p, p.text) };
        } catch (error) {
          // No bytes reached the native bridge. Retrying cannot duplicate them.
          error.deliveryUnknown = false;
          throw error;
        }
      }
    }
    const id = ++serial;
    callbacks.set(id, { resolve, reject });
    Android.call(id, op, JSON.stringify(p));
  });
}
function reply(n, val, error) {
  const cb = callbacks.get(n);
  if (!cb) return;
  callbacks.delete(n);
  if (error) cb.reject(Error(error));
  else cb.resolve(val);
}
const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => n.toString(16).padStart(2, "0")).join("");
const quote = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
const exec = (h, cmd) => call("exec", { id: h.id, cmd });
const rpc = (h, method, params = {}) => call("rpc", { id: h.id, method, params, ...(h.parent ? { socket: h.socket } : {}) });
const inDir = (p) => "cd " + quote(p.cwd || p.host.home) + " && ";
const git = (p, args) => exec(p.host, inDir(p) + "git --no-pager -c core.quotepath=false " + args);
const herdr = (h) => "export HERDR_SOCKET_PATH=" + quote(h.socket) + "; " + quote(h.herdr || "herdr") + " ";
const decode64 = (s) => {
  const bin = atob(s.includes("-") || s.includes("_") ? s.replace(/-/g, "+").replace(/_/g, "/") : s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

function pairing(code) {
  let m = /^HERDR-PAIR:([123]):([a-zA-Z0-9_-]+)$/.exec(code.trim());
  if (!m) throw Error("需要 HERDR-PAIR 配对码");
  let { addrs, port, user, fp, seed, exp, sock, herdr } = JSON.parse(
    new TextDecoder().decode(decode64(m[2])),
  );
  if (
    !Array.isArray(addrs) ||
    !addrs.length ||
    addrs.some((s) => typeof s !== "string" || !s || /[\s/\\@]/.test(s)) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    typeof user !== "string" ||
    !user ||
    /[\s\p{Cc}]/u.test(user) ||
    typeof fp !== "string" ||
    !/^SHA256:[A-Za-z0-9+/]{43}$/.test(fp)
  )
    throw Error("SSH 配置无效");
  if (seed !== undefined || exp !== undefined) {
    if (typeof seed !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(seed) || !Number.isSafeInteger(exp) || exp <= 0)
      throw Error("配对码已过期或无效");
  }
  if (m[1] !== "2") sock = herdr = undefined;
  else if (
    ![sock, herdr].every((x) => typeof x === "string" && /^\/[^'"\\\x00-\x1f]+$/.test(x)) ||
    !validSocket(sock)
  )
    throw Error("Herdr 路径无效");
  return { addrs, port, user, fp, seed, exp, sock, herdr };
}
function fromSnapshot(host, s) {
  let agents = new Map(s.agents.map((a) => [a.pane_id, a]));
  let spaces = new Map(s.workspaces.map((w) => [w.workspace_id, w.label]));
  const tabs = new Map(), tabCounts = new Map();
  for (const w of s.workspaces) tabCounts.set(w.workspace_id, w.tab_count || 0);
  const positions = new Map();
  for (const tab of Array.isArray(s.tabs) ? s.tabs : []) {
    if (!tab || tabs.has(tab.tab_id)) continue;
    const id = tab.workspace_id, position = (positions.get(id) || 0) + 1;
    positions.set(id, position);
    tabCounts.set(id, Math.max(position, tabCounts.get(id) || 0));
    tabs.set(tab.tab_id, { id, position, label: tab.label });
  }
  return s.panes.map((p) => {
    let a = agents.get(p.pane_id),
      v = a || p;
    const workspace = v.workspace_id ?? p.workspace_id, tab = tabs.get(v.tab_id ?? p.tab_id);
    return {
      host,
      key: host.id + (host.parent ? ":bot:" : ":h:") + p.pane_id,
      backend: "herdr",
      agent: !!a,
      id: p.pane_id,
      terminal: p.terminal_id,
      session: v.agent_session,
      workspace: p.workspace_id,
      tabID: tab && tab.id === workspace ? v.tab_id ?? p.tab_id : null,
      tabLabel: tab && tab.id === workspace ? tab.label : null,
      group: spaces.get(p.workspace_id) || p.workspace_id,
      // Keep the display fields separate from the names used by attach and search.
      sidebar: a && {
        workspace: spaces.get(workspace),
        tab: tab && tab.id === workspace &&
          (tabCounts.get(workspace) > 1 || tab.label !== String(tab.position)) ? tab.label : null,
        pane: a.title ?? p.label,
        agent: a.display_agent || a.name || a.agent,
        terminal_title: a.terminal_title,
        terminal_title_stripped: a.terminal_title_stripped ??
          (typeof a.terminal_title === "string"
            ? a.terminal_title.trim().replace(/^[\u2800-\u28ff·✢✳✶✻✽◐◓◑◒](?:\s+|$)/u, "")
            : null),
        tokens: a.tokens,
      },
      name: v.name || v.label || v.title || v.terminal_title || v.agent || "shell",
      kind: v.agent || "",
      turn: v.turn ?? v.agent_turn,
      previewSeq: v.state_change_seq ?? v.revision ?? null,
      completionSeq: v.completion_seq ?? null,
      cwd: v.foreground_cwd || v.cwd || host.home,
      status: v.agent_status || "idle",
    };
  });
}
const tmuxFields = [
  "pane_id",
  "session_name",
  "window_name",
  "pane_current_command",
  "pane_current_path",
  "@heeler-status",
  "session_id",
  "pane_pid",
  "pane_in_mode",
  "pid",
  "window_id",
  "start_time",
  "pane_dead",
  "@heeler-attach",
  "@heeler-session",
];
// Some tmux releases (including 3.4) quote $NAME on stdout but compare
// unquoted bytes inside if-shell -F. Probe that behavior on the same line.
const tmuxListFormat = tmuxFields.map(x => "#{" + x + "}").join("\t") + "\t#{a:36}A";
// pane_pid often identifies a long-lived interactive shell. Sample the
// foreground process group at discovery as well as on every write. Both
// Darwin and Linux support a comma-separated PID list and headerless ps.
// One batch per inventory keeps this independent of the number of panes.
function tmuxInventoryCommand() {
  const pidField = tmuxFields.indexOf("pane_pid") + 1;
  const script = [
    "rows=$(tmux list-panes -a -F " + quote(tmuxListFormat) + ") || exit 1",
    'printf "%s\\n" "$rows"',
    'pids=$(printf "%s\\n" "$rows" | awk -F "\\t" ' +
      quote("{p=$" + pidField + '} p ~ /^[1-9][0-9]*$/ && !seen[p]++ {printf "%s%s", sep, p; sep=","}') + ")",
    'if [ -n "$pids" ]; then LC_ALL=C ps -o pid=,tpgid= -p "$pids" 2>/dev/null || :; fi',
  ].join("\n");
  return "/bin/sh -c " + quote(script);
}
function tmuxSessionOutput(p) {
  const raw = p.tmuxSession || "";
  return p.tmuxQuotesDollar ? raw.replace(/\$(?=[A-Za-z_{])/g, () => "\\$") : raw;
}
function agentAlertLabel(p) {
  const clean = (s) =>
    String(s || "")
      .trim()
      .replace(/^π(?:\s*-\s*|\s+)/, "")
      .replace(/^[\u2800-\u28ff·✢✳✶✻✽◐◓◑◒]\s*/u, "")
      .trim();
  const ws = clean(p.sidebar?.workspace || p.group);
  const title = clean(p.sidebar?.terminal_title_stripped || p.sidebar?.pane || p.name);
  const tab = clean(p.tabLabel);
  const detail =
    title && title.toLowerCase() !== ws.toLowerCase()
      ? title
      : tab && !/^\d+$/.test(tab) && tab.toLowerCase() !== ws.toLowerCase()
        ? tab
        : "";
  if (ws && detail) return ws + " · " + detail;
  return ws || detail || p.kind || "Agent";
}
function agentAlertTitle(p) {
  const clean = (s) =>
    String(s || "")
      .trim()
      .replace(/^π(?:\s*-\s*|\s+)/, "")
      .replace(/^[\u2800-\u28ff·✢✳✶✻✽◐◓◑◒]\s*/u, "")
      .trim();
  const ws = clean(p.sidebar?.workspace || p.group);
  const title = clean(p.sidebar?.terminal_title_stripped || p.sidebar?.pane || p.name);
  const kind = String(p.kind || "").trim();
  const primary =
    ws && ws.toLowerCase() !== kind.toLowerCase()
      ? ws
      : title && title.toLowerCase() !== kind.toLowerCase()
        ? title
        : ws || title;
  if (primary && kind && primary.toLowerCase() !== kind.toLowerCase()) return primary + " · " + kind;
  return primary || kind || "Agent";
}
function agentAlertBody(status) {
  if (status === "blocked") return "等待回应 — 需要你确认";
  if (status === "done") return "已完成";
  if (status === "error") return "出错";
  return agentStatusTitle(status);
}
function notifyIfNeeded(h, p, old) {
  if (!p.agent || !old || localStorage.notify !== "1") return;
  const completedFocused =
    p.backend === "herdr" &&
    p.status === "idle" &&
    ["working", "running"].includes(old.status) &&
    Number.isSafeInteger(p.completionSeq) &&
    p.completionSeq > 0 &&
    p.completionSeq === p.previewSeq &&
    p.completionSeq !== old.completionSeq;
  const alertStatus = completedFocused
    ? "done"
    : old.status !== p.status && ["blocked", "done", "error"].includes(p.status)
      ? p.status
      : "";
  if (!alertStatus) return;
  if (alertStatus === "done" && localStorage.notifyDone === "0") return;
  if (!document.hidden && typeof current !== "undefined" && current && current.key === p.key) return;
  const payload = {
    id: p.key,
    backend: p.backend,
    host: h.id,
    title: agentAlertTitle(p),
    text: agentAlertBody(alertStatus),
    pane: String(p.id),
    kind: p.kind,
    terminal: String(p.terminal ?? ""),
    session: p.session?.value ?? "",
    identity: targetID(p),
  };
  if (p.session?.kind === "path") payload.pathSession = true;
  call("notify", payload).catch(showError);
}
function fromTmux(host, raw) {
  const lines = raw.split("\n");
  const groups = new Map();
  for (const line of lines) {
    const pair = /^\s*([1-9]\d*)\s+([1-9]\d*)\s*$/.exec(line);
    if (pair) groups.set(pair[1], pair[2]);
  }
  return lines
    .filter((line) => line.startsWith("%"))
    .map((line) => {
      let [
        id,
        group,
        name,
        kind,
        cwd,
        status,
        workspace,
        pid,
        inMode,
        serverPid,
        windowID,
        serverStart,
        dead,
        privateAttach,
        tmuxSession = "",
        dollarProbe,
      ] = line.split("\t");
      const tmuxQuotesDollar = dollarProbe === "\\$A";
      if (tmuxQuotesDollar) tmuxSession = tmuxSession.replace(/\\(\$[A-Za-z_{])/g, "$1");
      const tmuxStatus = status;
      let command = kind;
      let meta = Object.fromEntries((status || "").split(":").map((w) => w.split("=")));
      status = meta.state || "";
      kind = meta.app || kind;
      let agent =
        /^(claude|codex|gemini|aider|opencode|pi|droid|devin|omp|amp|agy|kiro-cli|grok)$/i.test(kind) || !!status;
      // Shells intentionally change jobs. Only bind an Agent to its job.
      const foreground = agent ? groups.get(pid) : undefined;
      return {
        host,
        key: [host.id, "t", serverPid, serverStart, workspace, windowID, id, pid,
          ...(agent ? [foreground] : []), tmuxSession].join(":"),
        foreground,
        windowID,
        serverStart,
        dead,
        privateAttach,
        tmuxSession,
        tmuxQuotesDollar,
        tmuxStatus,
        turn: meta.turn,
        backend: "tmux",
        pid,
        inMode,
        serverPid,
        command,
        agent,
        id,
        group,
        name: name || kind,
        kind,
        cwd,
        status: ["blocked", "running", "working", "done", "idle", "error"].includes(status) ? status : "idle",
        workspace,
      };
    })
    .filter((p) => /^%\d+$/.test(p.id) && p.dead !== "1" && !p.privateAttach);
}
async function inventory(h, force = false) {
  if ((h.busy && force !== true) || !h.online || h.demo) return;
  const gen = (h.invGen = (h.invGen || 0) + 1);
  h.busy = true;
  try {
    let start = Date.now();
    let tmux = await exec(
      h,
      "if command -v tmux >/dev/null; then echo tmux; " +
        tmuxInventoryCommand() +
        " 2>/dev/null || :; fi; if test -S " +
        quote(h.socket) +
        "; then echo __HERDR__; fi" +
        (typeof botSocket === "function" ? "; if test -S " + quote(botSocket(h)) + "; then echo __BOT__; elif test \"$(uname -s)\" = Linux && command -v pi >/dev/null && command -v herdr >/dev/null; then echo __NOBOT__; fi" : ""),
    );
    h.ms = Date.now() - start;
    if (typeof noteBot === "function") {
      h.botOffer = tmux.includes("__NOBOT__\n");
      tmux = tmux.replace("__NOBOT__\n", "");
      noteBot(h, tmux.includes("__BOT__\n"));
    }
    tmux = tmux.replace("__BOT__\n", "");
    const detected = [];
    h.warning = "";
    let items = [];
    const corePromise =
      typeof coreInventory === "function"
        ? coreInventory(h).then(
            (core) => ({ ok: true, core }),
            (error) => ({ ok: false, error }),
          )
        : null;
    if (tmux.includes("__HERDR__")) {
      tmux = tmux.replace("__HERDR__\n", "");
      try {
        let snapshot = (await rpc(h, "session.snapshot")).snapshot;
        items = fromSnapshot(h, snapshot);
        detected.push("Herdr TUI");
        h.herdrMisses = 0;
      } catch (e) {
        h.warning = "Herdr · " + e.message;
        // One slow reply must not empty the list under an open terminal.
        const known = (h.items || []).filter((p) => p.backend === "herdr");
        h.herdrMisses = (h.herdrMisses || 0) + 1;
        if (known.length && h.herdrMisses < 3) {
          items = known;
          detected.push("Herdr TUI");
        }
      }
    }
    if (tmux.startsWith("tmux\n")) {
      items.push(...fromTmux(h, tmux.slice(5)));
      detected.push("Tmux");
    }
    if (corePromise) {
      const res = await corePromise;
      if (res.ok) {
        if (res.core) {
          items.push(...res.core);
          detected.push("Herdr Core");
        }
      } else {
        h.warning = [h.warning, "Core · " + res.error.message].filter(Boolean).join(" · ");
      }
    }
    if (!h.online || h.invGen !== gen) return;
    // Only enabled services may publish panes, notifications or Git probes.
    if (typeof filterHostServices === "function") items = filterHostServices(h, detected, items);
    else h.backends = detected.length ? detected : ["SSH"];
    if (typeof discoverDevin === "function") {
      for (const pane of items) if (pane.kind === "devin" && pane.backend === "tmux")
        await discoverDevin(pane);
      if (!h.online || h.invGen !== gen) return;
      if (typeof filterHostServices === "function") items = filterHostServices(h, detected, items);
    }
    for (let p of items) {
      let old = h.items?.find((a) => a.key === p.key);
      if (old) {
        if (old.cwd === p.cwd) {
          p.diff = old.diff;
          p.branch = old.branch;
        }
        notifyIfNeeded(h, p, old);
      }
    }
    if (typeof closingPanes === "object") items = items.filter((p) => !closingPanes.has(targetID(p)));
    h.items = items;
    if (typeof reconcileTermPool === "function") reconcileTermPool(h);
    if (typeof prefetchHerdrPreviews === "function") prefetchHerdrPreviews(h);
    if (Date.now() - (h.lastGit || 0) > 30000) {
      h.lastGit = Date.now();
      const cwds = [...new Set(items.filter((p) => p.agent && p.cwd).map((p) => p.cwd))];
      if (cwds.length) {
        // Refresh git branch/diff in the background so inventory() and terminal
        // attach never stall behind N sequential git exec round trips.
        (async () => {
          let changed = false;
          for (const cwd of cwds) {
            if (!h.online || h.invGen !== gen) return;
            const summary = await git({ cwd, host: h },
              "branch --show-current && LC_ALL=C git --no-pager diff --no-ext-diff --shortstat HEAD --").catch(() => "");
            if (!h.online || h.invGen !== gen) return;
            const [branch, diff = ""] = summary.split("\n");
            const counts = [+(diff.match(/(\d+) insertion/)?.[1] || 0), +(diff.match(/(\d+) deletion/)?.[1] || 0)];
            for (const p of h.items || []) {
              if (p.cwd === cwd) {
                p.branch = branch;
                p.diff = counts;
                changed = true;
              }
            }
          }
          if (changed && typeof refresh === "function") refresh();
        })();
      }
    }
  } catch (e) {
    if (h.invGen !== gen) return;
    // Native withRemote() already reports dead or suspect transports to
    // HostConnectionManager; never close or re-probe a live session from JS.
    if (window.Android?.hasNativeHostManager?.()) {
      if (h.online) h.warning = e.message;
      return;
    }
    // Offline mock bridge fallback (Playwright fixtures without native runtime).
    if (h.online && (await call("connected", { id: h.id }).catch(() => false)) === true) {
      if (h.invGen !== gen) return;
      h.warning = e.message;
      return;
    }
    if (h.invGen !== gen) return;
    h.online = false;
    h.wasOnline = true;
    if (typeof invalidateUsage === "function") invalidateUsage(h);
    h.warning = e.message;
    h.items = [];
  } finally {
    if (h.invGen === gen) h.busy = false;
  }
}
async function usageReport(h) {
  if (typeof backendUsage === "function") return backendUsage(h, tuiUsage);
  return tuiUsage(h);
}
async function tuiUsage(h, details = false) {
  if (h.backends?.length && !h.backends.includes("Herdr TUI") && typeof helperUsage === "function")
    return helperUsage(h, Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  let list = await rpc(h, "plugin.list");
  let plugin = list.plugins.find((p) => p.plugin_id === "heeler" && p.enabled === true);
  if (!plugin?.plugin_root) throw Error("需要安装并启用 Heeler 插件");
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  let cmd =
    "export HERDR_SOCKET_PATH=" +
    quote(h.socket) +
    "; config=$(" +
    quote(h.herdr || "herdr") +
    ' plugin config-dir heeler) && export HERDR_PLUGIN_CONFIG_DIR="$config" && ' +
    '{ test -s "$config/runtime-node" || { echo "插件运行环境尚未初始化，请重新启动 Herdr 后重试" >&2; exit 1; }; } && ' +
    'node=$(cat "$config/runtime-node") && "$node" ' +
    quote(plugin.plugin_root + "/src/usage-query.js") +
    " --tz " +
    quote(tz);
  let result = JSON.parse(await exec(h, cmd));
  if (!result.programs) throw Error("插件尚未生成用量报告");
  return details ? result : result.programs;
}
// tmux control clients always name the complete target. A plain interactive
// attach follows other clients' active windows, and may silently redirect
// keystrokes or bracketed paste when the selected pane exits.
const tmuxPorts = new Map();
const tmuxChanged = "tmux 目标已变化或无法确认，请返回列表重新打开。";
const tmuxIDFormat = "#{pid}:#{start_time}:#{session_id}:#{window_id}:#{pane_id}:#{pane_pid}:#{pane_dead}";
function tmuxTarget(p) {
  if (
    !/^\$\d+$/.test(p.workspace) ||
    !/^@\d+$/.test(p.windowID) ||
    !/^%\d+$/.test(p.id) ||
    ![p.serverPid, p.serverStart, p.pid].every((x) => /^[1-9]\d*$/.test(x))
  )
    throw Error(tmuxChanged);
  return p.workspace + ":" + p.windowID + "." + p.id;
}
function tmuxIdentity(p) {
  return [p.serverPid, p.serverStart, p.workspace, p.windowID, p.id, p.pid, 0].join(":");
}
function tmuxForegroundCheck(p) {
  if (!/^[1-9]\d*$/.test(p.pid) || !/^[1-9]\d*$/.test(p.foreground))
    throw Error("无法核实 tmux 前台进程，请检查主机的 ps 命令，刷新后重新打开。");
  // Only the two validated integers can enter this control-mode shell test.
  return 'LC_ALL=C ps -o tpgid= -p ' + p.pid +
    ' 2>/dev/null | grep -Eq "^[[:space:]]*' + p.foreground + '[[:space:]]*$"';
}
function tmuxGuard(p, forInput = false, approvalStatus) {
  const t = quote(tmuxTarget(p));
  const format =
    tmuxIDFormat +
    (forInput ? ":#{pane_in_mode}:#{synchronize-panes}" : "") +
    (p.agent ? ":#{pane_current_command}:#{@heeler-session}" : "") +
    (approvalStatus === undefined ? "" : ":#{@heeler-status}");
  const value =
    tmuxIdentity(p) +
    (forInput ? ":0:0" : "") +
    (p.agent ? ":" + p.command + ":" + tmuxSessionOutput(p) : "") +
    (approvalStatus === undefined ? "" : ":" + approvalStatus);
  return (
    "state=$(tmux -N display-message -p -t " +
    t +
    " " +
    quote(format) +
    ') && [ "$state" = ' +
    quote(value) +
    " ]" +
    (p.agent ? " && " + tmuxForegroundCheck(p) : "") +
    " || { echo " +
    quote(tmuxChanged) +
    " >&2; exit 1; }\n"
  );
}
function tmuxAction(p, action, args = [], approvalStatus, approvalScreen, stillActive) {
  if (!["send-keys", "rename-window", "kill-pane", "capture-pane"].includes(action)) throw Error(tmuxChanged);
  const input = action === "send-keys";
  const target = quote(tmuxTarget(p));
  const command =
    "tmux -N " + action + " -t " + target + " " + args.map((a) => quote(a.replace(/;$/, "\\;"))).join(" ");
  const guard = tmuxGuard(p, input, approvalStatus);
  if (approvalScreen === undefined) return exec(p.host, "/bin/sh -c " + quote(guard + command));
  if (!input || (!approvalStatus && !p.pendingCall) || typeof approvalScreen !== "string" || !approvalScreen ||
      approvalScreen.includes("\0")) throw Error(tmuxChanged);
  // Comparing only @heeler-status misses focus changes during an approval.
  // Hash on both sides. No terminal content is embedded in the shell command.
  const rows = approvalScreen.replace(/\n+$/, "").split("\n");
  // OMP redraws only the elapsed-time spinner below its closed dialog.
  // Exclude that exact row number, keeping every option and its ANSI style.
  const spinner = p.kind === "omp" && rows.length > 4 ? rows.length - 1 : 0;
  if (spinner) rows.splice(spinner - 1, 1);
  let normalize = spinner ? spinner + "d" : "";
  if (spinner) {
    // The OMP logo and Working label cycle colors. Preserve every text
    // byte, and leave all styles in the actual permission box untouched.
    const first = rows.findIndex(r => r.includes("Allow tool: "));
    if (first > 0) {
      for (let i = 0; i < first; i++) rows[i] = rows[i].replace(/\x1b\[[0-9;]*m/g, "");
      normalize += ";1," + first + "s/\x1b\\[[0-9;]*m//g";
    }
  }
  if (p.kind === "opencode") {
    const header = rows.findIndex(r => r.includes("Permission required"));
    const frames = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
    const line = rows.findIndex((r, i) => i < header &&
      /^\s*[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] Read /.test(r.replace(/\x1b\[[0-9;]*m/g, "")) &&
      r.match(/[⠁-⣿]/gu)?.length === 1);
    if (line >= 0) {
      // Replace only the loader glyph above the permission panel. This
      // preserves both paths, the scoped options and their exact highlights.
      rows[line] = rows[line].replace(/[⠁-⣿]/u, "⠋");
      normalize = Array.from(frames, f => (line + 1) + "s/" + f + "/⠋/").join(";");
    }
  }
  const bytes = new TextEncoder().encode(rows.join("\n"));
  return crypto.subtle.digest("SHA-256", bytes).then(hash => {
    const expected = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
    let pending = "";
    if (p.pendingCall) {
      if (p.kind !== "devin" || !/^[a-f0-9]{64}$/.test(p.pendingCall.binding)) throw Error(tmuxChanged);
      const probe = devinPendingCommand(p);
      if (!probe) throw Error(tmuxChanged);
      pending = "binding=$(" + probe +
        " | python3 -I -S -B -c " + quote('import sys,json;print(json.load(sys.stdin)["binding"])') +
        ") && [ \"$binding\" = " + quote(p.pendingCall.binding) + " ] || exit 1";
    }
    const check = [
      pending,
      "screen=$(tmux -N capture-pane -t " + target + " -p -e) || exit 1",
      normalize ? "screen=$(printf '%s\\n' \"$screen\" | sed " + quote(normalize) + ") || exit 1" : "",
      "if command -v sha256sum >/dev/null; then digest=$(printf '%s' \"$screen\" | sha256sum); " +
        "else digest=$(printf '%s' \"$screen\" | shasum -a 256); fi",
      "[ \"${digest%% *}\" = " + quote(expected) + " ] || { echo '审批内容或焦点已改变' >&2; exit 1; }",
    ].join("\n");
    if (stillActive && !stillActive()) throw Error(tmuxChanged);
    return exec(p.host, "/bin/sh -c " + quote(check + "\n" + guard + command));
  });
}
function forgetTmux(id) {
  tmuxPorts.delete(id);
}
function tmuxControl(p, id = uid()) {
  const target = quote(tmuxTarget(p));
  const guard = tmuxGuard(p);
  const marker = uid();
  const state = { p, marker, ready: false, failed: false, cols: 0, rows: 0 };
  tmuxPorts.set(id, state);
  // Keep keyboard bytes entirely out of the shell. All later input is
  // generated control commands, with user data encoded only as hex pairs.
  const format =
    marker +
    ":" +
    tmuxIDFormat +
    ":#{cursor_x}:#{cursor_y}:#{bracket_paste_flag}:#{alternate_on}:#{cursor_flag}";
  const script =
    guard +
    "stty raw -echo || exit 1\n" +
    "exec tmux -u -N -C attach-session -E -t " +
    quote(p.workspace) +
    " ';' display-message -p -t " +
    target +
    " " +
    quote(format) +
    " ';' capture-pane -p -e -t " +
    target;
  return "exec /bin/sh -c " + quote(script);
}
function tmuxEncodedInput(p, text) {
  const target = quote(tmuxTarget(p));
  // The helper stores JSON, including paths, in @heeler-session. Compare the
  // entire value on each send. Produce ASCII punctuation only AFTER tmux has
  // parsed the command and format, so even literal #(...), quotes and braces
  // in a path cannot become commands, jobs or nested format expressions.
  const session = p.tmuxSession === undefined ? "" : p.tmuxSession;
  if (typeof session !== "string" || session.length > 8192 ||
      /[\x00-\x1f\x7f-\x9f\u2028\u2029\ud800-\udfff]/u.test(session))
    throw Error(tmuxChanged);
  const literal = session.replace(/[^a-zA-Z0-9_.:+/\u00a0-\u{10ffff}-]/gu, c => "#{a:" + c.charCodeAt(0) + "}");
  const checks = [
    "#{==:#{pane_pid}," + p.pid + "}",
    "#{==:#{pane_dead},0}",
    "#{==:#{pane_in_mode},0}",
    "#{==:#{synchronize-panes},0}",
    "#{==:#{@heeler-session}," + literal + "}",
  ];
  if (p.agent) {
    if (!/^[a-zA-Z0-9_.+-]+$/.test(p.command)) throw Error(tmuxChanged);
    checks.push("#{==:#{pane_current_command}," + p.command + "}");
  }
  const condition = checks.reduce((a, b) => "#{&&:" + a + "," + b + "}");
  // A foreground switch can happen between inventory polls, even when
  // command, pane and session hint never change. Queue the job check on
  // this control client, then revalidate the tmux state before each chunk.
  const checkJob = p.agent ? "if-shell -t " + target + " " + quote(tmuxForegroundCheck(p)) + " { " : "";
  const begin = checkJob + "if-shell -F -t " + target + " " + quote(condition) + " { send-keys -H -t " + target + " ";
  const stale = " } { display-message -p heeler-stale }";
  const end = stale + (p.agent ? stale : "") + "\n";
  const bytes = new TextEncoder().encode(text);
  const commands = [];
  for (let i = 0; i < bytes.length; i += 512) {
    commands.push(
      begin + Array.from(bytes.subarray(i, i + 512), (n) => n.toString(16).padStart(2, "0")).join(" ") + end,
    );
  }
  return commands.join("");
}
function tmuxResize(s) {
  if (![s.cols, s.rows].every((n) => Number.isInteger(n) && n >= 1 && n <= 10000))
    throw Error("终端尺寸无效");
  return "refresh-client -C " + s.cols + "x" + s.rows + "\n";
}
function tmuxOutput(id) {
  // Control-mode data can be split inside a UTF-8 sequence, a marker or an
  // octal escape. Preserve byte values until a complete line is available.
  let pending = "",
    block = null,
    markerSeen = false,
    cursor = "",
    firstScreen = true;
  return (bytes) => {
    const s = tmuxPorts.get(id);
    if (!s || s.failed) return new Uint8Array();
    const out = [];
    function fail() {
      if (s.failed) return;
      s.failed = true;
      s.ready = false;
      out.push(String.fromCharCode(...new TextEncoder().encode("\r\n[" + tmuxChanged + "]\r\n")));
    }
    const lines = (pending + String.fromCharCode(...bytes)).split("\n");
    pending = lines.pop();
    if (pending.length > 4 * 1024 * 1024) fail();
    for (let line of lines) {
      if (s.failed) break;
      if (line.endsWith("\r")) line = line.slice(0, -1);
      if (!markerSeen && !block && line.includes("tmux ") && !line.startsWith("%")) {
        fail();
        continue;
      }
      if (block) {
        if (line === "%error " + block.key) {
          fail();
          continue;
        }
        if (line !== "%end " + block.key) {
          block.length += line.length + 1;
          if (block.length > 4 * 1024 * 1024) fail();
          else block.lines.push(line);
          continue;
        }
        const content = block.lines;
        block = null;
        if (!markerSeen) {
          if (content.length === 0) continue;
          const start = s.marker + ":" + tmuxIdentity(s.p) + ":";
          if (content.length !== 1 || !content[0].startsWith(start)) {
            fail();
            continue;
          }
          const [x, y, bracket, alt, visible] = content[0].slice(start.length).split(":");
          if (!/^\d+$/.test(x) || !/^\d+$/.test(y)) {
            fail();
            continue;
          }
          markerSeen = true;
          cursor =
            "\x1b[0m\x1b[" +
            (+y + 1) +
            ";" +
            (+x + 1) +
            "H" +
            (bracket === "1" ? "\x1b[?2004h" : "") +
            (visible === "0" ? "\x1b[?25l" : "");
          if (alt === "1") out.push("\x1b[?1049h");
        } else if (firstScreen) {
          out.push("\x1b[2J\x1b[H" + content.join("\r\n") + cursor);
          firstScreen = false;
          s.ready = true;
          if (s.cols && s.rows) call("resize", { tid: id, cols: s.cols, rows: s.rows }).catch(showError);
        } else if (content.includes("heeler-stale")) fail();
        continue;
      }
      const m = /^%begin (\d+ \d+ \d+)$/.exec(line);
      if (m) {
        block = { key: m[1], lines: [], length: 0 };
        continue;
      }
      if (line.startsWith("%output " + s.p.id + " ") && s.ready) {
        out.push(
          line
            .slice(9 + s.p.id.length)
            .replace(/\\([0-7]{3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8))),
        );
      } else if (
        (line.startsWith("%session-changed ") && line.split(" ")[1] !== s.p.workspace) ||
        line === "%window-close " + s.p.windowID ||
        line.startsWith("%exit") ||
        (line.startsWith("%layout-change " + s.p.windowID + " ") &&
          !new RegExp("[0-9]+x[0-9]+,[0-9]+,[0-9]+," + s.p.id.slice(1) + "(?:[}\\],]|$)").test(
            line.split(" ")[2] || "",
          ))
      ) {
        fail();
      }
    }
    return Uint8Array.from(out.join(""), (c) => c.charCodeAt(0));
  };
}

function attachCommand(p, takeover, tid) {
  if (p.backend === "core") return coreAttachCommand(p);
  if (p.backend === "herdr")
    return (
      herdr(p.host) +
      (p.agent ? "agent attach " + quote(p.id) : "terminal attach " + quote(p.terminal)) +
      (takeover ? " --takeover" : "")
    );
  if (p.backend === "tmux") return tmuxControl(p, tid);
  return inDir(p) + 'exec "$SHELL" -l';
}
// Capture identity in the creation response itself. A later display-message
// could already refer to a different tmux server reusing the same pane ID.
function tmuxCreatedPane(raw) {
  const identity = raw.trim();
  const parts = /^[1-9]\d*:[1-9]\d*:\$\d+:@\d+:(%\d+):[1-9]\d*:0$/.exec(identity);
  if (!parts) throw Error("无法确认新窗格，请刷新并检查主机");
  return { id: parts[1], identity };
}
async function createPane(h, backend, cwd, kind, name, workspace, withIdentity = false) {
  if (backend === "core") {
    const core = h.core;
    const id = await coreCreate(h, cwd, kind, name);
    return withIdentity ? { id, core } : id;
  }
  if (backend === "herdr") {
    let result = await rpc(h, workspace ? "tab.create" : "workspace.create", {
      cwd,
      label: name,
      workspace_id: workspace,
      focus: false,
    });
    if (kind) {
      let agentName = /^[a-z][a-z0-9_-]{0,31}$/.test(name) ? name : kind;
      let renamed = false;
      const startStop = Date.now() + 10000;
      await new Promise((r) => setTimeout(r, 300));
      for (;;) {
        try {
          await rpc(h, "agent.start", { kind, name: agentName, pane_id: result.root_pane.pane_id });
          break;
        } catch (e) {
          const msg = e?.message || "";
          if (!renamed && msg.startsWith("[agent_name_taken] ")) {
            renamed = true;
            agentName = agentName.slice(0, 26) + "-" + uid().slice(0, 5).toLowerCase();
            continue;
          }
          if (!msg.startsWith("[agent_pane_busy] ") || Date.now() + 500 >= startStop) throw e;
          await new Promise((r) => setTimeout(r, 500));
        }
      }
    }
    const { pane_id: id, terminal_id: terminal, workspace_id: space } = result.root_pane;
    return withIdentity ? { id, terminal, workspace: space } : id;
  }
  if (backend === "tmux") {
    let cmd = workspace ? "new-window -t " + quote(workspace + ":") : "new-session";
    const created = tmuxCreatedPane(
      await exec(
        h,
        "tmux " +
          cmd +
          " -d -P -F " + quote(tmuxIDFormat) + " -c " +
          quote(cwd.replace(/;$/, "\\;")) +
          " -n " +
          quote(name.replace(/;$/, "\\;")) +
          (kind ? " " + quote(kind) : ""),
      )
    );
    return withIdentity ? created : created.id;
  }
}
// Match HeelerKit's visible ANSI snapshot. A historical menu or flattened
// highlight must never be mistaken for the current selection.
async function readApprovalOutput(p) {
  if (p.backend === "tmux") return tmuxAction(p, "capture-pane", ["-p", "-e"]);
  if (p.backend === "core") return coreRead(p, 0);
  if (p.backend !== "herdr") throw Error("该会话不支持审批");
  const params = { source: "visible", format: "ansi", strip_ansi: false };
  const result = await rpc(p.host, "agent.read", { ...params, target:p.id }).catch(() =>
    rpc(p.host, "pane.read", { ...params, pane_id:p.id }));
  if (typeof result?.read?.text !== "string") throw Error("无法核对当前审批内容");
  return result.read.text;
}
async function readOutput(p) {
  if (p.backend === "core") return coreRead(p);
  if (p.backend === "tmux") return tmuxAction(p, "capture-pane", ["-p", "-J", "-S", "-400"]);
  let params = { target: p.id, source: "recent", lines: 400, strip_ansi: true };
  let result = await rpc(p.host, "agent.read", params).catch(() =>
    rpc(p.host, "pane.read", { pane_id: p.id, source: "recent", lines: 400, strip_ansi: true }),
  );
  return result.read.text;
}
const sending = new Set();
async function promptAgent(p, text) {
  if (sending.has(p.key)) throw Error("正在发送，请稍候");
  sending.add(p.key);
  try {
    if (p.backend === "core") return await corePrompt(p, text);
    if (p.backend === "tmux") {
      if (
        !p.agent ||
        !/^%\d+$/.test(p.id) ||
        !/^\d+$/.test(p.pid) ||
        !/^\d+$/.test(p.serverPid) ||
        !/^(codex|claude|claude-code|gemini|node|opencode|pi|grok|aider|amp|kiro-cli|droid|agy|omp|bun)$/i.test(
          p.command,
        ) ||
        p.status === "blocked"
      )
        throw Error("无法确认 Agent 可接收消息，请在终端检查");
      if (/[\x00-\x08\x0b-\x1f\x7f]/.test(text)) throw Error("不支持控制字符，请在终端输入");
      const probe = quote(
        tmuxIDFormat +
          ":#{pane_current_command}:#{pane_in_mode}:#{synchronize-panes}:#{@heeler-session}:#{bracket_paste_flag}:#{@heeler-status}",
      );
      const prefix = quote([tmuxIdentity(p), p.command, "0", "0", tmuxSessionOutput(p), ""].join(":"));
      const target = quote(tmuxTarget(p)),
        buffer = "heeler-" + uid();
      // A missing SSH reply is ambiguous. Only a definite pre-paste failure
      // may skip the Composer's confirmation before the next attempt.
      const beforePaste = "[heeler-before-paste]";
      const script = [
        "set -eu",
        "buf=" + buffer,
        "staged=0",
        "cleanup() {",
        '  if [ "$staged" = 0 ]; then echo "' + beforePaste + '" >&2; fi',
        '  tmux -N delete-buffer -b "$buf" 2>/dev/null || :',
        "}",
        "trap cleanup EXIT",
        "verify() {",
        "  state=$(tmux -N display-message -p -t " + target + " " + probe + ") || return 1",
        "  case \"$state\" in *:state=blocked|*:state=blocked:*) echo 'Agent 正在等待确认' >&2;return 1;; esac",
        '  case "$state" in ' +
          prefix +
          "1:*" +
          (text.includes("\n") ? "" : "|" + prefix + ":*") +
          ") ;; *) echo 'Agent、输入模式或会话已改变' >&2;return 1;; esac",
        "  " + tmuxForegroundCheck(p) + " || { echo 'tmux 前台进程已变化或无法核实，请重新打开。' >&2;return 1; }",
        "}",
        "verify || exit 1",
        "printf %s " + quote(text) + ' | tmux -N load-buffer -b "$buf" -',
        "verify || exit 1",
        "staged=1",
        'tmux -N paste-buffer -p -r -d -b "$buf" -t ' + target,
        "sleep 0.15",
        'verify || { echo "已粘贴，未按回车，请检查终端" >&2;exit 1; }',
        "tmux -N send-keys -t " + target + " Enter",
      ].join("\n");
      try {
        return await exec(p.host, "/bin/sh -c " + quote(script));
      } catch (error) {
        const message = error.message.trim();
        if (message.endsWith(beforePaste))
          throw Error(message.slice(0, -beforePaste.length).trim() || tmuxChanged);
        error.deliveryUnknown = true;
        throw error;
      }
    }
    const preDeliveryError =
      /^\[(agent_not_ready|agent_not_found|agent_target_ambiguous|empty_agent_prompt|agent_pane_not_found|agent_pane_unavailable|agent_pane_busy)\] /;
    const stop = Date.now() + 15000;
    for (;;) {
      try {
        return await rpc(p.host, "agent.prompt", { target: p.id, text });
      } catch (e) {
        const msg = e?.message || "";
        if (!msg.startsWith("[agent_not_ready] ")) {
          if (preDeliveryError.test(msg)) e.deliveryUnknown = false;
          throw e;
        }
        let fresh;
        try {
          fresh = (await rpc(p.host, "session.snapshot")).snapshot.agents.find((a) => a.pane_id === p.id);
        } catch (_) {
          throw Object.assign(Error("Agent 仍在启动中，请稍候再试"), { deliveryUnknown: false });
        }
        if (
          !fresh ||
          fresh.agent !== p.kind ||
          (p.terminal && fresh.terminal_id !== p.terminal)
        )
          throw Object.assign(Error("Agent 已改变，发送已取消"), { deliveryUnknown: false });
        if (fresh.agent_status === "blocked")
          throw Object.assign(Error("Agent 正在等待确认，请先查看终端"), { deliveryUnknown: false });
        // Herdr 0.9.5 with full-lifecycle hook authority (e.g. herdr:pi) skips
        // screen detection, leaving launch_pending true until the 30s start
        // timeout even after the hook already reported idle. Deliver via pane
        // paste + Enter once the authoritative hook confirms idle.
        if (fresh.launch_pending && fresh.screen_detection_skipped && fresh.agent_status === "idle") {
          try {
            return await rpc(p.host, "agent.prompt", { target: p.id, text });
          } catch (retryErr) {
            if (!(retryErr?.message || "").startsWith("[agent_not_ready] ")) {
              if (preDeliveryError.test(retryErr?.message || "")) retryErr.deliveryUnknown = false;
              throw retryErr;
            }
          }
          try {
            await rpc(p.host, "pane.send_text", { pane_id: p.id, text });
          } catch (sendErr) {
            if (preDeliveryError.test(sendErr?.message || "")) sendErr.deliveryUnknown = false;
            throw sendErr;
          }
          await new Promise((r) => setTimeout(r, 150));
          return await rpc(p.host, "pane.send_keys", { pane_id: p.id, keys: ["enter"] });
        }
        if (Date.now() + 500 >= stop)
          throw Object.assign(Error("Agent 仍在启动中，请稍候再试"), { deliveryUnknown: false });
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  } finally {
    sending.delete(p.key);
  }
}
function validSocket(sock) {
  if (new TextEncoder().encode(sock).length > 96) return false;
  const named = /\/herdr\/sessions\/([a-zA-Z0-9._-]{1,64})\/herdr\.sock$/.exec(sock);
  return !!(named && ![".", ".."].includes(named[1])) || sock.endsWith("/herdr/herdr.sock");
}

// Only use a transcript when Herdr identifies the exact session. A cwd alone
// can contain several conversations, including unrelated simultaneous ones.
// Keep a small, safe projection of each record. Never retain command lines,
// tool inputs, output previews, file names, or arbitrary MCP names in a row.
const transcriptTools = new Map([
  ["exec_command", "执行命令"], ["shell", "执行命令"], ["shell_command", "执行命令"],
  ["Bash", "执行命令"], ["write_stdin", "终端输入"], ["Read", "读取文件"],
  ["Glob", "查找文件"], ["Grep", "搜索内容"], ["Edit", "编辑文件"],
  ["MultiEdit", "编辑文件"], ["Write", "写入文件"], ["apply_patch", "应用补丁"],
  ["WebSearch", "网页搜索"], ["WebFetch", "读取网页"], ["web_search", "网页搜索"],
  ["Task", "子任务"], ["Agent", "子任务"], ["spawn_agent", "子任务"],
  ["update_plan", "更新计划"], ["TodoWrite", "更新计划"],
  ["bash", "执行命令"], ["read", "读取文件"], ["edit", "编辑文件"], ["write", "写入文件"],
  ["grep", "搜索内容"], ["find", "查找文件"], ["ls", "查找文件"],
]);
function transcriptDiff(changes, patch) {
  let added = 0, removed = 0, files = 0;
  function count(lines) {
    for (const line of lines) {
      if (typeof line !== "string") continue;
      if (line.startsWith("+") && !line.startsWith("+++ ")) added++;
      if (line.startsWith("-") && !line.startsWith("--- ")) removed++;
    }
  }
  if (Array.isArray(patch)) {
    for (const hunk of patch) if (Array.isArray(hunk?.lines)) count(hunk.lines);
  } else if (changes && typeof changes === "object") {
    for (const change of Object.values(changes)) {
      if (!change || typeof change !== "object") continue;
      files++;
      if (typeof change.unified_diff === "string") count(change.unified_diff.split("\n"));
      else if (typeof change.content === "string" && change.content) {
        const n = change.content.replace(/\n$/, "").split("\n").length;
        if (change.type === "add") added += n;
        if (change.type === "delete") removed += n;
      }
    }
  }
  return [files ? files + " 个文件" : "", added || removed ? "+" + added + " −" + removed : ""]
    .filter(Boolean).join(" · ");
}
// Older Codex versions wrapped the exit code in JSON or a short header.
// Never scan the output body for failure text or use it as a display label.
function transcriptExitCode(result) {
  const output = result.output;
  if (typeof result.exit_code === "number") return result.exit_code;
  if (typeof output !== "string") return output?.metadata?.exit_code;
  if (output.startsWith("{") && output.length < 262144) {
    try { return JSON.parse(output)?.metadata?.exit_code; } catch { return; }
  }
  for (const header of output.slice(0,512).split("\n")) {
    const code = /^(?:Process exited with code |Exit code: )(-?\d+)\r?$/.exec(header);
    if (code) return Number(code[1]);
    if (!/^(Chunk ID|Wall time|Total output lines|Original token count): /.test(header)) break;
  }
}
// Pi JSONL is an append-only tree. Tag every record with its entry so rows
// replay only the latest leaf's ancestry, not branches left by /tree.
function piRecord(r, tool, message, records) {
  const m = r.message;
  if (r.type !== "message" || !m) return;
  if (m.role === "user") message("user", m.content);
  else if (m.role === "assistant") {
    let text = [];
    for (const block of Array.isArray(m.content) ? m.content : []) {
      if (block?.type === "text") text.push(block);
      else if (block?.type === "toolCall") {
        message("assistant", text);
        text = [];
        tool(block.id, block.name);
      }
    }
    message("assistant", text);
    if (["stop", "length"].includes(m.stopReason)) records.push({ending:"done"});
    else if (["aborted", "error"].includes(m.stopReason)) records.push({ending:"failed"});
  } else if (m.role === "toolResult") tool(m.toolCallId, m.toolName, {is_error:m.isError === true});
}
function transcriptRecords(data, codex) {
  const records = [];
  function tool(id, name, result, diff = "") {
    if (typeof id !== "string" || !id || id.length > 256) return;
    const label = transcriptTools.get(name) || (typeof name === "string" && name.startsWith("mcp__") ? "MCP 工具" : "");
    let status = "已调用";
    if (result) {
      const exit = transcriptExitCode(result);
      const failed = result.is_error || result.success === false || result.result?.isError ||
        result.result?.Err || result.result?.Ok?.isError || (typeof exit === "number" && exit !== 0) ||
        ["failed", "declined", "error", "aborted", "cancelled"].includes(result.status);
      status = failed ? "失败" : "已返回";
    }
    records.push({id, label, status, diff});
  }
  function message(role, content, source, phase) {
    if (!["user", "assistant"].includes(role)) return;
    const text = typeof content === "string" ? content : Array.isArray(content) ? content
      .filter(b => ["text", "Text", "input_text", "output_text"].includes(b?.type) && typeof b.text === "string")
      .map(b => b.text).join("\n") : "";
    if (!text.trim() || /^\s*<(environment_context|permissions instructions|system-reminder|local-command-|user_instructions)/.test(text)) return;
    const row = {role, text};
    if (phase === "commentary" || phase === "final_answer") row.phase = phase;
    records.push({row, source});
  }
  for (const line of data.split("\n")) {
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      continue;
    }
    if (codex === "pi") {
      if (typeof r?.id !== "string") continue;
      const from = records.length;
      piRecord(r, tool, message, records);
      for (let i = from; i < records.length; i++) records[i].entry = r.id;
      const leaf = r.type === "model_usage" && typeof r.activeLeafId === "string" ? r.activeLeafId : r.id;
      records.push({node:r.id, parent:typeof r.parentId === "string" ? r.parentId : null, leaf});
      continue;
    }
    if (!codex) {
      if (!["user", "assistant"].includes(r?.type) || r.isMeta || r.isSidechain || r.message?.role !== r.type) continue;
      const {content, role, stop_reason} = r.message;
      if (Array.isArray(content)) {
        const patch = r.toolUseResult?.structuredPatch;
        const diff = patch && content.filter(b => b?.type === "tool_result").length === 1
          ? transcriptDiff(null, patch) : "";
        let text = [];
        for (const block of content) {
          if (block?.type === "text") text.push(block);
          else if (role === "assistant" && ["tool_use", "server_tool_use"].includes(block?.type)) {
            message(role, text);
            text = [];
            tool(block.id, block.name);
          } else if (role === "user" && block?.type === "tool_result") {
            tool(block.tool_use_id, null, block, diff);
          }
        }
        message(role, text);
      } else message(role, content);
      if (role === "assistant" && stop_reason === "end_turn") records.push({ending:"done"});
      continue;
    }
    const p = r?.payload;
    if (!p) continue;
    if (r.type === "response_item") {
      if (p.type === "message") message(p.role, p.content, "response", p.phase);
      else if (["function_call", "custom_tool_call"].includes(p.type)) tool(p.call_id, p.name);
      else if (["function_call_output", "custom_tool_call_output"].includes(p.type)) tool(p.call_id, null, p);
    } else if (r.type === "event_msg") {
      if (p.type === "user_message" && !["user_instructions", "environment_context"].includes(p.kind))
        message("user", p.message, "event");
      else if (p.type === "agent_message") message("assistant", p.message, "event", p.phase);
      else if (p.type === "patch_apply_end") tool(p.call_id, "apply_patch", p, transcriptDiff(p.changes));
      else if (p.type === "exec_command_end") tool(p.call_id, "exec_command", p);
      else if (p.type === "mcp_tool_call_end") tool(p.call_id, "mcp__", p);
      else if (p.type === "web_search_end") tool(p.call_id, "web_search", p);
      else if (["task_complete", "turn_complete", "turn_aborted"].includes(p.type))
        records.push({ending:p.type === "turn_aborted" || p.error || p.error_message ? "failed" : "done"});
      else if (p.type === "item_completed" && p.item) {
        const item = p.item;
        switch (item.type) {
          case "UserMessage": message("user", item.content, "item"); break;
          case "AgentMessage": message("assistant", item.content, "item", item.phase); break;
          case "CommandExecution": tool(item.id, "exec_command", item); break;
          case "FileChange": tool(item.id, "apply_patch", item, transcriptDiff(item.changes)); break;
          case "McpToolCall": tool(item.id, "mcp__", item); break;
          case "WebSearch": tool(item.id, "web_search", item); break;
          case "FunctionCallOutput": tool(item.call_id || item.id, null, item); break;
          case "DynamicToolCall": tool(item.id, item.tool, item); break;
        }
      }
    }
  }
  return records;
}
// A result can precede its call in the loaded window. Reconcile by call ID
// after joining pages, retaining row identity for scroll and disclosure state.
function transcriptRows(records) {
  const parents = new Map();
  let leaf;
  for (const rec of records) if (rec.node) { parents.set(rec.node, rec.parent); leaf = rec.leaf; }
  if (parents.size) {
    const chain = new Set();
    while (leaf && parents.has(leaf) && !chain.has(leaf)) { chain.add(leaf); leaf = parents.get(leaf); }
    records = records.filter(rec => !rec.node && (!rec.entry || chain.has(rec.entry)));
  }
  const rows = [], calls = new Map(), prior = new Map();
  for (const rec of records) if (rec.id && rec.row) prior.set(rec.id, rec.row);
  const sources = new Set();
  for (const rec of records) {
    const last = rows[rows.length - 1];
    if (rec.ending) {
      if (last) last.ending = rec.ending;
      sources.clear();
    } else if (rec.id) {
      let row = calls.get(rec.id);
      if (!row) {
        row = rec.row = prior.get(rec.id) || {role:"tool"};
        Object.assign(row, {label:"工具调用", status:"已调用", diff:""});
        delete row.ending;
        calls.set(rec.id, row);
        rows.push(row);
        sources.clear();
      }
      if (rec.label) row.label = rec.label;
      if (rec.diff) row.diff = rec.diff;
      if (row.status !== "失败" && rec.status !== "已调用") row.status = rec.status;
      row.text = [row.label, row.diff, row.status].filter(Boolean).join(" · ");
    } else {
      // Codex can mirror one message in the event and response streams.
      // Never coalesce two identical prompts from the same stream.
      const row = rec.row;
      if (rec.source && sources.size && !sources.has(rec.source) && last?.role === row.role && last.text === row.text) {
        if (row.phase) last.phase = row.phase;
      } else {
        delete row.ending;
        rows.push(row);
        sources.clear();
      }
      if (rec.source) sources.add(rec.source);
    }
  }
  return rows;
}
function transcriptMessages(data, codex) {
  return transcriptRows(transcriptRecords(data, codex));
}
// The SSH bridge decodes stdout as UTF-8. Carry the split JSONL record as
// bytes until its beginning arrives so a page can start inside an emoji.
const transcriptPageBytes = 786432;
function transcriptStat(value) {
  const m = /^(\d+:\d+):(\d+):(.+)$/.exec(value.trim());
  if (!m || !Number.isSafeInteger(Number(m[2]))) throw Error("无法读取会话信息");
  return { file: m[1], size: Number(m[2]), modified: m[3] };
}
function transcriptFileCommand(path) {
  // GNU and BSD stat. Include the inode and modification time so a replaced
  // or rewritten file with the same length invalidates the old pages.
  return "f=" + quote(path) + '; test -f "$f" && test ! -L "$f" || exit 1; ' +
    'stat -c "%d:%i:%s:%y" "$f" 2>/dev/null || stat -f "%d:%i:%z:%Fm" "$f"';
}
async function transcriptRange(p, path, start, end, expected) {
  const count = end - start;
  if (count <= 0 || count > transcriptPageBytes) throw Error("会话范围无效");
  const raw = await exec(p.host, "tail -c +" + (start + 1) + " < " + quote(path) +
    " | head -c " + count + " | base64; printf '\\n'; " + transcriptFileCommand(path));
  const split = raw.trimEnd().lastIndexOf("\n");
  const after = transcriptStat(raw.slice(split + 1));
  if (split < 0 || after.file !== expected.file || after.size < expected.size ||
      (after.size === expected.size && after.modified !== expected.modified)) throw Error("会话文件已变化");
  const binary = atob(raw.slice(0, split));
  if (binary.length !== count) throw Error("会话读取不完整");
  const bytes = new Uint8Array(count);
  for (let i = 0; i < count; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
// Older reads and live refreshes share only the mounted view's state. Polls
// transfer metadata alone when unchanged and only the added bytes on growth.
async function transcript(p, state = {}, older = false, active = () => true) {
  const ref = p.session;
  if (!ref || !["codex", "claude", "claude-code", "pi"].includes(ref.agent)) return null;
  const codex = ref.agent === "codex", pi = ref.agent === "pi", format = pi ? "pi" : codex;
  const id = typeof ref.value === "string" && ref.value.startsWith("~/") ? p.host.home + ref.value.slice(1) : ref.value;
  const root = p.host.home + (pi ? "/.pi/agent/sessions/" : codex ? "/.codex/sessions/" : "/.claude/projects/");
  const key = JSON.stringify([p.host.id,root,ref.agent,ref.kind,id]);
  if (state.key !== key) {
    if (older) throw Error("会话已变化");
    let path;
    if (ref.kind === "path" && typeof id === "string" && id.startsWith(root) &&
        !/\/\.\.?\//.test(id) && id.endsWith(".jsonl")) path = id;
    else if (ref.kind === "id" && /^[a-zA-Z0-9_-]{8,100}$/.test(id)) {
      const mask = pi ? "*_" + id + ".jsonl" : codex ? "rollout-*-" + id + ".jsonl" : id + ".jsonl";
      path = (await exec(p.host, "find " + quote(root) + " -type f -name " + quote(mask) + " -print -quit")).trim();
    }
    if (!path?.startsWith(root) || /[\r\n\0]/.test(path) || !active()) return null;
    Object.assign(state, {key, path, meta:null, rows:null, offset:0});
  }
  const previous = state.meta;
  const meta = transcriptStat(await exec(p.host, transcriptFileCommand(state.path)));
  if (!active()) return null;
  const sameFile = previous && previous.file === meta.file;
  const unchanged = sameFile && previous.size === meta.size && previous.modified === meta.modified;
  const grew = sameFile && previous.size < meta.size;
  if (unchanged && !older) return state.rows;
  if (older && (!state.offset || !(unchanged || grew))) throw Error("会话文件已变化");
  if (!meta.size) {
    Object.assign(state, {meta, offset:0, rows:null, records:null, mark:null});
    return null;
  }
  const end = older ? state.offset : meta.size;
  // Replay a final unterminated JSON line if the writer just finished it.
  // Keep a short overlap to detect truncation followed by rapid regrowth.
  const append = !older && grew && state.mark && end - state.replay <= transcriptPageBytes;
  const start = append ? state.replay : Math.max(0, end - transcriptPageBytes);
  let bytes = await transcriptRange(p, state.path, start, end, meta);
  if (!active()) return null;
  if (append && !state.mark.every((v,i) => bytes[previous.size - start - state.mark.length + i] === v)) {
    state.meta = null;
    return transcript(p, state, false, active);
  }
  if (older && state.head) {
    const joined = new Uint8Array(bytes.length + state.head.length);
    joined.set(bytes);
    joined.set(state.head, bytes.length);
    bytes = joined;
  }
  // Read backward to LF before decoding. A record spanning more than two
  // full windows cannot consume unbounded memory or hide older records.
  let boundary = append ? state.open - start : 0;
  if (!append && start) {
    const newline = bytes.indexOf(10);
    boundary = newline < 0 ? bytes.length : newline + 1;
  }
  const decoder = new TextDecoder();
  const decoded = transcriptRecords(decoder.decode(bytes.subarray(boundary)), format);
  if (!append) {
    state.offset = start;
    state.head = start && boundary <= transcriptPageBytes ? bytes.slice(0, boundary) : null;
    state.incomplete = (older && state.incomplete) || (start > 0 && boundary > transcriptPageBytes);
  }
  if (older) {
    state.records = decoded.concat(state.records || []);
  } else {
    state.meta = meta;
    state.mark = bytes.slice(-64);
    state.open = start + bytes.lastIndexOf(10) + 1;
    state.replay = Math.min(state.open, end - state.mark.length);
    // The last record is allowed to omit LF. Drop its previous projection
    // before replaying it, without deduplicating legitimate repeated prompts.
    const records = append ? (state.records || []).slice(0, state.complete) : [];
    state.records = records.concat(decoded);
    state.complete = state.records.length - (state.open < end && state.open >= start + boundary
      ? transcriptRecords(decoder.decode(bytes.subarray(state.open - start)), format).length : 0);
  }
  if (older) state.complete += decoded.length;
  state.rows = transcriptRows(state.records);
  if (!state.rows.length && !state.offset && !state.incomplete) state.rows = null;
  return state.rows;
}

// Early Herdr TUI capability queries would otherwise be answered by xterm
// into the remote pane. Hold only an incomplete prefix across SSH chunks.
function probeFilter() {
  const queries = ["\x1b[?1016$p\x1b[c", "\x1b[?1016$p\x1b[?u\x1b[c"];
  let pending = "",
    remaining = 4096;
  return (bytes) => {
    if (remaining <= 0) return bytes;
    let text = pending + String.fromCharCode(...bytes);
    pending = "";
    for (let q of queries) {
      const pos = text.indexOf(q);
      if (pos >= 0 && pos < remaining) {
        text = text.slice(0, pos) + text.slice(pos + q.length);
        remaining = 0;
        break;
      }
    }
    if (remaining > 0) {
      for (let i = Math.min(text.length, 15); i > 0; i--) {
        if (queries.some((q) => q.startsWith(text.slice(-i)))) {
          pending = text.slice(-i);
          text = text.slice(0, -i);
          break;
        }
      }
      remaining -= text.length;
      if (remaining <= 0) text += pending;
    }
    return Uint8Array.from(text, (c) => c.charCodeAt(0));
  };
}
