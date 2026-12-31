# Heeler Android 0.2.16 复核清单

Bot 页面是 Android 独有的功能，iOS 原版没有对应界面。[页面回归](tests/pages/bot.cjs)用假的 bot 服务检查聊天、三种卡片、归属、停止、任务页、项目、定时、性格、上下文、表情、断线重发、小屏和深浅色。[模拟器流程](tests/device/bot-e2e.sh)用真实 APK 经隔离 SSH 连真实 Herdr 和 Pi Bot。App 自己更新也是 Android 独有的，由[更新流程](tests/device/update-e2e.sh)检查。

0.2.16 新增[Pi 信任确认回归](tests/pi-trust.cjs)和[插件固定版本检查](tests/ci/plugin_pin.sh)。自动重连与右下角主机状态对齐 iPhone 版，电脑端插件固定为 0.13.0，不再提供更新。未实现依赖新版插件的功能。

0.2.15 新增[通知跳转回归](tests/pages/notification-open.cjs)、[主机保留窗口与多设备测试](tests/functional/push-host.md)及[Android 系统通知验证](tests/device/remote.md)。旧版表格中的通知待办保留作历史记录。单条提醒只打开已验证的 Agent 对话，汇总不指向单个 Agent。被主机淘汰的内容无法恢复。

### 本版验收范围

对照官方 Heeler f9e3833，以能完成同一操作、结果正确和界面可辨认为准。系统输入法、触感、动画和本机字形依赖 Android。保留 Android 首次直输和 iOS 首次起草的差异，之后沿用上次选择。下方历史记录如与本版不同，以本节为准。

