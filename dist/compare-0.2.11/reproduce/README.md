# 复测 Heeler 0.2.11

[iOS 点击脚本](https://github.com/chaochaoxiaochao/HeelerAndroid/tree/f08824deebadfef67bd77b0c4138ffac3529f513/ci/ios)使用上游 f9e3833 和 iPhone 17 模拟器的简体中文深色演示。Android 在全新 Android 15 模拟器中启动演示，在 Auth Service 会话操作。两端演示数据不同，按界面状态配对。

从对应的 GitHub 运行记录下载 Heeler-native-iOS 和 Heeler-test-reports，命名为 ios.zip 和 android.zip。若 CI 临时文件已过期，可改用本目录上一级的原始 PNG 和校验表。

```sh
npm install --prefix ./tools --ignore-scripts --no-fund --no-audit pngjs@7.0.0 playwright@1.66.0
export NODE_PATH="$PWD/tools/node_modules"
export CHROMIUM=/usr/bin/chromium
python3 render.py ios.zip android.zip 49087797500 49087390801 --out ./report
node check.cjs ./report
(cd report/compare-0.2.11 && sha256sum -c SHA256SUMS)
```

## 测量原图

```sh
node measure.cjs ../ios ../android
```

工具读取未经缩放的 PNG。按控件颜色和位置寻找四连通实色像素的外接矩形，按屏宽 394 等比换算。结果用于比较不同屏幕下的相对尺寸，抗锯齿边缘和材质会影响读数。与直接比较逻辑坐标的 tests/pages/layout030.cjs 分开验收。脚本重建双端对照图和 HTML。系统主题切换、外观、用量与插件等单端截图见上层附件页。

## 自选外观

使用同一套浏览器依赖，把下面的路径替换成检出的 HeelerAndroid 项目的 assets 目录。脚本从空白浏览器配置进入演示，在设置中逐项选择，重载后再次进入终端和对话。

```sh
node preferences.cjs ./custom /path/to/HeelerAndroid/assets
```
