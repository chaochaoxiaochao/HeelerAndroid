# Android 15 模拟器点击记录

[双端截图](../README.md) · [插件与用量测试](../cases/README.md) · [实际测试代码](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/ac0ad9fa8fa4532dbcd19b3339a802ccf38b3f4b/tests/device/DeviceChecks.java)

在安装 CI 生成的 APK 后进入演示，用 Android 仪器测试点击和输入。下方是模拟器的全屏截图，输入法与导航栏由 Android 提供。演示终端只在本机回显。

| 首次打开 Agent | 点会话条右侧键盘，直接输入 direct026 |
|:--:|:--:|
| [![首次进入](01-default.png)](01-default.png) | [![直接输入](02-direct-ime.png)](02-direct-ime.png) |

| 纸笔打开空草稿 | 切到直输再返回，保留 draft026 |
|:--:|:--:|
| [![起草](03-composer-ime.png)](03-composer-ime.png) | [![草稿](04-draft.png)](04-draft.png) |

| 终端还有未提交文字时先确认 | 取消后可重新确认，发送只执行一次 |
|:--:|:--:|
| [![确认](04b-confirm.png)](04b-confirm.png) | [![发出](05-draft-down.png)](05-draft-down.png) |

## 草稿、外观和用量

输入 test123 后收起键盘，切换对话和终端，检查选区仍然存在。接着切换系统深浅色，检查同一终端对象与草稿。模拟器还实点了深色 Dracula、浅色 Vesper、终端 JetBrains Mono 8 pt、对话系统 16 pt，并在会话里验证实际渲染。

| 切到系统浅色 | 选定两种主题与字号 |
|:--:|:--:|
| [![系统浅色](09b-light.png)](09b-light.png) | [![自选外观](20-custom.png)](20-custom.png) |

| 选择主机 | 只看 Build Server |
|:--:|:--:|
| [![主机选择](21-hosts.png)](21-hosts.png) | [![单机](22-single.png)](22-single.png) |

返回「所有主机」后合计恢复原值。[查看所有主机](11-usage.png)
