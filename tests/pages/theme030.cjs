// Offline appearance, persistence and legacy preferences regression.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const assets = path.resolve(__dirname, "../../assets");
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
    assert.deepEqual(await p.locator(".sPage .sValue").allTextContents(),
      ["系统", "默认", "Vesper", "JetBrains Mono", "8 pt", "系统", "15 pt"]);
    assert.equal(await p.locator(".sSample").evaluate((el) => getComputedStyle(el).fontSize), "15px");
    await shot("01-dark");
    const folded = p.getByRole("switch", {name:"折叠已结束的轮次"});
    assert.equal(await folded.getAttribute("aria-checked"),"true");
    await folded.evaluate(el=>el.scrollIntoView({block:"center"}));
    await folded.tap();
    assert.equal(await folded.getAttribute("aria-checked"),"false");
    await p.emulateMedia({ colorScheme: "light" });
    await p.waitForFunction(() => themeName() === "Default");
    await shot("02-light");
    await p.reload();
    assert.deepEqual(await state(), ["auto", "Default", "Default", "Vesper", "JetBrains Mono", 8, "system", -2, true]);
    assert.equal(await p.evaluate(()=>foldFinishedTurns()),false);
    console.log("PASS System mode and independent iOS defaults survive relaunch");

    await tap("试用演示");
    await p.locator("#rows button.row").first().tap();
    await p.locator(".xterm-screen").waitFor();
    assert.deepEqual(await p.evaluate(() => [terminal.options.theme.background, terminal.options.fontSize]),
      ["#f7f7f7", 8 * 4 / 3]);
    await p.evaluate(() => appearance());
    assert.equal(await p.inputValue("#theme-light"), "auto");
    await p.emulateMedia({ colorScheme: "dark" });
    await p.waitForFunction(() => $("#theme").value === "Vesper");
    await p.selectOption("#theme", "Dracula");
    await p.emulateMedia({ colorScheme: "light" });
    await p.waitForFunction(() => $("#theme").value === "Default");
    await p.selectOption("#theme-light", "0");
    assert.equal(await p.inputValue("#theme"), "Dracula");
    await p.evaluate(() => dismiss());
    assert.equal(await p.evaluate(() => appearanceTheme(false)), "Vesper");
    await p.evaluate(() => appearance());
    await p.selectOption("#fontFace", "IBM Plex Mono");
    await p.fill("#size", "12");
    await tap("完成", "#overlay");
    assert.deepEqual(await p.evaluate(() => [colorMode(), face(), terminal.options.fontSize]),
      ["auto", "IBM Plex Mono", 16]);
    await p.emulateMedia({ colorScheme: "dark" });
    await p.waitForFunction(() => terminal.options.theme.background === "#101010");
    await tap("对话");
    await p.locator("#screen.chat").waitFor();
    const chatSize = () => p.locator("#screen.chat").evaluate((el) => getComputedStyle(el).fontSize);
    assert.equal(await chatSize(), "15px");
    await p.evaluate(() => chatTypeSettings());
    await p.fill("#chatStep", "-1");
    await tap("完成", "#overlay");
    assert.equal(await chatSize(), "16px");
    await p.evaluate(() => chatTypeSettings());
    await tap("恢复默认", "#overlay");
    await tap("完成", "#overlay");
    assert.equal(await chatSize(), "15px");
    console.log("PASS live terminal and chat, font changes retain system mode, chat sheet restores 15 pt");

    // Use the production transcript decoder, with a completed prior turn
    // and an ongoing turn, each containing an intermediate assistant reply.
    const steps = p.locator("#screen .chatSteps");
    await p.evaluate(()=>{
      const data = ["问题一","正在检查","结论一","问题二","正在运行","尚未结束"].map((text,i)=>
        JSON.stringify({type:"response_item",payload:{type:"message",
          role:i%3?"assistant":"user",content:[{type:"output_text",text}]}})).join("\n");
      window.foldRows = transcriptMessages(data,true);
      const el = $("#screen");
      el.innerHTML = chatRows(el, foldRows);
    });
    assert.equal(await steps.count(),0);
    await p.evaluate(()=>{
      localStorage.removeItem("foldFinishedTurns");
      $("#screen").innerHTML=chatRows($("#screen"),foldRows);
    });
    assert.equal(await steps.count(),1);
    assert.equal(await p.getByText("正在检查",{exact:true}).isVisible(),false);
    for(const text of ["结论一","正在运行","尚未结束"])
      assert.ok(await p.getByText(text,{exact:true}).isVisible());
    await steps.locator("summary").tap();
    await p.waitForFunction(()=>expandedSteps.has(foldRows[1]));
    await p.evaluate(()=>$("#screen").innerHTML=chatRows($("#screen"),foldRows,true));
    assert.equal(await steps.count(),2);
    assert.ok(await p.getByText("正在检查",{exact:true}).isVisible());
    assert.equal(await p.getByText("正在运行",{exact:true}).isVisible(),false);
    assert.ok(await p.getByText("尚未结束",{exact:true}).isVisible());
    await shot("04-finished-turns");
    console.log("PASS Completed turn steps fold and reopen, current work and final answers remain visible");

    // Synthetic Android callback takes priority over WebView media emulation.
    assert.deepEqual(await p.evaluate(() => {
      const bars = [];
      window.Android = { systemLight: () => true, systemBars: (hex) => bars.push(hex) };
      window.systemAppearanceChanged();
      window.Android.systemLight = () => false;
      window.systemAppearanceChanged();
      delete window.Android;
      return bars;
    }), ["#f7f7f7", "#101010"]);
    await p.emulateMedia({ colorScheme: "light" });
    await p.waitForFunction(() => themeName() === "Default");
    await p.evaluate(() => {
      localStorage.clear();
      Object.assign(localStorage, { themeLight: "0", theme: "Dracula", face: "IBM Plex Mono",
        size: "13", chatOffset: "-1", chatFace: "serif", voiceInput: "1" });
    });
    await p.reload();
    await appearance();
    assert.deepEqual(await state(), ["dark", "Dracula", "Default", "Dracula", "IBM Plex Mono", 13, "serif", -1, false]);
    await shot("03-upgrade");
    await tap("浅色模式");
    await tap("Solarized");
    await p.reload();
    await appearance();
    assert.deepEqual(await state(), ["dark", "Dracula", "Solarized", "Dracula", "IBM Plex Mono", 13, "serif", -1, false]);
    await tap("恢复默认外观");
    await tap("恢复默认", "#overlay");
    await p.reload();
    await p.emulateMedia({ colorScheme: "dark" });
    await p.waitForFunction(() => themeName() === "Vesper");
    assert.deepEqual(await state(), defaults);
    assert.equal(await p.evaluate(() => localStorage.voiceInput), "1");
    console.log("PASS native callback, existing Dracula and 16 pt, both palette slots, reset and unrelated settings");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
