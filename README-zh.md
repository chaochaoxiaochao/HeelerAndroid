<div align="center">

<img src="assets/logo.png" width="96" alt="Heeler Android logo" />

# Heeler Android

**运行在自己电脑上的编程 Agent 移动端控制台（Android 非官方移植版）**

通过 SSH 直连你电脑上的 [Herdr TUI](https://herdr.dev/tui/)、[Herdr Core / 桌面端](https://herdr.dev/core/)、tmux 或普通 Shell，随时在手机上查看 Claude Code、Codex、Pi 等 Agent 进度、实时操作终端、查看 Git 差异与 Token 用量。

[![iOS 原版: ZingerLittleBee/Heeler](https://img.shields.io/badge/iOS%20原版-ZingerLittleBee%2FHeeler-000000?style=flat-square&logo=apple&logoColor=white)](https://github.com/ZingerLittleBee/Heeler)
[![Latest Release](https://img.shields.io/github/v/release/chaochaoxiaochao/HeelerAndroid?style=flat-square&label=Release)](https://github.com/chaochaoxiaochao/HeelerAndroid/releases/latest)
[![Android](https://img.shields.io/badge/Android-9%2B%20(API%2028--35)-3DDC84?style=flat-square&logo=android&logoColor=white)](#下载与构建)
[![Android CI](https://img.shields.io/github/actions/workflow/status/chaochaoxiaochao/HeelerAndroid/android.yml?branch=main&label=Android%20CI&style=flat-square)](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/workflows/android.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-6F42C1?style=flat-square)](LICENSE)

[English](./README.md) | 简体中文

[动态演示](#动态演示) · [界面截图](#界面截图) · [Bot](#bot) · [核心功能](#核心功能) · [快速开始](#快速开始) · [下载与构建](#下载与构建) · [致谢与 iOS 原版](#致谢与-ios-原版) · [开源协议](#开源协议)

</div>

---

> **声明**：本项目是面向 Android 的独立非官方移植版，对照上游 iOS 原版 **[ZingerLittleBee/Heeler](https://github.com/ZingerLittleBee/Heeler)**（当前基线提交 [`f9e3833`](https://github.com/ZingerLittleBee/Heeler/tree/f9e383386fcfe94de1288caad96f97a770f0655e)）持续推进功能与交互对齐。界面为简体中文，要求 Android 9（API 28）及以上、Android System WebView 92+（建议保持最新版），目标 API 35。

## 动态演示

<div align="center">

<img src="docs/images/demo.gif" width="280" alt="Heeler Android 动态演示：Agent 列表、实时终端、输入框发送、对话模式、Git 差异与用量统计" />

<sub>演示模式实录：Agent 列表 → 实时终端 → 内嵌输入框发送 → 对话模式 → Git 更改与差异 → 用量统计</sub>

</div>

## 界面截图

| Agent 列表 | 对话模式 | 实时终端 |
| :---: | :---: | :---: |
| <img src="docs/images/agents.png" width="240" alt="Agent 列表：多主机状态环、工作区与代码增删统计" /> | <img src="docs/images/chat.png" width="240" alt="对话模式：消息渲染、代码块、文件引用与等待回应审批条" /> | <img src="docs/images/live-terminal.png" width="240" alt="实时终端：直输模式、快捷键条、底部会话切换与右侧浮窗" /> |

<details>
<summary>查看更多截图（终端全键盘、Git 差异、用量统计、终端分组、主机管理、列表字段自定义）</summary>

| 终端全键盘 | Git 更改与差异 | 用量与限额 |
| :---: | :---: | :---: |
| <img src="docs/images/keyboard.png" width="240" alt="终端全键盘：六排按键、修饰键与工具面板" /> | <img src="docs/images/changes.png" width="240" alt="Git 更改与历史：暂存、未暂存与未跟踪文件列表" /> | <img src="docs/images/usage.png" width="240" alt="用量统计：预估 API 费用、周限额与每日趋势图" /> |

| 终端分组 | 主机管理 | Agent 列表字段（对齐 iOS） |
| :---: | :---: | :---: |
| <img src="docs/images/terminals.png" width="240" alt="终端页：按工作区或主机分组管理 Shell 终端" /> | <img src="docs/images/hosts.png" width="240" alt="主机页：SSH 主机状态、延迟与已发现后端服务" /> | <img src="docs/images/settings-fields.png" width="240" alt="Agent 列表字段编辑器：实时预览与三行左右胶囊自定义" /> |

</details>

## Bot

Heeler Android 是 **[Pi Bot](https://github.com/chaochaoxiaochao/pi-toolkit/blob/main/packages/pi-bot/README.zh-CN.md)** 的手机端，直接用已有的 SSH 连接，不用单独添加主机，也不用对外开端口。你只跟一个 Bot 说话，它把每件事分给电脑上的一个 Agent。

| 聊天 | 带上下文的提问 | 手上的事 |
| :---: | :---: | :---: |
| <img src="docs/images/bot-chat.png" width="240" alt="Bot 聊天页：一句话分成三件事，各有进度和用时" /> | <img src="docs/images/bot-asks.png" width="240" alt="提问卡：写明为什么问、每个选项会怎样" /> | <img src="docs/images/bot-work.png" width="240" alt="手上的事：每件的步骤和进终端的按钮" /> |

- **一键安装和更新**：主机上有 Pi 和 Herdr、还没有 Bot 时，点 **安装 Bot** 就行。App 和 Bot 版本对不上时，会告诉你该更新哪一边。
- **你的话算在哪件事里**：每句话下面写着归到哪件、是接着做还是新的事，点 **改** 就能换。只说“停”、没说停哪件时，什么都不停，先问你。
- **卡片**：Agent 直接问你，写明原因和后果，答完还看得到、还能改。结果卡直接显示结论、图片或改动。合入和推送各点一次。
- **任务**：看步骤、帮手和用时；直接跟它的 Agent 说话，进它的实时 Herdr 终端，或换一段新会话。做完后终端留着能看，接着改也用同一段会话。
- **项目、定时、性格**：项目页有做过的事、`AGENTS.md` 里的规矩，和只在这个项目用的记忆。点顶上的 **Bot** 看说话方式、记住的事、上下文和文件。
- **断网**：没确认送达的话留在手机上，关掉 App 也在，不会送两次。
- **独立预览**：网页、图片和文本在单独的 `WebView` 里打开，碰不到 `Android` 接口。
- **锁屏与超级岛**：开启主机推送后，等你处理、做完和没做完都会提醒。超级岛显示 Bot 做到第几步，没事做时不占用。你自己终端里的 Agent 只弹提醒，开关单独设置。

## 核心功能

- **多主机 Agent 控制台**：在一个列表中汇总多台电脑上的编程 Agent（Claude Code、Codex、Pi、Gemini、OpenCode、Grok、OMP、Devin、Droid、Agy 等），按「等待回应 / 运行中 / 已完成 / 空闲」状态环排序；支持置顶 Agent 与工作区、左滑关闭窗格、主机/状态多选筛选，以及按主机独立配置的 **3 行左右字段编辑器**。同一个 Herdr 工作区的 Agent 可以一起展开、收起。
- **Bot 控制台**：[Pi Bot](https://github.com/chaochaoxiaochao/pi-toolkit/blob/main/packages/pi-bot/README.zh-CN.md) 的手机端，用同一条 SSH 连接，见上方 [Bot](#bot)。
- **自己更新**：在 **设置 → 检查更新** 查 GitHub 上有没有新版并安装。手机先自己下载，不行再由连着的电脑下载。
- **实时终端与双输入模式**：
  - 基于 xterm.js 6.0.0（含中文 IME 快速提交补丁），支持 **直接输入**、**内嵌输入框（先写后发）** 与 **六排终端全键盘**，以及 30 套深/浅配色、JetBrains Mono / IBM Plex Mono 字体和双指缩放。
  - 支持触控上下滑动与惯性滚动、长按划词复制、右侧消息跳转浮窗（可长按拖动停靠），以及打开已完成 Agent 时通过 `agent.focus` 同步清除 Herdr 的 `done` 标记。
- **原生对话与附件上传**：按明确会话标识读取 Claude Code、Codex、Pi（含分支追踪与目录信任确认）对话记录，支持折叠中间步骤与工具调用、文件只读预览、审批快捷确认；输入框支持 **拍照、Android 系统照片选择器、文件上传（SFTP，最大 64 MiB）** 及高清预览，也支持 `/skills` 命令补全、常用短语和语音输入。
- **开发工具与用量**：内置 Git 更改/提交历史/统一与并排 Diff、工作树查看与创建、只读文件浏览器、localhost 静态端口预览、可选 GitHub 标签（基于 `gh`），以及多主机 30 天 Token 用量、预估费用、周限额与 **Android 桌面小组件**。
- **SSH 直连与断线恢复**：仅通过 SSH 直连你自己的主机，不经过第三方中转；支持 Ed25519 设备密钥、密码、键盘交互式二次验证、跳板机与 v1–v3 二维码配对。支持自动退避重连、断线自动接回原终端、按系统返回键退到后台不断开 SSH，以及可选的 Herdr 后台推送通知服务。

## 快速开始

### 1. 先点「试用演示」

首次打开 App 可直接点 **试用演示**，无需配置主机即可体验全部标签页、实时终端、对话模式、Git 差异与用量图表。演示数据完全本地隔离，退出后自动清空。

### 2. 连接自己的电脑

先在 macOS 或 Linux 主机上开启 OpenSSH 服务（需 POSIX 兼容 Shell），确保手机通过局域网或 VPN 可访问该主机，然后任选一种或多种后端：

| 后端 | 适用场景 | 要求 |
| --- | --- | --- |
| **[Herdr TUI](https://herdr.dev/tui/)** | 推荐。提供完整的 Agent 状态、会话快照、二维码配对、用量插件与后台推送 | 运行中的 `herdr`（0.7.5+）会话、OpenSSH 本地 Unix Socket 转发、Node.js 20+（插件/推送） |
| **[Herdr Core](https://herdr.dev/core/)** | 使用 Herdr 桌面端或独立 Core 守护进程 | `herdr-core` 在 `PATH` 中，支持默认与具名会话 |
| **tmux** | 已习惯用 tmux 管理终端与 Agent | 默认 tmux 服务器（已测 3.4 / 3.5a），通过 `tmux -C` 控制模式绑定目标窗格 |
| **普通 SSH** | 临时打开远端 Shell 或浏览文件 | 仅需 OpenSSH（离开终端即关闭该通道，持久会话建议用 Herdr 或 tmux） |

**扫码配对（推荐）**：在电脑上安装官方 Heeler 插件并生成配对码，在 App 中扫码、从相册导入或粘贴即可自动配置地址、指纹和设备公钥：

```bash
# Herdr TUI：安装已测试的官方插件 0.13.0，再生成配对码
herdr plugin install ZingerLittleBee/Heeler --ref 49e6c76c5808ba403fff4ec13764d32ce5284c91 --yes
herdr plugin action invoke heeler.pair

# 未使用 Herdr TUI 时，也可用独立配对工具生成配对码
npx -y heeler-pair@0.1.0
```

> **为什么指定具体 commit 而不是 `--ref plugin`？**
> - **与测试范围一致**：本仓库的用量统计、侧栏字段同步、二维码配对和插件管理测试均按 `0.13.0`（上游提交 `49e6c76`）验证；上游 `--ref plugin` 分支会随新版本滚动更新（当前已更新至 `0.16.0`），新版若调整数据格式可能带来未测试的兼容风险。
> - **锁定主机端执行代码**：Herdr 插件会在你的电脑上运行 Node.js 代码，固定到精确 commit SHA 可确保安装内容确定不变，也与 App 内「电脑端设置 / 安装插件」执行的命令完全一致。
> - **不会覆盖已有插件**：如果你已手动通过 `--ref plugin` 安装了新版插件，App 不会报错拦截也不会自动覆盖它；仅在 App 主动执行安装时才会校验该 commit。

**手动添加**：在「主机 → ＋」填写地址、端口与用户名，可使用密码或点击「复制设备公钥」添加到主机 `~/.ssh/authorized_keys`，首次连接时核对主机的 SHA-256 指纹。

> **保持长连接建议**：在 Android 手机系统设置中，建议将 Heeler 的电池策略设为 **无限制** 并允许后台联网，可明显减少切后台或锁屏时的系统冻结断连。

## 实现边界与安全说明

<details>
<summary>展开查看当前支持范围、与 iOS 差异及安全架构</summary>

| 范围 | 目前支持 | 尚未对齐部分 |
| --- | --- | --- |
| 界面 | 深/浅双主题、悬浮底栏、搜索与多选筛选、3 行列表字段自定义、演示模式 | 非像素级复刻；不含完整平板多窗口与多语言本地化 |
| 主机与连接 | SSH 密码/Ed25519 密钥/二次验证、指纹固定、v1–v3 配对码、单跳板机、自动重连 | Rex、原生 Windows、内置 Tailscale/ZeroTier 组网、SSH 证书导入 |
| 终端 | Herdr TUI / Core / tmux / SSH、直输与内嵌输入框双模式、全键盘、30 套配色、触控滚动与划词复制 | 使用 xterm.js 替代 libghostty；部分外接硬件键盘快捷键仍在完善 |
| 对话与审批 | Claude Code / Codex / Pi 聊天记录、工具摘要、多款 CLI 审批菜单、拍照/相册/SFTP 附件、Skills | 完整工具输出卡片、全部程序会话恢复、Agent 接力（Hand Off） |
| 开发工具 | Git 差异/历史、工作树、文件浏览、localhost 静态预览、可选 GitHub 标签、多主机用量与桌面小组件 | 工作树删除、动态网页/端口自动发现、完整 GitHub 操作 |
| 通知 | 前台轮询提醒、Herdr TUI 后台 SSH 事件订阅与断线补发（不依赖 Google 服务） | 强行停止后唤醒、tmux/Core 后台推送 |

**数据与安全**：
- 页面资源全部打包在 APK 内加载，远程终端内容不会作为网页脚本执行。
- 设备私钥种子与主机配置（含密码）通过 Android Keystore 的 AES-GCM 密钥加密保存；终端和会话的草稿仅留存内存。Bot 的草稿和还没发出去的话会不加密地存在 App 私有存储里，重开后还在；发出、清空或清除 App 数据后删除。
- 上传的附件保存在远端 `~/.heeler-uploads/`，需自行管理留存；语音识别调用 Android 系统服务。
- 架构为 Kotlin + Java + WebView + C++（JNI 仅负责 1024–8192 字节输出块的 Base64 编码分流，详见 [cpp/README.md](cpp/README.md)）。
- 更细的对齐记录与已知差异见 [PARITY.md](PARITY.md)。

</details>

## 下载与构建

### 从 GitHub Releases 下载安装包（推荐）

前往 **[Releases 页面](https://github.com/chaochaoxiaochao/HeelerAndroid/releases)** 下载最新版本的签名 `.apk` 安装包（附 `SHA256SUMS` 校验与版本变更说明）。

装上带 **检查更新** 的版本（0.3.0-bot.1 及以后）后，App 就能自己更新。手机先自己从 GitHub 下载；下不了，再由连着的电脑用 `curl` 下载，经 SSH 传到手机。安装前会核对 SHA-256、签名和版本，装完不留安装包。第一次 Android 会让你允许 Heeler 安装应用；小米等厂商可能还有自己的检查。正式版只收正式版，`-bot.N` 版也收测试版。

Bot 在聊天里交付的 Heeler 安装包，点一下就能装，不用先发 GitHub：App 经现有的 SSH 连接取过来，只接受签名相同、版本更新的 Heeler。这种包没有公布的校验值可以核对。电脑上的原文件会保留。

### 从 GitHub Actions 下载开发构建

打开仓库的 **[Actions → Android CI](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/workflows/android.yml)**，进入任意成功的运行记录，在 Artifacts 中下载 `Heeler-*-debug.apk`（保留 14 天）和 `Heeler-test-reports`（保留 7 天，含各视口页面截图与 `SHA256SUMS`）。

> **注意**：CI 产物使用临时调试签名，与 GitHub Releases 的固定证书正式包签名不同，两者不能直接覆盖安装（切换渠道需先卸载旧包）。

### 本地构建 APK

环境要求：JDK 17 或 21、Android SDK Platform 35、Build Tools 35.0.0（工程内置 Gradle Wrapper 8.9、AGP 8.7.3、Kotlin 2.0.21）。

```bash
# 调试包与设备测试包
./gradlew assembleDebug assembleDebugAndroidTest
# 输出：build/outputs/apk/debug/HeelerAndroid-debug.apk

# 正式包
./gradlew assembleRelease
# 已配置签名时输出：build/outputs/apk/release/HeelerAndroid-release.apk
# 未配置签名时输出：build/outputs/apk/release/HeelerAndroid-release-unsigned.apk（需签名后方可安装）
```

> **固定本地签名（避免每次覆盖安装报签名冲突）**：可在 git 忽略的 `local.properties` 中配置 `heeler.keystore`、`heeler.keystorePass`、`heeler.keyAlias`、`heeler.keyPass`（或设置对应环境变量 `HEELER_KEYSTORE`、`HEELER_KEYSTORE_PASS`、`HEELER_KEY_ALIAS`、`HEELER_KEY_PASS`），使本地 `debug`、`androidTest` 和 `release` 共享同一签名证书。切勿提交密钥库或 `local.properties`。

### 测试与本地模拟器验收

完整回归脚本除页面 Playwright 测试外，还会运行 OpenSSH、Git 与 JVM 协议测试（环境要求：Node.js 20+、JDK 17 或 21、OpenSSH、Git 2.36+ 及 Chromium）：

```bash
# 安装测试依赖
npm ci --ignore-scripts
bash ci/deps.sh

# 运行全量本地回归（指定本机 Chrome/Chromium；若已运行 npx playwright install chromium 可省略 CHROMIUM）
CHROMIUM=/usr/bin/google-chrome bash ci/test.sh
```

完整的 Android 15 本地模拟器搭建、隔离 SSH + 真实 Herdr 联调和验收清单见 [tests/device/local-emulator.md](tests/device/local-emulator.md)；CI 完整构建与打包步骤见 [.github/workflows/android.yml](.github/workflows/android.yml)。

## 致谢与 iOS 原版

衷心感谢 **[@ZingerLittleBee](https://github.com/ZingerLittleBee)** 及所有贡献者设计并开源了极其优秀的 **[Heeler](https://github.com/ZingerLittleBee/Heeler)**！

- **iOS / iPadOS 原版仓库**：[https://github.com/ZingerLittleBee/Heeler](https://github.com/ZingerLittleBee/Heeler)（[官网 heelerapp.com](https://heelerapp.com) · [App Store](https://apps.apple.com/us/app/id6797263135)）
- 本项目的整体产品设计、视觉规范、Herdr/Core 协议规则、图标与部分测试向量均源自上游 `ZingerLittleBee/Heeler`；同时参考了 [xadcv/Heeler](https://github.com/xadcv/Heeler/tree/182bf44/android) 的 Android Ed25519/JSch 实现。
- 感谢本项目中使用的开源组件与字体：JSch (mwiede)、Bouncy Castle、ZXing、xterm.js、Pele、Lucide、iTerm2-Color-Schemes、JetBrains Mono、IBM Plex Mono，完整署名与许可证见 [NOTICE](NOTICE) 与 [licenses/](licenses/)。

## 开源协议

本项目与上游 iOS 原版保持一致，采用 **[Apache License 2.0](LICENSE)** 开源协议发布。第三方组件版权与许可声明详见 [NOTICE](NOTICE) 和 [licenses/](licenses/)（APK 内亦可在「设置 → 开源许可」中查看完整协议与第三方许可文本）。
