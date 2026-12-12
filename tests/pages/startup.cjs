/** Simulate a slow native Keystore/list response while the 5.5 s inventory timer runs. */
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
(async () => {
 const browser = await chromium.launch({executablePath: process.env.CHROMIUM || "/usr/bin/chromium",args:["--no-sandbox"]});
 try {
  const p = await browser.newPage({ viewport: { width: 384, height: 768 } });
  const errors = [];
  p.on("pageerror", e => errors.push(e.message));
  await p.addInitScript(() => {
    window.Android = {call(n,op) {
      if(op === "list") window.pendingInit = n;
      else throw new Error("Unexpected operation " + op);
    }};
  });
  await p.route("**/*",r=>r.fulfill({path:path.resolve(__dirname, "../../assets", path.basename(r.request().url()))}));
  await p.goto("https://heeler.invalid/index.html");
  await p.waitForFunction(()=>window.pendingInit);
  await p.waitForTimeout(6000);
  assert.ok(await p.locator("nav").isHidden());
  await p.evaluate(()=>reply(window.pendingInit,{hosts:[],pub:"ssh-ed25519 fixture"},null));
  await p.locator(".welcome").waitFor();
  await p.getByRole("button",{name:"试用演示"}).click();
  assert.equal(await p.locator("#rows button.row").count(),12);
  assert.deepEqual(errors,[]);
  console.log("PASS slow native list/Keystore: no premature list render, welcome and demo usable");
 } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
