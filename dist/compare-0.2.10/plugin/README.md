# 主机插件与配对实测

[返回双端截图](../README.md) · [安装包](../../README.md) · [GitHub Actions 运行日志](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49084358892/job/150986283642)

## 连接与数据

在隔离的 Linux 环境中启动 OpenSSH 与 Herdr 0.9.5。测试用 Android 项目的 Java 通信代码和 JavaScript 业务逻辑连接本机回环地址，运行官方 Heeler 0.13.0 插件。没有连接个人主机。

| 用例 | 实际执行 | 结果 |
| --- | --- | --- |
| [已链接的插件](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ad704ce382479d3e9a2baf6b55834919430b33b2/tests/functional/plugine2e.md) | 启用后回读状态、重启后的启动钩子、无工作区时的异步错误、Agent 状态变化、侧栏刷新、用量读取、配对动作和停用后拒绝访问 | 本地 14/14 |
| [托管安装](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ad704ce382479d3e9a2baf6b55834919430b33b2/tests/functional/plugine2e.sh) | 在空环境探测依赖，使用本地 Git 镜像和 npm 缓存安装，检查升级来源，再跑上述共用用例 | 本地与 CI 各 16/16 |
| [扫码与粘贴](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ad704ce382479d3e9a2baf6b55834919430b33b2/tests/functional/pairing030.md) | 从终端输出提取 v1、v2、v3 二维码，使用 ZXing 解码并与粘贴码核对。验证指纹错误、SSH 登记与登录、拒绝重放、撤销，以及等待 120 秒过期 | CI 通过 |

两套安装测试有共用步骤。用量测试读取合成的 Claude 和 Codex 日志。状态事件确实触发通知钩子，未验证手机收到推送。二维码交给应用的相机与相册回调，未使用实体摄像头、系统相册或 Android Keystore。

## 手机界面与确认流程

[界面测试](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ad704ce382479d3e9a2baf6b55834919430b33b2/tests/host-plugin-ui.cjs)使用 Chromium 加载应用资源，模拟与电脑端的通信。320 × 640、390 × 844、844 × 390 三个窗口均通过。这里保留中间尺寸的截图。升级和旧副本清理仅使用测试数据，未更改真实主机。

侧栏导入只识别默认前两行的工作区、Agent 类型与状态。自定义样式和排序尚未同步。

| 停用与版本信息 | 确认升级 |
|:--:|:--:|
| [![停用与版本信息](01-plugin-disabled.png)](01-plugin-disabled.png) | [![确认升级](02-confirm-update.png)](02-confirm-update.png) |

| 启用后核对版本 | 配对失败后不自动重试 |
|:--:|:--:|
| [![启用后核对版本](03-plugin-enabled.png)](03-plugin-enabled.png) | [![配对失败后不自动重试](04-no-retry.png)](04-no-retry.png) |

| 缺少 Node.js | 恢复环境后重查 |
|:--:|:--:|
| [![缺少 Node.js](05-node-missing.png)](05-node-missing.png) | [![恢复环境后重查](06-node-recovered.png)](06-node-recovered.png) |

| 发现旧版副本 | 清理前确认 |
|:--:|:--:|
| [![发现旧版副本](07-duplicate.png)](07-duplicate.png) | [![清理前确认](08-confirm-cleanup.png)](08-confirm-cleanup.png) |

| 导入字段前预览 | 侧栏读取失败 |
|:--:|:--:|
| [![导入字段前预览](09-sidebar-preview.png)](09-sidebar-preview.png) | [![侧栏读取失败](10-sidebar-error.png)](10-sidebar-error.png) |

