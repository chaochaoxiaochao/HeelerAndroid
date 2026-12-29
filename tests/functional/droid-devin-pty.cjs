// Linux, Python 3, tmux, Chromium. Use a trusted Heeler checkout at f9e383386fcfe94de1288caad96f97a770f0655e.
// The foreground program is a byte recorder replaying upstream ANSI, never an authenticated agent.
// Run from the Android repo: HEELER_IOS=/path/to/heeler node tests/functional/droid-devin-pty.cjs
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const {execFileSync} = require("node:child_process");
const {stripVTControlCharacters:plain} = require("node:util");
const {setTimeout:delay} = require("node:timers/promises");
const {withFixturePage} = require("../pages/approval032.cjs");
const screens = path.resolve(process.env.HEELER_IOS || "upstream", "Tests/HeelerTests/ChatFixtures/screens");
const fixture = name => fs.readFileSync(path.join(screens, name.split("-")[0], name + ".ansi"), "utf8");
const mobile = process.argv[2]==="--android-ci" ? path.resolve(process.argv[3],"mobile") : null;
if (mobile) {
  assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
  assert.ok(fs.statSync(mobile).isDirectory());
}
const home = fs.mkdtempSync(path.join(os.tmpdir(), "heeler-dd-"));
const env = {PATH:process.env.PATH, HOME:home, TMUX_TMPDIR:mobile||home, LC_ALL:"C.UTF-8", TERM:"xterm-256color", SHELL:"/bin/bash"};
const run = (cmd,...args) => execFileSync(cmd,args,{encoding:"utf8",env,cwd:home,timeout:5000,stdio:["ignore","pipe","pipe"]});
const tmux = (...args) => run("tmux","-u","-f","/dev/null",...args);
const read = name => fs.readFileSync(path.join(home,name),"utf8");
const write = (name,data) => fs.writeFileSync(path.join(home,name),data);
// Run the upstream tmux writer with a synthetic lifecycle and the recorder's real tty.
// This tests its status/session format without simulating a Factory sign-in.
function droidStatus() {
  const hook = path.resolve(screens,"../../../../integrations/droid/heeler-droid.py");
  const fields = tmux("display-message","-p","-t","%0","#{socket_path}\t#{pid}\t#{pane_tty}\t#{pane_pid}");
  run("python3","-I","-B","-c",`
import json, os, pathlib, runpy, shutil, sys, uuid
hook = runpy.run_path(sys.argv[1])
sock, server, tty, pid = sys.argv[2].strip().split("\\t")
os.environ.update(TMUX=f"{sock},{server},0", TMUX_PANE="%0")
data = pathlib.Path.home()/".local/share/heeler/host-helper/tmux"/pathlib.Path(sock).name
data.mkdir(parents=True,exist_ok=True)
(data/"paths.json").write_text(json.dumps(dict(socket=sock,executable=shutil.which("tmux"))))
session = str(uuid.uuid4())
record = dict(pid=int(pid),start=hook["process_start"](pid),session=session,file=str(pathlib.Path.home()/(session+".jsonl")))
for state in ("idle","working","blocked"):
    assert hook["tmux_status"](record,tty,state,state=="idle")
`,hook,fields);
  const live = tmux("display-message","-p","-t","%0","#{@heeler-status}").trim();
  assert.match(live,/^state=blocked:app=droid:turn=\d+:blocked=\d+$/);
  return live;
}
async function until(test, seconds=3) {
  const end = Date.now() + seconds*1000;
  while (Date.now() < end) {
    if (test()) return;
    await delay(20);
  }
  throw Error("Timeout waiting for private tmux");
}

