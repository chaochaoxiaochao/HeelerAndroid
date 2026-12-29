// Offline app viewport. Reference bounds are iOS accessibility points with its
// 62pt status area removed. A resized viewport stands in for the native IME.
"use strict";
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const output = process.env.TERMINAL030_QA;
const assets = path.join(__dirname, "../../assets");

(async () => {
  if (output) fs.mkdirSync(output, {recursive: true});
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-background-networking"],
  });
  const errors = [], results = {};
  const page = await browser.newPage({
    viewport: {width: 402, height: 812}, hasTouch: true, isMobile: true, deviceScaleFactor: 3,
    locale: "zh-CN", colorScheme: "dark", reducedMotion: "reduce", serviceWorkers: "block",
  });
  page.setDefaultTimeout(5000);
  page.on("pageerror", err => errors.push(err.message));
  await page.route("**/*", r => {
    const url = new URL(r.request().url());
    if (url.origin !== "https://heeler.invalid" || !/^\/[\w.-]+$/.test(url.pathname)) return r.abort();
    return r.fulfill({path: path.join(assets, path.basename(url.pathname))});
  });
  const tap = name => page.getByRole("button", {name, exact: true}).first().tap();
  const size = (width, height) => page.setViewportSize({width, height});
  const shot = async name => {
    const m = await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      const metrics = {};
      for (const selector of [".caption .bubble", "#screen", "#termFloat button", ".agentMeta",
        ".shortcuts", ".quickScroll button", ".quickFixed button", "#inputCard", "#draft", ".composer .send",
        ".strip", ".chip.active", "#keyDock", ".keyline button", ".keyline .glyph", ".kbd-tabs button",
        ".emptyPhrases b", ".emptyPhrases p", ".createPhrase"]) {
        const el = document.querySelector(selector);
        if (!el?.offsetHeight) continue;
        const {x, y, width, height} = el.getBoundingClientRect();
        const {fontSize, color, backgroundColor} = getComputedStyle(el);
        metrics[selector] = {x, y, width, height, fontSize, color, backgroundColor};
      }
      return metrics;
    });
    results[name] = m;
    if (output) await page.screenshot({path: path.join(output, name + ".png"), animations: "disabled", caret: "hide"});
    return m;
  };
  const near = (actual, expected) =>
    assert.ok(Math.abs(actual - expected) < 0.65, "Measured " + actual + ", expected " + expected);
  try {
    await page.goto("https://heeler.invalid/index.html");
    await tap("试用演示");
    await page.locator("#rows button.row").filter({hasText: "Auth Service"}).first().tap();
    await page.locator(".xterm-screen").waitFor();
    if (await page.locator("#draft").count()) {
      await tap("直接输入");
      await tap("收起键盘");
    }
    let m = await shot("03-direct");
    assert.deepEqual(await page.evaluate(() => [themeName(), terminal.options.fontSize, face()]),
      ["Vesper", 8 * 4 / 3, "JetBrains Mono"]);
    assert.equal(m["#screen"].backgroundColor, "rgb(16, 16, 16)");
    near(m["#screen"].height, 652.7);
    near(m[".caption .bubble"].y, 4);
    assert.ok(await page.getByRole("button", {name: "返回", exact: true}).isVisible());
    assert.ok(await page.locator(".agentMeta .chatChanges").isVisible());
    near(m["#termFloat button"].y, 292.3);
    assert.equal(m[".agentMeta"].fontSize, "11px");
    assert.equal(m[".quickScroll button"].fontSize, "12px");
    assert.equal(m[".quickScroll button"].backgroundColor, "rgb(57, 57, 61)");
    near(m[".quickScroll button"].width, 38);
    near(m[".quickFixed button"].width, 42);
    near(m[".chip.active"].height, 28);
    assert.equal(m[".chip.active"].fontSize, "13px");
    for (const width of [390, 394, 402, 410, 440, 450]) {
      await size(width, 812);
      assert.ok(await page.evaluate(() => {
        const backspace = document.querySelector('.quickScroll [aria-label="⌫"]').getBoundingClientRect();
        return backspace.right <= document.querySelector(".quickFixed").getBoundingClientRect().left &&
          backspace.width >= 38;
      }), "Backspace fully visible at " + width);
    }
    await size(402, 812);
    console.log("PASS direct input, Vesper, typography, toolbar and Backspace clearance");
    await tap("显示键盘");
    await size(402, 476);
    await shot("04-keyboard");
    await tap("终端键盘");
    await size(402, 812);
    m = await shot("16-keypad");
    near(m["#keyDock"].height, 336);
    near(m[".keyline button"].width, 52.3);
    near(m[".keyline button"].height, 37.7);
    near(m[".kbd-tabs button"].height, 40);
    assert.equal(m[".keyline button"].backgroundColor, "rgb(38, 38, 41)");
    assert.equal(m[".keyline button"].fontSize, "13px");
    assert.equal(m[".keyline .glyph"].fontSize, "15px");
    await tap("常用片段");
    m = await shot("17-snippets");
    assert.equal(m[".emptyPhrases b"].fontSize, "15px");
    assert.equal(m[".emptyPhrases p"].fontSize, "12px");
    near(m[".createPhrase"].height, 28);
    near(m[".createPhrase"].y, 548.3);
    console.log("PASS six-row keyboard, tool shelf and snippet empty state");
    await tap("收起键盘");
    await tap("显示输入框");
    await size(402, 476);
    m = await shot("05-draft");
    near(m["#inputCard"].height, 150.3);
    near(m["#inputCard"].y, 317.7);
    near(m[".composer .send"].x, 340);
    near(m[".composer .send"].y, 382);
    assert.equal(m[".composer .send"].backgroundColor, "rgb(255, 66, 69)");
    assert.equal(m["#draft"].fontSize, "17px");
    assert.ok(await page.evaluate(() => document.activeElement === document.querySelector("#draft")));
    await page.fill("#draft", "test123");
    m = await shot("06-text");
    assert.equal(m[".composer .send"].backgroundColor, "rgb(255, 255, 255)");
    assert.equal(m[".composer .send"].color, "rgb(0, 0, 0)");
    await tap("收起键盘");
    await size(402, 812);
    await shot("07-dismiss");
    await tap("对话");
    await page.locator(".chat-answer").first().waitFor();
    m = await shot("08-chat");
    assert.equal(m["#screen"].fontSize, "15px");
    assert.equal(m[".composer .send"].color, "rgb(0, 0, 0)");
    near(m["#inputCard"].height, 117.3);
    assert.equal(await page.locator(".caption .grow").isVisible(), false);
    assert.ok(await page.getByRole("button", {name: "返回", exact: true}).isVisible());
    await tap("工作区终端");
    await page.locator(".workspaceOverview").waitFor();
    await tap("关闭");
    near(m[".composer .send"].y, 686);
    await tap("实时终端");
    assert.equal(await page.inputValue("#draft"), "test123");
    await shot("09-return");
    console.log("PASS draft, stop/send, IME transitions, chat and retained text");
    await tap("显示键盘");
    await page.fill("#draft", "第一行\n第二行\n第三行");
    await tap("终端键盘");
    await tap("终端全键盘");
    for (const [width, height] of [[320, 640], [844, 390], [640, 320]]) {
      await size(width, height);
      m = await shot("layout-" + width + "x" + height);
      near(m["#keyDock"].y + m["#keyDock"].height, height);
      assert.ok(m["#screen"].height >= 30);
      assert.ok(m[".composer .send"].x + m[".composer .send"].width < width);
      assert.equal(await page.locator(".keyline").count(), 6);
      assert.ok(await page.locator(".terminal-pad").evaluate(el =>
        [...el.querySelectorAll("button")].every(button => {
          const r = button.getBoundingClientRect();
          return r.x >= 0 && r.right <= innerWidth && r.bottom <= innerHeight &&
            button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        })), "Every key center receives pointer events");
    }
    const portCheck = await page.evaluate(async () => {
      const ch = new MessageChannel();
      const acks = [];
      const ackDone = new Promise(resolve => {
        ch.port1.onmessage = e => {
          acks.push(e.data);
          if (acks.length === 4) resolve();
        };
      });
      window.postMessage("heeler-pty-port", "*", [ch.port2]);
      const prevTid = tid;
      const prevFilter = filterOutput;
      const writes = [];
      const origWrite = terminal.write.bind(terminal);
      terminal.write = data => {
        writes.push(new TextDecoder().decode(data));
      };
      try {
        tid = "tport1";
        filterOutput = probeFilter();
        ch.port1.postMessage("tport1:1:" + btoa("preFilteredOK"));
        ch.port1.postMessage("tport1:0:" + btoa("hi\x1b[?1016$p\x1b[cworld"));
        ch.port1.postMessage("staleTid:1:" + btoa("ignored"));
        await ackDone;
        // Wait for rAF-coalesced 2nd chunk flush before restoring terminal.write.
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        return {acks, writes};
      } finally {
        terminal.write = origWrite;
        tid = prevTid;
        filterOutput = prevFilter;
        ch.port1.close();
      }
    });
    assert.deepEqual(portCheck.acks, ["ready", "tport1", "tport1", "staleTid"]);
    assert.deepEqual(portCheck.writes, ["preFilteredOK", "hiworld"]);
    assert.deepEqual(errors, []);
    console.log("PASS multiline drafts, all keyboard rows and controls on smaller screens");
    if (output) fs.writeFileSync(path.join(output, "geometry.json"), JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
