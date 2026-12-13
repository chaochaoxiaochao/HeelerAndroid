# 电脑配对插件与 Android 互通测试

使用 Linux 普通用户、Python 3.11 以上、Node.js 24、JDK 21、OpenSSH 客户端及 sshd、Herdr 0.9.5。工具须在 PATH 中。项目使用 libs 内的 ZXing、JSch 和 Bouncy Castle，另需 org.json 20250517。准备好含插件 0.13.0、独立配对程序 0.1.0 和运行依赖的 Heeler-Host-Kit。项目绝对路径最多 44 个 ASCII 字符，限字母、数字、斜线、点、短横线或下划线，且各上级目录应符合 sshd 的 StrictModes 要求。

从 Android 项目根目录运行以下命令。完整版等待一次真实的 120 秒过期。快速回归可去掉 `--expiry`，仍会验证应用对到期时间的判断。

```bash
export HEELER_HOST_KIT=/absolute/path/to/Heeler-Host-Kit
export JSON_JAR=/absolute/path/to/json-20250517.jar
python3 tests/functional/pairing030.py --expiry
```

1. 在伪终端直接启动随包的 `pair-popup.js` 和 `pair-cli.js`。分别生成默认配置 v1、自定义配置目录和命名会话 v2、独立主机 v3。v2 通过真实 Herdr 命令验证插件生成的启动脚本。测试进程将主机公钥读取重定向至本次生成的公钥，隐藏实际网卡，只提供回环地址。
2. 在内存中还原终端的二维码方块，使用项目所带 ZXing 的 RGB 和 YUV 亮度源分别解码，逐字核对按 c 输出的配对码。Node VM 运行应用的 remote.js 和 app.js。用解码结果模拟相机和相册回调，检查关闭表单后的延迟回调、粘贴、用户名或端口变动、指纹类型、登记密钥编码与到期时间。
3. 将表单产生的连接参数交给 JVM 中的应用 Remote.java。每版使用独立的本机 OpenSSH 进程、随机端口和临时密钥。验证指纹不符时拒绝连接、登记设备、设备重新登录、登记码不能重复使用、按 r 撤销后新登录被拒，以及待配对记录和登记记录清理。
4. 完整版额外让独立程序的二维码处于无人登记状态，直至过期。确认电脑端删除临时公钥，Android 导入表单拒绝同一过期码。

测试使用临时 HOME、authorized_keys 和状态目录，退出自动清理。只在本机回环连接，不调用外部服务。测试未启动 Android Activity、WebView 或硬件相机，也不覆盖系统相册和 Android Keystore。二维码来自终端输出，物理屏幕的对焦效果和拍摄角度仍需实机验证。Herdr 的插件启用和动作调用由单独的 plugine2e 测试覆盖。
