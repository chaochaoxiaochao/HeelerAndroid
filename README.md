# Heeler Android · 0.2.16

非官方 Android 移植，对照 [ZingerLittleBee/Heeler](https://github.com/ZingerLittleBee/Heeler/tree/f9e383386fcfe94de1288caad96f97a770f0655e) 的 iPhone 版。当前为可构建的测试版，尚未达到 1:1。界面为简体中文。Android 9（API 28）起，需要 Android System WebView 92 以上，建议更新到最新版。目标 API 35。

## 试用

首次启动可以选择「试用演示」，浏览五个标签页，点击 Agent 后切换对话和终端。演示使用独立的本地数据，终端只回显，退出后清空。真实主机列表不会混入示例。演示中的服务标签沿用原截图，不代表后端支持范围。

使用真实主机时，先在自己的 macOS 或 Linux 电脑上开启 SSH，确认手机能访问主机。需要有兼容 POSIX 的 shell。可以先在测试账号上试用。

- **手动添加**。填写 SSH 用户名、地址和端口。可用密码，或点击「复制设备公钥」把公钥加入主机账户的 authorized_keys 后将密码留空。首次连接须用可信渠道核对电脑的 SSH 主机公钥 SHA256 指纹。可从已连接的直连主机中选择一台作为跳板。
- **配对**。用 Heeler 插件显示配对码，通过相机、相册或粘贴导入。含临时密钥的配对码会在确认连接后请求向该账号注册设备公钥。仅使用自己的可信配对码。过期需要重新生成。删除本地配置不会撤销远端已登记的公钥。
- **普通 SSH**。主机详情可打开 SSH 终端或只读文件列表。离开普通 SSH 终端会关闭该通道。需要持久会话时请用 tmux 或 Herdr TUI。
- **Herdr TUI**。需有运行中的会话、可访问的 herdr 命令和 OpenSSH 本地 Unix socket 转发。默认读取 ~/.config/herdr/herdr.sock，可填绝对路径。支持会话快照、创建、读取、发送和 PTY 附加。主机执行环境需要能找到相应 Agent 程序。
- **Herdr Core**。支持默认和具名会话。启动电脑端 Core，主机编辑中填写相应会话名。JSON-RPC 通过 SSH 的 Unix socket 转发，实时终端附加需要 herdr-core 命令在 PATH 中。
- **tmux**。使用默认服务器，按程序名或 @heeler-status 识别部分 Agent。通过 tmux -C 按服务、会话、窗口和面板绑定输入与输出。若目标已退出或开启同步输入，客户端会拒绝继续写入。尺寸调整仍受其他客户端和窗口布局影响。已测 tmux 3.5a，旧版本需另验。发送长文本受 SSH 命令行长度限制。
- **辅助功能**。Git 需远端安装 git。GitHub 页需在远端登录 gh 且会话目录属于 GitHub 仓库。用量页会在同一主机已发现的 Herdr TUI 插件、Core 和 tmux Helper 之间尝试读取，优先采用可用且已完成刷新的报告，每台主机只取一份。需要有效的 runtime-node 和报告。语音识别依赖 Android 系统服务，该服务可能联网。

### 0.2.16 变更

- 主机断线后自动重连，退避重试，回到前台时立即再试。Agent 页右下角显示主机状态图标，点开查看各主机问题，3 秒后自动收起。连接未完成前不再误报「暂无 Agent」。
- 会话终端支持手指滑动和惯性滚动。普通屏幕滚动回看，全屏程序收到滚轮或方向键。
- 电脑端插件固定为已测试的 0.13.0。未安装时提示安装该版本，已安装的不会被替换，也不提示新版本。每周 CI 检查上游提交是否仍可安装。
- SSH 支持键盘交互式二次验证，可选择记住回显的回答，在主机详情里可清除。同一主机的连接在可用时复用。
- 工作区可置顶，可重命名 Herdr 标签，历史记录可加入书签并置于最上方。
- Pi 对话页读取 ~/.pi/agent/sessions 的记录，只显示当前分支。Pi 在新目录询问是否信任时，对话页显示确认卡片，发送前会重新核对屏幕。

### 0.2.15 变更

- 点单条通知会打开对应 Agent 的对话，保留原草稿。打开前重新读取主机上的窗格，核对服务、终端和可用的会话标识。旧通知缺少必要标识、主机变更、服务被关闭或目标已退出时，只提示重新选择。不会接管终端、发送文字或批准工具操作。部分 Herdr 版本没有提供会话标识，这时只能确认是原终端中的同类 Agent。
- 每个 Herdr 会话保留最近 128 条状态通知。超过保留范围时，手机会报告无法补发的条数，在「设置 → 通知」里点主机下方的提示可确认。一次补收超过 8 条时，系统通知栏会合并显示，避免挤掉新提醒。单条实时通知仍可直达。主动暂停后重新订阅从当前进度开始。
- 已订阅的设备重连时会检查旧版通知插件。只升级内容与旧版本完全一致、已启用且已订阅的通知钩子，保留设备记录。旧钩子产生的历史事件仍可收到，但不能用于精确跳转。

### 0.2.14 变更

- 两台设备同时确认恢复同一条 Claude Code 或 Codex 记录时，默认 tmux 服务器在创建窗格前检查其他存活窗格的启动参数。只有一个请求能启动。另一台会刷新列表，能确认归属时可点「前往 Agent」。缺少依据时只提示正在运行，不会自动跳转或再次发送。
- 去重按程序和会话 UUID 区分。改会话名、追加历史或断线丢失回执后仍可防重。原进程退出后可以重新恢复。已验证 tmux 3.4 和 3.5a。各客户端都应升级。不同主机账号、不同 tmux 服务器、在交互式 Shell 中手动启动或在程序内切换的会话不在这项保证范围内。
- 修复浅色恢复页面的搜索、筛选和消息预览对比度，保持占用原因清晰可读。
- Android 15 原生 CI 分开执行直输、页面与小组件、完整流程。强停后检查进程更换、WebView 首页加载和设备公钥一致，再单独测试 Activity 销毁重建。任一组失败都会阻止发包。

### 0.2.13 变更

- 在「设置 → 通知 → 后台推送」点主机名，确认「开启并订阅」。主机需开启 Herdr TUI，且 SSH 环境能找到 Node.js 20 或以上版本及 herdr。应用会通过已核对指纹的 SSH 安装独立事件插件，在 Android 常驻通知中显示连接状态。连接会产生额外流量和耗电。原来的前台状态提醒和摘要开关互相独立。
- 主机确认等待回应、完成或错误状态持续约五秒后发送事件。离线重连可补发主机保留的事件，每个 Herdr 会话最多 128 条。短暂状态、超出窗口的记录可能丢失。手机强行停止应用后，需要重新打开才会恢复订阅。此功能未覆盖 tmux 或 Herdr Core，也不依赖 Google 服务。
- 在同一页点主机名可以暂停、恢复或移除订阅。常驻通知也能一次暂停所有连接。暂停后主机仍保存事件，最后一个设备移除订阅时会卸载插件。删除主机、更换地址或卸载应用前，先在联网时移除订阅。详见[主机数据与测试方法](tests/functional/push-host.md)。
- 「等待回应」新增 [OMP](tests/functional/omp.md)、[OpenCode](tests/functional/opencode.md)、[Devin 和 Droid](tests/functional/droid-devin.md) 的单次审批。可用操作取决于当前选中行、作用范围和实际可读到的目标。部分 Core 纯文本、内容折行、焦点不明确和有输入草稿的场景仅可在实时终端操作。Devin 的 Esc 表示取消。支持在 [Linux tmux 无状态钩子](tests/functional/devin-pending.md)时只读核对 Devin 当前调用。
- 新增[专用手机扫码验收程序](tests/device/physical.md)。电脑端渲染和解码自检已通过，尚无物理手机实拍结果。

### 0.2.12 变更

- 打开「等待回应」时核对工具、问题、选项、光标和操作提示。仅在能识别完整格式时，给 Claude Code、Codex、Grok 和 Antigravity CLI 提供对应快捷键。提交前重新读取终端并检查目标。任务已换轮次、弹窗已关、菜单残缺或输入框在编辑时，请查看实时终端。发送后若没有收到回执，同一张卡不会再次提交。
- 更新扫码回调，支持反色二维码。取消后丢弃迟到的解码结果并释放相机。提供[实体手机测试卡](tests/device/optical.md)。
- 说明运行时通知的前台限制。增加官方插件到模拟推送出口的[隔离测试](tests/functional/push032.md)，并在一次性 Android 15 模拟器上检查实际系统通知、扫码与相册解码。该版本只支持前台提醒。

### 0.2.11 变更

- 用量默认显示「所有主机」，点右上角切换到单台主机。限额会标明主机和账户。离线、读取失败、截止日不同的报告会提示并排除，合计能看出缺了哪台主机。多机汇总不覆盖单机桌面小组件。
- 在「设置 → Agent 列表字段 → 主机」预览并导入插件配置。支持默认两行的字段顺序、弱化显示、行距、标签页、窗格、终端标题和自定义字段。应用前若本机设置有变动，需重新预览。
- 在对话中查看 Codex 和 Claude Code 的工具类别、返回状态和可识别的补丁统计。点折叠的步骤可展开。工具参数、输出和路径不进入工具摘要。
- 切换终端、对话或 Agent 可以保留草稿选区。取消语音识别不会删除选中文字。选词后立即打开菜单或返回时，已确认的文字会先送入原终端。
- 「通知」开关会等待 Android 授权结果，系统或对应通知类别被关闭时提供系统设置入口。

### 0.2.10 变更

- 外观默认跟随系统，浅色为 Default，深色为 Vesper。终端默认 JetBrains Mono 8 pt，对话默认系统字体 15 pt。已有的 Dracula 和自选字号会保留。调节主题时无需退出终端。
- 按 iPhone 17 的布局校准标题、行高、边距、会话状态栏、终端全键盘与纸笔输入框。Agent 列表可切换按主机分组。终端可按主机筛选，主机支持手动和按名称排序。
- 主机详情中可核对插件来源、版本和启用状态，查看配对命令的异步结果，确认后移除旧插件。在 Agent 列表字段中预览可导入的侧栏字段。详见[复核记录与限制](PARITY.md)。
- “折叠已结束的轮次”默认开启。已结束轮次有多条文本回复时，只展开最后一条。轻点上方的中间回复计数可展开。未识别的工具记录与后台任务仍有差异。
- 修复选定中文后马上切换键盘可能丢字的问题。在主机重新连接或跨日后重新读取用量，某一来源失败时会尝试其他来源，不完整的费用保留提示且不更新小组件。

### 0.2.9 变更

- Agent 仍在工作且草稿只有空白时，支持中断的目标显示「停止」。填写文字恢复「发送」。发送成功清空输入后，保留一秒间隔，避免连点误停。停止请求发出后仍需查看远端状态。
- 优化中文组词、换行粘贴和弹窗键盘焦点。发送结果不明时，保留草稿，再次发送相同内容前提示确认。其他设备上留在终端的半行文字仍需人工核对。
- 重新验证 tmux 前台进程组、会话和创建回执，避免向已复用的窗格发送内容。远端需要能用 ps 读取前台进程组。按明确会话读取历史时可加载更早消息。
- 修复浅色下输入框和用量的可读性、横屏工具栏裁切、用量主机错标和设置返回路径。见 [测试范围和已知差异](PARITY.md)。

### 输入方式

从「试用演示 → Search」开始。直接连接的终端会发送真实按键，演示仅在本机回显。

- 进入 Agent 时，首次显示实时终端，键盘收起。点会话条最右边的键盘图标，输入直接到终端。未提交的拼音留在输入法中。按回车执行前先核对目标和光标所在行。
- 点左边的纸笔，终端下方展开「向 Agent 发消息」。文字可以换行，点向上箭头才提交。点分栏图标可在同一个终端恢复直输。再点纸笔可找回当前会话尚未提交的草稿。草稿只保存在应用进程内。
- 右上角的气泡切换整个页面到对话。详情页和终端输入方式分别记忆，演示与已连接主机分开。Android 首次进入默认直输。上游 [AgentInputModeSettings.swift](https://github.com/ZingerLittleBee/Heeler/blob/f9e383386fcfe94de1288caad96f97a770f0655e/Packages/HeelerKit/Sources/HeelerCore/Settings/AgentInputModeSettings.swift) 的初始模式是起草。
- 直输时选择单行快捷短语会写入终端，不追加回车。多行会进入粘贴确认。起草时短语插在草稿光标处。手机上刚直输、仍未按回车时，发送草稿会先提示。取消保留草稿，选择「仍然发送」会将两段文字一起提交。此提示仅依据本机输入状态，可能在退格删完后仍然显示。真实主机上，发送草稿前仍请检查远端输入行，避免与电脑上未提交的文字拼接。

### 0.2.5 新增操作

- 进入演示里的 Payments API，点输入框输入 `/better`，可以看到四条命令建议。点选只补全并保留草稿，按发送才会提交。真实会话的建议取决于远端安装的技能。Codex 的技能可通过 `$` 触发。打开「＋ → Skills」仍可浏览技能。
- 在有多条消息的对话中，点右侧上下箭头跳到相邻消息，长按跳到开头或末尾。代码和文字可分别选择，审批提示保留在输入框上方。
- 通过会话「更多 → 更改与历史」查看仓库、最近的提交和文件差异。宽屏可在统一和并排视图之间切换。二进制和空差异不显示布局切换。
- 用量趋势按日堆叠。按住曲线查看读数，再点日期查看明细。通过「设置 → 用量 → 添加到桌面」向启动器申请放置用量小组件。也可以在手机桌面的小组件选择器中查找 Heeler 用量。
- 添加后，在应用中打开真实主机的用量页，桌面显示最近一次读取的单台主机数据，包括最近有记录的一天、近七天费用走势及可用的周额度。小组件只保存数字、日期和读取时间，演示不写入桌面。关闭用量标签、移除主机或移除最后一个小组件后清空。读取时间并不表示远端报告刚生成。
- 在「设置 → 通知」打开状态摘要后，应用前台刷新时汇总已连接主机数量和三种 Agent 状态。需要允许系统通知。摘要隐藏主机和会话名称，停止更新 90 秒后自动消失。桌面、锁屏和通知的布局由 Android 和启动器决定。

### 界面与原生层

默认底部标签为 Agent、终端、用量、主机、设置。要打开 GitHub，在「设置」打开开关，设置入口会移到主机右上角。Agent 主页点列表图标可搜索或精简列表，点主机名可折叠。进入「设置 → Agent 列表字段」按主机选择要显示的信息。主机详情的服务开关决定本机显示的服务，不会停掉远端进程。

按 iPhone 样本重新排布悬浮工具栏、两种输入模式、四个键盘标签、空短语页和底部会话条。聊天和终端可通过右上角按钮切换。终端左侧返回手势、下方状态文字和菜单提供退出详情的入口。点击右侧箭头浏览本地终端缓冲区或同一工作区的终端。语音默认关闭，可在设置中打开。

客户端是 Kotlin、Java、WebView 与 C++ 混合实现。Kotlin 管理系统输入法、窗口安全区、系统选区菜单与终端输出编码分流。页面使用 APK 内置资源和 xterm.js。Java 负责 SSH 和原生桥接。JNI 仅处理 1024–8192 字节的输出块，不参与输入、凭据或 SSH 协议。四种 ABI 的源码、构建方法和降级测试见 [cpp/README.md](cpp/README.md)。硬件差异会改变 JNI 收益，当前门槛依据 Android 13 软件模拟器，尚未在实体机上调优。

### 点击与恢复

- 点击 Agent 顶部的「＋」展开「新建 Agent」「恢复对话」「新建终端」。恢复列表支持主机、程序和搜索，选择记录只读预览，最后点击确认才请求启动。也可以在对话中输入 `/re`，点击 `/resume` 建议再发送，范围限制在当前主机的工作目录。这个命令由客户端处理。
- 真实恢复支持默认账户路径的 Claude Code 和 Codex 记录。需要远端有 Python 3.8+、支持正则匹配和窗格遍历的 tmux（建议 3.4 或 3.5a）及相应 CLI。确认会另建 tmux 会话并保留现有窗格。部分后端无法标识已在运行的会话，操作前请核对。程序能否接受对应参数仍取决于版本。请不要在结果未知时连续重试。
- 长按 Agent 或底部会话标签可置顶。列表右滑置顶，左滑关闭须再确认。普通终端长按可复制目录。主机长按可编辑，左滑移除需确认。横滑时松手取消或系统打断不应触发相邻行。主机和状态支持多选，切换条保留所选主机中的其他会话。
- 在演示首个 Agent 点回复里的 out/report，再点「文件操作」可复制路径，或把相对路径插入草稿。真实预览需要可信主机、Python 3 和可验证工作目录，只支持部分不含空格的相对路径和 256 KiB 内普通 UTF-8 文件。长按选区可使用系统菜单，复制消息或代码的附加入口取决于系统 WebView。
- 键盘面板可以左右滑动切换 Agent 与终端。触摸已选会话不重建终端，内嵌输入上方的短横条可下拉。左边缘向右滑可返回。Android 系统手势优先级由设备控制。
- 设置中可切换 GitHub 和用量标签。两者都打开时设置在主机页，任一关闭时底部出现独立的设置标签。

### 选择工作目录

新建 Agent 或终端时，点击「浏览目录」。支持主目录、上一级、筛选、符号链接标记和显示隐藏目录。点击「选择」将目录写回创建表单，不会自动启动进程。每级最多列出 1,000 个文件夹。目录名首尾的空格会保留，单行输入框拒绝包含换行的目录。目录列表的读取使用远端 POSIX shell。

### 两种输入方式

1. **先写后发**。Agent 对话与实时终端共用本次会话的草稿。点纸笔展开底部内嵌输入框，点向上箭头发送。需要更大的编辑区时，点右上角「更多 → 先编辑再发送」或输入框旁的「＋ → 先编辑再发送」。弹窗可编辑多行、查看字数并选择是否追加回车。「取消」保留草稿，切回原会话可继续编辑。审核剪贴板的弹窗独立于草稿。Agent 默认走消息接口，关闭「发送后按回车」时走 PTY。
2. **直接输入**。在 Agent 实时终端点底部会话栏右侧的分栏图标，将按键直接交给当前 PTY。点纸笔图标恢复输入框。下次打开 Agent 终端会沿用上次的选择。普通 Shell 终端默认直接输入，通过底部「文本／按键」切换，底部「… → 先编辑再发送」可先起草。
3. **自定义键盘**。点键盘图标调出系统输入法，再点扳手。也可以从终端右上角「更多 → 终端键盘」进入。直接输入时显示六排完整键盘。Fn 切换顶部两排，#+= 切换符号。内嵌输入框模式默认显示九宫格控制键，可切到「终端」。快捷键条可横向滚动，Enter 固定在右侧。触感遵循设备设置。
4. **字体**。终端默认跟随系统，深色 Vesper、浅色 Default，字体 JetBrains Mono 8 pt（约 10.67 CSS px），可双指缩放，或从「更多 → 终端外观」选择字体、字号（4–32）和配色。对话默认系统字体 15 pt，可单独调整。iOS 的系统字形和输入法候选栏由平台提供，Android 上会有差异。

未开启括号粘贴的 shell 仍可能立即执行粘贴文本中的换行，发送前应检查目标和全文。tmux 在前台状态变化或无法确认多行安全粘贴时会拒绝发送。不要在结果未知时反复点击。

### 配套工具

打开「电脑端设置」查看配对选项。连接后进入「主机 → 选择主机 → 电脑端插件」可查 Node、Herdr 插件和 Host Helper 的状态。在已启动的 Herdr TUI 上可确认后运行官方安装、启用或显示配对码命令。应用只在主机没有插件时安装，固定使用已测试的 0.13.0（上游提交 49e6c76），在电脑上执行 npm ci。已安装的插件不论版本都不会被替换，应用也不提示新版本。固定版本、离线配对与自检见单独分发的 Heeler-Host-Kit/README.md。安装包本身不包含电脑端程序。

## 实现边界

| 范围 | 目前支持 | 未对齐部分 |
| --- | --- | --- |
| 页面 | 深色主题、浮动标签、搜索、主机筛选、终端分组、演示 | 非像素级复刻，未实现完整 iPad 多窗口、全套本地化和无障碍验证 |
| 主机 | SSH 密码、Ed25519 设备密钥、主机指纹固定、v1–v3 QR、单跳、插件管理 | Rex、原生 Windows、多路由、内置组网、SSH 证书与密钥导入 |
| 会话 | Herdr TUI、Herdr Core、默认 tmux、SSH shell、双模式输入、扩展键盘、30 种终端配色 | xterm.js 替代 libghostty，未移植全部终端手势、完整控制模式和硬件键盘适配 |
| 对话 | 按明确会话标识读取 Claude Code、Codex 默认目录中的文本和工具摘要，首次从末尾读取最多 768 KiB，可按需载入较早消息，失败时显示终端输出。输入、草稿、Skills、片段、语音、SFTP 附件 | 完整工具卡片、所有结构化审批、全部程序的会话恢复、原地切换、Agent 接力 |
| 开发工具 | Git 差异和历史、工作树列表和创建、文件预览、localhost 静态文本预览、可选 GitHub 标签、费用、Tokens、日历和限额 | 工作树删除、动态网页和端口自动发现、完整 GitHub 操作、多账户用量管理 |
| 通知 | 前台轮询提醒，Herdr TUI 可订阅 SSH 后台事件与有限断线补发 | 强行停止后唤醒、厂商省电模式、tmux 与 Core 后台事件、多主机桌面汇总 |

## 数据和安全

UI 从 APK 内加载，远程终端内容不会作为页面执行。Java 通过 JSch 连接主机，设备密钥种子和主机配置（含输入的密码）用 Android Keystore 的 AES-GCM 密钥加密后保存。配对临时种子不持久化。草稿只留在内存。自定义片段与外观偏好保存在本机 WebView 存储中，请勿在片段中放密钥。文件上传到远端 ~/.heeler-uploads/，需自行管理留存。当前提供的是调试签名 APK，尚未进行生产安全审计或安卓真机验收，请勿用于高权限生产账户。

## GitHub Actions 测试和下载

[Android CI](.github/workflows/android.yml) 在推送到 main 或 master、拉取请求、合并队列及手动运行时执行同一套必测项目。工作流只需要读取仓库内容，使用 GitHub 托管的 Ubuntu 24.04 运行器。没有配置生产签名或发布到商店。

1. 登录 GitHub，在仓库里打开 **Actions → Android CI**，选择一次成功的运行。点摘要中的 **Download Android debug APK**，或在 **Artifacts** 下载以 `.apk` 结尾的文件。APK 保留 14 天。
2. 下载 **Heeler-test-reports**，解压后打开 `ci/pages/index.html` 查看页面截图。`ci/SHA256SUMS` 是同一次构建的 APK 摘要。测试记录和 Lint 报告保留 7 天，失败时也会尝试上传已有记录。
3. 插件与配对、[设备测试脚本的 51 个离线用例](tests/ci/device_gate.py)和[报告完整性测试](tests/ci/evidence_test.py)必须通过，Android 任务才会开始。Herdr 0.9.5 使用本地临时 SSH，验证[插件和用量](tests/functional/plugine2e.md)、[三版配对和真实过期](tests/functional/pairing030.md)。
4. 用同一对 APK 在三个全新 Android 15 模拟器上分别测试。主流程依次检查直输、页面与小组件、强停后的完整流程，再测试[SSH 通知和 16 次审批操作](tests/device/remote.md)。另两个模拟器分别运行虚拟后摄像头的二次解码和强停、熄屏、深度休眠下的六条通知。证据保存在报告中的 `ci/device/{direct,pages,full}`、`ci/camera` 和 `ci/idle`。虚拟相机测试不覆盖真机对焦和厂商相册。
5. 在 tmux 3.4 和 3.5a 各运行 5 轮并发恢复，另用 4 把独立密钥经 SSH 检查 APK 中的恢复脚本。打包前[核对测试证据](ci/evidence.py)，包括 5 种视口、200 张截图的 SHA-256、每种视口至少 19 个不同的断言及完整 APK 资源清单。日志或截图缺失会阻止上传 APK。

**合并保护**　工作流最后的 `Android CI gate` 检查每个任务都成功且 APK 已上传。失败、取消、跳过或缺少构建产物时不能得到通过结果。阻止合并还需在仓库设置中启用 GitHub 必需检查。管理员可在 [Settings → Rules → Rulesets](https://github.com/chaochaoxiaochao/HeelerAndroid/settings/rules) 导入[规则文件](ci/github-required-checks.json)，选择 Active 并保存。仅针对 `main`，要求分支跟上主分支并由 GitHub Actions 提交该检查。启用后通过拉取请求提交变更。

**安装提示**　每台临时运行器生成独立的调试签名。手机已有同包名且签名不同的版本时，Android 会拒绝覆盖更新。卸载会丢失本机密钥和配置，先确认能重新配对。仓库不包含签名密钥。

### 本地复现构建和主机端检查

Linux x86_64 需要 JDK 21、Android SDK 35、Node.js 24、OpenSSH Server、tmux、中文字体、Clang 和 LLD。设置好 JAVA_HOME、ANDROID_HOME，并将 LLVM 的 bin 目录加入 PATH。在普通用户拥有的目录运行，SSH 测试使用本机临时端口、测试密钥与临时目录。

```sh
npm ci --ignore-scripts
npx --no-install playwright install --with-deps --no-shell chromium
bash ci/deps.sh
bash cpp/build.sh
./gradlew --no-daemon assembleDebug assembleDebugAndroidTest lintDebug
KOTLIN_LIB="$(echo "${GRADLE_USER_HOME:-$HOME/.gradle}"/wrapper/dists/gradle-8.9-bin/*/gradle-8.9/lib)" bash cpp/test-host.sh
bash ci/test.sh
python3 ci/package.py
```

运行库按 `gradle/libraries.txt` 校验 SHA-256。测试包括配对协议、插件交互、SSH 回显、tmux 会话隔离、输入法、会话恢复和五种视口的页面检查。打包前校验 APK 签名、对齐、四种 ABI 和页面资源哈希。可直接安装的文件输出到 `build/dist/`。完整的 Herdr 后端联调需要额外安装对应工具，见 [扩展测试](tests/functional/README.md)。

## 构建

用 Android Studio 打开项目根目录。JDK 17 或 21，Android SDK Platform 35、Build Tools 35.0.0。工程内附 Gradle Wrapper 8.9 和 AGP 8.7.3 配置。首次 Gradle 构建需能下载插件及 Maven Central 运行库。

```sh
./gradlew assembleDebug assembleDebugAndroidTest
# build/outputs/apk/debug/HeelerAndroid-debug.apk
# build/outputs/apk/androidTest/debug/HeelerAndroid-debug-androidTest.apk
```

也可设置 JAVA_HOME、ANDROID_HOME 后使用 ./build.sh。脚本调用同一 Gradle 工程，另将应用复制到 build/Heeler.apk。项目使用 Kotlin 2.0.21。自建调试签名与分发测试包可能不同，卸载会同时删除本机设备密钥。

## 验证

0.2.9 的页面回归脚本在 `tests/pages` 下。仓库根目录执行以下命令，报告不需要联网。

```bash
for t in chat025 skills025 changes025 usage025 widget025; do node tests/pages/$t.cjs || exit 1; done
node tests/pages/fast-commit.cjs
node tests/pages/reference025.cjs /path/to/Heeler/docs/images ../QA-0.2.9/reference
node tests/pages/compare024.cjs /path/to/private/14-jpegs ../QA-0.2.9
```

中文直输的快速提交测试在 Chromium 通过输入法组合事件选择“你好”，分别立即按 Enter 和等待 30 毫秒再按 Enter。每组 30 次，检查终端字符顺序和次数。内置的 xterm.js 6.0.0 已修正组合结束后、下一轮事件循环前的按键处理。可执行 `node xterm-ime-patch.cjs /path/to/@xterm/xterm/lib/xterm.js` 从原始发布文件复现。仍需在手机上核对具体输入法。

第一组图像基准是上游四张 iPhone 图片。第二组需要编号为 1–14 的原始 JPEG，输出含原图的本地 HTML，避免公开发布。原始图片不会打包进应用。模拟器专项检查可以使用 `TEST_PAGES=1 ANDROID_SERIAL=emulator-5554 OUT=build/pages bash tests/device/run.sh`。小组件测试在进程内实际加载 Android RemoteViews，覆盖普通、紧凑和空状态，未替代各手机厂商的桌面测试。

- 本版新增 `node tests/pages/gestures.cjs`、`node tests/pages/keys023.cjs`、`node tests/pages/chat-actions.cjs` 和 `node tests/pages/resume.cjs`。依赖 Playwright 和 Chromium。触摸录屏脚本 `node tests/pages/click-video.cjs` 另需 ffmpeg。
- `node tests/functional/resume-race.cjs` 在独立的临时 tmux 服务器上让四个隔离客户端同时确认，检查实际执行次数、改名、UUID 大小写、回执丢失和退出后恢复。使用模拟 CLI，无需账号或网络。
- `bash tests/functional/resume-ssh/check.sh` 读取刚构建的调试 APK，也可附上安装包路径。四把临时设备密钥通过应用的 Remote.java 连接同一个本机 OpenSSH，两个回合共八次确认，检查仅启动一次模拟 CLI，七个冲突都能显示。
- `node tests/history.cjs` 需要 Linux、tmux 和 Python。用独立临时目录和模拟 CLI 测试两种历史记录读取及确认启动，无真实账户。

- `node tests/protocol.cjs` 使用 Node 22+，包含上游三版共 57 组配对码，并检查快照、tmux、引号、会话记录和终端探针。
- `npm install --no-save playwright@1.66.0` 后 `CHROMIUM=/usr/bin/chromium node tests/ui.cjs`。以手机视口渲染本地资源，覆盖演示交互及模拟原生桥接，使用上游 usage-v1 报告。测试截图保存在 /tmp。
- Linux、JDK 17+、OpenSSH、Python 3、org.json 20250517。运行 `JSON_JAR=/path/to/json-20250517.jar bash tests/test.sh`。临时回环 SSH 服务测试主机指纹拒绝、Ed25519 登录、命令、单跳、Unix socket 转发及 PTY 输入输出。Herdr 响应为测试桩。

- `node tests/chat/test.cjs`、`node tests/pages/capture.cjs` 和 `node tests/pages/reports.cjs` 分别测试输入及会话、五种屏幕尺寸、用量和 GitHub 缓存。`node tests/pages/input.cjs` 复测字体加载、窗口缩小、草稿与粘贴隔离、Shift、图标和同名工作区。可用 `node tests/host-controls.cjs` 验证工作树和插件相关逻辑。
- 真实本机 Herdr TUI、tmux、OpenSSH、SFTP 及插件联调见 tests/functional/README.md。Herdr Core 另用 tests/core/e2e.sh 和 tests/core/test.cjs。默认使用模拟分类和用量数据。可设置 CORE_TEST_VECTORS 为本地分类测试文件的绝对路径来复核额外用例。测试中的 Agent 是回显夹具，不需要真实模型账户。
- Android 测试程序仅用于没有用户主机数据的独立测试模拟器。先执行上面的 Gradle 命令，将 ANDROID_SERIAL 设为 adb devices 中的测试模拟器，运行 `bash tests/device/run.sh`。也可以在已有的空白模拟器上安装主 APK 和同签名测试 APK 后运行 `adb shell am instrument -w -r dev.heeler.test/dev.heeler.DeviceChecks`。运行结果和 PNG 默认导出到 build/device-checks/。若需验证 SSH 实现，可在已安装两个包的 Linux 测试环境运行 `bash tests/device/ssh.sh`。脚本只给临时设备公钥开放一条测试回显命令，退出时停止测试服务。
- 验证结果以随附 QA 包中实际测试日志为准。模拟器不代替真机。扫码、系统中文输入法候选、语音、文件选择器、Android 通知、实际模型账户与跨公网长连接等仍需专项验收。

授权与来源见 LICENSE、NOTICE 和 licenses/。

### 两种键盘输入的 SSH 回归

在装好 Playwright、Chromium 和上述 Linux 测试工具后运行 `JSON_JAR=/path/to/json-20250517.jar bash tests/keyfeed/run.sh`。项目路径要求同 tests/functional。脚本仅使用随机端口的回环 OpenSSH，强制执行固定回显程序并清理临时密钥。Chromium 打开应用页面，测试适配器将实际 xterm 按键和弹窗写入转给工程中的 Java Remote.Terminal。覆盖直接输入、12 次中文选词后立即回车的顺序及回显次数、中文多行草稿恢复后一次写入、关闭末尾回车再按 Enter。截图默认输出到 ../QA/keyfeed。该测试不调用物理输入法或 Android 原生桥。

### Android Studio 模拟器验收

在 Device Manager 建一个干净的虚拟设备，使用与开发机 CPU 匹配的系统镜像，开启硬件虚拟化。建议 Android 13 或以上和当前稳定版 WebView。测试不会清除用户数据。只对专用测试机运行，勿连接个人主机或使用真实账户。启动后可用下列方式运行预编译的两个 APK，替换为实际设备编号和文件路径。

```bash
adb devices
ANDROID_SERIAL=emulator-5554 OUT=build/check-029 bash tests/device/run.sh ../Heeler-Android-0.2.9-debug.apk ../Heeler-Android-0.2.9-test.apk
```

在空白 Android 15 模拟器上设置 `TEST_ALL=1`，并启用连接硬件键盘时仍显示软键盘，即可按 CI 顺序执行三组测试。过程中会强停测试应用，保留数据。扫码和通知扩展限于 GitHub 托管运行器。

专测首次进入与两种输入请设置 `TEST_DIRECT=1`，测试用触摸事件点开 Search、键盘、纸笔、切换键和发送箭头，用 Android 键盘事件输入测试串并检查键盘可见区域，保存六组截图。需 Android 11 或更新版本。

默认脚本核对设备测试结果和 23 个基本页面状态，启用 TEST_IME 后增加系统键盘状态，同时尽量导出窗口图和全屏图。Android 11+ 的测试设备开启软键盘后，可以在脚本前附加 TEST_IME=1 来验证真实 IME 的弹出与收起。WebView 渲染器退出时测试会失败，保存错误日志和能捕获的现场截图。自动测试以脚本设置输入框的方式模拟部分操作，候选词和触感要在物理手机上另验。两个 APK 安装完成后，另用 WEB_ECHO=1 ANDROID_SERIAL=emulator-5554 bash tests/device/ssh.sh 检查 Android WebView、Java 桥、本地临时 OpenSSH 到终端回显的往返。已知差异见 PARITY.md，配套 QA 目录含同源页面截图和设备记录。


附加测试入口见 tests/pages/startup.cjs、tests/pages/ime.cjs、tests/pages/directories.cjs、tests/host-plugin.cjs 和 tests/host-plugin-ui.cjs。tests/functional/target.cjs 使用本机真实 tmux 和 util-linux script，验证面板退出、焦点变化和服务重启。脚本只使用隔离的临时会话。
