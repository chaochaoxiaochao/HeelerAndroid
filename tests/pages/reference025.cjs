// node tests/pages/reference025.cjs /path/to/heeler/docs/images ../QA-0.2.8/reference
// Public 3x PNGs only. Use the same Playwright and Chromium setup as capture.cjs.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../..");
const assets = path.join(root, "assets");
const refs = path.resolve(process.argv[2] || "/tmp/heeler/docs/images");
const out = path.resolve(process.argv[3] || path.join(root, "../QA-0.2.8/reference"));
const digest = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const snapshot = () =>
  Object.fromEntries(
    fs
      .readdirSync(assets, { withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => [f.name, digest(path.join(assets, f.name))]),
  );
const width = 440,
  top = 56,
  fullHeight = 956,
  keyboardTop = 609,
  scale = 3;
const cases = {
  chat: ["对话", "b22df9fb5bbb69c02727aa42bb13d7e4553216ee0ba63ab1e30e223cc700c6b1"],
  skills: ["命令联想", "a417797be49d4f2470936dac2ce3cb474cf4ca2e239774b45768bedd85c86680"],
  changes: ["更改与历史", "1446423c1da074f48f639b70ed39ac80cd7a9a1f85f7bfad03f030c44dcd04e7"],
  usage: ["用量", "b26064179e0fa8245b92e026ddb4848f3dc7307ce939d5a6dc7ee950f042df17"],
};
const round = (v) => Math.round(v * 10) / 10;
// Hand-measured surfaces on the original PNGs, converted to 1x points (x, y, w, h).
// One fixed vertical offset for all pages. Never fit controls individually.
function targets(id) {
  if (id === "chat" || id === "skills") {
    const expanded = id === "skills",
      y = expanded ? 515 : 830;
    return [
      ["返回", ".caption .round", [12, 66, 44, 44]],
      ["会话标题", ".caption .grow", [100, 66, 240, 44]],
      ["顶部工具", ".caption .bubble", [348, 66, 80, 44]],
      ["上翻消息", ".chatJump button[aria-label=上一条消息]", [388, expanded ? 168.7 : 734, 36, 36]],
      ["输入卡片", "#inputCard.inline", expanded ? [12, 216.3, 416, 385] : [12, 782, 416, 132]],
      ...(expanded ? [["命令列表", "#commandMenu .commandRows", [24, 279, 392, 176]]] : []),
      ["输入工具", ".composer [aria-label=工具]", [30, y, 32, 32]],
      ["语音", ".composer [aria-label=语音]", [326, y, 32, 32]],
      ["发送", ".composer .send", [378, y, 32, 32]],
      ["会话切换栏", ".strip", [12, expanded ? 561 : 874, 416, 40]],
    ];
  }
  if (id === "changes")
    return [
      ["返回", ".gitPage [aria-label=关闭]", [20, 62, 44, 44]],
      ["更改和历史", ".gitPage .segment", [141, 60.7, 158, 48]],
      ["仓库摘要", ".gitPage .gitSummary", [20, 151, 400, 102.3]],
      ["已暂存", ".gitPage .card:has([aria-label='src/retry.js'])", [20, 293.7, 400, 156]],
      ["工作区更改", ".gitPage .card:has([aria-label='README.md'])", [20, 490, 400, 156]],
      ["未跟踪", ".gitPage .card:has([aria-label$='dead-letter.js'])", [20, 686.3, 400, 156]],
    ];
  return [
    ["主机切换", ".tab3 .bar .bubble", [278.3, 62, 141.7, 44]],
    ["指标选择", ".usage-switch .segment:first-child", [16, 176, 148, 32]],
    ["时间范围", ".usage-switch .segment:last-child", [174, 176, 250, 32]],
    ["首个限额", ".usage-chips .limit", [16, 399, 121, 55.7]],
    ["趋势图", ".chart", [16, 466.7, 408, 229.3]],
    ["底部导航", "nav", [21, 872.7, 398, 62]],
  ];
}
async function settle(p) {
  await p.evaluate(async () => {
    await document.fonts.ready;
    const frame = () => new Promise((ok) => requestAnimationFrame(ok));
    await frame();
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished),
    );
    await frame();
    await frame();
  });
}
async function capture(browser, row) {
  const { id, height } = row;
  const p = await browser.newPage({
    viewport: { width, height: fullHeight - top },
    deviceScaleFactor: scale,
    isMobile: true,
    hasTouch: true,
    locale: "zh-CN",
    colorScheme: "dark",
    timezoneId: "Asia/Shanghai",
    serviceWorkers: "block",
  });
  p.setDefaultTimeout(3500);
  const fail = (message) => row.errors.push(message);
  p.on("pageerror", (error) => fail(error.message));
  p.on("console", (m) => {
    if (m.type() === "error") fail(m.text());
  });
  await p.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin === "https://heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname)) {
      const file = path.join(assets, path.basename(u.pathname));
      if (fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({ path: file });
    }
    fail("Unexpected request " + u.href);
    return route.abort();
  });
  const btn = (name, ctx = p) => ctx.getByRole("button", { name, exact: true }).first();
  const loc = (sel) => p.locator(sel).first();
  const check = (result, title) => {
    if (result) row.checks.push(title);
    else fail(title);
  };
  try {
    if (id === "usage") await p.clock.setFixedTime(new Date("2026-11-29T12:00:00+08:00"));
    await p.goto("https://heeler.invalid/index.html");
    await btn("试用演示").tap();
    if (id === "usage") {
      await btn("用量", loc("nav")).tap();
      await loc(".chart").waitFor();
    } else {
      const agent = id === "chat" ? "Inventory" : "Payments API";
      await p.locator("#rows button.row").filter({ hasText: agent }).first().tap();
      await btn("对话").tap();
      await loc("#screen.chat").waitFor();
      if (id === "skills") {
        await loc("#draft").tap();
        await p.setViewportSize({ width, height });
        await p.fill("#draft", "/");
        await loc("#commandMenu .commandRow").waitFor();
        check((await p.locator("#commandMenu .commandRow").count()) >= 4, "单独输入 / 展开命令");
        await p.fill("#draft", "/better");
        await btn("/better-accessibility").waitFor();
        await settle(p);
        // Restore the reference's scroll position after resizing the keyboard viewport.
        await loc("#screen.chat").evaluate((el) => (el.scrollTop = el.scrollHeight));
        await settle(p);
        check(!(await btn("下一条消息").isVisible()), "滚到末尾隐藏下翻按钮");
        check(await loc("#draft").evaluate((el) => el === document.activeElement), "联想显示时保留输入焦点");
      }
      if (id === "changes") {
        await btn("更多").tap();
        await loc('.sheet button:has-text("更改与历史")').tap();
        await loc(".gitPage .gitSummary").waitFor();
      }
    }
    await settle(p);
    const png = path.join(out, id + "-android.png");
    const bytes = await p.screenshot({ path: png, animations: "disabled", caret: "hide" });
    row.android = path.basename(png);
    row.sha256 = digest(png);
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [width * scale, height * scale]);
    const overflow = await p.evaluate(() =>
      [
        ...document.querySelectorAll(
          "html,body,main,#inputCard,.composer,.gitPage,.chart,.usage-switch,.calendar",
        ),
      ]
        .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.className || el.tagName),
    );
    check(!overflow.length, "主要容器无横向溢出" + overflow.join(", "));
    if (id === "chat" || id === "skills") {
      // The caption gradient extends to both screen edges. Check actual controls.
      check(
        await p.locator(".caption > *").evaluateAll((els) =>
          els.every((el) => {
            const rect = el.getBoundingClientRect();
            return rect.left >= 0 && rect.right <= innerWidth;
          }),
        ),
        "顶部按钮均在屏幕内",
      );
    }
    for (const [label, selector, expected] of targets(id)) {
      const box = await loc(selector)
        .boundingBox({ timeout: 450 })
        .catch(() => null);
      if (!box) {
        fail("没有可见的" + label + " " + selector);
        continue;
      }
      const actual = [box.x, box.y + top, box.width, box.height].map(round);
      const delta = actual.map((v, i) => round(v - expected[i]));
      row.controls.push({ label, selector, expected, actual, delta, max: Math.max(...delta.map(Math.abs)) });
    }
    if (id === "chat") {
      check(await loc(".chat-answer pre code").isVisible(), "示例消息含代码块");
      check(await btn("发送").isDisabled(), "空草稿不可发送");
      await p.fill("#draft", "回归测试 025");
      await btn("发送").tap();
      check((await p.locator("#screen .me").last().innerText()) === "回归测试 025", "发送后用户消息可见");
      check((await p.inputValue("#draft")) === "", "成功发送清空草稿");
      await btn("实时终端").tap();
      await loc("#screen .xterm").waitFor();
      await btn("对话").tap();
      check((await loc("#screen.chat").innerText()).includes("回归测试 025"), "切回对话保留消息");
    }
    if (id === "skills") {
      const count = await p.locator("[data-message]").count();
      const names = await p
        .locator("#commandMenu .commandRow")
        .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
      check(
        names.join(" ") === "/better-accessibility /better-colors /better-interface /better-layout",
        "按 /better 筛出四项并按名称排序",
      );
      await btn("/better-accessibility").tap();
      check((await p.inputValue("#draft")) === "/better-accessibility ", "点选补全并追加空格");
      check(!(await loc("#commandMenu .commandRow").isVisible()), "选定后收起联想");
      check((await p.locator("[data-message]").count()) === count, "选定命令时不自动发送");
    }
    if (id === "changes") {
      const text = await loc(".gitSummary").innerText();
      row.untracked = await p.locator(".gitList .card:last-child .gitFile").count();
      check(row.untracked > 0, "未跟踪列表含 " + row.untracked + " 个文件，公开图为 3 个");
      check(text.includes("main") && text.includes("+163"), "显示分支 main 与累计新增行数");
      await loc('.gitPage button:has-text("retry.js")').tap();
      check((await loc(".sheet pre").innerText()).includes("@@"), "点开 retry.js 查看差异");
      await btn("返回列表").tap();
      await btn("历史", loc(".gitPage")).tap();
      await p.locator(".gitList .gitLabel").filter({ hasText: "提交" }).waitFor();
      check((await loc(".gitList .cell").innerText()).includes("fix: retry delivery"), "切到提交历史");
      await btn("更改", loc(".gitPage")).tap();
      await loc(".gitFile").waitFor();
      check(await loc(".gitSummary").isVisible(), "切回更改列表");
    }
    if (id === "usage") {
      check((await loc(".metric").innerText()) === "$15,466.07", "30 天预估费用与参考值一致");
      check((await p.locator(".week .heat").count()) === 30, "30 个可查看日期");
      await btn("详情").tap();
      check((await loc(".sheet").innerText()).includes("Codex"), "查看 Codex 限额");
      await btn("关闭").tap();
      await btn("Tokens").tap();
      const thirty = await loc(".metric").innerText();
      await btn("7 天").tap();
      check(
        !thirty.includes("$") && (await loc(".metric").innerText()) !== thirty,
        "切换 Tokens 与 7 天后指标更新",
      );
      await loc(".usage-plot").tap({ position: { x: 42, y: 32 } });
      check(/\d{4}-\d\d-\d\d/.test(await loc(".chart-value").innerText()), "点按图表读取日期");
    }
  } catch (error) {
    fail(error.message);
    await p.screenshot({ path: path.join(out, id + "-failure.png") }).catch(() => {});
  } finally {
    await p.close();
    console.log(
      id,
      row.checks.length + " checks",
      row.controls.map((c) => c.label + " " + c.delta.join("/")).join("  "),
      row.errors,
    );
  }
}
async function main() {
  fs.mkdirSync(out, { recursive: true });
  const rows = Object.entries(cases).map(([id, [title, hash]]) => {
    const source = id + "-iphone.png";
    const file = path.join(refs, source);
    assert.equal(digest(file), hash, "Expected the original public docs/images/" + source);
    if (path.resolve(file) !== path.join(out, source)) fs.copyFileSync(file, path.join(out, source));
    return {
      id,
      title,
      source,
      referenceSHA256: hash,
      height: (id === "skills" ? keyboardTop : fullHeight) - top,
      controls: [],
      checks: [],
      errors: [],
    };
  });
  const before = snapshot();
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox", "--disable-background-networking"],
  });
  try {
    const data = {
      usageDate: "2026-11-29",
      browser: browser.version(),
      playwright: require("playwright/package.json").version,
      assets: before,
      method:
        "Android assets / offline Chromium demo / iOS public reference PNGs only. No native bridge or physical device.",
      coordinates:
        "[x,y,width,height] in CSS pixels including excluded top area. Delta = Android - reference. Exclude iOS keyboard from Skills.",
      width,
      top,
      fullHeight,
      keyboardTop,
      scale,
      rows,
    };
    await Promise.all(rows.map((r) => capture(browser, r)));
    try {
      assert.deepEqual(snapshot(), before);
    } catch {
      data.error = "截图期间应用资源有变化，请重新执行。";
    }
    fs.writeFileSync(path.join(out, "results.json"), JSON.stringify(data, null, 2));
    if (rows.every((r) => r.android)) await viewer(browser, data);
    if (data.error || rows.some((r) => r.errors.length)) process.exitCode = 1;
    if (data.error) console.error(data.error);
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

const escapeHtml = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const notes = {
  chat: "Inventory 的标题、正文语言、代码字体、仓库统计、状态和会话排序与原图不同。需同时检查折行和输入栏位置。",
  skills:
    "Payments API 输入 /better。Android 视口缩到键盘上方，滚动对话至底部后截图，光标隐藏。命令说明、背景消息、发送按钮颜色和会话顺序可有差异。",
  changes:
    "示例仓库和最近提交使用 Android 内置演示数据。分组标题使用中文。演示的未跟踪文件数量可能与公开图的三条不同，每行影响卡片高度 52 像素。",
  usage:
    "固定演示日期为 2026-11-29，使日历与参考图同周。曲线由演示数据生成。中文标签、演示退出按钮和导航项与原图有差异。",
};
async function viewer(browser, data) {
  const { rows } = data,
    controls = rows.flatMap((r) => r.controls);
  const count = rows.reduce((v, r) => v + r.checks.length, 0);
  const errors = [data.error, ...rows.flatMap((r) => r.errors)].filter(Boolean);
  const intro =
    controls.filter((c) => c.max <= 3).length + " / " + controls.length + " 个控件的四项偏差均在 3 CSS 像素内";
  const sections = rows
    .map((r) => {
      const diffs = r.controls
        .map(
          (c) =>
            "<tr" +
            (c.max > 3 ? ' class="warning"' : "") +
            "><td>" +
            c.label +
            "</td><td>" +
            c.expected.join(" / ") +
            "</td><td>" +
            c.actual.join(" / ") +
            "</td><td>" +
            c.delta.map((x) => (x > 0 ? "+" + x : x)).join(" / ") +
            "</td></tr>",
        )
        .join("");
      const max = Math.max(0, ...r.controls.map((c) => c.max));
      return `<section id="${r.id}"><h2>${r.title} <small>最大偏差 ${max} px</small></h2><p>${notes[r.id]}</p>
    <div class="pair"><figure><figcaption>iPhone · 公开参考</figcaption>
    <div style="aspect-ratio:440/${r.height}"><img src="${r.source}" style="margin-top:-${(100 * top) / width}%" alt="iPhone ${r.title}"></div></figure>
    <figure><figcaption>Android · Chromium 演示</figcaption>
    <div style="aspect-ratio:440/${r.height}"><img src="${r.android}" alt="Android ${r.title}"></div></figure></div>
    <p><a href="${r.source}">查看参考原图</a>　<a href="${r.android}">查看 Android 原图</a>　<a href="${r.id}-pair.png">并排图</a></p>
    <div class="scroll"><table><thead><tr><th>控件</th><th>参考位置与尺寸</th><th>Android 位置与尺寸</th><th>差值</th></tr></thead><tbody>${diffs}</tbody></table></div>
    <h3>已通过的检查</h3><p>${r.checks.map(escapeHtml).join("　·　")}</p>
    ${r.errors.length ? '<pre class="warning">' + escapeHtml(r.errors.join("\n")) + "</pre>" : ""}</section>`;
    })
    .join("");
  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Heeler 0.2.8 · 四页视觉对照</title>
  <style>*{box-sizing:border-box}body{margin:auto;max-width:944px;padding:16px;font:15px/1.65 system-ui,sans-serif;background:#141619;color:#eaeff5}
  h1{font-size:clamp(25px,4vw,34px);line-height:1.3}h2{margin:0}h3{font-size:15px;margin:18px 0 2px}small{font-size:14px;font-weight:500;color:#a9c9e6}
  section{margin-top:34px;border-top:1px solid #393d43;padding-top:20px}p{color:#c3cbd8;margin:8px 0 16px}
  a{color:#8ecbff;text-underline-offset:4px}nav{display:flex;gap:16px;flex-wrap:wrap}
  .pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;background:#20242b;padding:10px}
  figure{margin:0}figure div{overflow:hidden}figcaption{font-weight:600;text-align:center;margin-bottom:10px;font-size:clamp(11px,2vw,16px)}
  img{display:block;width:100%;height:auto}.scroll{overflow:auto}table{width:100%;font-size:13px;font-variant-numeric:tabular-nums;border-collapse:collapse;white-space:nowrap}
  th,td{text-align:left;padding:7px 10px;border-bottom:1px solid #393d43}th{background:#20242b}.warning{color:#ffbc81}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>
  <h1>Heeler 0.2.8 · 四页视觉对照</h1><b>${intro}。通过 ${count} 项检查，${errors.length} 项异常。</b>
  <p>左图来自上游 docs/images 中的公开 iPhone 截图，未运行 iOS。右图由 Chromium ${data.browser} 加载 Android 应用的原始网页资源，在独立的离线演示会话中通过触屏操作取得。未运行 Android 原生桥接、系统输入法或真机。</p>
  <p>参考图以 3 倍比例换算为 440 × 956，排除顶部 56 像素的系统区域。命令联想页排除从 y = 609 开始的系统键盘。Android 视口为 440 × 900，联想页缩至 440 × 553。表中按左、上、宽、高排列，纵坐标包含顶部预留区，差值为 Android 减参考图，单位为 CSS 像素。参考值人工测量，橙色标出大于 3 像素的偏差。该统计只反映抽查控件的外框，不代表整页像素一致。</p>
  ${data.error ? '<p class="warning">' + escapeHtml(data.error) + "</p>" : ""}
  <nav>${rows.map((r) => '<a href="#' + r.id + '">' + r.title + "</a>").join("")}<a href="results.json">数据与资源摘要</a></nav>${sections}</html>`;
  const file = path.join(out, "index.html");
  fs.writeFileSync(file, html);
  const p = await browser.newPage({ viewport: { width: 960, height: 1040 } });
  try {
    await p.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === "https://report.invalid" && /^\/[\w-]+\.(png|html)$/.test(url.pathname))
        return route.fulfill({ path: path.join(out, path.basename(url.pathname)) });
      return route.abort();
    });
    await p.goto("https://report.invalid/index.html");
    await p.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
    for (const row of rows) {
      const pair = p.locator("#" + row.id + " .pair");
      const rects = await pair
        .locator("figure div")
        .evaluateAll((items) => items.map((el) => [el.clientWidth, el.clientHeight]));
      assert.deepEqual(rects, [
        [width, row.height],
        [width, row.height],
      ]);
      await pair.screenshot({ path: path.join(out, row.id + "-pair.png") });
    }
    await p.setViewportSize({ width: 320, height: 640 });
    assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth), "report overflows at 320px");
    console.log(intro, count + " checks", errors.length + " errors");
  } finally {
    await p.close();
  }
}
