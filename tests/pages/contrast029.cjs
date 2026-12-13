// Offline demo only. Set CONTRAST_QA to keep the captured app viewports.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { chromium } = require("playwright");
const assets = path.resolve(__dirname, "../../assets");
const out = process.env.CONTRAST_QA;

function luminance(rgb) {
  const linear = rgb.map((byte) => {
    const c = byte / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

(async () => {
  if (out) fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-background-networking"],
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 394, height: 811 }, deviceScaleFactor: 2,
      isMobile: true, hasTouch: true, locale: "zh-CN", colorScheme: "light", serviceWorkers: "block",
    });
    const errors = [];
    p.on("pageerror", (error) => errors.push(error.message));
    p.setDefaultTimeout(4500);
    await p.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== "https://heeler.invalid" || !/^\/[\w.-]+$/.test(u.pathname)) return route.abort();
      return route.fulfill({ path: path.join(assets, path.basename(u.pathname)) });
    });
    const tap = (name, root = p) => root.getByRole("button", { name, exact: true }).first().tap();
    const capture = (name) => p.screenshot({
      path: out ? path.join(out, name + ".png") : undefined, caret: "hide", animations: "disabled",
    });
    const settle = () => p.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
    // Read a clear patch of rendered background, including translucent layers.
    async function checkContrast(name, png, selector) {
      const colors = await p.evaluate(async ({ base64, selector }) => {
        const image = new Image();
        image.src = "data:image/png;base64," + base64;
        await image.decode();
        const ctx = document.createElement("canvas").getContext("2d");
        const el = document.querySelector(selector);
        const rect = el.getBoundingClientRect();
        const draft = el.matches("#draft, #historySearch");
        // Sample to the right of short text, or left of centered labels.
        const fromRight = draft || el.matches("#historyPreview .me, #resumeAction .primary");
        const x = Math.floor((fromRight ? rect.right - 24 : rect.left + rect.width / 4) * devicePixelRatio);
        const y = Math.floor((rect.top + rect.height / 2) * devicePixelRatio);
        ctx.drawImage(image, x, y, 1, 1, 0, 0, 1, 1);
        const rgb = (v) => v.match(/\d+/g).slice(0, 3).map(Number);
        return {
          paper: [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3),
          ink: rgb(getComputedStyle(el).color),
          hint: draft ? rgb(getComputedStyle(el, "::placeholder").color) : null,
        };
      }, { base64: png.toString("base64"), selector });
      for (const part of colors.hint ? ["ink", "hint"] : ["ink"]) {
        const a = luminance(colors[part]), b = luminance(colors.paper);
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        assert.ok(ratio >= 4.5, name + " " + part + " contrast " + ratio);
        console.log("PASS", name, part, "contrast", ratio.toFixed(2));
      }
    }
    await p.goto("https://heeler.invalid/index.html");
    await tap("试用演示");
    // Fingerprint of all 52 catalog rows checked against the packed Swift values
    // in Heeler f9e3833, ordered by Android option name, dark row first.
    const entries = await p.evaluate(() => Object.entries(themes).sort());
    assert.equal(entries.length, 30);
    assert.equal(entries.flatMap(([, rows]) => rows).length, 52);
    assert.equal(createHash("sha256").update(JSON.stringify(entries)).digest("hex"),
      "3d0dff6d7837b306ecb6cbb25a317153c1d7b682a99643e425867c17b5d798db");
    console.log("PASS 30 choices, 52 palettes, 1144 packed color values");

    for (const palette of ["Vesper", "Default"]) {
      await tap("设置", p.locator("nav"));
      if (await p.getByRole("button", { name: "外观", exact: true }).count()) await tap("外观");
      await tap("模式");
      await tap("浅色", p.locator("#overlay"));
      await tap("浅色模式");
      await tap(palette);
      await tap("Agent", p.locator("nav"));
      await tap("新建");
      await tap("恢复对话");
      await p.fill("#historySearch", "测试");
      await settle();
      const list = await capture("history-list-" + palette);
      await checkContrast(palette + " history search", list, "#historySearch");
      await checkContrast(palette + " history filter", list, "#historyKinds .on");
      await p.locator("#historyList .cell").first().tap();
      await p.locator("#historyPreview .me").waitFor();
      await settle();
      const preview = await capture("history-preview-" + palette);
      await checkContrast(palette + " history preview", preview, "#historyPreview .me");
      await checkContrast(palette + " history action", preview, "#resumeAction .primary");
      await tap("关闭");
      await p.locator("#rows button.row").filter({ hasText: "Inventory" }).first().tap();
      await p.locator(".xterm-screen").waitFor();
      if (!await p.locator("#draft").count()) await tap("显示输入框");
      await p.locator("#draft").tap();
      await p.fill("#draft", "检查草稿文字 0123");
      await settle();
      assert.deepEqual(await p.evaluate(() => [colorMode(), themeName()]), ["light", palette]);
      await checkContrast(palette, await capture("draft-" + palette), "#draft");
      await tap("收起键盘");
      if (palette === "Vesper") await tap("返回");
    }

    await tap("对话");
    await p.locator("#screen.chat").waitFor();
    await p.locator("#draft").tap();
    const sizes = [[640,165],[720,190],[844,220],[932,245],[320,290],[394,440]];
    for (const [width, height, blocked] of [...sizes, [640,165,true], [640,335,true]]) {
      if (blocked && !(await p.locator("#blocked button").count())) {
        await p.setViewportSize({ width: 394, height: 811 });
        await tap("收起键盘");
        await tap("返回");
        await p.locator("#rows button.row").first().tap();
        await p.locator("#blocked button").waitFor();
        await p.locator("#draft").tap();
      }
      await p.setViewportSize({ width, height });
      const size = width + "x" + height + (blocked ? "-blocked" : "");
      for (const text of ["第一行\n第二行\n第三行\n第四行", "/"]) {
        await p.fill("#draft", text);
        if (text === "/") await p.locator(".commandRow").first().waitFor();
        await settle();
        const problems = await p.evaluate(({ commands, blocked }) => {
          const issues = [];
          if (main.scrollHeight > main.clientHeight + 1) issues.push("main overflow");
          const selectors = ["#draft", ".composer .send", "#inputButtons button", ".composer .round"];
          if (blocked) selectors.push("#blocked button");
          if (innerHeight > 320) selectors.push(".chatChanges");
          if (commands) selectors.push(".commandTitle button", ".commandRows .commandRow:first-child");
          for (const sel of selectors) {
            const nodes = document.querySelectorAll(sel);
            if (!nodes.length) issues.push("missing " + sel);
            for (const el of nodes) {
              const b = el.getBoundingClientRect();
              const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
              if (!b.height || b.left < 0 || b.top < 0 || b.bottom > innerHeight + 0.5 ||
                  b.right > innerWidth + 0.5 || !el.contains(hit)) issues.push(el.ariaLabel || sel);
            }
          }
          return issues;
        }, { commands: text === "/", blocked: !!blocked });
        assert.deepEqual(problems, [], size + " controls " + problems.join(", "));
      }
      if (blocked) await checkContrast(size, await capture("commands-" + size), "#blocked .answer");
      else if (out) await capture("commands-" + size);
      await tap("收起建议");
      assert.equal(await p.locator("#commandMenu").isVisible(), false);
      assert.equal(await p.inputValue("#draft"), "/");
      await p.fill("#draft", "");
      console.log("PASS", size, "multiline and slash controls visible, hittable, dismissible");
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((err) => { console.error(err); process.exitCode = 1; });
