// Host-side tests only. No ADB server, emulator, or phone required.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { serialFor, generate, display, cameraActive, screen, phoneFor, exercise } = require("./physical.cjs");

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "heeler-physical-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const name of ["tests/device/optical.cjs", "assets/remote.js"]) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.copyFileSync(path.resolve(__dirname, "../..", name), path.join(dir, name));
  }
  return dir;
}

// Decode the pixels of the computer test card independently of its expected fields.
// Only the local Chromium viewport exists here. No camera or phone screenshots.
function decodeDisplay(dir, png) {
  const source = path.join(dir, "DecodeDisplay.java");
  fs.writeFileSync(source, `
    import com.google.zxing.*;
    import com.google.zxing.common.HybridBinarizer;
    import com.google.zxing.qrcode.QRCodeReader;
    import javax.imageio.ImageIO;
    class DecodeDisplay {
      public static void main(String[] args) throws Exception {
        var img = ImageIO.read(System.in);
        int w = img.getWidth(), h = img.getHeight();
        var src = new RGBLuminanceSource(w, h, img.getRGB(0, 0, w, h, null, 0, w));
        var bitmap = new BinaryBitmap(new HybridBinarizer(src));
        System.out.print(new QRCodeReader().decode(bitmap).getText());
      }
    }`);
  const jar = process.env.ZXING_CORE || path.resolve(__dirname, "../../libs/core-3.5.3.jar");
  const code = execFileSync("java", ["-Djava.awt.headless=true", "-cp", jar, source],
    { input: png, encoding: "utf8", timeout: 15000 });
  assert.match(code, /^HERDR-PAIR:3:[a-zA-Z0-9_-]+$/);
  const { addrs, port, user, fp } = JSON.parse(Buffer.from(code.split(":")[2], "base64url"));
  return { address: addrs[0], port: String(port), user, fp };
}

const usb = ["-H", "127.0.0.1", "-P", "5037", "-s", "USB42"];
const pkg = "versionName=0.2.13\n  User 0: installed=true stopped=true notLaunched=true\n" +
  "    android.permission.CAMERA: granted=true";
const idle = "Active Camera Clients:\n[\n]\nCONNECT dev.heeler";
const active = "Active Camera Clients:\n[\n(Camera ID: 0, Client Package Name: dev.heeler, PID: 42)\n]";
const cancel = "将配对码对准镜头  ·  取消";
const xml = (...nodes) => '<hierarchy rotation="0">' + nodes.join("") + "</hierarchy>";
const node = (text, y = 0, kind = "View") =>
  `<node package="dev.heeler" class="android.widget.${kind}" text="${text}" enabled="true" ` +
  `clickable="${!!y}" bounds="[0,${y}][100,${y + 10}]"/>`;
const welcome = xml(node("导入配对码", 10), node("试用演示", 20));
const pairing = xml(node("扫描二维码", 30), node("关闭", 40));
const scanner = xml(node(cancel, 50));
const form = ({ address, user, port, fp }) => xml(node("添加主机"), node("关闭", 40), node(address),
  node(user, 0, "EditText"), node(port, 0, "EditText"), node(user + " · " + fp), node("连接并保存", 60));

test("Requires a named, authorized local USB test phone with a never-launched app", () => {
  for (const args of [[], ["USB42"], ["--dedicated-usb", "emulator-5554"], ["--dedicated-usb", "127.0.0.1:5555"]])
    assert.throws(() => serialFor(args));
  assert.equal(serialFor(["--dedicated-usb", "USB42"]), "USB42");
  function prepare(overrides) {
    return phoneFor("USB42", (exe, args) => {
      assert.deepEqual(args.slice(0, 6), usb);
      const cmd = args.at(-1);
      if (cmd === "get-devpath") return overrides.path || "usb:1-1";
      if (cmd === "am get-current-user") return overrides.user || "0";
      if (cmd === "getprop ro.hardware") return overrides.hardware || "qcom";
      if (cmd.startsWith("getprop ")) return overrides.qemu || "";
      if (cmd.startsWith("dumpsys package ")) return overrides.pkg || pkg;
      if (cmd.startsWith("run-as ")) return overrides.fresh || "fresh";
      if (cmd.startsWith("dumpsys media.camera ")) return overrides.camera || idle;
      throw Error("unexpected command");
    }).prepare();
  }
  assert.equal(prepare({}), "0.2.13");
  for (const bad of [{ path: "unknown" }, { hardware: "ranchu" }, { qemu: "1" }, { user: "10" },
    { fresh: "used" }, { pkg: pkg.replace("notLaunched=true", "notLaunched=false") },
    { pkg: pkg.replace("granted=true", "granted=false") }, { camera: active }]) assert.throws(() => prepare(bad));
});

