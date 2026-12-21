"use strict";

// Small, monochrome symbols for the settings rows. Paths fit a 26 pt box.
const settingSymbols = {
  fields:
    '<rect x="1.2" y="4" width="21.6" height="16" rx="2.1"/><path d="M5 7.6h.1M5 10.6h.1M5 13.6h.1M5 16.5h.1M8 7.6h11M8 10.6h6M8 13.6h11M8 16.5h6" stroke-width="1.2"/>',
  accounts:
    '<path d="M7 1.6h10M5 4.5h14"/><rect x="2.5" y="7.5" width="19" height="15" rx="2.5"/><g fill="currentColor" stroke="none"><circle cx="12" cy="13" r="3.2"/><path d="M6 22C6 16 18 16 18 22Z"/></g>',
  notices:
    '<path d="M12 2v1M11 3C7 4 6 7 6 11c0 3-3 4-3 6v1h18v-1c0-2-3-3-3-6v-1M9 19a3 3 0 0 0 6 0"/><circle cx="17.5" cy="5.5" r="3.2" fill="currentColor" stroke="none"/>',
  paint:
    '<path d="M18 18c3 4-3 4-6 4C5 22 1 18 1 13 1 7 6 4 13 4c7 0 10 3 10 6 0 4-8 3-5 8Z"/><g fill="currentColor" stroke="none"><circle cx="5.5" cy="13" r="1.6"/><circle cx="9" cy="9.5" r="1.6"/><circle cx="13.5" cy="8.2" r="1.6"/><circle cx="18" cy="9" r="1.6"/></g><circle cx="12" cy="16" r="2.2"/>',
  globe:
    '<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="5" ry="10"/><path d="M12 2v20M2 12h20M4 6Q12 9 20 6M4 18Q12 15 20 18"/>',
  voice:
    '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M7 22h10"/>',
  usage:
    '<path d="M2 21h20"/><g stroke="none" fill="currentColor"><rect x="2" y="8" width="4" height="11" rx=".7"/><rect x="7.3" y="3" width="4" height="16" rx=".7"/><rect x="12.6" y="5" width="4" height="14" rx=".7"/><rect x="18" y="10" width="4" height="9" rx=".7"/></g>',
  github:
    '<path d="M10 3v18m0-12q0 7 7 9" stroke-width="2"/><path d="M7.5 6 10 2l2.5 4Z" fill="currentColor"/>',
  key: '<circle cx="12" cy="7" r="5"/><path d="M12 12v10m0-5h4m-4 4h3M12 6h.1"/>',
  outside: '<path d="M5 19 19 5M5 5h14v14"/>',
  picker: '<path d="m5 8 7-7 7 7M5 16l7 7 7-7"/>',
};
function settingIcon(key) {
  return settingSymbols[key]
    ? '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none">' +
        settingSymbols[key] +
        "</svg>"
    : icon(key);
}
const settingGroup = (rows, title = "", note = "", cls = "") =>
  '<section class="sGroup ' +
  cls +
  '">' +
  (title ? "<h2>" + esc(title) + "</h2>" : "") +
  '<div class="sCard">' +
  rows +
  "</div>" +
  (note ? '<p class="sNote">' + esc(note) + "</p>" : "") +
  "</section>";
