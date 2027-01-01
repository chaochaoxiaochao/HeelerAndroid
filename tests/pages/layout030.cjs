// iPhone 17, 100% text, iOS 26.5. Measurements from f9e3833 accessibility
// frames and 1206 x 2622 screenshots, excluding the 62 pt system top inset.
// Browser checks compare layout and type roles, not OS font rasterization.
"use strict";
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const assets = path.resolve(__dirname, "../../assets");
const out = process.argv[2];
if (out) fs.mkdirSync(out, { recursive: true });

async function check(browser, width, height, deviceScaleFactor) {
  const p = await browser.newPage({
    viewport: { width, height }, deviceScaleFactor, hasTouch: true, isMobile: true,
    locale: "zh-CN", colorScheme: "dark", reducedMotion: "reduce", serviceWorkers: "block",
  });
  const errors = [];
  p.setDefaultTimeout(4000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== "https://heeler.invalid" || !/^\/[\w.-]+$/.test(url.pathname))
      return route.abort();
    return route.fulfill({ path: path.join(assets, path.basename(url.pathname)) });
  });
  const prefix = width + "x" + height + "-";
  const tap = (name, root = "main") => p.locator(root + ' button[aria-label="' + name + '"]').first().tap();
  const nav = (name) => tap(name, "nav");
  const checkFrames = async (name, expected) => {
    await p.evaluate(() => document.fonts.ready);
    if (out) await p.screenshot({ path: path.join(out, prefix + name + ".png"), animations: "disabled" });
    const failures = await p.evaluate(() => {
      const containers = "main, nav, .sRow, .sCard, .sIntro, .sNote, .hostRoute, .card, .hostNote";
      return [...document.querySelectorAll(containers)]
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.className || el.tagName);
    });
    assert.deepEqual(failures, [], prefix + name + " overflow in " + failures);
    for (const [selector, attributes] of Object.entries(expected)) {
      const node = p.locator(selector).first();
      const actual = await node.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return { x, y, width, height, size:parseFloat(style.fontSize), weight:+style.fontWeight };
      });
      for (const [key, value] of Object.entries(attributes)) {
        assert.ok(Math.abs(actual[key] - value) < 0.5,
          prefix + name + " " + selector + " " + key + " expected " + value + ", got " + actual[key]);
      }
    }
  };
  const regular = width >= 390 && width < 760 && height > 490;
  const title = { y:57.7, height:40.7, size:34, weight:700 };
  // The pinned iOS version has one flat list. Groups by workspace are ours: see workspaces031.cjs.
  await p.addInitScript(() => { localStorage.groupWorkspaces = "0"; });
  await p.goto("https://heeler.invalid/index.html");
  await tap("试用演示");
  await checkFrames("01-agents", regular ? {
    "main > h1": title,
    "#rows .row": { y:106, height:56.67 },
    "#rows .ring": { x:16, width:34, height:34 },
    "#rows .agentHead b": { x:62, size:17, weight:600 },
    "#rows .agentDetail small": { y:140.33, size:12, weight:400 },
    "#rows .agentDetail .sub": { y:140.33, size:12, weight:400 },
    "nav": { x:21, y:height-83, width:width-42, height:62 },
    "nav .selected": { height:54, size:10 },
  } : {});
  await nav("终端");
  await checkFrames("10-terminals", {
    ".tab1 .group": { height:50, size:15 },
    ".tab1 .group .sub": { size:15, weight:400 },
    ".tab1 .paneRow > .cell": { height:69.67 },
    ".tab1 .paneRow .grow": { size:15 },
    ".tab1 .paneRow small": { size:13, weight:400 },
    ".tab1 .cell.muted": { height:52.33 },
  });
  await nav("主机");
  await checkFrames("12-hosts", regular ? {
    'main button[aria-label="主机排序"]': { x:16, width:44, height:44 },
    ".hostOverview024 .card": { x:16, y:150, width:width-32 },
    ".hostOverview024 .cell": { height:73.67 },
    ".hostText b": { x:64, size:15, weight:600 },
    ".hostText small": { size:13, weight:400 },
    ".hostTag": { height:18.33, size:11 },
  } : {});
  await p.locator(".hostOverview024 .cell").first().tap();
  await checkFrames("19-host-detail", {
    ".hostBar": { height:44 },
    ".hostBar h2": { size:17, weight:600 },
    ".hostDetail024 .card": { x:16 + Math.max(0, (width - 800) / 2), y:118 },
    ".hostService": { height:70.33 },
    ".hostService .cell": { size:17, weight:400 },
    ".hostNote": { size:13, weight:400 },
  });
  await nav("设置");
  await checkFrames("13-settings", regular ? {
    "main > h1": title,
    ".sRoot .sCard": { x:16, y:106, width:width-32, height:314 },
    ".sRoot .sRow": { height:52.33 },
    ".sRoot .sLabel": { x:72, size:17, weight:400 },
    ".sRoot .sValue": { size:17, weight:400 },
    ".sRoot .sGroup:nth-child(2) .sCard": { y:455 },
    ".sRoot .sSwitch": { x:width-93, width:63, height:28 },
    ".sRoot .sNote": { size:13, weight:400 },
  } : {});
  await tap("外观");
  await checkFrames("14-appearance", regular ? {
    ".sTop h1": { size:17, weight:600 },
    ".sThemes .sCard": { x:16, y:94.33, height:188.33 },
    ".sThemes .sLabel": { x:32, size:17, weight:400 },
    ".sSwatch + .sLabel": { x:98 },
    ".sStep": { x:width-126, width:94, height:32 },
    ".sPage .sNote": { height:29.67, size:13 },
    ".sSample": { y:620, height:58.33, size:15, weight:400 },
    ".sSample + .sRow": { y:678.33, height:52.33 },
  } : {});
  await tap("返回");
  await tap("Agent 列表字段");
  await checkFrames("15-fields", regular ? {
    "main > h1": title,
    ".sIntro": { y:106, height:52.33, size:13, weight:400 },
    ".sHost .sCard": { x:16, y:176.33, height:52.33 },
    ".sHost + .sHost .sCard": { y:246.67 },
    ".sHost .sLabel": { x:32, size:17, weight:400 },
  } : {});
  assert.deepEqual(errors, []);
  console.log("PASS", width, height, "Agent, terminals, hosts, host detail, settings, appearance, fields");
  await p.close();
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-background-networking"],
  });
  try {
    for (const size of [[402,812,3], [412,843,2.625], [394,811,2], [320,640,1], [844,390,1]])
      await check(browser, ...size);
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
