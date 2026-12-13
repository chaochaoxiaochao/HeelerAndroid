# Android 经 SSH 接收事件、操作审批

[设备检查](PushChecks.java)在空白 Android 15 模拟器中运行。测试使用构建出的应用和真实 WebView、JSch、Android Keystore 与系统通知。主机端由[测试脚本](../../ci/push-emulator.sh)在 GitHub 托管 Linux 运行器中启动。OpenSSH 只监听回环地址，用一次性主机密钥、设备公钥及 ADB 反向转发。密钥和测试主目录不进入上传清单。

## 后台推送

1. 连接已知指纹的临时服务器，发现 Herdr 0.9.5。通过设置页订阅，等待插件安装、单独的 SSH 连接和“已连接”状态。
2. 按 Home，验证 Activity 不可见且 WebView 的 `document.hidden` 为真。通过主机上的 `herdr pane report-agent` 报告等待、运行和空闲。此处人为产生状态，后续插件钩子、SSH 和 Android 通知处理使用正式实现。
3. 查询 NotificationManager。分别验证等待和完成通知的频道、私密性、文案和数量。使用完成通知的 PendingIntent 打开应用，退订后核对插件和本机通知清理。此项没有手指点系统通知栏。常规设备测试中的本地通知另有系统界面点击检查。

## 工具审批

[Android 15 模拟器的 16 次操作记录](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49101548186)可在 GitHub Actions 的设备测试步骤中查看。测试用主机上的标记文件协调一次临时请求，手机通过正式的 tmux 清单发现面板。测试控制器打开其对话，在 WebView 内点按“等待回应”和审批按钮。出站按键通过应用生成，测试程序不会转发按键。条目只考虑单次授权。用户看到的工具请求由下列方式产生。

| 工具 | 请求 | 成功条件 |
| --- | --- | --- |
| [OpenCode 2.5.1](../functional/opencode.md) | 分别允许和拒绝读取、写入 | 核对 SQLite 工具状态、永久授权表、文件、模型收到的读取结果与上游 Helper 上报的状态 |
| [OMP 19.6.0](../functional/omp.md) | 分别允许和拒绝读取、写入 | 核对工具调用 ID、回传内容、磁盘文件和上游 Helper 上报的状态 |
| [Devin](../functional/droid-devin.md) | 执行或写入，分别允许和取消 | 使用固定上游屏幕样本和模拟状态。私有伪终端只收到 0d 或 1b 单个字节 |
| [Factory Droid](../functional/droid-devin.md) | 执行或创建，分别允许和拒绝 | 用上游钩子写入测试状态。私有伪终端只收到 0d 或 1b 单个字节 |

前两种工具在临时目录中真实执行。模型固定为本机回环服务，不发送个人信息和第三方 API 请求。后两种只回放，不运行样本内的命令，无法替代登录后的工具验证。测试环境下载 OMP 所需 Bun、原生包和 CLI 时核对 SHA-512，辅助依赖使用独立锁文件，关闭 npm 安装脚本。测试结束后删除一次性目录。

## 虚拟后摄像头输入

在 GitHub Actions 手动运行 Android CI 时选择 `cameraFeed`。独立的 Pixel 模拟器把[本机随机生成的配对图](../../ci/CameraFeed.java)作为虚拟后摄像头画面，应用从正常的相机预览识别并填写表单。[检查](ScannerChecks.java)要求连续两次从配对入口进入扫描，打开不同的扫码窗口，核对随机用户、地址、端口和指纹，关闭后相机已释放且主机列表为空。这一流程不执行连接或保存操作，不调用配对回调或传入预览字节。它无法验证真实镜头与屏幕之间的光学过程。

[实测记录](https://github.com/chaochaoxiaochao/HeelerAndroid/actions/runs/49102776728)使用 Android 15、Pixel 6 模拟器。当前虚拟传感器从横图边缘取景。测试源图在两侧各放一份相同的码，取景内只有一份。两次重开读的是同一张图，切换不同图案仍应通过实机验收。

默认推送构建使用另一组模拟器检查，检验失败重试、取消时迟到的结果及旋转、反色、破损的输入。实体手机必须另外进行[光学验收](physical.md)。