function settingRow(label, fn, { symbol, value, prefix, indicator = "chevron-right", on } = {}) {
  const toggle = on !== undefined;
  const contents =
    (symbol ? '<span class="sSymbol">' + settingIcon(symbol) + "</span>" : prefix || "") +
    '<span class="sLabel">' +
    esc(label) +
    "</span>" +
    (value ? '<span class="sValue">' + esc(value) + "</span>" : "") +
    (toggle
      ? '<span class="sSwitch"></span>'
      : fn && indicator
        ? '<span class="sArrow sIndicator-' + indicator + '">' + settingIcon(indicator) + "</span>"
        : "");
  if (!fn) return '<div class="sRow">' + contents + "</div>";
  return (
    '<button class="sRow" aria-label="' +
    esc(label) +
    '" ' +
    act(fn) +
    (toggle ? ' role="switch" aria-checked="' + on + '"' : "") +
    ">" +
    contents +
    "</button>"
  );
}
function settingsBack() {
  const bar = main.querySelector(".sTop");
  if (!bar?.returnToParent) return false;
  bar.returnToParent();
  return true;
}
function settingsPage(title, body, parent = settings, large = false) {
  dismiss();
  main.className = "sPage";
  mount(
    main,
    '<div class="sTop">' +
      ib("chevron-left", settingsBack, "返回", "round") +
      (large ? "" : "<h1>" + esc(title) + "</h1>") +
      "</div>" +
      (large ? "<h1>" + esc(title) + "</h1>" : "") +
      body,
  );
  main.querySelector(".sTop").returnToParent = parent;
  main.scrollTop = 0;
}
function settingsHome() {
  return (
    '<div class="sRoot">' +
    settingGroup(
      settingRow("Agent 列表字段", fieldHosts, { symbol: "fields" }) +
        settingRow("Agent 与账户", agentAccounts, { symbol: "accounts" }) +
        settingRow("通知", notificationSettings, { symbol: "notices" }) +
        settingRow("外观", appearanceSettings, { symbol: "paint" }) +
        settingRow("语言", () => (window.Android ? call("language") : toast("此版本提供简体中文界面")), {
          symbol: "globe",
          value: "简体中文",
          indicator: "outside",
        }) +
        settingRow("语音输入", voiceSettings, {
          symbol: "voice",
          value: localStorage.voiceInput === "1" ? "系统" : "关闭",
        }),
    ) +
    settingGroup(
      settingRow("用量", usageSettings, {
        symbol: "usage",
        value: localStorage.usageTab === "off" ? "关闭" : "开启",
      }),
    ) +
    settingGroup(
      settingRow("GitHub", () => toggleTab("githubTab"), {
        symbol: "github",
        on: localStorage.githubTab === "on",
      }),
      "",
      "显示主机上的 gh 命令读取到的 Pull Request 和 Issue。关闭后将隐藏“GitHub”标签页，并移除保存在此设备上的列表。",
    ) +
    settingGroup(
      settingRow("连接路线", routeSettings, { symbol: "wifi" }) +
        settingRow("SSH 身份", deviceKeySettings, { symbol: "key" }),
      "连接",
    ) +
    settingGroup(
      settingRow("常用片段", () => snippets(), { symbol: "book-open" }) +
        settingRow(
          demo ? "退出演示" : "试用演示",
          async () => {
            dismiss();
            if (demo) return boot();
            await Promise.all(hosts.map((h) => call("disconnect", { id: h.id })));
            startDemo();
          },
          { symbol: "play" },
        ),
    ) +
    settingGroup(
      settingRow("版本", null, { symbol: "circle-help", value: "0.2.16" }) +
        settingRow("电脑端设置", setupGuide, { symbol: "book-open" }) +
        settingRow(
          "Heeler · GitHub",
          () => call("link", { url: "https://github.com/ZingerLittleBee/Heeler" }),
          { symbol: "star", indicator: "outside" },
        ) +
        settingRow(
          "开源许可",
          async () => sheet("开源许可", "<pre>" + esc(await call("licenses")) + "</pre>"),
          { symbol: "file-code" },
        ),
      "关于",
      "Heeler for Android · 非官方移植版",
    ) +
    "</div>"
  );
}

const agentFieldLabels = {
  host: "主机",
  diff: "代码增删",
  group: "工作区",
  cwd: "工作目录",
  kind: "Agent 类型",
  status: "状态",
  backend: "服务器",
};
const fieldKey = (h) => "agentFields." + h.id;
const sidebarLabels = {
  ...agentFieldLabels, kind: "Agent 名称", pane: "窗格标题", tab: "标签页",
  terminal_title: "终端标题", terminal_title_stripped: "精简终端标题", path: "目录路径",
};
const sidebarLabel = key => sidebarLabels[key] ?? key;
const rowFieldKeys = layout =>
  [...new Set(layout.rows.flat().map(({ token }) => sidebarField(token)))];
