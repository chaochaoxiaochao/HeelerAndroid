// Validate the generated report locally without fetching screenshots over the network.
const {chromium} = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const dir = path.resolve(process.argv[2] || ".");
const pages = require("./observations.json");

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
  try {
    const p = await browser.newPage();
    const errors = [];
    p.on("pageerror", e=>errors.push(e.message));
    await p.route(/^https?:/, r=>r.abort());
    const contents = fs.readFileSync(path.join(dir,"Heeler-0.2.10-compare.html"),"utf8");
    await p.setContent(contents);
    const count = await p.locator("option").count();
    assert.equal(count, pages.length);
    for (const width of [1100,390]) {
      await p.setViewportSize({width,height:860});
      for (let i = 0; i < count; i++) {
        await p.selectOption("#choose",String(i));
        await p.evaluate(()=>Promise.all([...document.querySelectorAll("figure img")].map(el=>el.decode())));
        assert.equal(await p.locator("#caption").textContent(),pages[i][3]);
        assert.equal(await p.locator("#num").textContent(),(i+1)+" / "+count);
        assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        const resolutions = await p.locator("figure img").evaluateAll(imgs=>imgs.map(el=>[el.naturalWidth,el.naturalHeight]));
        assert.deepEqual(resolutions,[[1206,2622],[1080,2400]]);
        if ([1,4,7,16].includes(i)) await p.screenshot({path:path.join(dir,"viewer-"+width+"-"+i+".png"),fullPage:true});
      }
      await p.locator("#next").click();
      assert.equal(await p.locator("#choose").inputValue(), "0");
      await p.locator("#prev").click();
      assert.equal(await p.locator("#choose").inputValue(), String(count - 1));
      await p.locator("figure img").first().click();
      assert(await p.locator("dialog").isVisible());
      await p.locator("dialog img").evaluate(el=>el.decode());
      await p.locator("#close").click();
      assert(!(await p.locator("dialog").isVisible()));
      console.log("PASS",width,count,"states, original image sizes, descriptions, no overflow, zoom and navigation");
    }
    assert.deepEqual(errors,[]);
  } finally {
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
