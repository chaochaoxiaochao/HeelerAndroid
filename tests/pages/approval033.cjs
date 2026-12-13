// Synthetic ANSI screens, Android assets and a recording bridge. No CLI,
// tmux, network service or real terminal receives these approvals.
"use strict";
const assert = require("node:assert/strict");
const {stripVTControlCharacters:plain} = require("node:util");
const {withFixturePage,connectFixture} = require("./approval032.cjs");
const {labelFor} = require("./approval-vectors.cjs");

const bold = label => "\x1b[1m" + label + "\x1b[0m";
const paint = (text,focused) => (focused ? "\x1b[48;5;215m\x1b[38;5;232m" : "\x1b[48;5;234m\x1b[38;5;8m") + text + "\x1b[0m";
const menu = index => ["Allow once", "Always allow", "Reject"].map((s,i)=>paint(s,i===index)).join("   ");
const screens = {
  omp: [
    "⏳ Read info.txt", "", "⎋ Working…", "╭─ " + bold("Allow tool: read") + " ───╮",
    "│ Path: info.txt │", "│ ❯ Approve │", "│   Deny │", "├──────┤",
    "│ ↑/↓ choose · ⏎ select · Ctrl+⏎/Ctrl+Q approve · ⎋ deny · Ctrl+O details · type to deny and steer │",
    "╰──────╯", "⠦ 0s > ⬢ Fixture > repo", "╰─",
  ].join("\n"),
  opencode: [
    "⠼ Read info.txt","","┃","┃  △ Permission required","┃    → Read info.txt","┃","┃  Path: info.txt",
    "┃","┃","\x1b[38;5;215m┃\x1b[0m   "+menu(0)+"   ctrl+f fullscreen  ⇆ select  enter confirm","┃",
  ].join("\n"),
  devin: [
    "⏺ Running command"," └ $ echo info.txt","",bold("❭")+" "+bold("Allow")+"  ← ◼◼◼◼ → Once  Exec(echo)",
    "  Bypass mode","  Deny","","↑↓ select · ←→ 1-4 scope · e edit","· ↵ confirm · esc cancel",
  ].join("\n"),
  droid: [
    "Command to approve · medium risk","↳ echo info.txt","╭────╮","│  "+bold("Yes, allow")+"  │",
    "│  Yes, and always allow medium impact commands (all commands that are reversible) │",
    "│  No, cancel  │","╰────╯","↑↓ navigate   Enter select   Esc cancel   Alt/Option+E to inspect approval details",
  ].join("\n"),
};

