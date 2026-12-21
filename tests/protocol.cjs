const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
const ctx = vm.createContext({
  atob,
  TextDecoder,
  TextEncoder,
  Intl,
  console,
  crypto: require("node:crypto").webcrypto,
});
vm.runInContext(fs.readFileSync("assets/remote.js", "utf8"), ctx);
let n = 0;
for (let v of [1, 2, 3]) {
  let data = require("./pairing-code-v" + v + ".json");
  const envelope = JSON.parse(Buffer.from(data.valid[0].code.split(":")[2], "base64url"));
  const withUser = user => "HERDR-PAIR:" + v + ":" +
    Buffer.from(JSON.stringify({ ...envelope, user })).toString("base64url");
  assert.equal(ctx.pairing(withUser("dev@example.org")).user, "dev@example.org");
  assert.throws(() => ctx.pairing(withUser("dev\0name")));
  for (let t of data.valid) {
    let p = ctx.pairing(t.code);
    assert.equal(p.user, t.payload.username, t.name);
    assert.deepEqual([...p.addrs], t.payload.addresses);
    assert.equal(p.fp, t.payload.hostKeyFingerprint);
    assert.equal(p.sock, t.payload.socketPath);
    n++;
  }
  for (let t of data.invalid) {
    assert.throws(() => ctx.pairing(t.code), t.name);
    n++;
  }
}
console.log(n + " pairing vectors passed");
let h = { id: "host", home: "/home/test", socket: "/tmp/a'b/herdr.sock" };
let p = ctx.fromSnapshot(h, {
  workspaces: [{ workspace_id: "w", label: "Demo" }],
  agents: [{ pane_id: "a", agent: "codex", agent_status: "working", workspace_id: "w" }],
  panes: [
    { pane_id: "a", workspace_id: "w" },
    { pane_id: "b", terminal_id: "c" },
  ],
});
assert.equal(p[0].agent, true);
assert.equal(p[0].group, "Demo");
assert.ok(ctx.attachCommand(p[1]).endsWith("terminal attach 'c'"));
assert.equal(
  ctx.fromTmux(h, "%3\tproject\twork\tnode\t/x\tstate=blocked:app=claude-code:turn=2\t$1\n")[0].status,
  "blocked",
);
assert.equal(vm.runInContext("quote", ctx)("a'b"), "'a'\\''b'");
assert.equal(
  ctx.transcriptMessages('bad\n{"type":"user","message":{"role":"user","content":"ok"}}', false)[0].text,
  "ok",
);
assert.equal(
  ctx.transcriptMessages(
    '{"type":"response_item","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"yes"}]}}',
    true,
  )[0].text,
  "yes",
);
{
  const e = (id, parentId, message, type = "message") => JSON.stringify({ type, id, parentId, message });
  const pi = [
    JSON.stringify({ type: "session", version: 3, id: "s" }),
    e("a", null, null, "model_change"),
    e("b", "a", { role: "user", content: [{ type: "text", text: "first" }] }),
    e("c", "b", { role: "assistant", content: [{ type: "thinking", thinking: "x" }, { type: "text", text: "run" },
      { type: "toolCall", id: "t1", name: "bash", arguments: {} }], stopReason: "toolUse" }),
    e("d", "c", { role: "toolResult", toolCallId: "t1", toolName: "bash", isError: true, content: [] }),
    e("f", "d", { role: "assistant", content: [{ type: "text", text: "abandoned" }], stopReason: "stop" }),
    e("g", "d", null, "custom"),
    e("h", "g", { role: "assistant", content: [{ type: "text", text: "kept" }], stopReason: "aborted" }),
  ].join("\n");
  const rows = ctx.transcriptMessages(pi, "pi");
  assert.deepEqual(Array.from(rows, r => r.role + ":" + r.text),
    ["user:first", "assistant:run", "tool:执行命令 · 失败", "assistant:kept"]);
  assert.equal(rows[3].ending, "failed");
}
console.log("Snapshot, tmux, quoting, transcript checks passed");
for (const q of ["\x1b[?1016$p\x1b[c", "\x1b[?1016$p\x1b[?u\x1b[c"]) {
  const filter = ctx.probeFilter();
  let result = [];
  for (const c of Buffer.from("你好" + q + "output")) result.push(...filter([c]));
  assert.equal(Buffer.from(result).toString(), "你好output");
}
