// node tests/pages/compare024.cjs /private/reference-directory ../QA-0.2.8
// Requires 14 original 591 x 1280 JPEGs named 1-*.jpg to 14-*.jpg.
// Keep the generated, self-contained private report outside the source tree.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../.."), assets = path.join(root, "assets");
const out = path.resolve(process.argv[3] || path.join(root, "../QA-0.2.8")), folder = path.join(out, "compare");
const sha = (file) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const snapshot = () => Object.fromEntries(fs.readdirSync(assets).sort()
  .filter(f => fs.statSync(path.join(assets, f)).isFile()).map(f => [f, sha(path.join(assets, f))]));
const width = 394, height = 853, top = 42;
const reduced = {2:439,4:457,6:457};
const names = [
  "快捷短语 · 空列表", "直接输入 · 系统键盘（高）", "终端全键盘", "消息输入框 · 系统键盘",
  "直接输入 · 键盘收起", "直接输入 · 系统键盘", "消息输入框 · 键盘收起",
  "外观", "Agent 列表字段", "设置", "Agent 列表", "终端工作区", "主机列表", "主机详情",
];
const ids = ["phrases","ime-tall","keyboard","draft-ime","direct","ime","draft","appearance","fields","settings","agents","workspaces","hosts","host"];
const num = n => String(n).padStart(2, "0");
const round = x => Math.round(x*10)/10;

// Reference rectangles measured manually in the original JPEGs, in source pixels.
// Only include comparable visible surfaces, not the OS or dynamic terminal text.
function controls(n) {
  const nav = ["底部导航","nav",[32,1154,527,93]];
  const back = ["返回",".sTop .round, .hostBar .round",[25,72,66,66]];
  const bar = (x) => ["顶部工具栏","main .bar .bubble",[x,72,567-x,66]];
  if (n < 8) {
    const [side,up] = [[235,345],[235,345],[235,345],[184,293],[573,725],[255,364],[519,654]][n-1];
    const items = [
      ["顶部工具栏",".caption .bubble",[451,78,122,67]],
      ["工作区侧键","#termFloat button:first-child",[546,side,45,102]],
      ["上翻侧键","#termFloat .jumpTab button:first-child",[546,up,45,66]],
    ];
    if (n===4 || n===7) {
      const y = n===4?500:980;
      items.push(["输入卡片","#inputCard.inline",[18,y,555,235]],
        ["工具按钮",".composer button:first-child",[46,y+101,48,48]],
        ["语音按钮",'.composer [aria-label="语音"]',[418,y+101,49,48]],
        ["发送按钮",".composer .send",[497,y+101,48,48]],
        ["会话切换栏",".strip",[18,y+170,555,65]],
        ["当前会话",".strip .chip.active",[30,y+180,249,46]]);
      return items;
    }
    const y = n===5?1075:n===6?595:569;
    items.push(["快捷键栏",".shortcuts",[0,y,591,66]],
      ["Esc",'.shortcuts [aria-label="Esc"]',[12,y+10,58,46]],
      ["Enter",'.shortcuts [aria-label="Enter"]',[463,y+10,64,46]],
      ["会话切换栏",".strip",[0,y+75,591,66]],
      ["当前会话",".strip .chip.active",[12,y+85,249,46]]);
    if (n===1 || n===3) {
      items.push(["自定义面板","#keyDock",[0,722,591,558]],
        ["底部工具选项",".kbd-tabs button.selected",[n===1?299:15,1165,136,60]]);
      if (n===1) items.push(["新建快捷短语",".createPhrase",[184,839,224,46]]);
      else items.push(["首排 Esc",".keyline:first-child button:first-child",[9,728,77,65]],
        ["末排回车",".keyline:last-child button:last-child",[536,1084,46,65]]);
    }
    return items;
  }
  return ({
    8:[back,["主题",".sPage .sCard",[24,218,543,289]],
      ["终端",".sPage .sCard",[24,599,543,165],1],["对话字体",".sPage .sGroup:nth-of-type(3) .sRow",[24,905,543,81]],nav],
    9:[back,["主机行",".sHost .sCard",[24,342,543,82]],nav],
    10:[["设置选项",".sRoot .sCard",[24,232,543,494]],
      ["用量",".sRoot .sCard",[24,780,543,82],1],["GitHub",".sRoot .sCard",[24,915,543,82],2],nav],
    11:[bar(296),["首个 Agent 图标","#rows .ring",[25,329,51,51]],
      ["末个 Agent 图标","#rows .ring",[25,910,51,51],6],nav],
    12:[bar(387),["首个工作区","#content .card",[24,388,543,82]],
      ["第二个工作区","#content .card",[24,553,543,187],1],
      ["第三个工作区","#content .card",[24,821,543,82],2],nav],
    13:[bar(399),["主机卡片",".hostOverview024 .card",[24,299,543,122]],nav],
    14:[back,["编辑",".hostBar .round:last-child",[460,72,107,66]],
      ["服务器",".hostDetail024 .card",[24,250,543,476]],
      ["Herdr TUI",".hostService",[55,414,481,115]],
      ["Herdr Core",".hostService",[55,529,481,114],1],
      ["线路",".hostDetail024 .card",[24,953,543,111],1],nav],
  })[n];
}

