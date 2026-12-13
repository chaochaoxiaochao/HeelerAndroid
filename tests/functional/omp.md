# Oh My Pi 工具审批回归

在 Linux x86_64 上使用 OMP 19.6.0、Bun 1.4.5、tmux 3.5a、Node.js 24、Playwright 和 Chromium。上游 [Heeler f9e3833](https://github.com/ZingerLittleBee/Heeler/tree/f9e383386fcfe94de1288caad96f97a770f0655e) 提供 `plugin/helper/tmux/pipe-reader.js`。请使用可信的源码及 CLI。脚本会执行本仓库页面生成的 tmux 命令。

## 复现

在 HeelerAndroid 根目录安装测试依赖，确保 `bun`、`tmux` 和 `omp` 在 PATH 内。可使用官方 npm 包 `@oh-my-pi/pi-coding-agent@19.6.0` 的 `dist/cli.js` 或可执行的 `omp`。脚本需要本机回环端口、Unix socket 和 PTY。

```sh
npm ci
export HEELER_IOS=/absolute/path/to/heeler
export OMP_CLI=/absolute/path/to/omp
export CHROMIUM=/usr/bin/chromium
export OMP_QA="$(mktemp -d)"
node tests/functional/omp.cjs
```

`OMP_CLI` 默认从 PATH 查找 `omp`。直接指定 `dist/cli.js` 时调用 `bun --no-install`。设置 `OMP_QA` 后每例保留点击前的页面截图和原始 ANSI 读屏。四行 `PASS` 且退出码为 0 表示全部断言通过。

## 核验范围

每例都新建临时 HOME、工作目录、独立 tmux 服务和 OMP 交互进程。一个监听 127.0.0.1 随机端口的模型替身通过 OpenAI Chat Completions 发出固定的读或写调用。配置中的 `local-stub` 是无凭据的占位串。只开放本例所需的一项内置工具，读取显式设为 `prompt`。测试无需登录或公网模型。

测试用上游 Heeler 的 tmux 读取器采集 OMP 发出的 OSC 7501，核对 `@heeler-status` 从 `blocked`、`kind=permission` 变成 `done`。Chromium 打开应用的 `assets/index.html`，Playwright 点按移动页面的审批卡。通过本地 `Android.call` 替身执行应用实际生成的 tmux 清单、读屏和按键命令。打开卡片时应无按键，选择后只允许一次送键。还要核对对应的工具调用 ID、OMP 回传给本地模型的结果和磁盘内容。

| 用例 | tmux 按键 | 工具结果与文件 |
| --- | --- | --- |
| read-once | C-q | 回传 input.txt 的 READ-MARKER |
| read-deny | Escape | 回传 Tool call denied by user: read |
| write-once | C-q | result.txt 精确为 WRITE-MARKER，共 12 字节 |
| write-deny | Escape | 回传 Tool call denied by user: write，result.txt 不存在 |

测试使用 120×40 的默认动态终端。OMP 的启动图案和工作提示会变色，底部状态栏会刷新计时。读屏复核需要保留审批框内容和焦点，同时容许这些动画变化。测试未覆盖 Android 真机、SSH、远程模型、会话范围授权或窄屏。

[Android 设备流程](../device/remote.md)使用同一套模型和结果断言，改由 Android WebView 点击和应用自带的 SSH 连接送键。GitHub 托管运行器使用[独立依赖目录](../../ci/omp-fixture/install.sh)。
