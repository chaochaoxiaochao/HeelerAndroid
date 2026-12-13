// Application-only viewport, excluding the OS status bar and system keyboard.
// Use local APK assets with demo data. No remote PTY or speech service is contacted.
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const output = process.env.TERMINAL_QA || path.resolve(__dirname, "../../../QA-0.2.4/terminal");
const assets = path.resolve(__dirname, "../../assets");
(async () => {
  fs.mkdirSync(output, {recursive:true});
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args:["--no-sandbox"]});
  const page = await browser.newPage({viewport:{width:394,height:811},deviceScaleFactor:2,hasTouch:true,isMobile:true,locale:"zh-CN"});
  const errors = [], checks = [], geometry = {};
  const check = (value, title) => {
    assert.ok(value,title);
    console.log("PASS",title);
    checks.push(title);
  };
  const shot = async name => {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({path:path.join(output,name+".png"),animations:"disabled",caret:"hide"});
    geometry[name] = await page.evaluate(() => {
      const metrics = {};
      for (const selector of [".caption .bubble","#screen","#termFloat button",".agentMeta",".shortcuts",".strip","#inputCard","#keyDock",".keyline button",".kbd-tabs",".createPhrase"]) {
        const node = document.querySelector(selector);
        if (!node || !node.offsetHeight) continue;
        const {x,y,width,height} = node.getBoundingClientRect();
        metrics[selector] = [x,y,width,height];
      }
      return metrics;
    });
    console.log(name,JSON.stringify(geometry[name]));
    return geometry[name];
  };
  const tap = (name,root = page) => root.getByRole("button",{name,exact:true}).first().tap();
  const resize = (height,width=394) => page.setViewportSize({height,width});
  page.setDefaultTimeout(3500);
  page.on("pageerror",e => { console.error(e.message); errors.push(e.message) });
  await page.route("**/*",r => {
    const u = new URL(r.request().url());
    if (u.origin !== "https://heeler.invalid" || !/^\/[\w.-]+$/.test(u.pathname)) return r.abort();
    return r.fulfill({path:path.join(assets,path.basename(u.pathname))});
  });
  try {
    await page.goto("https://heeler.invalid/index.html");
    await tap("试用演示");
    await page.locator("#rows button.row").first().tap();
    const initial = await shot("00-entry");
    check(initial["#screen"] && !initial["#keyDock"] && await page.evaluate(() =>
      mode === "terminal" && directMode && !softOpen && !$("#draft") && !!$(".xterm-screen")),
      "Agent entry shows terminal output and direct input without a composer or keyboard");
    check(await page.evaluate(() => {
      const [pen,keyboard] = [...document.querySelectorAll("#inputButtons button")];
      const rect = keyboard.getBoundingClientRect();
      return pen.ariaLabel === "显示输入框" && keyboard.ariaLabel === "显示键盘" &&
        pen.getBoundingClientRect().right <= rect.x && innerWidth - rect.right <= 12 &&
        Math.abs(rect.bottom - $(".strip").getBoundingClientRect().bottom - 2) < .1 &&
        Math.abs(innerHeight - $(".strip").getBoundingClientRect().bottom - parseFloat(getComputedStyle($("#inputCard")).paddingBottom)) < .1;
    }), "Bottom-right keyboard button sits to the right of the pen");
    await tap("显示输入框");
    check(await page.evaluate(() => !directMode && softOpen && document.activeElement === $("#draft") &&
      $("#inputCard").classList.contains("inline") && terminal.options.disableStdin),
      "Pen opens and focuses the bottom draft card without forwarding keystrokes");
    await tap("收起键盘");
    let m = await shot("07-composer");
    check(m[".caption .bubble"].join() === "302,4,80,44" && m["#screen"][1] === 0,"Floating navigation leaves the top terminal row visible");
    check(m["#inputCard"][2]===370 && Math.abs(m["#inputCard"][3]-150)<2,"Integrated composer is 370 × 150");
    await tap("显示键盘");
    await resize(457);
    await shot("04-composer-ime");
    await tap("直接输入");
    await shot("06-direct-ime");
    await resize(439);
    await shot("02-direct-ime");
    await tap("终端键盘");
    await resize(811);
    m = await shot("03-keyboard");
    check(m[".shortcuts"][3]===44 && m[".strip"][3]===40 && Math.abs(m[".agentMeta"][3]-27.33)<.1,"Status, shortcut and switcher heights are 27.33, 44 and 40");
    check(m["#keyDock"][3]===336 && Math.abs(m[".keyline button"][3]-37.6)<1 && await page.locator(".keyline").count()===6,"Full keyboard has six rows of 37.6-point keycaps");
    check(await page.locator(".kbd-tabs button").count()===4,"Four icon tabs available");
    await tap("常用片段");
    await shot("01-phrases");
    check(await page.locator(".emptyPhrases").isVisible(),"Empty phrases panel visible");
    await tap("新建快捷短语");
    await page.fill("#phraseText","验证输入");
    await tap("保存");
    await tap("验证输入");
    await page.waitForFunction(()=> {
      const b=terminal.buffer.active;
      return b.getLine(b.baseY+b.cursorY).translateToString(true).endsWith("验证输入");
    });
    check(await page.evaluate(()=>directMode && !$("#draft") && softOpen),
      "Direct mode inserts a phrase at the terminal cursor without pressing Enter");
    await tap("显示输入框");
    await tap("终端键盘");
    await tap("常用片段");
    await tap("验证输入");
    check(await page.inputValue("#draft")==="验证输入","Saved phrase inserts into editable draft without sending");
    await tap("直接输入");
    await tap("收起键盘");
    await shot("05-direct");
    check(await page.locator("#inputButtons button").count()===2,"Dismissed keyboard leaves two switcher controls");
    await tap("更多");
    await tap("展开标题栏");
    check(await page.locator(".caption .grow").isVisible(),"Header can be expanded");
    await tap("更多");
    await tap("收起标题栏");
    await tap("工作区终端");
    check(await page.locator(".workspaceOverview").isVisible(),"Workspace drawer opens");
    await shot("08-workspace");
    await tap("关闭");
    await page.evaluate(() => new Promise(resolve=> terminal.write(Array.from({length:150},(_,n)=> (n%8===0?"❯ ":"  ")+n+"\r\n").join(""),resolve)));
    await tap("上一条输出");
    check(await page.evaluate(()=>terminal.buffer.active.viewportY < terminal.buffer.active.baseY),"Jump control scrolls back in local output");
    await tap("下一条输出");
    await tap("显示键盘");
    await tap("终端键盘");
    await resize(670,320);
    m = await shot("09-narrow");
    check(await page.evaluate(()=> $(".quickScroll").scrollWidth>$(".quickScroll").clientWidth && $(".quickFixed").getBoundingClientRect().right<=innerWidth),"Narrow viewport keeps Enter fixed and allows horizontal scrolling");
    await tap("显示输入框");
    check(await page.inputValue("#draft")==="验证输入","Draft survives keyboard and drawer toggles");
    await resize(390,844);
    await page.fill("#draft","请检查仓库中的修改。\n先给出计划，再执行。");
    await tap("终端键盘");
    m = await shot("10-landscape");
    check(m["#screen"][3]>=35 && m["#keyDock"][1]+m["#keyDock"][3]<=390.01,"Landscape preserves output and all keyboard rows with a multiline draft");
    await tap("收起键盘");
    await resize(811);
    check(await page.evaluate(()=>{
      const el = $("#screen");
      function pinch(type,span) {
        const touches=span?[0,1].map(i=>new Touch({identifier:i,target:el,clientX:40+i*span,clientY:90})):[];
        el.dispatchEvent(new TouchEvent(type,{touches,bubbles:true,cancelable:true}));
      }
      const initial = terminal.options.fontSize;
      pinch("touchstart",100); pinch("touchmove",150); pinch("touchend");
      const enlarged = terminal.options.fontSize === 16 && localStorage.size === "12";
      pinch("touchstart",150); pinch("touchmove",100); pinch("touchend");
      return enlarged && initial === 8*4/3 && terminal.options.fontSize === initial && localStorage.size === "8";
    }),"Pinch scales 8pt to 12pt and back with one points-to-pixels conversion");
    await tap("返回");
    check(!await page.locator("main.agent-term").count(),"Back action returns to the list");
    assert.deepEqual(errors,[]);
    fs.writeFileSync(path.join(output,"checks.json"),JSON.stringify({checks,errors,geometry},null,2));
  } catch (e) {
    await page.screenshot({path:path.join(output,"failure.png")});
    throw e;
  } finally {
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
