// The user's own agents fold together by Herdr workspace.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { withFixturePage } = require("./approval032.cjs");
const shots = process.argv[2];
function bridge() {
  const agent = (id, workspace, tab, status) => ({ pane_id: id, workspace_id: workspace, tab_id: tab, terminal_id: "t" + id, agent: "pi", name: "pi", agent_status: status, terminal_title: "pi" });
  const f = window.fixture = {
    states: { deploy: "idle", arm: "idle", trace: "idle", solo: "working" }, only: false,
    snapshot() {
      const all = [agent("p1", "w1", "t1", f.states.deploy), agent("p2", "w1", "t2", f.states.arm), agent("p3", "w1", "t3", f.states.trace), ...(f.only ? [] : [agent("p4", "w2", "t4", f.states.solo)])];
      return { snapshot: { workspaces: [{ workspace_id: "w1", label: "project_code" }, { workspace_id: "w2", label: "site" }, { workspace_id: "w3", label: "shell" }], tabs: [["t1", "w1", "deploy"], ["t2", "w1", "arm-mcu"], ["t3", "w1", "anytrace"], ["t4", "w2", "1"]].map(([tab_id, workspace_id, label]) => ({ tab_id, workspace_id, label })),
        panes: [...all, { pane_id: "p9", workspace_id: "w3", terminal_id: "t9" }], agents: all } };
    },
  };
  window.Android = { call(n, op, raw) {
    const p = JSON.parse(raw), ok = (value) => setTimeout(() => reply(n, structuredClone(value)));
    if (op === "list") return ok({ pub: "test", hosts: [{ id: "pc", name: "pudu", addr: "pc", user: "u" }] });
    if (op === "connect") return ok({ home: "/home/u", lastGit: Date.now(), socket: "/home/u/.config/herdr/herdr.sock" });
    if (op === "exec" && p.cmd.includes("list-panes")) return ok("__HERDR__\n");
    if (op === "rpc" && p.method === "session.snapshot") return ok(f.snapshot());
    return ok(op === "exec" ? "" : true);
  } };
}
withFixturePage(async (p) => {
  p.setDefaultTimeout(6000);
  const errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.setViewportSize({ width: 390, height: 844 });
  await p.addInitScript(bridge);
  const open = () => p.goto("https://heeler.invalid/index.html"), heads = p.locator("#rows .spaceHeader"), rows = p.locator('[data-testid="own-agent-row"]');
  const names = () => heads.locator("b").allInnerTexts(), update = (work) => p.evaluate(work).then(() => p.evaluate(() => inventory(hosts[0]).then(() => refresh())));
  const shot = async (name) => { assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + " overflows"); if (shots) { fs.mkdirSync(shots, { recursive: true }); await p.screenshot({ path: path.join(shots, name + ".png") }); } };
  await open();
  await heads.first().waitFor();
  assert.deepEqual(await names(), ["project_code", "site"], "a workspace without agents is not in this list");
  assert.equal(await rows.count(), 4);
  assert.match(await rows.first().innerText(), /^deploy/, "the row does not repeat the workspace");
  assert.match(await rows.last().innerText(), /site/, "unless it has nothing else to say");
  assert.match(await heads.first().innerText(), /3 个/);
  assert.match(await heads.last().innerText(), /1 个在做/);
  await shot("workspaces");
  await heads.first().click();
  assert.equal(await rows.count(), 1);
  assert.equal(await heads.first().getAttribute("aria-expanded"), "false");
  await update(() => { fixture.states.arm = "blocked"; });
  assert.match(await heads.first().innerText(), /1 个等你/, "a folded group still says who waits");
  assert.deepEqual(await names(), ["project_code", "site"], "states do not move a group");
  await shot("workspaces-folded");
  await open(); await heads.first().waitFor();
  assert.equal(await rows.count(), 1, "folded also after a restart");
  await heads.first().click();
  assert.equal(await rows.count(), 4);
  // The buttons and the rows behind them stay together: a pin lands on the row that was meant, and lifts its group.
  await p.evaluate(() => { const b = [...document.querySelectorAll('[data-testid="own-agent-row"]')].at(-1); togglePin(paneButtons.get(b)); });
  assert.deepEqual(await names(), ["site", "project_code"]);
  await p.evaluate(() => { const b = document.querySelector('[data-testid="own-agent-row"]'); togglePin(paneButtons.get(b)); });
  assert.deepEqual(await names(), ["project_code", "site"]);
  await p.evaluate(() => { query = "anytrace"; refresh(); });
  assert.deepEqual([await heads.count(), await rows.count()], [0, 1], "a search shows what it found");
  await p.evaluate(() => { query = ""; fixture.only = true; });
  await update(() => {});
  assert.deepEqual([await heads.count(), await rows.count()], [0, 3], "one workspace needs no groups");
  assert.match(await rows.first().innerText(), /project_code/);
  await update(() => { fixture.only = false; });
  await p.locator('main button[aria-label="切换列表"]').click();
  await p.locator("#overlay button", { hasText: "按工作区分组" }).click();
  assert.deepEqual([await heads.count(), await rows.count()], [0, 4]);
  assert.deepEqual(errors, []);
  console.log("PASS Agents fold by workspace, keep their place and say who waits");
}).catch((e) => { console.error(e); process.exitCode = 1; });
