"use strict";
const pluginInstall = "plugin install ZingerLittleBee/Heeler --ref plugin --yes";
const pluginEnable = "plugin enable heeler";
const pluginPair = "plugin action invoke heeler.pair";
const helperDirectory =
  'case "$(uname -s)" in Darwin) base="$HOME/Library/Application Support";; *) base="$XDG_DATA_HOME"; case "$base" in /*) ;; *) base="$HOME/.local/share";; esac;; esac; helper="$base/heeler/host-helper"; ';
function setupGuide() {
  let steps = [
    ["Herdr TUI · 安装或更新", "herdr " + pluginInstall],
    ["插件停用时 · 启用", "herdr " + pluginEnable],
    ["在电脑上显示配对码", "herdr " + pluginPair],
    ["无 Herdr TUI · 独立配对", "npx -y heeler-pair@latest"],
  ];
  sheet(
    "电脑端设置",
    "<p>在自己的 Mac 或 Linux 电脑上开启 SSH。先准备 Node.js 20 及以上版本。使用 Herdr TUI 时，先在电脑上启动 Herdr 0.7.5 或更新版本。</p>" +
      steps
        .map(
          ([t, cmd]) =>
            "<h3>" +
            esc(t) +
            "</h3>" +
            card(
              btn(
                '<code class="grow selectable">' + esc(cmd) + "</code>" + icon("copy"),
                async () => {
                  await call("copy", { text: cmd });
                  toast("已复制命令");
                },
                "cell",
                "复制" + t,
              ),
            ),
        )
        .join("") +
      '<p class="muted">以上命令需要在电脑上运行。仅扫描自己生成的配对码。已手动连接的主机可在主机详情中检查插件。</p>' +
      btn("导入配对码", pairSheet, "primary"),
  );
}
// Mirror AgentUsageHost.chosen for connected servers: prefer the first fresh
// report in discovery order and never sum two views of one host's usage.
const usageBackends = ["Herdr TUI", "Herdr Core", "Tmux"];
const usageReads = new WeakMap();
function invalidateUsage(h) {
  h.report = null;
  h.reportReadAt = 0;
  h.usageSource = "";
  h.usageRefreshing = false;
  h.usageIncomplete = [];
  usageReads.delete(h);
}
const pluginOperations = new Set();
const bundledPluginVersion = "0.13.0";
const pluginEndpoint = (h) =>
  JSON.stringify([h.id, h.user, h.addr, h.port, h.fp, h.socket, h.herdr, h.coreSession, h.jump]);
