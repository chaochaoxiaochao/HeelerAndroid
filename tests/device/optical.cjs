// Generate a self-contained second-screen target. This process never talks to a phone.
"use strict";
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../..");
const kit = process.env.HEELER_HOST_KIT || path.join(root, "../Heeler-Host-Kit");
const qr = require(require.resolve("qrcode", { paths: [path.join(kit, "heeler-pair"), root] }));
const app = vm.createContext({ atob, TextDecoder });
vm.runInContext(fs.readFileSync(path.join(root, "assets/remote.js"), "utf8"), app);

async function card(label, index) {
  const addr = "192.0.2." + index; // TEST-NET-1
  const port = 2200 + index;
  const user = label.toLowerCase() + randomBytes(4).toString("hex");
  const fp = "SHA256:" + randomBytes(32).toString("base64").replace(/=+$/, "");
  const data = { addrs: [addr], port, user, fp };
  const code = "HERDR-PAIR:3:" + Buffer.from(JSON.stringify(data)).toString("base64url");
  // Check the same parser the app uses before presenting a test target.
  assert.deepEqual(JSON.parse(JSON.stringify(app.pairing(code))), data);
  const png = await qr.toDataURL(code, { margin: 4, scale: 10, errorCorrectionLevel: "M" });
  return `<section hidden>
    <img src="${png}" alt="测试码 ${label}">
    <div>
      <h2>扫码 ${label}</h2>
      <p>用 Heeler 扫描左侧二维码，核对“添加主机”中的地址、端口和指纹。</p>
      <p><code>${addr} · ${port}</code><br><code>${fp}</code></p>
      <label>把手机显示的 SSH 用户填到这里
        <input autocomplete="off" spellcheck="false" maxlength="9" data-expected="${user}">
      </label>
      <output aria-live="polite"></output>
      <p>在手机上关闭表单，检查没有新增主机。</p>
      <button disabled>${index === 1 ? "隐藏 A 码，准备重扫" : "隐藏 B 码，查看收尾步骤"}</button>
    </div>
  </section>`;
}

async function main() {
  const html = `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<title>Heeler · Android 相机测试</title>
<style>
  body { margin: 0 auto; padding: 3vw; max-width: 1120px; color: #16283a; background: #eff4f7; font: 17px/1.6 system-ui, sans-serif }
  header { color: #973810; font-weight: 650; margin-bottom: 2em }
  section:not([hidden]) { display: flex; align-items: center; gap: 4vw }
  img { width: min(50vw, 72vh, 600px); image-rendering: pixelated }
  div { min-width: 0; max-width: 36em }
  h2 { margin: 0 }
  code { overflow-wrap: anywhere }
  input, button { font: inherit; border: 1px solid #486579; border-radius: 8px; padding: .45em .8em }
  input { display: block; width: 12em; margin-top: 6px }
  button { background: #145966; color: white; cursor: pointer }
  button:disabled { opacity: .45; cursor: default }
  output { display: block; min-height: 1.6em; font-weight: 650 }
  @media(max-width: 760px) {
    section:not([hidden]) { flex-direction: column }
    img { width: min(90vw, 60vh) }
  }
</style>
<header>Heeler　/　Android 相机测试　·　请勿点击“连接并保存”</header>
<main>
  <section><div>
    <h2>先检查取消与后台恢复</h2>
    <p>在专用测试手机上打开“导入配对码” → “扫描二维码”，允许使用相机。先把镜头对准空白处，看到预览后点“取消”。</p>
    <p>再次打开扫描，回到手机桌面再切回 Heeler。两次都应回到导入页，预览已关闭，稍等几秒也没有弹出添加主机表单。</p>
    <p>重新打开扫描，等预览出现再显示二维码。</p>
    <button>显示 A 码</button>
  </div></section>
  ${await card("A", 1)}
  <section hidden><div>
    <h2>检查相机能否重新打开</h2>
    <p>再次进入“导入配对码” → “扫描二维码”。确认实时预览正常、没有重复出现 A 的表单。</p>
    <button>显示 B 码</button>
  </div></section>
  ${await card("B", 2)}
  <section hidden><div>
    <h2>两次输入的用户名均匹配</h2>
    <p>再打开一次扫描，按系统返回键。确认预览已关闭、导入页没有自动跳转、主机列表没有变化。</p>
    <p>请记录实际观察结果。此页面只能核对输入，无法检测手机相机状态。</p>
  </div></section>
</main>
<script>
  for (const button of document.querySelectorAll("button")) {
    const step = button.closest("section");
    const input = step.querySelector("input");
    if (input) input.oninput = () => {
      button.disabled = input.value !== input.dataset.expected;
      step.querySelector("output").textContent = !button.disabled ? "用户名匹配" :
        input.value.length === input.maxLength ? "不匹配，请核对手机表单" : "";
    };
    button.onclick = () => {
      step.hidden = true;
      step.nextElementSibling.hidden = false;
      window.scrollTo(0, 0);
    };
  }
</script>
</html>`;
  const directory = path.join(root, "build", "optical");
  fs.mkdirSync(directory, { recursive: true });
  const output = path.join(directory, "scan-" + randomBytes(5).toString("hex") + ".html");
  fs.writeFileSync(output, html, { flag: "wx" });
  console.log("已生成离线测试卡，尚未执行手机扫码。\n" + output);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
