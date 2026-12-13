# Heeler 0.2.9 双端实测

左边是 iPhone 17 模拟器（iOS 26.5），右边是 Android 15 模拟器。点任意截图可以看原图。

[iOS 测试](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49078906128) · [Android 测试](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49077162157) · [安装包和离线对照](../README.md)

iOS 使用 [Heeler f9e3833](https://github.com/ZingerLittleBee/Heeler/tree/f9e383386fcfe94de1288caad96f97a770f0655e) 的演示入口，构建时做了三处 Xcode 26 兼容调整。Android 在安装 CI 测试包后操作「试用演示」。下载版与 CI 包的应用字节码和资源一致，签名及 JNI 编译器版本不同。两端的会话、系统键盘、屏幕比例和示例数据不同。

两端按操作后的界面状态配对。相同页面仍可能有功能和布局差异。这里没有连接用户的远端主机，也没有用真机验证九宫格、动画和触感。

## 核对结果（19 组）

- **首次进入有差别。** iOS 展开草稿框，Android 默认直输。两端都先收起系统键盘。
- **两种输入可以互切。** 在直输模式点右侧键盘输入，在纸笔模式先写草稿，再点发送。这里的对话气泡负责切换整页。
- **草稿保留通过。** 输入 test123，收起键盘，切到对话再返回，两个系统上都保留原文。
- **还有差距。** 状态栏里的分支与改动、会话分组、用量汇总、主机操作入口及默认主题仍有区别。

[Agent 列表](#s1) · [首次进入 Agent](#s2) · [直输待机](#s3) · [点右侧键盘](#s4) · [终端全键盘](#s5) · [快捷短语](#s6) · [技能](#s7) · [点纸笔](#s8) · [输入草稿](#s9) · [收起草稿键盘](#s10) · [切换至对话](#s11) · [返回终端](#s12) · [终端列表](#s13) · [用量](#s14) · [主机](#s15) · [主机详情](#s16) · [设置](#s17) · [外观](#s18) · [Agent 列表字段](#s19)

### 控件尺寸

按屏幕宽度 394 等比换算，表中为宽 × 高。读取 PNG 中相连的同色背景像素，计算外接矩形。边缘抗锯齿可能使测量略小。这些数值不代表设备上的点击热区。

| 控件 | iOS | Android | Android 高度差 |
|:---|---:|---:|---:|
| 首组设置卡片 | 362.6 × 307.8 | 364.1 × 314.8 | +7.0 |
| 主题卡片 | 362.6 × 184.6 | 364.1 × 182.8 | -1.8 |
| 快捷栏 Esc 键 | 37.2 × 29.4 | 36.5 × 28.8 | -0.6 |
| 全键盘 Esc 键 | 51.3 × 36.9 | 51.4 × 41.6 | +4.7 |
| 停止按钮 | 30.7 × 30.7 | 29.9 × 29.9 | -0.8 |
| 发送按钮 | 30.7 × 30.7 | 29.9 × 29.9 | -0.8 |

<a name="s1"></a>
## 01　Agent 列表

两端右上都有筛选、列表和新增入口。iOS 演示把会话合在一列，Android 演示按主机分组，标题上方还有退出演示入口。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS Agent 列表](ios/01-agents.png)](ios/01-agents.png) | [![Android Agent 列表](android/01-agents.png)](android/01-agents.png) |

<a name="s2"></a>
## 02　首次进入 Agent

首次进入时两端都没弹出系统键盘。iOS 默认展开空草稿框，Android 默认显示终端快捷键。两个模式都可以切换。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 首次进入 Agent](ios/02-agent.png)](ios/02-agent.png) | [![Android 首次进入 Agent](android/02-agent.png)](android/02-agent.png) |

<a name="s3"></a>
## 03　直输待机

iOS 从草稿点分栏图标会立刻弹出键盘，这里再收起。两端都有快捷键和纸笔入口，iOS 还显示分支及改动行数。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 直输待机](ios/03-direct.png)](ios/03-direct.png) | [![Android 直输待机](android/03-direct.png)](android/03-direct.png) |

<a name="s4"></a>
## 04　点右侧键盘

两端都把系统键盘放在会话条下方，保留直输快捷键。iOS 用简体拼音，Android 用 Gboard 英文布局，未验证中文九宫格。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 点右侧键盘](ios/04-keyboard.png)](ios/04-keyboard.png) | [![Android 点右侧键盘](android/04-keyboard.png)](android/04-keyboard.png) |

<a name="s5"></a>
## 05　终端全键盘

点工具图标后，系统键盘被应用的全键盘替换。两端都有六行键位和四个底部标签，Android 的按键面板占屏更高。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 终端全键盘](ios/16-keypad.png)](ios/16-keypad.png) | [![Android 终端全键盘](android/16-keypad.png)](android/16-keypad.png) |

<a name="s6"></a>
## 06　快捷短语

