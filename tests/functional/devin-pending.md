# Linux tmux 中的 Devin 未决调用

上游 Heeler 的 `TmuxChatTyping.swift` 说明 Devin 没有原生 tmux 状态钩子。Android 会在没有 `@heeler-status` 且出现对应审批菜单时查证当前请求。这个入口使用现有 SSH 连接和主机权限，在主机上运行隔离模式的 Python 3。Linux 主机需提供可读的 `/proc`、支持 `--ppid` 的 `/bin/ps` 和 Python 标准库 SQLite。云端或共享守护进程会话没有独立 ACP 写入进程时，请在终端操作。

查证参考 [Heeler f9e3833](https://github.com/ZingerLittleBee/Heeler/tree/f9e383386fcfe94de1288caad96f97a770f0655e) 的 `DevinSession+HostFiles.swift` 与 `integrations/devin/read-session.py`。它核对 tmux 窗格、前台进程组、工作目录、Devin 客户端及唯一的本地 ACP 子进程。只有子进程已打开、文件身份未变、内容准确记录其 PID 的会话锁才能指向会话。读取 `sessions.db` 时使用 `mode=ro` 和 `query_only`，保留读取已提交 WAL 数据的能力。

仅在主链末尾或主链末尾唯一的最新直接子节点存在一项可识别请求时，主机才返回绑定摘要和待核对的命令或写入预览。屏幕必须和该内容一致。摘要涵盖进程启动时间、锁和数据库文件身份、会话、节点、消息、调用 ID 和完整调用参数。审批发键前再次查询。如果绑定或屏幕已变，终止发送。

## 离线复现

在 Android 项目根目录运行。测试环境需 Linux、Node 24、GCC、Python 3、tmux、Chromium 和项目锁定的 Playwright。将 `HEELER_IOS` 指向上面指定的上游检出目录。

```bash
export HEELER_IOS=/absolute/path/to/Heeler
export CHROMIUM=/usr/bin/chromium
node tests/functional/devin-pending.cjs
```

脚本使用私有 tmux、临时 HOME、临时编译的 [C 进程](devin-pending.c) 和合成 SQLite 库，未设置 `@heeler-status`。使用上游真实命令、写入屏幕，写入目录替换为测试路径。合成进程只绘制屏幕、持有会话锁和记录字节，不执行屏幕中的命令。

2026-12-13 通过 27 个查证场景与 9 个界面场景。执行及写入各验证 Enter、Esc，共 4 次单字节写入。屏幕不匹配、点击前换请求、最后发键前换调用 ID、修改命令参数或文件内容共 5 个场景均为零字节。此测试未登录 Devin，未使用真实用户会话，也未验证厂商账号下的工具结果。
