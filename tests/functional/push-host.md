# Android 的 Herdr 远程通知测试

两组测试均从 Android 项目根目录执行。使用普通 Linux 用户、Node.js 20 或更新版本和 PATH 中的 Herdr 0.9.5。测试只访问临时 HOME 内的 Herdr，依赖就绪后可以断网运行。测试会创建临时目录和密钥，结束时自动清理，无须提供个人 SSH 凭据。

## 主机事件和订阅

```sh
PUSH_TEST_TIMEOUT=1 node tests/functional/push-host.cjs
```

这组测试创建默认会话和命名会话，使用真实的 `herdr pane report-agent` 触发 `pane.agent_status_changed`。它覆盖并发安装、重复安装、同名插件保护、订阅者隔离、瞬变与重复事件、补发、容量上限、停用、退订和进程退出。首个客户端断开后，第二个客户端继续接收通知。测试使用独立的同名窗格检查不同会话之间是否串流。

Herdr 0.9.5 的 `report-agent` 不能主动报告 `error`，该条用例用合成事件和本地替代的 `agent get` 响应调用安装后的钩子。日志容量用例预填 128 条测试记录，再用真实事件验证淘汰和补发。对官方插件的保护检查使用名为 heeler 的空操作插件与哨兵文件。官方通知代码与模拟 APNs 的独立测试见 [push032.md](push032.md)。

默认运行约 20 秒。设置 `PUSH_TEST_TIMEOUT=1` 会等待完整的 65 秒，验证不再应答的监听进程退出，同时另一个持续应答的连接仍在运行。

## Kotlin 与 OpenSSH

需要 JDK 21、Gradle 8.9 自带的 Kotlin 编译器与运行库、Python 3、GNU coreutils、OpenSSH 客户端与服务器。项目依赖沿用 `ci/deps.sh` 准备的 `libs/` 和 `build/host/json-20250517.jar`。已下载 Gradle 后，可以这样运行。

```sh
export PATH="/usr/sbin:$PATH"
export KOTLIN_LIB="$(echo "${GRADLE_USER_HOME:-$HOME/.gradle}"/wrapper/dists/gradle-8.9-bin/*/gradle-8.9/lib)"
PUSH_TEST_ROOT="$HOME" bash tests/functional/push-host-ssh.sh
```

可通过 `JSON_JAR` 指定本地 org.json 的 JAR。临时工作目录默认建在项目的 `build/` 下，路径过长时可将 `PUSH_TEST_ROOT` 指向没有空格的短路径。目录及其父目录需通过 OpenSSH 的权限检查。测试服务只监听 127.0.0.1，使用单次生成的主机密钥和设备公钥，并关闭密码认证与端口转发。

这组测试在 JVM 上编译项目的 `Remote.java` 与 `PushTransport.kt`，通过真实 JSch 通道发送原始脚本。测试只在接收进程上添加观察器，记录其 PID 和收到的心跳回执。断开首个 SSH 会话后，测试确认进程退出，再令同一窗格从运行切换为空闲。确认完成记录已在主机落盘后，新建的 SSH 会话从旧游标补发一次完成事件。最后从控制连接退订，核对监听进程的退出码 42 和主机清理结果。此测试不运行 Android 系统服务、通知栏或模拟器。

## 主机存储与行为

- 用户主动开启后才链接本地插件 `heeler-android-push`，文件位于 `$(herdr plugin config-dir heeler-android-push)/listener`。目录权限为 0700，文件权限为 0600。最后一台设备退订后解除插件链接并删除该目录。
- 会话与设备标识以散列保存。每个会话保留最近 128 条记录，每条包含游标、窗格、Agent 类型、状态、时间及用于去重的修订标记。主机不记录终端内容、标题、工作目录、SSH 私钥或手机推送令牌。日志没有单独的时间过期机制。暂停接收或断网时，已有的订阅会继续在主机上记录事件。
- 钩子在 5 秒防抖前后核对状态。对焦点窗格，只有本次状态序号等于有效的完成序号，才将空闲识别为完成。
- 监听通过现有 SSH 协议使用单独的双向通道。主机每 20 秒发送一次心跳，65 秒收不到回执或标准输入关闭时退出。重连仅补发保留范围内且在该设备注册后发生的事件。超出日志容量时，起始游标前移到仍可补发的第一条之前。
