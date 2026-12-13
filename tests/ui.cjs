const { chromium } = require("playwright");
const path = require("path");
const assert = require("node:assert");
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const p = await b.newPage({ viewport: { width: 390, height: 800 } });
    p.setDefaultTimeout(4000);
    const errors = [];
    p.on("pageerror", (err) => {
      errors.push(err.message);
      console.log(err.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text());
    });
    await p.route("https://heeler.invalid/*", (r) =>
      r.fulfill({ path: path.resolve("assets", path.basename(r.request().url())) }),
    );
    await p.goto("https://heeler.invalid/index.html");
    const shot = async (name) => {
      await p.waitForTimeout(250);
      await p.screenshot({ path: "/tmp/" + name + ".png" });
    };
    const tap = async (s) => p.locator(s).first().click();
    const named = async (name) => p.getByRole("button", { name, exact: true }).first().click();
    await shot("welcome");
    await named("试用演示");
    await shot("agents");
    await named("切换列表");
    await named("搜索 Agent");
    await p.fill("#query", "Auth");
    assert.equal(await p.locator("#rows button.row").count(), 1);
    await p.fill("#query", "");
    await tap("#rows button.row");
    await named("对话");
    await shot("chat");
    await p.fill("#draft", "你好");
    await named("发送");
    assert((await p.locator("#screen").innerText()).includes("你好"));
    await named("实时终端");
    await shot("term");
    await named("更多");
    await tap('button:has-text("更改与历史")');
    await shot("git");
    await tap('button:has-text("retry.js")');
    await named("关闭");
    await named("返回");
    await named("设置");
    await named("外观");
    await named("返回");
    await tap(".sRoot [aria-label=GitHub]");
    await named("返回");
    for (let [i, n] of ["agents", "sessions", "github", "usage", "hosts"].entries()) {
      await tap("nav button:nth-child(" + (i + 1) + ")");
      await shot(n);
      if (i === 3) {
        await named("Tokens");
        await named("7 天");
        await named("详情");
        await named("关闭");
      }
    }

    await tap("nav button:first-child");
    await named("新建");
    await named("新建 Agent");
    await p.fill("#title", "My project");
    await named("创建");
    await named("返回");
    assert((await p.locator("main").innerText()).includes("My project"));
    await p.setViewportSize({ width: 330, height: 644 });
    await tap("nav button:nth-child(4)");
    await shot("small");
    await named("演示 · 退出");
    await named("手动添加主机");
    await shot("connect");
    await named("关闭");
    await p.addInitScript((usage) => {
      const h = {
        name: "Local",
        user: "tester",
        id: "h",
        addr: "localhost",
        port: 22,
        home: "/home/demo",
        socket: "/home/demo/.config/herdr/herdr.sock",
      };
      const a = {
        pane_id: "%1",
        agent: "claude",
        agent_status: "blocked",
        cwd: "/home/demo/project",
        workspace_id: "work",
        name: "<img src=x onerror=alert(1)>",
      };
      window.Android = {
        call(n, op, body) {
          const { method, cmd, params } = JSON.parse(body);
          let result;
          if (op === "list") result = { hosts: [h], pub: "fixture" };
          else if (op === "connect") result = h;
          else if (op === "exec" && cmd.includes("list-panes"))
            result = "tmux\n%4\tMain\tshell\tzsh\t/tmp\t\t$1\n__HERDR__\n";
          else if (op === "exec" && cmd.includes("usage-query")) result = JSON.stringify(usage);
          else if (op === "exec") result = "";
          else if (method === "session.snapshot")
            result = {
              snapshot: { agents: [a], panes: [a], workspaces: [{ workspace_id: "work", label: "Fixture" }] },
            };
          else if (method === "agent.read") result = { read: { text: "Ready for input" } };
          else if (method === "agent.prompt") {
            window.sent = params;
            result = {};
          } else if (method === "plugin.list")
            result = { plugins: [{ plugin_id: "heeler", enabled: true, plugin_root: "/test" }] };
          setTimeout(() => window.reply(n, result, null), 1);
        },
      };
    }, require("./usage-fixture.cjs"));
    await p.reload();
    await tap("#rows button.row");
    await named("对话");
    await p.getByText("Ready for input", { exact: false }).first().waitFor();
    assert.equal(await p.locator("img").count(), 0);
    await p.fill("#draft", "test message");
    await named("发送");
    await p.waitForFunction(() => window.sent?.text === "test message" && window.sent?.target === "%1");
    await named("返回");
    await tap("nav button:nth-child(2)");
    assert((await p.locator("main").innerText()).includes("shell"));
    await tap("nav button:nth-child(4)");
    await p.locator(".metric").waitFor();
    assert(!(await p.locator(".metric").innerText()).includes("NaN"));
    assert.deepEqual(errors, []);
    console.log("UI checks passed");
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