test("Release requires positive telemetry and ignores historical camera activity", () => {
  assert.equal(cameraActive(active), true);
  assert.equal(cameraActive(idle), false);
  assert.throws(() => cameraActive("Permission Denial"));
  assert.throws(() => cameraActive("Active Camera Clients: ["));
  assert.throws(() => cameraActive(active.replace("dev.heeler", "dev.heeler.test")));
  assert.throws(() => cameraActive(active.replace("dev.heeler", "other.dev.heeler")));
});

test("Unknown, duplicated, obscured or dangerous controls cannot be tapped", () => {
  assert.throws(() => screen("missing"));
  assert.throws(() => screen(scanner.replace("dev.heeler", "other")));
  assert.throws(() => screen(xml(node("扫描二维码", 30), node("扫描二维码", 60))));
  const sent = [];
  const phone = phoneFor("USB42", (_, args) => { sent.push(args.at(-1)); return "other"; });
  assert.throws(() => phone.tap(screen(xml(node("连接并保存", 60))), "连接并保存"));
  assert.throws(() => phone.tap(screen(pairing), "扫描二维码"));
  assert.equal(sent.length, 1);
  assert.ok(sent[0].includes("dumpsys window "));
  const failed = phoneFor("USB42", () => { throw Error("private text"); });
  assert.throws(() => failed.ui(), error => !error.message.includes("private text"));
});

test("Host presence is checked on the device without printing preferences", t => {
  const cwd = fixture(t);
  fs.mkdirSync(path.join(cwd, "shared_prefs"));
  const file = path.join(cwd, "shared_prefs/hosts.xml");
  const phone = phoneFor("USB42", (_, args) => execFileSync("sh",
    ["-c", args.at(-1).replace(/^run-as dev\.heeler /, "")], { cwd, encoding: "utf8", stdio: "pipe" }));
  assert.throws(() => phone.unsaved());
  fs.writeFileSync(file, '<map><string name="seed">opaque</string></map>');
  phone.unsaved();
  fs.writeFileSync(file, '<map><string name="seed">opaque</string><string name="h123">opaque</string></map>');
  assert.throws(() => phone.unsaved());
});

test("Real offline HTML plus simulated Android UI exercises two unique cards, cancellation and resume", async t => {
  const dir = fixture(t);
  const { chromium } = require("playwright");
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || (fs.existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true, serviceWorkers: "block" });
  const previous = await display(page, generate(dir));
  const target = await display(page, generate(dir));
  assert.notEqual(previous.cards[0].fp, target.cards[0].fp);
  const [a, b] = target.cards;
  for (const field of Object.keys(a)) assert.throws(() => screen(form(a)).verify({ ...a, [field]: b[field] }));
  assert.throws(() => screen(form(a)).verify(b));
  const visible = () => page.locator("img:visible").count();
  assert.equal(await visible(), 0);
  let view = welcome, opened = 0, returned = 0, checked = 0;
  const phone = phoneFor("USB42", (_, args) => {
    assert.deepEqual(args.slice(0, 6), usb);
    const command = args.at(-1);
    if (command.startsWith("am start ")) {
      if (view === null) { view = pairing; returned++; }
    } else if (command.includes("dumpsys window ")) return view ? "heeler" : "other";
    else if (command === "uiautomator dump /dev/tty") return view;
    else if (command === "pidof dev.heeler") return "42";
    else if (command.startsWith("dumpsys media.camera ")) return view === scanner ? active : idle;
    else if (command === "input tap 50 15" && view === welcome) view = pairing;
    else if (command === "input tap 50 35" && view === pairing) { view = scanner; opened++; }
    else if (command === "input tap 50 45") view = welcome;
    else if (command === "input tap 50 55" && view === scanner) view = pairing;
    else if (command === "input keyevent KEYCODE_HOME" && view === scanner) view = null;
    else if (command === "input keyevent KEYCODE_BACK" && view === scanner) view = pairing;
    else if (command.startsWith("run-as ") && view === welcome) { checked++; return "empty"; }
    else throw Error("unexpected command");
    return "";
  });
  const reports = [];
  await exercise(phone, { cards: target.cards, async show(i) {
    await target.show(i);
    assert.equal(await visible(), i === null ? 0 : 1);
    if (i !== null) {
      assert.equal(view, scanner);
      assert.equal(await page.locator("img:visible").getAttribute("alt"), "测试码 " + "AB"[i]);
      const decoded = decodeDisplay(dir, await page.screenshot());
      assert.deepEqual(decoded, target.cards[i]);
      view = form(decoded); // Mocked XML only, never sent to an ADB process.
    }
  } }, line => reports.push(line), async () => {});
  assert.deepEqual([view, opened, returned, checked, reports.length], [welcome, 5, 1, 3, 5]);
});