async function harness(page) {
  write("bytes","");
  // Replace one screen in place while keeping the same foreground process and tmux turn.
  write("recorder.cjs",String.raw`
    const fs = require("node:fs");
    process.title = process.argv[2];
    process.stdin.setRawMode(true);
    process.stdin.on("data", bytes=>fs.appendFileSync("bytes",bytes));
    function paint() {
      process.stdout.write("\x1b[0m\x1b[2J\x1b[H"+fs.readFileSync("screen","utf8").trimEnd().replace(/\r?\n/g,"\r\n"));
    }
    process.on("SIGUSR2",paint);
    paint();
  `);
  let serial=0, writes=0, beforeSend, failures=0, failureMessage;
  const capture = () => tmux("capture-pane","-t","%0","-p","-e");
  const status = value => tmux("set-option","-p","-t","%0","@heeler-status",value);
  if (page) await page.exposeFunction("localDD",async cmd=>{
    assert.ok(cmd.startsWith("/bin/sh -c ") && /tmux (list-panes|-N (capture-pane|display-message))/.test(cmd),
      "Unexpected bridge request");
    if (cmd.includes("send-keys")) {
      assert.ok(cmd.includes("@heeler-status") && cmd.includes("capture-pane"),"No last-minute tmux guard");
      writes++;
      if (beforeSend) await beforeSend();
    }
    try {return run("/bin/sh","-c",cmd);}
    catch (e) {failures++; failureMessage=e.stderr; throw e;}
  });
  const choices = page?.locator(".approval button.cell");
  async function scenario(name, action="", {screen,swap,flipTurn,scope,metadata}={}) {
    const kind = name.split("-")[0], start = read("bytes"), requests = writes, errors = failures;
    const initial = screen ?? fixture(name).replace("Write(/tmp/heeler-qa)", "Write("+home+")");
    const marker = name+"-"+action+".";
    if (mobile) await until(()=>fs.existsSync(path.join(mobile,marker+"start")),300);
    ++serial;
    write("screen",initial);
    const args = [process.execPath,"recorder.cjs",kind];
    if (serial===1) tmux("new-session","-x","144","-y","44","-d","-s","test",...args);
    else tmux("respawn-pane","-k","-t","%0",...args);
    // Devin has no tmux status hook in this Heeler release. Its blocked state is injected.
    let live = metadata ?? "state=blocked:app="+kind+":turn="+serial+":blocked=1";
    if (kind==="droid" && action) live=droidStatus();
    else status(live);
    const last = plain(initial).trimEnd().split("\n").pop().trim().slice(-20);
    await until(()=>plain(capture()).includes(last) && tmux("display-message","-p","-t","%0","#{pane_current_command}").trim()===kind);
    if (mobile) {
      // The app's native SSH transport and WebView do the approval. Never
      // execute recorded commands. All user input ends at the byte recorder.
      assert.ok(action==="enter" || action==="esc");
      assert.ok(plain(capture()).includes(scope));
      assert.equal(read("bytes"),start);
      fs.writeFileSync(path.join(mobile,marker+"ready"),"");
      await until(()=>read("bytes").length>start.length,60);
      await delay(200);
      const byte=action==="enter"?"\r":"\x1b";
      assert.equal(read("bytes"),start+byte);
      console.log("PASS Android SSH PTY replay",name,action,Buffer.from(byte).toString("hex"));
      fs.writeFileSync(path.join(mobile,marker+"verified"),"");
      return;
    }
    beforeSend = flipTurn ? ()=>status(live.replace(/turn=\d+/, "turn=999")) : !swap ? null : async ()=>{
      const old = capture();
      write("screen",swap);
      const pid = Number(tmux("display-message","-p","-t","%0","#{pane_pid}").trim());
      assert.ok(Number.isInteger(pid) && pid>1);
      process.kill(pid,"SIGUSR2");
      await until(()=>capture()!==old);
    };
    await page.evaluate(async({kind,serial})=>{
      if (current) leave();
      dismiss();
      window.Android={call(id,op,raw){
        if (op==="resize" || op==="close") return reply(id,true);
        if (op!=="exec") return reply(id,null,"unexpected bridge request");
        localDD(JSON.parse(raw).cmd).then(x=>reply(id,x),()=>reply(id,null,"tmux guard failed"));
      }};
      demo=false;
      const host={id:"private-"+serial,online:true,demo:true,home:"/fixture",name:"Private tmux"};
      hosts=[host];
      host.items=fromTmux(host,await exec(host,tmuxInventoryCommand()));
      if (host.items.length!==1 || !host.items[0].foreground || host.items[0].kind!==kind) throw Error("Wrong pane");
      openPane(host.items[0],"chat");
      clearInterval(poller);
      document.querySelector("#toast").textContent="";
    },{kind,serial});
    await page.locator("#blocked .answer").tap();
    const labels=(await choices.allTextContents()).map(s=>s.trim());
    assert.equal(read("bytes"),start);
    assert.equal(writes,requests);
    assert.ok(await page.getByRole("button",{name:"查看实时终端",exact:true}).isVisible());
    if (!action) {
      assert.deepEqual(labels,[],name+" must open only in terminal");
    } else {
      assert.equal(labels.length,2,name+" "+JSON.stringify(labels));
      assert.match(labels[0],/仅允许这一次.*Enter/);
      assert.match(labels[1],kind==="devin"?/取消.*Esc/:/拒绝.*Esc/);
      if (scope) assert.ok((await page.locator(".approval pre").innerText()).includes(scope));
      await choices.nth(action==="enter"?0:1).tap();
      if (beforeSend) {
        await until(()=>failures===errors+1);
        assert.match(failureMessage,flipTurn?/tmux 目标已变化/:/审批内容或焦点已改变/);
      }
      else await until(()=>read("bytes").length>start.length);
      await delay(70);
      assert.equal(writes,requests+1);
    }
    const char = !action || beforeSend ? "" : action==="enter" ? "\r" : "\x1b";
    assert.equal(read("bytes"),start+char);
    console.log("PASS",name,action||"terminal",flipTurn?"turn changed":swap?"screen changed":"",
      char?"byte "+Buffer.from(char).toString("hex"):"zero bytes");
  }
  const expected = new Map([
    ["devin-exec","HEELER_SCOPE_9"], ["devin-write","DEVIN_BETA"],
    ["droid-execute","command-proof.txt"], ["droid-create","ALPHA-DROID"],
  ]);
  for (const [name,scope] of expected) for (const key of ["enter","esc"]) await scenario(name,key,{scope});
  if (mobile) {
    assert.equal(read("bytes"),"\r\x1b".repeat(4));
    return;
  }
  for (const kind of ["devin","droid"]) {
    const files = fs.readdirSync(path.join(screens,kind)).filter(s=>s.endsWith(".ansi")).sort();
    assert.equal(files.length,kind==="devin"?15:23,"Unexpected upstream corpus");
    for (const f of files) {
      const name=f.slice(0,-5);
      if (!expected.has(name)) await scenario(name);
    }
  }
  const command = fixture("droid-execute");
  await scenario("droid-no-color","",{screen:plain(command)});
  await scenario("droid-duplicate-focus","",{screen:command.replace("No, cancel","\x1b[1mNo, cancel\x1b[0m")});
  await scenario("devin-wrong-directory","",{screen:fixture("devin-write")});
  await scenario("devin-missing-turn","",{screen:fixture("devin-exec"),metadata:"state=blocked:app=devin"});
  await scenario("droid-wrong-kind","",{screen:command,metadata:"state=blocked:app=droid:turn=1:kind=question"});
  await scenario("devin-exec","enter",{swap:fixture("devin-project")});
  await scenario("droid-execute","enter",{swap:command.replace("command-proof.txt","not-reviewed.txt")});
  await scenario("droid-execute","enter",{swap:command.replace("\x1b[1m","").replace("No, cancel","\x1b[1mNo, cancel\x1b[0m")});
  await scenario("droid-create","enter",{swap:fixture("droid-create").replace("ALPHA-DROID","OTHER-DROID")});
  await scenario("devin-exec","esc",{flipTurn:true});
  assert.equal(read("bytes"),"\r\x1b".repeat(4));
  console.log("PASS",serial,"scenarios, 8 single-byte writes, no external agents");
}
(mobile ? harness(null) : withFixturePage(harness)).catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{
  try {tmux("kill-server");} catch {}
  fs.rmSync(home,{recursive:true,force:true,maxRetries:20,retryDelay:100});
});
