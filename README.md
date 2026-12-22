<div align="center">

<img src="assets/logo.png" width="96" alt="Heeler Android logo" />

# Heeler Android

**运行在自己电脑上的编程 Agent 移动端控制台（Android 非官方移植版）**

通过 SSH 直连你电脑上的 [Herdr TUI](https://herdr.dev/tui/)、[Herdr Core / 桌面端](https://herdr.dev/core/)、tmux 或普通 Shell，随时在手机上查看 Claude Code、Codex、Pi 等 Agent 进度、实时操作终端、查看 Git 差异与 Token 用量。

[![iOS 原版: ZingerLittleBee/Heeler](https://img.shields.io/badge/iOS%20原版-ZingerLittleBee%2FHeeler-000000?style=flat-square&logo=apple&logoColor=white)](https://github.com/ZingerLittleBee/Heeler)
[![Android](https://img.shields.io/badge/Android-9%2B%20(API%2028--35)-3DDC84?style=flat-square&logo=android&logoColor=white)](#下载与构建)
[![Android CI](https://img.shields.io/github/actions/workflow/status/chaochaoxiaochao/HeelerAndroid/android.yml?branch=main&label=Android%20CI&style=flat-square)](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/workflows/android.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-6F42C1?style=flat-square)](LICENSE)

[动态演示](#动态演示) · [界面截图](#界面截图) · [核心功能](#核心功能) · [快速开始](#快速开始) · [下载与构建](#下载与构建) · [致谢与 iOS 原版](#致谢与-ios-原版) · [开源协议](#开源协议)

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

## 核心功能

- **多主机 Agent 控制台**：在一个列表中汇总多台电脑上的编程 Agent（Claude Code、Codex、Pi、Gemini、OpenCode、Grok、OMP、Devin、Droid、Agy 等），按「等待回应 / 运行中 / 已完成 / 空闲」状态环排序；支持置顶 Agent 与工作区、左滑关闭窗格、主机/状态多选筛选，以及按主机独立配置的 **3 行左右字段编辑器**。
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
| **[Herdr TUI](https://herdr.dev/tui/)** | 推荐。提供完整的 Agent 状态、会话快照、二维码配对、用量插件与后台推送 | 运行中的 `herdr` 会话、OpenSSH 本地 Unix Socket 转发、Node.js 20+（插件/推送） |
| **[Herdr Core](https://herdr.dev/core/)** | 使用 Herdr 桌面端或独立 Core 守护进程 | `herdr-core` 在 `PATH` 中，支持默认与具名会话 |
| **tmux** | 已习惯用 tmux 管理终端与 Agent | 默认 tmux 服务器（已测 3.4 / 3.5a），通过 `tmux -C` 控制模式绑定目标窗格 |
| **普通 SSH** | 临时打开远端 Shell 或浏览文件 | 仅需 OpenSSH（离开终端即关闭该通道，持久会话建议用 Herdr 或 tmux） |

**扫码配对（Herdr TUI 推荐）**：在电脑上安装并调用官方 Heeler 插件生成配对码，在 App 中扫码、从相册导入或粘贴即可自动配置地址、指纹和设备公钥：

```bash
herdr plugin install ZingerLittleBee/Heeler --ref plugin --yes
herdr plugin action invoke heeler.pair
```

> 应用内置插件管理默认固定为已验证版本 `0.13.0`（上游提交 `49e6c76`），不会自动覆盖主机上已安装的插件。

**手动添加**：在「主机 → ＋」填写地址、端口与用户名，可使用密码或点击「复制设备公钥」添加到主机 `~/.ssh/authorized_keys`，首次连接时核对主机的 SHA-256 指纹。

> **保持长连接建议**：在 Android 手机系统设置中，建议将 Heeler 的电池策略设为 **无限制** 并允许后台联网，可明显减少切后台或锁屏时的系统冻结断连。

## 实现边界与安全说明

<details>
<summary>展开查看当前支持范围、与 iOS 差异及安全架构</summary>

| 范围 | 目前支持 | 尚未对齐部分 |
| --- | --- | --- |
| 界面 | 深/浅双主题、悬浮底栏、搜索与多选筛选、3 行列表字段自定义、演示模式 | 非像素级复刻；不含完整平板多窗口与多语言本地化 |
| 主机与连接 | SSH 密码/Ed25519 密钥/二次验证、指纹固定、v1–v3 配对码、单跳板机、自动重连 | Rex、原生 Windows、内置 Tailscale/ZeroTier 组网、SSH 证书导入 |
| 终端 | Herdr TUI / Core / tmux / SSH、直输与起草双模式、全键盘、30 套配色、触控滚动与划词复制 | 使用 xterm.js 替代 libghostty；部分外接硬件键盘快捷键仍在完善 |
| 对话与审批 | Claude Code / Codex / Pi 聊天记录、工具摘要、多款 CLI 审批菜单、拍照/相册/SFTP 附件、Skills | 完整工具输出卡片、全部程序会话恢复、Agent 接力（Hand Off） |
| 开发工具 | Git 差异/历史、工作树、文件浏览、localhost 静态预览、可选 GitHub 标签、多主机用量与桌面小组件 | 工作树删除、动态网页/端口自动发现、完整 GitHub 操作 |
| 通知 | 前台轮询提醒、Herdr TUI 后台 SSH 事件订阅与断线补发（不依赖 Google 服务） | 强行停止后唤醒、tmux/Core 后台推送 |

**数据与安全**：
- 页面资源全部打包在 APK 内加载，远程终端内容不会作为网页脚本执行。
- 设备私钥种子与主机配置（含密码）通过 Android Keystore 的 AES-GCM 密钥加密保存；草稿仅留存内存。
- 上传的附件保存在远端 `~/.heeler-uploads/`，需自行管理留存；语音识别调用 Android 系统服务。
- 架构为 Kotlin + Java + WebView + C++（JNI 仅负责 1024–8192 字节输出块的 Base64 编码分流，详见 [cpp/README.md](cpp/README.md)）。
- 更细的对齐记录与已知差异见 [PARITY.md](PARITY.md)。

</details>

## 下载与构建

### 从 GitHub Actions 下载测试包

打开仓库的 **[Actions → Android CI](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/workflows/android.yml)**，进入任意成功的运行记录，在 Artifacts 中下载 `.apk`（保留 14 天）和 `Heeler-test-reports`（含各视口页面截图与 `SHA256SUMS`）。

### 本地构建 APK

环境要求：JDK 17 或 21、Android SDK Platform 35、Build Tools 35.0.0（工程内置 Gradle Wrapper 8.9、AGP 8.7.3、Kotlin 2.0.21）。

```bash
# 调试包与设备测试包
./gradlew assembleDebug assembleDebugAndroidTest
# 输出：build/outputs/apk/debug/HeelerAndroid-debug.apk

# 正式签名包（未配置签名时输出未签名包）
./gradlew assembleRelease
# 输出：build/outputs/apk/release/HeelerAndroid-release.apk
```

> **固定本地签名（避免每次覆盖安装报签名冲突）**：可在 git 忽略的 `local.properties` 中配置 `heeler.keystore`、`heeler.keystorePass`、`heeler.keyAlias`、`heeler.keyPass`（或设置环境变量 `HEELER_KEYSTORE*`），使本地 `debug`、`androidTest` 和 `release` 共享同一签名证书。切勿提交密钥库或 `local.properties`。

### 测试与本地模拟器验收

```bash
# 安装测试依赖
npm ci --ignore-scripts
bash ci/deps.sh

# 运行页面与协议回归测试
CHROMIUM=/usr/bin/google-chrome bash ci/test.sh
```

完整的 Android 15 本地模拟器搭建、隔离 SSH + 真实 Herdr 联调和验收清单见 [tests/device/local-emulator.md](tests/device/local-emulator.md)；CI 完整构建与打包步骤见 [.github/workflows/android.yml](.github/workflows/android.yml)。

<details>
<summary>历史版本变更记录（0.2.9 – 0.2.16）</summary>

- **0.2.16**：主机断线自动退避重连与前台探测；右下角主机状态提示；终端触控滑动与惯性滚动、右侧消息跳转浮窗、长按划词复制；iOS 对齐的 3 行列表字段编辑器；拍照/系统相册/SFTP 附件条与高清预览；Pi 对话记录与目录信任卡片；Herdr `agent.focus` 清除已完成标记；按返回键退到后台保留 SSH；插件固定至 `0.13.0`；支持 SSH 键盘交互式二次验证、工作区置顶、Herdr 标签重命名和历史书签。
- **0.2.15**：通知点击核对目标后直达对话；Herdr 会话保留最近 128 条事件并报告漏发条数；自动安全升级旧通知钩子。
- **0.2.14**：多设备并发恢复 tmux 会话去重；浅色恢复页对比度修复；Android 15 分组原生设备 CI。
- **0.2.13**：新增 Herdr TUI 后台 SSH 推送服务（常驻通知、不依赖 Google 服务）；新增 OMP、OpenCode、Devin、Droid 审批快捷卡片。
- **0.2.12**：Claude Code、Codex、Grok、Antigravity CLI 结构化审批核对；反色二维码扫码优化。
- **0.2.11**：多主机用量汇总与限额标记；从主机插件预览并导入 Agent 列表字段；对话中显示工具摘要与补丁统计。
- **0.2.10**：默认跟随系统浅/深外观（Default / Vesper）与 JetBrains Mono 8 pt；按 iPhone 17 校准布局；自动折叠已结束轮次；修复中文选词后立即切键盘丢字。
- **0.2.9**：工作态空草稿显示「停止」按钮与防误触间隔；中文直输快速提交补丁（`xterm-ime-patch.cjs`）；tmux 前台进程组核验与历史分页加载。

</details>

## 致谢与 iOS 原版

衷心感谢 **[@ZingerLittleBee](https://github.com/ZingerLittleBee)** 及所有贡献者设计并开源了极其优秀的 **[Heeler](https://github.com/ZingerLittleBee/Heeler)**！

- **iOS / iPadOS 原版仓库**：[https://github.com/ZingerLittleBee/Heeler](https://github.com/ZingerLittleBee/Heeler)（[官网 heelerapp.com](https://heelerapp.com) · [App Store](https://apps.apple.com/us/app/id6797263135)）
- 本项目的整体产品设计、视觉规范、Herdr/Core 协议规则、图标与部分测试向量均源自上游 `ZingerLittleBee/Heeler`；同时参考了 [xadcv/Heeler](https://github.com/xadcv/Heeler/tree/182bf44/android) 的 Android Ed25519/JSch 实现。
- 感谢本项目中使用的开源组件与字体：JSch (mwiede)、Bouncy Castle、ZXing、xterm.js、Lucide、iTerm2-Color-Schemes、JetBrains Mono、IBM Plex Mono，完整署名与许可证见 [NOTICE](NOTICE) 与 [licenses/](licenses/)。

## 开源协议

本项目与上游 iOS 原版保持一致，采用 **[Apache License 2.0](LICENSE)** 开源协议发布。第三方组件版权与许可声明详见 [NOTICE](NOTICE) 和 [licenses/](licenses/)。
