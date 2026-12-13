# Heeler Android 0.2.10 测试版

**[安卓手机直接下载 APK](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.10.apk)** · **[iPhone 下载 ZIP](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.10.zip)** · [SHA-256 校验值](SHA256SUMS)

支持 Android 9 及以上，需 Android System WebView 92 或更高版本。ZIP 只包含同一个 APK。在 iPhone 上可将 ZIP 存入「文件」并转发给安卓手机，在安卓手机解压安装。

下载版沿用 0.2.9 的调试签名，可直接升级。GitHub Actions 每次构建的临时签名可能不同。若手机提示签名冲突，请先保存配置和密钥，卸载会清除本机数据。

## 试用输入与外观

1. 点「试用演示」，打开一个 Agent。Android 初次使用默认直输，iOS 初次使用打开草稿。右侧键盘直接输入，纸笔打开草稿框，写完点箭头发送。右上角气泡用来切换对话页。
2. 输入草稿后收起键盘，切到对话并返回，检查草稿还在。演示数据只在本机回显。
3. 在「设置 → 外观」切换深浅色，核对终端与对话字体。全新安装跟随系统，浅色 Default，深色 Vesper。终端默认 JetBrains Mono 8 pt，对话默认系统字体 15 pt。升级保留之前的选择。
4. 在「主机 → 主机详情」查看 Heeler 插件版本、状态与操作结果。真实插件需要已连接的主机，演示数据无法验证连接。

## 实测记录

[19 组 iOS 与 Android 截图](compare-0.2.10/README.md) · [自选外观与字号](compare-0.2.10/custom/README.md) · [插件及配对测试](compare-0.2.10/plugin/README.md) · [下载离线对照报告](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.10-compare.zip)

解压对照报告后用浏览器打开 HTML，可离线翻页和放大原图。iOS 和 Android 均使用模拟器与各自的演示数据，系统字体、首屏模式和部分功能仍有差别。插件联调使用隔离的本地 SSH 服务。

[对应源码](https://github.com/chaochaoxiaochao/HeelerAndroid/tree/ad704ce382479d3e9a2baf6b55834919430b33b2) · [本次 Android 与插件 CI](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49084358892) · [iOS 模拟器记录](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49078906128) · [已知差异](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ad704ce382479d3e9a2baf6b55834919430b33b2/PARITY.md)

[0.2.9 APK](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.9.apk) · [0.2.9 对照](compare-0.2.9/README.md) · [0.2.8 APK](https://raw.githubusercontent.com/chaochaoxiaochao/HeelerAndroid/downloads/dist/Heeler-0.2.8.apk)
