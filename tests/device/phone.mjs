// Drives the real app on emulator-5554: taps through adb, reads the page through the WebView's debugging port, and gives
// the app a computer of its own. That computer is a temporary sshd whose HOME is a temporary directory, so the app never
// sees the user's Bot, Herdr sessions or keys.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import net from "node:net";
import { homedir, userInfo } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// One adb for everything, the one on PATH: a client and a server of different versions lose the serial of a port forward.
export const root = fileURLToPath(new URL("../..", import.meta.url));
const SDK = process.env.ANDROID_HOME || join(homedir(), "Android", "Sdk"), ADB = process.env.ADB || "adb", APP = "dev.heeler", SERIAL = "emulator-5554", HOST = "e2ehost";
export const shots = join(root, "build", "ui-review");
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export async function until(what, check, ms = 30_000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) { try { const value = await check(); if (value) return value; last = undefined; } catch (e) { last = e; } await sleep(150); }
  throw new Error("timed out: " + what + (last ? ": " + last.message : ""));
}
export const adb = (...args) => execFileSync(ADB, ["-s", SERIAL, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
export const shell = (command) => adb("shell", command).replace(/\r/g, "");
export function results() {
  const cases = {}, save = () => { if (process.env.RESULT) writeFileSync(process.env.RESULT, JSON.stringify({ cases })); };
  save();
  return async (name, work) => { await work(); cases[name] = true; save(); console.log("PASS " + name); };
}

/** Starts the emulator when it is not running, and leaves it running. */
export async function emulator() {
  const up = () => { try { return shell("getprop sys.boot_completed").trim() === "1"; } catch { return false; } };
  if (!up()) {
    mkdirSync(join(root, "build", "local-emulator"), { recursive: true });
    spawn(join(SDK, "emulator", "emulator"), ["-avd", process.env.HEELER_AVD || "heeler-local", "-port", "5554", "-no-audio", "-no-boot-anim", "-gpu", "auto", "-accel", "on"], { detached: true, stdio: "ignore", env: { DISPLAY: ":0", ...process.env } }).unref();
    await until("the emulator starts", up, 180_000);
  }
  shell("input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard");
}

/** A computer for the app. `home` is what the app takes for the home of its user. */
export async function computer(home, { path = process.env.PATH } = {}) {
  const dir = join(home, "ssh");
  mkdirSync(dir, { mode: 0o700, recursive: true });
  const port = await new Promise((done) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port: free } = s.address(); s.close(() => done(free)); }); });
  const key = join(dir, "own"), user = userInfo().username;
  for (const name of ["host", "own"]) execFileSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", join(dir, name)]);
  const allow = (...lines) => writeFileSync(join(dir, "allowed"), [execFileSync("cat", [key + ".pub"], { encoding: "utf8" }).trim(), ...lines].join("\n") + "\n", { mode: 0o600 });
  allow();
  writeFileSync(join(dir, "config"), ["ListenAddress 127.0.0.1", "Port " + port, "HostKey " + join(dir, "host"), "PidFile " + join(dir, "pid"), "AuthorizedKeysFile " + join(dir, "allowed"), "AllowUsers " + user,
    'SetEnv "HOME=' + home + '" "PATH=' + path + '" "ZDOTDIR=' + home + '"', "PasswordAuthentication no", "KbdInteractiveAuthentication no", "UsePAM no", "StrictModes no", "MaxSessions 40", "Subsystem sftp internal-sftp", ""].join("\n"));
  const child = spawn("/usr/sbin/sshd", ["-D", "-e", "-f", join(dir, "config")], { stdio: "ignore" });
  const run = (command) => execFileSync("ssh", ["-F", "none", "-p", String(port), "-i", key, "-o", "IdentitiesOnly=yes", "-o", "UserKnownHostsFile=" + join(dir, "known"), "-o", "StrictHostKeyChecking=accept-new", "-o", "LogLevel=ERROR", user + "@127.0.0.1", command], { encoding: "utf8" });
  // Without this the app would talk to the user's own Bot. Nothing connects before it is certain.
  const seen = await until("sshd answers", () => run('printf %s "$HOME"'), 10_000).catch((e) => { child.kill(); throw e; });
  if (seen !== home) { child.kill(); throw new Error("the temporary sshd shows the home " + seen + "; refusing to go on"); }
  const reverse = (on) => { try { adb("reverse", ...(on ? ["tcp:" + port, "tcp:" + port] : ["--remove", "tcp:" + port])); } catch { if (on) throw new Error("adb reverse failed"); } };
  return { port, user, allow, run, reverse, fingerprint: execFileSync("ssh-keygen", ["-lf", join(dir, "host.pub")], { encoding: "utf8" }).split(" ")[1], close() { reverse(false); child.kill(); } };
}

