// Films the Bot on the emulator for a look at its motion: films and stills go to build/ui-review/film. See local-emulator.md.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { adb, computer, emulator, Phone, root, SERIAL, shell, shots, sleep, until } from "./phone.mjs";
import { START, story } from "./bot-story.mjs";

const bot = resolve(process.env.PI_BOT_DIR || join(root, "../pi-toolkit-bot/packages/pi-bot"));
const { world } = await import(pathToFileURL(join(bot, "tests/e2e/fixture.mjs")).href);
const phone = new Phone(), T = (id) => `[data-testid="${id}"]`, notes = mkdtempSync(join(tmpdir(), "heeler-story-")), out = join(shots, "film");
mkdirSync(out, { recursive: true });
writeFileSync(join(notes, "story.json"), JSON.stringify(story));
const names = ["深色模式", "CI 为什么红", "鹈鹕动图"];
let w, pc;
/** Films while `work` goes on. */
async function film(name, work) {
  const file = "/sdcard/heeler-film.mp4", child = spawn(process.env.ADB || "adb", ["-s", SERIAL, "shell", `screenrecord --bit-rate 12000000 --time-limit 60 ${file}`], { stdio: "ignore" }), ended = new Promise((done) => child.once("exit", done));
  await sleep(900);
  try { await work(); } finally { shell("pkill -INT screenrecord || true"); await ended; }
  await sleep(500);
  adb("pull", file, join(out, name + ".mp4"));
  shell("rm -f " + file);
}
const hold = (name) => writeFileSync(join(w.home, "hold-" + name), ""), go = (name) => rmSync(join(w.home, "hold-" + name), { force: true });
const card = (title, id = "card-choice") => `${T(id)}:has(.botAbout[aria-label="${title}"])`;
try {
  await emulator();
  w = await world({ projects: ["HeelerAndroid", "pi-toolkit"], env: { E2E_STORY: join(notes, "story.json") } });
  names.forEach(hold);
  pc = await computer(w.home);
  phone.install(join(root, "build/outputs/apk/debug/HeelerAndroid-debug.apk"));
  await phone.start();
  await phone.addHost(pc);
  await phone.tap(T("bot-entry"));
  await phone.see(T("bot-chat"));
  await film("1-idle-think-busy-ask", async () => {
    await sleep(5000);
    hold("bot");
    await phone.say(START);
    await sleep(3000);
    go("bot");
    await phone.see(T("bot-say"), "3 件在等你回话", 60_000);
    await sleep(3000);
    // The progress of the same tasks while each of them waits for an answer.
    await phone.eval(() => { const l = document.querySelector("#botList"); l.stick = false; l.scrollTop = 0; });
    await sleep(4000);
  });
  await phone.shot("33-progress-while-asked");
  await film("2-answer-progress-timers", async () => {
    for (const [title, label] of [["深色模式", "跟随系统"], ["CI 为什么红", "先别跑"], ["鹈鹕动图", "就要动图"]]) await phone.tap(card(title) + " " + T("choice-option"), label);
    await phone.eval(() => { const l = document.querySelector("#botList"); l.stick = false; l.scrollTop = 0; });
    await sleep(8000);
  });
  await film("3-done-hop", async () => {
    await phone.eval(() => { const l = document.querySelector("#botList"); l.stick = true; l.scrollTop = l.scrollHeight; });
    go("鹈鹕动图");
    await phone.see(card("鹈鹕动图", "card-done"), "动图做好了", 60_000);
    await sleep(5000);
  });
  go("CI 为什么红"); go("深色模式");
  await phone.see(T("card-merge"), "深色模式做好了", 90_000);
  await phone.see(card("CI 为什么红", "card-done"), "写死了年份", 60_000);
  await film("4-faces", async () => {
    await phone.tap(T("bot-about"));
    for (const pose of ["空闲", "在想", "在做", "等你", "做完了", "断线"]) { await phone.tap(T("bot-pose"), pose); await sleep(pose === "空闲" ? 5000 : 2300); }
    await phone.back();
  });
  const still = async (name) => {
    for (const [part, sel] of [["found", card("CI 为什么红", "card-done")], ["picture", card("鹈鹕动图", "card-done")], ["merge", T("card-merge")], ["asked", card("深色模式")]]) {
      await phone.eval((s) => { const l = document.querySelector("#botList"), e = document.querySelector(s).closest("[data-key]"); l.stick = false; l.scrollTop = e.offsetTop - l.offsetTop - 8; }, sel);
      await phone.shot(name + "-" + part);
    }
    await phone.tap(T("work-open"));
    await phone.shot(name + "-work");
    await phone.back();
    await phone.tap(T("projects-open")); await phone.shot(name + "-projects"); await phone.back();
  };
  await still("30-dark");
  shell("cmd uimode night no");
  await until("the light theme", () => phone.eval(() => document.documentElement.classList.contains("sLight")));
  await still("31-light");
  shell("cmd uimode night yes");
  shell("wm size 720x1280; wm density 360"); // 320 dp wide
  await sleep(2500);
  await phone.attach();
  await still("32-small");
  shell("cmd uimode night no");
  await until("the light theme", () => phone.eval(() => document.documentElement.classList.contains("sLight")));
  await still("34-small-light");
} catch (e) { console.error(e); process.exitCode = 1; } finally {
  shell("wm size reset; wm density reset; cmd uimode night yes");
  await phone.removeHost();
  phone.leave();
  pc?.close();
  await w?.close();
  rmSync(notes, { recursive: true, force: true });
}
process.exit(process.exitCode ?? 0);
