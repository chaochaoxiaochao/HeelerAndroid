// Run using Node 22+. Only the temporary worktree fixture runs actual commands.
const vm = require("node:vm"), fs = require("node:fs"), path=require("node:path"),
  os=require("node:os"), assert=require("node:assert/strict"), {execFileSync}=require("node:child_process");
const fixture=fs.mkdtempSync(path.join(os.tmpdir(),"heeler-trees-"));
const git=(...args)=>execFileSync("git",args,{encoding:"utf8",cwd:fixture});
let cmd, mock=()=>{}, count=0;
const Android={call(n,op,data){
  const body=JSON.parse(data);cmd=body.cmd;
  try{ctx.reply(n,mock(op,body),null)}catch(e){ctx.reply(n,null,e.message)}
}};
const ctx=vm.createContext({console,Android,window:{Android},TextEncoder,TextDecoder,Intl,setTimeout});
for(const f of ["remote","core","plugins","workspaces"]) vm.runInContext(fs.readFileSync("assets/"+f+".js","utf8"),ctx);
const check=s=>{console.log("PASS "+s);count++};
(async()=>{
  try {
    git("init","-q");
    git("-c","user.name=Test","-c","user.email=test@example.invalid","commit","--allow-empty","-m","fixture");
    const tree=path.join(fixture,"worktree 中文 'a");
    git("worktree","add","-q","-b","topic","--",tree,"HEAD");
    const rows=ctx.worktreeRows(git("worktree","list","--porcelain","-z"));
    assert.equal(rows.length,2);assert.equal(rows[1].branch,"topic");assert.equal(rows[1].cwd,tree);
    check("Git worktree creation and paths with spaces / quotes / CJK");
    mock=(op,b)=>op==="exec"?'v22.1.0\n{"version":"0.5.23"}':{plugins:[{plugin_id:"heeler",version:"0.13.0",enabled:true}]};
    const info=await ctx.inspectPlugin({id:"fixture",backends:["Herdr TUI"]});
    assert.equal(info.node,"v22.1.0");assert.equal(info.helper,"0.5.23");assert.equal(info.found.version,"0.13.0");
    check("Plugin detection and Helper status");
    mock=()=>{throw Error("offline")};
    await assert.rejects(()=>ctx.inspectPlugin({id:"fixture"}),/offline/);
    check("Disconnect propagated");
    mock=()=>'{"programs":[]}';
    const h={id:"x",backends:["Herdr Core"],coreSession:"项目 Demo"};
    await ctx.helperUsage(h,"Asia/Shanghai");
    assert(cmd.includes("sessions/项目 Demo")&&cmd.includes("--session"));
    await assert.rejects(()=>ctx.helperUsage({...h,coreSession:"../invalid"},"UTC"));
    check("Valid non-ASCII Core session permitted, invalid path refused");
    await ctx.helperUsage({...h,backends:["Tmux"]},"UTC");
    assert(cmd.includes("tmux/default")&&cmd.includes("--tmux"));
    check("Default tmux Helper runtime target");
    let sends=0;
    mock=(op,b)=>{if(b.method==="agent.prompt"){sends++;throw Error("lost connection")}};
    await assert.rejects(()=>ctx.promptAgent({host:h,id:"agent",backend:"herdr",key:"fixture"},"message"),/lost connection/);
    assert.equal(sends,1);check("No resend after uncertain delivery");
    console.log(count+" checks passed");
  }finally{fs.rmSync(fixture,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
