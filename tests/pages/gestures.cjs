// Additional touch checks. All host actions target test doubles only.
const {chromium}=require("playwright"),path=require("node:path"),fs=require("node:fs"),assert=require("node:assert/strict");
(async()=>{
const out=process.env.GESTURE_QA;
const b=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium",args:["--no-sandbox"]});
try{
 const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.route("**/*",r=>r.fulfill({path:path.resolve(__dirname,"../../assets",path.basename(r.request().url()))}));
 const cd=await p.context().newCDPSession(p), wait=(n=260)=>p.waitForTimeout(n),
   input=(type,x,y)=>cd.send("Input.dispatchTouchEvent",{type,touchPoints:x==null?[]:[{x,y}]}),
   box=sel=>p.locator(sel).first().boundingBox(),
   tap=async name=>{await p.getByRole("button",{name,exact:true}).first().tap();await wait()},
   shot=async name=>{if(out){fs.mkdirSync(out,{recursive:true});await p.screenshot({path:path.join(out,name+".png")})}},
   ok=(value,name)=>{assert(value,name);console.log("PASS",name)};
 const drag=async(x,y,dx,dy,end="touchEnd")=>{
  await input("touchStart",x,y);
  for(let s=1;s<=9;s++){await wait(26);await input("touchMove",x+dx*s/9,y+dy*s/9)}
  await input(end);await wait();
 };
 const hold=async sel=>{
  const r=await box(sel);await input("touchStart",r.x+r.width/2,r.y+r.height/2);await wait(690);await input("touchEnd");await wait()
 };
 p.setDefaultTimeout(4000);
 await p.goto("https://heeler.invalid/index.html");
 await tap("手动添加主机");await p.fill("#addr","example.invalid");
 const r=await box(".sheet");
 await drag(190,r.y+10,0,145);
 ok(await p.inputValue("#addr")==="example.invalid","Dirty host editor ignores drag dismissal");
 await tap("关闭");await tap("试用演示");await p.locator("#rows .row").first().tap();await wait();
 ok(await p.evaluate(()=>mode==="terminal" && directMode && !softOpen),"List tap opens the terminal in direct mode");
 await tap("对话");
 await hold(".chip.active");await shot("chip-options");await tap("置顶");
 ok(await p.locator(".chip.active .pinMark").count()===1,"Chip pin retains the current chat");
 await hold(".chip.active");await tap("取消置顶");
 ok(await p.locator(".chip.active .pinMark").count()===0,"Unpin retains current selection");
 await p.fill("#draft","草稿");
 await wait();const bar=await box(".composerGrip");
 await drag(185,bar.y+5,0,62);
 ok(await p.evaluate(()=>!softOpen && $("#draft").value==="草稿"),"Composer drag hides keyboard without clearing draft");
 await tap("实时终端"); await wait(380);
 const cursor=()=>p.evaluate(()=>{
  const rect=document.querySelector(".xterm-screen").getBoundingClientRect(),b=terminal.buffer.active;
  return {x:rect.x+88,y:rect.y+(b.baseY+b.cursorY-b.viewportY+.5)*rect.height/terminal.rows,top:rect.y,bottom:rect.bottom}
 });
 await tap("显示输入框");
 ok(await p.evaluate(()=>softOpen && document.activeElement.id==="draft" && $("#draft").value==="草稿"),"Pen focuses the retained draft");
 await tap("收起键盘");
 const caret=await cursor();
 await p.touchscreen.tap(caret.x,caret.y);await wait();
 ok(await p.evaluate(()=>document.activeElement.id==="draft"),"Cursor tap activates inline input");
 await tap("直接输入");await tap("收起键盘");
 const direct=await cursor();
 const closed=()=>p.evaluate(()=>!softOpen && !document.activeElement.matches(".xterm-helper-textarea,#draft"));
 const expectClosed=async label=>{
  if(await closed())return ok(true,label);
  // Keep later gestures independent, but fail the suite for every unintended focus.
  console.error("FAIL",label);errors.push(label);
  await p.evaluate(()=>imeDismissed());await wait();
 };
 await p.touchscreen.tap(direct.x,direct.top+6);await wait();
 ok(await closed(),"Output tap in direct mode keeps keyboard closed");
 await p.touchscreen.tap(direct.x,direct.y);await wait();
 ok(await p.evaluate(()=>softOpen && directMode && document.activeElement.matches(".xterm-helper-textarea")),"Cursor tap activates direct input");
 await tap("收起键盘");
 await drag(direct.x,direct.y,0,-100);
 ok(await closed(),"Vertical drag starting at the input row leaves the keyboard closed");
 await input("touchStart",direct.x,direct.y);await input("touchCancel");await wait();
 ok(await closed(),"Cancelled input-row touch leaves the keyboard closed");
 await input("touchStart",direct.x,direct.y);await wait(690);await input("touchEnd");await wait();
 await expectClosed("Long press on the input row leaves the keyboard closed");
 await p.evaluate(()=>terminal.select(0,0,4));
 ok(await p.evaluate(()=>terminal.hasSelection()),"Terminal selection is active");
 await p.touchscreen.tap(direct.x,direct.y);await wait();
 await expectClosed("Tapping with an active selection does not start typing");
 await p.evaluate(()=>terminal.clearSelection());
 const pinch=async(from,to)=>{
  const points=width=>[0,1].map(id=>({x:direct.x+id*width,y:direct.y,id}));
  await cd.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:points(from)});
  await cd.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:points(to)});
  await input("touchEnd");await wait();
 };
 const before=await p.evaluate(()=>terminal.options.fontSize);
 await pinch(100,150);
 ok(await p.evaluate(()=>terminal.options.fontSize)>before,"Two-finger pinch increases the terminal font");
 await expectClosed("Pinching from the input row leaves the keyboard closed");
 await pinch(150,100);
 ok(await p.evaluate(()=>terminal.options.fontSize)===before,"Reverse pinch restores the terminal font");
 await expectClosed("Reverse pinch leaves the keyboard closed");
 await p.evaluate(()=>terminal.write("\x1b[?1049h\x1b[H"));await wait();
 const alt=await box(".xterm-screen");
 await p.touchscreen.tap(96,alt.y+alt.height*.84);await wait();
 ok(await p.evaluate(()=>softOpen && document.activeElement.classList.contains("xterm-helper-textarea")),"Alternate-screen bottom quarter activates direct input");
 // Right-edge jumpTab must activate even when a thumb drifts 14px during a tap.
 await tap("收起键盘");
 await p.evaluate(()=>{
   terminal.write("\x1b[?1000h\x1b[?1006h");
   reach.live = false; reach.oldest = false; syncFloat?.();
   window._jumpClicks = 0;
   $("#termFloat .jumpTab button").addEventListener("click", () => { window._jumpClicks++; });
 });
 await wait(80);
 const jb = await box("#termFloat .jumpTab button");
 await input("touchStart", jb.x + jb.width/2, jb.y + jb.height/2);
 await wait(30);
 await input("touchMove", jb.x + jb.width/2 - 10, jb.y + jb.height/2 + 10);
 await wait(30);
 await input("touchEnd");
 await wait(100);
 ok(await p.evaluate(()=>window._jumpClicks === 1), "Right-edge jumpTab fires once even with 14px thumb drift");
 // Fixed chrome buttons (e.g. top bubble "对话") also commit cleanly with 14px thumb drift.
 const chatBtn = await box('button[aria-label="对话"]');
 // Terminal long-press selection: CJK word segmentation, draggable start/end
 // handles, Copy Screen, and native Select Text sheet.
 await p.evaluate(() => new Promise((r) => {
   jumping = 0;
   window.copiedText = "";
   window.Android = { call(n, op, raw) { if (op === "copy") window.copiedText = JSON.parse(raw).text; reply(n, true); } };
   terminal.write("\x1b[?1000l\x1b[2J\x1b[H长按屏幕复制体验测试\r\nsecond line ok\r\n", r);
 }));
 const scr = await box("#screen .xterm-screen");
 const metrics = await p.evaluate(() => {
   const r = document.querySelector("#screen .xterm-screen").getBoundingClientRect();
   return { cw: r.width / terminal.cols, ch: r.height / terminal.rows };
 });
 await input("touchStart", scr.x + metrics.cw * 4.5, scr.y + metrics.ch * 0.5);
 await wait(520);
 await input("touchEnd");
 await wait(80);
 const selUi = await p.evaluate(() => ({
   labels: [...document.querySelectorAll(".termSelectMenu button")].map((b) => b.textContent),
   handles: document.querySelectorAll(".termHandle").length,
   sel: terminal.getSelection(),
 }));
 ok(selUi.handles === 2, "Terminal long-press renders draggable start/end handles");
 ok(selUi.labels.includes("选择文本") && selUi.labels.includes("复制本屏"), "Menu offers Select Text and Copy Screen");
 ok(selUi.sel.length > 0 && selUi.sel.length < "长按屏幕复制体验测试".length, "CJK long-press selects a word instead of the whole line");
 // Drag end handle down to line 2 to extend selection.
 const endHandle = await box(".termHandle.end");
 await input("touchStart", endHandle.x + endHandle.width / 2, endHandle.y + endHandle.height / 2);
 await wait(30);
 await input("touchMove", scr.x + metrics.cw * 10, scr.y + metrics.ch * 1.5 + 18);
 await wait(30);
 await input("touchEnd");
 await wait(80);
 const extendedSel = await p.evaluate(() => terminal.getSelection());
 ok(extendedSel.includes("second"), "Dragging end handle extends selection across lines");
 // Open Select Text sheet and test Copy Screen.
 await p.locator('.termSelectMenu button[aria-label="选择文本"]').tap();
 await wait(80);
 const sheetOk = await p.evaluate(() => {
   const body = document.querySelector(".textSelectSheet .termTextBody");
   return !!body && getComputedStyle(body).userSelect === "text" && body.textContent.includes("second line ok");
 });
 ok(sheetOk, "Select Text opens native user-select:text sheet with screen content");
 await p.locator('.textSelectSheet button', { hasText: "复制本屏" }).tap();
 await wait(80);
 ok(await p.evaluate(() => window.copiedText.includes("长按屏幕复制体验测试") && window.copiedText.includes("second line ok")), "Copy Screen copies clean visible screen text");
 await p.evaluate(() => { delete window.Android; });
 await input("touchStart", chatBtn.x + chatBtn.width/2, chatBtn.y + chatBtn.height/2);
 await wait(30);
 await input("touchMove", chatBtn.x + chatBtn.width/2 - 10, chatBtn.y + chatBtn.height/2 + 10);
 await wait(30);
 await input("touchEnd");
 await wait(120);
 ok(await p.evaluate(()=>mode === "chat"), "Fixed chrome button activates even with 14px thumb drift");
 // Fast flick without pointermove on a bindHoldTap button (>= 24px on pointerup) must not activate.
 const flickIgnored = await p.evaluate(()=>{
   const btn = document.createElement("button");
   let taps = 0;
   document.body.append(btn);
   bindHoldTap(btn, { holdMs: 350, onHold: () => { taps += 10; }, onTap: () => { taps += 1; } });
   btn.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 9, isPrimary: true, button: 0, pointerType: "touch", clientX: 50, clientY: 50, bubbles: true }));
   btn.dispatchEvent(new PointerEvent("pointerup", { pointerId: 9, isPrimary: true, button: 0, pointerType: "touch", clientX: 50, clientY: 90, bubbles: true }));
   btn.remove();
   return taps === 0;
 });
 ok(flickIgnored, "bindHoldTap ignores fast flick release >= 24px without pointermove");
 await p.evaluate(()=>{
  leave();demo=false;
  hosts=[{name:"Test host",id:"isolated",addr:"example.invalid",user:"fixture",port:22,online:true,items:[]}];
  window.sent=[];window.Android={call(n,op){window.sent.push(op);reply(n,op==="exec"?"":true,null)}};
  window.trace=[];for(const k of ["pointerdown","pointerup","touchstart","mousedown","click","pointercancel"])window.addEventListener(k,e=>trace.push([k,e.target.tagName,e.target.closest("button")?.ariaLabel,e.detail]),true);
  go(4);
 });
 await hold(".paneRow .cell");await shot("host-menu");await tap("编辑主机");
 ok(await p.inputValue("#addr")==="example.invalid","Host hold opens edit for the same host");await tap("关闭");
 const h=await box(".paneRow .cell");
 await drag(332,h.y+h.height/2,-100,0);await shot("host-swipe");await tap("删除");
 ok(await p.evaluate(()=>!sent.includes("delete") && !!overlay.querySelector("h2")),"Swiping to delete only asks for confirmation");
 await tap("取消");
 ok(await p.evaluate(()=>hosts.length===1 && !sent.includes("delete")),"Cancel keeps host");
 await drag(332,h.y+h.height/2,-278,0);await shot("confirm");await wait(Number(process.env.CONFIRM_PAUSE_MS??950)); await p.evaluate(()=>trace.length=0);await tap("删除");
 console.log(await p.evaluate(()=>trace));ok(await p.evaluate(()=>hosts.length===0 && sent.filter(v=>v==="delete").length===1),"Full swipe plus explicit confirmation removes only one mock host");
 assert.deepEqual(errors,[]);
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
