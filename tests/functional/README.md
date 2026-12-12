# 功能回归报告

2026 年 12 月 12 日，Linux x86_64。扩展集成测试 27 项通过，0 项失败。另跑了原有 57 个配对码向量、协议解析及 SSH 基线测试。原始断言输出见 [after.log](after.log)，修复前的首轮结果见 [before.log](before.log)。日志略去临时 SSH 地址、公钥摘要和进程记录。

## 用了哪些真实组件

- 连接目标是 127.0.0.1 上临时创建的 OpenSSH 10.0p2。用例每次生成新的测试主机、设备和登记密钥，使用临时 HOME、临时 authorized_keys、内部 SFTP 和隔离的 tmux 套接字。
- 使用 Herdr TUI 0.9.5 的无界面服务器和 tmux 3.5a。会话清单、工作区、终端附加、窗口大小、发送和读取走真实后端。模拟 Agent 是本机编译的回显进程，名为 codex，不会使用真实账号或产生模型费用。
- 使用 [Heeler f9e3833](https://github.com/ZingerLittleBee/Heeler/tree/f9e383386fcfe94de1288caad96f97a770f0655e) 的配对码编码、配对、登记和用量查询脚本。用量用例将插件链接到临时目录，忽略侧边栏、通知和构建钩子，确认隔离账号可读取用量结构。没有验证真实账单金额或服务端限额。
- 通过 Node vm 运行应用的 assets/remote.js。测试驱动 Bridge.java 将操作传给项目原有的 Remote.java 与 Jump.java。SSH、SFTP、PTY、Git、Herdr Unix socket 与 tmux 均在真实进程间工作。Claude、Codex 的 JSONL 为测试生成的记录。
- 这组测试不运行 Android Activity、Keystore、系统权限、相机、语音或 WebView，不能代替设备验收。没有使用用户的真实主机、历史对话或在线 Agent。未覆盖跨网络断线、长期运行、多进程竞态、实机输入法或全部后端组合。

## 首轮发现与复测

在 Herdr 0.9.5 上，刚创建的 Agent 已出现在清单中，但 launch_pending 仍为 true。首次发送被拒绝，首轮 19/20 项通过。应用改为保留 RPC 错误码，仅对 agent_not_ready 进行有限重试，并在重试前复核目标。恢复原有的首次发送时序后，同一测试已通过。还验证了 tmux 单行中文及引号可以到达预期 Agent，旧 PID、失效的前台身份、受阻状态和控制字符不会写入终端。

## 复现

使用 Linux 普通用户、JDK 21、Node 24、Python 3、Bash、GCC、Git、OpenSSH 客户端及 sshd、tmux 3.5a 和 herdr 0.9.5。工具需已在 PATH 中。使用短的绝对项目路径，仅含 ASCII 字母数字、斜杠、点、短横线或下划线。项目路径的上级目录需符合 OpenSSH StrictModes 所有权要求，例如不要放在 /tmp 下。测试会在项目根目录创建 fixture.* 临时目录，结束时自动清理。

```bash
# 进入 HeelerAndroid 项目根目录
export HEELER_IOS=/absolute/path/to/Heeler
export JSON_JAR=/absolute/path/to/json-20250517.jar
bash tests/functional/run.sh
```

HEELER_IOS 为上述 iOS 仓库的对应提交，JSON_JAR 为 Maven Central 发布的 org.json:json:20250517。若使用官方 Linux x86_64 的 herdr 0.9.5，本次官方发行清单给出的二进制 SHA-256 为 14d9e8bc8b4a9e0118d77c32266f76d461f09b40342eb23752960bd89f59929d。运行需允许本机回环连接、PTY 和 Unix socket。失败时检查脚本退出状态和 FAIL 行。

