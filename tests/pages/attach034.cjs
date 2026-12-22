/* Composer attachment pills: progress, failure, removal and prompt composition. */
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const output = process.env.ATTACH_QA || "build/ci/attach";
fs.mkdirSync(output, {recursive: true});

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM,args:["--no-sandbox"]});
  try {
    const page = await browser.newPage({viewport:{width:394,height:853},hasTouch:true,isMobile:true});
    const errors = [];
    page.on("pageerror", e=>errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.route("**/*", r=>{
      const u = new URL(r.request().url());
      return u.origin==="https://heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname)
        ? r.fulfill({path:path.join(__dirname,"../../assets",path.basename(u.pathname))}) : r.abort();
    });
    const tap = name=>page.getByRole("button",{name,exact:true}).first().tap();
    const shot = name=>page.screenshot({path:path.join(output, name+".png")});
    await page.goto("https://heeler.invalid/index.html");
    await tap("试用演示");
    await page.locator("#rows button.row").filter({hasText:"Auth Service"}).first().tap();
    await tap("显示输入框");
    await page.evaluate(()=>{
      current.status = "idle";
      window.uploadCalls = [];
      call = async (op, args)=>{ uploadCalls.push([op, args]); return true; };
      const thumb = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" fill="#3a7"/></svg>');
      addAttachments(current, [
        {token:"a", name:"shot.jpg", size:245760, mime:"image/jpeg", width:1080, height:2400, thumb},
        {token:"b", name:"notes.txt", size:900, mime:"text/plain"},
      ]);
      uploadEvent("a", {progress:.4});
    });
    const pills = page.locator("#attachStrip .attachPill");
    assert.equal(await pills.count(), 2);
    assert.equal(await pills.nth(0).locator("b").textContent(), "图片 1");
    assert.equal(await pills.nth(0).locator("small").textContent(), "上传中 40%");
    assert.ok(await pills.nth(0).locator(".attachSpin").isVisible());
    assert.equal(await pills.nth(1).locator("b").textContent(), "notes.txt");
    assert.ok(await page.locator(".composer .send").isDisabled());
    const box = await pills.nth(0).boundingBox();
    assert.equal(Math.round(box.width), 196);
    assert.equal(Math.round(box.height), 42);
    await shot("uploading");
    console.log("PASS pills show thumbnail, spinner and progress; send waits");

    await page.evaluate(()=>{
      uploadEvent("a", {path:"/home/u/.heeler-uploads/1-shot.jpg"});
      uploadEvent("b", {error:"boom"});
    });
    assert.equal(await pills.nth(0).locator("small").textContent(), "1080×2400 · 240 KB");
    assert.equal(await pills.nth(1).locator("small").textContent(), "上传失败 · 点按重试");
    assert.ok(!(await page.locator(".composer .send").isDisabled()));
    await shot("ready");
    await tap("重试上传 notes.txt");
    assert.deepEqual(await page.evaluate(()=>uploadCalls.at(-1)), ["uploadRetry", {token:"b"}]);
    assert.equal(await pills.nth(1).locator("small").textContent(), "等待");
    await tap("移除 notes.txt");
    assert.deepEqual(await page.evaluate(()=>uploadCalls.at(-1)), ["uploadCancel", {token:"b"}]);
    assert.equal(await pills.count(), 1);
    console.log("PASS ready details, retry and remove");

    assert.equal(await page.evaluate(()=>composePrompt("看这个", ["/a.jpg", "/b.png"])), "看这个 /a.jpg /b.png ");
    assert.equal(await page.evaluate(()=>composePrompt("看 ", ["/a.jpg"])), "看 /a.jpg ");
    assert.equal(await page.evaluate(()=>composePrompt("  ", ["/a.jpg"])), "/a.jpg ");
    const sent = await page.evaluate(async()=>{
      let got;
      echoDraft = (text)=>{ got = text; };
      $("#draft").value = "看这个";
      $("#draft").oninput();
      await send(current);
      return [got, $("#draft").value, paneAttachments(current).length];
    });
    assert.deepEqual(sent, ["看这个 /home/u/.heeler-uploads/1-shot.jpg ", "", 0]);
    assert.ok(await page.locator("#attachStrip").isHidden());
    console.log("PASS paths join the prompt at send and the strip clears");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e=>{ console.error(e); process.exit(1); });
