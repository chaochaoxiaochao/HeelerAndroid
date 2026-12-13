# Heeler Android 0.2.15 测试版

**[安卓手机直接下载 APK](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.15.apk)** · **[iPhone 下载 ZIP](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.15.zip)** · [SHA-256 校验值](SHA256SUMS)

支持 Android 9 及以上，需 Android System WebView 92 或更高版本。ZIP 只包含同一个 APK。在 iPhone 上可将 ZIP 存入「文件」并转发给安卓手机，在安卓手机解压安装。

下载版沿用 0.2.14 的调试签名，可直接升级。GitHub Actions 每次构建的临时签名可能不同。若手机提示签名冲突，请先保存配置和密钥，卸载会清除本机数据。

## 0.2.15 更新

- 点单条通知直达对应 Agent 的对话。打开前会重新确认主机、服务、窗格、终端及可用的会话标识。身份不符或旧记录缺少标识时会提示重新选择。不会接管终端、发送文字或自动批准操作。
- SSH 通知超出主机最近 128 条保留范围时，会在系统通知和「设置 → 通知」显示无法补发的条数。在设置中点提示可确认。一次离线补收超过 8 条时合并显示。已被主机淘汰的内容无法找回。
- 复测跨设备会话恢复。两版 tmux 上每组 4 个独立 SSH 客户端共发出 8 次请求，只启动一次。两端均应升级并使用同一账号、同一 tmux 服务器。
- 本次 Android 15 回归包括打开两个同类型 Agent、草稿恢复、失效通知拦截、冷启动定位，以及 129 条离线变更的模拟。原生测试在模拟器上完成。

