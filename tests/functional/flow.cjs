const fs = require("node:fs"),
  os = require("node:os"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
const { spawn } = require("node:child_process"),
  { createInterface } = require("node:readline");
const [home, port, fp] = process.argv.slice(2),
  ios = process.env.HEELER_IOS;
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const cp = [home, "libs/*", process.env.JSON_JAR, process.env.KOTLIN_STDLIB].filter(Boolean).join(":");
const java = spawn(
  "java",
  ["-ea", "-cp", cp, "dev.heeler.Bridge", home],
  { stdio: ["pipe", "pipe", "inherit"] },
);
let complete = false;
java.on("exit", code => {
  if (code !== 0 || !complete) {
    console.error("Transport subprocess stopped before clean completion or returned an error");
    process.exitCode = 1;
  }
});
const Android = {
  call(n, op, args) {
    java.stdin.write(JSON.stringify({ n, op, args: JSON.parse(args) }) + "\n");
  },
};
const ctx = vm.createContext({
  Android,
  window: { Android },
  atob,
  TextDecoder,
  TextEncoder,
  Intl,
  setTimeout,
  console,
  crypto: require("node:crypto").webcrypto,
  localStorage: {},
});
vm.runInContext(fs.readFileSync("assets/remote.js", "utf8"), ctx);
createInterface({ input: java.stdout }).on("line", (line) => {
  let { n, data, error } = JSON.parse(line);
  ctx.reply(n, data, error);
});
let passed = 0,
  failed = 0;
async function test(label, fn) {
  try {
    await fn();
    console.log("PASS", label);
    passed++;
  } catch (e) {
    console.error("FAIL", label, String(e.message).replaceAll(home, "<home>").slice(0, 500));
    failed++;
    process.exitCode = 1;
  }
}
const { call, pairing, inventory, readOutput, promptAgent, attachCommand, createPane } = ctx;
const run = (cmd) => call("exec", { cmd });
const rpc = (method, params = {}) => call("rpc", { method, params });
async function pty(cmd, send, expect) {
  const text = await call("pty", { cmd, send, expect });
  if (!text.includes(expect))
    throw Error("Missing PTY output " + expect + " in " + JSON.stringify(text.slice(-400)));
}
async function check() {
  const { beginPairing } = await import(ios + "/plugin/src/pairing-session.js");
  const { encodePairingCode } = await import(ios + "/plugin/src/envelope.js");
  const pending = await beginPairing({ home, stateDir: home + "/state" });
  const payload = {
    username: os.userInfo().username,
    addresses: ["127.0.0.1"],
    port: Number(port),
    hostKeyFingerprint: fp,
    expiresAt: pending.expiresAt,
    bootstrapSeed: pending.seed,
  };
  const code = encodePairingCode(payload);
  const config = pairing(code);
  config.addr = config.addrs[0];
  await test("Heeler plugin bootstrap → Android decode → SSH forced command enroll & revoke", async () => {
    assert.equal(config.fp, fp);
    assert.equal(await call("enroll", config), true);
  });
  if (failed) return;
  let h;
  await test("Newly enrolled device authenticates with pinned host and isolated home", async () => {
    h = { id: "test", online: true, ...(await call("login", {})) };
    assert.equal(h.home, home);
    assert.equal(h.socket, home + "/.config/herdr/herdr.sock");
  });
  if (failed) return;
  await test("SFTP binary round trip, private directory and path normalization", async () =>
    assert(await call("sftp", {})));
  if (!failed)
    await test("SFTP over 64 MiB rejected with partial-file cleanup", async () =>
      assert(await call("oversize", {})));
  await test("PTY window-change 80×24 → 90×28", () => pty("read word; stty size", "run\r", "28 90"));
  await test("PTY immediate input before reader starts and before first output", async () => {
    const out = await call("pty", {
      cmd: "sleep .2;read word;echo immediate=$word",
      immediate: "test\r",
      expect: "immediate=test",
    });
    assert(out.includes("immediate=test"));
  });
  await test("SSH nonzero exit propagates stderr", async () =>
    assert.rejects(run("echo controlled-error >&2;exit 4"), /controlled-error/));
  await test("Real Herdr session.snapshot through SSH streamlocal", async () => {
    const r = await rpc("session.snapshot");
    assert(Array.isArray(r.snapshot.panes));
  });
  await test("Herdr malformed method rejected by server, later requests still usable", async () => {
    await assert.rejects(rpc("private.test.invalid"));
    assert((await rpc("session.snapshot")).snapshot);
  });
  await test("Remote exec 8 MiB response limit and channel recovery", async () => {
    await assert.rejects(run("head -c 8388609 /dev/zero"), /8 MiB/);
    assert.equal(await run("printf recovered"), "recovered");
  });
  await test("Codex exact transcript lookup and user/assistant filtering", async () => {
    const dir = home + "/.codex/sessions/2026",
      id = "fixture-codex-1234";
    fs.mkdirSync(dir, { recursive: true });
    const path = dir + "/rollout-local-" + id + ".jsonl";
    const row = (role, text) =>
      JSON.stringify({
        type: "response_item",
        payload: {
          type: "message",
          role,
          content: [{ type: role === "user" ? "input_text" : "output_text", text }],
        },
      }) + "\n";
    fs.writeFileSync(path, row("user", "问题") + row("system", "skip") + row("assistant", "方案"));
    let p = { host: h, session: { agent: "codex", kind: "id", value: id } };
    assert.deepEqual(
      Array.from(await ctx.transcript(p), (r) => r.text),
      ["问题", "方案"],
    );
    fs.appendFileSync(path, row("user", "继续"));
    assert.deepEqual(
      Array.from(await ctx.transcript(p), (r) => r.text),
      ["问题", "方案", "继续"],
    );
  });
  await test("Claude transcript using absolute session path, avoiding unrelated files", async () => {
    const dir = home + "/.claude/projects/local",
      path = dir + "/fixture-claude-1234.jsonl";
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path,
      JSON.stringify({
        type: "assistant",
        message: { role: "assistant", content: [{ type: "text", text: "Hello" }] },
      }),
    );
    const p = { host: h, session: { agent: "claude", kind: "path", value: path } };
    assert.equal((await ctx.transcript(p))[0].text, "Hello");
    assert.equal(
      await ctx.transcript({
        host: h,
        session: { agent: "claude", kind: "path", value: dir + "/../another.jsonl" },
      }),
      null,
    );
  });
  await test("Herdr linked plugin.list + official usage-query.js on an empty isolated account", async () => {
    // Local link only. Keep original program, omit the sidebar startup hook and npm build.
    const root = home + "/usage-plugin";
    fs.mkdirSync(root);
    fs.cpSync(ios + "/plugin/src", root + "/src", { recursive: true });
    fs.copyFileSync(ios + "/plugin/package.json", root + "/package.json");
    fs.writeFileSync(
      root + "/herdr-plugin.toml",
      fs.readFileSync(ios + "/plugin/herdr-plugin.toml", "utf8").split("[[build]]")[0],
    );
    await run("herdr plugin link " + root + " --enabled");
    const configDir = (await run("herdr plugin config-dir heeler")).trim();
    assert(configDir.startsWith(home + "/"));
    const { writeUsageRuntime } = await import(root + "/src/usage/runtime-record.js");
    writeUsageRuntime(
      { HOME: home, PATH: "/usr/bin:/bin" },
      { configDir, stateDir: home + "/usage-state", node: process.execPath, herdr: home + "/bin/herdr" },
    );
    const results = await ctx.usageReport(h);
    assert(Array.isArray(results) && results.some((x) => x.program === "codex"));
  });
  let cwd = home + "/work space";
  await test("Git shortstat extraction in working directory with spaces", async () => {
    await run(
      "cd '" +
        cwd +
        "' && git init -q && printf 'one\\ntwo\\n' > file && git add file && git -c user.email=local@example.invalid -c user.name=local commit -qm start && printf 'one\\nthree\\nfour\\n' > file",
    );
    const git = vm.runInContext("git", ctx);
    assert.match(
      await git({ host: h, cwd }, "diff --no-ext-diff --shortstat HEAD --"),
      /2 insertions.*1 deletion/,
    );
  });
  for (const backend of ["tmux", "herdr"]) {
    let pane;
    await test(backend + " create workspace + inventory + shell cwd with spaces", async () => {
      let id = await createPane(h, backend, cwd, undefined, "shell");
      await delay(500);
      await inventory(h);
      if (!h.online || h.warning) throw Error(h.warning);
      pane = h.items.find((p) => p.id === id && p.backend === backend);
      assert(pane, "new pane not listed");
      assert.equal(pane.cwd, cwd);
    });
    if (pane) {
      await test(backend + " PTY attach and input", async () => {
        const input = "printf 'result=%s\\n' ok\r";
        if (backend !== "tmux") return pty(attachCommand(pane), input, "result=ok");
        const tid = "tmux-ssh";
        const cmd = attachCommand(pane, false, tid);
        const send = ctx.tmuxEncodedInput(pane, input);
        const parse = ctx.tmuxOutput(tid);
        try {
          const data = await call("pty", { cmd, send, expect: "result=ok" });
          const decoded = Buffer.from(parse(Buffer.from(data))).toString("utf8");
          assert(decoded.includes("result=ok"), JSON.stringify(data.slice(-500)));
        } finally {
          ctx.forgetTmux(tid);
        }
      });
      await test(backend + " second terminal in existing workspace", async () => {
        const id = await createPane(h, backend, cwd, undefined, "second", pane.workspace);
        await delay(500);
        await inventory(h);
        assert(h.items.some((p) => p.id === id && p.backend === backend && p.workspace === pane.workspace));
      });
    }
    let agent;
    await test(backend + " agent.start with isolated local echo fixture", async () => {
      const id = await createPane(h, backend, cwd, "codex", "echo-fixture");
      await delay(800);
      await inventory(h);
      agent = h.items.find((p) => p.id === id && p.backend === backend && p.agent);
      assert(
        agent,
        "agent not detected: " + JSON.stringify(h.items.map((p) => [p.id, p.kind, p.agent, p.backend])),
      );
    });
    if (agent) {
      await test(backend + " agent prompt/read including UTF-8 and apostrophe", async () => {
        const message = "Hello 世界, let's test";
        await promptAgent(agent, message);
        await delay(700);
        const value = await readOutput(agent);
        assert(value.includes("agent-response=" + message), value.slice(-350));
      });
      if (backend === "tmux")
        await test("tmux rejects stale process, control characters and stale foreground identity", async () => {
          await assert.rejects(promptAgent({ ...agent, pid: "123456789" }, "stale pid"));
          await assert.rejects(promptAgent(agent, "ctrl\x03"));
          await assert.rejects(promptAgent({ ...agent, command: "bash" }, "stale process"));
          assert(!/stale pid|ctrl|stale process/.test(await readOutput(agent)));
        });
      if (backend === "tmux")
        await test(backend + " @heeler-status blocked transition", async () => {
          await run(
            "tmux set-option -p -t " +
              agent.id +
              " @heeler-status 'state=blocked:app=codex:turn=1:blocked=1'",
          );
          await inventory(h);
          assert.equal(h.items.find((p) => p.key === agent.key).status, "blocked");
          await assert.rejects(promptAgent(agent, "stale blocked"));
          await assert.rejects(
            promptAgent(
              h.items.find((p) => p.key === agent.key),
              "now blocked",
            ),
          );
          assert(!/stale blocked|now blocked/.test(await readOutput(agent)));
        });
    }
  }
  await test("Both backend inventories merge", async () => {
    await inventory(h);
    assert(h.backends.includes("Herdr TUI") && h.backends.includes("Tmux"), JSON.stringify(h.backends));
  });
}
check()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    console.log(passed + " passed, " + failed + " failed");
    complete = true;
    if (passed !== 27 || failed) process.exitCode = 1;
    java.stdin.end();
  });