点引号气泡，两端都显示「暂无快捷短语」和蓝色新建按钮。Android 的提示字号更大。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 快捷短语](ios/17-snippets.png)](ios/17-snippets.png) | [![Android 快捷短语](android/17-snippets.png)](android/17-snippets.png) |

<a name="s7"></a>
## 07　技能

点星形图标后，iOS 提示未找到技能并显示刷新入口，Android 列出示例命令。两端选择的 Agent 不同，未测试真实插件同步。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 技能](ios/18-skills.png)](ios/18-skills.png) | [![Android 技能](android/18-skills.png)](android/18-skills.png) |

<a name="s8"></a>
## 08　点纸笔

从系统键盘直输切到内嵌草稿，键盘仍展开。两端运行中的 Agent 在空稿时都显示红色停止按钮。Android 的输入框上方多一条拖动柄。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 点纸笔](ios/05-draft.png)](ios/05-draft.png) | [![Android 点纸笔](android/05-draft.png)](android/05-draft.png) |

<a name="s9"></a>
## 09　输入草稿

输入 test123 后，两端的停止按钮都变成发送箭头。iOS 当前主题为白底黑箭头，Android 为蓝底白箭头。这里没有点击发送。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 输入草稿](ios/06-text.png)](ios/06-text.png) | [![Android 输入草稿](android/06-text.png)](android/06-text.png) |

<a name="s10"></a>
## 10　收起草稿键盘

两端都保留未发送的 test123 和输入框。分栏图标用于切回直输，右侧键盘图标用于唤起输入法。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 收起草稿键盘](ios/07-dismiss.png)](ios/07-dismiss.png) | [![Android 收起草稿键盘](android/07-dismiss.png)](android/07-dismiss.png) |

<a name="s11"></a>
## 11　切换至对话

点右上角气泡。两端都保留 test123。iOS 顶栏浮在内容上方，正文含工具调用和耗时，Android 顶栏常驻并显示会话名。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 切换至对话](ios/08-chat.png)](ios/08-chat.png) | [![Android 切换至对话](android/08-chat.png)](android/08-chat.png) |

<a name="s12"></a>
## 12　返回终端

点对话页的终端图标。两端都返回同一会话，保留草稿模式与 test123，没有自动弹出键盘。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 返回终端](ios/09-return.png)](ios/09-return.png) | [![Android 返回终端](android/09-return.png)](android/09-return.png) |

<a name="s13"></a>
## 13　终端列表

两端都有工作区和新建终端入口。iOS 按工作区列出并标注主机，Android 演示先按主机分组，右上角少一个筛选入口。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 终端列表](ios/10-terminals.png)](ios/10-terminals.png) | [![Android 终端列表](android/10-terminals.png)](android/10-terminals.png) |

<a name="s14"></a>
## 14　用量

两端均展示费用、用量限额、趋势图和日历。iOS 默认汇总所有主机，Android 首屏只显示选中主机，金额来自不同演示数据。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 用量](ios/11-usage.png)](ios/11-usage.png) | [![Android 用量](android/11-usage.png)](android/11-usage.png) |

<a name="s15"></a>
## 15　主机

两端都有已连接分组、扫码和新增入口。iOS 左上角还有排序按钮，Android 演示为同一台主机显示多个服务标签。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 主机](ios/12-hosts.png)](ios/12-hosts.png) | [![Android 主机](android/12-hosts.png)](android/12-hosts.png) |

<a name="s16"></a>
## 16　主机详情

进入 Studio Mac。iOS 显示重新扫描、重新连接及服务检测提示。Android 演示展示三种服务，开关置灰。此页截图不能验证插件同步。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 主机详情](ios/19-host-detail.png)](ios/19-host-detail.png) | [![Android 主机详情](android/19-host-detail.png)](android/19-host-detail.png) |

<a name="s17"></a>
## 17　设置

首组设置的顺序一致。Android 文字较粗，底部选中标签的底色也不同。两端的 GitHub 标签在本次演示中都关闭。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 设置](ios/13-settings.png)](ios/13-settings.png) | [![Android 设置](android/13-settings.png)](android/13-settings.png) |

<a name="s18"></a>
## 18　外观

终端均为 JetBrains Mono 8 pt。iOS 演示跟随系统，深色主题为 Vesper，对话为 15 pt。Android 使用深色 Dracula 和 16 pt。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS 外观](ios/14-appearance.png)](ios/14-appearance.png) | [![Android 外观](android/14-appearance.png)](android/14-appearance.png) |

<a name="s19"></a>
## 19　Agent 列表字段

说明和两台主机入口一致。Android 标题下的行距较紧，主机名较粗，两张卡片的间距更小。

| iOS 26.5 | Android 15 |
|:--:|:--:|
| [![iOS Agent 列表字段](ios/15-fields.png)](ios/15-fields.png) | [![Android Agent 列表字段](android/15-fields.png)](android/15-fields.png) |

[截图 SHA-256 校验表](SHA256SUMS) · [复测脚本和待办](https://github.com/chaochaoxiaochao/HeelerAndroid/tree/ios-check/ci/compare)
