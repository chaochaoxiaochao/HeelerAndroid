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
            if (method === "plugin.list") result = { plugins: fake.installed ? [fake.installed] : [] };
            else if (method === "plugin.enable") {
              fake.mutations.push("enabled");
              fake.installed.enabled = true;
              result = {};
            } else if (cmd?.includes("command -v npm"))
              result = fake.toolchain + '\nmissing\nready\n{"version":"0.5.23"}';
            else if (cmd?.includes("plugin install")) {
              fake.mutations.push("install");
              fake.installed.version = "0.13.0";
              result = "";
            } else if (cmd?.includes("invoke heeler.pair")) {
              fake.mutations.push("pair");
              error = "主机连接已中断";
            } else error = "unexpected mock command";
            setTimeout(() => reply(id, result, error), 5);
          },
        };
        hosts = [host];
        go(4);
        hostInfo(host);
      });
      await click("电脑端插件");
      await p.getByText("更新并启用插件", { exact: true }).waitFor();
      await shot("01-plugin-disabled");
      await click("更新并启用插件");
      await shot("02-confirm-update");
      await click("取消");
      assert.deepEqual(await p.evaluate(() => fake.mutations), []);
      await p.evaluate(() => pluginSheet(hosts[0]));
      await click("更新并启用插件");
      await click("在主机上执行");
      await p.getByText("0.13.0 · 已启用", { exact: true }).waitFor();
      assert.deepEqual(await p.evaluate(() => fake.mutations), ["install", "enabled"]);
      await shot("03-plugin-enabled");
      await click("在电脑上显示配对码");
      await click("在主机上执行");
      await p.getByText("命令未确认完成", { exact: true }).waitFor();
      await shot("04-no-retry");
      assert.deepEqual(await p.evaluate(() => fake.mutations), ["install", "enabled", "pair"]);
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
      await shot("06-node-recovered");
      assert.deepEqual(errors, []);
      console.log(
        "PASS " +
          width +
          "x" +
          height +
          " · Plugin status, cancel, confirmed update, pair failure, no retry, Node recovery; 6 Chromium screenshots",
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
