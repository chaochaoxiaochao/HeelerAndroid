// Linux, Node, Python 3 and tmux in PATH. No SSH, Android, account or network.
// Run with node tests/functional/resume-race.cjs
"use strict";
const assert = require("node:assert/strict");
const { execFile, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const vm = require("node:vm");

const scripts = ["remote.js", "history.js"].map(name =>
  new vm.Script(fs.readFileSync(path.join(__dirname, "../../assets", name), "utf8"), { filename: name }));
const tmuxPath = execFileSync("/bin/sh", ["-c", "command -v tmux"], { encoding: "utf8" }).trim();
const home = fs.mkdtempSync("/tmp/heeler-resume-");
const socket = path.join(home, "tmux-" + process.getuid(), "default");
const bin = path.join(home, "Agent tools");
const cwd = path.join(home, "work");
const env = { HOME: home, TMUX_TMPDIR: home, TMPDIR: home, PATH: bin + ":/usr/bin:/bin", TEST_TMUX: tmuxPath,
  LC_ALL: "C.UTF-8", SHELL: "/bin/sh", TERM: "xterm-256color", LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH };
const options = { env, cwd, encoding: "utf8", timeout: 10000 };
const tmux = (...args) => execFileSync(tmuxPath, ["-f", "/dev/null", ...args],
  { ...options, stdio: ["ignore", "pipe", "pipe"] }).trim();
const a = "12345678-abcd-4321-89ab-123456789001";
const b = "12345678-abcd-4321-89ab-123456789002";
const log = path.join(home, "starts");
const starts = () => fs.readFileSync(log, "utf8").split("\n").filter(Boolean);
const panes = () => tmux("list-panes", "-a", "-F", "#{pane_id}").split("\n");
const claudeFile = id => path.join(home, ".claude/projects/work", id + ".jsonl");
const message = { role: "user", content: "fixture" };
const writeClaude = id => fs.writeFileSync(claudeFile(id),
  JSON.stringify({ sessionId: id, cwd, type: "user", message }) + "\n");

function fixtures() {
  fs.mkdirSync(cwd);
  fs.mkdirSync(bin);
  // Let the first batch start its own tmux server with no external config.
  fs.writeFileSync(path.join(bin, "tmux"), '#!/bin/sh\nexec "$TEST_TMUX" -f /dev/null "$@"\n', { mode: 0o700 });
  fs.writeFileSync(log, "");
  for (const kind of ["claude", "codex"]) {
    // Append once per actual exec, even if the client never gets a pane ID.
    fs.writeFileSync(path.join(bin, kind), `#!/bin/sh
printf '%s %s %s\\n' "$TMUX_PANE" "${kind}" "$*" >>"$HOME/starts"
exec /bin/cat
`, { mode: 0o700 });
  }
  const codex = path.join(home, ".codex/sessions/2026/01/01");
  for (const dir of [path.dirname(claudeFile(a)), codex]) fs.mkdirSync(dir, { recursive: true });
  for (const id of [a, b]) writeClaude(id);
  fs.writeFileSync(path.join(codex, "rollout-2026-01-01-" + a + ".jsonl"),
    JSON.stringify({ type: "session_meta", payload: { id: a, cwd } }) + "\n" +
    JSON.stringify({ type: "response_item", payload: { type: "message", ...message } }) + "\n");
}

async function until(check) {
  for (let i = 0; i < 150; i++) {
    if (check()) return;
    await delay(20);
  }
  throw Error("Timed out waiting for the private tmux pane or CLI");
}

// Each device has its own callbacks, ticket store and pending set. List and
// preview normally. Hold only the launch shells until every device is ready.
async function device(kind, id, dropReply = false) {
  const ctx = vm.createContext({ window: {}, TextEncoder, TextDecoder });
  const host = { online: true, home, id: "fixture" };
  let gate;
  ctx.Android = ctx.window.Android = {
    call(n, op, payload) {
      assert.equal(op, "exec");
      const cmd = (gate ? "read -r ready || exit 1\n" : "") + JSON.parse(payload).cmd;
      const child = execFile("/bin/sh", ["-c", cmd], options, (error, stdout, stderr) => {
        if (error) return ctx.reply(n, null, stderr.trim() || "Host command failed");
        if (gate && dropReply) {
          host.online = false;
          return ctx.reply(n, null, "Offline before reply");
        }
        ctx.reply(n, stdout);
      });
      if (gate) gate.push(child.stdin);
      else child.stdin.end();
    },
  };
  for (const script of scripts) script.runInContext(ctx);
  const rows = await ctx.listHistory(host);
  const row = rows.find(r => r.kind === kind && r.id === id);
  assert.ok(row);
  assert.equal((await ctx.previewHistory(host, row))[0].text, "fixture");
  return queue => {
    gate = queue;
    return ctx.launchHistory(host, row, true);
  };
}

async function race(...requests) {
  const launchers = await Promise.all(requests.map(args => device(...args)));
  const gate = [];
  const results = Promise.allSettled(launchers.map(launch => launch(gate)));
  for (const stdin of gate) stdin.end("go\n");
  assert.equal(gate.length, requests.length);
  return results;
}

function active(result) {
  assert.equal(result.status, "rejected");
  assert.match(result.reason.message, /正在运行/);
}

function winner(results) {
  const successes = results.filter(r => r.status === "fulfilled");
  assert.equal(successes.length, 1);
  for (const r of results) if (r.status === "rejected") active(r);
  const { id, identity } = successes[0].value;
  assert.equal(identity, tmux("display-message", "-p", "-t", id,
    "#{pid}:#{start_time}:#{session_id}:#{window_id}:#{pane_id}:#{pane_pid}:#{pane_dead}"));
  return id;
}

async function main() {
  fixtures();
  assert.ok(!fs.existsSync(socket));
  const first = await race(["claude", a], ["claude", a], ["claude", a], ["claude", a]);
  assert.equal(tmux("display-message", "-p", "#{socket_path}"), socket);
  await until(() => starts().length >= first.filter(r => r.status === "fulfilled").length);
  assert.equal(starts().length, 1, "CLI launches after four simultaneous requests");
  const original = winner(first);
  assert.deepEqual(starts(), [original + " claude --resume " + a]);
  assert.deepEqual(panes(), [original]);
  console.log("PASS four devices starting tmux launch one CLI and get one success");

  // A pre-existing session can already have the next generated numeric name.
  tmux("rename-session", "-t", tmux("display-message", "-p", "-t", original, "#{session_id}"), "heeler-claude-2");
  const sentinel = tmux("new-session", "-d", "-P", "-F", "#{pane_id}", "-s", "heeler-claude-3", "sleep", "90");
  const pairs = await race(["claude", b], ["claude", b], ["codex", a], ["codex", a]);
  const other = winner(pairs.slice(0, 2));
  const codex = winner(pairs.slice(2));
  await until(() => starts().length >= 3);
  assert.deepEqual(starts().sort(), [original + " claude --resume " + a, other + " claude --resume " + b,
    codex + " codex --no-daemon resume " + a].sort());
  assert.deepEqual(panes().sort(), [sentinel, original, other, codex].sort());
  console.log("PASS different UUIDs and different CLIs with the same UUID resume independently");

  // A user can rename a tmux session and keep an unrelated window in it.
  // The transcript can also grow after launch. None of these changes its UUID.
  const session = tmux("display-message", "-p", "-t", original, "#{session_id}");
  tmux("rename-session", "-t", session, "renamed");
  const extra = tmux("new-window", "-d", "-P", "-F", "#{pane_id}", "-t", session + ":", "sleep", "90");
  fs.appendFileSync(claudeFile(a), "{}\n");
  const [again] = await race(["claude", a]);
  active(again);
  assert.equal(starts().length, 3);
  assert.deepEqual(panes().sort(), [sentinel, original, extra, other, codex].sort());
  console.log("PASS renaming a session and appending to its history do not allow a second launch");

  fs.renameSync(claudeFile(a), claudeFile(a.toUpperCase()));
  writeClaude(a.toUpperCase());
  const [uppercase] = await race(["claude", a.toUpperCase()]);
  active(uppercase);
  fs.renameSync(claudeFile(a.toUpperCase()), claudeFile(a));
  writeClaude(a);
  assert.equal(starts().length, 3);
  console.log("PASS the same UUID with different casing is blocked even with spaces in the CLI path");

  tmux("send-keys", "-t", original, "C-d");
  await until(() => !panes().includes(original));
  const [lost] = await race(["claude", a, true]);
  assert.equal(lost.status, "rejected");
  assert.equal(lost.reason.message, "Offline before reply");
  await until(() => starts().length >= 4);
  const reopened = starts()[3].split(" ")[0];
  assert.notEqual(reopened, original);
  assert.equal(starts()[3], reopened + " claude --resume " + a);
  assert.equal(tmux("display-message", "-p", "-t", extra, "#{session_name}"), "renamed");
  console.log("PASS a CLI can resume again after its pane exits while another window stays open");

  const retry = await race(["claude", a], ["claude", a]);
  retry.forEach(active);
  assert.deepEqual(panes().sort(), [sentinel, reopened, extra, other, codex].sort());
  assert.equal(starts().length, 4);
  console.log("PASS a lost success reply and retries from fresh devices leave one live CLI");

  // With remain-on-exit the old pane still advertises its start command.
  tmux("set-option", "-p", "-t", reopened, "remain-on-exit", "on");
  tmux("send-keys", "-t", reopened, "C-d");
  await until(() => tmux("display-message", "-p", "-t", reopened, "#{pane_dead}") === "1");
  const replacement = winner(await race(["claude", a], ["claude", a]));
  await until(() => starts().length >= 5);
  assert.equal(starts().length, 5);
  assert.equal(starts()[4], replacement + " claude --resume " + a);
  assert.deepEqual(panes().sort(), [sentinel, reopened, extra, other, codex, replacement].sort());
  console.log("PASS a dead pane retained by tmux permits exactly one new launch");
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => {
  try {
    if (fs.existsSync(socket)) tmux("-S", socket, "kill-server");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
