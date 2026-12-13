# Devin CLI 与 Factory Droid 审批回放

[回放脚本](droid-devin-pty.cjs) 使用项目的 `assets/index.html`、移动视口 Chromium 和私有 tmux。它核对审批卡片的内容、可点操作、最后一次读屏和实际到达伪终端的字节。Android 原生桥由本机命令执行器代替，前台程序是独立的字节记录器。目标命令、文件和模型均不执行。

## 复现

Linux 上需安装 Node 24、Python 3、tmux、Chromium、GNU coreutils 和项目锁定的 Playwright。将 `HEELER_IOS` 指向可信的 [Heeler f9e3833](https://github.com/ZingerLittleBee/Heeler/tree/f9e383386fcfe94de1288caad96f97a770f0655e) 完整检出目录。脚本会读取该仓库的 ANSI 样本并运行它的 Droid 状态写入函数。测试需要私有 Unix 套接字和 PTY，无需厂商账号。以下命令在 Android 项目根目录执行。

```bash
export HEELER_IOS=/absolute/path/to/Heeler
export CHROMIUM=/usr/bin/chromium
node tests/functional/droid-devin-pty.cjs
python3 -I -B "$HEELER_IOS/scripts/test-droid-hook.py" -v
python3 -I -B "$HEELER_IOS/scripts/test-devin-session.py" -v
```

## 2026-12-13 实测范围

在 tmux 3.5a 和 Chromium 156 下，应用测试 52 个场景全部通过。使用 `Tests/HeelerTests/ChatFixtures/screens` 下 15 份 Devin、23 份 Droid 样本。每次选择重新启动记录器，Devin 写入样本中的授权目录替换为本次测试的临时工作目录。

| 样本 | 一次允许 | 另一项 |
| --- | --- | --- |
| `devin-exec`、`devin-write` | Enter，单字节 `0d` | 取消，Esc，单字节 `1b` |
| `droid-execute`、`droid-create` | Enter，单字节 `0d` | 拒绝，Esc，单字节 `1b` |

- 以上 4 屏共 8 次单键写入。其余 34 屏只提供实时终端入口，发送 0 字节，包括 Devin Project、折行命令、Droid MCP 和窄屏截断的创建提示。
- 另 5 次验证去色、两个焦点、授权目录不一致、缺少轮次和审批种类错误，均无快捷键。最后 5 次在发键前替换作用域、命令、仅 ANSI 焦点、文件内容或轮次。tmux 端校验拦截全部 5 次，记录器均未收到字节。
- Droid 审批用例调用 `integrations/droid/heeler-droid.py` 的 `tmux_status`，用模拟生命周期和会话记录写入真实 tmux。Devin 在该上游版本没有 tmux 状态钩子，测试手工写入 `@heeler-status`。Linux tmux 还可使用[无钩子的未决调用查证](devin-pending.md)，另有独立测试。
- 独立运行上游脚本时，Droid 3 项通过，仅 Darwin 可用的 1 项在 Linux 跳过。Devin 8 项通过。这些脚本分别检查状态写入、进程识别和本地会话读取。Android 按键回放没有核验真实模型的待处理调用 ID。

## 官方程序检查

额外使用临时 HOME 和空目录启动与上游样本对应的公开 Linux x64 版本。下载包已比对 [Devin 官方清单](https://static.devin.ai/cli/3000.15.14/manifest.json) 和 [Droid 官方 SHA-256](https://downloads.factory.ai/factory-cli/releases/1.21.1/linux/x64/droid.sha256)。

- Devin 3000.15.14 显示登录方式选择页。
- Droid 1.21.1 配置本机回环地址的[自定义模型](https://docs.factory.com/model-independence/byok.md)后仍提示登录 Factory 账号，本机探针请求数为 0。厂商[离线部署说明](https://docs.factory.com/enterprise/airgapped-deployment.md)注明免登录构建仅适用于企业定制部署。

未登录，未使用真实凭据，也未对外部模型发起审批。以上结果不能证明真实 CLI 已完成工具操作、Android 设备经 SSH 的全链路行为或永久授权的效果。

[Android 设备流程](../device/remote.md)另外在模拟器上经 SSH 对以上四份可操作样本进行八次单键回放。它同样不启动已登录的外部工具。