function agentLayout(h) {
  try {
    const saved = JSON.parse(localStorage[fieldKey(h)] || "null");
    const localFields = values => Object.keys(agentFieldLabels).filter(key => values.includes(key));
    if (Array.isArray(saved)) return { local: localFields(saved) };
    if (saved?.v === 1 && Array.isArray(saved.local) && Array.isArray(saved.hidden)) {
      // Reuse the wire limits when restoring a saved layout. No remote text
      // values are persisted, only field names, emphasis and spacing.
      const { rows, rowGap, fields } = pluginSidebar(JSON.stringify({
        v: 1, sidebar: { agents: { rows: saved.rows, row_gap: saved.rowGap } },
      }));
      return { v: 1, local: localFields(saved.local), rows, rowGap,
        hidden: fields.filter(key => saved.hidden.includes(key)) };
    }
  } catch {
    /* A malformed preference should never hide the list. */
  }
  // iOS follows the Herdr plugin, whose default rows are workspace · tab, then agent.
  if (h.backends?.includes("Herdr TUI"))
    return { v: 1, local: ["host", "diff"], rows: [[{ token: "workspace" }, { token: "tab" }], [{ token: "agent" }]],
      rowGap: 0, hidden: [], defaults: true };
  const local = ["host", "diff", "group", "cwd"];
  if (h.items?.some(p => p.agent && p.kind === "pi")) local.push("kind");
  return { local, defaults: true };
}
function layoutFields(layout) {
  if (!layout.rows) return layout.local;
  const selected = new Set([...layout.local, ...rowFieldKeys(layout)]);
  return [...new Set([...Object.keys(agentFieldLabels), ...selected])]
    .filter(key => selected.has(key) && !layout.hidden.includes(key));
}
function agentFields(h) {
  return layoutFields(agentLayout(h));
}
function describeAgentRows(layout) {
  const enabled = layoutFields(layout);
  if (!layout.rows) return ["名称", ...enabled.map(k => agentFieldLabels[k])].join(" · ");
  const rows = layout.rows.map((row, i) => {
    const names = row.filter(item => enabled.includes(sidebarField(item.token)))
      .map(item => sidebarLabel(sidebarField(item.token)) + (item.dim ? "（弱化）" : ""));
    const right = ["host", "diff"][i];
    if (enabled.includes(right)) names.push(agentFieldLabels[right] + "（右）");
    return "第 " + (i + 1) + " 行　" + (names.join(" · ") || "空");
  });
  const extra = supplementalFields(layout).map(k => agentFieldLabels[k]);
  if (extra.length) rows.push("第 3 行　" + extra.join(" · "));
  if (layout.rowGap) rows.push("条目间距 +" + Math.min(layout.rowGap, 3) * 8);
  return rows.join("\n");
}
function supplementalFields(layout) {
  const imported = rowFieldKeys(layout);
  return layout.local.filter(k => !["host", "diff"].includes(k) && !imported.includes(k));
}
function fieldHosts() {
  settingsPage(
    "Agent 列表字段",
    '<p class="sIntro">每台主机各自决定控制台中其 Agent 行显示的字段。打开主机即可更改。</p>' +
      (hosts.length
        ? hosts
            .map((h) =>
              settingGroup(
                settingRow(h.name, () => editAgentFields(h)),
                "",
                "",
                "sHost",
              ),
            )
            .join("")
        : empty("server", "暂无主机", "添加主机后即可编辑列表字段。")),
    settings,
    true,
  );
}
function editAgentFields(h) {
  const layout = agentLayout(h), selected = layoutFields(layout);
  const imported = layout.rows ? rowFieldKeys(layout) : [];
  const options = { ...agentFieldLabels };
  for (const field of imported) options[field] = sidebarLabel(field);
  const draw = () => {
    const y = main.scrollTop;
    editAgentFields(h);
    main.scrollTop = y;
  };
  settingsPage(
    h.name,
    (layout.rows ? settingGroup(
      '<div class="sidebarDescription">' + esc(describeAgentRows(layout)) + '</div>', "列表布局",
    ) : "") +
    settingGroup(
      Object.entries(options)
        .map(([key, label]) =>
          settingRow(
            label,
            () => {
              const toggle = values => values.includes(key) ? values.filter(f => f !== key) : [...values, key];
              const next = imported.includes(key)
                ? { ...layout, hidden: toggle(layout.hidden) }
                : { ...layout, local: toggle(layout.local) };
              localStorage[fieldKey(h)] = JSON.stringify(layout.rows ? next : next.local);
              draw();
            },
            { on: selected.includes(key) },
          ),
        )
        .join(""),
      "显示字段",
      layout.rows
        ? "导入的字段按原顺序显示，其他所选字段放在第三行。没有可显示的内容时会显示 Agent 名称。"
        : "名称始终显示。更改会立即保存在本机，适用于此主机的所有 Agent。",
    ) +
      settingGroup(
        (h.online && !h.demo && h.backends?.includes("Herdr TUI")
          ? settingRow("从 Heeler 插件导入", () => syncPluginFields(h, draw), { symbol: "blocks" })
          : "") +
        settingRow(
          "恢复默认",
          () => {
            localStorage.removeItem(fieldKey(h));
            draw();
          },
          { symbol: "rotate-ccw" },
        ) +
          (hosts.length > 1
            ? settingRow(
                "应用到所有主机",
                () =>
                  question("应用到所有主机？", "将用当前选择替换其他主机的显示字段。", "应用", () => {
                    const saved = JSON.stringify(layout.rows ? layout : selected);
                    hosts.forEach((host) => (localStorage[fieldKey(host)] = saved));
                    toast("已应用到所有主机");
                  }),
                { symbol: "copy" },
              )
            : ""),
      ),
    fieldHosts,
    true,
  );
}
function settingsHost(h, parent) {
  const top = main.scrollTop;
  hostInfo(h, () => {
    parent();
    main.scrollTop = top;
  });
}
function agentAccounts() {
  settingsPage(
    "Agent 与账户",
    hosts
      .map((h) => {
        const items = (h.online ? h.items || [] : []).filter((p) => p.agent);
        return settingGroup(
          settingRow(h.user || h.name, () => settingsHost(h, agentAccounts), { symbol: "accounts", value: h.addr }) +
            items.map((p) => settingRow(p.name, () => openPane(p), { value: p.kind })).join(""),
          h.name,
          !h.online ? "主机未连接" : !items.length ? "此主机没有运行中的 Agent。" : "",
        );
      })
      .join("") +
      '<p class="sNote">这里显示连接主机的 SSH 账户和正在运行的 Agent。模型服务账户由主机上的命令行工具管理。</p>',
  );
}
let requestingNotifications = false;
const pushBusy = new Set();
const pushLabels = { off:"关闭", paused:"已暂停", denied:"未授权", starting:"连接中…",
  retrying:"重连中…", online:"已连接", stopped:"启动失败" };
