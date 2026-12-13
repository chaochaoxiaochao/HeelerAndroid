// USB-only optical check. No instrumentation, WebView debugging, QR input or frame injection.
"use strict";
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: sleep } = require("node:timers/promises");

const root = path.resolve(__dirname, "../..");
const CANCEL = "将配对码对准镜头 · 取消";
const SCAN = "扫描二维码";
const IMPORT = "导入配对码";

function check(ok, description) {
  if (!ok) throw new Error(description);
}

function serialFor(args) {
  check(args.length === 2 && args[0] === "--dedicated-usb" &&
    /^[a-z0-9][a-z0-9_.-]*$/i.test(args[1]) && !/^emulator-/i.test(args[1]),
    "仅限首次启动的专用 USB 测试手机。用法 node tests/device/physical.cjs --dedicated-usb SERIAL");
  return args[1];
}

// Generate a new challenge via the same offline card generator as the manual test.
function generate(directory = root) {
  const output = execFileSync(process.execPath, [path.join(directory, "tests/device/optical.cjs")], {
    encoding: "utf8", timeout: 20000, stdio: ["ignore", "pipe", "ignore"],
    env: { ...process.env, HEELER_HOST_KIT: process.env.HEELER_HOST_KIT || path.join(root, "../Heeler-Host-Kit") },
  });
  const file = output.trim().split(/\r?\n/).at(-1);
  check(path.dirname(file) === path.join(directory, "build/optical") && /^scan-[a-f0-9]+\.html$/.test(path.basename(file)),
    "离线测试卡路径不符合预期");
  return fs.readFileSync(file, "utf8");
}

// Only the computer's local page runs Playwright. The phone receives no code or expected values.
async function display(page, html) {
  await page.setContent(html);
  const cards = await page.evaluate(() => {
    const images = [...document.querySelectorAll("section img")];
    const expected = images.map(image => {
      const section = image.closest("section");
      const [host, fp] = [...section.querySelectorAll("code")].map(n => n.textContent);
      const [address, port] = host.split(" · ");
      return { address, port, fp, user: section.querySelector("input").dataset.expected };
    });
    document.body.replaceChildren(...images);
    document.body.style.cssText = "margin:0;padding:0;max-width:none;display:grid;place-items:center;height:100vh;background:white";
    for (const image of images) {
      image.hidden = true;
      image.style.width = "88vmin";
    }
    return expected;
  });
  check(cards.length === 2 && cards[0].fp !== cards[1].fp && cards.every((card, i) =>
    card.address === "192.0.2." + (i + 1) && card.port === String(2201 + i) &&
    card.user.startsWith("ab"[i]) && /^[ab][0-9a-f]{8}$/.test(card.user) &&
    /^SHA256:[A-Za-z0-9+/]{43}$/.test(card.fp)), "测试卡字段异常");
  return {
    cards,
    async show(index) {
      await page.evaluate(async selected => {
        for (const [i, image] of [...document.images].entries()) {
          image.hidden = selected !== i;
          if (!image.hidden) await image.decode();
        }
      }, index);
    },
  };
}

function cameraActive(dump) {
  // Never infer release from missing telemetry or historical CONNECT/DISCONNECT entries.
  const clients = dump.match(/Active Camera Clients:\s*\[([^\]]*)\]/i);
  check(clients, "系统未提供可识别的相机占用信息");
  if (!clients[1].trim()) return false;
  check(/(?:^|\s)dev\.heeler(?=[\s,)}]|$)/.test(clients[1]), "相机被其他应用占用或系统隐藏了包名");
  return true;
}

