"use strict";
// Keep the discovery result separate from enabled services. Turning off a service
// must hide its panes even if a scan that started earlier is still in flight.
const serviceByBackend = {herdr:"Herdr TUI",core:"Herdr Core",tmux:"Tmux"};
const hostKinds = Object.values(serviceByBackend);
const serviceKey = (h) => "host-services:" + h.id;
function hostServices(h) {
  if (h.servicePrefs) return h.servicePrefs;
  let saved;
  if (!h.demo) {
    try { saved = JSON.parse(localStorage.getItem(serviceKey(h))); } catch {}
  }
  return (h.servicePrefs = {
    known: new Set(hostKinds.filter(k => saved?.known?.includes(k))),
    on: new Set(hostKinds.filter(k => saved?.on?.includes(k))),
  });
}
function persistHostServices(h) {
  if (h.demo) return;
  const { known, on } = hostServices(h);
  try {
    localStorage.setItem(serviceKey(h), JSON.stringify({ known:[...known], on:[...on] }));
  } catch { toast("服务器选择仅在本次运行中有效"); }
}
function filterHostServices(h, detected, items) {
  const state = hostServices(h);
  const initial = !state.known.size;
  let changed = false;
  h.detected = [...detected];
  for (const kind of hostKinds) {
    if (state.known.has(kind) || !detected.includes(kind)) continue;
    state.known.add(kind);
    if (initial) state.on.add(kind);
    changed = true;
  }
  if (changed) persistHostServices(h);
  const active = detected.filter(k => !hostKinds.includes(k) || state.on.has(k));
  h.backends = active.length ? active : ["SSH"];
  return items.filter(p => !serviceByBackend[p.backend] || state.on.has(serviceByBackend[p.backend]));
}
const hostAddress = h => {
  const addr = h.addr || "";
  return h.port && Number(h.port) !== 22 ? (addr.includes(":") ? "["+addr+"]" : addr) + ":" + h.port : addr;
};
function hostOverviewRow(h) {
  const address = h.user + "@" + hostAddress(h);
  const title = h.name || address;
  const status = h.connecting ? "连接中…" : h.warning || address;
  const backends = (h.online ? h.backends || [] : [...hostServices(h).on]).filter(k => k !== "SSH");
  const tags = backends.length ? backends.slice(0,4) : ["没有开启的服务器"];
  const tone = h.online ? "green" : h.warning ? "red" : "muted";
  const latency = h.online && h.ms != null ? h.ms + "ms" : "";
  const glyph = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><rect x="3" y="5" width="16" height="13" rx="1.8"/><path d="M3 9.3h16M3 13.6h16M15 7.1h1.4M15 11.5h1.4"/></svg>';
  return listButton(h, btn(
    '<span class="hostGlyph">' + glyph + '<i class="' + tone + '"></i></span>' +
    '<span class="hostText grow"><b class="clip">' + esc(title) + '</b>' +
    (status !== title ? '<small class="clip '+(h.warning ? "red":"")+'">' + esc(status) + '</small>' : "") +
    '<span class="hostTags">' + tags.map(k => '<span class="hostTag clip ' +
      (backends.length ? tone : "muted") + '">' + esc(k) + '</span>').join("") +
    (backends.length > 4 ? '<span class="hostTag muted">+'+(backends.length-4)+'</span>' : "") +
    '</span></span>' + (latency ? '<span class="ms">' + esc(latency) + '</span>' : "") + arrow,
    () => hostInfo(h), "cell", [title,status,...backends,latency].join(" ")));
}
function setHostService(h, kind, enabled) {
  if (!hosts.includes(h) || h.removing || h.demo) return;
  const { known, on } = hostServices(h);
  known.add(kind);
  if (enabled) on.add(kind);
  else on.delete(kind);
  if (!enabled && kind === "Herdr TUI" && window.Android?.pushState && Android.pushState(h.id) !== "off")
    call("pushPause", {id:h.id}).catch(showError);
  persistHostServices(h);
  invalidateUsage(h);
  if (typeof invalidateHostCaches === "function") invalidateHostCaches(h.id);
  h.items = filterHostServices(h, h.detected || h.backends || [], h.items || []);
  refresh();
  if (enabled && h.online) return inventory(h).then(refresh);
}
async function scanHostServices(h, redial = false) {
  if (h.demo || h.removing || !hosts.includes(h) || (!redial && (h.scanning || h.connecting))) return;
  h.scanning = true;
  h.scanWarning = "";
  try {
    refresh();
    if (redial || !h.online) await reconnect(h, redial);
    else await inventory(h);
    if (!h.online || !hosts.includes(h)) return;
    await hostCoreVersion(h);
  } finally {
    h.scanning = false;
    refresh();
  }
}
async function hostCoreVersion(h) {
  if (!h.online || h.demo || !window.Android || h.probingCore) return;
  h.probingCore = true;
  try {
    // Version is the only CLI option that cannot start an idle core.
    const raw = await exec(h, 'if command -v herdr-core >/dev/null 2>&1; then herdr-core --version 2>/dev/null || :; elif test -x "$HOME/.local/bin/herdr-core"; then "$HOME/.local/bin/herdr-core" --version 2>/dev/null || :; fi');
    if (hosts.includes(h) && h.online) {
      h.coreVersion = raw.trim().match(/^(?:herdr-core\s+)?(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)$/mi)?.[1] || "";
      h.scanWarning = "";
    }
  } catch (e) {
    if (hosts.includes(h) && h.online) h.scanWarning = e.message;
  } finally {
    h.probingCore = false;
    if ($("#content")?.machine === h) refreshHostDetails();
  }
}
// iOS KeyboardInteractivePrompts: a Host's second sign-in step after the key,
// such as a Duo push or a one-time code. One question at a time.
const signInQueue = [];
function signInPrompt(request, host, name, instruction, prompts, echo, canRemember) {
  signInQueue.push({ request, host, name, instruction, prompts, echo, canRemember });
  if (signInQueue.length === 1) showSignIn();
}
function signInClosed(request) {
  const i = signInQueue.findIndex(q => q.request === request);
  if (i < 0) return;
  signInQueue.splice(i, 1);
  if (i === 0) {
    if ($("#signIn")) dismiss();
    if (signInQueue.length) showSignIn();
  }
}
function answerSignIn(q, answers) {
  q.answered = true;
  call("signInAnswer", answers
    ? { request: q.request, answers, remember: !!$("#signInRemember")?.checked }
    : { request: q.request }).catch(showError);
}
function showSignIn() {
  const q = signInQueue[0];
  sheet("登录验证",
    '<div id="signIn"><p class="muted">' + esc(q.host) + " 要求再验证一步。</p>" +
    (q.name ? "<h3>" + esc(q.name) + "</h3>" : "") +
    (q.instruction ? '<p class="selectable">' + esc(q.instruction) + "</p>" : "") +
    q.prompts.map((prompt, i) => '<label class="field">' + esc(prompt.trim() || "回答") +
      '<input autocomplete="one-time-code" autocapitalize="off" spellcheck="false" data-answer type="' +
      (q.echo[i] ? "text" : "password") + '"></label>').join("") +
    (q.canRemember ? '<label class="flex"><input id="signInRemember" type="checkbox" style="width:auto">记住回答</label>' +
      '<p class="muted">下次主机问同样的问题时自动回答。回答没能登录就会被忘记，也可以在主机页忘记。输入时隐藏的回答不会保存。</p>' : "") +
    btn("继续", () => {
      answerSignIn(q, Array.from(overlay.querySelectorAll("[data-answer]"), input => input.value));
      dismiss();
    }, "primary") +
    btn("取消登录", () => { answerSignIn(q, null); dismiss(); }, "plain") + "</div>");
  overlay.querySelector("[data-answer]")?.focus();
}
async function hostPluginState(h) {
  if (!h.online || h.demo || !window.Android || h.probingPlugin || !h.backends?.includes("Herdr TUI")) return;
  h.probingPlugin = true;
  try {
    const { found } = await pluginEntries(h);
    if (hosts.includes(h) && h.online) h.pluginMissing = !found;
  } catch {
    h.pluginMissing = undefined;
  } finally {
    h.probingPlugin = false;
    if ($("#content")?.machine === h) refreshHostDetails();
  }
}
function hostNamedService(h) {
  if (guardDemo()) return;
  sheet("按名称添加",
    '<label class="field">类型<select id="hostKind"><option>Herdr TUI</option><option>Herdr Core</option></select></label>' +
    field("会话", "hostSessionName", "", "text", "留空使用默认会话") +
    '<p class="muted">每种服务可配置一个会话。保存后将重新连接这台主机，并替换该服务当前使用的会话。</p>' +
    btn("开启", async () => {
      if (!hosts.includes(h) || h.removing || h.connecting) throw Error("主机已改变，请重试");
      const name = $("#hostSessionName").value.trim();
      const kind = $("#hostKind").value;
      if (name && (!/^[a-zA-Z0-9._-]{1,64}$/.test(name) || name === "." || name === ".."))
        throw Error("请使用字母、数字、点、下划线或连字符");
      const values = {id:h.id,name:h.name,addr:h.addr,user:h.user,port:h.port || 22,
        fp:h.fp,jump:h.jump || "",herdr:h.herdr,sock:h.sock || "",coreSession:h.coreSession || "default",
        keepPassword:!!h.hasPassword,password:""};
      if (kind === "Herdr Core") values.coreSession = name || "default";
      else {
        // Paired v2 launchers and sockets belong to the same Herdr configuration.
        const root = h.sock?.match(/^(.*?\/herdr)(?:\/sessions\/[^/]+)?\/herdr\.sock$/)?.[1];
        if (h.herdr && !root) throw Error("无法确认配对的 Herdr 配置目录，请先检查 Socket 路径");
        if (name && !root && !h.home) throw Error("请先连接主机以读取主目录");
        values.sock = root || name
          ? (root || h.home + "/.config/herdr") + (name ? "/sessions/" + name : "") + "/herdr.sock"
          : "";
        if (values.sock && !validSocket(values.sock)) throw Error("会话 Socket 路径过长");
      }
      const panel = $(".sheet");
      panel.dataset.busy = "true";
      await saveHost(values);
      const next = hosts.find(x => x.id === h.id);
      if (next && next !== h) await setHostService(next,kind,true);
    },"primary"));
}
function hostServicePage(h, kind) {
  const backend = {"Herdr TUI":"herdr","Herdr Core":"core",Tmux:"tmux"}[kind];
  const panes = (h.items || []).filter(p => p.backend === backend);
  sheet(kind,
    '<p class="muted">' + esc(h.name) + '</p>' +
    (h.online && panes.length ? card(panes.map(p => {
      const identity = targetID(p);
      return cell(p.agent ? "sparkles" : "square-terminal",p.name,() => {
        const live = liveRow(p,identity);
        if (!live) return toast("会话已改变，请重新打开");
        dismiss();
        openPane(live);
      },arrow,p.group);
    }).join("")) : "<p>暂无可用会话</p>") +
    card((h.online && !h.demo ? cell("blocks",kind === "Herdr TUI" ? "电脑端插件" : "Host Helper",() => pluginSheet(h)) : "") +
      cell("book-open","电脑端设置",setupGuide)));
}
function showConnectionLog(h) {
  const raw = window.Android?.connectionLog ? String(Android.connectionLog(h.id) || "") : "";
  const body = raw.trim() || "暂无连接日志";
  sheet("连接日志",
    '<p class="muted">' + esc(h.name) + ' · ' + esc(hostAddress(h)) + '</p>' +
    '<pre class="connLogPre selectable">' + esc(body) + '</pre>' +
    (raw.trim() ? btn("复制日志", () => call("copy", { text: raw }).then(() => toast("连接日志已复制")), "primary") : "") +
    btn("刷新", () => showConnectionLog(h), "plain"));
  const pre = $(".connLogPre");
  if (pre) pre.scrollTop = pre.scrollHeight;
}
function hostWarning(page,h) {
  const message = h.online ? h.scanWarning || h.warning : h.warning || h.scanWarning;
  if (!message) return "";
  const title = h.online && !h.scanWarning ? "服务器不可用" : "SSH 不可用";
  const line = title === "SSH 不可用" ? "无法通过 SSH 连接到主机。" : "无法读取部分服务器的信息。";
  const expanded = page.showWarning;
  const toggleBtn = btn((expanded ? "隐藏详情" : "详情") + icon(expanded ? "chevron-up" : "chevron-down"),() => {
    page.showWarning = !expanded;
    refreshHostDetails();
  });
  const actions = expanded && !h.demo && window.Android?.connectionLog
    ? '<div class="hostWarningActions">' + toggleBtn + btn("查看连接日志", () => showConnectionLog(h), "blue") + '</div>'
    : toggleBtn;
  return '<div class="hostWarning"><div class="flex"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 4Q12 .5 14 4L22 18Q24 22 19 22H5Q0 22 2 18Z"/><path stroke="#301704" stroke-width="2.2" stroke-linecap="round" d="M12 9v5m0 3v.2"/></svg><span>' +
    title + '<small>' + line + '</small></span></div>' +
    (expanded ? '<p class="selectable">' + esc(message) + '</p>' : "") +
    actions + '</div>';
}
function hostServiceRow(h,kind) {
  const on = hostServices(h).on.has(kind);
  const detected = h.online && h.detected?.includes(kind);
  const version = kind === "Herdr Core" && (h.core?.version || h.coreVersion);
  const state = (detected ? "运行中" : h.online || version ? "未运行" : "未连接") + (version ? " · " + version : "");
  const custom = kind === "Herdr Core" ? h.coreSession : kind === "Herdr TUI" && h.sock?.match(/\/sessions\/([^/]+)\/herdr\.sock$/)?.[1];
  const name = kind + (custom && custom !== "default" ? " · " + custom : "");
  const title = '<span class="grow">' + esc(name) + '<small>' + esc(state) + '</small></span>';
  return '<div class="hostService">' + (on ? btn(title + arrow,() => hostServicePage(h,kind),"cell",name) :
    '<div class="cell">' + title + '</div>') +
    '<button class="hostSwitch" role="switch" aria-label="' + esc(name) + '" aria-checked="' + on + '" ' +
    act(() => setHostService(h,kind,!on)) + (h.demo ? ' disabled' : '') + '></button></div>';
}
function refreshHostDetails() {
  const page = $("#content"), h = page?.machine;
  if (!h || !main.classList.contains("hostDetail024")) return;
  if (!hosts.includes(h)) return go(4);
  if (!h.detected || !hostServices(h).known.size) h.items = filterHostServices(h, h.detected || h.backends || [], h.items || []);
  const { known } = hostServices(h);
  const kinds = hostKinds.filter(k => known.has(k) || h.detected.includes(k) ||
    (k === "Herdr Core" && (h.coreVersion || h.coreSession && h.coreSession !== "default")) ||
    (k === "Herdr TUI" && !!h.sock));
  const jump = hosts.find(x => x.id === h.jump);
  const header = (title, action = "") => '<div class="hostHeader"><span>' + title + '</span>' + action + '</div>';
  const busy = h.scanning || h.connecting || h.removing;
  const account = (title,value) => '<div class="cell hostAccount"><span class="grow">' + title +
    '</span><span class="sub selectable">' + esc(value) + '</span></div>';
  const status = h.connecting ? "连接中…" : h.online ? (h.probing ? "检查中…" : "使用中") : h.offline ? "无网络" : h.warning ? "失败" : "未连接";
  const plugin = async (helper = false) => {
    if (guardDemo()) return;
    if (!h.online) return toast("请先连接主机");
    await pluginSheet(h);
    if (helper && page.isConnected) {
      const heading = Array.from(overlay.querySelectorAll("h3")).find(el => el.textContent === "Host Helper");
      heading?.scrollIntoView({block:"center"});
    }
  };
  const actions = h.demo ? cell("play","退出演示",boot) :
    (h.online ? cell("terminal","SSH 终端",() => shell(h,h.home)) +
      cell("folder","文件",() => files(h,h.home)) +
      cell("globe","端口预览",() => previewForm(h)) +
      cell("unplug","断开连接",async () => {
        if (h.connecting || h.removing) return;
        await call("disconnect",{id:h.id});
        if (!window.Android?.hasNativeHostManager?.()) {
          applyHostState({ id: h.id, phase: "paused", connGen: h.connGen || 0, wasOnline: !!h.wasOnline, error: "" });
        }
        h.scanWarning = "";
        refresh();
      },"") : cell("power","连接",() => scanHostServices(h,true))) +
    (!h.demo && window.Android?.connectionLog ? cell("file-code","连接日志",() => showConnectionLog(h)) : "") +
    btn(icon("trash-2") + "删除主机",() => confirmHostDelete(h),"cell red");
  const focused = page.contains(document.activeElement) ? document.activeElement : null;
  const key = focused?.getAttribute("aria-label");
  const role = focused?.getAttribute("role");
  mount(page,
    '<header class="hostBar">' + ib("chevron-left",page.returnToParent,"返回","round") +
    '<h2 class="clip">' + esc(h.name) + '</h2>' + btn("编辑",() => addHost(h),"round") + '</header>' +
    header("服务器",h.demo ? "" : busy ? '<span class="sub">扫描中…</span>' : btn("重新扫描",() => scanHostServices(h),"blue")) +
    card(hostWarning(page,h) + (kinds.map(k => hostServiceRow(h,k)).join("") ||
      '<div class="cell muted">' + (busy ? '正在查找服务器…' : '未发现服务器') + '</div>') +
      btn("按名称添加…",() => hostNamedService(h),"cell blue")) +
    '<p class="hostNote">Heeler 会显示所有已开启服务器的 Agent、终端和通知。关闭某个服务器不会改动 ' + esc(h.name) +
      ' 上的任何内容。之后新发现的服务器默认处于关闭状态。</p>' +
    header("线路",h.demo || h.removing ? "" : btn("重新连接",() => scanHostServices(h,true),"blue")) +
    card('<div class="hostRoute"><span class="hostNetwork">' + icon(h.jump ? "link" : "wifi") +
      '</span><span class="grow selectable">' + esc(hostAddress(h)) + '<small>' +
      esc(h.jump ? "经由 " + (jump?.name || "跳板机") : "直连") +
      '</small></span><span class="hostTag ' + (h.online ? "" : h.warning ? "red" : "muted") + '">' + status + '</span></div>') +
    header("插件与 Helper") +
    card(btn('<span class="grow">Heeler 插件<small' + (h.pluginMissing ? ' class="blue">未安装 · 可安装已测试的 ' +
      pinnedPlugin.version : ">Herdr TUI") + '</small></span>' + arrow,plugin,"cell","电脑端插件") +
      btn('<span class="grow">Host Helper<small>Herdr Core · tmux</small></span>' + arrow,() => plugin(true),"cell","Host Helper") +
      (h.demo || !h.online || !h.bot && !h.botOffer ? "" : btn('<span class="grow">Bot<small' + (h.bot ? ">" + (h.bot.version ? esc(h.bot.version) + " · " : "") + "点这里更新" : ' class="blue">未安装') + "</small></span>" + arrow,() => botSetup(h),"cell","Bot")) +
      cell("","电脑端设置",setupGuide)) +
    header("账户") + card(account("用户",h.user) + account("认证方式",h.hasPassword ? "密码" : "设备密钥") +
      (h.savedSignIn && !h.demo ? btn("忘记登录回答",async () => {
        await call("signInForget",{id:h.id});
        h.savedSignIn = false;
        toast("已忘记登录回答");
        refreshHostDetails();
      },"cell blue") : "") +
      (h.fp ? account("SSH 指纹",h.fp) : "") +
      (pub && !h.hasPassword && !h.demo ? btn("复制设备公钥",async () => {
        await call("copy",{text:pub}); toast("公钥已复制");
      },"cell blue") : "")) +
    '<div class="hostActions">' + card(actions) + '</div>');
  if (h.removing) page.querySelectorAll("button").forEach(b => b.disabled = true);
  if (key) Array.from(page.querySelectorAll("button")).find(b =>
    b.getAttribute("aria-label") === key && b.getAttribute("role") === role)?.focus({preventScroll:true});
}