function pushState(h) {
  return window.Android?.pushState?.(h.id) || "off";
}
function pushSnapshot() {
  if (demo || !window.Android?.pushState) return [];
  return hosts.map(h => [h.id, h.name || h.addr, pushState(h), pushBusy.has(h.id), Android.pushGap?.(h.id) || ""]);
}
function pushRows(snapshot) {
  if (!snapshot.length) return "";
  return settingGroup(snapshot.map(([id, name, state, busy, receipt], index) => {
    const h = hosts[index];
    const row = settingRow(name, () => managePush(h), {
      value: busy ? "处理中…" : pushLabels[state], symbol:"notices",
    });
    if (!receipt) return row;
    const count = receipt.split(":")[0];
    return row + settingRow(count + " 条通知未能补发", () => question("通知有缺失",
      name + " 有 " + count + " 条较早的通知已超出主机保留范围，无法补发。请查看 Agent 当前状态。",
      "我知道了", async () => {
        if (demo || !hosts.includes(h)) return;
        const ok = await call("pushAcknowledge", { id, receipt });
        if (!ok) toast("通知记录已更新，请重新查看");
        if (main.querySelector(".sTop h1")?.textContent === "通知") notificationSettings();
      }), {symbol: "circle-help"});
  }).join(""), "后台推送",
    "按主机订阅 Herdr TUI。退到后台后，通过 SSH 接收等待回应、完成和错误通知。保持连接会增加耗电，断网时可延迟送达。");
}
async function changePush(h, operation) {
  if (pushBusy.has(h.id) || !hosts.includes(h) || demo || h.removing) return;
  pushBusy.add(h.id);
  const onPage = () => main.querySelector(".sTop h1")?.textContent === "通知";
  if (onPage()) notificationSettings();
  try {
    if (operation === "pushSubscribe") {
      if (!h.online || !hostServices(h).on.has("Herdr TUI") || !h.backends?.includes("Herdr TUI"))
        throw Error("请先连接主机并开启 Herdr TUI");
      if (requestingNotifications) return;
      requestingNotifications = true;
      try {
        if (await call("permission") !== true || !Android.notificationsAllowed(false))
          throw Error("请在 Android 系统设置中允许 Agent 通知");
      } finally { requestingNotifications = false; }
      if (!onPage() || demo || !hosts.includes(h) || !h.online || h.removing ||
          !hostServices(h).on.has("Herdr TUI")) return;
    }
    await call(operation, {id:h.id});
    toast(operation === "pushSubscribe" ? "订阅已保存，正在连接" :
      operation === "pushPause" ? "本机已暂停" : "已移除本机订阅");
  } finally {
    pushBusy.delete(h.id);
    if (onPage()) notificationSettings();
  }
}
function managePush(h) {
  if (pushBusy.has(h.id) || demo || !hosts.includes(h)) return;
  const state = pushState(h);
  const enable = () => question("开启后台推送？",
    "将在“" + (h.name || h.addr) + "”安装独立的 Herdr 事件插件。主机需有 Node.js 20 或更高版本。插件保留最近 128 条状态事件，不记录命令和对话。手机会显示常驻 SSH 通知。强行停止应用或系统限制后台运行时，提醒可能延迟。",
    "开启并订阅", () => changePush(h, "pushSubscribe"));
  if (state === "off") return enable();
  const pause = state !== "paused" ? cell("unplug","暂停接收", () => changePush(h,"pushPause")) : "";
  const start = ["paused","stopped","denied","retrying"].includes(state) ?
    cell("power",state === "paused" ? "恢复订阅" : "重新连接",enable) : "";
  sheet(h.name || h.addr,
    '<p class="sNote">Herdr TUI · ' + esc(pushLabels[state]) + '</p>' +
    card(start + pause + cell("trash-2", "移除订阅", () => question("移除订阅？",
      "将停止接收这台主机的推送，并从主机移除本机的订阅。其他设备不受影响。", "移除",
      () => changePush(h, "pushUnsubscribe")))));
}
let pushStatusTimer;
function notificationSettings() {
  clearTimeout(pushStatusTimer);
  const snapshot = pushSnapshot();
  const subscriptions = pushRows(snapshot);
  const allowed = key => window.Android?.notificationsAllowed?.(key === "agentStatus") ?? true;
  const row = (title, key) => {
    const on = localStorage[key] === "1" && allowed(key);
    return settingRow(title, async () => {
      if (requestingNotifications) return;
      if (!on && window.Android) {
        requestingNotifications = true;
        try {
          if ((await call("permission")) !== true || !allowed(key)) {
            toast("通知权限或对应类别已关闭，请在系统设置中允许");
            return;
          }
        } finally {
          requestingNotifications = false;
        }
      }
      localStorage[key] = on ? "0" : "1";
      if (key === "agentStatus") updateAgentStatus(true);
      if (main.querySelector(".sTop h1")?.textContent === "通知") notificationSettings();
    }, { on });
  };
  settingsPage(
    "通知",
    settingGroup(
      row("运行时状态通知", "notify") + row("状态摘要", "agentStatus") +
        (window.Android && (!allowed("notify") || !allowed("agentStatus"))
          ? settingRow("系统通知设置", () => call("notificationSettings"), { indicator: "outside" })
          : ""),
      "Agent 状态",
      "运行时状态通知仅在前台检测。状态摘要停止更新 90 秒后消失。接收提醒需要系统通知权限。",
    ) + subscriptions,
  );
  if (subscriptions) {
    const page = main.querySelector(".sTop");
    const refreshState = () => {
      if (!page?.isConnected) return;
      if (!document.hidden && !overlay.childElementCount && JSON.stringify(snapshot) !== JSON.stringify(pushSnapshot())) {
        const y = main.scrollTop;
        notificationSettings();
        main.scrollTop = y;
      } else pushStatusTimer = setTimeout(refreshState, 2500);
    };
    pushStatusTimer = setTimeout(refreshState, 2500);
  }
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !requestingNotifications && !overlay.childElementCount &&
      main.querySelector(".sTop h1")?.textContent === "通知") notificationSettings();
});
const voiceNote =
  "点击麦克风后，会调用 Android 系统语音服务。服务提供方可能在线处理音频。识别结果只填入草稿，由你确认发送。";