| 功能 | 验证入口与操作 | 边界 |
| --- | --- | --- |
| 跨设备恢复 | [并发测试](tests/functional/resume-race.cjs)用四个独立 JS 环境发出真实主机端命令，核对启动计数与 tmux 返回的完整身份。[界面测试](tests/pages/navigation029.cjs)验证冲突后等待用户选择，缺少归属时不跳转 | 验证同一 tmux 服务器上由本应用直接启动的 Claude Code、Codex 恢复命令。CLI 为本地替身。不同后端及交互式切换不共享这项原子检查 |
| Android 原生回归 | [三组设备检查](tests/device/run.sh)在同一空白模拟器串行执行，分开保存截图。页面专项结束后强停，再启动完整流程，核对进程 ID 变化与设备公钥一致。另验 Activity 销毁及重建 | 系统输入法、WebView 和小组件使用 Android 组件。演示数据无法代替真实账号或厂商系统 |
| 权限菜单 | [原有 78 项](tests/pages/approval032.cjs)和[新增 97 项](tests/pages/approval033.cjs)检查菜单、焦点、轮次、重复、丢回执和状态更换。[上游 481 屏](tests/pages/approval-corpus.cjs)共 534 个情景，37 屏可快捷操作，核对 90 次按键，其余 444 屏零写入 | 16 种直接权限都有部分可识别的操作，包含合成样例。样本含大量非权限页面，统计仅用于回归。不能证明所有语言、宽度、工具版本均与 iOS 相同 |
| 工具执行 | 在隔离主机跑真实 [OMP 19.6.0](tests/functional/omp.md) 和 [OpenCode 2.5.1](tests/functional/opencode.md)，检查读写允许、拒绝、实际文件和工具回执。后者另测在发送前移动到永久授权行。[Android 15 模拟器](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49101548186)经 SSH 完成[16 次点击](tests/device/remote.md)，前两种工具 8 次读写操作核对实际结果，后两种工具 8 次回放核对终端字节 | 使用回环模型。Devin 和 Factory Droid 的官方客户端要求厂商账号登录。[52 个 PTY 场景](tests/functional/droid-devin.md)和[无钩子的 27 项查证及 9 项交互](tests/functional/devin-pending.md)只验证 Android 操作与出站按键 |
| 扫码与相册 | [后摄像头输入](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49102776728)连续两次从虚拟相机预览识别同一张随机配对图，核对四个字段、关闭和重开相机。另有[测试帧](tests/device/ScannerChecks.java)验证取消、迟到、旋转、反色及填表。[相册](tests/device/AlbumChecks.java) 替换系统选图结果，验证取消、空图、MediaStore 真 PNG 内容解码 | 不保存真实主机，不拍摄个人画面。没有实体手机对焦、镜头方向或厂商相册验证。[实机步骤](tests/device/optical.md)与 [USB 自动化](tests/device/physical.md)。两张随机码已从浏览器渲染像素独立解码，未接入实体手机 |
| 通知链路 | [Android 15](tests/device/PushChecks.java)连接一次性 OpenSSH 和 Herdr 0.9.5，设置页订阅、Home 后产生两次事件、通知打开应用及退订清理。[主机测试](tests/functional/push-host.md)涵盖重连、补发、心跳和多设备隔离 | 实测 SSH 的 blocked 与 done，error 使用合成钩子。仅支持 Herdr TUI。[强停、熄屏和深度休眠实测](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49105610261)验证 6 条通知，强停后需手动启动才会补发。模拟器强制深度休眠 93 秒无法代表厂商清理策略和真机续航。[iOS 中继测试](tests/functional/push032.md)使用模拟 APNs |
| 草稿与键盘 | [selection031](tests/pages/selection031.cjs)、[input029](tests/pages/input029.cjs) 覆盖插入、取消、过期语音结果、跨页选区、输入法提交与退出顺序。设备测试保留已选文字后切到对话再返回 | 本机临时草稿，未接语音服务，未测物理中文九宫格 |
| 用量 | [usage031](tests/pages/usage031.cjs) 合并账单、分主机限额、重复来源、选定掉线主机、读数晚到和日期不一致。设备测试依次查看所有主机、Build Server、所有主机 | 浏览器使用合成报告，设备用演示主机。各主机报告以当地日期分组，截止日不同优先采用今天，否则选最近一天 |
| 对话 | [history031](tests/pages/history031.cjs) 检查 JSONL 解析、工具调用和结果合并、补丁统计、增量与分页、已结束轮次的中间步骤 | 测试用 Codex 和 Claude Code 样例。没有完整复制所有后台任务或审批卡片，不展示原始工具参数和结果 |
| 插件 | [真实 SSH](tests/functional/plugine2e.md) 验证文件镜像安装、事件、侧栏导入、旧版注册清理和权限恢复。[字段测试](tests/host-plugin.cjs) 读取固定上游的 25 个有效样例和 52 个诊断样例 | 临时 OpenSSH、Herdr 0.9.5 和官方插件 0.13.0。旧版使用无副作用的清单。导入前须手动确认，未实现持续同步和拖放编辑。按原版主屏的实际行为处理前两行、dim 和行距 |
| 通知与外观 | [status025](tests/pages/status025.cjs) 测延迟授权、拒绝与关闭单一类别。[设备测试](tests/device/DeviceChecks.java) 实点 Dracula、Vesper、JetBrains Mono 8 pt、对话 16 pt，核对切换系统深浅色后的渲染 | 授权回调由测试替身提供，未测真机推送到达。演示应用内的系统通知不发送真实主机信息 |

# 0.2.10 历史复核

## 原生基准和本轮验收

[iOS 测试记录](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49078906128)来自官方源码 f9e3833、iPhone 17 模拟器和 iOS 26.5。复用其中的 22 个截图状态和辅助功能树，按页面内容区域比较。Android 工作流在独立的 Android 15 模拟器运行演示数据。截图中的系统状态栏、输入法高度、示例数据和系统字体会有差异。