[对应源码](https://github.com/chaochaoxiaochao/HeelerAndroid/tree/69c90573467d1facfd53dfb37a0236f496b8078b) · [完整 CI](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49123913779) · [缺失提醒示例](gap-0.2.15.png) · [确认提示示例](gap-dialog-0.2.15.png)

## 0.2.14 更新

- **恢复对话**　两台设备同时确认同一条 Claude Code 或 Codex 历史记录时，主机只新建一个存活的恢复窗格。另一台收到提示，核实归属后可点「前往 Agent」。多个匹配或无法确定时不会自动打开。浅色模式下恢复预览、搜索框和筛选项的文字已调清晰。
- **使用范围**　建议两端都升级。此保护适用于同一主机账号、同一 tmux 服务器和同一程序及会话 UUID。已测 tmux 3.4 和 3.5a。在终端内手动运行、程序内部切换的会话，以及其他后端或其他 tmux 服务器不共享这项保护。
- **验证**　四个独立 SSH 客户端同时确认，第一轮一个成功、三个冲突，第二轮四个冲突，合计只启动一次。测试使用本机 OpenSSH、真实 tmux 和模拟 Agent 命令。Android 15 模拟器按顺序执行直输、页面与小组件、强停后的完整流程。进程更换后核对设备公钥，另测 Activity 重建。

[对应源码](https://github.com/chaochaoxiaochao/HeelerAndroid/tree/6a396bb29aca397b2c6fc56e44943abdfa37f4d6) · [完整 CI](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49114307588) · [并发恢复测试](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/6a396bb29aca397b2c6fc56e44943abdfa37f4d6/tests/functional/resume-race.cjs) · [APK 经 SSH 测试](https://github.com/chaochaoxiaochao/HeelerAndroid/tree/6a396bb29aca397b2c6fc56e44943abdfa37f4d6/tests/functional/resume-ssh) · [已知差异](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/6a396bb29aca397b2c6fc56e44943abdfa37f4d6/PARITY.md)

## 0.2.13 历史记录

[旧版 APK](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.13.apk) · [旧版 ZIP](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.13.zip)

- **后台推送**　在「设置 → 通知 → 后台推送」点主机名，选择「开启并订阅」。需已连接的 Herdr TUI 主机，并能通过 SSH 使用 herdr 和 Node.js 20 以上版本。订阅会安装事件插件并保持 SSH 连接，请留意常驻通知、额外耗电和流量。可随时暂停。删除或更换主机前请先在线移除订阅。强行停止后需重新打开应用。tmux 和 Herdr Core 尚无此推送。
- **工具审批**　在「等待回应」中增加 OMP、OpenCode、Devin 和 Factory Droid 的快捷操作。只在能确认请求、焦点和目标时显示。无法确认时可进入实时终端。Devin 的 Esc 表示取消。
- **验证范围**　Android 15 模拟器已通过 SSH 后台收件、通知打开和移除订阅测试。另在模拟器经 SSH 操作 OMP 和 OpenCode，核对两个 CLI 的读写允许和拒绝。模型由本地测试程序提供。Devin 和 Droid 未登录，在模拟器经 SSH 做了 8 次终端回放。模拟后摄像头已连续两次识别同一张随机配对码。熄屏及 93 秒强制深度休眠期间各收到两条通知，强停期间的两条在手动启动后补齐。实体手机扫码、长时间锁屏及厂商省电策略仍待实测。

[对应源码](https://github.com/chaochaoxiaochao/HeelerAndroid/tree/9c8821cf43332e4fae20807062fb81b7bc225935) · [完整 CI](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49106328320) · [验证范围](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/9c8821cf43332e4fae20807062fb81b7bc225935/PARITY.md) · [Android 15 集成测试](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49101548186) · [虚拟后摄像头验证](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49102776728) · [强停与休眠验证](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49105610261)

## 试用新版

1. 点「试用演示」，打开一个 Agent。Android 初次使用默认直输，iOS 初次使用打开草稿。右侧键盘直接输入，纸笔打开草稿框，写完点箭头发送。右上角气泡用来切换对话页。
2. 输入草稿后收起键盘，切到对话并返回，检查草稿还在。演示数据只在本机回显。
3. 在「设置 → 外观」切换深浅色，核对终端与对话字体。全新安装跟随系统，浅色 Default，深色 Vesper。终端默认 JetBrains Mono 8 pt，对话默认系统字体 15 pt。升级保留之前的选择。
4. 在「主机 → 主机详情」查看 Heeler 插件版本、状态与操作结果。真实插件需要已连接的主机，演示数据无法验证连接。

5. 在「用量」页点右上角的「所有主机」，选中 Build Server，再切回全部查看汇总。
6. 在「设置 → Agent 列表字段」选中自己的主机，从已启用的插件预览字段配置。确认后回到 Agent 列表查看效果。

## 0.2.12 历史记录

[旧版 APK](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.12.apk) · [旧版 ZIP](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.12.zip)

修复部分审批菜单的选项识别、重复点击和已过期请求的处理，调整扫码取消和相机释放。可在演示中打开 Storefront，点右上角气泡进入对话，再点「等待回应」。无法确认选项时，请在实时终端手动处理。

此旧版仅支持前台状态提醒。 切到后台可能漏掉中间状态。实体手机扫码尚待验收。

[对应源码](https://github.com/chaochaoxiaochao/HeelerAndroid/tree/d97709e46936fe4c5e2aba127790c48b0b4c8e7b) · [Android 与插件 CI](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49094242674) · [虚拟相机与系统通知](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49094628776) · [Swift 测试](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49092541736)

## 0.2.11 历史记录

[旧版 APK](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.11.apk) · [旧版 ZIP](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.11.zip) · [22 组双端模拟器原图](compare-0.2.11/README.md) · [Android 输入与主题](compare-0.2.11/android/README.md) · [侧栏、插件与用量](compare-0.2.11/cases/README.md) · [下载离线对照报告](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.11-compare.zip)

解压对照报告后用浏览器打开 HTML，可离线翻页和放大原图。两端使用各自的演示数据。系统字形、首次输入模式和部分功能仍有差异。

[对应源码](https://github.com/chaochaoxiaochao/HeelerAndroid/tree/ac0ad9fa8fa4532dbcd19b3339a802ccf38b3f4b) · [Android 与插件 CI](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49087390801) · [iOS 模拟器记录](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49087797500) · [已知差异](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ac0ad9fa8fa4532dbcd19b3339a802ccf38b3f4b/PARITY.md)

[0.2.10 APK](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.10.apk) · [0.2.10 对照](compare-0.2.10/README.md) · [0.2.9 APK](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.9.apk) · [0.2.9 对照](compare-0.2.9/README.md) · [0.2.8 APK](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.8.apk)
