// Sent to a pinned SSH host. Herdr starts one short-lived hook per status
// change. Only the SSH channel owns a long-lived process. No TCP listener,
// credentials, push service or changes to the official Heeler plugin.
function main() {
  "use strict";
  const fs = require("node:fs");
  const { join, isAbsolute } = require("node:path");
  const { execFileSync } = require("node:child_process");
  const { createHash, randomUUID } = require("node:crypto");
  const { setTimeout: sleep } = require("node:timers/promises");
  const env = process.env;
  const [operation, client, path, binary, after] = process.argv.slice(process.execArgv.includes("-e") ? 1 : 2);
  const hook = operation === "hook";
  const socket = hook ? env.HERDR_SOCKET_PATH : path;
  const herdr = hook ? env.HERDR_BIN_PATH : binary;
  const id = "heeler-android-push";
  const event = "pane.agent_status_changed";
  const digest = text => createHash("sha256").update(text).digest("hex");
  const send = msg => process.stdout.write(JSON.stringify(msg) + "\n");
  const missing = () => {
    throw Object.assign(Error("主机订阅已删除或停用"), { exitCode: 42 });
  };
  let config, root, scope;

  function cli(...args) {
    try {
      return execFileSync(herdr, args, {
        env: { ...env, HERDR_SOCKET_PATH: socket },
        encoding: "utf8", timeout: 4000, killSignal: "SIGKILL", maxBuffer: 1024 * 1024,
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    } catch (e) {
      if (args[0] === "agent" && e.stdout) {
        // A pane can close while the hook sleeps.
        try {
          if (JSON.parse(e.stdout)?.error?.code === "agent_not_found") return "{}";
        } catch {}
      }
      throw Error("Herdr 调用失败，请检查路径、版本和会话");
    }
  }

  function plugin() {
    const plugins = JSON.parse(cli("plugin", "list", "--json", "--plugin", id))?.result?.plugins;
    if (!Array.isArray(plugins)) throw Error("无法读取 Herdr 插件列表");
    return plugins.find(p => p.plugin_id === id);
  }

  const ours = p => p?.source?.kind === "local" && p.plugin_root === root;
  const active = p => ours(p) && p.enabled &&
    p.events?.some(e => e.on === event && e.command?.[1] === "push.cjs" && e.command[2] === "hook");

  function privateDir(dir, mask) {
    const stat = fs.lstatSync(dir);
    if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & mask)) {
      throw Error("通知目录的所有者或权限不安全");
    }
  }

  // Hooks and several phones can write simultaneously. Serialize the final
  // read/modify/rename, never the debounce. A crashed writer leaves no partial
  // JSON and its empty lock directory can be reclaimed after the CLI deadlines.
  async function locked(action) {
    const lock = join(config, ".listener-lock");
    const until = Date.now() + 8000;
    while (true) {
      try {
        fs.mkdirSync(lock, 0o700);
        break;
      } catch (e) {
        if (e.code !== "EEXIST" || Date.now() > until) throw e;
        try {
          if (Date.now() - fs.lstatSync(lock).mtimeMs > 45000) fs.rmdirSync(lock);
        } catch (err) {
          if (err.code !== "ENOENT") throw err;
        }
        await sleep(30);
      }
    }
    try {
      return action();
    } finally {
      fs.rmdirSync(lock);
    }
  }

  function write(name, value) {
    const temp = join(root, ".tmp-" + randomUUID());
    fs.writeFileSync(temp, value, { mode: 0o600, flag: "wx" });
    try {
      fs.renameSync(temp, join(root, name));
    } finally {
      fs.rmSync(temp, { force: true });
    }
  }

  function read() {
    privateDir(root, 0o077);
    const fd = fs.openSync(join(root, "state.json"), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    try {
      const file = fs.fstatSync(fd);
      if (!file.isFile() || file.uid !== process.getuid() || (file.mode & 0o077) || file.size > 2 * 1024 * 1024) {
        throw Error("通知记录无效");
      }
      const state = JSON.parse(fs.readFileSync(fd, "utf8"));
      if (state?.v !== 1 || !Array.isArray(state.sessions)) throw Error("通知记录版本不支持");
      return state;
    } finally {
      fs.closeSync(fd);
    }
  }

  const session = state => state.sessions.find(s => s.scope === scope);
  const save = state => write("state.json", JSON.stringify(state));

  function register() {
    const remove = operation === "uninstall";
    const linked = plugin();
    if (linked && !ours(linked) && !remove) throw Error("同名插件已存在，拒绝覆盖");
    const fresh = !fs.existsSync(root);
    if (fresh && remove) return { type: "removed" };
    const state = fresh ? { v: 1, sessions: [] } : read();
    let s = session(state);
    const key = digest(client);
    if (remove) {
      if (!s?.clients.some(c => c.key === key)) return { type: "removed" };
      s.clients = s.clients.filter(c => c.key !== key);
      if (!s.clients.length) state.sessions = state.sessions.filter(row => row !== s);
      if (state.sessions.length) {
        save(state);
      } else {
        // Never unlink an unrelated local plugin even if it reused our ID.
        if (ours(linked)) cli("plugin", "unlink", id);
        for (const file of ["herdr-plugin.toml", "push.cjs", "state.json"]) {
          fs.rmSync(join(root, file), { force: true });
        }
        fs.rmdirSync(root);
      }
      return { type: "removed" };
    }
    if (!s) {
      if (state.sessions.length >= 32) throw Error("订阅会话过多");
      s = { scope, generation: randomUUID(), cursor: 0, clients: [], events: [] };
      state.sessions.push(s);
    }
    if (!s.clients.some(c => c.key === key)) {
      if (s.clients.length >= 64) throw Error("订阅设备过多");
      s.clients.push({ key, start: s.cursor });
    }
    const manifest = [
      'id = "' + id + '"', 'name = "Heeler Android notifications"', 'version = "1.0.0"',
      'description = "Private agent status events over SSH"', 'min_herdr_version = "0.7.5"',
      'platforms = ["linux", "macos"]', "[[events]]", 'on = "' + event + '"',
      "command = " + JSON.stringify([process.execPath, "push.cjs", "hook"]), "",
    ].join("\n");
    if (fresh) fs.mkdirSync(root, 0o700);
    let added = false;
    try {
      // Install this exact bundled program, including when it arrived on stdin.
      const source = main.toString() + "\nmain();\n";
      const matches = (name, expected) => {
        const file = join(root, name);
        return fs.existsSync(file) && fs.lstatSync(file).isFile() && fs.readFileSync(file, "utf8") === expected;
      };
      if (!active(linked) || !matches("push.cjs", source) || !matches("herdr-plugin.toml", manifest)) {
        write("push.cjs", source);
        write("herdr-plugin.toml", manifest);
        cli("plugin", "link", root, "--enabled");
        added = !linked;
        if (!active(plugin())) throw Error("无法启用 Android 通知钩子");
      }
      save(state);
    } catch (e) {
      if (fresh) {
        if (added && ours(plugin())) cli("plugin", "unlink", id);
        fs.rmSync(join(root, "herdr-plugin.toml"), { force: true });
        fs.rmSync(join(root, "push.cjs"), { force: true });
        fs.rmdirSync(root);
      }
      throw e;
    }
    return { type: "ready", cursor: s.cursor };
  }

  async function record() {
    const change = JSON.parse(env.HERDR_PLUGIN_EVENT_JSON);
    const data = change?.data;
    const pane = data?.pane_id;
    if (change?.event !== "pane_agent_status_changed" || typeof pane !== "string" ||
        !/^[A-Za-z0-9_.:%-]{1,100}$/.test(pane) || pane.startsWith("-")) return;
    const before = session(read());
    if (!before) return;
    const reported = String(data.agent_status).toLowerCase();
    const alert = status => ["blocked", "done", "error"].includes(status);
    const prior = before.events.findLast(e => e.pane === pane);
    if (!alert(reported) && reported !== "idle" && !prior?.revision) return;
    const ts = Math.floor(Date.now() / 1000);
    function confirmed() {
      const agent = JSON.parse(cli("agent", "get", pane))?.result?.agent;
      if (agent?.pane_id === pane && agent.agent_status?.toLowerCase() === reported) return agent;
    }
    const observed = confirmed();
    if (!observed) return;
    await sleep(5000);
    // A blocked → working → blocked flap has the same text but a new
    // revision. Only the latest hook may post after its own debounce.
    const current = confirmed();
    if (!current || observed.terminal_id !== current.terminal_id ||
        observed.state_change_seq !== current.state_change_seq) return;
    const seq = current.state_change_seq;
    // On Herdr 0.9.5 the focused pane can report idle on completion.
    const status = reported === "idle" && Number.isSafeInteger(seq) && seq > 0 &&
      current.completion_seq === seq ? "done" : reported;
    const agent = current.agent ?? data.agent;
    const kind = typeof agent === "string" && /^[A-Za-z0-9_. -]{1,64}$/.test(agent) ? agent : "unknown";
    const revision = Number.isSafeInteger(seq) ? digest([current.terminal_id, seq].join(":")) : status;
    await locked(() => {
      const state = read();
      const s = session(state);
      if (!s || s.generation !== before.generation) return;
      const last = s.events.findLast(e => e.pane === pane);
      if (!alert(status)) {
        if (!last?.revision) return;
        last.revision = null;
      } else {
        if (last?.status === status && last.revision === revision) return;
        s.events.push({ cursor: ++s.cursor, pane, kind, status, ts, revision });
        if (s.events.length > 128) s.events.shift();
      }
      save(state);
    });
  }

  function watch() {
    if (process.argv[1] === "-" || !/^\d+$/.test(after) || !Number.isSafeInteger(Number(after))) {
      throw Error("订阅需要双向 SSH 通道和有效游标");
    }
    const key = digest(client);
    let cursor, generation;
    function flush() {
      try {
        const s = session(read());
        const c = s?.clients.find(row => row.key === key);
        if (!c || (generation && s.generation !== generation)) missing();
        if (!generation) {
          generation = s.generation;
          const floor = s.events.length ? s.events[0].cursor - 1 : s.cursor;
          cursor = Math.max(floor, c.start, Math.min(s.cursor, Number(after)));
          send({ type: "ready", cursor });
        }
        for (const e of s.events) {
          if (e.cursor <= cursor) continue;
          if (process.stdout.writableNeedDrain) return;
          const { pane, kind, status, ts } = e;
          cursor = e.cursor;
          send({ type: "event", cursor, pane, kind, status, ts });
        }
      } catch (e) {
        fail(e);
      }
    }
    function check() {
      if (!fs.existsSync(socket)) throw Error("Herdr 会话不可用");
      if (!active(plugin()) || !fs.existsSync(join(root, "push.cjs"))) missing();
    }
    check();
    // Watch the directory because the journal is replaced by atomic rename.
    // Register before the first read. Heartbeats also catch missed fs events.
    fs.watch(root, (_, file) => {
      if (!file || file === "state.json" || file === "listener") flush();
    }).on("error", fail);
    process.stdout.on("drain", flush);
    process.stdin.on("end", () => process.exit(0)).on("error", () => process.exit(0));
    const deadline = setTimeout(() => process.exit(1), 65000);
    let pending = "";
    process.stdin.setEncoding("utf8").on("data", chunk => {
      pending += chunk;
      while (pending.startsWith("pong\n")) {
        pending = pending.slice(5);
        deadline.refresh();
      }
      if (!"pong\n".startsWith(pending)) process.exit(1);
    });
    flush();
    setInterval(() => {
      try {
        check();
        flush();
        send({ type: "ping" });
      } catch (e) {
        fail(e);
      }
    }, 20000);
  }

  async function run() {
    if (Number(process.versions.node.split(".")[0]) < 20) throw Error("需要 Node.js 20 或更高版本");
    if (!hook && (!["watch", "install", "uninstall"].includes(operation) ||
        !/^[A-Za-z0-9_-]{16,64}$/.test(client))) throw Error("订阅参数无效");
    if (!socket || !isAbsolute(socket) || !herdr || !(isAbsolute(herdr) || herdr === "herdr")) {
      throw Error("Herdr 路径无效");
    }
    if (operation !== "uninstall" && (!fs.existsSync(socket) || !fs.statSync(socket).isSocket())) {
      throw Error("Herdr 会话不可用");
    }
    scope = digest(fs.existsSync(socket) ? fs.realpathSync(socket) : socket);
    const dir = hook ? env.HERDR_PLUGIN_CONFIG_DIR : cli("plugin", "config-dir", id);
    if (!dir || !isAbsolute(dir) || !dir.endsWith("/" + id)) throw Error("Herdr 插件目录无效");
    privateDir(dir, 0o022);
    config = fs.realpathSync(dir);
    root = join(config, "listener");
    if (hook) await record();
    else if (operation === "watch") watch();
    else send(await locked(register));
  }

  function fail(e) {
    if (hook && e.code === "ENOENT") process.exit(0);
    if (e instanceof SyntaxError) console.error("Herdr 通知数据无效");
    else console.error(e.code ? "Herdr 通知服务不可用 (" + e.code + ")" : e.message);
    process.exit(e.exitCode || (operation === "watch" && e.code === "ENOENT" ? 42 : 1));
  }
  process.stdout.on("error", () => process.exit(0));
  run().catch(fail);
}
main();
