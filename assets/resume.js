"use strict";
// Keep reads separate from the explicit, single start action. A selection is
// valid only in its originating overlay, host and conversation.
const resumeInFlight = new Set();
// A stock tmux server need not report @heeler-session. Remember the exact
// live pane we requested, only to prevent a second launch, never as proof
// of which transcript to open. Entries do not outlive this host object.
const resumeRequests = new WeakMap();
function rememberResume(host,row,created) {
  let requests=resumeRequests.get(host);
  if (!requests) resumeRequests.set(host,requests=new Map());
  requests.set(row.kind+":"+row.id.toLowerCase(),created.identity);
  if (requests.size>256) requests.delete(requests.keys().next().value);
}
function unconfirmedResume(host,row) {
  const identity=resumeRequests.get(host)?.get(row.kind+":"+row.id.toLowerCase());
  return !!identity && host.items.some(p=>p.backend==="tmux" && !p.tmuxSession && tmuxIdentity(p)===identity);
}
function startMenu() {
  sheet("新建",card(
    cell("plus","新建 Agent",()=>newPane(true),"")+
    cell("rotate-ccw","恢复对话",()=>resumePicker(),"")+
    cell("square-terminal","新建终端",()=>newPane(false),"")
  ));
  $(".sheet").classList.add("startMenu");
}
const resumePrefix = /^\/r(?:e(?:s(?:u(?:m(?:e)?)?)?)?)?$/i;
function completeResume(p,d) {
  // Finish Android's prediction on explicit selection. Never send a command
  // or replace unrelated text committed by the IME during blur.
  const valid=()=>current===p && d.isConnected && mode==="chat" &&
    (d.value==="/" || resumePrefix.test(d.value));
  if (!valid()) return;
  d.blur();
  if (!valid() || d.composing) return;
  d.value="/resume";
  d.oninput();
}
function sampleHistory(host,origin) {
  const base=origin || host.items.find(v=>v.agent && v.key.startsWith('demo'));
  const cwd=base?.cwd || host.home;
  const other=host.items.find(v=>v.agent && v.key.startsWith("demo") && v.cwd!==cwd);
  const row=(id,title,minutes,dir=cwd,kind="claude")=>({
    id,kind,title,cwd:dir,time:Date.now()-minutes*60000,
    messages:["请检查 "+title+"。","已核对现有实现和测试。\n\n1. 补齐空值和边界日期的用例。\n2. 保留现有返回格式。\n3. 运行相关测试，检查结果。"]
  });
  return [
    row("rounding","修复导出中的引号",2,origin ? cwd : other?.cwd || cwd,"codex"),
    row("retention","补齐留存率测试",4),
    row("weekly","核对每周留存数据",8),
    row("summary","更新汇总报告",15)
  ].map(record=>{
    // A demo conversation keeps its original directory after it has been opened.
    const active=historyMatch(host,record);
    if (active) record.cwd=active.cwd;
    return record;
  });
}
function historyOwners(h,row) {
  const id=row.id.toLowerCase();
  const program=value=>String(value || "").toLowerCase().replace(/^claude-code$/,"claude");
  return (h.items || []).filter(p=>{
    if (!p.agent || p.host!==h) return false;
    const ref=p.session;
    if (program(ref?.agent || p.kind)!==row.kind) return false;
    if (ref && typeof ref.value==="string") {
      const value=ref.value.toLowerCase();
      if (ref.kind==="id") return value===id;
      if (ref.kind==="path") {
        const name=value.split("/").pop();
        return name===id+".jsonl" ||
          (row.kind==="codex" && name.startsWith("rollout-") && name.endsWith("-"+id+".jsonl"));
      }
    }
    if (p.backend!=="tmux" || !p.tmuxSession) return false;
    // tmux carries @heeler-session separately, in the helper's JSON format.
    // Never use the hint's file path as a transcript or as a launch argument.
    if (p.tmuxSession.toLowerCase()===id) return true;
    try {
      const hint=JSON.parse(p.tmuxSession);
      return typeof hint?.session==="string" && hint.session.toLowerCase()===id;
    } catch { return false; }
  });
}
function historyMatch(h,row) {
  return historyOwners(h,row)[0];
}
function resumePicker(origin=null) {
  const available=origin ? [origin.host] : hosts.filter(h=>h.online && hostVisible(h));
  if (!available.length) return toast("请先连接主机");
  const owner=origin && targetID(origin);
  let host=available[0], records=[], search="", selectedKind="", generation=0;
  const valid=()=>hosts.includes(host) && host.online && (origin ?
    current===origin && !!liveRow(origin,owner) : !current);
  function label(row) {
    return row.kind==="codex"?"Codex":"Claude Code";
  }
  function list() {
    if (!valid()) return toast(staleAgent);
    sheet(origin ? "切换对话" : "恢复对话",
      (!origin?'<select id="historyHost" aria-label="选择主机">'+available.map((h,i)=>
        '<option value="'+i+'" '+(host===h?"selected":"")+'>'+esc(h.name)+'</option>').join("")+'</select>':"")+
      '<div class="search">'+icon("search")+'<input id="historySearch" type="search" placeholder="搜索对话" value="'+esc(search)+'"></div>'+
      '<div id="historyKinds"></div><div id="historyList"></div>');
    $(".sheet").classList.add("historySheet");
    if (!origin) $("#historyHost").onchange=e=>{
      host=available[+e.target.value];search=selectedKind="";load();
    };
    $("#historySearch").oninput=e=>{search=e.target.value; draw()};
    draw();
  }
  function draw() {
    const kinds=["","claude","codex"];
    mount($("#historyKinds"),segment(["全部","Claude Code","Codex"],kinds.indexOf(selectedKind),i=>{
      selectedKind=kinds[i];draw();
    }));
    const groups=new Map();
    if (origin && !records.some(row=>historyOwners(host,row).some(p=>targetID(p)===owner))) {
      // The current process can have no transcript or its ID may be unavailable.
      const active=host.items.find(v=>targetID(v)===owner);
      if (active)
        groups.set(origin.cwd,[{title:origin.name,active:true,kind:origin.kind,cwd:origin.cwd}]);
    }
    const marked=[];
    for(const r of records) {
      if (selectedKind && selectedKind!==r.kind) continue;
      if (![r.title,r.cwd,label(r)].join(" ").toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())) continue;
      if (!demo && !r.active && isBookmarked(host,r)) { marked.push(r); continue; }
      if(!groups.has(r.cwd)) groups.set(r.cwd,[]);
      groups.get(r.cwd).push(r);
    }
    const entries=[...(marked.length?[["",marked]]:[]),...groups];
    const rows=entries.map(([cwd,list])=>
      (cwd ? '<h3 class="clip">'+icon("folder")+" "+esc(cwd.split("/").pop()||"/")+' <span class="sub">'+esc(cwd)+'</span></h3>'
        : '<h3 class="clip">'+icon("star")+" 书签</h3>")+
      card(list.map(row=>{
        const holders=row.active ? [] : historyOwners(host,row);
        const here=row.active || holders.some(p=>targetID(p)===owner);
        if (!row.active && !holders.length && unconfirmedResume(host,row))
          return cell("message-square-code",row.title,null,icon("check"),"已请求恢复，请在列表核对窗格")
            .replace("<button ","<button disabled ");
        if (here || holders.length>1)
          return cell("message-square-code",row.title,null,icon("check"),here?"当前对话":"多个 Agent 正在使用，请从列表选择")
            .replace("<button ","<button disabled ");
        if (holders.length===1) {
          const p=holders[0], identity=targetID(p), machine=host, revision=generation;
          return cell("message-square-code",row.title,()=>{
            const live=liveRow(p,identity), matches=historyOwners(machine,row);
            if (!valid() || host!==machine || generation!==revision || !live ||
              matches.length!==1 || matches[0]!==live) return toast(staleAgent);
            openPane(live,"chat");
          },arrow,"前往 Agent · "+p.name);
        }
        const sub=(cwd?"":(row.cwd.split("/").pop()||"/")+" · ")+label(row)+" · "+new Date(row.time).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});
        return cell("message-square-code",row.title,()=>preview(row),arrow,sub);
      }).join(""))).join("");
    mount($("#historyList"),rows||'<p class="muted">没有匹配的对话</p>');
  }
  async function load() {
    const nonce=++generation, h=host;
    records=[];
    list();
    const node=$("#historyList");
    if (!node) return;
    mount(node,"<p>正在读取历史记录…</p>");
    try {
      const rows=demo ? sampleHistory(h,origin) : await listHistory(h);
      if (!node.isConnected || nonce!==generation || host!==h) return;
      if (!valid()) throw Error(staleAgent);
      records=origin ? rows.filter(r=>r.cwd===origin.cwd) : rows;
      draw();
    } catch(e) { if (node.isConnected && nonce===generation) mount(node,"<p>"+esc(e.message)+"</p>"); }
  }
  async function preview(row) {
    if (!valid() || historyMatch(host,row)) return toast("对话状态已改变，请刷新列表");
    let marked=!demo && isBookmarked(host,row);
    const mark=()=>icon("star")+(marked?" 移除书签":" 加入书签");
    sheet(row.title,btn("返回对话列表",()=>demo || historyTickets.has(row) ? list() : load(),"blue")+
      (demo?"":btn(mark(),()=>{
        setBookmark(host,row,!marked);
        marked=!marked;
        toast(marked?"已加入书签":"已移除书签");
        const b=$(".bookmarkToggle");
        if (b) { b.innerHTML=mark(); b.setAttribute("aria-label",marked?"移除书签":"加入书签"); }
      },"blue bookmarkToggle",marked?"移除书签":"加入书签"))+
      '<div id="historyPreview" class="selectable">正在读取…</div><div id="resumeAction"></div>');
    $(".sheet").classList.add("historySheet");
    const node=$("#historyPreview");
    try {
      const messages=demo ? row.messages.map((text,i)=>({role:i?"assistant":"user",text})) :
        await previewHistory(host,row);
      if (!node.isConnected) return;
      if (!valid()) throw Error(staleAgent);
      if(!messages.length) throw Error("没有可预览的文字");
      mount(node,messages.slice(-40).map(msg=>'<p class="'+(msg.role==="user"?"me":"reply")+'">'+esc(msg.text)+'</p>').join(""));
      const action=demo && origin ? "切换到此对话" : "在 "+(row.cwd.split("/").pop()||"/")+" 中恢复";
      const ready=demo || host.backends?.includes("Tmux");
      mount($("#resumeAction"),(ready?btn(action,()=>start(row,node),"primary","确认恢复"):"")+
        '<small>'+esc(host.name)+" · "+esc(label(row))+" · "+esc(row.cwd)+"<br>"+
        (demo?"演示会话，仅在本地切换。":ready?"将在独立的 tmux 会话中启动，不关闭现有窗格。":"此主机未检测到 tmux，只能预览。")+"</small>");
    } catch(e) { if(node.isConnected) node.textContent=e.message; }
  }
  async function start(row,node) {
    const key=JSON.stringify([host.id,row.kind,row.id.toLowerCase()]);
    if (!node.isConnected || !valid() || historyMatch(host,row)) throw Error(staleAgent);
    if (resumeInFlight.has(key)) return;
    resumeInFlight.add(key);
    const panel=node.closest(".sheet");
    const machine=host, identity=historyIdentity(machine);
    const active=()=>node.isConnected && host===machine && valid() && historyIdentity(machine)===identity;
    panel.dataset.busy="true";
    try {
      if (demo) {
        const p={host,key:uid(),agent:true,group:row.cwd.split("/").pop(),name:row.title,
          cwd:row.cwd,kind:row.kind,status:"idle",messages:[...row.messages],
          session:{agent:row.kind,kind:"id",value:row.id}};
        host.items.unshift(p);
        return openPane(p,"chat");
      }
      if (!await refreshLaunchTargets(host,active) || !host.backends?.includes("Tmux") || host.warning)
        throw Error("无法重新确认主机上的会话，请稍后重试");
      const owners=historyOwners(host,row);
      if (owners.length || unconfirmedResume(host,row)) {
        list();
        return toast("对话已在使用，请核对列表中的 Agent");
      }
      const created=await launchHistory(machine,row,true);
      rememberResume(machine,row,created);
      const fresh=await refreshLaunchTargets(machine,active);
      if (!node.isConnected) return;
      if (!active()) throw Error("目标已改变，未自动打开新窗格");
      const pane=fresh && createdPane(host,created,"tmux",row.cwd,row.kind);
      const occupants=historyOwners(host,row);
      if (pane && !host.warning && (pane.tmuxSession
          ? occupants.length===1 && occupants[0]===pane : !occupants.length))
        openPane(pane,"terminal");
      else {dismiss(); refresh(); toast("已请求恢复，请在列表核对新窗格");}
    } catch (e) {
      if (e instanceof ResumeActiveError && node.isConnected) {
        // The losing client has no receipt. Only independently verified
        // ownership can offer a jump, and opening it still takes a tap.
        mount($("#resumeAction"),"<p>"+esc(e.message)+"</p>");
        if (await refreshLaunchTargets(machine,active) && !machine.warning && historyOwners(machine,row).length) {
          toast(e.message);
          await load();
        }
        return;
      }
      if (node.isConnected) mount($("#resumeAction"),"<p>请核对主机上的会话再重试。"+esc(e.message)+"</p>");
    } finally {
      delete panel.dataset.busy;
      resumeInFlight.delete(key);
    }
  }
  load();
}
