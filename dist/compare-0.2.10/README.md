# Heeler 0.2.10 双端实测

左边是 iPhone 17 模拟器（iOS 26.5），右边是 Android 15 模拟器。点任意截图可以看原图。

[iOS 测试](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49078906128) · [Android 测试](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49084358892) · [安装包和离线对照](../README.md)

iOS 使用 [Heeler f9e3833](https://github.com/ZingerLittleBee/Heeler/tree/f9e383386fcfe94de1288caad96f97a770f0655e) 的演示入口，构建时做了三处 Xcode 26 兼容调整。Android 在安装 CI 测试包后操作「试用演示」。下载版与 CI 测试包来自同一提交，已核对 59 项界面资源。两者独立构建、分别签名。两端的会话、系统键盘、屏幕比例和示例数据不同。

两端按操作后的界面状态配对。相同页面仍可能有功能和布局差异。这里没有连接用户的远端主机，也没有用真机验证九宫格、动画和触感。

[Dracula、8 pt 与 16 pt 点选测试](custom/README.md) · [插件与配对实测](plugin/README.md) · [系统切浅色后草稿仍在（Android 15）](android/09b-light.png)

## 核对结果（19 组）

- **首次进入有差别。** iOS 展开草稿框，Android 默认直输。两端都先收起系统键盘。
- **两种输入可以互切。** 在直输模式点右侧键盘输入，在纸笔模式先写草稿，再点发送。这里的对话气泡负责切换整页。
- **草稿保留通过。** 输入 test123，收起键盘，切到对话再返回，两个系统上都保留原文。
- **还有差距。** 两个模拟器使用各自的演示数据。用量汇总范围、工具调用记录与原生字体仍有差别。

[Agent 列表](#s1) · [首次进入 Agent](#s2) · [直输待机](#s3) · [点右侧键盘](#s4) · [终端全键盘](#s5) · [快捷短语](#s6) · [技能](#s7) · [点纸笔](#s8) · [输入草稿](#s9) · [收起草稿键盘](#s10) · [切换至对话](#s11) · [返回终端](#s12) · [终端列表](#s13) · [用量](#s14) · [主机](#s15) · [主机详情](#s16) · [设置](#s17) · [外观](#s18) · [Agent 列表字段](#s19)

### 控件尺寸

按屏幕宽度 394 等比换算，表中为宽 × 高。读取 PNG 中相连的同色背景像素，计算外接矩形。边缘抗锯齿可能使测量略小。这些数值不代表设备上的点击热区。

| 控件 | iOS | Android | Android 高度差 |
|:---|---:|---:|---:|
| 首组设置卡片 | 362.6 × 307.8 | 364.1 × 300.6 | -7.2 |
| 主题卡片 | 362.6 × 184.6 | 364.1 × 180.2 | -4.4 |
| 快捷栏 Esc 键 | 37.2 × 29.4 | 36.5 × 28.8 | -0.6 |
| 全键盘 Esc 键 | 51.3 × 36.9 | 51.4 × 35.8 | -1.1 |
| 停止按钮 | 30.7 × 30.7 | 29.9 × 29.9 | -0.8 |
| 发送按钮 | 30.7 × 30.7 | 29.9 × 29.9 | -0.8 |

<a name="s1"></a>
## 01　Agent 列表

两端均在右上提供筛选、列表和新增。Android 默认合并会话，可在列表菜单中改为按主机分组。名称在第一行，类型、工作区与增减行数在第二行。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS Agent 列表](ios/01-agents.png)](ios/01-agents.png) | [![Android Agent 列表](android/01-agents.png)](android/01-agents.png) |

<a name="s2"></a>
## 02　首次进入 Agent

初次进入都收起系统键盘。iOS 先展示起草面板。Android 保留直输入口，点纸笔切换到起草模式。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 首次进入 Agent](ios/02-agent.png)](ios/02-agent.png) | [![Android 首次进入 Agent](android/02-agent.png)](android/02-agent.png) |

<a name="s3"></a>
## 03　直输待机

直输待机时可见快捷键、会话和纸笔入口。状态栏可显示分支、改动行数和延迟，具体内容取决于会话。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 直输待机](ios/03-direct.png)](ios/03-direct.png) | [![Android 直输待机](android/03-direct.png)](android/03-direct.png) |

<a name="s4"></a>
## 04　点右侧键盘

点右侧键盘，系统输入法在会话条下方展开。两端用的是各自的系统键盘。Android 已提交的字符写到终端，仍在组词的拼音留在输入法中。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 点右侧键盘](ios/04-keyboard.png)](ios/04-keyboard.png) | [![Android 点右侧键盘](android/04-keyboard.png)](android/04-keyboard.png) |

<a name="s5"></a>
## 05　终端全键盘

