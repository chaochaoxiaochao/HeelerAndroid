// Record actual Chromium screencast frames and input timings. No remote account.
const {chromium}=require("playwright"), fs=require("node:fs"), path=require("node:path"),
  {execFileSync}=require("node:child_process"), assert=require("node:assert/strict");
const out=path.resolve(process.argv[2]||"build/click-video");
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium",args:["--no-sandbox"]});
 try {
  for (const name of ["resume-conversation","chat-resume-command","chat-file-preview"]) {
   const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:"zh-CN"});
   p.setDefaultTimeout(5500);
   const errors=[];
   p.on("pageerror",e=>errors.push(e.message));
   await p.route("**/*",r=>r.fulfill({path:path.resolve(__dirname,"../../assets",path.basename(r.request().url()))}));
   await p.goto("https://heeler.invalid/index.html");
   const sleep=t=>p.waitForTimeout(t), button=s=>p.getByRole("button",{name:s,exact:true}).first();
   await button("试用演示").tap();
   if (name!=="resume-conversation") {
    await p.locator("#rows .row").first().tap();
    await button("对话").tap();
   }
   await sleep(420);
   const session=await p.context().newCDPSession(p),frames=[],steps=[];
   session.on("Page.screencastFrame",frame=>{
     session.send("Page.screencastFrameAck",{sessionId:frame.sessionId}).catch(()=>{});
     frames.push([performance.now(),frame.data]);
   });
   await session.send("Page.startScreencast",{format:"png",everyNthFrame:1});
   await sleep(430);
   const stamp=()=>steps.push(performance.now());
   const press=async (what,highlight=false)=>{
    const target=typeof what==="string"?button(what):what;
    await target.scrollIntoViewIfNeeded();
    await sleep(140);
    const r=await target.boundingBox();
    assert(r&&r.height&&r.width);
    await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:r.x+r.width/2,y:r.y+r.height/2}]});
    await sleep(highlight?290:145);
    if(highlight)stamp();
    await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await sleep(440);
   };
   stamp();
   if(name==="resume-conversation"){
    await sleep(410);await press("新建");stamp();await sleep(300);await press("恢复对话");stamp();
    await sleep(720);await press(p.locator("#historyList .cell").nth(1));stamp();
    await sleep(1100);await press("确认恢复",true);await sleep(500);stamp();
    assert.equal(await p.evaluate(()=>current.name),"补齐留存率测试");
   }else if(name==="chat-resume-command"){
    await p.locator("#draft").tap();await p.keyboard.type("/re",{delay:160});await sleep(320);stamp();
    await press("/resume");await press("发送");stamp();await sleep(470);
    await press(p.locator("#historyList .cell:enabled").first(),true);await sleep(920);
    await press("确认恢复",true);await sleep(460);stamp();
    assert.equal(await p.evaluate(()=>current.name),"修复导出中的引号");
   }else{
    await sleep(530);await press(p.locator(".chat-file"));stamp();
    await sleep(1350);await press("文件操作");stamp();
    await sleep(920);await press("将路径添加到消息");stamp();
    assert.equal(await p.inputValue("#draft"),"out/report");
   }
   await sleep(1000);
   await session.send("Page.stopScreencast");
   const end=performance.now();
   assert.deepEqual(errors,[]);assert(frames.length>6);
   const times=steps.map(t=>Math.round(t-frames[0][0])/1000);
   assert(times[0]>=0);
   const dir=fs.mkdtempSync(path.join(out,"frames-"));
   let concat="";
   frames.forEach(([time,data],i)=>{
    fs.writeFileSync(path.join(dir,i+".png"),Buffer.from(data,"base64"));
    concat+="file '"+i+".png'\nduration "+Math.max(.01,((frames[i+1]?.[0]??end)-time)/1000)+"\n";
   });
   fs.writeFileSync(path.join(dir,"in.ffconcat"),concat+"file '"+(frames.length-1)+".png'\n");
   execFileSync("ffmpeg",["-y","-v","error","-f","concat","-safe","0","-i",path.join(dir,"in.ffconcat"),
    "-vf","fps=25,format=yuv420p","-threads","2","-c:v","libx264","-crf","19","-movflags","+faststart",path.join(out,name+".mp4")]);
   fs.writeFileSync(path.join(out,name+".json"),JSON.stringify(times));
   console.log("PASS",name,frames.length,"frames",times);
   await p.close();
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
