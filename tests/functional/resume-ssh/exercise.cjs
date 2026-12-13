"use strict";
const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict"),
  readline = require("node:readline");
const { spawn, execFileSync } = require("node:child_process");
const [home, port, pin, classpath] = process.argv.slice(2);
const bridge = spawn("java", ["-cp", classpath, "dev.heeler.ResumeBridge", home, port, pin], {
  stdio: ["pipe", "pipe", "inherit"],
});
const { setTimeout: delay } = require("node:timers/promises");
// Each client has an independent WebView-like context. The barrier is in
// Java, just before Remote.exec, after four successful list/preview pairs.
const pending = new Map();
let serial = 0;
const output = readline.createInterface({ input: bridge.stdout });
const id = "dfdd4555-baad-4ec4-b222-456789007777";
fs.mkdirSync(home + "/.claude/projects/demo", { recursive: true });
fs.writeFileSync(
  home + "/.claude/projects/demo/" + id + ".jsonl",
  JSON.stringify({
    type: "user",
    sessionId: id,
    cwd: home,
    message: { role: "user", content: "本地测试" },
  }) + "\n",
);
const programs = ["remote.js", "history.js"].map(
  (f) => new vm.Script(fs.readFileSync(home + "/assets/" + f, "utf8"), { filename: f }),
);
const socket = home + "/tmux-" + process.getuid() + "/default";
const tmux = (...args) => execFileSync("tmux", ["-S", socket, ...args], { encoding: "utf8" }).trim();
async function client(device) {
  let launching = false;
  const ctx = vm.createContext({ window: {}, TextEncoder, TextDecoder }),
    host = { id: "local" + device, home, online: true, fp: pin };
  ctx.Android = ctx.window.Android = {
    call(n, op, payload) {
      assert.equal(op, "exec");
      const cmd = JSON.parse(payload).cmd;
      assert.ok(cmd.startsWith("python3 -I -S -c "));
      const req = { id: ++serial, device, cmd, gate: launching };
      pending.set(req.id, (r) => ctx.reply(n, r.value, r.error));
      bridge.stdin.write(JSON.stringify(req) + "\n");
    },
  };
  programs.forEach((p) => p.runInContext(ctx));
  const [row] = await ctx.listHistory(host);
  assert.equal(row.id, id);
  assert.equal((await ctx.previewHistory(host, row))[0].text, "本地测试");
  launching = true;
  return ctx.launchHistory(host, row, true);
}
async function run() {
  console.log("PASS four distinct Remote.Device keys connected to the pinned disposable OpenSSH host");
  for (let round = 0; round < 2; round++) {
    const replies = await Promise.allSettled([0, 1, 2, 3].map(client));
    const success = replies.filter((r) => r.status === "fulfilled");
    const errors = replies.filter((r) => r.status === "rejected").map((r) => r.reason.message);
    for (const msg of errors) assert.match(msg, /正在运行/);
    assert.equal(success.length, round === 0 ? 1 : 0);
    assert.equal(tmux("list-panes", "-a", "-F", "#{pane_id}").split("\n").length, 1);
    if (!round)
      assert.equal(
        success[0].value.identity,
        tmux(
          "list-panes",
          "-a",
          "-F",
          "#{pid}:#{start_time}:#{session_id}:#{window_id}:#{pane_id}:#{pane_pid}:#{pane_dead}",
        ),
      );
    for (let n = 0; n < 100 && !fs.existsSync(home + "/started"); n++) await delay(25);
    assert.equal(fs.readFileSync(home + "/started", "utf8").trim(), "--resume " + id);
    console.log(
      "PASS round",
      round + 1,
      success.length,
      "accepted,",
      errors.length,
      "conflicts via Remote.exec, one CLI invocation in total",
    );
  }
}
let started = false;
output.on("line", (line) => {
  if (line === "READY") {
    started = true;
    run()
      .catch((e) => {
        console.error(e.message);
        process.exitCode = 1;
      })
      .finally(() => bridge.stdin.end());
  } else {
    const r = JSON.parse(line);
    pending.get(r.id)(r);
    pending.delete(r.id);
  }
});
bridge.on("close", (code) => {
  if (!started || code !== 0 || pending.size) process.exitCode = 1;
});
