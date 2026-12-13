// Replay upstream terminal records through the Android chat page. Preserve
// ANSI for visible-screen approvals. The only receiver is Android.call
// from approval032's offline fixture. This checks key delivery, not acceptance.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {buttons,styled,textFor,cwdFor,labelFor} = require("./approval-vectors.cjs");
const assert = require("node:assert/strict");
const {withFixturePage,connectFixture} = require("./approval032.cjs");
const root = process.env.HEELER_IOS || process.argv[2];
if (!root) throw Error("Set HEELER_IOS to the upstream checkout or give its path as the first argument");
const dir = path.join(root,"Tests/HeelerTests/ChatFixtures/screens");

// Path prefixes in f9e383386fcfe94de1288caad96f97a770f0655e. Resolve
// ambiguities explicitly. Entries not in 'keys' must show only the terminal.
const names = {
  claude:"00 02 03-bash 04 05 08 14 16 22 24 32 35 42 43 50",
  codex:"01 02 04 07 08 09 12 15 17 19 20",
  omp:"24-approval-a 27-ask-a 28-ask2-c 36 37-approval-session-b",
  grok:"12 13 14 15 25 35 36",
  opencode:"10 13 27 37",
  agy:"00 30 31-perm-run-command-default-40x30 41 47 99-perm-file-create-default-120x40 110 154",
  devin:"exec write plan trust ask",
  droid:"trust ask execute create mcp-approval spec",
};
const keys = {
  "claude-02":"1234", "claude-03-bash":"1234", "claude-22":"123", "claude-24":"123", "claude-43":"12",
  "codex-01":"123", "codex-02":"123", "grok-12":"234", "grok-13":"23", "grok-14":"234",
  "agy-30":"1234", "agy-47":"12", "agy-99-perm-file-create-default-120x40":"12",
  "claude-create":"12", "codex-network":"12",
};
const hash = createHash("sha256");
const screens = [];
for (const [kind,list] of Object.entries(names)) {
  const folder = path.join(dir,kind);
  const files = fs.readdirSync(folder).filter(name=>name.endsWith(".ansi"));
  for (const id of list.split(" ")) {
    const name = kind+"-"+id;
    const file = files.find(f=>f===name+".ansi");
    const matches = file ? [file] : files.filter(f=>f.startsWith(name+"-"));
    assert.equal(matches.length,1,name+": ambiguous or missing fixture");
    const data = fs.readFileSync(path.join(folder,matches[0]));
    hash.update(matches[0]).update(data);
    const text = textFor(kind,data);
    if (buttons[matches[0]]) keys[name] = buttons[matches[0]];
    screens.push({kind,name,text});
  }
}
assert.equal(screens.length,61);
assert.equal(hash.digest("hex"),"d7f8c14f497bd382cbc1ab7b3a6b070f0d229336caba012bfedf31094d074017",
  "The 61 terminal fixtures do not match upstream f9e383386fcfe94de1288caad96f97a770f0655e");

// These two permission kinds have parser definitions but no captured screen
// in the pinned set. Count them separately.
screens.push(
  {kind:"claude",name:"claude-create",synthetic:true,text:[
    "──────────────────────────────"," Create file"," fixture.txt","╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌",
    " 1 +example","╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌"," Do you want to create fixture.txt?",
    " ❯ 1. Yes","   2. No",""," Esc to cancel · Tab to amend",
  ].join("\n")},
  {kind:"codex",name:"codex-network",synthetic:true,text:[
    '  Do you want to approve network access to "fixture.invalid"?',"",
    "› 1. Yes, proceed (y)", "  2. No, and tell Codex what to do differently (esc)",
    "", "  Press enter to confirm or esc to cancel",
  ].join("\n")},
);

// The button must preserve the entire option, including any permanent
// scope. A digit alone does not identify the intended grant.
function labelFromScreen(text,key) {
  for (const row of text.split("\n").reverse()) {
    const match = /^(?:[❯›>]\s*)?(\d)\. (.+)$/.exec(row.trim()) ||
      /^┃\s+(\d) \([○●]\) (.+)$/.exec(row.trim());
    if (match?.[1]===key) return key+". "+match[2];
  }
  throw Error("missing original option "+key);
}

withFixturePage(async page=>{
  let serial=0, sent=0, active=0;
  const failed = [], groups = new Map();
  const choices = page.locator(".sheet button.cell");
  for (const {kind,name,text,synthetic} of screens) {
    const source = synthetic ? "synthetic" : kind;
    if (!groups.has(source)) groups.set(source,[]);
    const expected = Array.from(keys[name] || "");
    let actual="";
    try {
      // Open a fresh pane for every action so a consumed request cannot
      // accidentally validate a subsequent key.
      for (let i=0;i<Math.max(1,expected.length);i++) {
        await page.evaluate(connectFixture,{kind,text,cwd:cwdFor(kind),backend:"herdr",serial:++serial});
        await page.locator("#blocked button").tap();
        assert.ok(await page.getByRole("button",{name:"查看实时终端",exact:true}).isVisible());
        const labels = (await choices.allTextContents()).map(s=>s.trim());
        assert.deepEqual(labels,expected.map(key=>styled(kind) ? labelFor(kind,key) : labelFromScreen(text,key)));
        actual = expected.join(",");
        if (styled(kind)) assert.doesNotMatch(await page.locator(".approval").innerText(),/\x1b/);
        assert.equal(await page.locator(".sheet button").count(),expected.length+2,"unexpected controls");
        assert.deepEqual(await choices.locator(".grow").evaluateAll(nodes=>nodes.filter(node=>
          node.scrollWidth > node.clientWidth+1 || node.scrollHeight > node.clientHeight+1
        ).map(node=>node.textContent)),[],"clipped permission text");
        assert.deepEqual(await page.evaluate(()=>fixture.writes),[]);
        if (expected.length) {
          if (i===0 && styled(kind) && process.env.APPROVAL_QA) {
            fs.mkdirSync(process.env.APPROVAL_QA, {recursive:true});
            await page.screenshot({path:path.join(process.env.APPROVAL_QA,name+".png"),animations:"disabled"});
          }
          await choices.nth(i).tap();
          await page.waitForFunction(()=>fixture.writes.length);
          assert.deepEqual(await page.evaluate(()=>fixture.writes),[
            {method:"agent.send_keys",params:{target:"p3",keys:[expected[i]]}},
          ]);
          if (source!=="synthetic") sent++;
        }
        assert.deepEqual(await page.evaluate(()=>fixture.unexpected),[]);
      }
      if (expected.length && source!=="synthetic") active++;
    } catch(error) {
      failed.push(name);
      console.error("FAIL",name,error.message);
    }
    groups.get(source).push(name.slice(kind.length+1)+"="+(actual || "terminal"));
  }
  for (const [kind,rows] of groups) console.log(kind,rows.join(" "));
  assert.deepEqual(failed,[]);
  console.log("PASS 61 upstream screens,",active,"with",sent,"verified keys,",61-active,
    "terminal-only screens, plus 2 synthetic screens");
}).catch(error=>{ console.error(error); process.exitCode=1; });
