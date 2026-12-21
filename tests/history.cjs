// Isolated local HOME, temporary tmux server, fake CLIs. No real credentials or account.
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { execFileSync } = require("node:child_process");
const vm = require("node:vm"),
  assert = require("node:assert/strict");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "heeler-history-"));
const env = {
  PATH: dir + ":" + process.env.PATH,
  HOME: dir,
  TMUX_TMPDIR: dir,
  SHELL: "/bin/sh",
  LC_ALL: "C.UTF-8",
  TERM: "xterm",
  LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH,
};
const run = (exe, ...args) =>
  execFileSync(exe, args, { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const t = (...args) => run("tmux", ...args).trim();
const ctx = vm.createContext({ window: {}, TextEncoder, TextDecoder, localStorage: {} });
ctx.Android = ctx.window.Android = {
  call(n, op, text) {
    assert.equal(op, "exec");
    let result;
    try {
      result = run("/bin/sh", "-c", JSON.parse(text).cmd);
    } catch (error) {
      ctx.reply(n, null, String(error.stderr));
      return;
    }
    ctx.reply(n, result, null);
  },
};
for (const asset of ["remote.js", "history.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../assets", asset), "utf8"), ctx);
const ok = (msg) => console.log("PASS", msg);
const host = { online: true, id: "test", home: dir };
const folder = path.join(dir, "项目 ' $() inventory");
const claude = path.join(dir, ".claude/projects/work");
const codex = path.join(dir, ".codex/sessions/2026/09/07");
const a = "67891012-abcd-1234-ef56-000000001234",
  b = "67891012-abcd-1234-ef56-000000001235";
const c = "67891012-abcd-1234-ef56-000000001236",
  d = "67891012-abcd-1234-ef56-000000001237";
const msg = { role: "user", content: "试验: no $(touch PWNED) ' 🐕" };
const ca = (id, cwd = folder) => JSON.stringify({ sessionId: id, cwd, type: "user", message: msg }) + "\n";
const co = (id) =>
  JSON.stringify({ type: "session_meta", payload: { id, cwd: folder } }) +
  "\n" +
  JSON.stringify({ type: "response_item", payload: { type: "message", ...msg } }) +
  "\n";
const logA = claude + "/" + a + ".jsonl",
  logB = codex + "/rollout-2026-09-07-" + b + ".jsonl";
let started = false;
(async () => {
  for (const p of [folder, claude, codex]) fs.mkdirSync(p, { recursive: true });
  for (const cli of ["claude", "codex"])
    fs.writeFileSync(
      path.join(dir, cli),
      '#!/bin/sh\n{ pwd; printf "%s\\n" "$@"; } >"$HOME/' + cli + '.args"\nexec sleep 40\n',
      { mode: 0o700 },
    );
  fs.writeFileSync(logA, ca(a));
  fs.writeFileSync(logB, co(b));
  fs.writeFileSync(claude + "/-invalid.jsonl", ca(c));
  fs.writeFileSync(claude + "/" + c + ".jsonl", ca(d));
  fs.writeFileSync(dir + "/outside", ca(d));
  fs.symlinkSync(dir + "/outside", claude + "/" + d + ".jsonl");
  fs.symlinkSync(dir, path.dirname(claude) + "/other");
  const rows = await ctx.listHistory(host);
  assert.equal(rows.length, 2);
  const A = rows.find((r) => r.kind === "claude"),
    B = rows.find((r) => r.kind === "codex");
  assert.equal(A.title, msg.content);
  assert.equal(B.cwd, folder);
  ok("Claude / Codex index, Unicode, symlink and invalid session ID exclusion");
  await assert.rejects(ctx.previewHistory({ ...host }, A));
  await assert.rejects(ctx.previewHistory(host, { ...A }));
  await assert.rejects(ctx.launchHistory(host, A));
  host.port = 123;
  await assert.rejects(ctx.previewHistory(host, A));
  delete host.port;
  A.id = c;
  await assert.rejects(ctx.previewHistory(host, A));
  A.id = a;
  ok("Host identity, forged rows, mutation and launch-before-preview rejected");
  for (const r of rows) assert.equal((await ctx.previewHistory(host, r))[0].text, msg.content);
  assert(!fs.existsSync(dir + "/claude.args") && !fs.existsSync(dir + "/codex.args"));
  ok("Both previews parse messages without starting a program");
  const alias = claude + "/" + a.toUpperCase() + ".jsonl";
  fs.writeFileSync(alias, ca(a.toUpperCase()));
  assert.deepEqual(Array.from(await ctx.listHistory(host), row => row.id), [b]);
  fs.unlinkSync(alias);
  ok("Ambiguous same-program UUIDs differing only by case are excluded");
  const crowd = path.join(dir, ".codex/sessions/2026/09/08");
  fs.mkdirSync(crowd);
  for (let i = 0; i < 66; i++) {
    const id = "67891012-abcd-1234-ef56-1000000000" + String(i).padStart(2, "0");
    fs.writeFileSync(crowd + "/rollout-2026-09-08-" + id + ".jsonl", co(id));
  }
  fs.utimesSync(logB, new Date(0), new Date(0));
  const old = (await ctx.listHistory(host)).find((r) => r.id === b);
  assert.equal(old, undefined);
  ctx.setBookmark(host, B, true);
  assert(vm.runInContext("isBookmarked", ctx)(host, B));
  assert(!vm.runInContext("isBookmarked", ctx)({ ...host, id: "other" }, B));
  assert(!JSON.stringify(Array.from(await ctx.listHistory({ ...host, id: "other" }), (r) => r.id)).includes(b));
  const kept = (await ctx.listHistory(host)).find((r) => r.id === b);
  assert.equal(kept?.title, msg.content);
  assert.equal((await ctx.previewHistory(host, kept))[0].text, msg.content);
  ctx.setBookmark(host, kept, false);
  assert(!(await ctx.listHistory(host)).some((r) => r.id === b));
  fs.rmSync(crowd, { recursive: true });
  fs.utimesSync(logB, new Date(), new Date());
  ok("Bookmark keeps an old conversation listed per Host and can be removed");
  // A preview that was closed can return after a new preview of the same
  // record. Its stale directory identity must never replace the new one.
  const send = ctx.Android.call;
  let delayed;
  ctx.Android.call = (n, op, text) => {
    assert.equal(op, "exec");
    const reply = JSON.parse(run("/bin/sh", "-c", JSON.parse(text).cmd));
    reply.directory = ["1", "1"];
    delayed = () => ctx.reply(n, JSON.stringify(reply), null);
  };
  const oldPreview = ctx.previewHistory(host, A);
  ctx.Android.call = send;
  await ctx.previewHistory(host, A);
  delayed();
  await assert.rejects(oldPreview, /预览已过期/);
  ok("Late reply from an earlier preview cannot overwrite the new one");
  fs.appendFileSync(logA, "{}\n");
  await assert.rejects(ctx.launchHistory(host, A));
  fs.renameSync(logB, logB + ".bak");
  fs.symlinkSync(logB + ".bak", logB);
  await assert.rejects(ctx.launchHistory(host, B));
  fs.unlinkSync(logB);
  fs.renameSync(logB + ".bak", logB);
  ok("Changed file and symlink replacement after preview rejected");
  const moved = (await ctx.listHistory(host)).find((r) => r.id === a);
  await ctx.previewHistory(host, moved);
  fs.renameSync(folder, folder + "-orig");
  fs.symlinkSync(folder + "-orig", folder);
  await assert.rejects(ctx.launchHistory(host, moved));
  fs.unlinkSync(folder);
  fs.renameSync(folder + "-orig", folder);
  ok("Symlink working directory rejected");
  const changed = (await ctx.listHistory(host)).find((r) => r.id === a);
  await ctx.previewHistory(host, changed);
  fs.renameSync(folder, folder + "-orig");
  fs.mkdirSync(folder);
  await assert.rejects(ctx.launchHistory(host, changed));
  fs.rmdirSync(folder);
  fs.renameSync(folder + "-orig", folder);
  ok("Same-name replacement of original working directory rejected");
  t("new-session", "-d", "-s", "sentinel", "sleep", "50");
  started = true;
  for (const r of await ctx.listHistory(host)) {
    await ctx.previewHistory(host, r);
    const pane = await ctx.launchHistory(host, r);
    assert.match(pane, /^%[0-9]+$/);
    await assert.rejects(ctx.launchHistory(host, r));
    const file = dir + "/" + r.kind + ".args";
    for (let i = 0; i < 40 && !fs.existsSync(file); i++)
      await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(
      fs.readFileSync(file, "utf8"),
      folder + "\n" + (r.id === a ? "--resume\n" : "--no-daemon\nresume\n") + r.id + "\n",
    );
    ok("Fresh tmux " + r.kind + " session, exact cwd and arguments, no second launch");
  }
  assert.equal(t("list-sessions", "-F", "#{session_id}").split("\n").length, 3);
  t("has-session", "-t", "sentinel");
  assert(!fs.existsSync(folder + "/PWNED"));
  ok("Original session retained and title treated as text");
})()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => {
    if (started) t("kill-server");
    fs.rmSync(dir, { recursive: true, force: true });
  });
