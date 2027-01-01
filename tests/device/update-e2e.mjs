// The app updates itself on the emulator: a fake GitHub Release on this computer, real packages, the real system installer.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { adb, APP, computer, emulator, HOST, inApp, Phone, results, root, SDK, shell, sleep, until } from "./phone.mjs";

const show = results(), phone = new Phone(), T = (id) => `[data-testid="${id}"]`, work = mkdtempSync(join(tmpdir(), "heeler-update-")), home = join(work, "home"), files = join(work, "release");
for (const dir of [home, files, join(work, "bin")]) mkdirSync(dir, { recursive: true });
/** The version under test is the one in build.gradle. */
const NOW = /versionName '([^']+)'/.exec(readFileSync(join(root, "build.gradle"), "utf8"))[1];
const built = join(root, "build/outputs/apk/debug/HeelerAndroid-debug.apk"), tools = join(SDK, "build-tools/35.0.0"), NEXT = "0.3.0-bot.99", asset = `HeelerAndroid-${NEXT}-release.apk`;
const env = { ...process.env, JAVA_HOME: process.env.JAVA_HOME || join(homedir(), "software/android-studio/jbr"), ANDROID_HOME: SDK };
const build = (to, ...options) => { execFileSync("./gradlew", ["--no-daemon", "assembleDebug", "-q", ...options], { cwd: root, env, stdio: ["ignore", "ignore", "inherit"] }); copyFileSync(built, join(work, to)); };
/** Every curl on this computer that fetches the package, whoever started it. */
const downloads = () => readdirSync("/proc").filter((pid) => { try { const args = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0"); return args[0].endsWith("curl") && args.some((arg) => arg.endsWith(":" + port + "/" + asset)); } catch { return false; } });
const alive = () => assert.deepEqual(strangers.map((child) => [child.exitCode, child.signalCode]), [[null, null], [null, null]], "processes that are not ours go on");
let strangers = [];
let pc, server, port, slow = 0, hits = [], had = "default";
const flag = join(work, "computer-offline"), offline = (on) => on ? writeFileSync(flag, "") : rmSync(flag, { force: true });
const phoneNet = (on) => { try { adb("reverse", ...(on ? [`tcp:${port}`, `tcp:${port}`] : ["--remove", `tcp:${port}`])); } catch (e) { if (on) throw e; } };
/** What GitHub would list. `sum` can lie. */
function publish(apk, { sum, version = NEXT } = {}) {
  const asset = `HeelerAndroid-${version}-release.apk`;
  copyFileSync(join(work, apk), join(files, asset));
  writeFileSync(join(files, "SHA256SUMS"), `${sum ?? createHash("sha256").update(readFileSync(join(files, asset))).digest("hex")}  ${asset}\n`);
  const url = (name) => `http://127.0.0.1:${port}/${name}`;
  writeFileSync(join(files, "releases.json"), JSON.stringify([{ tag_name: "v" + version, draft: false, prerelease: true, body: "## 更新内容\n\n- 新的 Bot 界面\n- App 能自己更新\n\n<details><summary>Build record</summary>x</details>", assets: [{ name: asset, size: statSync(join(files, asset)).size, browser_download_url: url(asset) }, { name: "SHA256SUMS", size: 90, browser_download_url: url("SHA256SUMS") }] }]));
}
/** Fails when the app's files cannot be read, so that this is not taken for an empty directory. */
const onPhone = () => { const seen = inApp("ls cache/update; echo read").split("\n").filter(Boolean); if (seen.pop() !== "read") throw new Error("the app's files cannot be read now"); return seen; }, remoteDir = join(home, ".cache/heeler-update"), onComputer = () => existsSync(remoteDir) ? readdirSync(remoteDir) : [];
const clean = (when) => until("nothing is left " + when, () => !onPhone().length && !existsSync(remoteDir), 25_000);
const version = () => /versionName=(\S+)/.exec(shell("dumpsys package " + APP))[1];
const allowedBefore = () => /REQUEST_INSTALL_PACKAGES: (\w+)/.exec(shell(`appops get ${APP} REQUEST_INSTALL_PACKAGES`))?.[1] || "default";
const permission = (mode) => shell(`appops set ${APP} REQUEST_INSTALL_PACKAGES ${mode}`);
const button = (node) => /packageinstaller/.test(node.app) && /^(update|install|更新|安装)$/i.test(node.text), no = (node) => /packageinstaller/.test(node.app) && /^(cancel|取消)$/i.test(node.text);
// The row with the switch. Android 15 draws it without the class of a switch.
const source = (node) => /settings/.test(node.app) && (/^(Allow from this source|允许来自此来源的应用)$/.test(node.text) || /switch/i.test(node.kind));
const check = async () => { await phone.eval("dismiss(), void openUpdate()"); };
const start = async () => { await check(); await phone.tap(T("update-start")); };
const refused = async (why) => { await phone.see(T("update-failed"), why, 60_000); assert.equal(version(), NOW); assert.equal(await phone.eval("document.readyState"), "complete"); await clean("after a refusal"); };
try {
  await emulator();
  build("next.apk", "-PheelerVersionCode=99", "-PheelerVersionName=" + NEXT);
  build("older.apk", "-PheelerVersionCode=2", "-PheelerVersionName=" + NEXT);
  build("base.apk"); // last, so that what lies in build/outputs is the app itself again
  execFileSync(join(env.JAVA_HOME, "bin/keytool"), ["-genkeypair", "-keystore", join(work, "other.jks"), "-storepass", "throwaway", "-keypass", "throwaway", "-alias", "a", "-keyalg", "RSA", "-keysize", "2048", "-validity", "2", "-dname", "CN=Somebody Else"], { stdio: "ignore" });
  copyFileSync(join(work, "next.apk"), join(work, "other.apk"));
  execFileSync(join(tools, "apksigner"), ["sign", "--ks", join(work, "other.jks"), "--ks-pass", "pass:throwaway", join(work, "other.apk")], { env });

  server = http.createServer((request, response) => {
    const file = join(files, request.url.slice(1).replace(/[^\w.-]/g, ""));
    hits.push([request.url, request.headers["user-agent"] || ""]);
    if (!existsSync(file)) return void response.writeHead(404).end();
    response.writeHead(200, { "content-length": statSync(file).size });
    const input = createReadStream(file, { highWaterMark: 256 * 1024 });
    if (!slow || !file.endsWith(".apk")) return void input.pipe(response);
    input.on("data", (part) => { input.pause(); response.write(part); setTimeout(() => input.resume(), slow); }).on("end", () => response.end());
    response.on("close", () => input.destroy());
  });
  port = await new Promise((done) => server.listen(0, "127.0.0.1", () => done(server.address().port)));
  // The computer's own curl, which can be cut off from the network.
  const curl = execFileSync("bash", ["-c", "command -v curl"], { encoding: "utf8" }).trim();
  writeFileSync(join(work, "bin/curl"), `#!/bin/sh\n[ -e "${flag}" ] && { echo "curl: (6) Could not resolve host" >&2; exit 6; }\nexec ${curl} "$@"\n`);
  chmodSync(join(work, "bin/curl"), 0o755);
  pc = await computer(home, { path: join(work, "bin") + ":" + process.env.PATH });
  assert.equal(pc.run("command -v curl").trim(), join(work, "bin/curl"));
  phone.install(join(work, "base.apk"));
  shell(`run-as ${APP} sh -c 'mkdir -p files; echo http://127.0.0.1:${port} > files/update-source'`);
  had = allowedBefore();
  permission("allow");
  publish("next.apk");
  await phone.start();
  await phone.addHost(pc);

  await show("check-in-settings", async () => {
    await phone.tap('nav [aria-label="设置"]');
    await phone.tap('[aria-label="检查更新"]');
    await phone.see(T("update-now"), "现在是 " + NOW);
    await phone.see(".sheet", "有新版 " + NEXT);
    const notes = await phone.eval(() => document.querySelector('[data-testid="update-notes"]').innerText);
    assert.match(notes, /新的 Bot 界面[\s\S]*App 能自己更新/);
    assert.doesNotMatch(notes, /Build record/);
    await phone.shot("20-update");
    const pick = await phone.eval(() => { const r = (tag, prerelease) => ({ tag_name: tag, prerelease, assets: [{ name: "HeelerAndroid-" + tag + "-release.apk", size: 1, browser_download_url: "u" }, { name: "SHA256SUMS", browser_download_url: "s" }] }), list = [r("v0.4.0-bot.1", true), r("v0.3.0", false), r("v0.2.18", false)]; return [newerRelease(list, "0.2.18"), newerRelease(list, "0.3.0-bot.1"), newerRelease(list, "0.3.0"), newerRelease([r("v0.3.0", false)], "0.3.0-bot.10"), newerRelease([r("v0.3.0-bot.9", true)], "0.3.0-bot.10")].map((x) => x?.version ?? null); });
    assert.deepEqual(pick, ["0.3.0", "0.4.0-bot.1", null, "0.3.0", null], "a release build gets releases only, a test build also prereleases");
    await phone.back();
  });
  await show("bad-checksum", async () => { publish("next.apk", { sum: "0".repeat(64) }); await start(); await refused("校验值不对"); await phone.shot("21-refused");
    publish("next.apk", { version: "0.4.0-bot.1" }); await start(); await refused("和说的版本不一致"); });
  await show("wrong-signer", async () => { publish("other.apk"); await start(); await refused("签名和现在的不一样"); });
  await show("older-version", async () => { publish("older.apk"); await start(); await refused("不比现在的版本新"); });
  publish("next.apk");

  await show("one-file-each-side", async () => {
    // Not ours, though they name the same file: a look at it, and the same download under another home.
    const other = join(work, "other/.cache/heeler-update/heeler.apk.part"), url = `http://127.0.0.1:${port}/${asset}`;
    mkdirSync(dirname(other), { recursive: true });
    strangers = [spawn("tail", ["-F", join(remoteDir, "heeler.apk.part")], { stdio: "ignore" }), spawn("sh", ["-c", `curl -fsSL --limit-rate 1k -o "${other}" ${url}; :`], { stdio: "ignore" })];
    slow = 90;
    const most = { phone: 0, computer: 0 }, seen = new Set();
    await start();
    await until("the installer opens", () => { const a = onPhone(), b = onComputer(); most.phone = Math.max(most.phone, a.length); most.computer = Math.max(most.computer, b.length); for (const name of a) seen.add("phone " + name); for (const name of b) seen.add("computer " + name); return a.includes("heeler.apk") && !existsSync(remoteDir); }, 90_000);
    assert.deepEqual([most.phone, most.computer], [1, 1]);
    assert.ok([...seen].every((name) => /heeler\.apk(\.part)?$/.test(name)) && seen.has("computer heeler.apk.part"), [...seen].join());
    assert.equal(inApp("ls -d cache/update/heeler.apk"), "cache/update/heeler.apk");
  });
  await show("cancel-cleans", async () => {
    await phone.tapSystem("the system asks", no);
    await until("the app is told", () => phone.eval(() => document.querySelector("#toast").textContent.includes("没有安装")), 20_000);
    await clean("after the installer was refused");
    await start();
    await until("the computer downloads", () => onComputer().length === 1);
    await phone.shot("22-downloading");
    await phone.tap(T("update-cancel"));
    await clean("after cancelling a download");
    await sleep(1500);
    assert.ok(!existsSync(remoteDir), "a download that goes on does not bring it back");
    await until("its own curl ended", () => downloads().length === 1);
    alive();
    assert.equal(version(), NOW);
  });
  await show("crash-cleans", async () => {
    await start();
    await until("the computer downloads", () => onComputer().length === 1);
    shell("am force-stop " + APP);
    assert.equal(onComputer().length, 1);
    shell(`run-as ${APP} sh -c 'mkdir -p cache/update; echo half > cache/update/heeler.apk.part'`);
    slow = 0;
    await phone.start();
    await phone.connected();
    await clean("after the next start");
    await until("the download from before the crash ended", () => downloads().length === 1);
    alive();
  });
  await show("both-fail-old-works", async () => {
    offline(true); phoneNet(false);
    await check();
    await phone.see(T("update-failed"), "电脑「我的电脑」：连不上 GitHub", 60_000);
    await phone.see(T("update-failed"), "手机自己");
    await phone.shot("23-both-fail");
    await phone.back();
    await phone.tap('nav [aria-label="主机"]');
    await phone.see("main", "我的电脑");
    assert.equal(version(), NOW);
    await clean("after both failed");
  });
  await show("direct-fallback", async () => {
    // The computer could do it as well: the phone goes first and the computer is not asked.
    offline(false); phoneNet(true); hits = [];
    await start();
    await phone.tapSystem("the system asks", no, 60_000);
    assert.ok(hits.some(([url, agent]) => url === "/" + asset && !/curl/.test(agent)), "the phone fetched it itself");
    assert.ok(!hits.some(([, agent]) => /curl/.test(agent)));
    await clean("after the phone's own download");
    // A download that was cancelled does not spoil the next look, also without the computer.
    slow = 120;
    await start();
    await until("the phone downloads", () => onPhone().length === 1);
    await phone.back();
    await clean("after closing the sheet");
    slow = 0;
    await check();
    await phone.see(".sheet", "有新版 " + NEXT);
    await phone.back();
    offline(false); phoneNet(false);
  });
  await show("from-chat", async () => {
    // What the Bot delivered lies on the computer. Neither side can reach a release now.
    offline(true); phoneNet(false); hits = [];
    const place = join(home, "从 Bot 来的"), from = async (name) => { await phone.eval(([id, path]) => { dismiss(); void installFile(hosts.find((h) => h.id === id), path); }, [HOST, join(place, name)]); };
    mkdirSync(place);
    for (const name of ["next.apk", "other.apk", "older.apk"]) copyFileSync(join(work, name), join(place, name));
    writeFileSync(join(place, "note.apk"), "no package");
    for (const [name, why] of [["other.apk", "签名和现在的不一样"], ["older.apk", "不比现在的版本新"], ["note.apk", "不是 Heeler 的安装包"], ["gone.apk", "没有这个文件"]]) { await from(name); await refused(why); }
    await from("next.apk");
    await phone.see(".sheet", NEXT + " 传到手机了", 60_000);
    await phone.tapSystem("the system asks", no, 60_000);
    await clean("after the installer was refused");
    assert.deepEqual(readdirSync(place).sort(), ["next.apk", "note.apk", "older.apk", "other.apk"], "the files on the computer are the user's and stay");
    assert.equal(hits.length, 0);
    offline(false);
  });
  await show("permission-return", async () => {
    // Android ends an app whose permission is taken away. Giving it does not.
    permission("default");
    await phone.start();
    await phone.connected();
    await start();
    const list = await until("the setting opens", () => { const nodes = phone.system(); return nodes.find(source) && nodes; }, 60_000);
    assert.ok(list.some((x) => x.text === "Heeler"), "the switch of this app");
    await phone.back();
    await phone.see(T("update-failed"), "没有打开“允许安装应用”", 20_000);
    await clean("without the permission");
    await start();
    await phone.tapSystem("the switch", source, 60_000);
    await phone.back();
    await until("the installer opens by itself", () => phone.system().some(button), 30_000);
  });
  await show("via-computer", async () => {
    // The phone has no way to the release: what waits in the installer came through the computer.
    assert.ok(hits.filter(([url]) => url === "/" + asset).at(-1)[1].includes("curl"));
    assert.throws(() => execFileSync("bash", ["-c", `adb -s emulator-5554 reverse --list | grep -q tcp:${port}`]));
  });
  const before = { hosts: inApp("cat shared_prefs/hosts.xml"), key: await phone.eval("call('list').then((x) => x.pub)") };
  await show("installed-keeps-data", async () => {
    await phone.tapSystem("the user installs", button);
    await until("the new version is there", () => version() === NEXT, 60_000);
    await clean("after installing");
    await phone.start();
    assert.equal(await phone.eval("call('updateInfo').then((x) => x.version)"), NEXT);
    assert.equal(inApp("cat shared_prefs/hosts.xml"), before.hosts);
    assert.equal(await phone.eval("call('list').then((x) => x.pub)"), before.key);
    await phone.connected();
    await phone.tap('nav [aria-label="设置"]');
    await phone.see('[aria-label="检查更新"]', NEXT);
  });
  assert.deepEqual(phone.errors, []);
} catch (e) {
  console.error(e);
  try { await phone.shot("failed"); console.error((await phone.eval("document.body.innerText")).slice(0, 800)); } catch {}
  process.exitCode = 1;
} finally {
  offline(false);
  for (const child of strangers) child.kill();
  for (const pid of downloads()) try { process.kill(+pid); } catch {}
  await phone.removeHost();
  phone.leave();
  try { permission(had); shell(`run-as ${APP} rm -f files/update-source`); if (existsSync(join(work, "base.apk"))) phone.install(join(work, "base.apk")); } catch (e) { console.error(e.message); }
  if (port) phoneNet(false);
  pc?.close();
  server?.close();
  rmSync(work, { recursive: true, force: true });
}
process.exit(process.exitCode ?? 0);
