/** Linux: node tests/functional/target.cjs. Isolated real tmux and PTYs;
 * only the Android IPC endpoints are replaced by pipes to local processes. */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "heeler-target-"));
const env = {
  ...process.env,
  HOME: dir,
  TMUX_TMPDIR: dir,
  TERM: "xterm-256color",
  SHELL: "/bin/bash",
  LC_ALL: "C.UTF-8",
};
delete env.TMUX;
delete env.TMUX_PANE;
const run = (cmd, ...args) =>
  execFileSync(cmd, args, { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const t = (...args) => run("tmux", ...args).trim();
const host = { id: "test", online: true };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ports = new Map();
const Android = {
  call(n, op, json) {
    const req = JSON.parse(json);
    try {
      if (op === "exec") return ctx.reply(n, run("/bin/sh", "-c", req.cmd));
      if (op === "open") {
        const state = {
          text: "",
          child: spawn("script", ["-qefc", req.cmd, "/dev/null"], { env }),
          wire: "",
        };
        ports.set(req.tid, state);
        const parse = ctx.tmuxOutput(req.tid);
        const decoder = new TextDecoder();
        state.child.stdout.on("data", (buf) => {
          state.wire += buf.toString("utf8");
          // Include splits in guards, escapes and multibyte Unicode.
          for (let i = 0; i < buf.length; i += 3)
            state.text += decoder.decode(parse(buf.subarray(i, i + 3)), { stream: true });
        });
        state.child.on("exit", () => (state.closed = true));
        state.child.stdin.on("error", () => {});
      } else if (op === "input") ports.get(req.tid).child.stdin.write(req.text);
      else if (op === "close") ports.get(req.tid).child.stdin.end("\n");
      else throw Error("unexpected RPC " + op);
      ctx.reply(n, true);
    } catch (e) {
      ctx.reply(n, null, e.message);
    }
  },
};
const ctx = vm.createContext({
  window: { Android },
  Android,
  crypto: require("node:crypto").webcrypto,
  TextEncoder,
  TextDecoder,
  showError: (e) => {
    throw e;
  },
});
vm.runInContext(fs.readFileSync("assets/remote.js", "utf8"), ctx);
const format = vm.runInContext('tmuxFields.map(f=>"#{"+f+"}").join("\\t")', ctx);
const list = () => ctx.fromTmux(host, t("list-panes", "-a", "-F", format));
const capture = (id) => t("capture-pane", "-p", "-t", id);
const until = async (f, describe) => {
  for (let i = 0; i < 80; ++i) {
    if (f()) return;
    await wait(50);
  }
  throw Error(
    "Timeout: " +
      describe +
      " last output " +
      [...ports.values()].map((s) => JSON.stringify(s.wire.slice(-430))).join(";"),
  );
};
const open = async (p, tid) => {
  await ctx.call("open", { tid, cmd: ctx.attachCommand(p, false, tid), cols: 85, rows: 30 });
  return ports.get(tid);
};
const send = (tid, text) => ctx.call("input", { tid, text });
const next = (s, token) => until(() => s.text.includes(token), token);
async function test() {
  t("new-session", "-d", "-s", "test", "cat");
  t("send-keys", "-t", "%0", "before-attach", "Enter");
  const pane = list()[0];
  const a = await open(pane, "a");
  await assert.rejects(send("a", "EARLY\r"), /tmux/);
  await next(a, "before-attach");
  await send("a", "初始📎\r");
  await next(a, "初始📎");
  assert(!capture("%0").includes("EARLY"));
  console.log("PASS Initial capture, premature input refused, raw UTF-8 with split codepoints");
  await ctx.call("resize", { tid: "a", cols: 97, rows: 33 });
  await until(
    () => t("display", "-p", "-t", "%0", "#{pane_width}x#{pane_height}") === "97x33",
    "explicit resize",
  );
  console.log("PASS resize via refresh-client -C");
  t("split-window", "-t", "%0", "cat");
  t("send-keys", "-t", "%1", "private-other", "Enter");
  t("new-window", "-t", "test:", "cat");
  t("send-keys", "-t", "%2", "private-window", "Enter");
  t("rename-window", "-t", "%2", "same");
  t("rename-window", "-t", "%0", "same");
  await wait(180);
  await send("a", "移动焦点后仍发送原面板\r");
  await next(a, "移动焦点后仍发送原面板");
  assert(!a.text.includes("private-"));
  assert(capture("%0").includes("移动焦点"));
  assert(!capture("%1").includes("移动焦点"));
  assert(!capture("%2").includes("移动焦点"));
  assert.equal(t("display", "-p", "-t", "test", "#{pane_id}"), "%2");
  console.log(
    "PASS Inactive pane in same-name inactive window receives only its own output and input; focus unchanged",
  );
  const moved = { ...pane, workspace: "$8" };
  await assert.rejects(ctx.readOutput(moved));
  await assert.rejects(ctx.tmuxAction({ ...pane, serverPid: "1" }, "send-keys", ["NO"]));
  await ctx.tmuxAction(pane, "rename-window", ["--", "renamed"]);
  assert.equal(t("display", "-p", "-t", "%0", "#{window_name}"), "renamed");
  console.log("PASS stale session and stale server rejected, matching rename succeeds");
  t("set-option", "-w", "-t", "%0", "synchronize-panes", "on");
  await send("a", "DO-NOT-BROADCAST\r");
  await next(a, "目标已变化");
  assert(!capture("%0").includes("BROADCAST") && !capture("%1").includes("BROADCAST"));
  await assert.rejects(send("a", "late"), /tmux/);
  t("set-option", "-w", "-t", "%0", "synchronize-panes", "off");
  console.log("PASS synchronized panes rejected without broadcasting");
  await ctx.call("close", { tid: "a" });
  const b = await open(pane, "b");
  await next(b, "移动焦点");
  const queued = ctx.tmuxEncodedInput(pane, "DO-NOT-LEAK\r");
  t("kill-pane", "-t", "%0");
  b.child.stdin.write(queued);
  await next(b, "目标已变化");
  await assert.rejects(send("b", "stale"), /tmux/);
  await wait(180);
  assert(!capture("%1").includes("LEAK") && !capture("%2").includes("LEAK"));
  console.log("PASS deleted pane rejects queued and subsequent input, no fallback");
  await ctx.call("close", { tid: "b" });
  t("kill-server");
  await wait(180);
  t("new-session", "-d", "-s", "test", "cat");
  const replacement = list()[0];
  assert.equal(replacement.id, pane.id);
  assert.equal(replacement.windowID, pane.windowID);
  assert.notEqual(replacement.key, pane.key);
  await assert.rejects(ctx.readOutput(pane));
  const stale = await open(pane, "stale");
  await until(() => stale.closed, "stale attach exits");
  await assert.rejects(send("stale", "not allowed"), /tmux/);
  console.log("PASS restarted server reusing session/window/pane IDs cannot inherit the prior binding");
  const agentId = t("new-window", "-d", "-t", "test:", "-P", "-F", "#{pane_id}", "/bin/bash", "-i");
  t("send-keys", "-t", agentId, "cat", "Enter");
  t("set-option", "-p", "-t", agentId, "@heeler-status", "state=running:app=codex");
  await until(() => list().find((x) => x.id === agentId)?.command === "cat", "foreground echo fixture");
  const agent = list().find((x) => x.id === agentId);
  assert.equal(agent.agent, true);
  const fg = await open(agent, "fg");
  await next(fg, "\x1b[2J");
  await send("fg", "foreground-alive\r");
  await next(fg, "foreground-alive");
  t("send-keys", "-t", agentId, "C-d");
  await until(() => list().find((x) => x.id === agentId)?.command === "bash", "shell after Agent");
  await send("fg", "wrong-foreground\r");
  await next(fg, "目标已变化");
  assert(!capture(agentId).includes("wrong-foreground"));
  await ctx.call("close", { tid: "fg" });
  console.log("PASS foreground Agent exits back to a shell under unchanged pane and PID; input blocked");
  const current = await open(replacement, "new");
  await next(current, "\x1b[2J");
  await send("new", "OK-NEW\r");
  await next(current, "OK-NEW");
  assert(!capture("%0").includes("not allowed"));
  console.log("PASS explicitly reopening the new target after a restart");
}
test()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    for (const [tid, s] of ports) {
      ctx.forgetTmux(tid);
      s.child.stdin.end();
    }
    try {
      t("kill-server");
    } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  });
