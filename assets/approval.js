"use strict";

// These menus have no digit shortcuts. Read the visible screen, including
// styling, and press only one key. Never move through a persistent grant.
function toolApprovalKind(kind) {
  return ["omp", "opencode", "devin", "droid"].includes(kind);
}

function approvalBinding(p) {
  if (!p?.agent || !p.id || p.status !== "blocked" || typeof p.cwd !== "string" || !p.cwd ||
      /[\x00-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/.test(p.cwd)) return "";
  if (p.backend === "tmux" && p.kind === "devin" && p.command === "devin" && p.foreground &&
      p.inMode === "0" && p.tmuxStatus === "" && /^[a-f0-9]{64}$/.test(p.pendingCall?.binding))
    return JSON.stringify([p.cwd, p.foreground, p.pendingCall.binding]);
  if (p.backend === "tmux" && p.foreground && p.tmuxStatus && p.inMode === "0") {
    const parts = p.tmuxStatus.split(":");
    const runtime = ["opencode","omp"].includes(p.kind) && ["node","bun"].includes(p.command);
    if ((!runtime && p.command !== p.kind) || !/^\d+$/.test(p.turn) ||
        !parts.includes("app=" + p.kind) || !parts.includes("state=blocked") ||
        parts.some(s => s.startsWith("kind=") && s !== "kind=permission") ||
        new Set(parts.map(s => s.split("=")[0])).size !== parts.length) return "";
    return JSON.stringify([p.cwd, p.foreground, p.tmuxStatus]);
  }
  if (p.backend === "herdr" && p.terminal && p.session?.agent === p.kind &&
      ["path","id"].includes(p.session.kind) && typeof p.session.value === "string" && p.session.value.trim())
    return JSON.stringify([p.cwd, p.terminal, p.session.kind, p.session.value]);
  if (p.backend === "core" && p.pid && Number.isSafeInteger(p.turn) && p.turn >= 0)
    return JSON.stringify([p.cwd, p.pid, p.turn]);
  return "";
}

function approvalPlain(raw) {
  return raw.replace(/\x1b\[[0-9;]*m/g, "").replace(/\r\n/g, "\n").trimEnd();
}

// Only accept SGR. Cursor movement, concealment, reversals, partial escape
// sequences and directional overrides would make a text match misleading.
// Carry style between rows: tmux emits a new SGR only when style changes.
function approvalRows(raw) {
  if (raw.length > 256 * 1024) return;
  let bold = false, bg = null, fg = null;
  const rows = [];
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  if (lines.length > 1024) return;
  for (const line of lines) {
    const runs = [];
    let text = "", offset = 0;
    const append = part => {
      if (part) runs.push({ start: text.length, end: text.length + part.length, bold, bg, fg });
      text += part;
    };
    for (const m of line.matchAll(/\x1b\[([0-9;]{0,96})m/g)) {
      append(line.slice(offset, m.index));
      offset = m.index + m[0].length;
      const codes = m[1].split(";").map(Number);
      for (let i = 0; i < codes.length; i++) {
        const code = codes[i];
        if (code === 0) { bold = false; bg = fg = null; }
        else if (code === 1 || code === 22) bold = code === 1;
        else if (code === 38 || code === 48) {
          const n = codes[i+1] === 2 ? 3 : codes[i+1] === 5 ? 1 : 0;
          if (!n || i+n+1 >= codes.length || codes.slice(i+2, i+n+2).some(v => v > 255)) return;
          const color = codes.slice(i+1, i+n+2).join(";");
          if (code === 48) bg = color;
          else fg = color;
          i += n+1;
        } else if (code === 39 || code === 49) {
          if (code === 49) bg = null;
          else fg = null;
        } else if ((code >= 30 && code <= 37) || (code >= 90 && code <= 97)) fg = code;
        else if ((code >= 40 && code <= 47) || (code >= 100 && code <= 107)) bg = code;
        else if (![2,3,4,9,23,24,29].includes(code)) return;
      }
    }
    append(line.slice(offset));
    if (text.length > 2048 || /[\x00-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufffd]/.test(text)) return;
    rows.push({
      raw: line, text: text.trim(),
      // A highlight covering a single letter is not an option highlight.
      style(label) {
        const i = text.indexOf(label);
        if (i < 0 || i !== text.lastIndexOf(label)) return;
        const covering = runs.filter(r => r.start < i + label.length && r.end > i);
        const first = covering[0];
        if (first && covering.every(r => r.bg === first.bg && r.bold === first.bold && r.fg === first.fg))
          return first;
      },
    });
  }
  while (rows.length && !rows[rows.length-1].text) rows.pop();
  return rows.slice(-48);
}

const approveOnce = ["enter", "仅允许这一次 · Enter"];
const rejectOnce = ["esc", "拒绝 · Esc"];
const clippedApproval = text => /…|\.\.\./.test(text);
const approvalInner = text => /^│(.*)│$/.exec(text)?.[1].trim();
const patchApproval = text => {
  const words = text.replace(/['"\\]/g, "");
  return /\bgit\b.*\bapply\b|\b(?:g?patch|apply_patch)\b/.test(words);
};

// Keep the matched target, original action and any preview together for
// display and for the fresh read just before dispatch.
function toolApproval(kind, raw, pane) {
  if (pane?.kind !== kind || !approvalBinding(pane)) return;
  const rows = approvalRows(raw);
  if (!rows?.length) return;
  const lines = rows.map(r => r.text);
  let request;
  if (kind === "omp") request = ompApproval(lines, rows, pane.backend === "core" && !raw.includes("\x1b"));
  if (kind === "devin") request = devinApproval(lines, rows, pane.cwd);
  if (kind === "droid") request = droidApproval(lines, rows);
  if (kind === "opencode") request = openCodeApproval(lines, rows, pane.cwd);
  if (!request || clippedApproval(request.body) ||
      (pane.pendingCall && request.body !== pane.pendingCall.body)) return;
  // These applications repaint counters and spinners outside the menu.
  // Compare the complete menu including its SGR, plus the displayed body.
  let panel = rows;
  if (kind === "omp") panel = rows.slice(lines.findIndex(s => s.startsWith("╭─ Allow tool: ")), -2);
  if (kind === "opencode") panel = rows.slice(lines.indexOf("┃  △ Permission required")-1);
  request.frame = panel.map(r => r.raw);
  return request;
}

// Devin has no native tmux status hook. A matching dialog alone is
// insufficient. Confirm the live writer, session lock and pending call.
async function discoverDevin(p) {
  if (p?.backend !== "tmux" || p.command !== "devin" || p.kind !== "devin" ||
      !p.foreground || p.tmuxStatus !== "" || p.inMode !== "0" || !p.agent ||
      typeof devinPending !== "function") return;
  try {
    const rows = approvalRows(await readApprovalOutput(p));
    if (!rows?.length) return;
    const request = devinApproval(rows.map(r => r.text), rows, p.cwd);
    if (!request || clippedApproval(request.body)) return;
    const call = await devinPending(p);
    if (call?.body !== request.body || !/^[a-f0-9]{64}$/.test(call.binding)) return;
    p.pendingCall = call;
    p.status = "blocked";
  } catch {
    // No reader, unsupported OS, or an unbound session: terminal only.
  }
}

function ompApproval(lines, rows, plainCore) {
  // Oh My Pi binds Ctrl+Q to the single call, independently
  // of the current scope row. Never send Enter, which can accept a session.
  const i = lines.findIndex(s => /^╭─ Allow tool: /.test(s));
  if (i < 0 || lines[lines.length-1] !== "╰─" || !/^([⠁-⣿] .+ > | .+)/.test(lines[lines.length-2])) return;
  const box = lines.slice(i, -2);
  const tool = /^╭─ Allow tool: (bash|edit|read|write) ─+╮$/.exec(box[0])?.[1];
  if (!tool || (!plainCore && !rows[i].style("Allow tool: " + tool)?.bold) ||
      !/^╰─+╯$/.test(box[box.length-1]) || !/^├─+┤$/.test(box[box.length-3])) return;
  const footer = approvalInner(box[box.length-2]);
  const body = box.slice(1,-3).map(approvalInner);
  if (!body.length || body.some(s => !s)) return;
  const keys = "󰘴 󰌑/󰘴 Q approve · 󱊷 deny · 󰘴 O details";
  if (body.length === 1) {
    if (footer !== keys + " · type to steer instead") return;
  } else {
    const options = body.slice(1);
    if (!["↑/↓ choose · 󰌑 select · " + keys + " · type to deny and steer",
          "↑/↓ choose · ⏎ select · Ctrl+⏎/Ctrl+Q approve · ⎋ deny · Ctrl+O details · type to deny and steer"].includes(footer) ||
        options.filter(s => /^[❯] /.test(s)).length !== 1 ||
        !["Approve|Deny", "Approve|Approve " + tool + " for this session|Deny"]
          .includes(options.map(s => s.replace(/^[❯] /,"")).join("|"))) return;
  }
  const choices = [["ctrl+q", "仅允许这一次 · Ctrl+Q"], rejectOnce];
  if (tool === "bash") {
    const command = /^Command: (\S.*)$/.exec(body[0])?.[1];
    if (!command || patchApproval(command)) return;
    // Core's text-only screen must independently show the same command
    // above the card. Other tools already require a matching preview.
    if (plainCore && (approvalInner(lines[i-4]) !== "$ " + command || !/^╰─+╯$/.test(lines[i-3]))) return;
    return {title:"Oh My Pi · 执行命令", body:command, choices};
  }
  if (tool === "read") {
    const path = /^Path: (\S.*)$/.exec(body[0])?.[1];
    if (!path || lines[i-3] !== "⏳ Read " + path) return;
    return {title:"Oh My Pi · 读取文件", body:path, choices};
  }
  if (tool === "write") {
    const write = /^Path: (\S.+?) · Content: (\S.*)$/.exec(body[0]);
    if (!write || lines[i-5]?.replace(/ ─+╮$/, "") !== "╭─── Write: 🗒 " + write[1] ||
        approvalInner(lines[i-4]) !== "1 " + write[2] || !/^╰─+╯$/.test(lines[i-3])) return;
    return {title:"Oh My Pi · 写入文件", body:write[1] + "\n" + write[2], choices};
  }
  const file = /^File: (\S.*)$/.exec(body[0])?.[1];
  const start = lines.slice(0,i).map(s => /^╭─── Edit: /.test(s)).lastIndexOf(true);
  const preview = lines.slice(start+1,i-4).map(approvalInner);
  if (!file || start < 0 || !lines[start].replace(/ ─+╮$/, "").endsWith(" " + file) ||
      approvalInner(lines[i-4]) !== "(preview)" || !/^╰─+╯$/.test(lines[i-3]) ||
      !preview.some(s => /^[+-]\d+│/.test(s)) || !preview.every(s => /^[+-]?\d+│/.test(s))) return;
  return {title:"Oh My Pi · 编辑文件", body:[file, ...preview].join("\n"), choices};
}

function devinApproval(lines, rows, cwd) {
  const i = lines.map(s => /^[⏺●] /.test(s)).lastIndexOf(true);
  if (i < 0) return;
  const dialog = lines.slice(i);
  const first = dialog.findIndex(s => /^❭ Allow  /.test(s));
  if (first < 3 || dialog[first-1] || dialog.filter(s => s.startsWith("❭")).length !== 1 ||
      !rows[i+first].style("Allow")?.bold || !rows[i+first].style("❭")?.bold) return;
  const allow = dialog[first];
  const options = dialog.slice(first+1).join(" ").replace(/ +/g," ");
  const choices = [approveOnce, ["esc","取消 · Esc"]];
  if (dialog[0].slice(2) === "Running command") {
    const command = /^└ \$ (\S.*)$/.exec(dialog[1])?.[1];
    const scope = /^❭ Allow +← ◼◼◼◼ → Once +Exec\(([^()]+)\)$/.exec(allow)?.[1];
    if (first !== 3 || !command || !scope || command.split(" ")[0] !== scope || patchApproval(command) ||
        options !== "Bypass mode Deny ↑↓ select · ←→ 1-4 scope · e edit · ↵ confirm · esc cancel") return;
    return {title:"Devin · 执行命令", body:command, choices};
  }
  const file = /^[⏺●] Writing \.\/([^/]+)$/.exec(dialog[0])?.[1];
  const preview = dialog.slice(1,first-1);
  if (!file || file === "." || file === ".." || allow !== "❭ Allow  Write(" + cwd + ")" ||
      options !== "Accept edits mode Bypass mode Deny ↑↓ select · ↵ confirm · esc cancel" ||
      !preview.every((s,j) => s.startsWith((j === preview.length-1 ? "└ " : "│ ") + (j+1) + " + "))) return;
  return {title:"Devin · 写入文件", body:[cwd + "/" + file, ...preview].join("\n"), choices};
}

function droidApproval(lines, rows) {
  const box = lines.slice(-6);
  if (box.length !== 6 || !/^╭─+╮$/.test(box[0]) || !/^╰─+╯$/.test(box[4]) ||
      approvalInner(box[1]) !== "Yes, allow" || approvalInner(box[3]) !== "No, cancel") return;
  const modes = {
    low:"file edits and read-only commands", medium:"all commands that are reversible", high:"all commands"
  };
  const mode = Object.keys(modes).find(s => approvalInner(box[2]) ===
    "Yes, and always allow " + s + " impact commands (" + modes[s] + ")");
  if (!mode) return;
  const styles = box.slice(1,4).map((s,j) => rows[rows.length-5+j].style(approvalInner(s)));
  if (!styles.every(Boolean) || !styles[0].bold || styles[1].bold || styles[2].bold) return;
  const footer = box[5].replace(/ +/g," ");
  const hint = "↑↓ navigate Enter select Esc cancel ";
  const detail = "Alt/Option+E to inspect approval details";
  const choices = [approveOnce, rejectOnce];
  if (footer === hint + detail) {
    const command = /^↳ (\S.*)$/.exec(lines[lines.length-7])?.[1];
    if (!command || patchApproval(command) || lines[lines.length-8] !== "Command to approve · " + mode + " risk") return;
    return {title:"Droid · 执行命令", body:lines[lines.length-8] + "\n" + command, choices};
  }
  if (mode !== "low" || footer !== hint + "Ctrl+O expand diff " + detail || lines[lines.length-7] ||
      !/^╰─+╯$/.test(lines[lines.length-8])) return;
  const i = lines.slice(0,-8).map(s => /^╭─+╮$/.test(s)).lastIndexOf(true);
  const header = /^Create (\S.*): \(\+(\d+) added\)$/.exec(lines[i-2]);
  const changes = lines.slice(i+1,-8).map(approvalInner);
  if (!header || header[1].startsWith("/") || header[1].split("/").includes("..") || lines[i-1] || !changes.length || changes.length !== Number(header[2]) ||
      !changes.every((s,j) => s?.startsWith(j+1 + "   "))) return;
  return {title:"Droid · 创建文件", body:[lines[i-2], ...changes].join("\n"), choices};
}

function openCodeApproval(lines, rows, cwd) {
  const i = lines.indexOf("┃  △ Permission required");
  if (i < 1 || lines[i-1] !== "┃" || !lines.slice(i).every(s => s.startsWith("┃"))) return;
  const j = lines.findIndex((s,n) => n > i && /^┃ +Allow once /.test(s));
  if (j < 0) return;
  const labels = /^┃ +Allow once {2,}(Always allow|Allow always) {2,}Reject(?: {2,}ctrl\+f fullscreen +⇆ select +enter confirm)?$/.exec(lines[j]);
  if (!labels) return;
  const tail = lines.slice(j+1);
  if (!lines[j].endsWith("enter confirm")) {
    if (tail.shift() !== "┃" || !/^┃ +ctrl\+f fullscreen +⇆ select +enter confirm$/.test(tail.shift())) return;
  }
  if (tail.length !== 1) return;
  const side = tail[0] !== "┃";
  let end = j;
  if (side && /^┃ +• OpenCode \d+\.\d+\.\d+$/.test(tail[0])) {
    // A sidebar can wrap the working directory below the request.
    let path = "";
    while (end > i + 1 && /^┃ {8,}\S/.test(lines[end-1]) && path !== cwd)
      path = lines[--end].slice(1).trim() + path;
    if (path !== cwd) return;
  } else if (side && (!/^┃ {8,}\//.test(tail[0]) || tail[0].slice(1).trim() !== cwd || clippedApproval(cwd))) return;
  const [once, always, reject] = ["Allow once", labels[1], "Reject"].map(s => rows[j].style(s));
  // The selected background must match the permission bar's accent.
  // OpenCode 2.5 may use the same foreground for all three options.
  const accent = rows[j].style("┃")?.fg;
  if (!accent || !once?.bg || !always?.bg || !reject?.bg || once.bg === reject.bg || always.bg === accent) return;
  const choices = [];
  if (once.bg === accent && always.bg === reject.bg && always.fg === reject.fg) choices.push(approveOnce);
  else if (reject.bg !== accent || always.bg !== once.bg || always.fg !== once.fg) return;

  const body = lines.slice(i+1, end).map(s => s.slice(1).trim());
  if (body.pop() !== "") return;
  while (body.length && body[body.length-1] === "") body.pop();
  // Esc on a subagent opens a feedback field. Offer rejection only when
  // this session's live tool row names the very same target as the panel.
  const context = lines.slice(0,i-1);
  if (context.some(s => /\bsubagents?\b/i.test(s))) return;
  let title, target, active;
  if (body.length === 2 && !body[0] && /^\$ \S/.test(body[1])) {
    target = body[1].slice(2);
    if (patchApproval(target)) return;
    title = "执行命令";
    active = "┃  ⠸ " + target;
  } else if (body[0]?.startsWith("→ Read ")) {
    const split = body.indexOf("");
    if (split < 1 || split === body.length-1 || body.slice(split+1).some(s => !s)) return;
    target = body.slice(0,split).join("").slice(7);
    if (!target || /\s/.test(target) || body.slice(split+1).join("") !== "Path: " + target) return;
    title = "读取文件";
    active = "⠸ Read " + target;
  } else if (/^→ Edit \S/.test(body[0]) && !body[1] && body.length > 2 &&
             body.slice(2).every((s,n) => s.startsWith(n+1 + " + "))) {
    const file = body[0].slice(7);
    target = [file, ...body.slice(2)].join("\n");
    title = "编辑文件";
    active = "← Write " + file;
  } else return;
  const calls = context.map(s => side ? s.split(/ {8,}/)[0] : s)
    .filter(s => /^(?:┃ +)?[⠁-⣿] |^← Write /.test(s)).map(s => s.replace(/[⠁-⣿]/,"⠸"));
  if (calls.filter(s => s === active).length === 1) {
    if (calls.length === 1) choices.push(rejectOnce);
  } else {
    // A wrapped Read can include a line range in the activity indicator.
    // Both copies of the path in the panel must match it in full.
    if (calls.length !== 1 || !active.startsWith("⠸ Read ")) return;
    const progress = context.slice(context.findIndex(s => /^[⠁-⣿] Read /.test(s))).join("")
      .replace(/^[⠁-⣿]/,"⠸").replace(/:\d+-\d+$/, "");
    if (progress !== active) return;
  }
  if (choices.length) return {title:"OpenCode · " + title, body:target, choices};
}

// Pi asks before it loads a project's .pi resources, before it reports a
// session. Options have no digits: move the → marker, then press Enter.
const piTrustNote = "This allows pi to load .pi settings and resources, install missing project packages, and execute project extensions.";
const piParent = /^Trust parent folder \(/;
const piParentEnd = /(?:\)|\.\.\.|…)$/;
const piTrustLabel = label =>
  label === "Trust" ? "信任" :
  label === "Trust (this session only)" ? "仅本次会话信任" :
  label === "Do not trust" ? "不信任" :
  label === "Do not trust (this session only)" ? "本次会话不信任" :
  piParent.test(label) && piParentEnd.test(label) ? "信任上级文件夹" : "";
function piTrust(raw) {
  const rows = approvalRows(raw);
  if (!rows?.length) return;
  const lines = rows.map(r => r.text);
  const rule = s => s.length >= 10 && /^─+$/.test(s);
  const bottom = lines.length - 1;
  const top = lines.slice(0, bottom).map(rule).lastIndexOf(true);
  if (!rule(lines[bottom]) || top < 0) return;
  const blocks = [];
  let block = [];
  for (const s of lines.slice(top + 1, bottom)) {
    if (s) block.push(s);
    else if (block.length) { blocks.push(block); block = []; }
  }
  if (block.length) blocks.push(block);
  if (blocks.length !== 4 || blocks[0][0] !== "Trust project folder?" || blocks[0].length < 2) return;
  // A long path wraps wherever the row ends.
  const path = blocks[0].slice(1).join("");
  const hint = blocks[3].join(" ");
  if (blocks[1].join(" ") !== piTrustNote || !hint.startsWith("↑↓ navigate") ||
      !hint.includes("enter select") || !hint.includes("cancel")) return;
  const options = [];
  for (const s of blocks[2]) {
    const focused = s === "→" || s.startsWith("→ ");
    const text = focused ? s.slice(1).trim() : s;
    if (!text) return;
    const last = options[options.length - 1];
    if (focused || piTrustLabel(text) || piParent.test(text)) options.push({ label: text, focused });
    else if (last && piParent.test(last.label) && !piParentEnd.test(last.label)) last.label += text;
    else return;
  }
  const labels = options.map(o => o.label);
  if (options.some(o => !piTrustLabel(o.label)) || new Set(labels).size !== labels.length ||
      !labels.includes("Trust") || !labels.includes("Do not trust") ||
      options.filter(o => o.focused).length !== 1) return;
  return {
    path, options, focus: options.findIndex(o => o.focused),
    // Moving the marker must not look like a different prompt.
    fingerprint: JSON.stringify([path, labels]),
  };
}
function piTrustKeys(dialog, index) {
  if (!dialog?.options[index]) return;
  const step = index - dialog.focus;
  return [...Array(Math.abs(step)).fill(step < 0 ? "up" : "down"), "enter"];
}
