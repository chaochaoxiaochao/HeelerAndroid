// Offline appearance, persistence and legacy preferences regression.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const assets = path.resolve(process.argv[3] || "assets");
const out = process.argv[2];
if (out) fs.mkdirSync(out, { recursive: true });

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-background-networking"],
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 402, height: 812 }, deviceScaleFactor: 2,
      isMobile: true, hasTouch: true, locale: "zh-CN", colorScheme: "dark", serviceWorkers: "block",
    });
    const errors = [];
    p.setDefaultTimeout(5000);
    p.on("pageerror", (error) => errors.push(error.message));
    await p.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.origin === "https://heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname))
        return route.fulfill({ path: path.join(assets, path.basename(u.pathname)) });
      errors.push(u.href);
      return route.abort();
    });
    const tap = async (name, scope = "main") => {
      const button = p.locator(scope).getByRole("button", { name, exact: true }).first();
      if (scope !== "nav") await button.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await button.tap();
    };
    const appearance = async () => {
      await tap("试用演示");
      await tap("设置", "nav");
      await tap("外观");
    };
    const shot = async (name) => {
      await p.evaluate(() => document.fonts.ready);
      assert.ok(await p.evaluate(() => main.scrollWidth <= main.clientWidth));
      if (out) await p.screenshot({ path: path.join(out, name + ".png"), animations: "disabled" });
    };
    const state = () => p.evaluate(() => [
      colorMode(), themeName(), appearanceTheme(true), appearanceTheme(false),
      face(), terminalPointSize(), chatFace(), chatSizeOffset(localStorage.chatOffset),
      document.documentElement.classList.contains("sLight"),
    ]);
    const defaults = ["auto", "Vesper", "Default", "Vesper", "JetBrains Mono", 8, "system", -2, false];
    await p.goto("https://heeler.invalid/index.html");
    await appearance();
    assert.deepEqual(await state(), defaults);
    await tap("模式"); await tap("深色","#overlay");
    await tap("浅色模式"); await tap("Vesper");
    await tap("深色模式"); await tap("Dracula");
    await tap("增大对话字号");
    await p.reload();
    await appearance();
    assert.deepEqual(await state(), ["dark", "Dracula", "Vesper", "Dracula", "JetBrains Mono", 8, "system", -1, false]);
    assert.deepEqual(await p.locator(".sPage .sValue").allTextContents(),
      ["深色", "Vesper", "Dracula", "JetBrains Mono", "8 pt", "系统", "16 pt"]);
    await shot("20-preferences");
    await p.reload();
    await tap("试用演示");
    await p.locator("#rows button.row").filter({hasText: "Auth Service"}).first().tap();
    await p.locator(".xterm-screen").waitFor();
    await p.waitForFunction(()=>terminal.options.fontFamily.includes("JetBrains Mono") && [...document.fonts].some(f=>f.family.includes("JetBrains Mono") && f.status==="loaded"));
    assert.deepEqual(await p.evaluate(()=> [themeName(),terminal.options.fontSize,terminal.options.theme.background]),["Dracula",8*4/3,"#282a36"]);
    await shot("21-terminal");
    await tap("显示键盘");
    await tap("终端键盘");
    await p.locator(".keyline button").first().waitFor();
    await shot("22-keys");
    await tap("收起键盘");
    await tap("显示输入框");
    await p.locator("#draft").waitFor();
    await shot("24-draft");
    await p.reload(); await tap("试用演示");
    await p.locator("#rows button.row").filter({hasText: "Auth Service"}).first().tap();
    await p.locator(".xterm-screen").waitFor();
    await tap("对话");
    await p.locator("#screen.chat").waitFor();
    assert.equal(await p.locator("#screen.chat").evaluate(el=>getComputedStyle(el).fontSize),"16px");
    await shot("23-dialog");
    assert.deepEqual(errors,[]);
    console.log("PASS dark mode, Vesper light and Dracula dark selected by touch, JetBrains Mono 8 pt, system 16 pt after reload. Terminal, keyboard and chat.");
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1});
