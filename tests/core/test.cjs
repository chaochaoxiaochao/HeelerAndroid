const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
const ctx = vm.createContext({ crypto: require("node:crypto").webcrypto });
for (const name of ["remote", "core"])
  vm.runInContext(fs.readFileSync("assets/" + name + ".js", "utf8"), ctx);
const agent = vm.runInContext("coreAgentIn", ctx);
const vectors = process.env.CORE_TEST_VECTORS
  ? JSON.parse(fs.readFileSync(process.env.CORE_TEST_VECTORS, "utf8"))
  : require("./classification.cjs");
for (const v of vectors.cases) {
  const record = { ...v.record };
  for (const update of v.foregroundEvents || []) if (update !== null) record.foreground = update;
  assert.deepEqual(JSON.parse(JSON.stringify(agent(record))), v.expected, v.name);
}
console.log("PASS: " + vectors.cases.length + " Herdr Core classification vectors");
assert.equal(ctx.coreSession({ coreSession: "   " }), "default");
assert.equal(ctx.coreSession({ coreSession: "测试会话 1" }), "测试会话 1");
for (const invalid of ["..", "a/b", "a:b", "a\\b", "t\x00x"])
  assert.throws(() => ctx.coreSession({ coreSession: invalid }));
const server = { socket: "/tmp/core.sock", id: "a", session: "default" };
const hh = { id: "test", home: "/tmp", core: server };
const rec = {
  address: "t7",
  state: "live",
  pid: 42,
  created_ms: 1,
  turn: 0,
  cwd: "/tmp",
  argv: ["codex"],
  foreground: { name: "codex", pid: 42, argv: ["codex"] },
  status: { app: "codex", state: "idle" },
};
const initial = ctx.corePane(hh, server, rec);
hh.items = [initial];
assert.equal(ctx.corePane(hh, server, { ...rec, turn: 1 }).status, "done");
assert.throws(() => ctx.coreAttachCommand({ ...initial, id: "t7;" }));
assert.throws(() => ctx.coreAttachCommand({ ...initial, core: { ...server, id: "b" } }));
console.log("PASS: invalid sessions and targets, changed core and per-device done detection");
if (!process.env.CORE_E2E) process.exit(0);
const lines = require("node:readline").createInterface({ input: process.stdin })[Symbol.asyncIterator]();
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
ctx.call = async (op, params) => {
  fs.writeSync(3, JSON.stringify({ op, ...params }) + "\n");
  const result = JSON.parse((await lines.next()).value);
  if (result.error) throw Error(result.error);
  return result.value;
};
(async () => {
  const cwd = process.env.HOME;
  const h = { id: "loopback", home: cwd, coreSession: process.env.HC_SESSION };
  assert.equal(await ctx.coreInventory({ ...h, coreSession: "missing" }), null);
  let initial = await ctx.coreInventory(h);
  assert.equal(initial.length, 0);
  let id = await ctx.coreCreate(h, cwd, null, "shell 中文");
  await delay(250);
  let p = (await ctx.coreInventory(h)).find((t) => t.id === id);
  assert.equal(p.name, "shell 中文");
  assert(!p.agent);
  assert.match(ctx.coreAttachCommand(p), /herdr-core attach/);
  await assert.rejects(ctx.corePrompt(p, "do not write"), /实时终端/);
  await ctx.coreKeys(p, ["e", "c", "h", "o", "space", "x", "Enter"]);
  await delay(300);
  assert.match(await ctx.coreRead(p), /\nx\r?\n/);
  await assert.rejects(ctx.coreCreate(h, cwd, "unconfigured", "x"), /未支持/);
  console.log("PASS: discovery, missing session, shell launch, guard, keys and read");
  const rendered = await ctx.call("attach", { cmd: ctx.coreAttachCommand(p) });
  assert.match(rendered, /CORE_APK_PTY_OK/);
  assert.match(await ctx.coreRead(p), /\nCORE_APK_PTY_OK/);
  console.log("PASS: CLI attach, interactive PTY command, Ctrl+\\ detach and durable shell");
  id = await ctx.coreCreate(h, cwd, "codex", "agent");
  await delay(600);
  p = (await ctx.coreInventory(h)).find((t) => t.id === id);
  assert.equal(p.kind, "codex");
  assert(p.agent);
  await ctx.corePrompt(p, "hello 世界");
  await delay(350);
  assert.match(await ctx.coreRead(p), /hello 世界/);
  await assert.rejects(ctx.corePrompt({ ...p, pid: 0 }, "bad"), /前台/);
  await ctx.coreClose(p);
  await delay(400);
  await assert.rejects(ctx.corePrompt(p, "bad"), /前台|finished|not found/);
  console.log("PASS: simulated agent in real core, prompt, UTF-8, changed process refusal and kill");
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => process.exit(process.exitCode || 0));
