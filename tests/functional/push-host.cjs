"use strict";
// Run with Node 20+ and Herdr 0.9.5 on PATH. No plugins, SSH accounts,
// network services or agent binaries are needed. All processes use a private HOME.
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const { join } = require("node:path");
const { createInterface } = require("node:readline");
const { setTimeout: sleep } = require("node:timers/promises");
const { randomUUID } = require("node:crypto");

const node = process.execPath;
const asset = fs.readFileSync(join(__dirname, "../../assets/host/push.cjs"), "utf8");
const herdr = process.env.PATH.split(":").map(dir => join(dir, "herdr")).find(file => fs.existsSync(file));
assert(herdr, "Add herdr 0.9.5 to PATH");
assert(Buffer.byteLength(asset.replaceAll("'", "'\\''")) < 20000, "Keep the SSH exec command small");
const home = fs.mkdtempSync("/tmp/heeler-test-");
const base = home + "/.config/herdr";
const primary = base + "/herdr.sock";
const named = base + "/sessions/test/herdr.sock";
const env = { HOME: home, PATH: home + "/bin:/usr/bin:/bin", SHELL: "/bin/sh", TERM: "xterm", USER: "fixture" };
const id = "heeler-android-push";
const [phone, tablet, other, late] = Array.from({ length: 4 }, () => randomUUID());
const servers = [], children = new Set();
const pass = label => console.log("PASS " + label);
const read = file => JSON.parse(fs.readFileSync(file, "utf8"));
const ready = cursor => ({ type: "ready", cursor });

async function until(label, condition, limit = 10000) {
  const end = Date.now() + limit;
  do {
    if (condition()) return;
    await sleep(50);
  } while (Date.now() < end);
  throw Error("Timed out waiting for " + label);
}

function command(socket, ...args) {
  return execFileSync(herdr, args, {
    cwd: home, env: { ...env, HERDR_SOCKET_PATH: socket }, timeout: 5000, encoding: "utf8",
  }).trim();
}
const api = (socket, ...args) => JSON.parse(command(socket, ...args)).result;
const plugins = () => api(primary, "plugin", "list", "--json").plugins;
const pane = socket => api(socket, "workspace", "create", "--cwd", home).root_pane.pane_id;
const report = (socket, paneId, state, agent = "codex") =>
  command(socket, "pane", "report-agent", paneId, "--source", "fixture", "--agent", agent, "--state", state);

async function server(socket) {
  const args = socket === primary ? ["server"] : ["--session", "test", "server"];
  const child = spawn(herdr, args, { cwd: home, env, stdio: ["ignore", "ignore", "pipe"] });
  servers.push(child);
  let log = "";
  child.stderr.on("data", data => { log += data; });
  await until(socket, () => {
    if (child.exitCode !== null) throw Error("Herdr startup failed. " + log);
    return fs.existsSync(socket);
  });
}

// Use stdin for installation and -e for the bidirectional channel, as on Android.
function launch(args, input, extraEnv = {}, respond = true) {
  const child = spawn(node, args, { cwd: home, env: { ...env, ...extraEnv } });
  children.add(child);
  const state = { child, lines: [], events: [], errors: "", pings: 0 };
  child.on("close", code => {
    children.delete(child);
    state.code = code;
  });
  child.stderr.on("data", data => { state.errors += data; });
  createInterface({ input: child.stdout }).on("line", line => {
    assert(Buffer.byteLength(line) <= 1024);
    const record = JSON.parse(line);
    state.lines.push(record);
    if (record.type === "event") state.events.push(record);
    else if (record.type === "ping") {
      state.pings++;
      if (respond) child.stdin.write("pong\n");
    }
  });
  if (input !== undefined) child.stdin.end(input);
  return state;
}

async function exit(w, code, ms = 10000) {
  await until("process exit " + code, () => w.code !== undefined, ms);
  assert.equal(w.code, code, w.errors);
  return w;
}
function enroll(client, socket = primary, operation = "install") {
  return launch(["--input-type=commonjs", "-", operation, client, socket, "herdr"], asset);
}
async function remove(client, socket = primary) {
  const w = await exit(enroll(client, socket, "uninstall"), 0);
  assert.deepEqual(w.lines, [{ type: "removed" }]);
}
const watch = (client, cursor = 0, socket = primary, respond = true) =>
  launch(["--input-type=commonjs", "-e", asset, "--", "watch", client, socket, "herdr", String(cursor)],
    undefined, {}, respond);

