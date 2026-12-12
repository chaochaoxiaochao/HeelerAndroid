/** Node 22+, POSIX sh. Native calls are mocked except local read-only Helper commands
 * run in a disposable home. No herdr CLI, user profile or network required. */
const assert = require("node:assert/strict"),
  vm = require("node:vm"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  { execFileSync } = require("node:child_process");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "heeler-helper-"));
let bridge,
  checks = 0;
const Android = {
  call(n, op, body) {
    Promise.resolve()
      .then(() => bridge(op, JSON.parse(body)))
      .then(
        (result) => ctx.reply(n, result, null),
        (e) => ctx.reply(n, null, e.message),
      );
  },
};
const ctx = vm.createContext({ console, Intl, Android, window: { Android }, TextDecoder, TextEncoder });
for (const f of ["remote", "core", "plugins", "reports"])
  vm.runInContext(fs.readFileSync("assets/" + f + ".js", "utf8"), ctx, { filename: f + ".js" });
function passed(label) {
  console.log("PASS " + label);
  checks++;
}
function program(name, refreshing = false) {
  return JSON.stringify({ version: 1, programs: [{ program: name }], refreshing });
}
const tui = "Herdr TUI",
  core = "Herdr Core",
  tmux = "Tmux";
const h = {
  name: "test",
  id: "fixture",
  online: true,
  addr: "localhost",
  fp: "fp",
  socket: "/tmp/fake",
  backends: [tui, core, tmux],
  coreSession: "a b'中文",
};
const endpoint = () => vm.runInContext("pluginEndpoint(h)", Object.assign(ctx, { h }));
const current = {
  plugin_id: "heeler",
  version: "0.13.0",
  plugin_root: "/test",
  source: { kind: "github", owner: "ZingerLittleBee", repo: "Heeler" },
};
const old = { ...current, version: "0.12.0", enabled: false };
(async () => {
  try {
    const base = path.join(home, ".local/share/heeler/host-helper"),
      app = path.join(base, "app");
    fs.mkdirSync(app, { recursive: true });
    fs.writeFileSync(path.join(app, "version.json"), '{"version":"0.5.23"}');
    fs.writeFileSync(path.join(app, "main.js"), "");
    fs.writeFileSync(
      path.join(app, "usage-query.js"),
      "console.log(JSON.stringify({version:1,programs:[{program:process.argv[4]}]}));",
    );
    const local = (cmd) =>
      execFileSync("/bin/sh", ["-c", cmd], {
        cwd: home,
        env: {
          HOME: home,
          PATH: path.dirname(process.execPath) + ":/usr/bin:/bin",
          XDG_DATA_HOME: "relative",
        },
        stdio: ["ignore", "pipe", "pipe"],
        encoding: "utf8",
      });
    let installed = [old];
    bridge = (op, b) => (op === "rpc" ? { plugins: installed } : local(b.cmd));
    const runtime = (dir) => {
      const target = path.join(base, dir);
      fs.mkdirSync(target, { recursive: true });
      fs.writeFileSync(path.join(target, "runtime-node"), process.execPath + "\n");
    };
    runtime("tmux/default");
    const probe = await ctx.inspectPlugin(h);
    assert.equal(probe.helper, "0.5.23");
    assert.equal(probe.helperStates[0].state, "missing");
    assert.equal(probe.helperStates[1].state, "ready");
    const result = await ctx.usageReport(h);
    assert.equal(result.length, 1);
    assert.equal(result[0].program, "--tmux=default");
    assert.equal(h.usageSource, tmux);
    passed("Disabled TUI + absent Core runtime => only tmux Helper on the same host");
    runtime("sessions/" + h.coreSession);
    assert.equal((await ctx.usageReport(h))[0].program, "--session=" + h.coreSession);
    assert.equal(h.usageSource, core);
    passed("Recovered Core runtime wins in discovery order; CJK/apostrophe/space argument preserved");
    await assert.rejects(ctx.helperUsage({ ...h, coreSession: "../unsafe" }, "UTC"), /无效/);
    await assert.rejects(ctx.usageReport({ ...h, backends: ["SSH"] }), /未检测到/);
    passed("No arbitrary directory traversal or fabricated tmux on an SSH-only host");
    installed = [current];
    let sources = [];
    const run = async (outputs) => {
      sources = [];
      bridge = (op, b) => {
        if (op === "rpc") return { plugins: installed };
        const source = b.cmd.includes("--tmux") ? tmux : b.cmd.includes("--session") ? core : tui;
        sources.push(source);
        if (typeof outputs[source] !== "string") throw Error("unavailable");
        return outputs[source];
      };
      return ctx.usageReport(h);
    };
    assert.equal((await run({ [tui]: program("first"), [tmux]: program("other") }))[0].program, "first");
    assert.deepEqual(sources, [tui]);
    passed("Fresh plugin result avoids extra reads or double-counting");
    assert.equal(
      (await run({ [tui]: program("stale", true), [core]: program("fresh") }))[0].program,
      "fresh",
    );
    assert.equal(h.usageRefreshing, false);
    assert.equal((await run({ [core]: program("pending", true) }))[0].program, "pending");
    assert.equal(h.usageRefreshing, true);
    passed("Ready Helper outranks refreshing plugin; only available refreshing reading retained");
    assert.equal(
      (
        await run({
          [tui]: '{"version":2,"programs":[]}',
          [core]: '{"programs":[{"program":"bad","tokenUsage":{"daily":[{"date":"2026-02-31"}]}}]}',
          [tmux]: program("valid"),
        })
      )[0].program,
      "valid",
    );
    await assert.rejects(run({}), /Herdr TUI.*Herdr Core.*Tmux/);
    passed("Unavailable or malformed reports fail over, all failures identify each source");
    let pendingResolve;
    const delayed = ctx.backendUsage(h, () => new Promise((resolve) => (pendingResolve = resolve)));
    await run({ [tui]: program("now") });
    pendingResolve({ programs: [{ program: "old" }] });
    await assert.rejects(delayed, /已改变/);
    assert.equal(h.usageSource, tui);
    passed("A superseded read cannot publish stale source or values");
    const actions = (extra = {}) =>
      Array.from(ctx.pluginActions({ node: "v22.1.0", npm: true, ...extra }), (a) => a.name);
    assert.deepEqual(actions(), ["安装插件"]);
    for (const req of [{ npm: false }, { node: "v18.0.1" }, { error: "offline" }, { legacy: true }])
      assert.deepEqual(actions(req), []);
    for (const found of [
      current,
      { ...current, version: "0.13-beta" },
      { ...current, version: "1.0" },
      { ...old, warnings: ["manifest unavailable: missing"] },
      { ...old, source: { kind: "local" } },
      { ...old, source: { ...old.source, owner: "Fork" } },
      { ...old, version: "???" },
    ])
      assert.ok(!actions({ found }).some((a) => a.includes("更新")));
    assert.deepEqual(actions({ found: old }), ["更新并启用插件", "启用插件"]);
    passed(
      "Installation requires Node 20+, npm, successful listing and no legacy hook; no replacement of local, fork, newer or unverified source",
    );
    installed = [old];
    let mutations = [];
    const command = (op, b) => {
      if (op === "rpc" && b.method === "plugin.list") return { plugins: installed };
      if (op === "rpc" && b.method === "plugin.enable") {
        assert.deepEqual(b.params, { plugin_id: "heeler" });
        mutations.push("enable");
        installed = [current];
        return {};
      }
      if (op === "exec" && b.cmd.includes("plugin install")) {
        mutations.push("install");
        installed = [{ ...current, enabled: false }];
        return "";
      }
      if (op === "exec" && b.cmd.includes("command -v npm"))
        return 'v22.1.0\nnpm\nready\nready\n{"version":"0.5.23"}';
      throw Error("unexpected operation");
    };
    bridge = command;
    const update = ctx.pluginActions(await ctx.inspectPlugin(h))[0];
    h.report = ["stale"];
    const job = ctx.runPluginAction(h, endpoint(), update);
    await assert.rejects(ctx.runPluginAction(h, endpoint(), update), /正在执行/);
    await job;
    assert.deepEqual(mutations, ["install", "enable"]);
    assert.equal(h.report, null);
    await assert.rejects(ctx.runPluginAction(h, endpoint(), update), /已改变/);
    assert.deepEqual(mutations, ["install", "enable"]);
    passed(
      "Confirmed update uses one install then plugin.enable RPC, post-checks state, invalidates cache and refuses stale retry",
    );
    installed = [old];
    mutations = [];
    bridge = (op, b) => {
      if (b.cmd?.includes("plugin install")) {
        mutations.push("install");
        throw Error("connection lost");
      }
      return command(op, b);
    };
    await assert.rejects(ctx.runPluginAction(h, endpoint(), update), /lost/);
    assert.deepEqual(mutations, ["install"]);
    ctx.hosts = [h];
    bridge = (op, b) => {
      if (b.method === "plugin.list") ctx.hosts = [{ ...h, user: "other" }];
      return command(op, b);
    };
    await assert.rejects(ctx.runPluginAction(h, endpoint(), update), /已改变/);
    assert.deepEqual(mutations, ["install"]);
    ctx.hosts = [h];
    const before = endpoint();
    h.socket = "/changed";
    await assert.rejects(ctx.runPluginAction(h, before, update), /已改变/);
    assert.deepEqual(mutations, ["install"]);
    passed("Uncertain install is neither retried nor followed by enable; changed endpoint refused");
    console.log(checks + " checks passed");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
