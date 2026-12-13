"""Assert demo states using captured, localized accessibility trees and real screenshots."""
from pathlib import Path
import sys
import re

folder = Path(sys.argv[1])
required = {
    "01-agents": ["Agent 列表显示方式", "筛选 Agent", "Polish the Attach experience"],
    "02-agent": ["工作中", "隐藏输入框", "停止", "显示键盘"],
    "02b-to-direct": ["显示输入框", "收起键盘"],
    "03-direct": ["显示输入框", "显示键盘"],
    "04-keyboard": ["显示输入框", "显示工具键盘", "收起键盘"],
    "16-keypad": ["显示 iOS 键盘", "控制键', Selected"],
    "17-snippets": ["快捷短语', Selected", "新建快捷短语"],
    "18-skills": ["技能', Selected", "显示 iOS 键盘"],
    "16b-controls": ["控制键', Selected", "显示 iOS 键盘"],
    "04b-system": ["显示工具键盘", "收起键盘"],
    "05-draft": ["隐藏输入框", "停止", "向 Agent 发送消息", "Keyboard Focused"],
    "06-text": ["隐藏输入框", "label: '发送'", "Keyboard Focused"],
    "07-dismiss": ["显示键盘", "隐藏输入框"],
    "08-chat": ["显示 Agent 终端"],
    "09-return": ["显示对话", "隐藏输入框"],
    "10-terminals": ["新建终端", "终端列表显示方式"],
    "11-usage": ["预估费用", "用量范围", "所有主机"],
    "12-hosts": ["添加主机", "扫码配对", "Studio Mac"],
    "19-host-detail": ["服务器", "重新扫描", "重新连接", "Studio Mac"],
    "13-settings": ["Agent 与账户", "通知", "外观"],
    "14-appearance": ["浅色模式", "深色模式", "JetBrains Mono"],
    "20-custom": ["浅色模式、Vesper", "深色模式、Dracula", "JetBrains Mono", "文字大小、8 pt", "文字大小、16 pt"],
    "21-hosts": ["Studio Mac", "Build Server", "所有主机"],
    "22-single": ["用量范围', value: Build Server", "预估费用"],
    "23-all": ["用量范围', value: 所有主机", "预估费用"],
    "15-fields": ["每台主机各自决定", "Studio Mac"],
}
issues = []
for state, markers in required.items():
    png = folder / (state + ".png")
    tree = folder / (state + ".txt")
    if not png.exists() or not tree.exists() or not png.read_bytes().startswith(b'\x89PNG\r\n\x1a\n'):
        issues.append(f"{state} missing capture")
        continue
    body = tree.read_text()
    for marker in markers:
        if marker not in body:
            issues.append(f"{state} expected {marker}")
    if state in ("06-text", "07-dismiss", "08-chat", "09-return"):
        if not re.search(r"TextView, .*label: '向 Agent 发送消息', value: test123(?:,|$)", body, re.M):
            issues.append(f"{state} draft was not preserved")
    if state in ("03-direct", "04-keyboard", "16-keypad") and "label: '向 Agent 发送消息'" in body:
        issues.append(f"{state} unexpected composer")
    if state in ("02-agent", "03-direct", "07-dismiss", "08-chat", "09-return") and "Keyboard Focused" in body:
        issues.append(f"{state} keyboard unexpectedly focused")
if issues:
    raise SystemExit("\n".join(issues))
print(f"PASS {len(required)} native screenshots and accessibility states, including draft retention")