withFixturePage(async page=>{
  let serial=0, sent=0;
  const choices = page.locator(".approval .cell");
  const writes = ()=>page.evaluate(()=>fixture.writes);
  const open = async (kind,{text=screens[kind],backend="herdr",session=true}={})=>{
    await page.evaluate(connectFixture,{kind,text,backend,session,serial:++serial});
    await page.locator("#blocked .answer").tap();
    assert.ok(await page.getByRole("button",{name:"查看实时终端",exact:true}).isVisible());
    assert.deepEqual(await writes(),[]);
    assert.deepEqual(await page.evaluate(()=>fixture.unexpected),[]);
  };
  for (const [kind,screen] of Object.entries(screens)) {
    const expected = [kind==="omp" ? "ctrl+q" : "enter","esc"];
    for (const backend of ["herdr","core","tmux"]) for (const [i,key] of expected.entries()) {
      await open(kind,{backend});
      assert.deepEqual((await choices.allTextContents()).map(s=>s.trim()),expected.map(k=>labelFor(kind,k)),kind+" "+backend);
      assert.match(await page.locator(".approval pre").innerText(),/info\.txt/);
      await choices.nth(i).tap();
      await page.waitForFunction(()=>fixture.writes.length);
      const log = await writes();
      if (backend==="tmux") {
        assert.equal(log.length,1);
        const cmd = log[0].replaceAll("'\\''","'");
        assert.match(cmd,/capture-pane.*-p -e/);
        assert.match(cmd,/@heeler-status/);
        assert.match(cmd,/sha256sum/);
        assert.ok(cmd.endsWith("send-keys -t '$1:@2.%3' '"+({"ctrl+q":"C-q",enter:"Enter",esc:"Escape"})[key]+"''"));
      } else if (backend==="core") {
        assert.deepEqual(log,[{method:"terminal.keys",params:{terminal:"t7",keys:[key]}}]);
      } else {
        assert.deepEqual(log,[{method:"agent.send_keys",params:{target:"p3",keys:[key]}}]);
      }
      assert.deepEqual(await page.evaluate(()=>fixture.unexpected),[]);
      sent++;
    }
    for (const text of [plain(screen), screen+"\nfinished", screen.replaceAll("info.txt","info…"),
                        screen.replaceAll("info.txt","\u202Einfo.txt"), "\x1b[8m"+screen]) {
      await open(kind,{text});
      assert.equal(await choices.count(),0,kind+" incomplete or untrusted screen");
    }
    await open(kind,{session:false});
    assert.equal(await choices.count(),0,kind+" unbound session");
    for (const change of [
      ()=>fixture.text=fixture.text.replaceAll("info.txt","new.txt"),
      ()=>fixture.snapshot.agents[0].agent_session.value="new-session",
      ()=>fixture.snapshot.agents[0].cwd="/other",
      ()=>fixture.readError=true,
    ]) {
      await open(kind);
      await page.evaluate(change);
      await choices.last().tap();
      await page.waitForFunction(()=>document.querySelector("#toast").textContent);
      assert.deepEqual(await writes(),[]);
    }
    console.log("PASS",kind,"all three bridges, missing evidence, changed request and session");
  }
  // Real Core terminal.read is text-only. Only OMP has independent
  // shortcuts and a separate preview to bind to the command or path.
  for (const [kind,text] of Object.entries(screens)) {
    await open(kind,{backend:"core",text:plain(text)});
    if (kind === "omp") {
      await choices.first().tap();
      await page.waitForFunction(()=>fixture.writes.length);
      assert.deepEqual(await writes(),[{method:"terminal.keys",params:{terminal:"t7",keys:["ctrl+q"]}}]);
      sent++;
    } else assert.equal(await choices.count(),0);
  }
  for (const change of [s=>s+"draft",s=>s.replace("Read info.txt","Read other.txt"),
                         s=>s.replace("Ctrl+Q","Ctrl+E"),s=>s.replace("⎋ deny","⎋ stop")]) {
    await open("omp",{backend:"core",text:change(plain(screens.omp))});
    assert.equal(await choices.count(),0);
  }
  for (const info of [{},{how:"screen"},{complete:true},{how:"history",complete:true},{how:"screen",complete:false}]) {
    await open("omp",{backend:"core",text:plain(screens.omp)});
    await page.evaluate(value=>fixture.coreReadInfo=value,info);
    await choices.last().tap();
    await page.waitForFunction(()=>document.querySelector("#toast").textContent);
    assert.deepEqual(await writes(),[]);
  }
  // OpenCode 2.5 renders a single text colour on three options. The
  // selected fill still matches the vertical bar in the request.
  const white = screens.opencode.replaceAll("38;5;232m","38;5;15m").replaceAll("38;5;8m","38;5;15m");
  await open("opencode",{text:white + "           /fixture"});
  await choices.first().tap();
  assert.deepEqual(await writes(),[{method:"agent.send_keys",params:{target:"p3",keys:["enter"]}}]);
  sent++;
  for (const [kind,text] of [
    ["opencode",white + "           /other"],
    ["opencode",white.replace("38;5;215m","38;5;59m")],
    ["opencode",screens.opencode.replace(menu(0),menu(1))],
    ["opencode",screens.opencode.replace(menu(0),menu(-1))],
    ["opencode",screens.opencode.replace("⠼ Read info.txt","⠼ Read other.txt")],
    ["opencode","⠼ General Subagent\n"+screens.opencode],
    ["opencode",screens.opencode.replace("Path: info","Path: other")],
    ["devin",screens.devin.replace("Once","Always")],
    ["devin",screens.devin.replace("Exec(echo)","Exec(other)")],
    ["devin",screens.devin.replace("  Deny","❭ Deny")],
    ["droid",screens.droid.replace("No, cancel",bold("No, cancel"))],
    ["droid",screens.droid.replace("echo info","git apply info")],
    ["omp",screens.omp+"draft"],
    ["omp",screens.omp.replace("Ctrl+Q","Ctrl+E")],
    ["omp",screens.omp.replace("Read info","Read other")],
  ]) {
    await open(kind,{text});
    assert.equal(await choices.count(),0,kind+" ambiguous target or focus");
  }

  // Repaint the exact same menu with a new highlight while the sheet is
  // still open. A final check of stripped text alone would accept it.
  for (const [kind,changed] of [
    ["opencode",screens.opencode.replace(menu(0),menu(1))],
    ["droid",screens.droid.replace(bold("Yes, allow"),"Yes, allow").replace("No, cancel",bold("No, cancel"))],
  ]) {
    await open(kind);
    assert.equal(plain(screens[kind]),plain(changed));
    await page.evaluate(text=>fixture.text=text,changed);
    await choices.first().tap();
    await page.waitForFunction(()=>document.querySelector("#toast").textContent);
    assert.deepEqual(await writes(),[]);
  }

  await open("omp");
  await choices.first().tap();
  await page.evaluate(()=>dismiss());
  await page.waitForFunction(()=>!approvalWrites.size);
  assert.deepEqual(await writes(),[]);

  // A late timeout plus a forced remount must not submit a second action.
  await open("opencode");
  await page.evaluate(()=>fixture.lostAck=true);
  await choices.first().tap();
  await page.waitForFunction(()=>fixture.writes.length && !approvalWrites.size);
  await page.evaluate(()=>{
    dismiss();
    delete document.querySelector("#blocked").approvalScreen;
    blockedCard(current,fixture.text,current);
  });
  await page.locator("#blocked .answer").tap();
  assert.equal(await choices.count(),0);
  assert.equal((await writes()).length,1);
  sent++;
  console.log("PASS",serial,"offline scenarios,",sent,"recorded single keys,",serial-sent,"zero-write scenarios");
}).catch(error=>{console.error(error);process.exitCode=1;});
