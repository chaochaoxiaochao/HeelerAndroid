# Herdr TUI 官方插件端到端测试

在 Linux 普通用户下运行。验证环境为 Herdr 0.9.5、OpenSSH 10.0p2、Node.js 24、npm、JDK 21、Python 3、GCC 和 GNU coreutils。请确保上述工具以及 sshd 可从 PATH 直接运行。使用项目测试的 JVM 依赖和 org.json 20250517，并准备包含 plugin 与 heeler-pair/node_modules 的 Heeler-Host-Kit 0.13.0。

从项目根目录运行以下命令。

```bash
export HEELER_HOST_KIT=/absolute/path/to/Heeler-Host-Kit
export JSON_JAR=/absolute/path/to/json-20250517.jar
bash tests/functional/plugine2e.sh
```

临时目录默认建在项目根目录。若项目路径过长，可将 PLUGIN_TMPROOT 设为其他已存在的私有目录。路径须不超过 52 个 ASCII 字符，只能包含字母、数字、斜线、点、下划线或短横线。目录及其上级应满足 OpenSSH 的 StrictModes 检查。运行环境须允许回环连接、Unix 套接字和伪终端。

- 目标是仅监听 127.0.0.1 随机端口的临时 OpenSSH。每次创建新的主机、登记和设备密钥，使用临时 HOME、authorized_keys 和独立 Herdr 套接字。退出时自动清理。
- 使用完整的官方插件清单及随包依赖。先离线链接停用的插件，再通过 Android 的 plugin.enable 启用。Herdr 0.9.5 的启用操作不会立即执行启动钩子，本用例验证文件缺失的处理，再重启临时 Herdr。
- 用旧版 ID `herdr-mobile.pairing` 链接最小测试清单，事件命令仅运行 `/bin/true`。验证旧版启用时，先前生成的新版启用操作会被拒绝。新旧版同时启用后，在确认清理前停用新版，检查旧版继续运行。重新启用新版并完成清理后，检查 Herdr 注册表只剩原路径的新版且仍处于启用状态，旧版本地源文件保留。未运行历史版本的通知代码。
- 通过 Node VM 运行应用的 remote.js、plugins.js、reports.js，使用 Bridge.java 调用项目的 Remote.java 和 Jump.java。官方用量进程读取测试生成的 Claude 与 Codex JSONL 记录。临时编译的本地回显进程触发真实的 Agent 状态事件和两个插件钩子。
- 正常读取后暂时撤销临时 Codex 记录目录的访问权限。仅回拨插件用量缓存的生成时间以触发重新扫描，保留缓存内容和扫描进度。检查 Android 标记 Codex 读取失败，用量合计不含旧值，同时保留 Claude 的 137 个 Token。恢复权限后再次扫描，确认错误标记消失，Codex 恢复为 284 个 Token。此检查需要普通用户权限，root 可绕过目录权限。
- 用真实的 `config.toml` 和事件钩子刷新侧栏，核对默认前两行的字段、减淡样式和行距。状态由界面的状态环表示，第三行及 Codex 专属布局不并入默认行。
- 检查无工作区时异步配对错误的传递、已有工作区时插件命令成功、事件前后的侧栏字段读取，以及电脑端停用后拒绝旧操作。首次登记使用插件的配对函数与临时 SSH 主机指纹生成文本码。配对窗口测试以 Herdr 的动作完成日志为准，未验证二维码实际显示、相机或实机 WebView。
- 本测试不调用线上 Agent、GitHub 远程仓库、真实账单接口或推送服务。没有登记任何通知接收设备。钩子运行成功仅证明事件已被处理。

## 通过本地镜像验证托管安装

有完整生产依赖的独立 npm 缓存时，可再运行下列命令。该缓存目录需要含有与 Host Kit 的 package-lock.json 对应的 _cacache。另需 Git 2.28 或更新版本。

```bash
PLUGIN_OFFLINE_CACHE=/absolute/path/to/plugin-npm-cache bash tests/functional/plugine2e.sh
```

这个模式将 Host Kit 的运行源码、原版清单及锁文件放入临时 Git 仓库的 plugin 分支。脚本仅在临时 HOME 内设置 Git 的 insteadOf，且只允许 file 协议。Android 发出原始安装命令，Herdr 通过本地镜像检出，执行 npm ci。npm 设置为离线且省略开发依赖。脚本核对托管路径、安装内容、运行依赖及更新前读取的版本，随后测试停用、重新启用与完整的事件流程。Herdr 会将来源记录为 github，此处仅验证本地 Git 镜像，未向 GitHub 发起安装请求。测试收尾时清理临时仓库和缓存副本。
