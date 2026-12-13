# OpenCode 工具权限回归

[opencode.cjs](opencode.cjs) 在 Chromium 的移动视口中加载 Android 生产页面。Playwright 点开“等待回应”，检查文件名和可用操作，再点“仅允许这一次”或“拒绝”。本机桥将页面生成的清单、读屏、核对和按键命令交给独立的 tmux，前台运行官方 OpenCode TUI。

## 2.5.1 原生状态

每例使用新的 HOME、工作区、数据库、tmux 套接字和回环端口。OpenCode 以 `--standalone` 运行，只启用指向 127.0.0.1 的模拟模型，不传 API 密钥。模型发出固定的 read 或 write 调用，只涉及临时工作区里的 demo.txt。

测试使用 [Heeler f9e3833](https://github.com/ZingerLittleBee/Heeler/tree/f9e383386fcfe94de1288caad96f97a770f0655e) 的两个组件，保持上游文件原样。

- 临时 `~/.config/opencode/cli.json` 加载 [TUI 插件](https://github.com/ZingerLittleBee/Heeler/blob/f9e383386fcfe94de1288caad96f97a770f0655e/plugin/helper/extensions/opencode/tui.js)。插件向 tmux 窗格写入 `@heeler-session`，测试核对前台进程号和 SQLite 中工具调用的会话 ID。
- [tmux 读取器](https://github.com/ZingerLittleBee/Heeler/blob/f9e383386fcfe94de1288caad96f97a770f0655e/plugin/helper/tmux/pipe-reader.js) 将 OpenCode 的 OSC 7501 报告写入 `@heeler-status`。测试等到 `blocked` 和 `kind=permission` 才展示页面，操作完成后核对 `idle`、轮次 1 和阻塞计数 1。没有手工写入状态。

| 用例 | 断言 |
| --- | --- |
| 读取，仅允许一次，100 列 | 一次 Enter，工具完成，本地模型收到样本文本 |
| 读取，拒绝，132 列 | 一次 Escape，工具明确记录用户拒绝，模型未收到样本文本 |
| 写入，仅允许一次，100 列 | 一次 Enter，工具完成，文件内容与预期逐字节一致 |
| 写入，拒绝，132 列 | 一次 Escape，工具明确记录用户拒绝，文件不存在 |
| 读取，发送前焦点变化，100 列 | 页面复核后，测试从另一个 tmux 客户端按右键把焦点移到 Always allow。菜单文字未变，发送前的终端校验拦住 Enter，权限仍待确认 |

五项均使用真实权限请求。四项完成的调用还核对 SQLite 中没有新增持久权限。OpenCode 将拒绝记录为 `error`，只有明确写出用户拒绝的错误才算通过。本文的默认五项测试以本地执行桥代替 SSH，未覆盖 Android WebView、真机、远程 SSH 或在线模型。另有供设备工作流使用的 `--android-ci` 模式，等待外部 Android 测试操作两个写入请求，其结果需单独统计。

## 复现

Linux x86_64，Node.js 24、项目锁定的 Playwright、Chromium、tmux 3.5a，系统有 Bash、ps、awk、sed 和 sha256sum。运行时需要允许回环连接、Unix 套接字和 PTY。使用短的临时路径，确保 132 列侧栏完整显示工作区。以下命令在项目根目录运行，依赖安装阶段需要访问 npm。

```bash
npm ci --ignore-scripts
tools=$(mktemp -d)
npm install --prefix "$tools" --ignore-scripts --omit=optional --no-audit --no-fund \
  @opencode/cli@2.5.1 @opencode/cli-linux-x64@2.5.1
export HEELER_IOS=/absolute/path/to/Heeler
export OPENCODE_BIN="$tools/node_modules/@opencode/cli-linux-x64/bin/opencode"
export CHROMIUM=/usr/bin/chromium
export OPENCODE_QA="$tools/report"
TMPDIR=/tmp node tests/functional/opencode.cjs
```

`HEELER_IOS` 指向上述 Heeler 提交的本地检出目录。2.5.1 Linux 二进制 SHA-256 为 `68a16c6e3c1ee6d1872bfdc8d5f42aeedfed863cfff3fc4a69e895678d9e025b`。备好依赖后可以离线运行。设置 `OPENCODE_QA` 会保留菜单截图、前后 ANSI 读屏、宿主状态和已结束调用的工具记录。测试退出时清理每例的临时工作区和 tmux 服务。

## 1.19.6 菜单对照

旧版没有 2.1 起提供的 OSC 7501 上报。该分支在真实权限菜单出现后代设 `@heeler-status`，只验证旧版页面操作、按键与执行结果。其 SQLite 表为 `part`，2.5.1 使用 `session_part`。

```bash
npm install --prefix "$tools/legacy" --ignore-scripts --omit=optional --no-audit --no-fund \
  opencode-ai@1.19.6 opencode-linux-x64@1.19.6
export OPENCODE_BIN="$tools/legacy/node_modules/opencode-linux-x64/bin/opencode"
OPENCODE_QA="$tools/report-legacy" TMPDIR=/tmp node tests/functional/opencode.cjs
```

1.19.6 Linux 二进制 SHA-256 为 `aab0a58cd7fc5a1f17495b76c08e79989d331653d8b63156aca2f6e9e36d1173`。

[Android 设备流程](../device/remote.md)使用 2.5.1 和 100 列终端，由手机端经 SSH 操作读写的单次允许与拒绝。焦点变化的拦截仍通过移动视口 Chromium 测试。