function helperTarget(h, backend) {
  if (backend === "Herdr Core") {
    const name = coreSession(h);
    if (/\p{Cc}/u.test(name)) throw Error("Herdr Core 会话名无效");
    return { dir: "sessions/" + name, option: "--session", name };
  }
  if (backend === "Tmux") return { dir: "tmux/default", option: "--tmux", name: "default" };
  throw Error("需要 Herdr Core 或 tmux");
}
async function helperUsage(
  h,
  tz,
  backend = h.backends?.includes("Herdr Core") ? "Herdr Core" : "Tmux",
  details = false,
) {
  const { dir, option, name } = helperTarget(h, backend);
  const cmd =
    helperDirectory +
    'runtime="$helper"/' +
    quote(dir) +
    "/runtime-node; " +
    'test -f "$helper/app/main.js" || { echo "未安装 Host Helper" >&2; exit 1; }; ' +
    'test -f "$helper/app/usage-query.js" || { echo "请更新 Host Helper" >&2; exit 1; }; ' +
    'test -r "$runtime" || { echo "未找到该服务的 Helper 运行记录" >&2; exit 1; }; ' +
    'node=$(cat "$runtime"); case "$node" in /*) ;; *) echo "无效的 Helper 运行路径" >&2; exit 1;; esac; ' +
    'test -f "$node" && test -x "$node" || { echo "Helper 记录的 Node.js 已失效" >&2; exit 1; }; ' +
    '"$node" "$helper/app/usage-query.js" --tz ' +
    quote(tz) +
    " " +
    option +
    "=" +
    quote(name);
  const data = JSON.parse(await exec(h, "/bin/sh -c " + quote(cmd)));
  if (!Array.isArray(data?.programs))
    throw Error(data?.runtime === "missing" ? "请检查 Host Helper 运行记录" : "Host Helper 尚未生成报告");
  return details ? data : data.programs;
}
async function backendUsage(h, tuiReader) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const sources = [...new Set(h.backends?.length ? h.backends : ["Herdr TUI"])].filter((s) =>
    usageBackends.includes(s),
  );
  if (!sources.length) throw Error("未检测到可提供用量的服务");
  const endpoint = pluginEndpoint(h),
    ticket = {};
  usageReads.set(h, ticket);
  function check() {
    if (
      h.online === false ||
      (typeof hosts !== "undefined" && !hosts.includes(h)) ||
      pluginEndpoint(h) !== endpoint ||
      usageReads.get(h) !== ticket
    )
      throw Error("主机连接或用量请求已改变，请重新读取");
  }
  const errors = [];
  let selected;
  for (const source of sources) {
    check();
    try {
      const response =
        source === "Herdr TUI" ? await tuiReader(h, true) : await helperUsage(h, tz, source, true);
      const data = Array.isArray(response) ? { programs: response } : response;
      if ((data?.version != null && data.version !== 1) || !Array.isArray(data?.programs))
        throw Error("报告格式不支持");
      if (typeof validateUsage === "function") validateUsage(data.programs);
      // Official workers can return an otherwise valid envelope when reading
      // one or more transcripts failed. Never count those failures as zero.
      const failed = data.programs.filter(p => p.tokenUsage?.state === "error").map(p => p.program);
      if (failed.length && failed.length === data.programs.length)
        throw Error("所有程序的用量读取失败");
      const refreshing = data.refreshing === true;
      const rank = (failed.length ? 0 : 2) + (refreshing ? 0 : 1);
      if (!selected || rank > selected.rank)
        selected = { programs: data.programs, source, refreshing, failed, rank };
      if (rank === 3) break;
    } catch (e) {
      errors.push(source + " · " + String(e.message).slice(0, 180));
    }
  }
  check();
  if (!selected) throw Error(errors.join("；"));
  h.usageSource = selected.source;
  h.usageRefreshing = selected.refreshing;
  h.usageIncomplete = selected.failed;
  return selected.programs;
}

