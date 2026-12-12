// Run from the HeelerAndroid source root. Simulated IPC, no native calls.
// Synthetic usage-v1 plus the wire ids used by the Claude and Codex readers.
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const data=require("../usage-fixture.cjs");
const calls=[];
const env=vm.createContext({window:{Android:{}},localStorage:{},demo:false,call:async(op,args)=>{calls.push([op,args])}});
for(const src of ["reports","widget"]) vm.runInContext(fs.readFileSync("assets/"+src+".js","utf8"),env);
const stamp=Date.now(), date="2024-02-29";
let n=0;
const check=(label,fn)=>{try{fn();n++;console.log("PASS",label)}catch(e){process.exitCode=1;console.log("FAIL",label,e.message)}};
const row=(program,windows)=>({program,tokenUsage:{daily:[{date,tokens:{total:100},estimatedCostUSD:1}]},usageLimits:{windows}});
const weekly={durationMinutes:10080,usedPercent:27,expired:false,resetsAt:new Date(stamp+86400000).toISOString()};
const get=(...programs)=>env.widgetSummary(programs,stamp);
const active=()=>[row("claude",[{...weekly,id:"sevenDay",usedPercent:9}]),row("codex",[{...weekly,id:"secondary"}])];
check("usage-v1 daily aggregate includes all agents, no account or directory metadata",()=>{
 const samples=structuredClone(data.programs);
 samples[0].account="placeholder";
 samples[0].tokenUsage.daily.at(-1).models=[{model:"example"}];
 const item=get(...env.validateUsage(samples));
 assert.equal(item.date,date);
 assert.equal(item.tokens,600);
 assert.ok(Math.abs(item.cost-1.5)<1e-9);
 assert.deepEqual([...item.daily].slice(0,-1),[0,0,0,0,0,0]);
 assert.equal(item.daily.at(-1),item.cost);
 assert.equal(item.readAt,stamp);
 assert.doesNotMatch(JSON.stringify(item),/account|directory|model|work\/project/i);
});
check("Claude sevenDay, distinct from model-specific windows",()=>{
 const p=row("claude",[{...weekly,id:"sevenDayOpus"},{...weekly,id:"sevenDay",usedPercent:0}]);
 assert.equal(get(p).claude,0);
});
for(const id of ["primary","secondary"])check("Codex weekly "+id+" selected by duration",()=>{
 const p=row("codex",[{id:id==="primary"?"secondary":"primary",durationMinutes:300,usedPercent:10},{...weekly,id}]);
 assert.equal(get(p).codex,27);
});
check("Explicitly expired weekly window is ignored",()=>assert.equal(get(row("claude",[{...weekly,id:"weekly",expired:true}])).claude,undefined));
check("Past reset invalidates a cached weekly window",()=>assert.equal(get(row("codex",[{...weekly,id:"weekly",resetsAt:"2020-01-01T00:00:00Z"}])).codex,undefined));
check("No bridge data from demo, offline or disabled usage tab",()=>{
 const host={online:true,reportReadAt:stamp,id:"fixture"};
 env.updateUsageWidget({...host,demo:true},active());
 env.updateUsageWidget({...host,online:false},active());
 env.localStorage.usageTab="off";env.updateUsageWidget(host,active());
 assert.equal(calls.length,0);
 env.localStorage.usageTab="on";env.updateUsageWidget(host,active());
 assert.equal(calls.length,1);assert.equal(calls[0][0],"usageWidget");
 assert.equal(calls[0][1].tokens,200);assert.equal(calls[0][1].id,"fixture");
});
console.log(n+" checks passed");
