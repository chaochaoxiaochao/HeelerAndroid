"use strict";
// The list is metadata only. Keep the file locator private, scoped to the
// original host object, and require a successful preview before one launch.
const historyTickets = new WeakMap();
const historyPending = new Set();
class ResumeActiveError extends Error {}
const historyIdentity = (h) => JSON.stringify([h.id, h.addr, h.port, h.user, h.fp, h.jump, h.home]);
const historyReader = String.raw`
import os,sys,json,re,stat,contextlib,subprocess,shutil
action=sys.argv[1]
home=os.environ["HOME"]
roots={"claude":(".claude","projects"),"codex":(".codex","sessions")}
uuid=r"[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}"
flags=os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK|os.O_NOCTTY
def clean(p):
    return (isinstance(p,str) and p.startswith("/") and len(p)<=2048 and
        not re.search(r"[\x00-\x1f\x7f\ud800-\udfff]",p) and
        all(v not in ("",".","..") for v in p[1:].split("/")))
@contextlib.contextmanager
def directory(path):
    if not clean(path): raise ValueError()
    fd=os.open("/",flags|os.O_DIRECTORY)
    try:
        for part in path[1:].split("/"):
            nxt=os.open(part,flags|os.O_DIRECTORY,dir_fd=fd)
            os.close(fd)
            fd=nxt
        yield fd
    finally: os.close(fd)
def stamp(s):
    return [str(s.st_dev),str(s.st_ino),str(s.st_mtime_ns),str(s.st_size)]
def walk(folder,depth,left):
    try:
        with directory(folder) as parent,os.scandir(parent) as children:
            for item in children:
                if left[0]<=0:return
                left[0]-=1
                path=folder+"/"+item.name
                if not clean(path):continue
                if depth>0 and item.is_dir(follow_symlinks=False):
                    yield from walk(path,depth-1,left)
                elif item.name.endswith(".jsonl") and item.is_file(follow_symlinks=False):
                    yield (item.stat(follow_symlinks=False).st_mtime_ns,path)
    except OSError:return
def inspect(kind,path,preview=False):
    prefix=home+"/"+"/".join(roots[kind])+"/"
    if not clean(path) or not path.startswith(prefix):return
    folder,name=path.rsplit("/",1)
    match=re.fullmatch((r"rollout-.+-" if kind=="codex" else "")+"("+uuid+r")\.jsonl",name)
    if not match:return
    session=match[1]
    with directory(folder) as parent:
        if not stat.S_ISREG(os.stat(name,dir_fd=parent,follow_symlinks=False).st_mode):return
        with os.fdopen(os.open(name,flags,dir_fd=parent),"rb") as file:
            s=os.fstat(file.fileno())
            if not stat.S_ISREG(s.st_mode) or s.st_nlink!=1:return
            cwd=title=None
            for raw in file.read(131072).splitlines():
                try:r=json.loads(raw)
                except (ValueError,RecursionError):continue
                if not isinstance(r,dict):continue
                if kind=="codex":
                    m=r.get("payload")
                    if not isinstance(m,dict):continue
                    if r.get("type")=="session_meta":
                        if m.get("id")!=session:return
                        cwd=m.get("cwd")
                    if r.get("type")!="response_item" or m.get("type")!="message":continue
                else:
                    if r.get("isSidechain") or r.get("isMeta"):continue
                    if r.get("sessionId") and r["sessionId"]!=session:return
                    if r.get("sessionId")==session and r.get("cwd") and not cwd:cwd=r["cwd"]
                    m=r.get("message")
                    if r.get("type")!="user" or not isinstance(m,dict):continue
                if m.get("role")!="user":continue
                msg=m.get("content")
                if isinstance(msg,list):
                    msg=next((v.get("text") for v in msg if isinstance(v,dict) and v.get("type") in ("input_text","text")),None)
                if isinstance(msg,str) and msg.strip() and not msg.lstrip().startswith(("<","# AGENTS.md")):
                    title=" ".join(msg.split())[:104]
                    if cwd:break
            if not clean(cwd):return
            row=dict(kind=kind,id=session,cwd=cwd,title=title or session,time=s.st_mtime_ns//1000000,
                     path=path,stamp=stamp(s))
            if preview:
                file.seek(max(0,s.st_size-524288))
                data=file.read(524288)
                if stamp(os.fstat(file.fileno()))!=row["stamp"]:return
                return data.decode("utf-8","replace")
            return row
def index():
    rows=[]
    for kind,parts in roots.items():
        root=home+"/"+"/".join(parts)
        for _,path in sorted(walk(root,1 if kind=="claude" else 3,[4096]),reverse=True)[:64]:
            try:r=inspect(kind,path)
            except (OSError,ValueError):continue
            if r:rows.append(r)
    return sorted(rows,key=lambda r:r["time"],reverse=True)
if action=="list":
    rows=index()
    # Bookmarked records older than the scan window are checked one by one.
    seen={(r["kind"],r["id"].lower()) for r in rows}
    extra=json.loads(sys.argv[2]) if len(sys.argv)>2 else []
    for item in extra[:200] if isinstance(extra,list) else []:
        try:r=inspect(item["kind"],item["path"]) if isinstance(item,dict) and item.get("kind") in roots else None
        except (OSError,ValueError,KeyError,TypeError):continue
        if r and (r["kind"],r["id"].lower()) not in seen:
            seen.add((r["kind"],r["id"].lower()))
            rows.append(r)
    print(json.dumps(rows))
    sys.exit()
row=json.loads(sys.argv[2])
expected=row.pop("directory",None)
kind=row["kind"]
path=row["path"]
try:
    if inspect(kind,path)!=row:raise ValueError()
    if action=="preview":
        data=inspect(kind,path,True)
        if data is None or inspect(kind,path)!=row:raise ValueError()
        try:
            with directory(row["cwd"]) as work: identity=stamp(os.fstat(work))[:2]
        except (OSError,ValueError):identity=None
        print(json.dumps(dict(body=data,directory=identity)))
        sys.exit()
    if action!="launch":raise ValueError()
    cwd=row["cwd"]
    if "#" in cwd or cwd.endswith(";"):raise ValueError()
    # Item identity and CLI arguments never come from the title or message.
    with directory(cwd) as work:
        if not expected or stamp(os.fstat(work))[:2]!=expected:raise ValueError()
        os.fchdir(work)
        if os.getcwd()!=cwd:raise ValueError()
        binary=shutil.which(kind)
        if not binary or not binary.startswith("/"):sys.exit("未找到对应的 Agent 命令")
        tmux=shutil.which("tmux")
        if not tmux or not tmux.startswith("/"):sys.exit("主机未安装 tmux")
        args=["--resume"] if kind=="claude" else ["--no-daemon","resume"]
        # tmux expands -s and validates the name in the same server command
        # that creates the pane. Refuse an empty name on a live match, so
        # there is no list-panes / new-session race between SSH clients.
        # Only constant argv and a checked UUID enter the format. Match the
        # original command even after a rename, window move or lost reply.
        pattern="(^|/)"+kind+"['\"]? "+" ".join(args+[row["id"]])+"$"
        match="#{m/ri:"+pattern+",#{pane_start_command}}"
        live="#{S:#{W:#{P:#{?pane_dead,,"+match+"}}}}"
        # A user may already own any of the predictable numbered names.
        # Also require case-insensitive regex support before allowing creation.
        label="heeler-"+kind+"-"+os.urandom(8).hex()
        supported="#{m/ri:^A$,a}"
        name="#{?#{m:*1*,"+live+"},,#{?"+supported+","+label+",}}"
        result=subprocess.run([tmux,"new-session","-d","-P","-F","${tmuxIDFormat}",
                               "-s",name,"-c",cwd,"-n",kind,binary,*args,row["id"]],
                              stderr=subprocess.PIPE)
        if result.returncode and result.stderr.strip()==b"invalid session:":
            # Diagnose a refusal only. This probe can never authorize a launch.
            probe=subprocess.run([tmux,"display-message","-p",supported],capture_output=True)
            if probe.returncode or probe.stdout.strip()!=b"1":
                sys.exit("无法核对会话，请检查主机上的 tmux 版本和连接")
            sys.exit("RESUME_ACTIVE")
        result.check_returncode()
except (OSError,ValueError,subprocess.CalledProcessError):
    sys.exit("记录或目录已变化，或无法启动，请刷新后检查")
`;
function historyCommand(action, data) {
  return (
    "python3 -I -S -c " +
    quote(historyReader) +
    " " +
    action +
    (data ? " " + quote(JSON.stringify(data)) : "")
  );
}
// iOS BookmarkedConversationStore: kept on this device per Host, so a
// conversation stays reachable after it leaves the recent scan window.
function historyBookmarks() {
  try {
    const saved = JSON.parse(localStorage.heelerBookmarks || "[]");
    return Array.isArray(saved) ? saved.filter(b => b && typeof b.path === "string").slice(0, 200) : [];
  } catch {
    return [];
  }
}
const bookmarkMatch = (host, row) => b =>
  b.host === historyIdentity(host) && b.kind === row.kind && String(b.id).toLowerCase() === row.id.toLowerCase();
