# 通知投递与加密接收测试

在 Linux 上使用 Node.js 24、GNU coreutils 和 tmux 3.3+。需要允许本机回环、Unix 套接字和伪终端。将官方 Heeler 的 `plugin/`、`relay/` 检出到同一目录，版本与 Android CI 固定的 `f9e383386fcfe94de1288caad96f97a770f0655e` 一致。从 Android 项目根目录运行以下命令。

```bash
export HEELER_IOS=/tmp/heeler
npm ci --prefix "$HEELER_IOS/plugin" --ignore-scripts --omit=dev --no-audit --no-fund
PUSH_REQUIRE_ALL=1 bash tests/functional/push032.sh
```

CI 默认读取 `upstream/`，可复用已安装的运行依赖。离线执行时，若插件缺少依赖且锁文件一致，脚本可直接使用相邻 `../Heeler-Host-Kit/heeler-pair/node_modules`，也可用 `HEELER_HOST_KIT` 指定工具包。可用 `HEELER_TEST_TMUX` 指定 tmux 绝对路径。未设置 `PUSH_REQUIRE_ALL=1` 时，缺少 tmux 或 relay 会提示并省略对应测试。

脚本在临时目录运行上游插件、Core Helper、私有 tmux 和中继测试，验证防抖、偏好、会话隔离、已读抑制、失败重试与令牌清理。额外用例以模拟的 Herdr 状态调用真实通知钩子，经 `127.0.0.1` 将请求送入上游 Worker。模拟 APNs 对两台测试设备分别返回 410 和 200，核对注册表、重复事件、完整推送内容和每台设备的 AES-256-GCM 解密结果。独立 Node 接收测试还核对上游有效和无效向量。

测试使用公开样例或临时密钥，限制推送请求只能发往回环地址，拦截 Worker 对 APNs 的调用。没有向公网或手机发送推送。此测试不运行 iOS 扩展或 Android 接收服务，不能证明 Android 在后台或退出后收到远程通知。
