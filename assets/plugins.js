"use strict";
const pluginInstall = "plugin install ZingerLittleBee/Heeler --ref plugin --yes";
const pluginEnable = "plugin enable heeler";
const pluginPair = "plugin action invoke heeler.pair";
const helperDirectory =
  'case "$(uname -s)" in Darwin) base="$HOME/Library/Application Support";; *) base="$XDG_DATA_HOME"; case "$base" in /*) ;; *) base="$HOME/.local/share";; esac;; esac; helper="$base/heeler/host-helper"; ';
function setupGuide() {
  let steps = [
    ["Herdr TUI · 安装或更新", "herdr " + pluginInstall],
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
const pluginOperations = new Set();
const bundledPluginVersion = "0.13.0";
const pluginEndpoint = (h) =>
  JSON.stringify([h.id, h.user, h.addr, h.port, h.fp, h.socket, h.herdr, h.coreSession]);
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
      const reading = { programs: data.programs, source, refreshing: data.refreshing === true };
      if (!selected || !reading.refreshing) selected = reading;
      if (!selected.refreshing) break;
    } catch (e) {
      errors.push(source + " · " + String(e.message).slice(0, 180));
    }
  }
  check();
  if (!selected) throw Error(errors.join("；"));
  h.usageSource = selected.source;
  h.usageRefreshing = selected.refreshing;
  return selected.programs;
}

// Source and manifest rules follow HeelerPluginInstallation.isReplaceableByInstall.
function pluginVersion(raw) {
  const v = String(raw || "").split(/[-+]/, 1)[0];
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
    String(source.owner + "/" + source.repo).toLowerCase() !== "zingerlittlebee/heeler"
  )
    return { notice: "无法确认是官方仓库安装，请在电脑上检查插件来源。" };
  const v = pluginVersion(found.version);
  if (
    !v ||
    (found.warnings != null &&
      (!Array.isArray(found.warnings) ||
        found.warnings.some((w) => String(w).startsWith("manifest unavailable"))))
  )
    return { notice: "插件清单或版本不明，请先在电脑上检查。" };
  const target = pluginVersion(bundledPluginVersion);
  const first = target.findIndex((part, i) => v[i] !== part);
  return { install: first >= 0 && v[first] < target[first] };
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
  const [node, ...version] = raw.trim().split("\n");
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
      const { plugins } = await rpc(h, "plugin.list");
      found = plugins.find((p) => p.plugin_id === "heeler");
      legacy = plugins.find((p) => p.plugin_id === "herdr-mobile.pairing" && p.enabled !== false);
    } catch (e) {
      error = e.message || "无法查询 Herdr 插件";
    }
  } else error = "未检测到运行中的 Herdr TUI";
  return { found, legacy, error, node, npm, helper, helperStates };
}
function pluginActions(info) {
  const { error, found, legacy, node, npm } = info;
  if (error) return [];
  const actions = [],
    active = found && found.enabled !== false;
  const install = pluginUpdate(found).install && npm && Number(node.match(/^v(\d+)/)?.[1]) >= 20;
  if (install && !legacy)
    actions.push({
      name: found ? (active ? "更新插件" : "更新并启用插件") : "安装插件",
      install: true,
      enable: !!found && !active,
    });
  if (found && !active && !legacy) actions.push({ name: "启用插件", enable: true });
  if (active) actions.push({ name: "在电脑上显示配对码", pair: true });
  return actions;
}
async function runPluginAction(h, endpoint, action) {
  if (pluginOperations.has(h.id)) throw Error("此主机已有插件操作正在执行");
  pluginOperations.add(h.id);
  const guard = () => {
    if (
      h.online === false ||
      (typeof hosts !== "undefined" && !hosts.includes(h)) ||
      pluginEndpoint(h) !== endpoint
    )
      throw Error("主机已改变，请重新检查");
  };
  try {
    guard();
    const details = await inspectPlugin(h);
    guard();
    const chosen = pluginActions(details).find((a) => a.name === action.name);
    if (!chosen) throw Error("插件状态已改变，请重新检查");
    if (chosen.install) await exec(h, herdr(h) + pluginInstall);
    if (chosen.enable) {
      guard();
      await rpc(h, "plugin.enable", { plugin_id: "heeler" });
    }
    if (chosen.pair) {
      await exec(h, herdr(h) + pluginPair);
      return;
    }
    guard();
    const installed = await rpc(h, "plugin.list");
    const next = installed.plugins.find((p) => p.plugin_id === "heeler");
    if (!next || next.enabled === false) throw Error("未确认插件已启用，请重新检查");
    if (chosen.install) {
      const update = pluginUpdate(next);
      if (update.notice) throw Error(update.notice);
      if (update.install) throw Error("插件仍低于 " + bundledPluginVersion + "，请重新检查");
    }
  } finally {
    if (!action.pair) {
      h.report = null;
      h.usageSource = "";
      h.usageRefreshing = false;
      usageReads.delete(h);
    }
    pluginOperations.delete(h.id);
  }
}
async function pluginSheet(h) {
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
  const { found, legacy, error, node, npm, helper, helperStates } = details;
  const row = (label, value) =>
    '<div class="cell"><b class="grow">' +
    esc(label) +
    '</b><span class="sub">' +
    esc(value) +
    "</span></div>";
  const action = (a) =>
    cell("play", a.name, () => {
      const commands = [a.install && pluginInstall, a.enable && pluginEnable, a.pair && pluginPair]
        .filter(Boolean)
        .map((c) => (h.herdr || "herdr") + " " + c);
      question(
        a.name + "？",
        h.name +
          " · " +
          h.user +
          "@" +
          h.addr +
          "\n" +
          (a.install ? "从 GitHub 下载官方插件，并在该主机执行 npm ci。\n" : "") +
          commands.join("\n"),
        "在主机上执行",
        async () => {
          sheet(
            "电脑端插件",
            "<p>" + esc(h.name) + " · 正在执行…</p><small>关闭页面不会中断远端操作。</small>",
          );
          const job = $(".sheet");
          try {
            await runPluginAction(h, endpoint, a);
            if (job.isConnected) {
              toast(a.pair ? "请在电脑上查看二维码" : "插件已启用");
              await pluginSheet(h);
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
      ? "检测到已启用的旧版 herdr-mobile.pairing，请先在电脑上检查，避免重复运行。"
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
  sheet(
    "电脑端插件",
    "<h3>Herdr TUI</h3>" +
      card(
        row("Node.js", node === "-" ? "未找到" : node) +
          row("npm", npm ? "已找到" : "未找到") +
          row(
            "Heeler",
            error
              ? "无法查询"
              : found
                ? (found.version || "未知版本") + " · " + (found.enabled === false ? "已停用" : "已启用")
                : "未安装",
          ),
      ) +
      (hint ? '<p class="muted">' + esc(hint) + "</p>" : "") +
      (actions.length ? card(actions.map(action).join("")) : "") +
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
