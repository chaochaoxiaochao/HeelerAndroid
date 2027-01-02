// The real app on the emulator, over real SSH, with the real service, Herdr and Pi. Only the models are scripted.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { APP, computer, emulator, HOST, Phone, results, root, shell, sleep, until } from "./phone.mjs";
import { START, story } from "./bot-story.mjs";

const bot = resolve(process.env.PI_BOT_DIR || join(root, "../pi-toolkit-bot/packages/pi-bot"));
const { world } = await import(pathToFileURL(join(bot, "tests/e2e/fixture.mjs")).href);
const show = results(), phone = new Phone(), T = (id) => `[data-testid="${id}"]`, notes = mkdtempSync(join(tmpdir(), "heeler-story-"));
writeFileSync(join(notes, "story.json"), JSON.stringify(story));
let w, pc, herdr, subscribed = false, mayNotify = true;
const names = ["深色模式", "CI 为什么红", "鹈鹕动图"], card = (title, id = "card-choice") => `${T(id)}:has(.botAbout[aria-label="${title}"])`;
const hold = (name) => writeFileSync(join(w.home, "hold-" + name), ""), go = (name) => rmSync(join(w.home, "hold-" + name), { force: true });
const state = async (title) => (await w.task(title))?.status, words = (title, text) => w.db("SELECT outbox.state FROM outbox JOIN tasks ON tasks.id=outbox.task_id WHERE title=? AND words=? AND outbox.state<>'dropped'", title, text).length;
try {
  await emulator();
  w = await world({ projects: ["HeelerAndroid", "pi-toolkit"], env: { E2E_STORY: join(notes, "story.json") } });
  writeFileSync(join(w.repos.HeelerAndroid, "AGENTS.md"), "# 规矩\n\n- 改界面要在模拟器上截图看过\n- 合入前跑 ci/test.sh\n");
  w.git(w.repos.HeelerAndroid, "add", "."); w.git(w.repos.HeelerAndroid, "commit", "-qm", "rules"); w.git(w.repos.HeelerAndroid, "push", "-q", "origin", "main");
  names.forEach(hold); hold("番茄钟");
  pc = await computer(w.home);
  phone.install(process.env.HEELER_APK || join(root, "build/outputs/apk/debug/HeelerAndroid-debug.apk"));
  await phone.start();
  await phone.addHost(pc);

  await show("chat", async () => {
    await phone.tap(T("bot-entry"));
    await phone.say(START);
    await phone.see(T("live-card"), "鹈鹕动图");
    await until("each has its own agent", async () => (await Promise.all(names.map((name) => w.task(name)))).every((task) => task?.steps.length === 3), 90_000);
    assert.equal(w.db("SELECT 1 FROM tasks").length, 3);
  });
  await show("three-asks", async () => {
    await phone.see(T("bot-say"), "3 项等你处理", 60_000);
    await phone.shot("01-three-asks");
    await phone.tap(card("鹈鹕动图") + " " + T("choice-option"), "就要动图");
    await phone.tap(card("深色模式") + " " + T("choice-option"), "跟随系统");
    await phone.see(card("深色模式") + " " + T("answered"), "跟随系统");
    await phone.shot("02-answered");
    await phone.tap(card("CI 为什么红") + " " + T("choice-option"), "先别跑");
    await until("the answers arrive", () => names.every((name) => w.count(name, "用户决定了") === 1), 30_000);
    assert.deepEqual([w.count("深色模式", "决定了：跟随系统"), w.count("CI 为什么红", "决定了：先别跑"), w.count("鹈鹕动图", "决定了：就要动图")], [1, 1, 1]);
    for (const [name, own] of [["深色模式", "跟随系统"], ["CI 为什么红", "先别跑"], ["鹈鹕动图", "就要动图"]]) for (const other of names) if (other !== name) assert.equal(w.count(other, "决定了：" + own), 0);
    await phone.see(T("live-row"), "在改颜色");
    await phone.shot("03-working");
  });
  // The agents are held in the middle of their work and read this only when they go on: the case is decided there.
  await phone.say("背景再深一点");
  await phone.see(T("route-label"), "深色模式 · 接着做 · HeelerAndroid");
  await phone.shot("04-route");
  await phone.tap('[aria-label="改这句的归属"]');
  await phone.shot("05-move");
  await phone.tap(T("move-to"), "鹈鹕动图");
  await phone.see(T("route-label"), "鹈鹕动图 · 接着做");
  assert.deepEqual([words("鹈鹕动图", "背景再深一点"), words("深色模式", "背景再深一点")], [1, 0]);
  await show("terminal", async () => {
    await phone.tap(T("work-open"));
    await phone.see(T("work-sheet"), "改颜色");
    await phone.shot("06-work");
    await phone.tap('.botJob[data-task-id="' + (await w.task("深色模式")).id + '"] ' + T("task-terminal"));
    await phone.see(".xterm");
    await until("the agent's own screen", () => phone.eval(() => { const b = terminal?.buffer.active; return !!b && Array.from({ length: b.length }, (_, i) => b.getLine(i).translateToString(true)).join("").replace(/\s/g, "").includes("bot/dark-mode"); }), 30_000); // its branch, in the footer that is always on screen
    await phone.see(T("terminal-title"), "深色模式 · 终端");
    await sleep(1500);
    await phone.shot("07-terminal");
    await phone.tap(T("back"));
    await phone.see(T("bot-chat"));
  });
  await show("stop-one", async () => {
    await phone.say("帮我做个番茄钟");
    await phone.see(T("route-label"), "番茄钟 · 新的事");
    assert.equal(await state("番茄钟"), "queued", "the fourth waits");
    await phone.say("停一下");
    await phone.see(T("card-choice") + '[data-type="stop"]', "停哪件");
    assert.deepEqual(await Promise.all(names.map(state)), ["running", "running", "running"]);
    await phone.shot("08-stop-which");
    assert.equal(await state("番茄钟"), "queued", "nothing at all is stopped before the tap");
    await phone.tap(T("card-choice") + '[data-type="stop"] ' + T("choice-option"), "番茄钟");
    await until("it stops", async () => await state("番茄钟") === "stopped");
    assert.deepEqual(await Promise.all(names.map(state)), ["running", "running", "running"]);
  });
  names.forEach(go);
  await show("move-route", async () => {
    const wish = "用户又说：背景再深一点";
    await until("it reaches the agent it was moved to", () => w.count("鹈鹕动图", wish) === 1, 60_000);
    await until("all are done", async () => ["awaiting_merge", "done"].includes(await state("深色模式")) && await state("鹈鹕动图") === "done", 90_000);
    assert.deepEqual([w.count("鹈鹕动图", wish), w.count("CI 为什么红", "背景再深一点")], [1, 0], "once, and nowhere else");
    // The first agent either never read it or read that it was taken back.
    assert.equal(w.count("深色模式", "用户撤回了这句"), w.count("深色模式", wish));
  });
  await show("merge-card", async () => {
    await phone.see(T("card-merge"), "深色模式做好了", 90_000);
    await phone.see(card("CI 为什么红", "card-done"), "写死了年份", 60_000);
    await phone.see(card("鹈鹕动图", "card-done"), "动图做好了", 60_000);
    // A diagram in a report is drawn by the real WebView, and opens in full.
    const diagram = card("CI 为什么红", "card-done") + " .chat-diagram";
    await phone.see(diagram, "系统时钟");
    await phone.eval((at) => { const l = document.querySelector("#botList"); l.stick = false; document.querySelector(at).scrollIntoView({ block: "center" }); }, diagram);
    await phone.shot("06-diagram");
    await phone.tap(diagram);
    await phone.see(".diagram-canvas", "系统时钟");
    assert.ok(await phone.eval(() => document.querySelector(".diagram-canvas svg").getBoundingClientRect().width > innerWidth * .6), "as large as the screen allows");
    await phone.shot("06-diagram-full");
    await phone.back();
    await phone.see(T("bot-picture") + " img");
    const main = () => w.git(w.repos.HeelerAndroid, "rev-parse", "main"), remote = () => w.git(w.remotes.HeelerAndroid, "rev-parse", "main"), before = main();
    await phone.eval(() => { const l = document.querySelector("#botList"); l.stick = false; l.scrollTop = document.querySelector('[data-testid="card-done"]').closest("[data-key]").offsetTop - l.offsetTop - 8; });
    await phone.shot("09-results");
    await phone.say("合入");
    await phone.see(".botBubble", "打字不算");
    assert.equal(main(), before);
    await phone.see(T("card-merge"), "合入 main");
    await phone.shot("10-merge");
    await phone.tap(T("merge-confirm"));
    await phone.see(T("card-push"), "推送到远端吗", 60_000);
    assert.notEqual(main(), before);
    assert.equal(remote(), before, "a merge pushes nothing");
    await phone.shot("11-push");
    await phone.tap(T("push-allow"));
    await until("it is pushed", () => remote() === main(), 30_000);
    await phone.see(T("card-push"), "已推送");
  });
  await show("projects", async () => {
    await phone.say("以后 Heeler 的按钮都用圆角");
    await phone.see(T("card-memory"), "只在 HeelerAndroid 里用");
    await phone.shot("12-memory");
    await phone.tap(T("projects-open"));
    await phone.see(T("project-row"), "HeelerAndroid");
    await phone.shot("13-projects");
    await phone.tap(T("project-row"), "HeelerAndroid");
    await phone.see(T("project-page"), "按钮都用圆角");
    await phone.see(T("project-page"), "合入前跑 ci/test.sh");
    await phone.shot("14-project");
    await phone.back(); await phone.back();
    await phone.see(T("bot-chat"));
  });
  await show("schedules", async () => {
    await phone.say("每天 9:00 看一下 CI，红了告诉我");
    await until("it is set", () => w.db("SELECT enabled FROM schedules")[0]?.enabled === 1);
    await phone.tap(T("schedule-open"));
    await phone.see(T("schedule-row"), "看 CI");
    await phone.shot("15-schedules");
    await phone.tap(T("schedule-toggle"));
    await until("it is off", () => w.db("SELECT enabled FROM schedules")[0].enabled === 0);
    await phone.back();
  });
  await show("persona", async () => {
    await phone.tap(T("bot-about"));
    await phone.see(T("bot-tones"));
    await phone.shot("16-bot");
    await phone.tap(T("bot-tone"), "活泼");
    await phone.see(T("bot-tone") + ".on", "活泼");
    assert.equal((await w.call("persona.list")).tone, "活泼");
  });
  await show("kits", async () => {
    // Installed while the service runs: the page reads Pi anew, and nothing new is added by itself.
    const dir = join(w.home, ".pi", "agent", "skills", "star-map");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), "---\nname: star-map\ndescription: Draws a map of the stars.\n---\nDraw it.\n");
    await phone.tap(T("kits-open"));
    await phone.tap(T("kits-more"));
    await phone.see(T("kit-about"), "star-map");
    assert.equal((await w.call("kits.list")).kits.find((kit) => kit.name === "star-map").on, false);
    await phone.tap('[aria-label="添加 star-map"]');
    await until("the bot has it", async () => (await w.call("kits.list")).kits.find((kit) => kit.name === "star-map").on);
    await phone.shot("16-kits-add");
    await phone.back();
    await phone.see(T("kit-row"), "star-map");
    await phone.shot("16-kits");
    await phone.back();
  });
  await show("models", async () => {
    await phone.tap(T("model-tasks"));
    await phone.see(T("model-default") + ".on", "Default（");
    await phone.tap(T("model-from"));
    await phone.see(T("model-sheet"), "other");
    // A real finger moves the wheel elsewhere; here its place is set and its own scroll event chooses.
    await phone.eval(() => { const wheel = document.querySelector(".modelWheel"); wheel.scrollTop = [...wheel.children].findIndex((e) => e.textContent === "other") * 46; });
    await phone.see('.modelWheel [aria-selected="true"]', "other");
    await phone.see(T("model-level"), "思考深度");
    await phone.shot("16-model");
    await phone.tap(T("model-use"));
    await phone.see(T("model-tasks"), "other");
    assert.equal((await w.call("model.list")).tasks.model, "offline/other");
    await phone.tap(T("model-tasks"));
    await phone.tap(T("model-default"));
    await phone.tap(T("model-use"));
    await phone.see(T("model-tasks"), "Default（");
  });
  await show("context", async () => {
    await phone.tap(T("context-open"));
    const { auto, tokens } = await w.call("bot.context");
    await phone.see(T("bot-context"), Math.round(tokens / auto * 100) + "%");
    await phone.see(T("bot-context"), "已用 " + tokens.toLocaleString("en-US"));
    await phone.tap(T("bot-compact"));
    await phone.see(".sheet", "压缩", 60_000);
    await phone.back();
    await phone.shot("17-context");
    await phone.eval(() => { const e = document.querySelector('[data-limit="auto"]'); e.value = e.dataset.stops.split(",").indexOf("60000"); for (const type of ["input", "change"]) e.dispatchEvent(new Event(type, { bubbles: true })); });
    await until("the limit is kept", async () => (await w.call("bot.context")).auto === 60_000, 15_000);
    await phone.tap(T("bot-new"));
    await phone.tap(".sheet .primary");
    await until("the bot starts afresh", async () => (await w.call("bot.context")).parts.chat === 0, 30_000);
    await phone.back();
    await phone.back();
    await phone.see(T("bot-chat"));
    assert.equal((await w.call("chat.list")).messages.filter((m) => m.text === START).length, 1, "what was said is still there");
    assert.equal(await phone.eval(() => document.querySelectorAll('[data-testid="card-done"]').length), 0, "what was seen is folded away");
    await phone.tap(T("chat-older"));
    await phone.tap(T("live-row"), "深色模式");
    await phone.see(T("task-page"), "跟随系统");
    await phone.see(T("talk-dispatch"), "派活");
    await phone.see(T("talk-plan"), "找页面");
    await phone.see(T("talk-report"), "深色模式做好了");
    await phone.shot("18-task");
    const panes = w.panes().panes.length;
    await phone.tap("#botTools " + T("task-terminal"));
    await phone.see(T("terminal-title"), "只能看");
    await phone.see(".xterm", "");
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await phone.shot("18-terminal-over");
    assert.equal(w.panes().panes.length, panes, "the terminal was still there");
    await phone.back();
    await phone.see(T("task-page"));
  });
  await show("done-notice", async () => {
    // What the phone tells, in the order a user meets it: elsewhere in the app, in the background, and in the chat itself.
    mayNotify = /POST_NOTIFICATIONS: granted=true/.test(shell("dumpsys package " + APP));
    shell("pm grant " + APP + " android.permission.POST_NOTIFICATIONS");
    const posted = () => shell("dumpsys notification --noredact").split("NotificationRecord(").slice(1).filter((x) => x.includes("pkg=" + APP));
    const told = () => posted().filter((x) => x.includes("tag=bot:") && x.includes("生日贺卡") && x.includes("Bot · 做好了")).length;
    const chip = () => posted().find((x) => x.includes("channel=agent_live"))?.match(/android\.shortCriticalText=String \((.*?)\)/)?.[1] ?? "";
    // The step as the page of the task marks it. A new round has the usual steps until its agent names its own.
    const onPage = async () => { const { plan } = (await w.task("生日贺卡")).view, at = plan.findIndex((step) => ["now", "wait"].includes(step.state)); return at < 0 ? null : `第 ${at + 1}/${plan.length} 步`; };
    const sameStep = async (what) => { let seen; await until(what, async () => { seen = [chip(), await onPage()]; return seen[0] !== "" && seen[0] === seen[1]; }, 15_000).catch((e) => { throw new Error(e.message + ": top of the screen and page " + JSON.stringify(seen)); }); console.log(what + ": " + seen[0]); };
    const again = async (text) => { hold("生日贺卡"); await w.call("task.message", { id: (await w.task("生日贺卡")).id, text, key: text }); await until("it goes on", async () => (await w.task("生日贺卡"))?.status === "running"); };
    await phone.back();
    hold("生日贺卡");
    await phone.say("给妈妈做张贺卡");
    await until("it is at its last step", async () => (await w.task("生日贺卡"))?.at === 1, 60_000);
    // Notices need the user's own Herdr session as well. This one lives in the temporary home, and only there.
    assert.ok(w.vars.HOME === w.home && !Object.keys(w.vars).some((key) => key.startsWith("HERDR_")), "never the user's own Herdr");
    herdr = spawn("herdr", ["server"], { env: w.vars, cwd: w.home, stdio: "ignore" });
    await until("its socket", () => existsSync(join(w.home, ".config/herdr/herdr.sock")), 15_000);
    subscribed = true;
    await phone.eval((id) => call("pushSubscribe", { id }), HOST);
    await until("the service follows", async () => await phone.eval((id) => Android.pushState(id), HOST) === "online", 60_000);
    await until("the step is the one on its page", () => chip() === "第 2/2 步", 15_000);
    // The app is open on another page: it is told all the same, and shown for a moment where progress is.
    await phone.eval(() => go(0));
    await sleep(1500);
    assert.equal(told(), 0);
    go("生日贺卡");
    await until("told while the app is open elsewhere", () => told() === 1, 60_000);
    // The notice is posted first, the top of the screen right after it.
    const since = Date.now();
    await until("the result at the top of the screen", () => chip() === "✓ 做好了", 3000);
    console.log("the result was at the top of the screen " + (Date.now() - since) + " ms after the notice was seen");
    await until("the top of the screen is free again", () => chip() === "", 12_000);
    assert.equal(told(), 1, "the notice stays");
    // It goes on: the result of the earlier round is no news any more.
    await again("字大一点");
    await until("the old notice is gone", () => told() === 0, 15_000);
    await sameStep("progress of the next round");
    shell("input keyevent KEYCODE_HOME");
    await sleep(1500);
    // Herdr's stream breaks. The bot does not need it.
    try { pc.run(`pkill -f -- '-- [w]atch .*${w.home}'`); } catch { /* the signal can end this command as well */ }
    go("生日贺卡");
    await until("the phone tells it", () => told() === 1, 60_000);
    await sleep(8000);
    assert.equal(told(), 1, "once");
    await until("Herdr's stream is back over the same connection", async () => await phone.eval((id) => Android.pushState(id), HOST) === "online", 40_000);
    shell("cmd statusbar expand-notifications");
    await sleep(1200);
    await phone.shot("19-done-notice");
    await phone.tapSystem("the notification", (x) => x.text.includes("Bot · 做好了"));
    await phone.attach();
    await phone.see(card("生日贺卡", "card-done") + " .botDone", "✓", 30_000);
    await phone.shot("19-done-opened");
    // A notification leads to one result. The line leads to any other that is new, and then the face rests.
    // Both are read at once: a card that is on screen can be seen at any moment.
    const look = () => phone.eval(() => [document.querySelector(".botNow .botFace").dataset.mood, botNews(botView.host).map((c) => c.title)]);
    await until("the card that was opened is seen", async () => !(await look())[1].includes("生日贺卡"), 15_000);
    await until("green until all are seen, then it rests", async () => {
      const [mood, left] = await look();
      if (left.length) assert.equal(mood, "done", left.join());
      if (left.length) await phone.eval(() => { if (botNews(botView.host).length) document.querySelector("#botSay").click(); });
      await sleep(1000);
      return !left.length && mood === "idle"; // green for a moment after the last one was seen
    }, 40_000);
    // Done while the user looks at the chat: nothing pops up, now or later.
    await until("seen in the app, gone from the shade", () => told() === 0, 10_000);
    await again("再加一朵花");
    await sameStep("progress of the third round");
    go("生日贺卡");
    await until("it is done", async () => (await w.task("生日贺卡"))?.status === "done", 60_000);
    await sleep(4000);
    assert.deepEqual([told(), chip()], [0, ""]);
    shell("input keyevent KEYCODE_HOME");
    await sleep(4000);
    assert.equal(told(), 0, "not told afterwards either");
    // An agent in a terminal of the user's own: it is told through Herdr, has its own switches, and is never at the top of the screen.
    const own = (...args) => execFileSync("herdr", args, { env: w.vars, cwd: w.home, encoding: "utf8" });
    const pane = JSON.parse(own("workspace", "create", "--cwd", w.home, "--label", "ranking")).result.root_pane.pane_id;
    const is = async (state) => { own("pane", "report-agent", pane, "--source", "fixture", "--agent", "codex", "--state", state); await sleep(1200); };
    const agentSays = (words) => posted().filter((x) => x.includes("tag=push:") && x.includes("终端 Agent · " + words)).length;
    await is("working");
    await sleep(3000);
    assert.deepEqual([agentSays(""), chip()], [0, ""], "work in a terminal is not shown");
    await is("blocked");
    await until("it asks", () => agentSays("等你回应") === 1, 20_000);
    assert.equal(chip(), "");
    await is("working"); await is("idle");
    await until("it is done", () => agentSays("做好了") === 1, 20_000);
    shell("cmd statusbar expand-notifications");
    await sleep(1200);
    await phone.shot("20-agent-notice");
    shell("cmd statusbar collapse");
    // Its switch is not the bot's.
    await phone.eval(() => Android.setNotice("agentDone", false));
    shell("am start -n " + APP + "/.Main");
    await phone.eval((id, pane) => Android.clearPaneNotice(id, pane, ""), HOST, pane);
    await until("seen in the app, gone from the shade", () => agentSays("") === 0, 10_000);
    shell("input keyevent KEYCODE_HOME");
    await sleep(1500);
    await is("working"); await is("idle");
    await sleep(5000);
    assert.equal(agentSays("做好了"), 0, "switched off");
    await is("working"); await is("blocked");
    await until("asking is still on", () => agentSays("等你回应") === 1, 20_000);
  });
  assert.deepEqual(phone.errors, []);
} catch (e) {
  console.error(e);
  try { await phone.shot("failed"); console.error((await phone.eval("document.body.innerText")).slice(0, 1500)); } catch {}
  if (w) console.error(w.log().slice(-1500));
  process.exitCode = 1;
} finally {
  try { await phone.eval(() => Android.setNotice("agentDone", true)); } catch { /* the app is gone */ }
  if (subscribed) try { await phone.eval((id) => call("pushUnsubscribe", { id }), HOST); } catch (e) { console.error("still subscribed: " + e.message); process.exitCode = 1; }
  await phone.removeHost();
  phone.leave();
  if (!mayNotify) try { shell("pm revoke " + APP + " android.permission.POST_NOTIFICATIONS"); } catch (e) { console.error(e.message); }
  herdr?.kill();
  pc?.close();
  await w?.close();
  rmSync(notes, { recursive: true, force: true });
}
process.exit(process.exitCode ?? 0);