function voiceSettings() {
  settingsPage(
    "语音输入",
    settingGroup(
      settingRow(
        "系统语音识别",
        () => {
          localStorage.voiceInput = localStorage.voiceInput === "1" ? "0" : "1";
          voiceSettings();
        },
        { on: localStorage.voiceInput === "1" },
      ),
      "语音服务",
      voiceNote,
    ),
  );
}
function voiceConsent() {
  if (localStorage.voiceInput === "1") return true;
  return new Promise((resolve) => {
    sheet(
      "开启语音输入？",
      "<p>" +
        esc(voiceNote) +
        "</p>" +
        btn(
          "开启并继续",
          () => {
            localStorage.voiceInput = "1";
            resolve(true);
            dismiss();
          },
          "primary",
        ) +
        btn("取消", dismiss, "plain"),
    );
    // Back, outside tap and the close button all cancel without leaving the microphone disabled.
    const closed = new MutationObserver(() => {
      closed.disconnect();
      resolve(false);
    });
    closed.observe(overlay, { childList: true });
  });
}
function usageSettings() {
  settingsPage(
    "用量",
    settingGroup(
      settingRow("显示用量标签", () => toggleTab("usageTab"), { on: localStorage.usageTab !== "off" }),
      "用量",
      "开启后，可在“用量”标签页查看主机报告的 Token 数、预估费用和用量限制。",
    ) +
      settingGroup(
        settingRow("添加到桌面", async () => {
          if (!window.Android || !await call("pinUsageWidget"))
            toast("请长按手机桌面，在小组件中选择 Heeler 用量");
        }, {symbol: "usage"}),
        "用量小组件",
        "打开用量页并选择一台主机，可更新它的费用和用量。多台主机汇总时不会覆盖小组件。演示数据不会写入桌面。关闭用量标签会清空小组件。",
      ) +
      settingGroup(
        hosts
          .map((h) =>
            settingRow(h.name, () => settingsHost(h, usageSettings), {
              symbol: "server",
              value: h.online ? "已连接" : "未连接",
            }),
          )
          .join(""),
        "主机",
      ),
  );
}
function routeSettings() {
  settingsPage(
    "连接路线",
    settingGroup(
      hosts
        .map((h) =>
          settingRow(h.name, () => settingsHost(h, routeSettings), {
            symbol: "wifi",
            value: h.jump ? hosts.find((other) => other.id === h.jump)?.name || "跳板机" : "直连",
          }),
        )
        .join(""),
      "主机",
      "打开主机详情即可查看连接状态和修改 SSH 跳板机。",
    ),
  );
}
function deviceKeySettings() {
  settingsPage(
    "SSH 身份",
    settingGroup(
      '<div class="sText selectable">' +
        esc(pub || "请退出演示后查看") +
        "</div>" +
        (pub
          ? settingRow(
              "复制公钥",
              async () => {
                await call("copy", { text: pub });
                toast("已复制");
              },
              { symbol: "copy" },
            )
          : ""),
      "SSH 设备公钥",
    ),
  );
}

