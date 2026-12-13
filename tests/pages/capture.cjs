/** Render APK UI assets without network access. No Android bridge or real host required. */
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const root = path.resolve(__dirname, "../..");
const output = path.resolve(process.argv[2] || path.join(root, "../QA/pages"));
const assets = path.join(root, "assets");
const sizes = [
  [320, 640],
  [390, 844],
  [440, 900],
  [844, 390],
  [820, 1080],
];
const pages = [],
  errors = [],
  checks = [];
const pngs = new Set();
const safe = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
function digest(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}
const snapshot = () =>
  Object.fromEntries(
    fs
      .readdirSync(assets, {recursive:true})
      .sort()
      .filter((f) => fs.statSync(path.join(assets, f)).isFile())
      .map((f) => [f, digest(path.join(assets, f))]),
  );
const hashes = snapshot();
async function testSize(browser, width, height) {
  const size = width + "x" + height,
    folder = path.join(output, size);
  fs.mkdirSync(folder, { recursive: true });
  const p = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
    locale: "zh-CN",
    timezoneId: "Asia/Shanghai",
  });
  p.setDefaultTimeout(4000);
  p.on("pageerror", (e) => errors.push(size + ": " + e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(size + ": " + m.text());
  });
  await p.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.origin === "https://heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname))
      return r.fulfill({ path: path.join(assets, path.basename(u.pathname)) });
    errors.push("Unexpected request " + r.request().url());
    return r.abort();
  });
  const byName = (name) => p.getByRole("button", { name, exact: true }).first();
  const click = async (name) => byName(name).click();
  const tap = async (selector) => p.locator(selector).first().click();
  const tab = async (name) => p.locator("nav").getByRole("button", { name, exact: true }).click();
  const check = (test, label) => {
    assert.ok(test, size + " " + label);
    checks.push({ size, label });
  };
  const capture = async (name, title) => {
    const png = size + "/" + name + ".png";
    assert(!pngs.has(png));
    pngs.add(png);
    const full = path.join(output, png);
    await p.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    await p.screenshot({ path: full, animations: "disabled", caret: "hide" });
    const over = await p.evaluate(() => {
      const errors = [];
      for (const el of document.querySelectorAll(
        "html,body,main,nav,.sheet,.card,.bar,.composer,.caption,.status,.segment,.usage-switch,.week,.field,.welcome,.search,.answer,.plots,.group,.cell",
      )) {
        if (el.clientWidth && el.scrollWidth > el.clientWidth + 2)
          errors.push((el.className || el.tagName) + " " + el.scrollWidth + " > " + el.clientWidth);
      }
      if (document.querySelector("#screen")?.clientHeight < 35) errors.push("内容区低于 35px");
      return errors;
    });
    if (over.length) errors.push(png + " " + over.join(", "));
    pages.push({ size, name, title, png, sha256: digest(full), overflow: over });
  };
  try {
    await p.goto("https://heeler.invalid/index.html");
    await capture("welcome", "首次启动");
    await click("导入配对码");
    await capture("pair", "配对码入口");
    await click("关闭");
    await click("手动添加主机");
    await capture("connect", "SSH 手动添加");
    await click("关闭");
    await click("试用演示");
    await capture("agents", "Agent 列表");
    check((await p.locator("#rows button.row").count()) >= 10, "演示数据已载入");
    await click("切换列表");
    await click("搜索 Agent");
    await p.fill("#query", "Auth");
    check((await p.locator("#rows button.row").count()) === 1, "搜索仅保留目标 Agent");
    await p.fill("#query", "");
    await click("筛选主机");
    await capture("filter", "按主机筛选");
    await click("关闭");
    await click("新建");
    await click("新建 Agent");
    await capture("new-agent", "新建 Agent");
    await click("浏览目录");
    await capture("folders", "浏览工作目录");
    await click("workspace");
    await p.fill("#dirQuery", "retry");
    await capture("folders-filter", "筛选目录");
    await click("checkout-retry");
    await click("选择目录");
    check((await p.inputValue("#cwd")).endsWith("/workspace/checkout-retry"), "选择目录不自动创建 Agent");
    await click("关闭");
    await tap("#rows button.row");
    check(await p.evaluate(() => mode === "terminal" && directMode && !softOpen &&
      !!document.querySelector(".shortcuts") && !document.querySelector("#draft")), "点 Agent 首屏待直输，键盘未弹出");
    await click("对话");
    await capture("chat", "对话");
    if (await p.locator("#blocked button").count()) {
      await tap("#blocked button");
      await capture("blocked", "等待回应");
      await click("关闭");
    }
    await click("工具");
    await capture("tools", "输入工具");
    await click("Skills");
    await capture("skills", "Skills 列表");
    await click("关闭");
    await p.fill("#draft", "你好，Heeler");
    await click("发送");
    check((await p.locator("#screen").innerText()).includes("你好，Heeler"), "演示发送回显");
    await click("实时终端");
    await p.locator("#screen .xterm").waitFor();
    await click("显示输入框");
    await capture("terminal-composer", "终端 · 输入框");
    check(await p.locator("#draft").isVisible(), "纸笔打开起草框");
    await click("直接输入");
    await capture("terminal", "实时终端 · 直接输入");
    await click("终端键盘");
    await capture("keyboard", "完整终端键盘");
    check((await p.locator(".keyline").count()) === 6, "完整键盘六排");
    check(
      await p.evaluate(
        () =>
          document.querySelector(".strip").getBoundingClientRect().bottom <=
          document.querySelector("#keyDock").getBoundingClientRect().top + 1,
      ),
      "切换栏在键盘上方",
    );
    await click("Fn");
    await capture("functions", "Fn 键盘");
    check(
      (await p.locator(".keyline").count()) === 6 &&
        (await p.locator('button[aria-label="F12"]').isVisible()),
      "Fn 只切换顶部两排",
    );
    await click("Fn");
    await click("#+=");
    await capture("symbols", "符号键盘");
    await click("常用片段");
    await capture("snippets", "键盘 · 常用片段");
    await click("Skills");
    await capture("skills-dock", "键盘 · Skills");
    await click("收起键盘");
    await click("更多按键");
    await click("先编辑再发送");
    await p.fill("#termText", "请检查仓库中的修改。\n先给出计划，再执行。");
    await capture("draft", "弹窗起草");
    await click("关闭");
    await click("显示输入框");
    check((await p.inputValue("#draft")).includes("先给出计划"), "弹窗与输入框共用草稿");
    await click("终端键盘");
    await capture("controls", "Agent 控制键");
    await click("收起键盘");
    await click("更多");
    await capture("menu", "会话菜单");
    await tap('.sheet button:has-text("更改与历史")');
    await capture("changes", "Git 变更");
    await tap('.sheet button:has-text("retry.js")');
    await capture("diff", "差异");
    await click("返回列表");
    await click("历史");
    await capture("history", "Git 历史");
    await click("关闭");
    await click("更多");
    await tap('.sheet button:has-text("文件")');
    await capture("files", "文件浏览");
    await click("关闭");
    await click("返回");
    await tab("终端");
    await capture("sessions", "工作区终端");
    await tap("#content .card button");
    await capture("shell", "Shell 文本输入栏");
    await click("显示快捷键");
    await capture("shell-strip", "Shell 快捷键");
    await click("终端键盘");
    await capture("shell-keys", "Shell 按键");
    await click("收起键盘");
    await click("返回");
    await click("切换分组");
    await click("按主机排列");
    check((await p.locator("#content .group").count()) > 0, "切换终端分组");
    await tab("设置");
    await capture("settings", "设置");
    await click("外观");
    await capture("appearance", "终端与聊天外观");
    await click("返回");
    await p.locator(".sRoot [aria-label=GitHub]").click();
    await click("返回");
    await tab("GitHub");
    await capture("github", "GitHub 合并请求");
    await click("Issues");
    await capture("issues", "GitHub 问题");
    check((await p.locator("#content").innerText()).includes("Retry exhausted"), "切换 GitHub Issues");
    await tab("用量");
    await capture("usage", "30 天用量");
    check((await p.locator(".metric").innerText()) === "$15,466.07", "费用使用未舍入日值求和");
    check((await p.locator(".week .heat").count()) === 30, "30 个可点击日历日期");
    await click("详情");
    await capture("limits", "限额详情");
    await click("关闭");
    await click("Tokens");
    await click("7 天");
    check((await p.locator(".metric").innerText()) !== "$15,466.07", "切换指标和时间范围");
    const plot = p.locator("svg.usage-plot");
    await plot.scrollIntoViewIfNeeded();
    await plot.click({ position: { x: 42, y: 32 } });
    check(/\d{4}-\d\d-\d\d/.test(await p.locator(".chart-value").innerText()), "按图定位日期");
    await p.locator(".calendar").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await capture("calendar", "按日用量热图");
    await p.locator("button.today").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await tap("button.today");
    await capture("day", "每日明细");
    check((await p.locator(".sheet").innerText()).includes("工作目录"), "单日模型和目录");
    await click("关闭");
    await click("今天");
    await tap("main .bar .words");
    await tap('.sheet button:has-text("Build Server")');
    check((await p.locator("main .bar").innerText()).includes("Build Server"), "切换用量主机");
    await tab("主机");
    await capture("hosts", "主机列表");
    await tap("#content .card button.cell");
    await capture("host", "主机详情");
    await click("返回");
    await click("演示 · 退出");
    check(await p.locator(".welcome").isVisible(), "退出演示返回首次启动");
    console.log(size + " ok");
  } catch (e) {
    errors.push(size + " " + e.message);
    console.error(size, e.message);
    await p.screenshot({ path: path.join(folder, "failure.png") });
  } finally {
    await p.close();
  }
}
async function main() {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  const browser = b.version();
  try {
    await Promise.all(sizes.map(([w, h]) => testSize(b, w, h)));
  } finally {
    await b.close();
  }
  if (JSON.stringify(snapshot()) !== JSON.stringify(hashes)) errors.push("运行期间 UI 资源变更，请重新运行");
  pages.sort((a, b) => a.png.localeCompare(b.png));
  const report = {
    browser,
    playwright: require("playwright/package.json").version,
    mode: "Headless Chromium / APK web assets / demo",
    sizes,
    assets: hashes,
    checks,
    pages,
    errors,
  };
  fs.writeFileSync(path.join(output, "results.json"), JSON.stringify(report, null, 2));
  const count = pages.length + " 张截图 · " + checks.length + " 项交互断言 · " + errors.length + " 个异常";
  const intro =
    "使用无头 Chromium " +
    browser +
    " 加载 APK 的同一组 HTML、JS 和 CSS 资源。各尺寸均为 CSS 像素。演示数据全程离线，测试不包含 Android 原生桥接、系统输入法、真实远程主机或实体手机。检查各视口的关键容器是否横向溢出、终端可用高度、页面脚本报错和交互断言，未自动判定 iOS 像素一致性。";
  const detail = sizes
    .map(([w, h]) => {
      const size = w + "x" + h;
      return (
        "<section><h2>" +
        size +
        "</h2><div>" +
        pages
          .filter((p) => p.size === size)
          .map((p) => '<a href="' + p.png + '"><img loading="lazy" src="' + p.png + '">' + p.title + "</a>")
          .join("") +
        "</div></section>"
      );
    })
    .join("");
  fs.writeFileSync(
    path.join(output, "index.html"),
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Heeler 页面测试</title><style>body{margin:30px auto;max-width:1200px;padding:15px;background:#131416;color:#ededed;font:16px/1.6 system-ui}div{display:grid;grid-template-columns:repeat(auto-fit,minmax(198px,1fr));gap:20px}img{display:block;width:100%;margin-bottom:12px;border-radius:12px}a{color:#78c9ff;text-align:center}pre{white-space:pre-wrap;color:#f39688}</style><h1>Heeler 页面测试</h1><strong>' +
      count +
      "</strong><p>" +
      intro +
      '</p><a href="results.json">完整测试记录及资源摘要</a><pre>' +
      safe(errors.join("\n")) +
      "</pre>" +
      detail +
      "</html>",
  );
  console.log(count);
  if (errors.length) {
    console.error(errors);
    process.exitCode = 1;
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
