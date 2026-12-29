"use strict";
// Exercise the production Android assets against a real, private OpenSSH and Herdr.
const fs = require("node:fs");
const os = require("node:os");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const [home, port, fp] = process.argv.slice(2);
const user = os.userInfo().username;
const socket = home + "/.config/herdr/herdr.sock";
const cp = [home, "libs/*", process.env.JSON_JAR, process.env.KOTLIN_STDLIB].filter(Boolean).join(":");
const java = spawn(
  "java",
  ["-ea", "-cp", cp, "dev.heeler.Bridge", home],
  { stdio: ["pipe", "pipe", "inherit"] },
);
let finished = false;
java.on("exit", (code) => {
  if (code !== 0 || !finished) process.exitCode = 1;
});
const Android = {
  call(n, op, args) {
    java.stdin.write(JSON.stringify({ n, op, args: JSON.parse(args) }) + "\n");
  },
};
const hosts = [];
const ctx = vm.createContext({
  Android,
  window: { Android },
  hosts,
  atob,
  TextDecoder,
  TextEncoder,
  Intl,
  setTimeout,
  console,
  crypto: require("node:crypto").webcrypto,
  localStorage: {},
});
for (const file of ["remote", "plugins", "reports"]) {
  vm.runInContext(fs.readFileSync("assets/" + file + ".js", "utf8"), ctx, { filename: file + ".js" });
}
createInterface({ input: java.stdout }).on("line", (line) => {
  const { n, data, error } = JSON.parse(line);
  ctx.reply(n, data, error);
});
const { call, rpc, exec, endpoint } = vm.runInContext("({ call, rpc, exec, endpoint: pluginEndpoint })", ctx);
let server;
let passed = 0;
const pass = (label) => console.log("PASS " + ++passed + " " + label);
async function until(label, test, ms = 6000) {
  const deadline = Date.now() + ms;
  do {
    const result = await test();
    if (result) return result;
    await delay(120);
  } while (Date.now() < deadline);
  throw Error("Timed out waiting for " + label);
}
async function start() {
  server = spawn(home + "/bin/herdr", ["server"], {
    cwd: home,
    stdio: ["ignore", "ignore", "ignore"],
    env: {
      HOME: home,
      PATH: home + "/bin:/usr/bin:/bin",
      TERM: "xterm-256color",
      SHELL: "/bin/bash",
      USER: user,
      GIT_ALLOW_PROTOCOL: "file",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_TERMINAL_PROMPT: "0",
      npm_config_offline: "true",
      LC_ALL: "C.UTF-8",
    },
  });
  await until("Herdr server", () => fs.existsSync(socket));
}
async function stop() {
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, "exit");
    server.kill();
    await exited;
  }
}
function transcripts() {
  const timestamp = new Date().toISOString();
  function write(file, records) {
    fs.mkdirSync(require("node:path").dirname(file), { recursive: true });
    fs.writeFileSync(file, records.map((row) => JSON.stringify({ timestamp, ...row })).join("\n") + "\n");
  }
  write(home + "/.claude/projects/-work-dev/test.jsonl", [
    {
      type: "assistant",
      sessionId: "local",
      requestId: "r1",
      cwd: "/work/dev",
      message: { id: "c1", model: "claude-opus-4-5", usage: { input_tokens: 120, output_tokens: 17 } },
    },
  ]);
  write(home + "/.codex/sessions/" + timestamp.slice(0, 10).replaceAll("-", "/") + "/rollout-test.jsonl", [
    { type: "session_meta", payload: { id: "x1", cwd: "/work/qa" } },
    { type: "turn_context", payload: { model: "gpt-5.3-codex" } },
    {
      type: "token_usage_record",
      payload: { thread_id: "x1", response_id: "r1", usage: { input_tokens: 271, output_tokens: 13 } },
    },
  ]);
}
async function run() {
  await start();
  const { beginPairing } = await import(home + "/plugin/src/pairing-session.js");
  const { encodePairingCode } = await import(home + "/plugin/src/envelope.js");
  const pending = await beginPairing({ home, stateDir: home + "/bootstrap" });
  const login = ctx.pairing(
    encodePairingCode({
      username: user,
      addresses: ["127.0.0.1"],
      port: Number(port),
      hostKeyFingerprint: fp,
      expiresAt: pending.expiresAt,
      bootstrapSeed: pending.seed,
    }),
  );
  login.addr = login.addrs[0];
  assert.equal(login.fp, fp);
  assert.equal(await call("enroll", login), true);
  const h = {
    id: "plugin",
    online: true,
    user,
    addr: login.addr,
    fp,
    port: login.port,
    ...(await call("login")),
  };
  hosts.push(h);
  assert.equal(h.home, home);
  assert.equal(h.socket, socket);
  await ctx.inventory(h);
  assert(h.backends.includes("Herdr TUI"), h.warning);
  pass("Official bootstrap, device enrollment, pinned SSH and Herdr streamlocal inventory");
  const initial = await ctx.inspectPlugin(h);
  assert(!initial.error && !initial.found);
  assert(ctx.pluginActions(initial).some((action) => action.install));
  pass("Android discovers Node.js + npm and offers installation on an empty host");
  const managed = !!process.env.PLUGIN_OFFLINE_CACHE;
  if (managed) {
    // The disposable mirror holds a fixture commit in place of the pinned upstream one.
    const mirror = require("node:child_process").execFileSync("git",
      ["-C", home + "/mirror/ZingerLittleBee/Heeler.git", "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    vm.runInContext("pinnedPlugin.commit = " + JSON.stringify(mirror), ctx);
    const install = ctx.pluginActions(initial).find((action) => action.install);
    await ctx.runPluginAction(h, endpoint(h), install);
    const { found } = await ctx.inspectPlugin(h);
    assert.equal(found.enabled, true);
    assert.equal(found.source.kind, "github");
    assert.equal(found.plugin_root.startsWith(home + "/.config/herdr/plugins/github-installations/"), true);
    for (const file of [
      "herdr-plugin.toml",
      "src/sidebar-hook.js",
      "src/usage-query.js",
      "package-lock.json",
    ]) {
      assert.deepEqual(
        fs.readFileSync(found.plugin_root + "/" + file),
        fs.readFileSync(home + "/plugin/" + file),
      );
    }
    for (const pkg of ["qrcode", "smol-toml"])
      assert(fs.existsSync(found.plugin_root + "/node_modules/" + pkg + "/package.json"));
    pass("Android invokes Herdr managed install using a file-only Git mirror and real offline npm ci");
    await rpc(h, "plugin.disable", { plugin_id: "heeler" });
  } else {
    // Link the entire manifest offline, including the real startup, action, popup and event handlers.
    await exec(h, "herdr plugin link " + home + "/plugin --disabled");
  }
  const disabled = await ctx.inspectPlugin(h);
  assert.equal(disabled.found.enabled, false);
  assert.equal(disabled.found.source.kind, managed ? "github" : "local");
  assert.equal(disabled.found.version, "0.13.0");
  assert(!ctx.pluginActions(disabled).some((a) => a.install));
  await assert.rejects(ctx.usageReport(h), /启用/);
  pass(
    managed
      ? "Disabled current managed plug-in cannot serve usage and needs no update"
      : "Disabled local plug-in is protected from replacement and cannot serve usage",
  );
  const enable = ctx.pluginActions(disabled).find((action) => action.enable);
  // Register only the legacy ID and a harmless event handler in this private server.
  const oldID = "herdr-mobile.pairing";
  const oldRoot = home + "/legacy";
  fs.mkdirSync(oldRoot);
  const oldManifest = `id = "${oldID}"
name = "Legacy pairing fixture"
version = "0.3.0"
min_herdr_version = "0.7.5"
description = "Offline legacy registration test"
platforms = ["linux"]
[[events]]
on = "pane.agent_status_changed"
command = ["/bin/true"]
`;
  fs.writeFileSync(oldRoot + "/herdr-plugin.toml", oldManifest);
  await exec(h, "herdr plugin link " + oldRoot);
  const conflict = await ctx.inspectPlugin(h);
  assert.equal(conflict.legacy.plugin_id, oldID);
  assert.equal(ctx.pluginActions(conflict).length, 0);
  await assert.rejects(ctx.runPluginAction(h, endpoint(h), enable), /状态已改变/);
  assert.equal((await ctx.inspectPlugin(h)).found.enabled, false);
  pass("An active legacy hook blocks Android enable, including an action prepared before the link");
  await rpc(h, "plugin.disable", { plugin_id: oldID });
  await ctx.runPluginAction(h, endpoint(h), enable);
  const enabled = await ctx.inspectPlugin(h);
  assert.equal(enabled.found.enabled, true);
  assert.equal(enabled.found.events.length, 2);
  pass("Android plugin.enable RPC succeeds and plugin.list confirms full Heeler 0.13.0");
  await rpc(h, "plugin.enable", { plugin_id: oldID });
  const cleanup = ctx.pluginActions(await ctx.inspectPlugin(h)).find((action) => action.cleanup);
  assert(cleanup);
  // Turning off the replacement during confirmation must preserve the only active hook.
  await rpc(h, "plugin.disable", { plugin_id: "heeler" });
  await assert.rejects(ctx.runPluginAction(h, endpoint(h), cleanup), /状态已改变/);
  const unchanged = await ctx.inspectPlugin(h);
  assert.equal(unchanged.legacy.enabled, true);
  assert.equal(unchanged.found.enabled, false);
  await rpc(h, "plugin.enable", { plugin_id: "heeler" });
  await ctx.runPluginAction(h, endpoint(h), cleanup);
  await assert.rejects(ctx.runPluginAction(h, endpoint(h), cleanup), /状态已改变/);
  const { plugins } = await rpc(h, "plugin.list");
  assert.deepEqual(Array.from(plugins, (p) => p.plugin_id), ["heeler"]);
  assert.equal(plugins[0].enabled, true);
  assert.equal(plugins[0].plugin_root, enabled.found.plugin_root);
  assert.equal(fs.readFileSync(oldRoot + "/herdr-plugin.toml", "utf8"), oldManifest);
  pass("Android uninstalls only the legacy registration and preserves the linked source and active Heeler");
  const config = (await exec(h, "herdr plugin config-dir heeler")).trim();
  assert(config.startsWith(home + "/"));
  const logs = async () => (await rpc(h, "plugin.log.list", { plugin_id: "heeler", limit: 20 })).logs;
  const pair = ctx.pluginActions(enabled).find((action) => action.pair);
  await assert.rejects(
    ctx.runPluginAction(h, endpoint(h), pair),
    /plugin_pane_open_failed.*no active workspace/,
  );
  const rejected = await until("empty workspace refusal", async () =>
    (await logs()).find((row) => row.action_id === "pair" && row.status === "failed"),
  );
  assert.match(rejected.stderr, /no active workspace/);
  assert.equal((await logs()).filter((row) => row.action_id === "pair").length, 1);
  pass("Android surfaces asynchronous plugin_pane_open_failed without a workspace or duplicate invocation");
  // Herdr 0.9.5 does not run startup hooks on plugin.enable.
  await assert.rejects(ctx.readPluginFields(h), /sidebar.json/);
  await assert.rejects(ctx.usageReport(h), /插件运行环境尚未初始化|重新启动 Herdr|重启 Herdr/);
  pass("Newly enabled plug-in without startup files reports missing sidebar and usage runtime");
  await stop();
  transcripts();
  await start();
  await until(
    "startup hook",
    () => fs.existsSync(config + "/runtime-node") && fs.existsSync(config + "/sidebar.json"),
  );
  const sidebar = () => JSON.parse(fs.readFileSync(config + "/sidebar.json", "utf8"));
  assert.equal(sidebar().v, 1);
  const runtime = JSON.parse(fs.readFileSync(config + "/runtime.json", "utf8"));
  assert.equal(runtime.env.HOME, home);
  pass("Herdr restart runs the official startup hook, recording an isolated runtime and sidebar v1");
  {
    const { fields } = await ctx.readPluginFields(h);
    assert.deepEqual(Array.from(fields), ["group", "tab", "kind"]);
    pass("Android reads default workspace, tab and agent fields from the live plug-in sidebar");
  }
  async function freshUsage() {
    await ctx.usageReport(h);
    assert.equal(h.usageRefreshing, true, "Expected a new scan before accepting the final report");
    const programs = await until(
      "official usage worker",
      async () => {
        const rows = await ctx.usageReport(h);
        return !h.usageRefreshing && rows;
      },
      12000,
    );
    assert.equal(h.usageSource, "Herdr TUI");
    return programs;
  }
  const programs = await freshUsage();
  for (const [name, count] of [
    ["claude", 137],
    ["codex", 284],
  ]) {
    const usage = programs.find((p) => p.program === name).tokenUsage;
    assert.equal(usage.totals.last30Days.tokens.total, count);
    assert.equal(usage.directories[0].tokens.total, count);
    assert(usage.totals.last30Days.estimatedCostUSD > 0);
  }
  pass("Official usage worker to Android validation over SSH with synthetic Claude 137 and Codex 284 tokens");
  // Age just the cache timestamp, leaving the worker's records and checkpoint intact.
  const { cacheDirectory } = await import(home + "/plugin/src/usage/cache.js");
  const buckets = cacheDirectory(runtime) + "/buckets.json";
  assert(fs.realpathSync(buckets).startsWith(home + "/"));
  const expire = () => {
    const snapshot = JSON.parse(fs.readFileSync(buckets, "utf8"));
    snapshot.generatedAt = new Date(Date.now() - 120000).toISOString();
    fs.writeFileSync(buckets, JSON.stringify(snapshot));
  };
  const sessions = home + "/.codex/sessions";
  const mode = fs.statSync(sessions).mode & 0o777;
  fs.chmodSync(sessions, 0);
  try {
    expire();
    const partial = await freshUsage();
    assert.deepEqual(Array.from(h.usageIncomplete), ["codex"]);
    const failedUsage = partial.find((p) => p.program === "codex").tokenUsage;
    assert.equal(failedUsage.state, "error");
    assert.equal(failedUsage.totals, undefined);
    assert.equal(partial.find((p) => p.program === "claude").tokenUsage.totals.last30Days.tokens.total, 137);
  } finally {
    fs.chmodSync(sessions, mode);
  }
  expire();
  const recovered = await freshUsage();
  assert.deepEqual(Array.from(h.usageIncomplete), []);
  assert.equal(recovered.find((p) => p.program === "codex").tokenUsage.totals.last30Days.tokens.total, 284);
  pass("Unreadable Codex transcripts flag partial usage without stale totals, then recover without double counting");
  fs.writeFileSync(
    home + "/.config/herdr/config.toml",
    '[ui.sidebar.agents]\nrow_gap = 2\n' +
      'rows = [["state_text", "workspace"], [{token = "pane", dim = true}], ["agent"]]\n' +
      '[ui.sidebar.agents.rows_by_agent]\ncodex = [["tab"]]\n',
  );
  fs.renameSync(home + "/echo-agent", home + "/bin/codex");
  const id = await ctx.createPane(h, "herdr", home, "codex", "local-echo");
  const agent = await until(
    "Herdr echo process",
    async () => {
      const { snapshot } = await rpc(h, "session.snapshot");
      if (!snapshot.agents.some((row) => row.pane_id === id && row.agent === "codex" && !row.launch_pending))
        return;
      await ctx.inventory(h);
      return h.items.find((p) => p.id === id && p.agent);
    },
    15000,
  );
  await ctx.promptAgent(agent, "offline");
  await until("echo response", async () => (await ctx.readOutput(agent)).includes("echo=offline"));
  pass("Android starts, prompts and reads an isolated local echo agent over SSH");
  await until("both event handlers", async () => {
    const events = (await logs()).filter((row) => row.event === "pane.agent_status_changed");
    return ["notify", "activity"].every((name) =>
      events.some(
        (row) =>
          row.command.includes("src/" + name + "-hook.js") &&
          row.status === "succeeded" &&
          row.exit_code === 0,
      ),
    );
  });
  pass("Herdr pane.agent_status_changed invokes both official notify and activity hooks successfully");
  assert.equal(sidebar().sidebar.agents.row_gap, 2);
  const refreshed = await ctx.readPluginFields(h);
  assert.deepEqual(Array.from(refreshed.fields), ["group", "pane"]);
  assert.deepEqual(structuredClone(refreshed.rows), [
    [{ token: "workspace" }],
    [{ token: "pane", dim: true }],
  ]);
  assert.equal(refreshed.rowGap, 2);
  assert.equal(refreshed.overrides, 1);
  pass("Live hooks regenerate sidebar.json and Android imports two styled rows without status or agent overrides");
  const message = await ctx.runPluginAction(h, endpoint(h), pair);
  assert.match(message, /查看配对窗口/);
  const actions = (await logs()).filter((row) => row.action_id === "pair");
  assert.equal(actions.length, 1);
  assert.equal(actions[0].status, "succeeded");
  assert.equal(actions[0].exit_code, 0);
  pass("Active workspace receives one successful heeler.pair action, confirmed through the real log");
  await rpc(h, "plugin.disable", { plugin_id: "heeler" });
  await assert.rejects(ctx.runPluginAction(h, endpoint(h), pair), /状态已改变/);
  await assert.rejects(ctx.readPluginFields(h), /启用/);
  assert.equal((await logs()).filter((row) => row.action_id === "pair").length, 1);
  pass("Host-side disable invalidates previous Android actions and blocks stale sidebar reads");
}
run()
  .catch((e) => {
    console.error(String(e.stack).replaceAll(home, "<home>"));
    process.exitCode = 1;
  })
  .finally(async () => {
    finished = true;
    java.stdin.end();
    await stop();
    console.log(passed + " passed");
  });
