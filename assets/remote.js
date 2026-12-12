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
        if (!port.ready) throw Error(port.failed ? tmuxChanged : "正在连接 tmux，请稍候");
        p = { tid: p.tid, text: tmuxEncodedInput(port.p, p.text) };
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
const rpc = (h, method, params = {}) => call("rpc", { id: h.id, method, params });
const inDir = (p) => "cd " + quote(p.cwd || p.host.home) + " && ";
const git = (p, args) => exec(p.host, inDir(p) + "git --no-pager -c core.quotepath=false " + args);
const herdr = (h) => "export HERDR_SOCKET_PATH=" + quote(h.socket) + "; " + quote(h.herdr || "herdr") + " ";
const decode64 = (s) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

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
    /[\s@]/.test(user) ||
    !/^SHA256:[A-Za-z0-9+/]{43}$/.test(fp)
  )
    throw Error("SSH 配置无效");
  if (seed !== undefined || exp !== undefined) {
    if (typeof seed !== "string" || decode64(seed).length !== 32 || !Number.isInteger(exp) || exp <= 0)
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
  return s.panes.map((p) => {
    let a = agents.get(p.pane_id),
      v = a || p;
    return {
      host,
      key: host.id + ":h:" + p.pane_id,
      backend: "herdr",
      agent: !!a,
      id: p.pane_id,
      terminal: p.terminal_id,
      session: v.agent_session,
      workspace: p.workspace_id,
      group: spaces.get(p.workspace_id) || p.workspace_id,
      name: v.name || v.label || v.title || v.terminal_title || v.agent || "shell",
      kind: v.agent || "",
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
function tmuxSessionOutput(p) {
  const raw = p.tmuxSession || "";
  return p.tmuxQuotesDollar ? raw.replace(/\$(?=[A-Za-z_{])/g, () => "\\$") : raw;
}
function fromTmux(host, raw) {
  return raw
    .trimEnd()
    .split("\n")
    .filter(Boolean)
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
      let command = kind;
      let meta = Object.fromEntries((status || "").split(":").map((w) => w.split("=")));
      status = meta.state || "";
      kind = meta.app || kind;
      let agent =
        /^(claude|codex|gemini|aider|opencode|pi|droid|amp|agy|kiro-cli|grok)$/i.test(kind) || !!status;
      return {
        host,
        key: [host.id, "t", serverPid, serverStart, workspace, windowID, id, pid, tmuxSession].join(":"),
        windowID,
        serverStart,
        dead,
        privateAttach,
        tmuxSession,
        tmuxQuotesDollar,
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
        status: ["blocked", "running", "working", "done", "idle"].includes(status) ? status : "idle",
        workspace,
      };
    })
    .filter((p) => /^%\d+$/.test(p.id) && p.dead !== "1" && !p.privateAttach);
}
async function inventory(h) {
  if (h.busy || !h.online || h.demo) return;
  h.busy = true;
  try {
    let start = Date.now();
    let tmux = await exec(
      h,
      "if command -v tmux >/dev/null; then echo tmux; tmux list-panes -a -F " +
        quote(tmuxListFormat) +
        " 2>/dev/null || :; fi; if test -S " +
        quote(h.socket) +
        "; then echo __HERDR__; fi",
    );
    h.ms = Date.now() - start;
    const detected = [];
    h.warning = "";
    let items = [];
    if (tmux.includes("__HERDR__")) {
      tmux = tmux.replace("__HERDR__\n", "");
      try {
        let snapshot = (await rpc(h, "session.snapshot")).snapshot;
        items = fromSnapshot(h, snapshot);
        detected.push("Herdr TUI");
      } catch (e) {
        h.warning = "Herdr · " + e.message;
      }
    }
    if (tmux.startsWith("tmux\n")) {
      items.push(...fromTmux(h, tmux.slice(5)));
      detected.push("Tmux");
    }
    if (typeof coreInventory === "function") {
      try {
        const core = await coreInventory(h);
        if (core) {
          items.push(...core);
          detected.push("Herdr Core");
        }
      } catch (e) {
        h.warning = [h.warning, "Core · " + e.message].filter(Boolean).join(" · ");
      }
    }
    if (!h.online) return;
    // Only enabled services may publish panes, notifications or Git probes.
    if (typeof filterHostServices === "function") items = filterHostServices(h, detected, items);
    else h.backends = detected.length ? detected : ["SSH"];
    for (let p of items) {
      let old = h.items?.find((a) => a.key === p.key);
      if (old) {
        p.diff = old.diff;
        if (old.status !== p.status && ["blocked", "done"].includes(p.status) && localStorage.notify === "1")
          call("notify", { id: p.key, text: p.name + " · " + p.status }).catch(showError);
      }
    }
    h.items = items;
    if (Date.now() - (h.lastGit || 0) > 30000) {
      h.lastGit = Date.now();
      for (let cwd of new Set(items.filter((p) => p.agent).map((p) => p.cwd))) {
        if (!h.online) break;
        let diff = await git({ cwd, host: h }, "diff --no-ext-diff --shortstat HEAD --").catch(() => "");
        for (let p of items)
          if (p.cwd === cwd)
            p.diff = [+(diff.match(/(\d+) insertion/)?.[1] || 0), +(diff.match(/(\d+) deletion/)?.[1] || 0)];
      }
    }
  } catch (e) {
    h.online = false;
    h.warning = e.message;
    h.items = [];
  } finally {
    h.busy = false;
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
  let plugin = list.plugins.find((p) => p.plugin_id === "heeler" && p.enabled !== false);
  if (!plugin?.plugin_root) throw Error("需要安装并启用 Heeler 插件");
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  let cmd =
    "export HERDR_SOCKET_PATH=" +
    quote(h.socket) +
    "; config=$(" +
    quote(h.herdr || "herdr") +
    ' plugin config-dir heeler) && export HERDR_PLUGIN_CONFIG_DIR="$config" && node=$(cat "$config/runtime-node") && "$node" ' +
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
function tmuxGuard(p, forInput = false) {
  const t = quote(tmuxTarget(p));
  const format =
    tmuxIDFormat +
    (forInput ? ":#{pane_in_mode}:#{synchronize-panes}" : "") +
    (p.agent ? ":#{pane_current_command}:#{@heeler-session}" : "");
  const value =
    tmuxIdentity(p) +
    (forInput ? ":0:0" : "") +
    (p.agent ? ":" + p.command + ":" + tmuxSessionOutput(p) : "");
  return (
    "state=$(tmux -N display-message -p -t " +
    t +
    " " +
    quote(format) +
    ') && [ "$state" = ' +
    quote(value) +
    " ] || { echo " +
    quote(tmuxChanged) +
    " >&2; exit 1; }\n"
  );
}
function tmuxAction(p, action, args = []) {
  if (!["send-keys", "rename-window", "kill-pane", "capture-pane"].includes(action)) throw Error(tmuxChanged);
  const input = action === "send-keys";
  const target = quote(tmuxTarget(p));
  const command =
    "tmux -N " + action + " -t " + target + " " + args.map((a) => quote(a.replace(/;$/, "\\;"))).join(" ");
  return exec(p.host, "/bin/sh -c " + quote(tmuxGuard(p, input) + command));
}
function forgetTmux(id) {
  tmuxPorts.delete(id);
}
function tmuxControl(p, id = uid()) {
  const target = quote(tmuxTarget(p));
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
    tmuxGuard(p) +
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
  const begin = "if-shell -F -t " + target + " " + quote(condition) + " { send-keys -H -t " + target + " ";
  const end = " } { display-message -p heeler-stale }\n";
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
async function createPane(h, backend, cwd, kind, name, workspace) {
  if (backend === "core") return coreCreate(h, cwd, kind, name);
  if (backend === "herdr") {
    let result = await rpc(h, workspace ? "tab.create" : "workspace.create", {
      cwd,
      label: name,
      workspace_id: workspace,
      focus: false,
    });
    if (kind) {
      await new Promise((r) => setTimeout(r, 500));
      await rpc(h, "agent.start", { kind, name, pane_id: result.root_pane.pane_id });
    }
    return result.root_pane.pane_id;
  }
  if (backend === "tmux") {
    let cmd = workspace ? "new-window -t " + quote(workspace + ":") : "new-session";
    return (
      await exec(
        h,
        "tmux " +
          cmd +
          " -d -P -F '#{pane_id}' -c " +
          quote(cwd.replace(/;$/, "\\;")) +
          " -n " +
          quote(name.replace(/;$/, "\\;")) +
          (kind ? " " + quote(kind) : ""),
      )
    ).trim();
  }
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
      // Recheck the foreground process group immediately before paste and Enter.
      const script = [
        "set -eu",
        "buf=" + buffer,
        "verify() {",
        "  state=$(tmux display-message -p -t " + target + " " + probe + ") || exit 1",
        "  case \"$state\" in *:state=blocked|*:state=blocked:*) echo 'Agent 正在等待确认' >&2;exit 1;; esac",
        '  case "$state" in ' +
          prefix +
          "1:*" +
          (text.includes("\n") ? "" : "|" + prefix + ":*") +
          ") ;; *) echo 'Agent、输入模式或会话已改变' >&2;exit 1;; esac",
        "  ps -o tpgid= -p " + p.pid + " | tr -d ' '",
        "}",
        "fg=$(verify) || exit 1",
        'case "$fg" in ""|*[!0-9]*) exit 1;; esac',
        "trap 'tmux delete-buffer -b \"$buf\" 2>/dev/null || :' EXIT",
        "printf %s " + quote(text) + ' | tmux load-buffer -b "$buf" -',
        '[ "$fg" = "$(verify)" ] || exit 1',
        'tmux paste-buffer -p -r -d -b "$buf" -t ' + target,
        "sleep 0.15",
        '[ "$fg" = "$(verify)" ] || { echo "已粘贴，未按回车，请检查终端" >&2;exit 1; }',
        "tmux send-keys -t " + target + " Enter",
      ].join("\n");
      return await exec(p.host, "/bin/sh -c " + quote(script));
    }
    const stop = Date.now() + 10000;
    for (;;) {
      try {
        return await rpc(p.host, "agent.prompt", { target: p.id, text });
      } catch (e) {
        if (!e.message.startsWith("[agent_not_ready] ") || Date.now() + 500 >= stop) throw e;
        await new Promise((r) => setTimeout(r, 500));
        let fresh = (await rpc(p.host, "session.snapshot")).snapshot.agents.find((a) => a.pane_id === p.id);
        if (
          !fresh ||
          fresh.agent !== p.kind ||
          (p.session?.value && fresh.agent_session?.value !== p.session.value)
        )
          throw Error("Agent 已改变，发送已取消");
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
function transcriptMessages(data, codex) {
  const messages = [];
  for (const line of data.split("\n")) {
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      continue;
    }
    if (codex) {
      if (r.type !== "response_item" || r.payload?.type !== "message") continue;
      r = r.payload;
    } else {
      if (!["user", "assistant"].includes(r?.type) || r.isMeta || r.isSidechain) continue;
      r = r.message;
    }
    if (!["user", "assistant"].includes(r?.role)) continue;
    let text =
      typeof r.content === "string"
        ? r.content
        : Array.isArray(r.content)
          ? r.content
              .filter((b) => ["text", "input_text", "output_text"].includes(b?.type))
              .map((b) => b.text)
              .join("\n")
          : "";
    if (!text || /^<(environment_context|permissions instructions|system-reminder|local-command-)/.test(text))
      continue;
    messages.push({ role: r.role, text });
  }
  return messages;
}
async function transcript(p) {
  const ref = p.session;
  if (!ref || !["codex", "claude", "claude-code"].includes(ref.agent)) return null;
  const codex = ref.agent === "codex",
    id = ref.value;
  if (!p.transcriptPath) {
    const root = p.host.home + (codex ? "/.codex/sessions/" : "/.claude/projects/");
    if (ref.kind === "path" && id.startsWith(root) && !id.includes("/../") && id.endsWith(".jsonl"))
      p.transcriptPath = id;
    else if (ref.kind === "id" && /^[a-zA-Z0-9_-]{8,100}$/.test(id)) {
      const mask = codex ? "rollout-*-" + id + ".jsonl" : id + ".jsonl";
      const match = (
        await exec(p.host, "find " + quote(root) + " -type f -name " + quote(mask) + " -print -quit")
      ).trim();
      if (!match.startsWith(root)) return null;
      p.transcriptPath = match;
    } else return null;
  }
  let file = quote(p.transcriptPath);
  let size = (await exec(p.host, "wc -c < " + file)).trim();
  if (p.size === size && p.history) return p.history;
  const data = await exec(p.host, "tail -c 786432 < " + file);
  const messages = transcriptMessages(data, codex);
  if (!messages.length) return null;
  p.size = size;
  p.history = messages;
  return messages;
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
