/** Run with node tests/functional/session.cjs on Linux with tmux in PATH.
 * A private server and a real control client exercise the exact wire bytes.
 * The only pane runs cat. The test does not need SSH or an Android device. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const { execFileSync, spawn } = require("node:child_process");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const ctx = vm.createContext({ TextEncoder });
vm.runInContext(fs.readFileSync(path.join(__dirname, "../../assets/remote.js"), "utf8"), ctx);
const fields = vm.runInContext("tmuxListFormat", ctx);
const home = fs.mkdtempSync(path.join(os.tmpdir(), "heeler-session-"));
const env = { ...process.env, HOME: home, TMUX_TMPDIR: home, LC_ALL: "C.UTF-8", TERM: "xterm-256color" };
delete env.TMUX;
delete env.TMUX_PANE;
const args = ["-u", "-f", "/dev/null", "-S", path.join(home, "server")];
const tmux = (...argv) => execFileSync("tmux", [...args, ...argv], {
  env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
}).trimEnd();
const pane = () => ctx.fromTmux({ id: "local" }, tmux("list-panes", "-a", "-F", fields))[0];
const setSession = value => tmux("set-option", "-p", "-t", "%0", "@heeler-session", value);
const screen = () => tmux("capture-pane", "-p", "-t", "%0", "-S", "-100");
let client, response = "";
async function until(predicate) {
  for (let i = 0; i < 120; i++) {
    if (predicate()) return;
    await delay(20);
  }
  throw Error("Unexpected tmux state: " + response.slice(-800) + " / " + screen().slice(-400));
}
async function drive(wire, marker, accepted) {
  response = "";
  client.stdin.write(wire + "display-message -p test-complete\n");
  await until(() => response.includes("test-complete"));
  assert.doesNotMatch(response, /%error/);
  if (accepted) {
    assert(!response.includes("heeler-stale"), response);
    await until(() => screen().includes(marker));
  } else {
    assert(response.includes("heeler-stale"), response + "\nPane output:\n" + screen());
    assert(!screen().includes(marker));
  }
}
async function main() {
  tmux("new-session", "-d", "-s", "private", "cat");
  tmux("set-option", "-p", "-t", "%0", "@heeler-status", "state=running:app=claude");
  await until(() => pane().command === "cat");
  client = spawn("tmux", [...args, "-C", "attach-session", "-E", "-t", "private"], { env });
  client.stdout.setEncoding("utf8").on("data", data => response += data);
  client.stderr.setEncoding("utf8").on("data", data => response += data);
  await once(client, "spawn");
  await until(() => response.includes("%session-changed"));
  const record = { session: "s1", file: "/home/test/.claude/projects/test/s1.jsonl", pid: +pane().pid };
  const json = JSON.stringify(record);
  const special = JSON.stringify({ ...record, file: "/名 📎/a'b,\"\\{}; $USER \\$HOME ${var} $_ $0 #{pane_id} #(printf inert) #, #}.jsonl" });
  const cases = ["", "legacy-id_1.2:/+", json, special, "all " + Array.from({length: 95}, (_, i) => String.fromCharCode(32 + i)).join("") + " end"];
  for (const [i, value] of cases.entries()) {
    setSession(value);
    const p = pane();
    assert(p.agent);
    assert.equal(p.tmuxSession, value);
    assert.equal(ctx.tmuxSessionOutput(p), tmux("display-message", "-p", "-t", "%0", "#{@heeler-session}"));
    const wire = ctx.tmuxEncodedInput(p, "ALLOWED-" + i + "\r");
    assert.equal(wire.split("\n").length, 2);
    assert(!wire.includes("#(") && !wire.includes("#{pane_id}") && !wire.includes("$USER"));
    await drive(wire, "ALLOWED-" + i, true);
    const queued = ctx.tmuxEncodedInput(p, "STALE-" + i + "\r");
    setSession(JSON.stringify({ ...record, session: "s2" }));
    assert.equal(p.pid, pane().pid);
    assert.equal(p.command, pane().command);
    await drive(queued, "STALE-" + i, false);
    console.log("PASS unchanged and replaced @heeler-session:", ["empty", "legacy", "JSON", "Unicode and format metacharacters", "printable ASCII"][i]);
  }
  setSession(json);
  const p = pane();
  const parts = ctx.tmuxEncodedInput(p, "x".repeat(512) + "SECOND-CHUNK\r").trimEnd().split("\n");
  assert.equal(parts.length, 2);
  setSession("");
  await drive(parts[1] + "\n", "SECOND-CHUNK", false);
  assert(!screen().includes("STALE-"));
  console.log("PASS cleared session blocks a queued second chunk");
  for (const bad of ["a\nb", "a\rb", "a\0b", "a\tb", "a\x7fb", "\u2028", "\ud800", "x".repeat(8193), {}, null])
    assert.throws(() => ctx.tmuxEncodedInput({ ...p, tmuxSession: bad }, "denied"), /tmux/);
  console.log("PASS invalid or oversized metadata refused before writing");
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  client?.stdin.end();
  try { tmux("kill-server"); } catch {}
  fs.rmSync(home, { recursive: true, force: true });
});