const isBookmarked = (host, row) => !!row.id && historyBookmarks().some(bookmarkMatch(host, row));
function setBookmark(host, row, on) {
  const { data } = historyTicket(host, row);
  const rest = historyBookmarks().filter(b => !bookmarkMatch(host, row)(b));
  if (on) rest.unshift({ host: historyIdentity(host), kind: row.kind, id: row.id, path: data.path });
  try {
    localStorage.heelerBookmarks = JSON.stringify(rest.slice(0, 200));
  } catch {
    throw Error("书签无法保存");
  }
}
async function listHistory(host) {
  if (!host?.online || host.demo) throw Error("请先连接主机");
  const identity = historyIdentity(host);
  const marked = historyBookmarks().filter(b => b.host === identity).map(({ kind, path }) => ({ kind, path }));
  const raw = JSON.parse(await exec(host, historyCommand("list", marked.length ? marked : null)));
  if (!host.online || historyIdentity(host) !== identity) throw Error("主机已更改，请刷新");
  const result = [];
  for (const data of raw.slice(0, 128)) {
    const { id, kind, cwd, title, time } = data;
    if (
      !["claude", "codex"].includes(kind) ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id) ||
      !cwd?.startsWith("/") ||
      typeof title !== "string" ||
      !Number.isFinite(time)
    )
      continue;
    if (raw.some((v) => v !== data && v.kind === kind && String(v.id).toLowerCase() === id.toLowerCase())) continue;
    const row = { id, kind, cwd, title, time };
    historyTickets.set(row, { host, identity, data });
    result.push(row);
  }
  return result;
}
function historyTicket(host, row) {
  const ticket = historyTickets.get(row);
  if (
    !ticket ||
    ticket.host !== host ||
    !host.online ||
    historyIdentity(host) !== ticket.identity ||
    ["id", "kind", "cwd", "title", "time"].some((k) => row[k] !== ticket.data[k])
  )
    throw Error("所选记录或主机已变化，请刷新");
  return ticket;
}
async function previewHistory(host, row) {
  const ticket = historyTicket(host, row);
  const request = Symbol();
  ticket.preview = request;
  ticket.ready = false;
  const { body, directory } = JSON.parse(await exec(host, historyCommand("preview", ticket.data)));
  if (ticket.preview !== request) throw Error("预览已过期，请使用最新预览");
  const messages = transcriptMessages(body, row.kind === "codex");
  historyTicket(host, row);
  if (!messages.length) throw Error("没有可预览的消息");
  ticket.directory = directory;
  ticket.ready = true;
  return messages;
}
async function launchHistory(host, row, withIdentity = false) {
  const ticket = historyTicket(host, row);
  const key = JSON.stringify([ticket.identity, row.kind, row.id.toLowerCase()]);
  if (!ticket.ready || historyPending.has(key)) throw Error("请先预览，勿重复恢复");
  if (!ticket.directory) throw Error("原工作目录不可用，无法恢复");
  historyTickets.delete(row);
  historyPending.add(key);
  try {
    const created = tmuxCreatedPane(
      await exec(host, historyCommand("launch", { ...ticket.data, directory: ticket.directory }))
    );
    if (!host.online || historyIdentity(host) !== ticket.identity)
      throw Error("启动结果未知，请刷新并检查主机");
    return withIdentity ? created : created.id;
  } catch (error) {
    if (error.message?.trim() === "RESUME_ACTIVE")
      throw new ResumeActiveError("该对话正在运行，请在 Agent 列表中查看");
    throw error;
  } finally {
    historyPending.delete(key);
  }
}
