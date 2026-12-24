const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const project = path.resolve(__dirname, "../..");
const output = process.env.CHAT_QA || path.resolve(project, "../QA/chat");
fs.mkdirSync(output, { recursive: true });
const root = fs.mkdtempSync(path.join(os.tmpdir(), "chat-repo-"));
const sub = root + "/nested";
fs.mkdirSync(sub);
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
git("init", "-q");
fs.writeFileSync(root + "/tracked file.js", "old\n");
git("add", "--", "tracked file.js");
git("-c", "user.name=QA", "-c", "user.email=test@example.invalid", "commit", "-qm", "base");
fs.writeFileSync(root + "/tracked file.js", "old\nnew\n");
fs.writeFileSync(root + "/new.js", "untracked contents\n");
const results = [];
function ok(name) {
  results.push(name);
  console.log("PASS", name);
}
async function test() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 810 },
      isMobile: true,
      hasTouch: true,
    });
    page.setDefaultTimeout(4200);
    const errors = [];
    page.on("pageerror", (e) => {
      console.error(e);
      errors.push(e.message);
    });
    await page.route("https://heeler.invalid/*", (r) =>
      r.fulfill({ path: path.join(project, "assets", path.basename(r.request().url())) }),
    );
    const goto = () => page.goto("https://heeler.invalid/index.html");
    const tap = async (s) => page.locator(s).first().click();
    const named = async (name) => page.getByRole("button", { name, exact: true }).first().click();
    const shot = async (name) => {
      await page.waitForTimeout(230);
      await page.screenshot({ path: path.join(output, name + ".png") });
    };
    await goto();
    await named("试用演示");
    await tap("#rows button.row");
    await named("对话");
    await named("等待回应");
    await shot("01-blocked");
    await tap('button:has-text("1. 继续")');
    assert.equal(await page.locator("#blocked button").count(), 0);
    ok("Numbered blocked question in demo");
    await tap('button[aria-label="工具"]');
    await tap('button:has-text("Skills")');
    await tap('button:has-text("review")');
    assert.equal(await page.inputValue("#draft"), "/review ");
    await named("实时终端");
    await named("显示键盘");
    await named("终端键盘");
    await shot("02-keyboard");
    for (const [width, height] of [
      [330, 600],
      [780, 375],
      [820, 1024],
      [390, 810],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(100);
      assert(await page.evaluate(() => document.querySelector("#screen").clientHeight > 45));
      assert(
        await page.evaluate(() =>
          [...document.querySelectorAll(".keyline")].every((el) => el.scrollWidth <= el.clientWidth + 1),
        ),
      );
    }
    await named("Fn");
    await named("F12");
    await named("Fn");
    await named("Ctrl");
    await named("c");
    assert.equal(await page.locator(".pressed").count(), 0);
    ok("Keyboard on four mobile layouts, Skills insertion and modifier state");
    await named("终端外观");
    assert.equal(await page.locator("#theme option").count(), 30);
    await page.selectOption("#theme", "Tokyo Night");
    await page.selectOption("#theme-light", "1");
    await shot("03-appearance");
    await named("完成");
    await named("对话");
    assert.equal(await page.inputValue("#draft"), "/review ");
    ok("Terminal palette choices and chat drafts across mode switches");
    await named("更多");
    await tap('button:has-text("重命名")');
    await page.fill("#rename", "Renamed");
    await named("保存");
    assert.equal(await page.innerText(".caption b"), "Renamed");
    await named("更多");
    await tap('button:has-text("关闭远端窗格")');
    await named("取消");
    assert.equal(await page.innerText(".caption b"), "Renamed");
    ok("Rename and cancel-close in demo");
    await named("更改");
    await shot("04-changes");
    await page.addInitScript(
      ({ root, sub, commands }) => {
        window.mutations = [];
        const h = {
          id: "ssh",
          online: true,
          name: "Host",
          home: root,
          addr: "127.0.0.1",
          port: 22,
          user: "tester",
          socket: root + "/herdr.sock",
        };
        const a = {
          pane_id: "p1",
          workspace_id: "w1",
          terminal_id: "t1",
          name: "Agent 1",
          cwd: sub,
          agent_status: "blocked",
          agent: "codex",
        };
        window.snap = { agents: [a], panes: [a], workspaces: [{ workspace_id: "w1", label: "Main" }] };
        window.screenText = "Would you like to run the following command?\n$ swift test\n› 1. Yes, proceed (y)\n  2. No, and tell Codex what to do differently (esc)\nPress enter to confirm or esc to cancel";
        window.Android = {
          call(n, op, raw) {
            const { cmd, method, params, text } = JSON.parse(raw);
            let result;
            if (op === "list") result = { hosts: [h], pub: "" };
            else if (op === "connect") result = h;
            else if (op === "exec") {
              if (cmd.includes("tmux list-panes")) result = "__HERDR__\n";
              else {
                let dir = cmd.startsWith("cd '" + sub + "' &&") ? sub : root;
                if (cmd.includes("rev-parse --show-toplevel")) result = root + "\n";
                else if (cmd.includes("shortstat")) result = "";
                else if (cmd.startsWith("test -f "))
                  result = Object.entries(commands).find(([token]) => cmd.includes(token))?.[1] || "";
                else if (dir !== root || !cmd.startsWith("cd '" + root + "' &&"))
                  throw Error("wrong directory: " + cmd);
                else result = Object.entries(commands).find(([token]) => cmd.includes(token))?.[1] || "";
              }
            } else if (method === "session.snapshot") result = { snapshot: window.snap };
            else if (method === "agent.read") result = { read: { text: window.screenText } };
            else if (method === "agent.focus") result = true;
            else if (op === "input" || (method && method !== "plugin.list")) {
              window.mutations.push({ op, method, params, text });
              result = true;
            }
            setTimeout(() => window.reply(n, result, null), 1);
          },
        };
      },
      {
        root,
        sub,
        commands: {
          "status --porcelain": git("status", "--porcelain=v1", "-z", "--no-renames", "-uall"),
          "branch --show-current": git("branch", "--show-current"),
          "--numstat -z --cached": "",
          "--numstat -z --": git("diff", "--numstat", "-z", "--"),
          "-- 'tracked file.js'": git("diff", "--", "tracked file.js"),
          ["head -c 262144 < '" + root + "/new.js'"]: fs.readFileSync(root + "/new.js", "utf8"),
        },
      },
    );
    await page.reload();
    await tap("#rows button.row");
    await named("对话");
    await named("更改");
    await tap('button:has-text("tracked file.js")');
    assert((await page.innerText(".sheet pre")).includes("+new"));
    await named("返回列表");
    await tap('button:has-text("new.js")');
    assert.equal(await page.innerText(".sheet pre"), "untracked contents\n");
    await named("关闭");
    ok("Nested working folder uses repository root for file diffs and untracked previews");
    await named("等待回应");
    await page.evaluate(() => (window.screenText = "A new question?"));
    await tap('button:has-text("1. Yes")');
    await page.waitForSelector("#toast:not(:empty)");
    assert.equal(await page.evaluate(() => window.mutations.length), 0);
    await named("关闭");
    ok("Stale blocked choice refused");
    await page.evaluate(() => (window.snap.agents = []));
    await page.fill("#draft", "do not run");
    await named("发送");
    await page.waitForFunction(() => document.querySelector("#toast").textContent.includes("会话已结束"));
    assert.equal(await page.inputValue("#draft"), "do not run");
    await named("工具");
    await tap('button:has-text("控制键")');
    await tap('button:has-text("Enter")');
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => window.mutations.length), 0);
    ok("Stale pane after agent exits refuses prompt and control key, draft retained");
    await named("关闭");
    await page.evaluate(() => {
      const replaced = { ...window.snap.panes[0], terminal_id: "t2" };
      window.snap.panes = [replaced];
      window.snap.agents = [replaced];
    });
    await named("发送");
    await page.waitForTimeout(80);
    assert.equal(await page.evaluate(() => window.mutations.length), 0);
    // In-pane /new changes agent_session on the same live terminal_id: must keep sending.
    await page.evaluate(() => {
      const sameTerm = { ...window.snap.panes[0], terminal_id: "t1", agent_session: { kind: "id", value: "new-session" } };
      window.snap.panes = [sameTerm];
      window.snap.agents = [sameTerm];
    });
    await page.fill("#draft", "ok");
    await named("发送");
    await page.waitForFunction(() => window.mutations.length === 1);
    assert.deepEqual(await page.evaluate(() => window.mutations[0].params), { target: "p1", text: "ok" });
    ok("Replaced terminal refused, in-pane /new session change accepted");
    await named("实时终端");
    await named("显示键盘");
    await named("终端键盘");
    await named("Ctrl");
    await named("c");
    await named("Fn");
    await named("F2");
    await page.waitForFunction(() => window.mutations.length === 3);
    assert.deepEqual(await page.evaluate(() => window.mutations.slice(1).map((x) => x.text)), [
      "\x03",
      "\x1bOQ",
    ]);
    ok("PTY bridge emits Ctrl+C and F2");
    await named("显示系统键盘");
    await page.keyboard.type("A");
    await page.waitForFunction(() => window.mutations.some((m) => m.text === "A"));
    await named("更多按键");
    await named("先编辑再发送");
    await page.fill("#termText", "第一行\n第二行");
    await page.dispatchEvent("#termText", "compositionstart");
    assert(await page.locator(".sheet .primary").isDisabled());
    await page.dispatchEvent("#termText", "compositionend");
    await named("保留草稿，直接输入");
    await named("更多按键");
    await named("先编辑再发送");
    assert.equal(await page.inputValue("#termText"), "第一行\n第二行");
    assert.equal(await page.evaluate(() => window.mutations.length), 4);
    assert.ok(await page.locator(".confirmEdit").isEnabled());
    await shot("05-draft");
    await page.evaluate(() => {
      let b = document.querySelector(".sheet .primary");
      b.click();
      b.click();
    });
    await page.waitForFunction(() => window.mutations.length === 5);
    assert.equal(await page.evaluate(() => window.mutations.at(-1).params.text), "第一行\n第二行");
    await named("更多按键");
    await named("先编辑再发送");
    assert.equal(await page.inputValue("#termText"), "");
    await named("关闭");
    ok("Direct input and multiline Chinese draft, IME guard, duplicate send prevention");
    await page.evaluate(() => {
      const p = {
        name: "shell",
        key: "shell",
        agent: false,
        backend: "ssh",
        host: current.host,
        cwd: "/tmp",
      };
      openPane(p);
    });
    await named("更多按键");
    await named("先编辑再发送");
    await page.fill("#termText", "第一行\n第二行");
    await page.uncheck("#append-return");
    await named("发送到终端");
    await page.waitForFunction(() => window.mutations.length === 6);
    assert.equal(await page.evaluate(() => window.mutations.at(-1).text), "第一行\r第二行");
    await named("更多按键");
    await named("先编辑再发送");
    await page.fill("#termText", "printf hello");
    await named("发送到终端");
    await page.waitForFunction(() => window.mutations.length === 7);
    assert.equal(await page.evaluate(() => window.mutations.at(-1).text), "printf hello\r");
    ok("Shell staging sends a single PTY write, with and without trailing Return");
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(output, "checks.json"), JSON.stringify({ results, errors }, null, 2));
  } finally {
    await browser.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
