# 0.2.11 功能复测

[下载 Android 测试版](../../README.md) · [iOS 与 Android 模拟器原图](../README.md) · [测试范围与差异](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ac0ad9fa8fa4532dbcd19b3339a802ccf38b3f4b/PARITY.md)

## 插件与配对

[GitHub Actions 插件日志](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49087390801/job/150995961845) · [复测步骤](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ac0ad9fa8fa4532dbcd19b3339a802ccf38b3f4b/tests/functional/plugine2e.md) · [配对说明](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ac0ad9fa8fa4532dbcd19b3339a802ccf38b3f4b/tests/functional/pairing030.md)

使用官方 Heeler 0.13.0 插件、Herdr 0.9.5、独立临时目录和本机 OpenSSH，运行项目的 Java 通信代码和 JavaScript 业务逻辑。没有连接个人主机。两组用例有重叠。

| 测试 | 覆盖 | 结果 |
| --- | --- | --- |
| 已链接插件 | 启用后重新查询、插件启动、失败回调、通知和活动事件、侧栏刷新、停用后拒绝旧操作 | 本地 17/17 |
| 托管安装 | 本地 Git 镜像与 npm 缓存安装、版本探测和共用用例 | 本地与 CI 各 19/19 |
| 旧插件清理 | 用无副作用的旧 ID 清单注册。新版被禁用时保留旧版，正常清理只移除注册项，保留源码和新版 | 通过 |
| 部分用量读取失败 | 合成 Claude 与 Codex 日志，模拟 Codex 目录不可读，恢复权限后验证计数不重复 | 通过 |
| 三种配对码 | 真实命令行二维码经 ZXing 解码并核对粘贴码。验证 SSH 指纹、登记、重新登录、拒绝重用、撤销和等待 120 秒过期 | CI 通过 |
| 侧栏配置 | 上游 25 个有效样例、52 个诊断样例，与 iOS 一致采用默认两行的字段顺序、弱化效果和行距 | 通过 |

相机与相册入口接收了模拟回调，未使用实体摄像头。通知钩子执行成功，手机收取推送仍需实机验证。旧版测试没有运行历史版本的通知代码。

### 插件界面

以下截图均为 Chromium 触摸测试，加载与 APK 一致的界面文件。测试替身提供电脑端数据，截图与上面真实 SSH 日志分开。导入字段只在手动确认后生效。测试中自定义值 `<b>main</b>` 应原样显示，避免把主机内容当成 HTML。

| 发现旧版 | 清理前确认 |
|:--:|:--:|
| [![冲突](07-duplicate.png)](07-duplicate.png) | [![确认清理](08-confirm-cleanup.png)](08-confirm-cleanup.png) |

| 预览字段 | 确认后的 Agent 列表 |
|:--:|:--:|
| [![侧栏预览](09-sidebar-preview.png)](09-sidebar-preview.png) | [![侧栏显示](11-sidebar-list.png)](11-sidebar-list.png) |

[插件按钮和字段测试](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ac0ad9fa8fa4532dbcd19b3339a802ccf38b3f4b/tests/host-plugin-ui.cjs) 还覆盖取消导入、保留本机配置、过期结果、安装失败与 Node.js 恢复。测试窗口为 320 × 640、390 × 844 和 844 × 390。

## 账单与限额

[多主机用量用例](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ac0ad9fa8fa4532dbcd19b3339a802ccf38b3f4b/tests/pages/usage031.cjs)使用合成账单。两台主机读数有效，一台离线，一台读取失败。汇总结果为 21 美元和 210 个 Token。限额按主机与账户区分，多台主机的总数不会写入单机小组件。

| 合计与缺失提示 | 各账户的限额 |
|:--:|:--:|
| [![费用](01-all.png)](01-all.png) | [![限额](02-limits.png)](02-limits.png) |

| 单日明细 | 选择主机 |
|:--:|:--:|
| [![单日明细](03-day.png)](03-day.png) | [![主机](04-picker.png)](04-picker.png) |

## 工具记录与草稿

[会话测试](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ac0ad9fa8fa4532dbcd19b3339a802ccf38b3f4b/tests/pages/history031.cjs)使用合成的 Codex 与 Claude Code JSONL 记录。核对调用与返回配对、补丁统计、失败状态、翻页、轮次折叠和增量刷新。工具摘要不展示原始命令、路径或结果。

| 已完成轮次 | 展开中间步骤 |
|:--:|:--:|
| [![折叠](01-closed.png)](01-closed.png) | [![展开](02-expanded.png)](02-expanded.png) |

[选区测试](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ac0ad9fa8fa4532dbcd19b3339a802ccf38b3f4b/tests/pages/selection031.cjs)和[输入法测试](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ac0ad9fa8fa4532dbcd19b3339a802ccf38b3f4b/tests/pages/input029.cjs)核对含 emoji 的选区、语音取消、过期语音回调、切换会话以及选词后立即打开菜单。语音输入与[通知授权](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ac0ad9fa8fa4532dbcd19b3339a802ccf38b3f4b/tests/pages/status025.cjs)使用模拟回调。

