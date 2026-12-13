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
  name: "heeler",
  enabled: true,
  manifest_path: "/test/herdr-plugin.toml",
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
    const failed = { program: "codex", tokenUsage: { state: "error", reason: "worker failed" } };
    const broken = JSON.stringify({ version: 1, programs: [failed] });
    const partial = JSON.stringify({ version: 1, programs: [failed, { program: "claude", tokenUsage: { state: "ok" } }] });
    for (const report of [broken, partial]) {
      assert.equal((await run({ [tui]: report, [core]: program("complete") }))[0].program, "complete");
      assert.equal(h.usageSource, core);
      assert.deepEqual(Array.from(h.usageIncomplete), []);
    }
    await assert.rejects(run({ [tui]: broken }), /所有程序的用量读取失败/);
    assert.equal((await run({ [tui]: partial })).length, 2);
    assert.deepEqual(Array.from(h.usageIncomplete), ["codex"]);
    passed("Worker errors fall back to a complete source and flag partial readings without merging");
    let finish;
    const stale = ctx.backendUsage(h, () => new Promise(resolve => { finish = resolve; }));
    h.report = [{program:"previous"}];
    ctx.invalidateUsage(h);
    finish({ programs: [{program:"old"}] });
    await assert.rejects(stale, /已改变/);
    assert.equal(h.report, null);
    assert.equal(h.usageSource, "");
    assert.deepEqual(Array.from(h.usageIncomplete), []);
    passed("Reconnect invalidates cached usage and outstanding reads for the same endpoint");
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
      if (op === "exec" && b.cmd.includes("FETCH_HEAD:herdr-plugin.toml")) return 'version = "0.13.0"';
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
    for (const enabled of [undefined, null, "true"]) {
      installed = [{ ...current, enabled }];
      const state = await ctx.inspectPlugin(h);
      assert.match(state.error, /无法确认/);
      assert.deepEqual(actions(state), []);
      assert.throws(() => ctx.verifyPluginChange(update, { found: old }, { found: installed[0] }), /未确认/);
    }
    installed = [old];
    bridge = (op, b) => {
      if (b.method === "plugin.enable") {
        installed = [{ ...current, enabled: undefined }];
        return {};
      }
      return command(op, b);
    };
    await assert.rejects(ctx.runPluginAction(h, endpoint(), update), /无法确认/);
    assert.deepEqual(mutations, ["install"]);
    passed("Missing or invalid enabled flag cannot confirm an update, show pairing or offer further actions");
    mutations = [];
    installed = [old];
    bridge = command;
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
    // The real preflight script, pointed exclusively at a local branch.
    const repo = path.join(home, "source");
    fs.mkdirSync(repo);
    fs.writeFileSync(
      path.join(repo, "herdr-plugin.toml"),
      'id = "heeler"\nversion = "0.13.0"\n[info]\nversion = "0.2"',
    );
    local(
      "cd source && git init -q -b plugin && git add herdr-plugin.toml && git -c user.name=Test -c user.email=test@example.invalid commit -qm fixture",
    );
    bridge = (op, b) => {
      assert.equal(op, "exec");
      const url = "https://github.com/ZingerLittleBee/Heeler.git";
      assert.ok(b.cmd.includes(url));
      return local(b.cmd.replace(url, "file://" + repo));
    };
    assert.equal(await ctx.publishedPluginVersion(h), "0.13.0");
    passed(
      "Official branch preflight shell reads a local Git manifest without confusing nested version keys",
    );
    for (const manifest of [
      '[section]\nversion = "9.9.9"',
      'version = "0.11.5"',
      'version = "not-a-version"',
      null,
    ]) {
      bridge = (op, b) => {
        if (b.cmd?.includes("FETCH_HEAD:herdr-plugin.toml")) {
          if (!manifest) throw Error("offline");
          return manifest;
        }
        return command(op, b);
      };
      await assert.rejects(ctx.runPluginAction(h, endpoint(), update), /未执行更新|已取消更新/);
    }
    assert.deepEqual(mutations, ["install"]);
    passed("Unreadable, malformed or older published manifests cannot trigger updates");
    bridge = (op, b) => {
      if (b.cmd?.includes("FETCH_HEAD:herdr-plugin.toml")) installed = [{ ...old, version: "0.11.0" }];
      return command(op, b);
    };
    await assert.rejects(ctx.runPluginAction(h, endpoint(), update), /状态已改变/);
    assert.deepEqual(mutations, ["install"]);
    installed = [old];
    bridge = (op, b) => {
      if (b.cmd?.includes("plugin install")) {
        installed = [{ ...current, enabled: false, source: { kind: "local" } }];
        return "";
      }
      return command(op, b);
    };
    await assert.rejects(ctx.runPluginAction(h, endpoint(), update), /本地链接/);
    assert.deepEqual(mutations, ["install"]);
    passed(
      "Registry rechecked after branch lookup and before enable, even when the new version number matches",
    );
    installed = [old];
    bridge = (op, b) => {
      if (b.method === "plugin.enable") {
        installed = [current];
        mutations.push("enable");
        throw Error("lost response");
      }
      return command(op, b);
    };
    assert.match(await ctx.runPluginAction(h, endpoint(), update), /已重新检查/);
    assert.deepEqual(mutations, ["install", "install", "enable"]);
    passed("Lost reply reconciled by registry read without a duplicate enable");
    const legacy = { plugin_id: "herdr-mobile.pairing", name: "Pairing", version: "0.3.0", enabled: true,
      plugin_root: "/legacy", manifest_path: "/legacy/herdr-plugin.toml" };
    assert.deepEqual(actions({ found: old, legacy }), []);
    assert.deepEqual(actions({ found: current, legacy }), ["移除旧版插件", "在电脑上显示配对码"]);
    installed = [current, legacy];
    bridge = (op, b) => {
      if (b.cmd?.includes("plugin uninstall")) {
        assert.ok(b.cmd.endsWith("plugin uninstall herdr-mobile.pairing"));
        mutations.push("remove");
        installed = [current];
        return "";
      }
      return command(op, b);
    };
    const cleanup = ctx.pluginActions(await ctx.inspectPlugin(h)).find((a) => a.cleanup);
    await ctx.runPluginAction(h, endpoint(), cleanup);
    assert.equal(mutations.at(-1), "remove");
    await assert.rejects(ctx.runPluginAction(h, endpoint(), cleanup), /状态已改变/);
    installed = [current, { ...current }];
    assert.match((await ctx.inspectPlugin(h)).error, /无法确认/);
    passed("Legacy cleanup requires a verified enabled replacement; stale or ambiguous registries rejected");
    installed = [current];
    const pair = ctx.pluginActions(await ctx.inspectPlugin(h)).find((a) => a.pair);
    const log = { plugin_id: "heeler", log_id: "pairID", status: "running" };
    let finished = {
      ...log,
      status: "failed",
      exit_code: 1,
      stderr: JSON.stringify({ error: { code: "plugin_pane_open_failed", message: "no active workspace" } }),
    };
    let invokes = 0;
    bridge = (op, b) => {
      if (b.cmd?.includes("invoke heeler.pair")) {
        invokes++;
        return JSON.stringify({ result: { log } });
      }
      if (b.method === "plugin.log.list")
        return { logs: [{ ...log, log_id: "unrelated", status: "succeeded" }, finished] };
      return command(op, b);
    };
    await assert.rejects(ctx.runPluginAction(h, endpoint(), pair), /工作区.*\nplugin_pane_open_failed/);
    finished = { ...log, status: "succeeded" };
    assert.match(await ctx.runPluginAction(h, endpoint(), pair), /配对窗口/);
    finished = log;
    assert.match(await ctx.runPluginAction(h, endpoint(), pair), /已请求配对/);
    assert.equal(invokes, 3);
    passed(
      "Asynchronous pairing failure, success and pending states follow the exact invocation log without retries",
    );
    const sidebar = {
      v: 1,
      sidebar: {
        agents: {
          rows: [
            [{ token: "state_icon" }, { token: "workspace" }, { token: "tab" }],
            [{ token: "agent" }],
            [{ token: "state_text" }],
          ],
          rows_by_agent: { pi: [] },
        },
      },
      diagnostics: [],
    };
    const file = path.join(home, "sidebar.json");
    fs.writeFileSync(file, JSON.stringify(sidebar));
    const cli = path.join(home, "Herdr fixture's CLI");
    fs.writeFileSync(cli, '#!/bin/sh\ntest "$*" = "plugin config-dir heeler" && echo "$HOME"\n', {
      mode: 0o700,
    });
    const fieldHost = { ...h, herdr: cli };
    bridge = (op, b) => (op === "exec" ? local(b.cmd) : command(op, b));
    const resultFields = await ctx.readPluginFields(fieldHost);
    assert.deepEqual(Array.from(resultFields.fields), ["group", "tab", "kind"]);
    assert.deepEqual(Array.from(resultFields.skipped), []);
    assert.equal(resultFields.overrides, 1);
    const wire = (agents, sort = "workspaces") => ({
      v: 1, agent_panel_sort: sort, sidebar: { agents },
    });
    const mixed = ctx.pluginSidebar(JSON.stringify(wire({
      row_gap: 65535,
      rows: [
        [{ token: "machine" }, { token: "future" }, { token: "state_text" },
          { token: "$branch", dim: true, fg: "#AbC", bold: false, rules: [{ hide: true }] }],
        [{ token: "pane", fg: "red", dim: false }, { token: "terminal_title_stripped" }],
        [{ token: "agent" }],
      ],
    })));
    assert.deepEqual(JSON.parse(JSON.stringify(mixed)), {
      fields: ["$branch", "pane", "terminal_title_stripped"],
      rows: [[{ token: "$branch", fg: "#AbC", bold: false, dim: true }],
        [{ token: "pane", dim: false }, { token: "terminal_title_stripped" }]],
      rowGap: 65535, skipped: ["machine", "future"], overrides: 0,
    });
    const details = ctx.fromSnapshot(fieldHost, {
      workspaces: [{ workspace_id: "w", label: "Project" }],
      tabs: [{ tab_id: "t", workspace_id: "w", label: "1" }],
      agents: [
        { pane_id: "a", agent: "codex", display_agent: "Review", terminal_title: "✳ Check",
          tokens: { branch: "main" } },
        { pane_id: "b", agent: "codex", terminal_title: "✳NoSpace" },
        { pane_id: "c", agent: "codex", terminal_title: "Raw", terminal_title_stripped: "" },
      ],
      panes: ["a", "b", "c"].map(pane_id => ({ pane_id, workspace_id: "w", tab_id: "t", label: "Pane" })),
    });
    assert.deepEqual(JSON.parse(JSON.stringify(details[0].sidebar)), {
      workspace: "Project", tab: null, pane: "Pane", agent: "Review", terminal_title: "✳ Check",
      terminal_title_stripped: "Check", tokens: { branch: "main" },
    });
    assert.equal(details[1].sidebar.terminal_title_stripped, "✳NoSpace");
    assert.equal(details[2].sidebar.terminal_title_stripped, "");
    passed("Sidebar preserves styled tokens and wire titles, skips unknown names and automatic tab labels");
    // Optional official fixture checkout. The normal CI run stays self-contained.
    if (process.env.HEELER_IOS) {
      const vectors = JSON.parse(fs.readFileSync(
        path.join(process.env.HEELER_IOS, "plugin/test-vectors/sidebar-layout-v1.json"), "utf8",
      ));
      for (const { name, snapshot } of vectors.valid) {
        const result = ctx.pluginSidebar(JSON.stringify(snapshot));
        const expected = snapshot.sidebar.agents.rows.slice(0, 2).map(row => row
          .filter(item => !["state_icon", "state_text", "machine"].includes(item.token))
          .map(({ rules, ...field }) => field));
        while (expected.length < 2) expected.push([]);
        assert.deepEqual(JSON.parse(JSON.stringify(result.rows)), expected, name);
        assert.equal(result.rowGap, snapshot.sidebar.agents.row_gap, name);
      }
      for (const { name, snapshot } of vectors.invalid)
        assert.throws(() => ctx.pluginSidebar(JSON.stringify(snapshot)), /配置/, name);
      passed(`Official sidebar vectors: ${vectors.valid.length} layouts and ${vectors.invalid.length} diagnostics`);
    }
    for (const broken of [
      { ...sidebar, v: 2 },
      wire({}), wire({ rows: [] }, "invalid"), wire({ rows: [], row_gap: -1 }),
      wire({ rows: [], row_gap: 65536 }), wire({ rows: [], row_gap: 1.5 }),
      wire({ rows: [], rows_by_agent: { pi: Array(17).fill([]) } }),
      wire({ rows: [], trailing: [[{ token: "tab", bold: "yes" }]] }),
      wire({ rows: [[{ token: "agent", dim: "true" }]] }),
      wire({ rows: [[], [], [{ token: "future", fg: 7 }]] }),
      { ...sidebar, diagnostics: ["parse_error"] },
      { v: 1, sidebar: { agents: { rows: [Array(17).fill({ token: "agent" })] } } },
    ]) {
      fs.writeFileSync(file, JSON.stringify(broken));
      await assert.rejects(ctx.readPluginFields(fieldHost), /无法读取|配置|无效/);
    }
    installed = [{ ...current, version: "0.3.9" }];
    await assert.rejects(ctx.readPluginFields(fieldHost), /0.4.0/);
    passed(
      "Sidebar v1 read from a quoted CLI path, two default rows only; diagnostics, oversized rows, unknown schema and old plugin blocked",
    );
    installed = [old];
    ctx.hosts = [h];
    bridge = (op, b) => {
      if (b.method === "plugin.list") ctx.hosts = [{ ...h, user: "other" }];
      return command(op, b);
    };
    await assert.rejects(ctx.runPluginAction(h, endpoint(), update), /已改变/);
    assert.equal(mutations.at(-1), "remove");
    ctx.hosts = [h];
    const before = endpoint();
    h.socket = "/changed";
    await assert.rejects(ctx.runPluginAction(h, before, update), /已改变/);
    assert.equal(mutations.at(-1), "remove");
    passed("Uncertain install is neither retried nor followed by enable; changed endpoint refused");
    console.log(checks + " checks passed");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
