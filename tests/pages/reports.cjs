// Exercise report rendering and request scope independently of a WebView.
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm");
const sample = require("../usage-fixture.cjs").programs;
const content = { dataset: {}, isConnected: true };
const ctx = vm.createContext({
  hosts: [],
  usageID: "",
  demo: false,
  metric: 0,
  usageRange: 2,
  ghKey: "",
  ghError: "",
  ghRows: null,
  ghTab: 0,
  serial: 0,
  $: () => content,
  all: () => ctx.hosts.flatMap((h) => h.items),
  esc: String,
  btn: (html) => html,
  empty: (n, t) => t,
  icon: (n) => n,
  cell: (n, t) => t,
  card: (v) => v,
  inDir: (p) => p.cwd + "/",
  segment: () => "",
  arrow: "",
  mount: (el, s) => (el.html = s),
});
vm.runInContext(fs.readFileSync(path.resolve(__dirname, "../../assets/reports.js"), "utf8"), ctx);
assert.equal(ctx.validateUsage(sample), sample);
for (const invalid of ["bad", "<b>abc</b>", -10, Infinity, NaN]) {
  const changed = structuredClone(sample);
  changed[0].tokenUsage.daily[0].tokens.total = invalid;
  assert.throws(() => ctx.validateUsage(changed));
}
let duplicate = structuredClone(sample);
duplicate[0].tokenUsage.daily.push(duplicate[0].tokenUsage.daily[0]);
assert.throws(() => ctx.validateUsage(duplicate));
assert.throws(() => ctx.validateUsage([{ program: "claude" }, { program: "Claude Code" }]));
assert.throws(() => ctx.validateUsage([{
  program: "codex",
  accounts: [{ usageLimits: { windows: [{ usedPercent: "invalid" }] } }],
}]));
const ok = sample[0], failed = structuredClone(ok);
failed.tokenUsage.state = "error";
const [combined] = ctx.usagePrograms([{ report: [ok] }, { report: [failed] }], "today");
assert.equal(combined.total.tokens.total, ok.tokenUsage.totals.today.tokens.total);
assert.equal(combined.daily.length, ok.tokenUsage.daily.length);
assert.equal(combined.daily.at(-1).tokens.total, ok.tokenUsage.daily.at(-1).tokens.total);
assert(
  ctx
    .usageCalendar(
      ["2024-02-28", "2024-02-29", "2024-03-01"],
      new Map([["2024-02-29", { value: 1 }]]),
      () => {},
    )
    .includes("29"),
);
function target(id, dir) {
  const h = { id, addr: id, port: 22, user: "user" };
  h.items = [{ key: id, host: h, cwd: dir, group: dir }];
  ctx.hosts = [h];
}
function response(title) {
  return JSON.stringify([{ title, number: 1 }]);
}
async function run() {
  target("A", "/one");
  ctx.exec = async (h) => response("project " + h.id);
  await ctx.github();
  assert(content.html.includes("project A"));
  target("B", "/one");
  await ctx.github();
  assert(content.html.includes("project B") && !content.html.includes("project A"));
  target("B", "/two");
  ctx.exec = async (h, cmd) => response(cmd);
  await ctx.github();
  assert(content.html.includes("/two/gh pr"));
  ctx.ghTab = 1;
  await ctx.github();
  assert(content.html.includes("/two/gh issue"));
  ctx.demo = true;
  await ctx.github();
  assert(content.html.includes("Retry exhausted") && !content.html.includes("/two/gh"));
  ctx.demo = false;
  let release;
  ctx.exec = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const slow = ctx.github();
  target("C", "/three");
  ctx.exec = async () => response("latest");
  await ctx.github();
  release(response("stale"));
  await slow;
  assert(content.html.includes("latest") && !content.html.includes("stale"));
  console.log(
    "PASS · usage-v1, invalid amounts, duplicate dates, leap day, GitHub host, directory, PR/issue, demo and stale responses",
  );
}
run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
