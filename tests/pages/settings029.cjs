// Offline regression for settings navigation, localized status and report identity.
"use strict";
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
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
      viewport: { width: 394, height: 811 },
      locale: "zh-CN",
      timezoneId: "UTC",
      colorScheme: "light",
      isMobile: true,
      hasTouch: true,
      serviceWorkers: "block",
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(4500);
    await p.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.origin === "https://heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname))
        return route.fulfill({ path: path.join(assets, path.basename(u.pathname)) });
      errors.push("Unexpected nonlocal request");
      return route.abort();
    });
    const tap = async (label, scope = "main") => {
      const el = p.locator(scope + ' button[aria-label="' + label + '"]').first();
      if (scope !== "nav") await el.evaluate((e) => e.scrollIntoView({ block: "center" }));
      await el.tap();
    };
    const nav = (label) => tap(label, "nav");
    const shot = async (name) => {
      if (out) await p.screenshot({ path: path.join(out, name + ".png"), animations: "disabled" });
    };
    const contrast = (selector) =>
      p
        .locator(selector)
        .first()
        .evaluate((el) => {
          const luminance = (color) =>
            color
              .match(/\d+/g)
              .slice(0, 3)
              .map((x) => +x / 255)
              .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
              .reduce((v, x, i) => v + x * [0.2126, 0.7152, 0.0722][i], 0);
          let parent = el;
          while (getComputedStyle(parent).backgroundColor === "rgba(0, 0, 0, 0)") parent = parent.parentElement;
          const a = luminance(getComputedStyle(el).color);
          const b = luminance(getComputedStyle(parent).backgroundColor);
          return +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2);
        });
    await p.goto("https://heeler.invalid/index.html");
    await tap("试用演示");
    await nav("设置");
    await tap("外观");
    await tap("模式");
    await tap("跟随系统", "#overlay");
    await nav("用量");
    const colors = {};
    for (const selector of [".metric", ".segment .on", ".week .heat1", ".week .heat4"]) {
      colors[selector] = await contrast(selector);
      assert.ok(colors[selector] >= 4.5, selector);
    }
    const codex = () =>
      p
        .locator(".usage-line")
        .nth(1)
        .evaluate((el) => getComputedStyle(el).stroke);
    assert.equal(await codex(), "rgb(28, 28, 30)");
    await shot("01-light-cost");
    await tap("Tokens");
    assert.ok((await contrast(".metric")) >= 4.5);
    await p.locator(".week .today").evaluate((e) => e.scrollIntoView({ block: "center" }));
    await shot("02-light-days");
    await p.emulateMedia({ colorScheme: "dark" });
    await p.waitForFunction(() => !document.documentElement.classList.contains("sLight"));
    assert.equal(await codex(), "rgb(242, 242, 247)");
    assert.ok((await contrast(".metric")) >= 4.5);
    console.log("PASS light report contrast", colors, "and live system appearance change");
    await nav("设置");
    for (const name of ["用量", "Agent 与账户", "连接路线"]) {
      await tap(name);
      const target = p
        .locator("main .sGroup button.sRow")
        .filter({ hasText: name === "Agent 与账户" ? "studio-mac.local" : "Studio Mac" })
        .first();
      await target.tap();
      assert.equal(await p.locator(".hostBar h2").innerText(), "Studio Mac");
      assert.equal(await p.locator("nav .selected").innerText(), "设置");
      if (name === "Agent 与账户") await p.evaluate(() => back());
      else await tap("返回");
      assert.equal(await p.locator(".sTop h1").innerText(), name);
      await tap("返回");
    }
    await tap("GitHub");
    await tap("用量");
    await tap("Build Server");
    await p.evaluate(() => back());
    assert.equal(await p.locator(".sTop h1").innerText(), "用量");
    await tap("返回");
    await tap("返回");
    assert.equal(await p.locator("nav .selected").innerText(), "主机");
    await p.locator(".hostOverview024 .paneRow > button").first().tap();
    await tap("返回");
    assert.equal(await p.locator(".hostOverview024").count(), 1);
    await tap("设置");
    await tap("GitHub");
    console.log("PASS header and Android back from settings, nested settings and ordinary host list");
    await tap("Agent 列表字段");
    await tap("Studio Mac");
    await tap("添加到第 3 行左侧");
    await p.locator("#overlay button").filter({ hasText: "状态" }).first().tap();
    await nav("Agent");
    const statuses = await p.locator("#rows .row small").allInnerTexts();
    for (const word of ["等待回应", "运行中", "已完成"]) assert.ok(statuses.includes(word));
    assert.ok(!statuses.some((s) => /^(blocked|running|done|unknown)$/.test(s)));
    assert.deepEqual(await p.evaluate(() => ["working", "idle", "error", "unknown"].map(agentStatusTitle)), [
      "运行中",
      "空闲",
      "错误",
      "",
    ]);
    await shot("03-status");
    console.log("PASS localized Agent status and hidden unknown label");

    // Keep the real usage query and widget code. Only the bridge and network
    // state are synthetic. Both reports use distinct costs to catch mislabelling.
    await p.evaluate(() => {
      demo = false;
      usageID = "";
      metric = 0;
      usageRange = 2;
      hosts = ["A", "B"].map((id) => ({
        id,
        name: "Host " + id,
        online: true,
        backends: ["Tmux"],
        items: [],
      }));
      window.reads = [];
      window.widgets = [];
      window.Android = {
        call(n, op, raw) {
          const data = JSON.parse(raw);
          let response = true;
          if (op === "exec" && data.cmd.includes("usage-query.js")) {
            reads.push(data.id);
            const pending = data.id === "B" && reads.filter((h) => h === "B").length === 1;
            const amount = data.id === "A" ? 11 : pending ? 22 : 33;
            const sum = { estimatedCostUSD: amount, tokens: { total: amount * 100 } };
            const totals = { today: sum, last7Days: sum, last30Days: sum };
            const daily = [{ date: new Date().toISOString().slice(0, 10), ...sum }];
            const programs = [{ program: "codex", tokenUsage: { totals, daily } }];
            if (window.failUsage) {
              if (window.failUsage === "all") programs.length = 0;
              for (const program of ["claude", "<img src=x>"])
                programs.push({ program, tokenUsage: { state: "error" } });
            }
            response = JSON.stringify({
              version: 1,
              refreshing: pending,
              programs,
            });
          } else if (op === "exec") response = data.cmd.includes("tmux list-panes") ? "tmux\n" : "";
          else if (op === "usageWidget") widgets.push([data.id, data.cost]);
          queueMicrotask(() => reply(n, response));
        },
      };
    });
    await nav("用量");
    const cost = () => p.locator(".metric").innerText();
    const header = () => p.locator("main .bar .words").innerText();
    assert.equal(await header(), "所有主机");
    await p.waitForFunction(() => document.querySelector(".metric")?.innerText === "$33.00");
    assert.deepEqual(await p.evaluate(() => widgets), []);
    await p.locator("main .bar .words").tap();
    await tap("Host A", "#overlay");
    assert.equal(await cost(), "$11.00");
    // Dropping the connection and switching range can race the inventory tick.
    await p.locator('main button[aria-label="7 天"]').evaluate((el) => {
      el.addEventListener(
        "click",
        () => {
          hosts[0].online = false;
        },
        { once: true },
      );
    });
    await tap("7 天");
    assert.equal(await header(), "Host A");
    assert.match(await p.locator("#content").innerText(), /Host A 已离线/);
    assert.equal(await p.locator(".metric").count(), 0);
    assert.deepEqual(await p.evaluate(() => reads), ["A", "B"]);
    assert.ok(await p.evaluate(() => widgets.length > 0 && widgets.every(([id]) => id === "A")));
    await shot("04-offline-A");
    await tap("选择其他主机");
    await tap("Host B", "#overlay");
    assert.equal(await header(), "Host B");
    assert.equal(await cost(), "$22.00");
    assert.match(await p.locator("#content [role=status]").innerText(), /正在刷新/);
    assert.ok(await p.evaluate(() => widgets.every(([id]) => id === "A")));
    await p.evaluate(() => {
      hosts[1].reportReadAt -= 4000;
      refresh();
    });
    await p.waitForFunction(() => document.querySelector(".metric")?.innerText === "$33.00");
    assert.deepEqual(await p.evaluate(() => reads), ["A", "B", "B"]);
    assert.deepEqual(await p.evaluate(() => widgets.at(-1)), ["B", 33]);
    await shot("05-refreshed-B");
    const written = await p.evaluate(() => widgets.length);
    await p.evaluate(async () => {
      window.failUsage = "all";
      await usage(true);
    });
    assert.match(await p.locator("#content").innerText(), /所有程序的用量读取失败/);
    await p.evaluate(() => { window.failUsage = "partial"; });
    await tap("重试");
    assert.match(await p.locator("#content [role=status]").innerText(), /未计入.*claude/);
    assert.equal(await p.locator("#content [role=status] img").count(), 0);
    assert.equal(await p.evaluate(() => widgets.length), written);
    await p.evaluate(async () => {
      const h = hosts[1];
      window.failUsage = "";
      h.usageIncomplete = [];
      h.report[0].tokenUsage.daily[0].date = "2024-02-29";
      await usage();
    });
    assert.equal(await p.locator(".calendar .today").count(), 0);
    assert.equal(await p.evaluate(() => widgets.length), written);
    await p.evaluate(() => {
      hosts[1].reportReadAt -= 61000;
      refresh();
    });
    await p.waitForFunction(() => reads.length === 6 && !!document.querySelector(".week button.today"));
    assert.equal(await p.locator("#content [role=status]").count(), 0);
    await nav("主机");
    await p.evaluate(() => { hosts[1].reportDay = "2024-02-29"; });
    await nav("用量");
    assert.equal(await p.evaluate(() => reads.length), 7);
    await p.evaluate(() => {
      hosts[1].reportZone = "Asia/Shanghai";
      refresh();
    });
    await p.waitForFunction(() => reads.length === 8 && hosts[1].reportZone === "UTC");
    console.log("PASS stale cache, local date and zone changes trigger reads, incomplete reports never reach widget");
    await p.evaluate(() => {
      hosts[1].online = false;
      refresh();
    });
    assert.match(await p.locator("#content").innerText(), /Host B 已离线/);
    assert.equal(await p.locator(".metric").count(), 0);
    console.log(
      "PASS selected host stays pinned when disconnected and pending report retries on foreground refresh",
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