async function connected(w, cursor, start = 0, head = cursor) {
  await until("watch ready", () => w.lines.length || w.code !== undefined);
  assert.deepEqual(w.lines[0], { ...ready(cursor), start, head }, w.errors);
  return w;
}

function stub(pluginId) {
  const source = join(home, pluginId);
  fs.mkdirSync(source);
  const manifest = [
    'id = "' + pluginId + '"', 'name = "Existing plugin"', 'version = "1.0.0"',
    'min_herdr_version = "0.7.5"', 'platforms = ["linux", "macos"]',
    'description = "Local fixture"', "[[events]]", 'on = "pane.agent_status_changed"',
    'command = ["/bin/true"]', "",
  ].join("\n");
  fs.writeFileSync(join(source, "herdr-plugin.toml"), manifest);
  command(primary, "plugin", "link", source, "--enabled");
}

async function run() {
  fs.mkdirSync(home + "/bin");
  fs.symlinkSync(herdr, home + "/bin/herdr");
  await server(primary);
  stub("heeler");
  const existing = plugins();
  const ios = command(primary, "plugin", "config-dir", "heeler");
  for (const file of ["notifications.json", "notify.json"]) fs.writeFileSync(join(ios, file), "unchanged");
  const config = command(primary, "plugin", "config-dir", id);
  const root = join(config, "listener");
  const journal = join(root, "state.json");
  await exit(watch(phone), 42);
  assert(!fs.existsSync(root));
  await exit(watch(phone, 0, home + "/missing.sock"), 1);
  await exit(enroll("../../untrusted-id"), 1);
  fs.symlinkSync(ios, root);
  await exit(enroll(phone), 1);
  fs.unlinkSync(root);
  stub(id);
  await exit(enroll(phone), 1);
  await remove(phone);
  assert.equal(plugins().find(p => p.plugin_id === id).plugin_root, join(home, id));
  command(primary, "plugin", "unlink", id);
  // Reject world-writable config dir, but tighten owned 0775 (umask 0002).
  fs.chmodSync(config, 0o777);
  await exit(enroll(phone), 1);
  fs.chmodSync(config, 0o775);
  pass("Watch cannot enroll. Invalid IDs, symlink destinations, world-writable dirs and conflicting plugins are rejected");

  const installs = await Promise.all([phone, tablet, phone].map(client => exit(enroll(client), 0)));
  assert.equal(fs.statSync(config).mode & 0o022, 0);
  for (const w of installs) assert.deepEqual(w.lines, [ready(0)]);
  assert.equal(read(journal).sessions[0].clients.length, 2);
  assert.equal(fs.statSync(root).mode & 0o777, 0o700);
  for (const file of [journal, join(root, "push.cjs"), join(root, "herdr-plugin.toml")]) {
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  }
  const hook = join(root, "push.cjs");
  const installed = fs.readFileSync(hook, "utf8");
  const beforeRefresh = fs.readFileSync(journal, "utf8");
  const previous = process.env.PUSH_TEST_LEGACY_HOOK;
  const old = previous && fs.readFileSync(previous, "utf8");
  const legacy = old && old.slice(old.indexOf("function main()"));
  const edited = (legacy || installed).slice(0, -1) + " ";
  fs.writeFileSync(hook, edited);
  const a = await connected(watch(phone), 0);
  assert.equal(fs.readFileSync(hook, "utf8"), edited);
  fs.writeFileSync(hook, legacy || installed);
  await exit(watch(other), 42);
  assert.equal(fs.readFileSync(hook, "utf8"), legacy || installed);
  const b = await connected(watch(tablet), 0);
  assert.equal(fs.readFileSync(hook, "utf8"), installed);
  assert.equal(fs.readFileSync(journal, "utf8"), beforeRefresh);
  pass("Watch preserves local hook edits and enrollment data");
  if (legacy) pass("Only an enrolled watch refreshes the exact stock hook from 6828680");
  await exit(watch(phone, Number.MAX_SAFE_INTEGER + 1), 1);
  const silent = process.env.PUSH_TEST_TIMEOUT === "1" && await connected(watch(phone, 0, primary, false), 0);
  await server(named);
  assert.deepEqual((await exit(enroll(other, named), 0)).lines, [ready(0)]);
  const c = await connected(watch(other, 0, named), 0);
  await exit(watch(other), 42);
  pass("Concurrent installation is idempotent, mode 0700/0600, scoped to the paired socket and device");

  const blocked = pane(primary), completed = pane(primary), transient = pane(primary), idle = pane(primary);
  const separate = pane(named);
  assert.equal(blocked, separate, "Same pane id must be independent across sessions");
  const start = Math.floor(Date.now() / 1000);
  report(primary, blocked, "blocked");
  report(primary, completed, "working");
  report(primary, completed, "idle");
  report(primary, transient, "blocked");
  report(primary, transient, "working");
  report(primary, idle, "idle");
  report(named, separate, "blocked", "claude");
  // Repeat the same event concurrently with the genuine Herdr invocation.
  const duplicate = launch([join(root, "push.cjs"), "hook"], "", {
    HERDR_BIN_PATH: herdr, HERDR_SOCKET_PATH: primary, HERDR_PLUGIN_CONFIG_DIR: config,
    HERDR_PLUGIN_EVENT_JSON: JSON.stringify({ event: "pane_agent_status_changed", data: {
      pane_id: blocked, agent_status: "blocked", title: "PRIVATE", cwd: "/hidden/path", agent: "codex",
    } }),
  });
  await exit(duplicate, 0);
  await until("real blocked and done events", () => a.events.length >= 2 && b.events.length >= 2 && c.events.length);
  await sleep(300);
  assert.deepEqual(a.events, b.events);
  assert.deepEqual(a.events.map(e => [e.pane, e.status]).sort(), [[blocked, "blocked"], [completed, "done"]].sort());
  assert.deepEqual(c.events.map(e => [e.pane, e.kind, e.status]), [[separate, "claude", "blocked"]]);
  for (const [i, e] of a.events.entries()) {
    assert(e.ts >= start && e.ts <= Math.floor(Date.now() / 1000));
    const terminal = api(primary, "agent", "get", e.pane).agent.terminal_id;
    assert.match(terminal, /^term_[a-f0-9]+$/);
    assert.deepEqual(e, { type: "event", cursor: i + 1, pane: e.pane, kind: "codex", status: e.status, ts: e.ts, terminal });
  }
  const logs = api(primary, "plugin", "log", "list", "--plugin", id).logs;
  assert(logs.some(r => r.event === "pane.agent_status_changed" && r.exit_code === 0));
  assert(!logs.some(r => r.status === "failed"));
  const stored = fs.readFileSync(journal, "utf8");
  for (const text of [phone, tablet, other, home, "PRIVATE", "/hidden/path", "title", "cwd"]) {
    assert(!stored.includes(text), text);
  }
  pass("Real hooks deliver blocked/done, suppress transient/duplicate/idle events, preserve session privacy");

  a.child.stdin.end();
  await exit(a, 0, 2000);
  const missed = pane(primary);
  report(primary, missed, "blocked");
  // report-agent 0.9.5 cannot emit "error". Exercise this wire case with
  // a synthetic agent get response and the installed production script.
  function simulate(sample) {
    const lookup = join(home, "lookup-" + randomUUID());
    fs.writeFileSync(lookup, "#!/bin/sh\necho '" + JSON.stringify({ result: { agent: sample } }) + "'\n", { mode: 0o700 });
    return exit(launch([join(root, "push.cjs"), "hook"], "", {
      HERDR_BIN_PATH: lookup, HERDR_SOCKET_PATH: named, HERDR_PLUGIN_CONFIG_DIR: config,
      HERDR_PLUGIN_EVENT_JSON: JSON.stringify({ event: "pane_agent_status_changed", data: sample }),
    }), 0);
  }
  const sample = { pane_id: separate, agent_status: "error", agent: "not/a/label", state_change_seq: 7 };
  await Promise.all([
    simulate({ ...sample, terminal_id: "term_a", agent_session: { kind: "path", value: "/hidden/path" } }),
    simulate({ ...sample, pane_id: "w2:p2", terminal_id: "term_b", agent_session: { kind: "id", value: "session-1" } }),
    simulate({ ...sample, pane_id: "w2:p3", terminal_id: "/hidden/path" }),
  ]);
  await until("synthetic error events", () => c.events.length === 4);
  for (const e of c.events.slice(1)) {
    assert.equal(e.status, "error");
    assert.equal(e.kind, "unknown");
    if (e.pane === "w2:p2") {
      assert.equal(e.terminal, "term_b");
      assert.equal(e.session, "session-1");
    } else {
      assert(!("terminal" in e || "session" in e));
    }
  }
  assert(!fs.readFileSync(journal, "utf8").includes("/hidden/path"));
  pass("Synthetic error survives the hook while an invalid agent label is discarded");
  pass("Real terminal IDs and safe session IDs survive. Path-valued identities stay out of the journal");
  await until("second phone stays subscribed", () => b.events.length === 3);
  const resumed = await connected(watch(phone, 2), 2, 0, 3);
  await until("offline delivery", () => resumed.events.length);
  assert.deepEqual(resumed.events, [b.events[2]]);
  assert.equal(resumed.events[0].pane, missed);
  assert.deepEqual((await exit(enroll(late), 0)).lines, [ready(3)]);
  const d = await connected(watch(late), 3, 3);
  await remove(late);
  await exit(d, 42);
  assert.deepEqual(d.events, []);
  await exit(watch(late), 42);
  pass("stdin EOF exits. Reconnect replays only missed events. A new client cannot request prior history");

  // Seed a full named-session journal in the disposable HOME, then exercise
  // real hook eviction, tail cursors and delivery while the default stays live.
  c.child.stdin.end();
  await exit(c, 0);
  const state = read(journal);
  const s = state.sessions.find(row => row.events[0].kind === "claude");
  s.cursor = 128;
  s.events = Array.from({ length: 128 }, (_, i) => ({ ...s.events[0], cursor: i + 1 }));
  delete s.events[1].terminal; // v1 hooks installed before navigation support
  fs.writeFileSync(journal + ".new", JSON.stringify(state), { mode: 0o600 });
  fs.renameSync(journal + ".new", journal);
  const newest = pane(named);
  report(named, newest, "blocked");
  await until("bounded journal", () => read(journal).sessions.some(row => row.cursor === 129));
  assert.equal(read(journal).sessions.find(row => row.cursor === 129).events.length, 128);
  const backlog = await connected(watch(other, 0, named), 1, 0, 129);
  await until("bounded replay", () => backlog.events.length === 128);
  assert.deepEqual(backlog.events.map(e => e.cursor), Array.from({ length: 128 }, (_, i) => i + 2));
  assert(!("terminal" in backlog.events[0]));
  assert.equal(backlog.events.at(-1).pane, newest);
  await remove(other, named);
  await exit(backlog, 42);
  assert.equal(read(journal).sessions.length, 1);
  pass("128-event retention, gap cursor and independent named-session removal");

  await until("heartbeat", () => b.pings > 0, 25000);
  assert.equal(b.code, undefined);
  if (silent) {
    await exit(silent, 1, 70000);
    assert(silent.pings >= 2);
    assert.equal(b.code, undefined);
    pass("The 65-second watchdog terminates a silent channel while the responsive one stays online");
  }
  await remove(tablet);
  await exit(b, 42);
  assert.equal(resumed.code, undefined);
  await remove(phone);
  await exit(resumed, 42);
  await remove(phone);
  assert(!fs.existsSync(root));
  await exit(enroll(phone), 0);
  command(primary, "plugin", "disable", id);
  if (legacy) fs.writeFileSync(hook, legacy);
  await exit(watch(phone), 42);
  if (legacy) assert.equal(fs.readFileSync(hook, "utf8"), legacy);
  assert.equal(plugins().find(p => p.plugin_id === id).enabled, false);
  await remove(phone);
  assert(!fs.existsSync(root));
  assert.deepEqual(plugins(), existing);
  for (const file of ["notifications.json", "notify.json"]) {
    assert.equal(fs.readFileSync(join(ios, file), "utf8"), "unchanged");
  }
  pass("Heartbeat and per-device revocation work. Last unsubscribe removes the plugin and preserves Heeler");
}

run().catch(e => {
  console.error(e);
  process.exitCode = 1;
}).finally(async () => {
  await Promise.all([...children, ...servers].map(async child => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const closed = once(child, "exit");
    child.kill();
    await closed;
  }));
  fs.rmSync(home, { recursive: true, force: true });
});
