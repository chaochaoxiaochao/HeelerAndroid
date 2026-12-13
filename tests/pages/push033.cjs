// Actual Android settings page, deterministic permission and transport responses.
const assert = require("node:assert/strict");
const {withFixturePage} = require("./approval032.cjs");
withFixturePage(async p => {
  await p.evaluate(()=>{
    window.hostExample = {id:"fixture",online:true,name:"Test Mac",addr:"192.0.2.20",
      backends:["Herdr TUI"],items:[],servicePrefs:{known:new Set(["Herdr TUI"]),on:new Set(["Herdr TUI"])}};
    window.mock={state:"off",granted:false,events:[]};
    window.Android={
      pushState:()=>mock.state,pushGap:()=>mock.receipt,notificationsAllowed:()=>mock.granted,
      call(n,op,raw){
        const args=JSON.parse(raw);
        mock.events.push(op);
        if(op==="permission")return reply(n,mock.granted);
        if(args.id!==hostExample.id)throw Error("Unexpected target");
        if(op==="pushAcknowledge"){
          if(args.receipt!==mock.receipt)return reply(n,false);
          mock.receipt="";
          return reply(n,true);
        }
        if(op==="pushSubscribe")mock.state="starting";
        else if(op==="pushPause")mock.state="paused";
        else if(op==="pushUnsubscribe"){
          mock.state="paused";
          if(!hostExample.online)return reply(n,null,"本机已暂停。连接主机后可重试移除订阅。");
          mock.state="off";
        }else throw Error(op);
        reply(n,true);
      },
    };
    hosts=[hostExample]; demo=false; go(5);
    notificationSettings();
  });
  const hit=name=>p.getByRole("button",{name,exact:true}).tap();
  const state=()=>p.locator('[aria-label="Test Mac"] .sValue').textContent();
  const events=()=>p.evaluate(()=>mock.events.splice(0));
  assert.equal(await state(),"关闭");
  await hit("Test Mac");await hit("取消");
  assert.deepEqual(await events(),[]);
  await hit("Test Mac");await hit("开启并订阅");
  assert.deepEqual(await events(),["permission"]);
  assert.equal(await state(),"关闭");
  await p.evaluate(()=>{mock.granted=true});
  await hit("Test Mac");await hit("开启并订阅");
  assert.deepEqual(await events(),["permission","pushSubscribe"]);
  assert.equal(await state(),"连接中…");
  await p.evaluate(()=>{mock.state="online";toast("")});
  await p.waitForFunction(()=>document.querySelector('[aria-label="Test Mac"] .sValue')?.textContent==="已连接",null,{timeout:5000});
  console.log("PASS user confirmation, denial, explicit opt-in and live connection status");
  await p.evaluate(()=>{mock.receipt="1:first";notificationSettings()});
  await hit("1 条通知未能补发");
  await p.evaluate(()=>{mock.receipt="3:next"});
  await hit("我知道了");
  await hit("3 条通知未能补发");
  await hit("我知道了");
  assert.deepEqual(await events(),["pushAcknowledge","pushAcknowledge"]);
  assert.equal(await p.getByRole("button",{name:"3 条通知未能补发"}).count(),0);
  assert.equal(await state(),"已连接");
  console.log("PASS gap remains visible until acknowledged and stale confirmation preserves a newer gap");
  for (const width of [320,390,440]) {
    await p.setViewportSize({width,height:800});
    assert.ok(await p.evaluate(()=>main.scrollWidth===main.clientWidth));
    if (process.argv[2]) await p.screenshot({path:process.argv[2]+"/push-"+width+".png"});
  }
  await hit("Test Mac");await hit("暂停接收");
  assert.equal(await state(),"已暂停");
  await hit("Test Mac");await hit("恢复订阅");await hit("开启并订阅");
  assert.deepEqual(await events(),["pushPause","permission","pushSubscribe"]);
  await p.evaluate(()=>{hostExample.online=false});
  await hit("Test Mac");await hit("移除订阅");await hit("移除");
  assert.equal(await state(),"已暂停");
  assert.match(await p.locator("#toast").textContent(),/重试移除/);
  await p.evaluate(()=>{hostExample.online=true});
  await hit("Test Mac");await hit("移除订阅");await hit("移除");
  assert.equal(await state(),"关闭");
  assert.deepEqual(await events(),["pushUnsubscribe","pushUnsubscribe"]);
  console.log("PASS pause, resume, offline removal and retry");
  await p.evaluate(()=>{mock.state="online";setHostService(hostExample,"Herdr TUI",false);notificationSettings()});
  assert.deepEqual(await events(),["pushPause"]);
  await hit("Test Mac");await hit("恢复订阅");await hit("开启并订阅");
  assert.deepEqual(await events(),[]);
  await p.evaluate(()=>{demo=true;notificationSettings()});
  assert.equal(await p.locator('[aria-label="Test Mac"]').count(),0);
  console.log("PASS TUI disabled, demo and no overflow at 320/390/440");
}).catch(e=>{console.error(e);process.exitCode=1});
