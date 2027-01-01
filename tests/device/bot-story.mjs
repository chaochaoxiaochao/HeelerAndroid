// What the scripted bot and agents say and do on the phone. The words are the ones a user would see.
import { fileURLToPath } from "node:url";
const picture = fileURLToPath(new URL("pelican.gif", import.meta.url));
export const START = "给 Heeler 加深色模式，pi-toolkit 的 CI 红了也查下，再把鹈鹕骑车做成动图";
export const story = {
  bot: {
    [START]: [
      { tool: "task_dispatch", args: { title: "深色模式", name: "dark-mode", project: "HeelerAndroid", goal: "给 App 加深色模式，设置里要有开关。" } },
      { tool: "task_dispatch", args: { title: "CI 为什么红", name: "why-ci", project: "pi-toolkit", readonly: true, goal: "查清 CI 为什么失败，只查不改。" } },
      { tool: "task_dispatch", args: { title: "鹈鹕动图", name: "pelican", goal: "把鹈鹕骑车做成能循环的动图，竖着看。" } },
    ],
    "背景再深一点": [{ tool: "task_reply", task: "深色模式", args: { text: "背景再深一点" } }],
    "帮我做个番茄钟": [{ tool: "task_dispatch", args: { title: "番茄钟", name: "tomato", goal: "做一个番茄钟网页，竖着看。" } }],
    "给妈妈做张贺卡": [{ tool: "task_dispatch", args: { title: "生日贺卡", name: "card", goal: "做一张电子生日贺卡，竖着看。" } }],
    "停一下": [{ tool: "task_stop", task: "深色模式", args: { quote: "停一下" } }],
    "合入": ["合入要你点卡片上的按钮，打字不算。"],
    "以后 Heeler 的按钮都用圆角": [{ tool: "remember", args: { text: "按钮都用圆角", project: "HeelerAndroid" } }],
    "每天 9:00 看一下 CI，红了告诉我": [{ tool: "schedule_set", args: { title: "看 CI", when: "每天 9:00", project: "pi-toolkit", script: "git log -1 --format=%h >/dev/null", prompt: "告诉用户 CI 红了" } }],
    "在吗": ["在。"],
  },
  agents: {
    深色模式: {
      say: "开始了，先看有哪些页面要改。", steps: ["找页面", "改颜色", "测试"], work: 'echo ":root{--bg:#0d1117}" >> dark.css; echo "row(深色模式)" >> settings.js; git add -A; git commit -qm "feat: dark mode"',
      ask: { question: "默认跟随系统，还是默认浅色？", reason: "12 个页面改好了 7 个。接下来写开关，要先知道默认值。", options: [{ label: "跟随系统", detail: "手机切深色，App 跟着变" }, { label: "默认浅色", detail: "现在的用户看不出变化，要自己去开" }], recommended: "跟随系统" },
      report: { headline: "深色模式做好了", summary: "切换时不会闪一下白屏。", points: ["12 个页面支持深色", "设置里多了一个开关"] },
    },
    "CI 为什么红": {
      say: "在看日志，只看不改。", steps: ["看日志", "找原因", "给结论"], work: "git log -1 --format=%h",
      ask: { question: "能重跑一次 CI 吗？", reason: "日志像是时区问题，但只红过一次。重跑能确认是不是必现。", options: [{ label: "跑这一次", detail: "约 4 分钟，不改代码" }, { label: "先别跑", detail: "直接按时区问题下结论" }], recommended: "跑这一次" },
      report: { headline: "找到了：测试写死了年份", summary: "跨年那天就会失败，和代码改动无关。\n\n```mermaid\nsequenceDiagram\n  participant T as 测试\n  participant C as 代码\n  participant K as 系统时钟\n  T->>C: 取今年\n  C->>K: 现在几点\n  K-->>C: 2027\n  C-->>T: 2027\n  Note over T: 写死了 2026，不相等\n```", code: { file: "tests/when.test.mjs:42", text: "- assert.equal(year, 2026)\n+ assert.equal(year, now.getUTCFullYear())" }, next: "修一下 CI 的测试" },
    },
    鹈鹕动图: {
      say: "接着上次的原画做。", steps: ["画", "合成", "交付"], work: `cp ${picture} 鹈鹕骑车.gif`,
      ask: { question: "要动图还是视频？", reason: "你说过想加海浪声，可动图放不了声音。", options: [{ label: "就要动图", detail: "没有声音，微信里能直接发" }, { label: "改成视频", detail: "有声音，文件大约 3 MB" }], recommended: "就要动图" },
      report: { headline: "动图做好了", summary: "踏板、车轮和身体会动，两秒循环。", files: ["鹈鹕骑车.gif"] },
    },
    生日贺卡: { say: "开始了。", steps: ["画", "交付"], work: "echo '<h1>生日快乐</h1>' > card.html", report: { headline: "贺卡做好了", summary: "点开就有动画。", files: ["card.html"] } },
    番茄钟: { say: "开始了。", steps: ["画界面", "写计时", "交付"], work: "echo '<h1>25:00</h1>' > index.html", report: { headline: "番茄钟做好了", summary: "点一下就开始。", files: ["index.html"] } },
  },
};