通过工具图标切换到六行终端键盘。底部是按键、技能、短语和外观，系统输入法在此时收起。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 终端全键盘](ios/16-keypad.png)](ios/16-keypad.png) | [![Android 终端全键盘](android/16-keypad.png)](android/16-keypad.png) |

<a name="s6"></a>
## 06　快捷短语

点引号气泡查看快捷短语。空列表会显示新建按钮。直输模式插入单行短语时不附带回车。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 快捷短语](ios/17-snippets.png)](ios/17-snippets.png) | [![Android 快捷短语](android/17-snippets.png)](android/17-snippets.png) |

<a name="s7"></a>
## 07　技能

点星形图标打开技能。两端演示会话的技能数据不同，这一页没有连接用户主机。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 技能](ios/18-skills.png)](ios/18-skills.png) | [![Android 技能](android/18-skills.png)](android/18-skills.png) |

<a name="s8"></a>
## 08　点纸笔

在直输时点纸笔，展开内嵌草稿框。Agent 正在工作且草稿为空时，右侧可显示红色停止键。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 点纸笔](ios/05-draft.png)](ios/05-draft.png) | [![Android 点纸笔](android/05-draft.png)](android/05-draft.png) |

<a name="s9"></a>
## 09　输入草稿

输入 test123，停止键切换为发送箭头，仍未提交。可继续编辑或切换页面。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 输入草稿](ios/06-text.png)](ios/06-text.png) | [![Android 输入草稿](android/06-text.png)](android/06-text.png) |

<a name="s10"></a>
## 10　收起草稿键盘

收起输入法后，两端保留起草框和未发送的 test123。分栏图标用于切回直输。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 收起草稿键盘](ios/07-dismiss.png)](ios/07-dismiss.png) | [![Android 收起草稿键盘](android/07-dismiss.png)](android/07-dismiss.png) |

<a name="s11"></a>
## 11　切换至对话

点右上角气泡进入对话，草稿仍保留。两端演示回复、代码段与工具记录不同。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 切换至对话](ios/08-chat.png)](ios/08-chat.png) | [![Android 切换至对话](android/08-chat.png)](android/08-chat.png) |

<a name="s12"></a>
## 12　返回终端

回到实时终端，仍是起草模式。两端都保留了 test123，没有自动发送。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 返回终端](ios/09-return.png)](ios/09-return.png) | [![Android 返回终端](android/09-return.png)](android/09-return.png) |

<a name="s13"></a>
## 13　终端列表

按工作区列出终端，旁边显示主机名。工具区提供筛选、分组和新建终端。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 终端列表](ios/10-terminals.png)](ios/10-terminals.png) | [![Android 终端列表](android/10-terminals.png)](android/10-terminals.png) |

<a name="s14"></a>
## 14　用量

用量页包括费用、限额、趋势和日历。iOS 默认汇总所有主机，Android 展示选中主机，金额来自不同演示数据。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 用量](ios/11-usage.png)](ios/11-usage.png) | [![Android 用量](android/11-usage.png)](android/11-usage.png) |

<a name="s15"></a>
## 15　主机

左上角可排序，右上角可扫码和新增。Android 可切换按名称排序与手动顺序。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 主机](ios/12-hosts.png)](ios/12-hosts.png) | [![Android 主机](android/12-hosts.png)](android/12-hosts.png) |

<a name="s16"></a>
## 16　主机详情

进入 Studio Mac 查看服务与连接线路。这里展示演示数据，实际安装、事件和配对由独立的 Herdr 任务验证。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 主机详情](ios/19-host-detail.png)](ios/19-host-detail.png) | [![Android 主机详情](android/19-host-detail.png)](android/19-host-detail.png) |

<a name="s17"></a>
## 17　设置

核对首组设置行、图标与说明的排列。两端的 GitHub 标签均为关闭状态。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 设置](ios/13-settings.png)](ios/13-settings.png) | [![Android 设置](android/13-settings.png)](android/13-settings.png) |

<a name="s18"></a>
## 18　外观

首次启动均跟随系统深色。浅色 Default、深色 Vesper，终端 JetBrains Mono 8 pt，对话系统 15 pt。自选的主题和字号会保留。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 外观](ios/14-appearance.png)](ios/14-appearance.png) | [![Android 外观](android/14-appearance.png)](android/14-appearance.png) |

<a name="s19"></a>
## 19　Agent 列表字段

列表中按主机管理展示字段。Android 也可从已启用的 Heeler 插件预览和导入兼容字段。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS Agent 列表字段](ios/15-fields.png)](ios/15-fields.png) | [![Android Agent 列表字段](android/15-fields.png)](android/15-fields.png) |

[截图 SHA-256 校验表](SHA256SUMS) · [复测脚本](reproduce/) · [已知差异](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/main/PARITY.md)
