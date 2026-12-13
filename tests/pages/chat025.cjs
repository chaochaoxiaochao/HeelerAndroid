// Offline Chromium against the application assets and its normal demo route.
const { chromium } = require("playwright");
const path = require("node:path"), fs = require("node:fs"), assert = require("node:assert/strict");
const assets = path.resolve(__dirname, "../../assets");
const out = process.env.CHAT_QA;
if (out) fs.mkdirSync(out, {recursive:true});
async function check(browser,width,height) {
  const size = width + "x" + height;
  const page = await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:"reduce"});
  const errors = [];
  page.on("pageerror", e=>errors.push(e.message));
  page.setDefaultTimeout(6000);
  await page.route("**/*",r=>r.fulfill({path:path.join(assets,path.basename(r.request().url()))}));
  const tap = name=>page.getByRole("button",{name,exact:true}).first().tap();
  const shot = async name=>{
    if (out) await page.screenshot({path:path.join(out,size+"-"+name+".png"),animations:"disabled"});
  };
  try {
    await page.goto("https://heeler.invalid/index.html");
    await tap("试用演示");
    await page.locator("#rows button.row").filter({hasText:"Inventory"}).first().tap();
    await tap("对话");
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForFunction(()=>document.querySelectorAll(".chatItem").length===3);
    await shot("inventory");
    const layout = await page.evaluate(()=>{
      const over = [...document.querySelectorAll("main,#screen,.caption,.status,.composer,.chat-answer,#inputCard,pre")]
        .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className || e.id);
      const screen = document.querySelector("#screen");
      return {over,end:screen.scrollHeight - screen.scrollTop - screen.clientHeight};
    });
    assert.deepEqual(layout.over,[]);
    assert(Math.abs(layout.end)<2,JSON.stringify(layout));
    // At the iOS default 15pt, short threads can fit an entire tablet screen.
    // Exercise the jump actions with a longer thread at the same viewport.
    if (await page.evaluate(() => $("#screen").scrollHeight <= $("#screen").clientHeight + 2)) {
      await page.evaluate(() => {
        current.messages.push(...inventoryConversation);
        $("#screen").innerHTML = demoChat(current);
        $("#screen").scrollTop = $("#screen").scrollHeight;
      });
    }
    await tap("上一条消息");
    await page.waitForFunction(()=>!document.querySelector(".chatJump button:last-child").hidden);
    await shot("previous");
    const hold = async selector=>{
      const b = await page.locator(selector).boundingBox();
      const session = await page.context().newCDPSession(page);
      await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2}]});
      await page.waitForTimeout(450);
      await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      await session.detach();
    };
    if (await page.locator(".chatJump button:first-child").isVisible()) {
      await hold(".chatJump button:first-child");
      await page.waitForFunction(()=>document.querySelector("#screen").scrollTop===0);
    }
    await tap("下一条消息");
    await page.waitForFunction(()=>{
      const el = document.querySelector("#screen");
      const atEnd = el.scrollHeight - el.clientHeight - el.scrollTop < 3;
      return el.scrollTop>0 && document.querySelector(".chatJump button:last-child").hidden===atEnd;
    });
    if (await page.locator(".chatJump button:last-child").isVisible()) {
      await hold(".chatJump button:last-child");
      await page.waitForFunction(()=>document.querySelector(".chatJump button:last-child").hidden);
    }
    await page.fill("#draft","保留草稿\n第二行");
    await tap("实时终端");
    await tap("显示输入框");
    assert.equal(await page.inputValue("#draft"),"保留草稿\n第二行");
    await tap("对话");
    assert.equal(await page.inputValue("#draft"),"保留草稿\n第二行");
    await tap("返回");
    await page.locator("#rows button.row").first().tap();
    await page.locator("#screen.chat").waitFor();
    await page.locator("#blocked button").tap();
    await page.locator(".sheet button").filter({hasText:"1. 继续"}).first().tap();
    await page.waitForFunction(()=>!document.querySelector("#blocked").childElementCount);
    assert.match(await page.locator("#screen").innerText(),/演示已继续/);
    await page.fill("#draft","继续检查");
    await tap("发送");
    assert.equal(await page.locator(".me").last().innerText(),"继续检查");
    assert.deepEqual(errors,[]);
    console.log("PASS",size,"layout, previous/next, hold to edges, draft, approval and send");
  } catch(e) {
    console.error(size,e);
    await shot("failure");
    process.exitCode=1;
  } finally { await page.close(); }
}
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || "/usr/bin/chromium",args:["--no-sandbox"]});
  try {
    await Promise.all([[320,640],[390,844],[440,956],[844,390],[820,1080]].map(size=>check(browser,...size)));
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
