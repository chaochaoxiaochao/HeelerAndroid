# 指定字体与主题实测

[双端原图](../README.md) · [插件测试](../plugin/README.md) · [复测代码](../reproduce/preferences.cjs)

这里复测自选配置。按「设置 → 外观」进入页面，点选深色模式、浅色 Vesper、深色 Dracula，再点一次对话字号的加号。重载后验证设置页、终端渲染器与对话页的实际取值。浏览器加载了本次 APK 同源的资源，视口为 402 × 812，未计系统状态栏。下方五张图是 Chromium 触摸测试，演示数据只在本机回显。

| 项目 | 重载后的结果 |
| --- | --- |
| 模式 | 深色。亮色与暗色分别记住 Vesper 和 Dracula |
| 终端 | 已加载 JetBrains Mono，设置 8 pt，xterm 字号为 10.67 CSS px，背景为 `#282a36` |
| 对话 | 系统字体，显示 16 pt，对话区域的实际计算字号为 16 CSS px。系统字形和行距仍有平台差异 |
| 直输 | 打开 Agent，点键盘后可切换到六行终端键盘 |
| 起草 | 收起键盘后点纸笔，出现独立草稿框。图中没有模拟系统键盘 |

| 外观 | Agent 直输 |
|:--:|:--:|
| [![外观](20-preferences.png)](20-preferences.png) | [![直输](21-terminal.png)](21-terminal.png) |

| 终端全键盘 | 纸笔起草 |
|:--:|:--:|
| [![全键盘](22-keys.png)](22-keys.png) | [![草稿](24-draft.png)](24-draft.png) |

| 对话 | 完成轮次的折叠测试 |
|:--:|:--:|
| [![对话](23-dialog.png)](23-dialog.png) | [![折叠](../04-finished-turns.png)](../04-finished-turns.png) |

右下角是另一组 Chromium 测试，使用合成对话记录检查中间回复的折叠和展开。工具调用、补丁和后台任务的分组尚未完全对齐。

