# 发布、安装和更新

push、打 tag、发 Release 都要用户明确同意，同意一次只管这一次。

## 三种安装方式

| | ① 检查更新 | ② Bot 聊天里的安装包 | ③ 手动安装 |
|---|---|---|---|
| 适合 | 已发布的版本 | 没发布的测试版 | 第一次装，或前两种不行时 |
| 包在哪 | GitHub Release | 用户的电脑 | 浏览器、微信、飞书或数据线 |
| 提示 | Agent 列表顶上“有新版 x.x” | 卡片上“安装包 · 点一下安装” | 没有 |
| 怎么到手机 | 手机先直连 GitHub，不行再由连着的电脑用 `curl` 下载，经 SSH 传来 | 只走现有的 SSH 连接 | 用户自己传 |

- ①②从 0.3.0-bot.1 起才有。更旧的版本只能用③升上来。②还要求 Bot 页能用，也就是 App 和 Pi Bot 的协议号一致。
- 自动检查：打开 App 约 9 秒后一次；之后切回 App 时，离上次满 12 小时才再查。失败不打扰用户。随时可以点“设置 → 检查更新”，失败会说原因。
- 正式版只收正式版，带 `-` 的测试版两种都收。点过“这版先不装”的版本不再提示。
- 安装前核对：包名、签名、`versionCode` 更大、不是调试包。①还核对 `SHA256SUMS` 和版本名。之后由系统弹窗，用户点“安装”。
- 失败或取消会删掉手机上的临时包。①在电脑上的临时目录 `~/.cache/heeler-update/` 也会删，②的原文件保留。

代码在 `assets/update.js`（顺序和提示）和 `src/dev/heeler/Updater.kt`（下载、核对、安装），测试是 `tests/device/update-e2e.sh`。

## 发一个测试版

1. 改版本：`build.gradle` 和 `AndroidManifest.xml` 里的 `versionCode` 加一，`versionName` 写成 `0.3.0-bot.N`。`assets/NOTICE.txt` 第一行也写着版本。带 `-` 的会发成 prerelease，不带的是正式版。发过的版本号不再用。
2. 检查：`tests/pages/bot.cjs`、`tests/device/bot-e2e.sh`、`tests/device/update-e2e.sh`、`./gradlew assembleRelease lintRelease`。
3. 提交后推分支，再推带说明的 tag。tag 必须是 `v` 加 `versionName`：

   ```bash
   git push origin feat-bot
   git tag -a v0.3.0-bot.N -m "v0.3.0-bot.N"
   git push origin v0.3.0-bot.N
   ```

4. `release.yml` 由 tag 触发，用固定证书签名并发布 APK、`SHA256SUMS` 和 `build-manifest.json`。它不跑功能测试，所以第 2 步不能省。
5. 核对：Release 标着 Pre-release；APK 的校验值和 `SHA256SUMS` 一致；签名 SHA-256 是 `2044b6f1ba7d8c591d9e29ee808f77bb04ffa657bcbae8474700556baa101a26`。

发坏了就修好再发下一个号，不改已发布的 tag。Android 不让直接装旧版：退回要先卸载，主机和密钥得重新添加。

## 和 Pi Bot 一起换

App 和电脑上的 `@maxiaochao/pi-bot` 协议号不同时，Bot 页只提示更新，终端和其他功能照常。

| App | Pi Bot |
|---|---|
| 0.2.19-bot.2 及以前 | 0.2.0 及以前 |
| 0.3.0-bot.1 起 | 协议 3，npm 上还没有（0.2.0 之后的版本） |

- Pi Bot 在 pi-toolkit 仓库，按那边 `AGENTS.md` 的“发布”做，不在本地 `npm publish`。先发 Pi Bot，再让用户装 App，Bot 页断开的时间最短。
- 电脑上更新：`pi update npm:@maxiaochao/pi-bot`，再运行 `/pi-bot install` 重启服务。App 里的更新按钮做的是同一件事，所以新版没发到 npm 之前，点了也没用。
- 从 0.2.0 升级：性格、项目和定时保留；任务和对话从空的开始，旧文件在 `~/.pi/agent/pi-bot/backup-0.2/`。换之前先确认没有任务在跑，并另存一份 `~/.pi/agent/pi-bot/`。