// Source and manifest rules follow HeelerPluginInstallation.isReplaceableByInstall.
function pluginVersion(raw) {
  if (typeof raw !== "string") return null;
  const v = raw.split(/[-+]/, 1)[0];
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(v)) return null;
  const parts = v.split(".").map(Number);
  if (!parts.every(Number.isSafeInteger)) return null;
  if (parts.length === 2) parts.push(0);
  return parts;
}
function pluginUpdate(found) {
  if (!found) return { install: true };
  const source = found.source;
  if (source?.kind === "local") return { notice: "本地链接，请在电脑上更新源目录。" };
  if (
    source?.kind !== "github" ||
    typeof source.owner !== "string" ||
    typeof source.repo !== "string" ||
    String(source.owner + "/" + source.repo).toLowerCase() !== "zingerlittlebee/heeler"
  )
    return { notice: "无法确认是官方仓库安装，请在电脑上检查插件来源。" };
  const v = pluginVersion(found.version);
  if (!v || pluginManifestWarning(found)) return { notice: "插件清单或版本不明，请先在电脑上检查。" };
  return { install: pluginCompare(v, pluginVersion(bundledPluginVersion)) < 0 };
}
const legacyPluginID = "herdr-mobile.pairing";
const pluginCleanup = "plugin uninstall " + legacyPluginID;
function guardPluginHost(h, endpoint) {
  if (
    h.online === false ||
    h.demo ||
    !h.backends?.includes("Herdr TUI") ||
    (typeof hosts !== "undefined" && !hosts.includes(h)) ||
    pluginEndpoint(h) !== endpoint
  )
    throw Error("主机已改变，请重新检查");
}
function pluginCompare(v, target) {
  const i = target.findIndex((part, i) => v[i] !== part);
  return i < 0 ? 0 : v[i] - target[i];
}
function pluginManifestWarning(entry) {
  return (
    entry?.warnings != null &&
    (!Array.isArray(entry.warnings) ||
      entry.warnings.some((w) => typeof w !== "string" || w.startsWith("manifest unavailable")))
  );
}
async function pluginEntries(h) {
  const { plugins } = await rpc(h, "plugin.list");
  if (!Array.isArray(plugins) || plugins.some((p) => typeof p?.plugin_id !== "string"))
    throw Error("Herdr 插件列表格式异常");
  function read(id) {
    const list = plugins.filter((p) => p.plugin_id === id);
    const p = list[0];
    if (
      list.length > 1 ||
      (p && typeof p.enabled !== "boolean") ||
      (p?.version != null && typeof p.version !== "string")
    )
      throw Error("无法确认插件状态，请在电脑上检查");
    return p;
  }
  const found = read("heeler"),
    old = read(legacyPluginID);
  return { found, legacy: old?.enabled === true ? old : undefined, legacyInstalled: !!old };
}
function pluginIdentity(p) {
  return (
    p && [
      p.plugin_id,
      p.version,
      p.plugin_root,
      p.source?.kind,
      p.source?.owner,
      p.source?.repo,
      pluginManifestWarning(p),
    ]
  );
}
function pluginState({ found, legacy }) {
  return JSON.stringify([pluginIdentity(found), found?.enabled, pluginIdentity(legacy)]);
}

// The app's target version need not be published yet. Read the same Git branch
// Herdr installs before replacing an existing copy and refuse a downgrade.
async function publishedPluginVersion(h) {
  const check = [
    "export GIT_TERMINAL_PROMPT=0",
    "d=$(mktemp -d) || exit 1",
    "trap 'rm -rf -- \"$d\"' EXIT",
    'git init -q --bare "$d" && git -C "$d" -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=20 fetch -q --depth=1 https://github.com/ZingerLittleBee/Heeler.git plugin && git -C "$d" show FETCH_HEAD:herdr-plugin.toml',
  ].join("; ");
  let manifest;
  try {
    manifest = await exec(h, "/bin/sh -c " + quote(check));
  } catch {
    throw Error("无法读取官方插件版本，请检查电脑上的 Git 和 GitHub 连接。未执行更新。");
  }
  for (const line of manifest.split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) break;
    const match = /^\s*version\s*=\s*"([^"]+)"\s*(?:#.*)?$/.exec(line);
    if (match && pluginVersion(match[1])) return match[1];
  }
  throw Error("无法确认官方插件版本。未执行更新。");
}

// The pairing CLI can return while the action is still running. Never invoke
// it twice. Correlate by log_id, ignoring even newer logs from other actions.
async function pairOutcome(h, output, guard) {
  let log;
  try {
    const response = JSON.parse(output);
    log = (response.result || response).log;
  } catch {}
  const requested = "已请求配对，请在电脑上确认";
  for (const delay of [0, 150, 350, 800, 1200]) {
    if (delay) {
      if (typeof setTimeout !== "undefined") await new Promise((resolve) => setTimeout(resolve, delay));
      guard();
      let logs;
      try {
        ({ logs } = await rpc(h, "plugin.log.list", { plugin_id: "heeler", limit: 20 }));
      } catch {
        return requested;
      }
      guard();
      const match =
        Array.isArray(logs) && logs.find((l) => l?.log_id === log.log_id && l.plugin_id === "heeler");
      if (match) log = match;
    }
    if (!log || (log.plugin_id && log.plugin_id !== "heeler")) return requested;
    if (log.status === "failed" || (log.exit_code != null && log.exit_code !== 0)) {
      let reason = log.error || log.stderr || "";
      try {
        const err = JSON.parse(log.stderr).error;
        reason = [err.code, err.message].filter(Boolean).join(" · ");
      } catch {}
      throw Error(
        (/no active workspace/i.test(reason)
          ? "请先在电脑的 Herdr TUI 打开工作区，再请求配对。"
          : "配对窗口打开失败。") +
          "\n" +
          String(reason).slice(0, 500),
      );
    }
    if (log.status === "succeeded") return "请在电脑上查看配对窗口";
    if (!log.log_id || log.status !== "running") break;
  }
  return requested;
}

