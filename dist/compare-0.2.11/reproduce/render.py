"""Generate a portable HTML report and a GitHub gallery from both CI artifacts."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import struct
import subprocess
from zipfile import ZipFile, ZIP_DEFLATED

here = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("ios", type=Path)
parser.add_argument("android", type=Path)
parser.add_argument("ios_run", type=int)
parser.add_argument("android_run", type=int)
parser.add_argument("--allow-partial", action="store_true", help="Keep a partial result and show missing comparisons")
parser.add_argument("--out", type=Path, default=Path.cwd())
args = parser.parse_args()
out = args.out
gallery = out / "compare-0.2.11"
gallery.mkdir(exist_ok=True, parents=True)
root = 'https://github.com/chaochaoxiaochao/HeelerAndroid'
prefix = "Heeler-0.2.11-compare"
pages = json.loads((here / "observations.json").read_text())
states = []
files = {}
manifest = []
missing = []
markdown = [
    "# Heeler 0.2.11 双端实测",
    "",
    "左边是 iPhone 17 模拟器（iOS 26.5），右边是 Android 15 模拟器。点任意截图可以看原图。",
    "",
    "[iOS 测试](%s/actions/runs/%s) · [Android 测试](%s/actions/runs/%s) · [安装包和离线对照](../README.md)" %
    (root, args.ios_run, root, args.android_run),
    "",
    "iOS 使用 [Heeler f9e3833](https://github.com/ZingerLittleBee/Heeler/tree/f9e383386fcfe94de1288caad96f97a770f0655e) 的演示入口，构建时做了三处 Xcode 26 兼容调整。Android 在安装 CI 测试包后操作「试用演示」。下载版与 CI 测试包来自同一提交，已核对 59 项界面资源。两者独立构建、分别签名。两端的会话、系统键盘、屏幕比例和示例数据不同。",
    "",
    "两端按操作后的界面状态配对。相同页面仍可能有功能和布局差异。这里没有连接用户的远端主机，也没有用真机验证九宫格、动画和触感。",
    "",
]

def read_png(archive, side, key):
    name = key + '.png'
    path = name if side == 'ios' else 'ci/device/' + name
    if path not in archive.namelist():
        return None
    data = archive.read(path)
    assert data.startswith(b'\x89PNG\r\n\x1a\n') and len(data) > 2000, path
    w, h = struct.unpack('>II', data[16:24])
    assert w >= 720 and h >= 1200, (path, w, h)
    return {
        "file": side + '/' + name,
        "pixels": f"{w} × {h}",
        "digest": hashlib.sha256(data).hexdigest(),
        "src": "data:image/png;base64," + base64.b64encode(data).decode("ascii"),
    }

with ZipFile(args.ios) as ios, ZipFile(args.android) as android:
    for i, a, name, desc in pages:
        left = read_png(ios, 'ios', i)
        right = read_png(android, 'android', a)
        if not left or not right:
            missing.append(name)
            continue
        for k, info in [('i'+i, left), ('a'+a, right)]:
            if k in files:
                assert files[k] == info
                continue
            files[k] = info
            dest = gallery / info['file']
            dest.parent.mkdir(exist_ok=True)
            dest.write_bytes(base64.b64decode(info['src'].split(',', 1)[1]))
            manifest.append(info['digest'] + '  ' + info['file'])
        states.append([name, desc, 'i'+i, 'a'+a])
print("paired", len(states), "missing", missing)
assert states
if missing and not args.allow_partial:
    raise SystemExit("Incomplete pairs. Supply both complete artifacts.")
metrics = json.loads(subprocess.check_output([
    'node', str(here / 'measure.cjs'), str(gallery / 'ios'), str(gallery / 'android')
]))
def size(control):
    return f"{control['width']:.1f} × {control['height']:.1f}"

measurement_notes = {}
metric_rows = []
for key, metric in metrics.items():
    title = metric['title']
    left, right = metric['ios'], metric['android']
    left_size, right_size = size(left), size(right)
    delta = right['height'] - left['height']
    measurement_notes['i'+key] = f"{title}　iOS {left_size}　Android {right_size}"
    metric_rows.append(f"| {title} | {left_size} | {right_size} | {delta:+.1f} |")
for key in ('ios', 'android'):
    for state, metric in metrics.items():
        assert key[0]+state in files and metric[key]['screen'] == list(map(int,files[key[0]+state]['pixels'].split(' × ')))
        assert metric[key]['width'] >= 10
        if state=='16-keypad':
            # The digit 1 in the next row has the same fill but is narrower than Esc.
            assert 45 < metric[key]['width'] < 60
markdown.extend([
    f"## 核对结果（{len(states)} 组）", "",
    "- **首次进入有差别。** iOS 展开草稿框，Android 默认直输。两端都先收起系统键盘。",
    "- **两种输入可以互切。** 在直输模式点右侧键盘输入，在纸笔模式先写草稿，再点发送。这里的对话气泡负责切换整页。",
    "- **草稿保留通过。** 输入 test123，收起键盘，切到对话再返回，两个系统上都保留原文。",
    "- **用量与外观。** 两端都从所有主机切到 Build Server。外观页都设置为浅色 Vesper、深色 Dracula、终端 8 pt 和对话 16 pt。",
    "- **还有差距。** 两个模拟器使用各自的演示数据。工具记录的详细程度和系统字体仍有差别。",
    "",
])
if missing:
    markdown.extend(["本轮未取得双端对照图的状态包括" + "、".join(missing) + "。", ""])

markdown.extend([" · ".join(f"[{n}](#s{j})" for j,(n,_,_,_) in enumerate(states, 1)), "",
    "### 控件尺寸", "",
    "按屏幕宽度 394 等比换算，表中为宽 × 高。读取 PNG 中相连的同色背景像素，计算外接矩形。边缘抗锯齿可能使测量略小。这些数值不代表设备上的点击热区。", "",
    "| 控件 | iOS | Android | Android 高度差 |", "|:---|---:|---:|---:|",
    *metric_rows, "",
])
for j, (name, desc, k1, k2) in enumerate(states, 1):
    markdown.extend([
        f'<a name="s{j}"></a>',
        f"## {j:02d}　{name}", "",
        desc, "",
        "| iOS 26.5 | Android 15 |", "|:--:|:--:|",
        "| " + " | ".join(
            f'[![{side} {name}]({files[k]["file"]})]({files[k]["file"]})'
            for side, k in [('iOS', k1), ('Android', k2)]
        ) + " |", "",
    ])
markdown.append("[截图 SHA-256 校验表](SHA256SUMS) · [复测脚本](reproduce/) · [已知差异](https://github.com/chaochaoxiaochao/HeelerAndroid/blob/main/PARITY.md)\n")
(gallery / "README.md").write_text('\n'.join(markdown))
(gallery / "SHA256SUMS").write_text('\n'.join(sorted(manifest))+'\n')
report = json.dumps({"states": states, "images": files, "sizes": measurement_notes}, ensure_ascii=False).replace("<", r"\u003c")
template = (here / 'template.html').read_text()
page = template.replace('%%DATA%%', report).replace('%%IRUN%%', str(args.ios_run)).replace('%%ARUN%%', str(args.android_run))
page = page.replace('%%MISSING%%', '未取得双端截图的状态包括'+'、'.join(missing)+'。' if missing else '')
assert '%%' not in page
(out / (prefix + '.html')).write_text(page)
with ZipFile(out / (prefix + '.zip'), 'w', compression=ZIP_DEFLATED, compresslevel=9) as z:
    z.writestr(prefix + '.html', page)
print('archive bytes', (out / (prefix + '.zip')).stat().st_size)
