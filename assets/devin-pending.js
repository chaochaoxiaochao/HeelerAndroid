"use strict";

// Linux tmux has no native Devin status hook. Match the foreground ACP writer's
// open lock and a single pending call. Nothing from the rest of the conversation
// is returned. The shell guard, procfs and SQLite run on the same SSH host.
const devinPendingProbe = String.raw`
import hashlib, json, os, pathlib, re, sqlite3, stat, subprocess, sys, time

def require(ok):
    if not ok:
        raise ValueError()

def fields(pid):
    line = (proc/pid/"stat").read_bytes()
    parts = line[line.rindex(b")")+2:].decode("ascii").split()
    require(parts[0] not in ("Z", "X") and parts[4] != "0" and parts[5] == root)
    return parts

def devin(pid):
    folder = proc/pid
    require(folder.stat().st_uid == os.geteuid())
    require(os.path.basename(os.readlink(folder/"exe")) == "devin")
    with (folder/"cmdline").open("rb") as handle:
        args = handle.read(65537)
    require(len(args) <= 65536 and args.endswith(b"\0"))
    args = args.split(b"\0")[1:-1]
    require(not set(args).intersection((b"--cloud",b"daemon",b"--process-model=daemon")))
    return args

def regular(path):
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_uid == os.geteuid())
    return (info.st_dev, info.st_ino)

def target():
    terminal = fields(pane)
    ui = fields(root)
    require(ui[2] == root and terminal[3:5] == ui[3:5])
    require(b"acp" not in devin(root) and os.readlink(proc/root/"cwd") == cwd)
    # Select direct children across all worker threads. Not all Linux kernels
    # expose /proc/PID/task/TID/children.
    children = subprocess.check_output(["/bin/ps","--ppid",root,"-o","pid="],
                                       env={"LC_ALL":"C"},stderr=subprocess.DEVNULL,timeout=1)
    candidates = [pid for pid in children.decode("ascii").split() if (proc/pid/"comm").read_text().rstrip("\n") == "devin"]
    require(len(candidates) == 1)
    pid = candidates[0]
    child = fields(pid)
    require(child[1] == root and child[2:5] == ui[2:5])
    args = devin(pid)
    require(b"acp" in args and b"--process-model=in-process" in args)
    locks = set()
    for fd in (proc/pid/"fd").iterdir():
        try:
            value = os.readlink(fd)
        except FileNotFoundError:
            continue
        if "/devin/cli/session_locks/" in value:
            lock = pathlib.Path(value)
            require(value.endswith(".lock") and str(lock.parent).endswith("/devin/cli/session_locks"))
            require(lock.is_absolute() and lock.resolve(strict=True) == lock and os.path.samefile(fd,lock))
            locks.add((lock, regular(lock)))
    require(len(locks) == 1)
    lock, inode = locks.pop()
    session = lock.stem
    require(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,127}",session))
    fd = os.open(lock, os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    try:
        info = os.fstat(fd)
        require((info.st_dev, info.st_ino) == inode and os.read(fd,64) == (pid+"\n").encode())
    finally:
        os.close(fd)
    db = lock.parent.parent/"sessions.db"
    return (str(db),session,pane,terminal[19],root,ui[19],pid,child[19],cwd,inode,regular(db))

def unique(pairs):
    result = dict(pairs)
    require(len(result) == len(pairs))
    return result

def pending(db,session):
    # Devin may stage one assistant child before moving main_chain_id. A fork,
    # newer node, result or subagent head must never reactivate an old request.
    head, latest = db.execute("""
        SELECT s.main_chain_id, (SELECT MAX(node_id) FROM message_nodes WHERE session_id=s.id)
        FROM sessions s JOIN message_nodes h ON h.session_id=s.id AND h.node_id=s.main_chain_id
        WHERE s.id=?""",(session,)).fetchone()
    require(type(head) is int and type(latest) is int and 0 <= head <= latest)
    parent, raw = db.execute("""
        SELECT parent_node_id, chat_message FROM message_nodes
        WHERE session_id=? AND node_id=? AND length(CAST(chat_message AS BLOB)) <= 131072
        AND NOT EXISTS (SELECT 1 FROM subagent_heads WHERE session_id=? AND chain_node_id IN (?,?))
        """,(session,latest,session,head,latest)).fetchone()
    if latest != head:
        require(parent == head)
        require(db.execute("SELECT count(*) FROM message_nodes WHERE session_id=? AND parent_node_id=?",
                           (session,head)).fetchone() == (1,))
    row = json.loads(raw,object_pairs_hook=unique)
    meta = row.get("metadata") or {}
    require(row.get("role") == "assistant" and not row.get("tool_call_id"))
    require(meta.get("finish_reason") not in ("stop","cancelled","error") and
            not (meta.get("extensions") or {}).get("subagent/agent_id"))
    calls = row.get("tool_calls")
    require(isinstance(calls,list) and len(calls) == 1)
    call = calls[0]
    require(all(isinstance(value,str) and value.strip() for value in (row["message_id"],call["id"])))
    args = call["arguments"]
    require(isinstance(args,dict) and len(json.dumps(args,ensure_ascii=False).encode()) <= 16384)
    if call["name"] == "exec":
        require(set(args) <= {"command","timeout"} and type(args.get("timeout",1)) is int)
        body = args["command"]
        require(isinstance(body,str) and body and body == body.strip() and "\n" not in body)
    elif call["name"] == "write":
        require(set(args) == {"file_path","content"})
        file, content = args["file_path"],args["content"]
        require(isinstance(file,str) and file == cwd + "/" + os.path.basename(file))
        require(os.path.basename(file) not in ("",".","..") and "\n" not in file and file == file.rstrip())
        require(isinstance(content,str))
        lines = (content[:-1] if content.endswith("\n") else content).split("\n")
        require(len(lines) <= 40 and all(line and line == line.rstrip() for line in lines))
        preview = [("└" if i == len(lines) else "│") + " " + str(i) + " +  " + line
                   for i,line in enumerate(lines,1)]
        body = "\n".join([file]+preview)
    else:
        return None
    require(not re.search(r"[\x00-\x09\x0b-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufffd]",body))
    return (body,latest,row["message_id"],call)

def check():
    first = target()
    path = pathlib.Path(first[0])
    for ext in ("-wal","-shm","-journal"):
        side = path.with_name(path.name+ext)
        if os.path.lexists(side):
            regular(side)
    db = sqlite3.connect(path.as_uri()+"?mode=ro",uri=True,timeout=0.25)
    try:
        deadline = time.monotonic()+0.75
        db.set_progress_handler(lambda: int(time.monotonic()>deadline),2000)
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        item = pending(db,first[1])
    finally:
        db.close()
    require(item and target() == first)
    digest = hashlib.sha256(json.dumps([first,item[1:]],sort_keys=True).encode()).hexdigest()
    return {"binding":digest,"body":item[0]}

proc = pathlib.Path("/proc")
pane,root,cwd = sys.argv[1:]
try:
    print(json.dumps(check(),separators=(",",":")))
except Exception:
    print("null")
`;

function devinPendingCommand(p) {
  if (p?.backend !== "tmux" || !p.agent || p.kind !== "devin" || p.command !== "devin" ||
      p.inMode !== "0" || !/^[1-9]\d*$/.test(p.foreground) || typeof p.cwd !== "string" ||
      !p.cwd.startsWith("/") || /[\x00-\x1f\x7f-\x9f]/.test(p.cwd)) return "";
  const run = "python3 -I -S -B -c " + [devinPendingProbe,p.pid,p.foreground,p.cwd].map(quote).join(" ");
  return "/bin/sh -c " + quote(tmuxGuard(p,true) + run);
}

async function devinPending(p) {
  try {
    const command = devinPendingCommand(p);
    if (!command) return null;
    const result = JSON.parse(await exec(p.host,command));
    if (/^[a-f0-9]{64}$/.test(result?.binding) && typeof result.body === "string" &&
        result.body.length && result.body.length <= 20000)
      return {binding:result.binding,body:result.body};
  } catch {}
  return null;
}
