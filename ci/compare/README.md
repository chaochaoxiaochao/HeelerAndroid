# Heeler 0.2.9 双端测试

[在线对照图](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/downloads/dist/compare-0.2.9/README.md) · [下载目录](https://github.com/chaochaoxiaochao/HeelerAndroid/tree/downloads/dist)

## 怎么复测

- 在 `ios-check` 分支的 `ci/ios/` 下维护 iOS 用例。该分支变更这些文件或对应工作流时，GitHub Actions 使用 macOS 运行原生模拟器。测试固定上游 [Heeler f9e3833](https://github.com/ZingerLittleBee/Heeler/tree/f9e383386fcfe94de1288caad96f97a770f0655e)，只在临时检出中调整三处编译兼容性，差异文件随结果保存。没有改动上游仓库。
- iOS 使用 `--demo-screenshots`、简体中文、深色外观。XCUITest 点选工作中的 Codex 会话，先切换输入方式，再检查工具键盘、短语、技能、起草、对话及各标签。后半段重新启动演示，使导航独立于前面的输入操作。每个状态保存原图和可访问性树，缺少控件或丢失草稿都会失败。
- Android 使用 [main 上的 DeviceChecks](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/de136934f6c93db1b8a721806a2f9ca4b1497b6e/tests/device/DeviceChecks.java)，在 Android 15 模拟器安装应用和测试 APK，进入演示会话。设备测试用触摸事件、系统输入法状态、回显和应用断言验证行为。页面回归另有 Chromium 测试。报告仅用 Android 全屏原图，保留系统栏和输入法。
- 两端演示主机、模型、主题和输入法不同。iOS 选择 Studio Mac 的 iOS App，Android 选择 Auth Service。对照按到达的界面状态配对，点击顺序可能不同。Android 另在 Search 验证直输、起草、拦截、取消与单次发送。演示不能验证真实 Host 的中断效果、插件同步或断线恢复。

## 从 CI 报告生成对照图

从两次成功运行下载 `Heeler-native-iOS` 和 `Heeler-test-reports`，分别命名为 `ios.zip` 和 `android.zip`。GitHub 的 CI 附件有保留期，已发布的对照原图另存于 downloads 分支。以下命令在此目录执行，需要 Python 3.10+、Node 20+ 和 Chromium。

```sh
npm install --prefix ./tools --ignore-scripts --no-audit --no-fund pngjs@7.0.0 playwright@1.66.0
export NODE_PATH="$PWD/tools/node_modules"
export CHROMIUM=/usr/bin/chromium
python3 render.py ios.zip android.zip 49078906128 49077162157 --out ./report
node check.cjs ./report
(cd report/compare-0.2.9 && sha256sum -c SHA256SUMS)
```

输出包括可离线打开的 HTML、同内容的 ZIP 和含 Markdown 的原图目录。HTML 用 390 和 1100 宽度测试。两端的截图须分别来自 1206 × 2622 和 1080 × 2400 屏幕。本工具针对 0.2.9 及固定上游版本，观察结论保存在 `observations.json`，更换场景后要人工复核。

## 尺寸读数

`measure.cjs` 读取原图，按目标背景色和位置寻找四连通像素，测量实色区域外接框。用原图中的长度乘以 394 再除以原图宽度。这个换算只用于比较相对尺寸，不代表设备的物理像素、点、dp 或实际点击热区。字形、系统输入法和触感不参与测量。

```sh
node measure.cjs report/compare-0.2.9/ios report/compare-0.2.9/android
```

## 验收待办

| 优先级 | 项目 | 后续验收 |
|---|---|---|
| 高 | 真机输入 | Android 中文九宫格、拼音候选、快速回车、切换输入法、联想替换和系统返回。核对远端实际收到字节及光标位置 |
| 高 | 真实主机与插件 | 连接同一测试主机，验证会话中断、插件安装与同步、断网恢复、切换主机和重试。覆盖真实 Claude、Codex 与 Pi |
| 中 | 终端与对话 | 统一主题、字号、会话数据后，比较分支、改动、键盘面板高度、工具调用、转场和状态栏 |
| 中 | 输入初始值 | iOS 默认起草，Android 当前默认直输。两端都核对重进会话时记住用户选择 |
| 中 | 信息架构 | 逐项对照终端筛选、主机排序、跨主机用量聚合、账号与通知 |
| 中 | 原生表现 | 实测 Android ARM64 与 iPhone 上的滚动、剪贴板、长输出、触感、旋转及分屏 |

截图配对和自动测试通过只表示所列场景可复现。未覆盖项保留在此表和 [PARITY.md](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/main/PARITY.md) 中。
