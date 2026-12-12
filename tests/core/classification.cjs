// Construct the classification matrix from invented launch and report combinations.
// No process snapshots, host paths, environment variables or execution logs.
const cases = [];
const commands = ["codex", "claude", "pi", "opencode", "droid", "omp", "gemini", "cursor"];
for (const kind of commands) {
  const app = kind === "claude" ? "claude-code" : kind;
  for (const [state, status] of Object.entries({
    idle: "idle", done: "idle", working: "working", blocked: "blocked", error: "error", other: "unknown"
  })) {
    for (const argv of [[kind], ["node", kind], [kind + ".exe"]]) {
      cases.push({
        name: argv.join(" ") + " " + state,
        record: { argv, status: { app, state } },
        expected: { kind, known: true, status }
      });
    }
  }
  const launch = { argv: [kind], status: { app, state: "working" } };
  cases.push(
    { name: kind + " finished", record: { ...launch, state: "finished" }, expected: null },
    { name: kind + " restarting", record: { ...launch, state: "live", reason: "restart" }, expected: null },
    { name: kind + " returned to shell", record: launch, foregroundEvents: [{ name: "sh" }], expected: null },
    { name: kind + " no report", record: { argv: [kind] }, expected: { kind, known: true, status: "unknown" } },
    { name: kind + " stale report", record: { argv: [kind], status: { app: kind === "pi" ? "codex" : "pi", state: "working" } }, expected: { kind, known: true, status: "unknown" } }
  );
}
for (const name of ["sh", "bash", "zsh", "fish", "pwsh", "cmd"]) {
  cases.push({ name, record: { argv: [name], status: { app: "codex", state: "working" } }, expected: null });
}
cases.push(
  { name: "unknown program", record: { argv: ["sample-tool"] }, expected: null },
  { name: "generic kind", record: { argv: ["sample-tool"], status: { app: "TEST..Tool", state: "error" } },
    expected: { kind: "test-tool", known: false, status: "error" } }
);
module.exports = { cases };