| 范围 | 自动检查 | 限制 |
| --- | --- | --- |
| 列表与设置 | tests/pages/layout030.cjs 在 5 个窗口各测 7 页，核对标题、行高、卡片、导航和截断。home030.cjs 检查分组、筛选和恢复手动排序。usage025.cjs 核对标题、切换栏、费用、图表位置和历史日期 | 几何尺寸按逻辑点计算。字形、材质和滚动动画依赖平台 |
| 外观 | tests/pages/catalog030.cjs 直接读取固定版本 Swift 目录，核对 30 个主题、52 套配色、两种模式共 1320 个颜色值。默认配色的 libghostty 内置渲染可能与目录预览有别。tests/pages/theme030.cjs 检查自动、手选、历史偏好与两处设置。tests/device/DeviceChecks.java 在专用模拟器切换深浅色，并要求终端对象、配色、字体和草稿符合预期 | 折叠限于可确定已结束的连续中间文本回复，仍缺工具调用、补丁和后台任务的完整分组。触感、九宫格、候选栏使用 Android 原生行为 |
| 终端与起草 | tests/pages/terminal030.cjs 核对工具栏、全键盘、快捷短语、起草面板和退格键。设备测试还覆盖 IME、停止与发送、取消、切换对话后回到终端 | Android 首次默认直输，iOS 首次默认起草。软键盘实际高度由手机决定 |
| 插件 | [隔离 SSH 测试](tests/functional/plugine2e.md)覆盖链接和托管安装、启用、启动文件、异步结果、事件与用量。tests/host-plugin-ui.cjs 测试升级、旧版清理与侧栏导入确认 | 不完整的用量报告会标明失败项目，不写入小组件。托管安装用本地 Git 镜像和 npm 缓存。升级清理流程用测试数据。仅导入默认前两行的工作区、Agent 类型、状态，不覆盖其他字段，不复制自定义样式与排序 |
| 配对 | [QR 与 SSH 登记](tests/functional/pairing030.md)覆盖三种协议、指纹拒绝、登录、重放、撤销与 120 秒超时 | ZXing 解码实际二维码后模拟相机和相册回调。物理摄像头、手机密钥库、真实远端推送尚待实机联测 |

## 0.2.9 第二轮复核

以 Android 0.2.8 为初测基线，下面列出 0.2.9 的改动和可重复的检查。表中的 Chromium 用例加载 APK 同源静态资源。模拟桥接只验证客户端请求和界面状态。模拟器运行演示数据，真实 SSH 测试仅连接本机临时环境。

| 覆盖范围 | 复现与验收 | 证据或脚本 | 仍需核验 |
| --- | --- | --- | --- |
| 终端、纸笔与对话 | 把待提交的中文送入终端再回车，弹层挡住底层快捷键。切换时草稿不丢失，结果未知时重发须确认 | tests/pages/input029.cjs、tests/device/DeviceChecks.java | 真实手机九宫格、其他设备遗留的半行文字 |
| 停止与历史 | 运行中空稿显示停止，有字改为发送。单次中断后等待状态变化，提交后防止双击误停。可分页读到长记录首行 | tests/pages/stop029.cjs、earlier029.cjs | 真实模型中断、非默认历史目录、全部文件类型 |
| 视觉与主题 | 多行草稿和等待回应在极窄横屏可操作，浅色文字与背景有对比 | tests/pages/contrast029.cjs | iOS 字体、动态材质、动画、触感、平板 |
| 导航与恢复 | 确认启动前再查占用，启动后核对目标身份。服务重启、会话更换后不自动打开陌生窗格 | tests/pages/navigation029.cjs | 该旧版只在单设备防重，0.2.14 的主机侧覆盖范围见上表 |
| 主机、插件与连接 | tmux 重新取前台进程组，同名程序重启后拒绝旧按键与草稿 | tests/functional/target.cjs、session.cjs、tests/host-plugin.cjs | macOS 真实远端、掉线重连、完整插件同步 |
| 用量、账号、设置 | 选中主机掉线时不混入其他主机账单。浅色数字可读，跨页后正确返回 | tests/pages/settings029.cjs | 完整账号切换、系统通知送达、多主机汇总 |

## 0.2.8 初测与历史待办

以下记录保留当时的判断。涉及上述复测场景时以新版说明为准。


