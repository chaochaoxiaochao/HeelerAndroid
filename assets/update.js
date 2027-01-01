"use strict";
// Updates the app from its GitHub releases. The phone looks up and downloads by itself; a connected computer does it only
// when the phone cannot, and hands the package over through SSH. A package the Bot delivered in the chat is installed the same way. The checks are in Updater.kt.
const updateState = { info: null, release: null, at: 0, running: false };
const updateHosts = () => hosts.filter((h) => h.online && !h.demo && !h.parent);
/** -1, 0 or 1 like a comparison. A version with a suffix comes before the one without. */
function compareVersions(a, b) {
  const parse = (v) => { const [core, ...rest] = v.replace(/^v/, "").split("-"); return [core.split(".").map(Number), rest.join("-").split(".").filter(Boolean)]; };
  const [x, xs] = parse(a), [y, ys] = parse(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1;
  if (!xs.length || !ys.length) return xs.length === ys.length ? 0 : xs.length ? -1 : 1;
  for (let i = 0; i < Math.max(xs.length, ys.length); i++) {
    if (xs[i] === ys[i]) continue;
    if (xs[i] === undefined || ys[i] === undefined) return xs[i] === undefined ? -1 : 1;
    const numbers = /^\d+$/.test(xs[i]) && /^\d+$/.test(ys[i]);
    return (numbers ? Number(xs[i]) < Number(ys[i]) : xs[i] < ys[i]) ? -1 : 1;
  }
  return 0;
}
/** The newest release with a package that is newer than `version`. A release build gets releases only, a test build also prereleases. */
function newerRelease(list, version) {
  const test = version.includes("-");
  return list.filter((r) => !r.draft && (test || !r.prerelease)).map((r) => {
    const apk = r.assets.find((x) => /^HeelerAndroid-.*-release\.apk$/.test(x.name)), sums = r.assets.find((x) => x.name === "SHA256SUMS");
    return apk && sums && { version: r.tag_name.replace(/^v/, ""), notes: r.body || "", url: apk.browser_download_url, size: apk.size, sums: sums.browser_download_url };
  }).filter((r) => r && compareVersions(r.version, version) > 0).sort((a, b) => compareVersions(b.version, a.version))[0] || null;
}
/** What GitHub wrote around the changes is not for the user. */
const plainNotes = (text) => text.replace(/<details[\s\S]*?<\/details>/g, "").replace(/^直接下载下方.*$/m, "").replace(/^\*\*Full Changelog.*$/gm, "").replace(/^#+\s*/gm, "").replace(/\s*(by @\S+)?\s+in https?:\/\/\S+/g, "").replace(/\*\*|`/g, "").trim() || "没有写改了什么";
/** Tries the phone's own connection, then every connected computer. Tells why when nothing worked. */
async function eachWay(work) {
  const why = [];
  for (const h of [null, ...updateHosts()]) {
    try { return await work(h); } catch (e) {
      const text = e.message || String(e);
      // These say something about the package, and another way brings the same one.
      if (/已取消|没有安装|正在安装/.test(text)) throw e;
      why.push((h ? "电脑「" + h.name + "」" : "手机自己") + "：" + (/exit|curl|status/i.test(text) ? "连不上 GitHub" : text));
    }
  }
  throw Error(why.join("\n"));
}
async function checkUpdate() {
  updateState.info ??= await call("updateInfo");
  const list = await eachWay((h) => call("updateList", { id: h?.id || "" }));
  updateState.at = Date.now();
  updateState.release = newerRelease(list, updateState.info.version);
  return updateState.release;
}
async function openUpdate() {
  sheet("检查更新", '<p role="status" data-testid="update-checking">正在查有没有新版…</p>');
  const panel = $(".sheet");
  try {
    const release = await checkUpdate(), now = '<p class="sub" data-testid="update-now">现在是 ' + esc(updateState.info.version) + "</p>";
    if (!panel.isConnected) return;
    if (!release) return sheet("已经是最新的", now + btn("好", dismiss, "primary"));
    sheet("有新版 " + release.version, now + '<div class="updateNotes selectable" data-testid="update-notes">' + esc(plainNotes(release.notes)) + "</div>" + tbtn("update-start", "更新（" + (release.size / 1048576).toFixed(1) + " MB）", runUpdate, "primary") +
      tbtn("update-skip", "这版先不装", () => { localStorage.updateSkip = release.version; dismiss(); refresh(); }, "plain"));
  } catch (e) { if (panel.isConnected) sheet("没查到", '<p class="selectable" data-testid="update-failed" style="white-space:pre-wrap">' + esc(e.message || String(e)) + '</p><p class="sub">现在的版本照常能用。</p>' + btn("再试一次", openUpdate, "primary")); }
}
const updateStages = { computer: "电脑正在下载", phone: "正在传到手机", check: "正在核对校验值和签名" };
window.updateProgress = (stage, done, total) => {
  const text = $('[data-testid="update-stage"]'), size = total || updateState.release?.size;
  if (!text) return;
  text.textContent = updateStages[stage] + (stage === "check" ? "" : "　" + (done / 1048576).toFixed(1) + " MB");
  // Two ways through the same bar: down to the computer, then over to the phone.
  const part = size ? Math.min(1, done / size) : 0;
  $(".updateMeter i").style.width = Math.round(100 * (stage === "check" ? 1 : updateState.through ? (stage === "computer" ? part / 2 : .5 + part / 2) : part)) + "%";
};
const runUpdate = () => {
  const { release } = updateState;
  return installPackage("正在更新到 " + release.version, (panel) => eachWay((h) => { if (!panel.isConnected) throw Error("已取消"); updateState.through = !!h; return call("updateFetch", { id: h?.id || "", url: release.url, sums: release.sums, version: release.version }); }), openUpdate);
};
/** A package of this app that the Bot delivered: it comes through the connection to that computer, without GitHub. */
const installFile = (h, path) => installPackage("正在取安装包", () => { updateState.through = false; return call("updateFile", { id: h.id, path }); }, () => installFile(h, path));
/** `fetch` brings a checked package to the phone and tells its version. The system then asks the user. */
async function installPackage(title, fetch, again) {
  let version;
  sheet(title, '<div class="updateMeter"><i></i></div><p role="status" data-testid="update-stage">准备下载…</p>' + tbtn("update-cancel", "取消", async () => { await call("updateCancel"); dismiss(); toast("已取消，现在的版本照常能用"); }, "plain"));
  const panel = $(".sheet");
  panel.dataset.busy = 1;
  try {
    updateState.running = true;
    // Closing the sheet is a way to cancel: nothing goes on that the user cannot see.
    const gone = setInterval(() => { if (!panel.isConnected) { clearInterval(gone); call("updateCancel"); } }, 300);
    try { version = await fetch(panel); }
    finally { clearInterval(gone); updateState.info = null; }
    if (!panel.isConnected) return void await call("updateClean", { id: "" });
    sheet("等你点安装", "<p>" + esc(version) + " 传到手机了，签名也对。在系统弹出的窗口里点“安装”。</p>" + '<p class="sub">第一次会先让你打开“允许安装应用”，打开后返回就行。装好后重新打开 Heeler，主机和密钥都还在。</p>');
    const how = await call("updateInstall");
    if (how === "installed") return;
    dismiss();
    if (how === "cancelled") return toast("没有安装，现在的版本照常能用");
    throw Error(how);
  } catch (e) {
    const text = e.message || String(e);
    if (/已取消/.test(text)) return;
    sheet("没有装上", '<p class="selectable" data-testid="update-failed" style="white-space:pre-wrap">' + esc(text) + '</p><p class="sub">现在的版本照常能用。</p>' + btn("再试一次", again, "primary"));
  } finally { updateState.running = false; }
}
const updateRow = () => { const r = updateState.release; return !r || localStorage.updateSkip === r.version ? "" : tbtn("update-row", '<span class="grow"><b>有新版 ' + esc(r.version) + "</b><small>点一下就更新</small></span>" + arrow, openUpdate, "botEntry", "有新版 " + r.version); };
// Looks once after the app is open and a computer had the time to connect, then twice a day. Quietly: a failure is told only when the user asked.
async function quietUpdate() {
  if (demo || document.hidden || updateState.running || Date.now() - updateState.at < 12 * 3600e3) return;
  updateState.at = Date.now();
  try {
    updateState.info ??= await call("updateInfo");
    if (await checkUpdate()) refresh();
  } catch {}
}
/** A crash or a lost connection can leave a package on a computer. It goes as soon as that computer is there again. */
async function tidyUpdate() {
  if (demo || document.hidden || updateState.running) return;
  updateState.info ??= await call("updateInfo");
  for (const id of [...updateState.info.leftover]) if (updateHosts().some((h) => h.id === id)) {
    await call("updateClean", { id });
    updateState.info.leftover = updateState.info.leftover.filter((x) => x !== id);
  }
}
if (window.Android?.hasUpdater?.()) { setInterval(() => tidyUpdate().catch(() => {}), 5000); setTimeout(quietUpdate, 9000); document.addEventListener("visibilitychange", () => setTimeout(quietUpdate, 4000)); }
