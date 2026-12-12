# 页面回归

在项目根目录执行。环境需要 Node.js 22 以上、Playwright 1.66.0 和 Chromium。可用 CHROMIUM 指定浏览器路径。

```sh
node tests/pages/reports.cjs
node tests/pages/capture.cjs ../QA/pages
```

- reports.cjs 读取 usage-fixture.cjs 生成的模拟用量数据，验证金额与计数格式、重复日期拒绝和闰日显示。GitHub 请求使用模拟返回，检查跨主机、目录、PR 与 Issue、演示与真实模式以及异步响应隔离。
- capture.cjs 将请求映射到本地 assets，拒绝其他网络请求。五种视口各执行 40 个截屏场景、19 个交互断言，检查内容横向溢出、终端剩余高度、页面异常和测试期间资源变动。横向滚动条、终端缓冲区和省略文本不做容器溢出判断。
- 结果目录内的 index.html 可离线查看截图，results.json 记录环境、页面、脚本断言、异常与文件 SHA-256。测试程序失败时返回非零状态并保留已产生的截图。
- 这些是 Chromium 上的 APK 页面资源测试，不能代替 Android 系统级输入、Keystore、相机与网络集成测试。对照原版截图进行人工视觉检查，未使用像素一致性作为自动通过条件。

## iPhone 截图对照

本地复现使用 node tests/pages/compare024.cjs 原图目录 输出目录。原图目录有 1- 至 14- 开头的 591 × 1280 JPG。报告将内嵌用户提供的图片和应用演示数据，输出应保存在私有位置。输入法占位和系统状态栏不参与比较。此工具不会将图片加入 APK。

可分别执行 tests/pages/terminal024.cjs、settings024.cjs、hosts024.cjs。使用 Node.js 启动，检查终端和键盘、主题与字段、主机详情和服务切换。