基准为 [Heeler f9e3833](https://github.com/ZingerLittleBee/Heeler/tree/f9e383386fcfe94de1288caad96f97a770f0655e) 的 `README-zh.md` 第 59–125 行和同版本 Swift 实现。Android 取 0.2.8 工作区源码。结论为**仍有功能和视觉差距**。本次保留 19 个页面和功能主题，另列 4 项输入验收。每项可能包含多个未完成场景。

表内 Swift 路径默认从上游 `Sources/Heeler/` 起算，省略 `.swift`。Kit 指 `Packages/HeelerKit/Sources/`。JS 从 `HeelerAndroid/assets/` 起算，Kotlin、Java 从 `HeelerAndroid/src/dev/heeler/` 起算。**部分**表示找到相关实现，**缺项**表示未找到等价入口或调用链，**待测**表示已有实现仍需实机确认。初审在两个场景中复现问题，下面同步标注修复后重测结果。优先级代表建议修复顺序，所有差异均需关闭才能声明完整对齐。

## 0.2.8 功能与操作复核

实测路径从列表点入 Search 开始。首次打开的直输模式是根据用户试用要求设置的。官方 [详情页设置](https://github.com/ZingerLittleBee/Heeler/blob/f9e383386fcfe94de1288caad96f97a770f0655e/Packages/HeelerKit/Sources/HeelerCore/Settings/AgentDetailSurfaceSettings.swift) 和 [输入设置](https://github.com/ZingerLittleBee/Heeler/blob/f9e383386fcfe94de1288caad96f97a770f0655e/Packages/HeelerKit/Sources/HeelerCore/Settings/AgentInputModeSettings.swift) 是独立偏好。iPhone 的两张操作图对应同一终端内的两个输入模式。iOS 参考依据来自上游源码、文档和用户截图，未运行 iOS 应用。

| 审查 | 本次处理 | 仍需验证或完成 |
| --- | --- | --- |
| 官网说明和上游 Swift | 入口与输入方式独立，纸笔切换保持 PTY 与草稿 | 新装默认起草的差异，停止按钮和早期消息加载 |
| 键盘与发送 | 长按、已有选区、滑动不弹键盘。点草稿收起工具键盘。单行短语按模式插入 | 真机中文拼音选词后立刻回车，外接键盘，断线重连 |
| 终端 UI | 常规宽度下保留 44 的按钮宽度，修复窄屏侧键、横屏抓手、长草稿末行 | 系统字体、键盘、动效与触感 |
| 导航 | 旧窗格重用时拦截，已运行的历史会话可跳转，重复归属时拒绝跳转 | 缺少会话元数据时的恢复去重、按通知直达目标 |
| 传输和插件 | tmux 发送前逐块核对完整会话值，包含官方插件 JSON | 远端已有待提交内容的探测与确认，普通 SSH 关闭后的草稿与重连 |
| 列表、用量和设置 | 修复 Pi 类型可见性开关，图表选日联动摘要，允许清除日期 | 字段左右槽位和预览、插件同步、跨主机用量汇总、账户管理 |

## 中文选词后立即按回车

在 0.2.7，选词结束后 xterm.js 要等计时器更新文本范围。回车抢先发生时，终端可能只收到回车。使用 Chromium 合成输入法，选词后直接按回车 30 次漏字 12 次，间隔 30 毫秒时 30 次均正常。0.2.8 在处理紧随其后的按键时读取已提交内容，跳过已发送字符。两组各 30 次均通过。见 `tests/pages/fast-commit.cjs` 和 `xterm-ime-patch.cjs`。Android 模拟器使用英文系统键盘，不能证明所有中文输入法的表现。

## 当前版本的截图差异

14 组用户提供的 iPhone 样本与 Android 页面分开测量。按 394 × 853 逻辑尺寸，顶部 42 留给 iPhone 状态栏。修正终端工作区行高后，96 个手工标注控件的左、上、宽、高误差都在 3 个逻辑像素以内，最大 2.7。另以 440 × 956 对照上游对话、命令、更改和用量四组公开图，31 个控件的最大偏差为 2。Git 演示的未跟踪文件调整为 3 条，真实项目由 Git 返回数量。两组都在 Chromium 中测量，核对签名 APK 内置资源的哈希。这里只检查部分控件，系统输入法、手势触感、GPU 合成、字形、终端输出和动画不计。Android 13 模拟器另做独立验证。

- 终端头部改为悬浮，直接输入时为状态、快捷键、切换条和自定义按键面板。内嵌起草包含短横条、可变高文本区和切换条。iPhone 中文九宫格由系统提供，Android 继续使用用户的输入法。侧边上翻针对本地滚动缓冲区。
- Agent、终端、主机和设置使用分组及独立返回路径。GitHub 默认隐藏。主机服务开关保存在本机，具名 Herdr TUI 和 Core 各支持一个。账户页展示 SSH 身份和现有 Agent。语言入口打开系统设置，应用文案仍为简体中文。
- Android 仍使用 WebView 和 xterm.js。窗口交互与终端输出编码分流已迁至 Kotlin。大型 PTY 输出块调用 JNI，需 ARM64 实机再测。详见 cpp/README.md。

## 0.2.5 点击复测

[三组同步录屏](../QA-0.2.5/clicks.html)对应新建与恢复、对话切换、文件路径。iOS 侧使用上游演示和 Swift 源码，Android 侧使用 Chromium 触摸录屏与单独的 Android 13 仪器测试。两端的语言、录屏范围与 DPI 不同。没有在本地运行 Xcode，仍缺真机逐帧的按压、触感和转场核对。见 [20 类 iOS 依据](../QA-0.2.5/ios-reference.md)。

复测已覆盖行长按、松手不误点、侧滑和取消、弹层关闭保护、取消恢复、同会话重复点击、主机和状态筛选、状态栏、软键盘、切换条及左右切页。首轮 24 项从 14 项通过到全部通过，另有 21 项补充测试。见 [独立复核](../QA-0.2.5/review/README.md)。补充检查保留一项早点击边界，快速左滑后立即触摸删除，Chromium 可能不合成 click。需等确认页稳定并显式点击，不根据抬手强制删除。

## 建议验收顺序

1. 先在可用的硬件加速模拟器和一台 ARM64 手机上验证冷启动、输入法、设备授权和会话重连。在独立的 Android 13 软件模拟器副本修正 PHADDD 运算后，WebView 可以启动。硬件加速设备和中文输入法实机验收仍需完成。
2. 连接隔离的 macOS/Linux 主机，核对真实会话、主机端 Plugin、Helper 和多会话的消息落点。自动测试中的编码 Agent 使用本地回显程序。
3. 使用相同语言、字号和样本数据逐页验收界面。补全后端和系统级差异后再进行全量回归。[14 组对照图](../QA-0.2.5/compare.html)和[前端截图库](../QA-0.2.5/pages/index.html)可辅助检查。

## 键盘、输入框和文字

| 优先级 | 已改动和证据 | 仍需验收 |
|---|---|---|
| P0 · 两种输入 | 对照 Console/AgentComposerView、AgentDirectInputChrome。Android 首次进入实时终端默认直输，纸笔展开内嵌起草。分别记住页面和输入方式。官方源码默认起草。额外保留「先编辑再发送」弹窗。Android 13 的 xterm 直输、中文多行草稿取消恢复及发送已通过临时 OpenSSH 回显测试，见 device/ssh.log 和 device/11-ssh-echo.png。input.log、chat.log 及 本版的 keyfeed.log 验证跨视图草稿、中文多行、等待输入法选字、只投递一次及回车开关。 | [ ] 真机用中文拼音和外接键盘各验证一次选字、换行、切后台、断线和切换会话。核查键盘收起后焦点、返回键、错误重试不重复提交。 |
| P0 · 弹窗和系统输入法 | 支持顶端下拉收起、长按重复、可见光标触摸区域和同一会话重复点按。多行编辑、取消保留草稿、行数与字符数、剪贴板独立确认。复测窗口焦点变化、长按退格、跨主机草稿、组合输入事件、回车开关和复合 Emoji。Android 13 已通过触摸弹出系统键盘、收起和工具栏恢复。见 device/run.log、ime.log 及 review/README.md。上游常规起草是内嵌输入框，额外编辑弹窗属于 Android 扩展。 | [ ] 设备上对照真实候选栏、浮动键盘、安全区和横竖屏旋转。检查选区、撤销、组合字符和粘贴提示。 |
| P1 · 应用内键盘 | 对照 Terminal/TerminalFullKeyboard、Console/AgentControlKeyboard、ShellTerminalView。按下缩放、拖动取消、九宫格与终端滑动切换、六排键、Fn、符号、九宫格、切换栏、Shell「文本／按键」、快捷键条和长按退格。见 device/05c-keys.png、device/05d-control.png 和 pages/390x844 下 keyboard、functions、symbols、controls、shell-keys。 | [ ] 与原版逐键比对组合键字节、连按、硬件映射、触感和长按释放。窄屏需横滑快捷键条，390 宽时退格键可见。核对平板分栏与布局。 |
| P1 · 字体 | 对照 Settings/TerminalFontSettings、ChatTextSettings。默认深色 Dracula、浅色 Vesper，JetBrains Mono 8 pt、IBM Plex Mono、4–32 级缩放。对话默认 16，支持四种字族和 −3 至 +3 偏移。input.log 复测字体加载和持久化。 | [ ] iOS 点数和 Android 的 CSS 像素不能直接视为相同视觉大小。对照中文回退、Emoji、粗体、光标基线、系统文字放大和长行换行。终端渲染引擎仍有差异。 |

## P0 · 先保证能用、目标正确、结果可验证

| 页面与依据 | Android 现状 | 待办与验收 |
|---|---|---|
| 启动、体验演示、真实主机 · Hosts/HostOnboardingView、HostMachineDetailView | 两个 APK 已安装到 Android 13，启动、Keystore 桥、手动添加页、无效配对、演示列表、目录选择、系统键盘、终端工具栏、设置和重启保留身份均已在模拟器通过。完整范围见 device 目录。 | 在硬件加速的设备上分别走首次启动→演示→退出、手动添加隔离测试主机→指纹核对→列表→详情→重启。核验身份保持、指纹变化时中止。 |
| 终端分组与新建 · Console/TerminalListView、WorkspaceTerminalOverview | 终端行新增长按与左滑关闭确认。已修复前端分组。相同主机下两个名为 dev 的 Core 和 tmux 工作区曾共用一个新建按钮。现按主机、后端、实例和工作区标识分组，交换顺序后两组的服务和目录均正确，见 input.log。 | 在多实例真实主机验证同名组的新建落点和目录。再检查按主机汇总后的手动选择和错误恢复。主机切换和断线时仍需验证并发创建。 |
| 会话绑定、掉线 · Kit/HeelerTransport/Tmux/TmuxPaneAttach、TmuxControlClient，Kit/HeelerCore/Transport/HostSessionStateMachine | 重按当前会话不重连，保留当前终端、文本位置和草稿。已切到 tmux -C 控制协议，按服务、会话、窗口和面板身份寻址，防止焦点切换或退出造成误投。9 项真实 tmux 测试通过，见 target.md。 | 继续验证旧版 tmux、窗口尺寸策略、历史重绘、网络切换、前后台、远端进程重建。目标失效应阻止误投，恢复后不能重复发送。 |
| 配对、Plugin、Helper · Hosts/HeelerPluginViews、HostHelperSheet、HostUpdatesView | 部分。app.js pairSheet、Scanner.java、plugins.js inspectPlugin/pluginSheet 支持扫码、检查和插件操作。Helper 检测与读取用量已有，安装、移除和 Linux linger 管理仍缺。Heeler-Host-Kit 单独交付。 | 在干净测试主机依次检查缺 Node、安装、启用、更新、扫码 v1–v3、拒绝无效码、重连、报告可读。Core/tmux 单独验证 Helper 生命周期。多服务下读取用量已支持同机回退。10 组插件检查见 host-plugin.log，18 张页面截图见 hosts/plugin，主机与服务专项测试见 hosts/test.log，待在真实主机逐项确认用户授权流程。 |
| Chat 会话真实性 · Chat/Timeline/ChatCandidatePickerView、ChatRowView | 部分。remote.js transcript/transcriptMessages 按已知引用读取 Claude Code、Codex 文件尾部 786432 字节。detail.js loadChat 可退到终端。 | 同目录并发两个会话，切换、轮转日志、缺少引用时验证不串话。显示会话选择或明确降级原因。Blocked 选项变化、进程替换后须拒绝旧按钮。分别断言聊天消息与终端回显。 |

## P1 · 补齐日常路径与原版页面

| 页面与依据 | Android 差异 | 验收 |
|---|---|---|
| Agent 列表 · Console/AgentKindMark、AgentCardView、Kit/HeelerDomain/Console/ConsoleListPresentationStore | 已修复图标错误。app.js mark 现按 20 个程序标识加载对应资源，未知程序使用通用图标，见 input.log。支持多主机和多状态筛选、行与切换条置顶、长按菜单和双向滑动。滑动置顶在松手后更新，未照搬原版约一秒延迟。已支持按主机选择字段，尚缺拖动排序及完整卡片展示。remote.js 中 tmux 未识别状态回落 idle。 | 逐个核对标志颜色、对比度与状态环。多主机混合 blocked/error/done，按上游核对排序、筛选、置顶，重启后验证保存。 |
| 新建与管理 · Console/StartAgentView、AgentArgumentsField、RemoteDirectoryBrowserView、MovePaneSheet、CopyPaneIDButton，Accounts/LaunchPresetViews | 新增三项新建菜单、列表长按、复制 ID 及只读远端目录选择，含路径回填、过滤、隐藏和符号链接。已拒绝路径换行，并保护尾部空格。仍为五种程序，缺参数配置、预设和面板迁移等操作。 | 测试未安装程序、带空格路径、自定义参数、账号选择、重命名、复制 ID、跨工作区移动。逐项比对远端状态。 |
| Chat 内容及文字 · Chat/Timeline/ChatMarkdownView、ChatFileDiffView、ChatImageThumbnail、ChatTerminalBlock，Settings/ChatTextSettings | 新增部分 Markdown、选区复制消息和代码、点按受支持的文件路径进行只读预览及插入草稿，见 chat/README.md。尚缺完整高亮、媒体和工具卡片。按 README 的 macOS/Linux 清单，还需核实并补齐 Pi、Oh My Pi、Grok Build、OpenCode、Antigravity CLI、Droid、Amp、Devin CLI。 | 每种提供脱敏轨迹，覆盖 Markdown、代码、工具、图片、Diff 和历史上翻。按原版系统 Large 下默认正文 15 pt、字号偏移 −3 至 +3（默认 −2）、系统/圆体/衬线/等宽选项对照字重、行高和换行。代码保持等宽。 |
| 恢复与交接 · Resume/ResumeConversationView、HandOff/HandOffSheet | 部分。已支持输入命令前缀筛选和插入技能、＋恢复对话、/resume 建议、按主机和目录选择、预览、用户确认后启动独立 tmux 会话。仅限 Claude Code 和 Codex 默认记录，详见 history.md。原地恢复、完整后端支持和跨 Agent 交接仍缺。 | 恢复旧会话，选择目标 Agent，预览后取消或提交。检查来源、目标、失败重试和重复投递。 |
| 机器设置 · Hosts/LocalMachinePickerView、HostRoutesSection、HostSystemMetricsLine，Settings/SSHIdentitySettingsView、SSHCertificateRenewalUI | 新增全屏主机详情、服务过滤、连接线路、长按编辑、滑动移除前确认、阻止迟到的指纹对话框覆盖新表单。app.js addHost/saveHost、Jump.java 支持地址、密码/设备密钥及跳板。缺局域网发现、单机器多路由竞争、SSH 证书配置与续签。 | 比较机器详情、指标和编辑页。测试直连失败后走跳板、路由切换后保持一台机器、过期证书续签及失败状态。 |
| Git · Changes/ChangesReferenceMenus、CommitDetailView、FileDiffSideBySideRow，Console/WorktreeDetailView | 部分。detail.js changes/diffSheet 已有分组、路径、总数、提交历史、带行号的统一与并排差异，尚缺逐词高亮和完整参照切换，workspaces.js 主要列出和基于 HEAD 创建工作树。 | 用临时仓库覆盖暂存、未暂存、未跟踪目录、重命名、二进制、提交详情、参照切换、并排对比和工作树安全移除确认。 |
| 只读文件与端口 · HostFiles/HostFilesView、HostFileViewers，PortPreview/PortsListView、PortPreviewView | 部分。detail.js previewFile 截取前 256 KiB，workspaces.js previewForm 用 curl 取本机地址静态内容。 | 比较排序、回主目录、图片与大文件预览、离线缓存。验证端口发现、相对资源、页面导航和断开。远端页面应与 Android 特权桥隔离。 |
| GitHub · GitHub/GitHubFilterBar、GitHubItemScreen、GitHubSendSheet、GitHubWriteSheet | GitHub 和用量现可独立隐藏。隐藏任一时设置进入独立标签。reports.js github 通过 gh 读取开放条目和正文，缺评论、检查、筛选及写操作等。 | 使用隔离测试仓库或模拟 gh 对照 PR/Issue、空态、权限错误、评论、合并确认、发送到 Agent。 |
| 用量与账号 · Usage/AgentUsageTab、AgentUsageLimitsView、AgentUsageBackgroundRefresh，Accounts/HostAccountsView | 部分。reports.js usageHost/usage 每次选择一台在线主机，已有费用、趋势、日历和额度。 | 补跨主机汇总、账号切换、离线状态与刷新。用固定时区数据核对今天、7 天、30 天、额度重置和无数据状态。 |
| 语音与附件 · Settings/VoiceInputSettingsView、VoiceInputOnDeviceSection，Console/ComposerImageStrip | 部分。Main.java 使用系统语音识别和文档选择上传，缺原版语音配置及图片条完整交互。 | 对照权限拒绝、录音取消、识别失败、图片预览移除、上传中断，测试恰好 64 MiB 与超限文件。 |

## P2 · 平台覆盖和系统集成

- [ ] **后端**。对照 README 第 76–82 行、Kit/HeelerCore/Transport/Rex、Console/HerdrCoreWindowsExtensions。remote.js 仍依赖 POSIX 探测，core.js 的 CLI 附加与上游传输有差异，见旧 QA/core.md。补 Rex 与原生 Windows，分别验证 TUI、Core、tmux、Rex 的支持系统及未运行服务。演示中的 Rex 标签不能作为证据。
- [ ] **网络与深链**。Settings/OverlayNetworksSettingsView 涵盖 Tailscale、ZeroTier、EasyTier、tailcat。当前 AndroidManifest.xml 仅有普通启动入口。分别验证内建网络上下线、跳板组合、heeler://agent 的精确定位及主机缺失或歧义时安全回退。
- [ ] **通知与小组件**。对照 Notifications/PushRegistrationDelegate、上游 Sources/HeelerNotificationService 和 Sources/HeelerWidgets。remote.js 当前检测刷新时的 blocked/done 变化并发本地通知。已加可选的私密前台摘要和单主机用量小组件，应用停止刷新时不会继续采集。尚缺加密后台推送、系统锁屏小组件、跨主机用量汇总和点击后精确定位会话。待测厂商桌面和锁屏、离线补发与去重。
- [ ] **全局样式与平板**。对照 Settings/AppearanceSettingsView、TerminalFontSettings、DiagnosticsSettingsView、ChatCacheSettingsSection、Console/ConsoleSplitPresentation 及上游 docs/ipad-screenshots.md。逐一核对 30 个主题、终端字体和字形、语言、缓存管理、诊断、分栏、多窗口与拖放。Android 采用系统等效交互的项目单列差异。

## 验收证据怎么留

1. 修复前的局部复现用 Node 读取 app.js 的原函数，替换渲染回调。给 mark 依次传入三种 kind，逐一检查输出中的 claude.svg。给 terminals 传入同主机同组名、后端依次为 tmux/core 的两行，设置 byHost=false，记录到 1 个组，按钮默认 tmux。此处未连接 SSH，未证明远端发生误操作。修复后的复测见 tests/pages/input.cjs。
2. 回归入口为 HeelerAndroid/tests 下的 pages/capture.cjs、pages/reports.cjs、chat/test.cjs、host-controls.cjs、protocol.cjs、core/e2e.sh、device/run.sh、device/ssh.sh。旧 QA/pages 与 QA/device 仅作历史参照。本版分开保存前端、协议、远端和 Android 设备结果。
3. 每个页面至少保存同数据、同语言和相近逻辑宽度的 iOS/Android 对照图。分别记录浅深色、窄屏、大字体、空态、错误态、长文与弹窗，核对标题基线、行距、图标、圆角、安全区和遮挡。缺少原版图时标为待比对。涉及远端动作另附脱敏后的目标 ID、动作前后状态和断言结果。