// The WebView's MediaQueryList can reflect a fixed Activity theme. Prefer the
// device configuration when the native bridge supplies it.
const systemLight = matchMedia("(prefers-color-scheme: light)");
function initializeAppearance() {
  // Older builds stored just the active palette. themeLight alone was written
  // on every launch, so its presence doesn't imply a manual mode selection.
  const legacy = localStorage.theme;
  if (Object.prototype.hasOwnProperty.call(themes, legacy)) {
    const light = localStorage.themeLight === "1";
    if (!localStorage.lightPalette && !localStorage.darkPalette)
      localStorage[light ? "lightPalette" : "darkPalette"] = legacy;
    if (!localStorage.colorMode) localStorage.colorMode = light ? "light" : "dark";
    localStorage.removeItem("theme");
  }
  updateColorMode();
  systemLight.addEventListener("change", systemAppearanceChanged);
}
function colorMode() {
  return ["light", "dark"].includes(localStorage.colorMode) ? localStorage.colorMode : "auto";
}
function lightSlot(mode = colorMode()) {
  return mode === "auto" ? (window.Android?.systemLight?.() ?? systemLight.matches) : mode === "light";
}
function syncSystemBars() {
  if (!window.Android?.systemBars) return;
  const color = main.classList.contains("detail")
    ? theme().background
    : getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  window.Android.systemBars(color.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3"));
}
function updateColorMode() {
  localStorage.themeLight = lightSlot() ? "1" : "0";
  // A dark palette may occupy the light slot. Follow the palette's actual
  // brightness for chrome and controls, as in iOS chromeColorScheme(for:).
  const palette = theme();
  const [r, g, b] = palette.background.slice(1).match(/../g).map((hex) => parseInt(hex, 16));
  document.documentElement.classList.toggle("sLight", .299 * r + .587 * g + .114 * b >= 128);
  if (current) applyTheme();
  else syncSystemBars();
  if (terminal) terminal.options.theme = palette;
}
function systemAppearanceChanged() {
  if (colorMode() === "auto") updateColorMode();
  const preview = $("#theme-light");
  if (preview?.value === "auto") preview.oninput();
}
function swatch(name, light) {
  const t = theme(name, light);
  return (
    '<span class="sSwatch" aria-hidden="true" style="background:' +
    t.background +
    ";color:" +
    t.foreground +
    ";--swatch-blue:" +
    t.blue +
    ";--swatch-green:" +
    t.green +
    '"><i></i></span>'
  );
}
function palettePicker(light) {
  const selected = appearanceTheme(light);
  const choices = Object.keys(themes)
    .map((name) =>
      settingRow(
        name,
        () => {
          localStorage[light ? "lightPalette" : "darkPalette"] = name;
          updateColorMode();
          appearanceSettings();
        },
        { prefix: swatch(name, light), indicator: name === selected ? "check" : "" },
      ),
    )
    .join("");
  settingsPage(
    light ? "浅色模式" : "深色模式",
    settingGroup(choices, "主题", "", "sThemes"),
    appearanceSettings,
  );
  const active = main.querySelector(".sThemes .sArrow");
  if (active?.getBoundingClientRect().bottom > innerHeight - 112) active.scrollIntoView({ block: "center" });
}
function settingsPicker(label, title, options, value, apply, display = options[value]) {
  return settingRow(
    label,
    () =>
      sheet(
        title,
        settingGroup(
          Object.entries(options)
            .map(([key, text]) =>
              settingRow(
                text,
                () => {
                  apply(key);
                  refreshAppearance();
                },
                { indicator: key === value ? "check" : "" },
              ),
            )
            .join(""),
        ),
      ),
    { value: display, indicator: "picker" },
  );
}
function refreshAppearance() {
  const y = main.scrollTop;
  appearanceSettings();
  main.scrollTop = y;
}
function sizeStepper(scope, value, min, max, display, change) {
  function step(amount) {
    const n = Math.min(max, Math.max(min, value + amount));
    if (n === value) return;
    change(n);
    refreshAppearance();
  }
  return (
    '<div class="sRow"><span class="sLabel">文字大小</span><span class="sValue">' +
    display +
    " pt</span>" +
    '<span class="sStep">' +
    btn("−", () => step(-1), value <= min ? "sLimit" : "", "减小" + scope + "字号") +
    btn("+", () => step(1), value >= max ? "sLimit" : "", "增大" + scope + "字号") +
    "</span></div>"
  );
}
function appearanceSettings() {
  const faceLabels = Object.fromEntries(fontFaces.map((f) => [f, f === "monospace" ? "系统等宽" : f]));
  const chatLabels = Object.fromEntries(Object.entries(chatFamilies).map(([key, [name]]) => [key, name]));
  const offset = chatSizeOffset(localStorage.chatOffset);
  const size = terminalPointSize();
  settingsPage(
    "外观",
    settingGroup(
      settingsPicker(
        "模式",
        "模式",
        { auto: "跟随系统", light: "浅色", dark: "深色" },
        colorMode(),
        (key) => {
          localStorage.colorMode = key;
          updateColorMode();
        },
        colorMode() === "auto" ? "系统" : undefined,
      ) +
        [true, false]
          .map((light) => {
            const name = appearanceTheme(light);
            return settingRow(light ? "浅色模式" : "深色模式", () => palettePicker(light), {
              value: name === "Default" ? "默认" : name,
              prefix: swatch(name, light),
            });
          })
          .join(""),
      "主题",
      "",
      "sThemes",
    ) +
      settingGroup(
        settingsPicker("字体", "终端字体", faceLabels, face(), (value) => (localStorage.face = value)) +
          sizeStepper("终端", size, 4, 32, size, (n) => (localStorage.size = n)),
        "终端",
        "在终端中双指缩放也会改变文字大小，并保持该设置。",
      ) +
      settingGroup(
        settingsPicker(
          "字体",
          "对话字体",
          chatLabels,
          chatFace(),
          (value) => (localStorage.chatFace = value),
        ) +
          sizeStepper(
            "对话",
            offset,
            -3,
            3,
            chatPointSizes[offset + 3],
            (n) => (localStorage.chatOffset = n),
          ) +
          '<div class="sText sSample">Agent 在此处的回复效果与在对话中相同。</div>' +
          settingRow("折叠已结束的轮次", () => {
            const position = main.scrollTop;
            localStorage.foldFinishedTurns = foldFinishedTurns() ? "0" : "1";
            appearanceSettings();
            main.scrollTop = position;
          }, { on: foldFinishedTurns() }),
        "对话",
        "代码保持等宽字体。已结束轮次的中间回复折叠在最终回答上方，轻点即可展开。正在运行的轮次保持展开。",
      ) +
      settingGroup(
        settingRow(
          "恢复默认外观",
          () =>
            question("恢复默认外观？", "将重置主题、字体和字号。", "恢复默认", () => {
              for (const key of [
                "colorMode",
                "themeLight",
                "theme",
                "lightPalette",
                "darkPalette",
                "size",
                "face",
                "chatFace",
                "chatOffset",
                "foldFinishedTurns",
              ])
                localStorage.removeItem(key);
              updateColorMode();
              appearanceSettings();
            }),
          { symbol: "rotate-ccw" },
        ),
      ),
  );
  applyChatType($(".sSample"));
}
