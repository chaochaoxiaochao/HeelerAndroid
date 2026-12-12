# PTY 输出的 Base64 编码

`Remote.Terminal` 为每次读取复用 8192 字节缓冲区。`NativePty.encode` 将有效前缀传给 JNI，生成带标准填充且无换行的 ASCII 数据。1024 至 8192 字节的块使用 JNI。更短或更长的块以及缺库情况走 Java。JNI 仅处理输出编码，不参与主机验证、密钥、SSH 协议、命令及输入。不同连接间没有共享的数据缓冲区。

## 构建

Gradle 从 `jniLibs/<ABI>/` 打包已编译的共享库。修改 `cpp/pty.cpp` 后，在项目根目录执行下列命令，再重新组装 APK。

```sh
export JAVA_HOME=/path/to/linux-jdk-21
export PATH=/usr/lib/llvm-19/bin:$JAVA_HOME/bin:$PATH
bash cpp/build.sh
```

复现环境为 Linux x86_64、Temurin 21.0.13.1+2 和 Debian Clang/LLD 19.1.7（含 libclang-common-19-dev）。代码只使用标准 JNI 函数表和编译器内置指令，不链接系统库。四种架构均以 API 28 为目标，ELF 段对齐为 16 KiB。arm64 使用 NEON，x86 和 x86_64 使用 SSSE3，ARMv7 使用标量实现。

## 验证

在 x86_64 Linux 上将 `KOTLIN_LIB` 设为 Kotlin 编译器 lib 目录或 Gradle 8.9 发行版的 lib 目录，再执行 `bash cpp/test-host.sh`。它针对全部 0 至 8192 字节前缀比对 JNI、Kotlin 与原 Java 输出，校验越界及无库回退，并分别测量默认 OpenJDK 和关闭 Base64 内建优化的 OpenJDK。两个模式都不能代表 Android 性能。

Android 上使用项目内的 `tests/device/run.sh`。日志 `PASS JNI PTY` 给出同一进程的原 Java 与 Kotlin 调 JNI 的分流路径的每块耗时中位数，单位为纳秒，越小越好。测试包含字符串构造和 JNI 开销，未计入 SSH、WebView 与绘制。其中 256 B 的 Kotlin 路径会回退至 Java。模拟器数据仅供趋势参考，不代表硬件加速或实际设备的性能。