function fixtures() {
  // Supply data only. Do not replace any application function, DOM or CSS.
  const host = {
    id:"demo0",name:"示例团队",user:"demouser",addr:"192.0.2.145",port:22,ms:458,
    home:"/home/demouser",backends:["Herdr TUI"],detected:["Herdr TUI"],
    coreVersion:"0.1.22",scanWarning:"SSH connection lost",demo:false,online:true,items:[],
  };
  const names = ["workspace_templates","app_builder","new_test_module","samples","2","3","pi"];
  names.forEach((name,i) => {
    const workspace = i===0?"alpha":i<3?"beta":"gamma";
    const group = workspace==="gamma"?"demo_project":"app-preview";
    host.items.push({agent:true,name,key:"demo"+i,kind:"pi",host,workspace,backend:"herdr",
      status:"idle",group,cwd:"~/sandbox/"+group,diff:i===5?[2,3]:null});
  });
  host.items.push({...host.items[1],agent:false,name:"demouser@workstation-test",key:"term1",
    kind:"",cwd:"~/sandbox/demo_project"});
  hosts=[host];
  demo=false;
  localStorage.githubTab="off";
  go(0);
}
async function transcript() {
  // Ordinary terminal output for exercising bidirectional scroll and wrapping.
  // No reference strings, status chrome, cursor marks or UI rendered by the test.
  await document.fonts.ready;
  const log = ["","❯ 检查演示项目的变更，并给出测试计划。",""];
  for (const [title,detail] of [
    ["读取工作区","发现三个示例模块。先检查调用关系，再确认修改范围。"],
    ["检查依赖","项目内的依赖均指向本地目录。"],
    ["整理样例","每个样例使用独立工作目录，方便重复执行。"],
    ["确认回归范围","覆盖默认输入、空列表、长文本和多行文本。"],
    ["验证显示","切换输入方式后，当前会话和草稿应保持不变。"],
    ["汇总测试","下面是这次离线演示的示例输出。"],
  ]) {
    log.push("  \x1b[38;5;179m"+title+"\x1b[0m","","  "+detail,"",
      "  \x1b[90m• 工作目录  ~/sandbox/app-preview\x1b[0m",
      "  \x1b[90m• 测试配置  local / preview\x1b[0m","");
  }
  log.push("  可以继续检查下面的操作。","","  1. 进入示例工作区","  2. 切换消息输入和直接输入","  3. 展开快捷短语面板","",
    "  \x1b[38;5;179m示例日志 · 无远程连接\x1b[0m","","  \x1b[90m所有输出均为离线测试数据。\x1b[0m","","❯ ");
  await new Promise(done => terminal.write(log.join("\r\n"),done));
}
async function stable(p) {
  await p.evaluate(async () => {
    await document.fonts.ready;
    const frame = () => new Promise(r => requestAnimationFrame(r));
    await frame();
    await Promise.allSettled(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished));
    await frame(); await frame();
  });
}
async function capture(browser, errors) {
  const p = await browser.newPage({viewport:{width,height:height-top}, isMobile:true,hasTouch:true,
    deviceScaleFactor:1.5,locale:"zh-CN",colorScheme:"dark",serviceWorkers:"block"});
  p.setDefaultTimeout(3500);
  p.on("pageerror", e => errors.push(e.message));
  p.on("console", m=>{if(m.type()==="error") errors.push(m.text())});
  await p.route("**/*", r => {
    const u = new URL(r.request().url());
    if(u.origin==="https://heeler.invalid" && /^\/[\w.-]+$/.test(u.pathname))
      return r.fulfill({path:path.join(assets,path.basename(u.pathname))});
    errors.push("Unexpected resource "+u.href);
    return r.abort();
  });
  const rows=[];
  const tap = (sel) => p.locator(sel).first().tap();
  const btn = (name,container="") => tap(container+' button[aria-label="'+name+'"]');
  async function shot(n) {
    const h = reduced[n] || height-top;
    await p.setViewportSize({width,height:h});
    await stable(p);
    const state = await p.evaluate(() => ({
      width:innerWidth,height:innerHeight,overflow:document.querySelector("main").scrollWidth-innerWidth,
      nav:[...document.querySelectorAll("nav button")].map(b=>b.textContent.trim()),
      mode:current?mode:null,theme:themeName(),face:face(),size:terminal?.options.fontSize,
      direct:!!directMode,soft:!!softOpen,dock:!!more,focused:document.activeElement.matches("#draft,.xterm-helper-textarea"),
      toast:document.querySelector("#toast").textContent,
    }));
    assert.equal(state.width,width); assert.equal(state.height,h); assert.ok(state.overflow<=1);
    assert.equal(state.toast,"");
    if(n<=7){
      assert.equal(state.mode,"terminal"); assert.equal(state.theme,"Dracula"); assert.equal(state.face,"JetBrains Mono");
      assert.equal(state.direct,![4,7].includes(n));
      assert.equal(state.soft,!!reduced[n]);assert.equal(state.focused,state.soft);
      assert.equal(state.dock,n===1||n===3);
    }else assert.equal(state.nav.length,5);
    const rects=[];
    for(const [label,selector,ref,index=0] of controls(n)) {
      const el=p.locator(selector).nth(index);
      await el.waitFor({state:"visible"});
      const box = await el.boundingBox();
      const got = [box.x,box.y+top,box.width,box.height].map(round);
      const expected = ref.map(v=>round(v/1.5));
      const delta = got.map((x,i)=>round(x-expected[i]));
      rects.push({label,selector,index,ref,expected,got,delta});
    }
    const file=num(n)+"-"+ids[n-1]+".png";
    const png=await p.screenshot({path:path.join(folder,file),animations:"disabled"});
    const size=[png.readUInt32BE(16),png.readUInt32BE(20)];
    assert.equal(size[0],591);assert.ok(Math.abs(size[1]-h*1.5)<=1);
    rows.push({n,title:names[n-1],file,size,state,rects,sha256:sha(path.join(folder,file))});
    console.log(num(n),names[n-1],rects.map(r=>r.label+" "+r.delta.join("/")).join("  "));
  }
  try {
    await p.goto("https://heeler.invalid/index.html");
    await btn("试用演示");
    // The original phone screenshots were captured with custom preferences.
    await p.evaluate(() => {
      Object.assign(localStorage,{ darkPalette:"Dracula", lightPalette:"Vesper", colorMode:"dark",
        chatOffset:"-1", groupAgents:"1" });
      updateColorMode();
    });
    await p.evaluate(fixtures);
    assert.equal(await p.locator("#rows button.row").count(),7);
    await shot(11);
    await btn("终端","nav"); await shot(12);
    await btn("主机","nav"); await shot(13);
    await tap(".hostOverview024 .cell"); await shot(14);
    await btn("设置","nav"); await shot(10);
    await btn("Agent 列表字段",".sRoot"); await shot(9);
    await btn("返回",".sTop"); await btn("外观",".sRoot"); await shot(8);
    await btn("Agent","nav");
    await p.evaluate(() => {demo = hosts[0].demo = true;});
    await tap("#rows button.row");
    assert.ok(await p.evaluate(()=>mode==="terminal" && directMode && !softOpen && !$("#draft")));
    await p.locator("#screen .xterm").waitFor();
    await stable(p);
    await p.evaluate(transcript);
    await shot(5);
    await btn("显示键盘","#inputButtons"); await shot(6);
    await btn("显示输入框","#inputButtons"); await shot(4);
    await btn("收起键盘","#inputButtons"); await shot(7);
    await btn("直接输入","#inputButtons");
    await btn("收起键盘","#inputButtons");
    await btn("显示键盘","#inputButtons"); await shot(2);
    await btn("终端键盘","#inputButtons");
    assert.equal(await p.locator("#keyDock .keyline").count(),6);
    await shot(3);
    await btn("常用片段","#keyDock"); await shot(1);
    return rows.sort((a,b)=>a.n-b.n);
  } catch(e) {
    console.error(await p.locator("main").innerText(),errors);
    throw e;
  } finally { await p.close() }
}
async function main() {
  const dir=process.argv[2];
  assert.ok(dir,"Pass the directory with original reference images as the first argument");
  const files=fs.readdirSync(dir);
  const refs=names.map((_,j)=>{
    const matches=files.filter(f=>/^\d+.*\.jpe?g$/i.test(f)&&Number.parseInt(f,10)===j+1);
    assert.equal(matches.length,1,"Expected one JPEG starting with "+(j+1));
    return path.join(dir,matches[0]);
  });
  fs.mkdirSync(folder,{recursive:true});
  const hashes=snapshot(),errors=[];
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium",
    args:["--no-sandbox","--disable-background-networking"]});
  try {
    const rows=await capture(browser,errors);
    assert.deepEqual(errors,[]);
    assert.deepEqual(hashes,snapshot(),"Assets changed during capture. Rerun once stable.");
    const report={browser:browser.version(),playwright:require("playwright/package.json").version,
      method:"APK web assets / offline Chromium touch / anonymized local fixture and demo xterm; no native bridge",
      coordinates:"[x,y,width,height] in CSS px including 42 px excluded top inset. ref = manual source pixels. delta = got - expected. IME excluded.",
      width,height,top,assets:hashes,rows};
    fs.writeFileSync(path.join(folder,"metrics.json"),JSON.stringify(report,null,2));
    await viewer(browser,report,refs);
  } finally {await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
async function viewer(browser,report,refs) {
  const images=report.rows.map((row,i)=>({
    ref:"data:image/jpeg;base64,"+fs.readFileSync(refs[i]).toString("base64"),
    got:"data:image/png;base64,"+fs.readFileSync(path.join(folder,row.file)).toString("base64")
  }));
  const tpl=fs.readFileSync(path.join(__dirname,"compare024.html"),"utf8");
  const data=JSON.stringify({...report,images}).replace(/</g,"\\u003c");
  const file=path.join(out,"compare.html");
  fs.writeFileSync(file,tpl.replace("/*REPORT*/null",()=>data),{mode:0o600});
  const p=await browser.newPage({viewport:{width:1360,height:910},hasTouch:true});
  const errors=[];
  p.setDefaultTimeout(3600);
  p.on("pageerror",e=>errors.push(e.message));
  await p.route("**/*", route=>{
    errors.push("Unexpected report request");
    return route.abort();
  });
  try{
    await p.setContent(fs.readFileSync(file,"utf8"));
    for(const row of report.rows){
      await p.selectOption("#page",String(row.n));
      const result=await p.evaluate(async()=>{
        const images=[...document.querySelectorAll("img")];
        await Promise.all(images.map(img=>img.decode()));
        return {size:images.map(i=>[i.naturalWidth,i.naturalHeight]),count:document.querySelectorAll("tbody tr").length};
      });
      assert.deepEqual(result.size,[[591,1280],row.size]); assert.equal(result.count,row.rects.length);
    }
    await p.locator("#next").tap();assert.equal(await p.inputValue("#page"),"1");
    await p.locator("[data-mode=blend]").tap();await p.fill("#alpha","73");
    assert.equal(await p.locator("#actual").evaluate(el=>getComputedStyle(el).opacity),"0.73");
    for(const w of [320,394,768,1280]){
      await p.setViewportSize({width:w,height:800});
      for(const mode of ["pair","ios","android","blend"]){
        await p.locator("[data-mode="+mode+"]").tap();
        assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),"report overflow at "+w+" "+mode);
      }
    }
    await p.locator("tbody button").first().tap();
    assert.equal(await p.locator(".marker:visible").count(),2);
    assert.deepEqual(errors,[]);
    console.log("Report verified, "+report.rows.length+" states / "+report.rows.reduce((s,r)=>s+r.rects.length,0)+" rectangles / 4 modes / 4 viewport widths");
  }finally{await p.close()}
}