function screen(xml) {
  check(xml.includes("<hierarchy") && xml.includes("</hierarchy>"), "未能读取 Android 界面");
  const nodes = [...xml.matchAll(/<node\s+([^>]+)>/g)].map(([, attrs]) =>
    Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) =>
      [key, value.replace(/&#(?:10|13);|\s+/g, " ").trim()])));
  check(nodes.length && nodes.every(n => n.package === "dev.heeler"), "当前窗口并非独立的 Heeler 界面");
  const matches = (n, value) => n.text === value || n["content-desc"] === value;
  const has = value => nodes.some(n => matches(n, value));
  const button = label => {
    const hits = nodes.filter(n => matches(n, label) && n.enabled === "true" && n.clickable === "true");
    check(hits.length <= 1, "检测到重复按钮 " + label);
    if (!hits.length) return null;
    const bounds = hits[0].bounds?.match(/^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/);
    check(bounds, "无法读取按钮位置");
    const [, left, top, right, bottom] = bounds.map(Number);
    check(right > left && bottom > top, "按钮不可见");
    return [Math.floor((left + right) / 2), Math.floor((top + bottom) / 2)];
  };
  return {
    button,
    welcome: !!button(IMPORT) && has("试用演示") && !has("关闭"),
    pairing: !!button(SCAN) && !!button("关闭") && !has("添加主机"),
    form: has("添加主机") && !!button("关闭"),
    verify({ user, address, port, fp }) {
      const input = value => nodes.some(n => n.class === "android.widget.EditText" && n.text === value);
      check(this.form && input(user) && input(port) && has(address) && has(user + " · " + fp),
        "扫码表单与本次挑战不一致，或 WebView 无法提供完整字段");
    },
  };
}

async function until(read, message, timeout = 15000) {
  const end = Date.now() + timeout;
  do {
    const result = read();
    if (result) return result;
    await sleep(300);
  } while (Date.now() < end);
  throw new Error(message);
}

function phoneFor(serial, run = execFileSync) {
  function adb(...args) {
    try {
      return run(process.env.ADB || "adb", ["-H", "127.0.0.1", "-P", "5037", "-s", serial, ...args], {
        encoding: "utf8", timeout: 20000, maxBuffer: 2 ** 22, stdio: ["ignore", "pipe", "pipe"],
      }).trim();
    } catch {
      // Errors from child_process can include serials and private UI text.
      throw new Error("ADB 操作失败，请检查 USB 授权、系统权限及调试版安装状态");
    }
  }
  const shell = command => adb("shell", command);
  const camera = () => cameraActive(shell("dumpsys media.camera | sed -n '/Active Camera Clients:/,$p' | sed '/]/q'"));
  // Do not send other apps' window titles to the computer.
  const focus = () => shell(`case "$(dumpsys window | grep 'mCurrentFocus=Window' | head -n 1)" in
    *' dev.heeler/'*) echo heeler ;; *Window*) echo other ;; esac`);
  const focused = () => focus() === "heeler";
  const pid = () => shell("pidof dev.heeler");
  const ui = () => {
    check(focused(), "Heeler 不在前台，停止触控");
    return screen(adb("shell", "-tt", "uiautomator dump /dev/tty"));
  };
  function input(command) {
    check(focused(), "触控前窗口已改变");
    shell("input " + command);
  }
  return {
    prepare() {
      check(/^usb:\S+$/.test(adb("get-devpath")), "指定设备不是本地 USB 手机");
      check(shell("am get-current-user") === "0", "需要专用测试机的主用户环境");
      const hardware = shell("getprop ro.hardware");
      check(hardware && !/ranchu|goldfish|cuttlefish|vbox|qemu|emulator/i.test(hardware) &&
        ["ro.kernel.qemu", "ro.boot.qemu"].every(k => ["", "0"].includes(shell("getprop " + k))),
        "拒绝模拟器或无法验证的硬件");
      const pkg = shell("dumpsys package dev.heeler | grep -E 'versionName=|User 0:|android.permission.CAMERA: granted='");
      const version = pkg.match(/versionName=([\d.]+)\s*$/m)?.[1];
      check(version && /User 0:.*installed=true.*notLaunched=true/.test(pkg), "需要全新安装且尚未启动的 Heeler");
      check(/android\.permission\.CAMERA: granted=true/.test(pkg), "请先在系统设置中为测试应用授权相机");
      const fresh = shell("run-as dev.heeler sh -c 'test ! -e shared_prefs/hosts.xml && test ! -e shared_prefs/hosts.xml.bak && test ! -e app_webview && echo fresh'");
      check(fresh === "fresh", "无法确认 Heeler 为全新调试版，拒绝操作");
      check(!camera(), "启动前相机正在使用");
      return version;
    },
    start() {
      shell("am start -W --user 0 -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n dev.heeler/.Main");
      return until(focused, "Heeler 未进入前台");
    },
    async background() {
      const before = pid();
      input("keyevent KEYCODE_HOME");
      await until(() => focus() === "other", "未观察到退至后台");
      await until(() => !camera(), "退至后台后相机未释放");
      await this.start();
      check(/^\d+$/.test(before) && pid() === before, "后台恢复时进程已更换");
    },
    tap(view, label) {
      const point = view.button(label);
      check(point && [IMPORT, SCAN, "关闭", CANCEL].includes(label), "未找到允许点击的按钮 " + label);
      input("tap " + point.join(" "));
    },
    back() { input("keyevent KEYCODE_BACK"); },
    unsaved() {
      // Return booleans only. Do not copy encrypted preferences or the device key.
      const result = shell(`run-as dev.heeler sh -c 'f=shared_prefs/hosts.xml; grep -q "name=\\"seed\\"" "$f" || exit 2; grep -q "name=\\"h" "$f"; test "$?" = 1 && echo empty'`);
      check(result === "empty", "未能确认主机列表为空");
    },
    camera, ui,
  };
}

async function exercise(phone, target, report = console.log, pause = sleep) {
  const waitUI = name => until(() => {
    const view = phone.ui();
    return view[name] && view;
  }, "未看到预期界面 " + name);
  async function settled(name) {
    await until(() => !phone.camera(), "相机未释放");
    await waitUI(name);
    await pause(1600);
    const view = phone.ui();
    check(view[name] && !phone.camera(), "出现迟到的扫码结果、重复弹窗或相机重新占用");
    return view;
  }
  async function open(pairing) {
    phone.tap(pairing, SCAN);
    await until(phone.camera, "扫码未打开相机");
    const view = phone.ui();
    check(view.button(CANCEL) && phone.camera(), "未检测到稳定的扫码窗口");
    return view;
  }
  async function enter(welcome) {
    phone.tap(welcome, IMPORT);
    return waitUI("pairing");
  }

  await phone.start();
  let pairing = await enter(await waitUI("welcome"));
  phone.tap(await open(pairing), CANCEL);
  pairing = await settled("pairing");
  report("PASS 取消后回到导入页，相机已释放");
  await open(pairing);
  await phone.background();
  pairing = await settled("pairing");
  report("PASS 后台释放相机，同一进程恢复至导入页");
  for (const [index, card] of target.cards.entries()) {
    await open(pairing);
    await target.show(index);
    try {
      await until(() => !phone.camera(), "未在 45 秒内完成扫码并释放相机", 45000);
    } finally {
      await target.show(null);
    }
    const form = await settled("form");
    form.verify(card);
    phone.tap(form, "关闭");
    const welcome = await settled("welcome");
    phone.unsaved();
    report("PASS 扫码 " + "AB"[index] + " 地址、端口、用户、完整指纹匹配，相机已释放，未保存主机");
    pairing = await enter(welcome);
  }
  await open(pairing);
  phone.back();
  phone.tap(await settled("pairing"), "关闭");
  await settled("welcome");
  phone.unsaved();
  report("PASS 返回键取消并释放相机，回到空白欢迎页");
}

async function main() {
  const phone = phoneFor(serialFor(process.argv.slice(2)));
  const version = phone.prepare();
  console.log(new Date().toISOString(), "Heeler", version, "请将后置镜头对准电脑测试窗口，保持手机解锁且不要操作。");
  const html = generate();
  const { chromium } = require("playwright");
  const browser = await chromium.launch({
    headless: false, args: ["--start-maximized"],
    executablePath: process.env.CHROMIUM || (fs.existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
  });
  try {
    const page = await browser.newPage({ offline: true, serviceWorkers: "block", viewport: null });
    const target = await display(page, html);
    await exercise(phone, target);
  } catch (error) {
    try {
      if (phone.camera() && phone.ui().button(CANCEL)) phone.back();
    } catch { /* A disconnected phone or changed focus must not receive blind input. */ }
    throw error;
  } finally {
    await browser.close();
  }
}

if (require.main === module) main().catch(error => {
  console.error("未通过", error.message.split("\n")[0]);
  process.exitCode = 1;
});

module.exports = { serialFor, generate, display, cameraActive, screen, phoneFor, exercise };
