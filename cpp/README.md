# 原生 PTY 过滤与编码

`Remote.Terminal` 为每次读取复用 65536 字节缓冲区，并在大流量突发输出时最多合并 8 毫秒。`NativePty.encode` 与 `NativePty.HerdrFilter.encode` 将有效前缀传给 JNI，在 C++ 中完成 Herdr 初始 4 KiB 探测序列剥离（支持跨块边界）与 SIMD Base64 编码（NEON / SSSE3），生成带标准填充且无换行的 ASCII 数据；再经由 Android `WebMessagePort` 直接投递到 WebView（握手前及测试环境回退到 `window.stream`）。`1024` 至 `65536` 字节的纯编码块以及所有长度 ≤ `65536` 的 Herdr 过滤块使用 JNI，其余或无库情况走 Kotlin/Java 回退。JNI 仅处理输出过滤与编码，不参与主机验证、密钥、SSH 协议、命令及输入；不同连接间没有共享的数据缓冲区。

## 构建

Gradle 从 `jniLibs/<ABI>/` 打包已编译的共享库。修改 `cpp/pty.cpp` 后，在项目根目录执行下列命令，再重新组装 APK。

需要 Linux、JDK 21、`clang++` 与 `lld`（支持 Android NDK LLVM 或 LLVM 18/19）：

```sh
JAVA_HOME=/path/to/jdk bash cpp/build.sh
```

脚本按 Android 15 要求的 16 KiB 页对齐构建 `arm64-v8a`、`armeabi-v7a`、`x86` 和 `x86_64`，不依赖 Android C/C++ 运行时库。

## 验证

在 x86_64 Linux 上将 `KOTLIN_LIB` 设为 Kotlin 编译器 lib 目录或 Gradle 8.9 发行版的 lib 目录，再执行 `bash cpp/test-host.sh`。它针对全部 0 至 8192 字节及多组最高 65536 字节长度比对 JNI、Kotlin 与原 Java 输出，校验越界、Herdr 跨块/边界探测剥离及无库回退，并分别测量默认 OpenJDK 和关闭 Base64 内建优化的 OpenJDK。两个模式都不能代表 Android 性能。