export class Phone {
  /** Installs without touching the data that is there. */
  install(apk) { assert.match(adb("install", "--no-streaming", "-r", "-d", apk), /Success/); }
  async start() {
    shell("am force-stop " + APP);
    // NEW_TASK | CLEAR_TASK: a page of Android that an earlier run left on top would only be shown again.
    shell("am start -f 0x10008000 -n " + APP + "/.Main");
    await this.attach();
  }
  async attach() {
    this.detach();
    await until("the app answers", async () => {
      const pid = shell("pidof " + APP + " || true").trim();
      if (!pid) return false;
      this.detach(); // a try that failed leaves nothing behind
      this.port = adb("forward", "tcp:0", "localabstract:webview_devtools_remote_" + pid).trim();
      const page = (await (await fetch("http://127.0.0.1:" + this.port + "/json")).json()).find((x) => x.url.startsWith("https://heeler.invalid/"));
      const socket = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((done, fail) => { socket.onopen = done; socket.onerror = () => fail(new Error("no debugger")); });
      const waiting = new Map();
      socket.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === "Runtime.exceptionThrown") this.errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
      let n = 0;
      this.socket = socket;
      this.errors ??= [];
      this.send = (method, params = {}) => new Promise((done, fail) => { const id = ++n, timer = setTimeout(() => fail(new Error("no answer to " + method)), 45_000); waiting.set(id, (m) => { clearTimeout(timer); m.error ? fail(new Error(m.error.message)) : done(m.result); }); socket.send(JSON.stringify({ id, method, params })); });
      const frame = JSON.parse(page.description);
      this.at = { x: frame.screenX, y: frame.screenY };
      await this.send("Runtime.enable");
      return this.eval("document.readyState === 'complete' && typeof hosts !== 'undefined'");
    }, 60_000);
  }
  /** Leaves nothing of the app on screen for whoever uses the emulator next. */
  leave() { this.detach(); try { shell("am force-stop " + APP + "; input keyevent KEYCODE_HOME"); } catch {} }
  detach() { try { this.socket?.close(); if (this.port) adb("forward", "--remove", "tcp:" + this.port); } catch {} this.socket = this.port = undefined; }
  /** Runs an expression or a function in the page. */
  async eval(work, ...args) {
    const expression = typeof work === "function" ? "(" + work + ")(" + args.map((x) => JSON.stringify(x)).join(",") + ")" : work;
    const { result, exceptionDetails: wrong } = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (wrong) throw new Error(wrong.exception?.description || wrong.text);
    return result.value;
  }
  /** The last visible element for a selector, optionally the one with this text. Scrolled into view, in screen pixels. */
  find(selector, text) {
    return this.eval((sel, part) => {
      const all = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length && (!part || e.innerText.includes(part)) && !e.closest("[inert]")), e = all.at(-1);
      if (!e) return null;
      let r = e.getBoundingClientRect();
      const box = e.closest("#botList,.sheet,main")?.getBoundingClientRect();
      if (box && (r.top < box.top || r.bottom > Math.min(box.bottom, innerHeight))) { const list = e.closest("#botList"); if (list) list.stick = false; e.scrollIntoView({ block: "center" }); r = e.getBoundingClientRect(); }
      const x = r.x + r.width / 2, y = r.y + r.height / 2, top = document.elementFromPoint(x, y);
      return e.contains(top) || top?.contains(e) && top === e ? { x: x * devicePixelRatio, y: y * devicePixelRatio, text: e.innerText } : null;
    }, selector, text || "");
  }
  see(selector, text, ms) { return until("see " + selector + (text ? " with " + text : ""), () => this.find(selector, text), ms); }
  async tap(selector, text) {
    await this.see(selector, text);
    await sleep(250); // what just appeared may still move
    const { x, y } = await this.see(selector, text);
    shell("input tap " + Math.round(x + this.at.x) + " " + Math.round(y + this.at.y));
    await sleep(250);
  }
  async type(selector, text) {
    await this.tap(selector);
    await until("the keyboard's target", () => this.eval((sel) => document.querySelector(sel) === document.activeElement, selector));
    await this.eval((sel) => document.querySelector(sel).select(), selector);
    await this.send("Input.insertText", { text });
  }
  /** Says something to the Bot, or on a task's page to its agent. */
  async say(text) {
    await this.type('[data-testid="bot-composer"]', text);
    await this.tap('[data-testid="bot-send"]');
    if (/mInputShown=true/.test(shell("dumpsys input_method | grep mInputShown || true"))) shell("input keyevent KEYCODE_BACK");
    await sleep(400);
  }
  back() { shell("input keyevent KEYCODE_BACK"); return sleep(600); }
  async shot(name) {
    mkdirSync(shots, { recursive: true });
    await sleep(700);
    const wide = await this.eval(() => [document.documentElement, document.querySelector("main"), document.querySelector("#botList"), document.querySelector(".sheet")].filter(Boolean).map((e) => e.scrollWidth - e.clientWidth)).catch(() => [0]);
    assert.ok(wide.every((n) => n <= 0), name + " is wider than the screen: " + wide);
    writeFileSync(join(shots, name + ".png"), execFileSync(ADB, ["-s", SERIAL, "exec-out", "screencap", "-p"], { maxBuffer: 64 * 1024 * 1024 }));
  }
  /** Adds the temporary computer beside whatever hosts are there, and waits until the app has it. */
  async addHost(pc, name = "我的电脑") {
    // Another computer that is connected could be asked for the update or show its own Bot.
    const others = await this.eval((id) => hosts.filter((h) => h.id !== id && h.online).map((h) => h.name), HOST);
    if (others.length) throw new Error("the app is connected to " + others.join(", ") + "; disconnect it first");
    pc.allow(await this.eval("call('list').then((x) => x.pub)"));
    pc.reverse(true);
    await this.eval((h) => call("connect", h).then(() => { localStorage.removeItem("botUnsent." + h.id); }), { id: HOST, name, addr: "127.0.0.1", port: pc.port, user: pc.user, fp: pc.fingerprint });
    await sleep(500);
    await this.start(); // the app reads its hosts when it starts
    await this.connected();
  }
  connected() { return until("the computer is connected", () => this.eval((id) => !!hosts.find((h) => h.id === id)?.online, HOST), 45_000); }
  async removeHost() {
    try { await this.eval((id) => call("delete", { id }).then(() => { for (const key of Object.keys(localStorage)) if (key.includes(id) || key === "updateSkip") localStorage.removeItem(key);
      localStorage.botDrafts = JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(localStorage.botDrafts || "{}")).filter(([key]) => !key.includes(id)))); }), HOST); } catch (e) { console.error("the test computer is still in the app: " + e.message); process.exitCode = 1; }
  }
  /** A window of Android itself, such as the installer: its texts and where they are. */
  system() {
    const xml = adb("exec-out", "uiautomator", "dump", "/dev/tty");
    return [...xml.matchAll(/<node [^>]*>/g)].map(([node]) => { const get = (key) => new RegExp(" " + key + '="([^"]*)"').exec(node)?.[1] ?? ""; const [a, b, c, d] = get("bounds").match(/\d+/g)?.map(Number) ?? []; return { text: get("text"), id: get("resource-id"), app: get("package"), kind: get("class"), checked: get("checked") === "true", x: (a + c) / 2, y: (b + d) / 2 }; });
  }
  async tapSystem(what, match, ms = 30_000) {
    const node = await until(what, () => this.system().find(match), ms);
    shell("input tap " + Math.round(node.x) + " " + Math.round(node.y));
    await sleep(600);
    return node;
  }
}
export const inApp = (path) => shell("run-as " + APP + " sh -c '" + path + "' 2>/dev/null || true").trim();
export { APP, HOST, SDK, ADB, SERIAL, existsSync };
