// App assets in Chromium. All Android bridge calls use a deterministic test host.
const { chromium } = require("playwright");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    for (const [width, height] of [
      [320, 640],
      [390, 844],
      [844, 390],
    ]) {
      const dir = path.resolve(process.argv[2] || "build/plugin-checks", width + "x" + height);
      fs.mkdirSync(dir, { recursive: true });
      const p = await browser.newPage({
        viewport: { width, height },
        isMobile: true,
        hasTouch: true,
        locale: "zh-CN",
      });
      p.setDefaultTimeout(5000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.route("**/*", (r) => {
        const u = new URL(r.request().url());
        if (u.origin !== "https://heeler.invalid" || !/^\/[\w.-]+$/.test(u.pathname)) {
          errors.push(u.href);
          return r.abort();
        }
        return r.fulfill({ path: path.resolve("assets", path.basename(u.pathname)) });
      });
      const click = (name) => p.getByRole("button", { name, exact: true }).first().click();
      const shot = async (name) => {
        await p.evaluate(() => document.fonts.ready);
        assert.ok(await p.evaluate(() => document.querySelector(".sheet").scrollWidth <= window.innerWidth));
        await p.screenshot({ animations: "disabled", path: path.join(dir, name + ".png") });
      };
      await p.goto("https://heeler.invalid/index.html");
      await p.evaluate(() => {
        const host = {
          id: "test",
          name: "Studio Mac",
          addr: "studio.local",
          port: 22,
          user: "dev",
          online: true,
          busy: true, // Keep the periodic discovery tick outside this deterministic bridge fixture.
          backends: ["Herdr TUI", "Herdr Core", "Tmux"],
          items: [],
          socket: "/tmp/mock",
          usageSource: "Tmux",
        };
        window.fake = {
          toolchain: "v22.1.0\nnpm",
          installed: {
            version: "0.12.0",
            plugin_id: "heeler",
            name: "heeler",
            plugin_root: "/test",
            manifest_path: "/test/herdr-plugin.toml",
            enabled: false,
            source: { kind: "github", owner: "ZingerLittleBee", repo: "Heeler" },
          },
          mutations: [],
          fail: false,
        };
        window.Android = {
          call(id, op, json) {
            const { cmd, method } = JSON.parse(json);
            let result, error;
            if (method === "plugin.list") result = { plugins: [fake.installed, fake.legacy].filter(Boolean) };
            else if (method === "plugin.log.list")
              result = {
                logs: [
                  {
                    plugin_id: "heeler",
                    log_id: "pair-1",
                    status: "failed",
                    exit_code: 1,
                    stderr: JSON.stringify({
                      error: { code: "plugin_pane_open_failed", message: "no active workspace" },
                    }),
                  },
                ],
              };
            else if (method === "plugin.enable") {
              fake.mutations.push("enabled");
              fake.installed.enabled = true;
              result = {};
            } else if (cmd?.includes("command -v npm"))
              result = fake.toolchain + '\nmissing\nready\n{"version":"0.5.23"}';
            else if (cmd?.includes("sidebar.json"))
              result = JSON.stringify({
                v: 1,
                sidebar: {
                  agents: {
                    rows: [
                      [{ token: "workspace", dim: true, bold: false, fg: "#F00" }, { token: "agent" }],
                      [{ token: "state_text" }, { token: "$custom" }, { token: "tab" }],
                      [{ token: "terminal_title" }],
                    ],
                    row_gap: 99,
                    rows_by_agent: { codex: [] },
                  },
                },
                diagnostics: fake.diagnostics || [],
              });
            else if (cmd?.includes("plugin uninstall herdr-mobile.pairing")) {
              fake.mutations.push("cleanup");
              fake.legacy = null;
              result = "";
            } else if (cmd?.includes("plugin install")) {
              fake.mutations.push("install");
              fake.installed.version = "0.13.0";
              result = "";
            } else if (cmd?.includes("invoke heeler.pair")) {
              fake.mutations.push("pair");
              result = JSON.stringify({
                result: { log: { plugin_id: "heeler", log_id: "pair-1", status: "running" } },
              });
            } else error = "unexpected mock command";
            setTimeout(() => reply(id, result, error), 5);
          },
        };
        hosts = [host];
        go(4);
        hostInfo(host);
      });
      await click("电脑端插件");
      await p.getByText("启用插件", { exact: true }).waitFor();
      assert.equal(await p.getByText(/更新|建议版本/).count(), 0);
      await shot("01-plugin-disabled");
      await click("启用插件");
      await shot("02-confirm-enable");
      await click("取消");
      assert.deepEqual(await p.evaluate(() => fake.mutations), []);
      await p.evaluate(() => pluginSheet(hosts[0]));
      await click("启用插件");
      await click("在主机上执行");
      await p.getByText("0.12.0 · 已启用", { exact: true }).waitFor();
      assert.deepEqual(await p.evaluate(() => fake.mutations), ["enabled"]);
      await shot("03-plugin-enabled");
      await click("在电脑上显示配对码");
      await click("在主机上执行");
      await p.getByText("命令未确认完成", { exact: true }).waitFor();
      await p.getByText(/plugin_pane_open_failed/).waitFor();
      await shot("04-no-retry");
      assert.deepEqual(await p.evaluate(() => fake.mutations), ["enabled", "pair"]);
      await p.evaluate(() => { delete fake.installed.enabled; });
      await click("重新检查");
      await p.getByText(/无法确认插件状态/).waitFor();
      assert.equal(await p.getByRole("button", { name: "在电脑上显示配对码", exact: true }).count(), 0);
      assert.equal(await p.getByText(/0\.13\.0 · 已启用/).count(), 0);
      await p.evaluate(() => {
        fake.installed = null;
        fake.toolchain = "-\nno-npm";
      });
      await click("重新检查");
      await p.getByText(/安装需要在 SSH/).waitFor();
      assert.equal(await p.getByRole("button", { name: "安装插件", exact: true }).count(), 0);
      await shot("05-node-missing");
      await p.evaluate(() => {
        fake.toolchain = "v22.1.0\nnpm";
      });
      await click("重新检查");
      await p.getByRole("button", { name: "安装插件", exact: true }).waitFor();
      await p.getByText("0.13.0 · 已测试", { exact: true }).waitFor();
      await click("安装插件");
      await p.getByText(/--ref 49e6c76c5808ba403fff4ec13764d32ce5284c91 --yes/).waitFor();
      await click("取消");
      await p.evaluate(() => { dismiss(); hostInfo(hosts[0]); });
      await p.getByText("未安装 · 可安装已测试的 0.13.0", { exact: true }).waitFor();
      await p.evaluate(() => pluginSheet(hosts[0]));
      await p.getByRole("button", { name: "安装插件", exact: true }).waitFor();
      await shot("06-node-recovered");
      await p.evaluate(() => {
        fake.installed = { plugin_id: "heeler", name: "heeler", version: "0.13.0", enabled: true,
          plugin_root: "/test", manifest_path: "/test/herdr-plugin.toml", source: { kind: "local" } };
        fake.legacy = { plugin_id: "herdr-mobile.pairing", name: "Pairing", version: "0.3.0", enabled: true,
          plugin_root: "/legacy", manifest_path: "/legacy/herdr-plugin.toml" };
      });
      await click("重新检查");
      await p.getByText(/重复发送通知/).waitFor();
      await shot("07-duplicate");
      await click("移除旧版插件");
      await p.getByText(/plugin uninstall herdr-mobile.pairing/).waitFor();
      await shot("08-confirm-cleanup");
      await click("在主机上执行");
      await p.getByText("从插件同步列表字段", { exact: true }).waitFor();
      assert.deepEqual(await p.evaluate(() => fake.mutations), ["enabled", "pair", "cleanup"]);
      await p.evaluate(() => {
        const h = hosts[0];
        h.items = fromSnapshot(h, {
          workspaces: [{ workspace_id: "w", label: "Project" }],
          tabs: [{ tab_id: "t", workspace_id: "w", label: "Build" }],
          agents: [{ pane_id: "a", agent: "codex", display_agent: "Review", terminal_title: "Hidden",
            cwd: "/home/test/Directory", agent_status: "blocked", tokens: { custom: "<b>main</b>" } }],
          panes: [{ pane_id: "a", workspace_id: "w", tab_id: "t" }],
        });
        h.items[0].diff = [3, 5];
      });
      await click("从插件同步列表字段");
      await p.getByText("同步后", { exact: false }).waitFor();
      assert.equal(await p.locator(".sidebarSample .agentHead b").innerText(), "Project · Review");
      assert.equal(await p.locator(".sidebarSample .agentDetail small").innerText(), "<b>main</b> · Build");
      assert.equal(await p.locator(".sidebarSample .agentDetail b").count(), 0);
      await shot("09-sidebar-preview");
      await click("取消");
      assert.equal(await p.evaluate(() => localStorage.getItem(fieldKey(hosts[0]))), null);
      await p.evaluate(() => {
        localStorage[fieldKey(hosts[0])] = JSON.stringify(["diff", "cwd", "backend"]);
        editAgentFields(hosts[0]);
      });
      await click("从 Heeler 插件导入");
      await click("应用到此主机");
      await p.getByText("已同步列表字段", { exact: true }).waitFor();
      assert.equal(await p.getByRole("switch", { name: "Agent 名称" }).getAttribute("aria-checked"), "true");
      assert.deepEqual(await p.evaluate(() => agentFields(hosts[0])), [
        "diff", "group", "cwd", "kind", "backend", "$custom", "tab",
      ]);
      await p.evaluate(() => {
        fake.diagnostics = ["parse_error"];
        return pluginSheet(hosts[0]);
      });
      await click("从插件同步列表字段");
      await p.getByText(/检查 config.toml/).waitFor();
      await shot("10-sidebar-error");
      assert.equal(await p.getByRole("button", { name: "应用到此主机" }).count(), 0);
      assert.deepEqual(await p.evaluate(() => agentFields(hosts[0])), [
        "diff", "group", "cwd", "kind", "backend", "$custom", "tab",
      ]);
      await p.evaluate(() => {
        fake.diagnostics = [];
        go(0);
      });
      const row = p.locator("#rows .row");
      assert.equal(await row.locator(".agentHead b").innerText(), "Project · Review");
      assert.equal(await row.locator(".agentHead .sub").count(), 0);
      assert.deepEqual(await row.locator(".agentDetail small").allInnerTexts(), [
        "<b>main</b> · Build", "Directory · tui",
      ]);
      assert.equal(await row.locator(".agentDetail .sub").innerText(), "+3 −5");
      assert.equal(await row.locator(".sidebarDim").innerText(), "Project");
      assert.equal(await row.evaluate(el => getComputedStyle(el).marginBottom), "24px");
      assert.ok(await p.evaluate(() => main.scrollWidth <= main.clientWidth));
      assert.doesNotMatch(await p.evaluate(() => localStorage[fieldKey(hosts[0])]), /main|Directory|Review/);
      await p.screenshot({ animations: "disabled", path: path.join(dir, "11-sidebar-list.png") });
      await p.evaluate(() => { query = "main"; agents(); });
      assert.equal(await row.count(), 1);
      await p.evaluate(() => { compact = true; agents(); });
      assert.equal(await row.locator(".agentDetail").count(), 0);
      assert.equal(await row.locator(".agentHead .sub").innerText(), "+3 −5");
      await p.evaluate(() => { compact = false; query = ""; editAgentFields(hosts[0]); });
      await click("从 Heeler 插件导入");
      await p.getByText("字段已一致。").waitFor();
      await click("取消");
      await p.getByRole("switch", { name: "$custom" }).click();
      await p.evaluate(() => go(0));
      assert.equal(await row.locator(".agentDetail small").first().innerText(), "Build");
      await p.evaluate(() => editAgentFields(hosts[0]));
      await click("从 Heeler 插件导入");
      await p.getByText("同步后", { exact: false }).waitFor();
      await p.evaluate(() => { localStorage[fieldKey(hosts[0])] = '["host"]'; });
      await click("应用到此主机");
      await p.getByText("字段已改变，请重新同步").waitFor();
      assert.deepEqual(await p.evaluate(() => agentFields(hosts[0])), ["host"]);
      await click("取消");
      await p.evaluate(() => {
        const reading = syncPluginFields(hosts[0]);
        dismiss();
        return reading;
      });
      assert.equal(await p.locator(".sheet").count(), 0);
      assert.deepEqual(await p.evaluate(() => agentFields(hosts[0])), ["host"]);
      assert.deepEqual(errors, []);
      console.log(
        "PASS " +
          width +
          "x" +
          height +
          " · Plugin status, cancel, confirmed update, async pair failure, no retry, Node recovery, legacy cleanup and sidebar preview/cancel/apply/error, list/search, compact, stale reads; 11 Chromium screenshots",
      );
      await p.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