// AgentRowLayout.Lenient bounds all rows before the console selects its first
// two. AgentCardView draws status in the ring and only applies dim to text.
const sidebarFields = new Map([
  ["workspace", "group"], ["agent", "kind"], ["tab", "tab"], ["pane", "pane"],
  ["terminal_title", "terminal_title"], ["terminal_title_stripped", "terminal_title_stripped"],
  ["backend", "backend"], ["directory", "cwd"], ["path", "path"], ["status", "status"],
]);
const sidebarField = token => sidebarFields.get(token) ?? token;
function pluginSidebar(raw) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {}
  if (data?.v !== 1) throw Error("无法读取 sidebar.json v1，请检查插件版本或重启 Herdr 会话。");
  if (data.diagnostics != null && (!Array.isArray(data.diagnostics) || data.diagnostics.length))
    throw Error("插件未能读取 Herdr 配置。请先在电脑上检查 config.toml。");
  const agents = data.sidebar?.agents,
    byAgent = agents?.rows_by_agent ?? {},
    rowGap = agents?.row_gap ?? 0;
  const skipped = new Set();
  const invalid = () => {
    throw Error("插件的侧栏字段格式无效");
  };
  if (!Number.isInteger(rowGap) || rowGap < 0 || rowGap > 65535 ||
      !["spaces", "workspaces", "priority"].includes(data.agent_panel_sort ?? "spaces") ||
      typeof byAgent !== "object" || Array.isArray(byAgent)) invalid();
  function decodeRows(rows, importing) {
    if (!Array.isArray(rows) || rows.length > 16) invalid();
    const result = [[], []];
    rows.forEach((row, i) => {
      if (!Array.isArray(row) || row.length > 16) invalid();
      for (const item of row) {
        const token = item?.token;
        if (typeof token !== "string" ||
            (item.fg != null && typeof item.fg !== "string") ||
            (item.dim != null && typeof item.dim !== "boolean") ||
            (item.bold != null && typeof item.bold !== "boolean")) invalid();
        if (!importing || i >= 2 || token === "state_icon" || token === "state_text") continue;
        const label = token.startsWith("label:") && token.slice(6).trim() &&
          !/[=\p{Cc}\p{Cf}]/u.test(token) && new TextEncoder().encode(token.slice(6)).length <= 64;
        if (!sidebarFields.has(token) && !/^\$[A-Za-z0-9_-]{1,32}$/.test(token) && !label) {
          skipped.add(token.slice(0, 64));
          continue;
        }
        const field = { token };
        if (/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(item.fg)) field.fg = item.fg;
        if (item.bold != null) field.bold = item.bold;
        if (item.dim != null) field.dim = item.dim;
        result[i].push(field);
      }
    });
    return result;
  }
  for (const rows of Object.values(byAgent)) decodeRows(rows, false);
  if (agents?.trailing != null) decodeRows(agents.trailing, false);
  // Missing rows must not clear the user's choices during a manual import.
  const rows = decodeRows(agents?.rows, true);
  const fields = [...new Set(rows.flat().map(item => sidebarField(item.token)))];
  return { fields, rows, rowGap, skipped: [...skipped], overrides: Object.keys(byAgent).length };
}
async function readPluginFields(h) {
  const endpoint = pluginEndpoint(h);
  const check = () => guardPluginHost(h, endpoint);
  check();
  const { found } = await pluginEntries(h);
  check();
  if (found?.enabled !== true) throw Error("请先安装并启用 Heeler 插件。");
  const v = pluginVersion(found.version);
  if (pluginManifestWarning(found) || !v || pluginCompare(v, [0, 4, 0]) < 0)
    throw Error("同步需要 Heeler 插件 0.4.0 以上版本，请检查插件清单。");
  const script =
    "config=$(" +
    herdr(h) +
    "plugin config-dir heeler) || exit 1; " +
    'case "$config" in /*) ;; *) echo "无法读取插件配置目录" >&2; exit 1;; esac; ' +
    'file="$config/sidebar.json"; if [ ! -f "$file" ] || [ -L "$file" ]; then echo "尚未生成 sidebar.json，请重启 Herdr 会话后再试。" >&2; exit 1; fi; ' +
    'head -c 524289 "$file"';
  const raw = await exec(h, "/bin/sh -c " + quote(script));
  check();
  if (new TextEncoder().encode(raw).length > 524288) throw Error("侧栏文件过大，无法同步");
  return pluginSidebar(raw);
}
async function syncPluginFields(h, onDone) {
  const endpoint = pluginEndpoint(h), key = fieldKey(h);
  const before = localStorage.getItem(key), current = agentLayout(h);
  const check = () => {
    guardPluginHost(h, endpoint);
    if (localStorage.getItem(key) !== before) throw Error("字段已改变，请重新同步");
  };
  sheet("从插件同步", "<p>正在读取 " + esc(h.name) + " 的侧栏字段…</p>");
  const panel = $(".sheet");
  try {
    const { rows, rowGap, skipped, overrides } = await readPluginFields(h);
    if (!panel.isConnected) return;
    check();
    const local = current.defaults ? ["host", "diff"] : current.local;
    const next = { v: 1, local, rows, rowGap, hidden: [] };
    const describe = (title, layout) =>
      '<div class="cell"><span class="grow">' + title +
      '<small class="sidebarDescription">' + esc(describeAgentRows(layout)) + "</small></span></div>";
    const sample = h.items?.find(p => p.agent && p.backend === "herdr");
    sheet(
      "从插件同步",
      "<h3>" + esc(h.name) + "</h3>" +
        card(describe("当前字段", current) + describe("同步后", next)) +
        (sample ? '<div class="sidebarSample card">' + mark(sample) + sidebarText(sample, next) + "</div>" : "") +
        "<p>导入默认布局的前两行、弱化效果和条目间距。保留右侧和本机设置的补充字段。状态由图标外圈表示。</p>" +
        '<p class="muted">不应用插件配色、粗体、排序' +
        (overrides ? "、各 Agent 的独立布局" : "") +
        (skipped.length ? "、" + esc(skipped.join("、")) : "") + "。</p>" +
        (JSON.stringify(current) === JSON.stringify(next)
          ? "<p>字段已一致。</p>"
          : btn(
              "应用到此主机",
              () => {
                check();
                localStorage.setItem(key, JSON.stringify(next));
                dismiss();
                toast("已同步列表字段");
                onDone?.();
              },
              "primary",
            )) +
        btn("取消", dismiss, "plain"),
    );
  } catch (e) {
    if (panel.isConnected)
      sheet(
        "无法同步",
        "<p>" + esc(e.message) + "</p>" + btn("重新读取", () => syncPluginFields(h, onDone), "primary"),
      );
  }
}
async function inspectPlugin(h) {
  const helpers = [...new Set(h.backends || [])].filter((s) => s === "Herdr Core" || s === "Tmux");
  const runtime = helpers
    .map((s) => {
      const t = helperTarget(h, s);
      return (
        'runtime="$helper"/' +
        quote(t.dir) +
        "/runtime-node; " +
        'if [ ! -f "$helper/app/main.js" ]; then echo absent; elif [ ! -f "$helper/app/usage-query.js" ]; then echo outdated; ' +
        'elif [ ! -r "$runtime" ]; then echo missing; else node=$(cat "$runtime"); case "$node" in /*) if test -f "$node" && test -x "$node"; then echo ready; else echo invalid; fi;; *) echo invalid;; esac; fi; '
      );
    })
    .join("");
  const probe =
    helperDirectory +
    'node --version 2>/dev/null || echo "-"; if command -v npm >/dev/null 2>&1; then echo npm; else echo no-npm; fi; ' +
    runtime +
    'if test -f "$helper/app/version.json"; then cat "$helper/app/version.json"; fi';
  const raw = await exec(h, "/bin/sh -c " + quote(probe));
  const [node, ...version] = raw.trim().split(/\r?\n/);
  const npm = version[0] === "npm";
  if (npm || version[0] === "no-npm") version.shift();
  const helperStates = helpers.map((source) => ({ source, state: version.shift() }));
  let helper;
  try {
    helper = JSON.parse(version.join("\n")).version;
  } catch {}
  let found,
    legacy,
    error = "";
  if (h.backends?.includes("Herdr TUI")) {
    try {
      ({ found, legacy } = await pluginEntries(h));
    } catch (e) {
      error = e.message || "无法查询 Herdr 插件";
    }
  } else error = h.detected?.includes("Herdr TUI")
    ? "已检测到 Herdr TUI，请在主机详情中打开该服务后重新检查。"
    : "未检测到运行中的 Herdr TUI";
  return { found, legacy, error, node, npm, helper, helperStates };
}
function pluginActions(info) {
  const { error, found, legacy, node, npm } = info;
  if (error || (found && typeof found.enabled !== "boolean")) return [];
  const actions = [],
    active = found?.enabled === true;
  const install = pluginUpdate(found).install && npm && Number(node?.match(/^v(\d+)\./)?.[1]) >= 20;
  if (install && !legacy)
    actions.push({
      name: found ? (active ? "更新插件" : "更新并启用插件") : "安装插件",
      install: true,
      enable: !!found && !active,
    });
  if (found && !active && !legacy && !pluginManifestWarning(found))
    actions.push({ name: "启用插件", enable: true });
  if (active && !pluginManifestWarning(found)) {
    if (legacy && pluginVersion(found.version)) actions.push({ name: "移除旧版插件", cleanup: true });
    actions.push({ name: "在电脑上显示配对码", pair: true });
  }
  return actions.map((a) => ({ ...a, state: pluginState(info) }));
}
function verifyInstalled(next) {
  if (!next) throw Error("没有找到已安装的 Heeler 插件");
  const update = pluginUpdate(next);
  if (update.notice) throw Error(update.notice);
  if (update.install) throw Error("插件仍低于 " + bundledPluginVersion + "，请重新检查");
}
function verifyPluginChange(chosen, initial, state) {
  const next = state.found;
  if (next?.enabled !== true) throw Error("未确认插件已启用，请重新检查");
  if (chosen.install) verifyInstalled(next);
  else if (JSON.stringify(pluginIdentity(next)) !== JSON.stringify(pluginIdentity(initial.found)))
    throw Error("插件已改变，请重新检查");
  if (chosen.cleanup && state.legacyInstalled) throw Error("旧版插件仍在安装列表中，请重新检查");
  if (state.legacy) throw Error("旧版插件仍在运行，请重新检查");
}
async function runPluginAction(h, endpoint, action) {
  const id = h.id;
  if (pluginOperations.has(id)) throw Error("此主机已有插件操作正在执行");
  pluginOperations.add(id);
  const guard = () => guardPluginHost(h, endpoint);
  const read = async () => {
    guard();
    const state = await pluginEntries(h);
    guard();
    return state;
  };
  let changed = false;
  try {
    guard();
    const details = await inspectPlugin(h);
    guard();
    const chosen = pluginActions(details).find((a) => a.name === action.name && a.state === action.state);
    if (!chosen) throw Error(details.error || "插件状态已改变，请重新检查");
    if (chosen.pair) {
      const output = await exec(h, herdr(h) + pluginPair);
      guard();
      return await pairOutcome(h, output, guard);
    }
    if (chosen.install && details.found) {
      const published = await publishedPluginVersion(h);
      guard();
      if (pluginCompare(pluginVersion(published), pluginVersion(details.found.version)) < 0)
        throw Error("已安装 " + details.found.version + " 高于官方发布的 " + published + "，已取消更新。");
      if (pluginState(await read()) !== chosen.state) throw Error("插件状态已改变，请重新检查");
    }
    guard();
    changed = true;
    try {
      if (chosen.install) {
        await exec(h, herdr(h) + pluginInstall);
        if (chosen.enable) {
          const state = await read();
          verifyInstalled(state.found);
          if (state.legacy) throw Error("发现旧版插件，未继续启用。");
        }
      }
      if (chosen.enable) {
        guard();
        await rpc(h, "plugin.enable", { plugin_id: "heeler" });
      }
      if (chosen.cleanup) await exec(h, herdr(h) + pluginCleanup);
    } catch (stepError) {
      // A reply may have been lost after the host committed the change.
      // Only read back the registry. Never retry a write or run a later step.
      try {
        verifyPluginChange(chosen, details, await read());
      } catch {
        throw stepError;
      }
      return "已重新检查并确认插件状态";
    }
    verifyPluginChange(chosen, details, await read());
    return chosen.cleanup ? "已移除旧版插件" : "插件已启用";
  } finally {
    if (changed) invalidateUsage(h);
    pluginOperations.delete(id);
  }
}
async function pluginSheet(h, newlyEnabled = false) {
  sheet("电脑端插件", "<p>正在检查 " + esc(h.name) + "…</p>");
  const panel = $(".sheet"),
    endpoint = pluginEndpoint(h);
  let details;
  try {
    details = await inspectPlugin(h);
  } catch (e) {
    if (panel.isConnected)
      sheet("检查失败", "<p>" + esc(e.message) + "</p>" + btn("重新检查", () => pluginSheet(h), "primary"));
    return;
  }
  if (!panel.isConnected) return;
  if (h.online === false || pluginEndpoint(h) !== endpoint || !hosts.includes(h)) {
    sheet("检查失败", "<p>主机已改变，请重新连接并检查。</p>");
    return;
  }
  const { found, legacy, error, node, npm, helper, helperStates } = details;
  const row = (label, value) =>
    '<div class="cell"><b class="grow">' +
    esc(label) +
    '</b><span class="sub">' +
    esc(value) +
    "</span></div>";
  const action = (a) =>
    cell(a.cleanup ? "trash-2" : "play", a.name, () => {
      const commands = [
        a.install && pluginInstall,
        a.enable && pluginEnable,
        a.cleanup && pluginCleanup,
        a.pair && pluginPair,
      ]
        .filter(Boolean)
        .map((c) => herdr(h) + c);
      question(
        a.name + "？",
        h.name +
          " · " +
          h.user +
          "@" +
          h.addr +
          "\n" +
          (a.install ? "从 GitHub 下载官方插件，并在该主机执行 npm ci。\n" : "") +
          (a.cleanup ? "将从此 Herdr 会话卸载旧版 herdr-mobile.pairing，保留已启用的 heeler。\n" : "") +
          commands.join("\n"),
        "在主机上执行",
        async () => {
          sheet(
            "电脑端插件",
            "<p>" + esc(h.name) + " · 正在执行…</p><small>关闭页面不会中断远端操作。</small>",
          );
          const job = $(".sheet");
          try {
            const outcome = await runPluginAction(h, endpoint, a);
            if (job.isConnected) {
              toast(outcome);
              await pluginSheet(h, a.install || a.enable);
            }
          } catch (e) {
            if (job.isConnected)
              sheet(
                "命令未确认完成",
                '<p class="selectable">' +
                  esc(e.message) +
                  "</p>" +
                  btn("重新检查", () => pluginSheet(h), "primary"),
              );
          }
        },
      );
    });
  const update = pluginUpdate(found);
  const hint =
    error ||
    (legacy
      ? found?.enabled === true
        ? "新旧插件同时启用，可能重复发送通知。确认新版正常后可移除旧版。"
        : "旧版 herdr-mobile.pairing 正在运行。请先在电脑上检查并卸载旧版，再安装或启用 Heeler。"
      : update.notice ||
        (update.install && (!npm || !(Number(node.match(/^v(\d+)/)?.[1]) >= 20))
          ? "安装需要在 SSH 环境中找到 Node.js 20+ 和 npm。"
          : ""));
  const stateNames = {
    absent: "未安装",
    outdated: "需更新",
    missing: "缺少运行记录",
    invalid: "Node 路径已失效",
    ready: "已找到运行记录",
  };
  const actions = pluginOperations.has(h.id) ? [] : pluginActions(details);
  const version = !pluginManifestWarning(found) && pluginVersion(found?.version);
  const sync =
    !error &&
    found?.enabled === true &&
    version &&
    pluginCompare(version, [0, 4, 0]) >= 0 &&
    !pluginOperations.has(h.id);
  const older = version && pluginCompare(version, pluginVersion(bundledPluginVersion)) < 0;
  sheet(
    "电脑端插件",
    "<h3>" +
      esc(h.name) +
      " · Herdr TUI</h3>" +
      card(
        row("Node.js", node === "-" ? "未找到" : node) +
          row("npm", npm ? "已找到" : "未找到") +
          row(
            "Heeler",
            error
              ? "无法查询"
              : found
                ? (found.version || "未知版本") + " · " + (found.enabled ? "已启用" : "已停用")
                : "未安装",
          ) +
          (legacy ? row(legacyPluginID, (legacy.version || "未知版本") + " · 已启用") : "") +
          (older ? row("建议版本", bundledPluginVersion) : ""),
      ) +
      (hint ? '<p class="muted">' + esc(hint) + "</p>" : "") +
      (newlyEnabled
        ? "<p>如果暂时无法同步字段或读取用量，请在电脑上重启 Herdr 会话，让插件完成初始化。</p>"
        : "") +
      (version && pluginCompare(version, [0, 7, 0]) < 0
        ? "<small>读取用量需要插件 0.7.0 以上版本。</small>"
        : "") +
      (actions.length || sync
        ? card(
            actions.map(action).join("") +
              (sync ? cell("refresh-cw", "从插件同步列表字段", () => syncPluginFields(h)) : ""),
          )
        : "") +
      (pluginOperations.has(h.id) ? "<p>此主机的插件操作正在执行。</p>" : "") +
      "<h3>Host Helper</h3>" +
      card(
        row("版本", helper || "未检测到") +
          helperStates.map(({ source, state }) => row(source, stateNames[state] || "无法查询")).join("") +
          (h.usageSource ? row("上次用量来源", h.usageSource + (h.usageRefreshing ? " · 刷新中" : "")) : ""),
      ) +
      "<small>Herdr Core 和 tmux 通过已配置的 Host Helper 读取用量。多个服务共存时只计算一次。运行记录不能证明进程仍在运行。</small>" +
      card(
        cell("refresh-cw", "重新检查", () => pluginSheet(h)) + cell("book-open", "电脑端设置", setupGuide),
      ),
  );
}
