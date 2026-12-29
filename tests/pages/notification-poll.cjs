// Run from the project root. Use the actual inventory and 5500ms callback.
// Only page visibility, the timer clock and the Android bridge are simulated.
const {withFixturePage} = require(require('node:path').resolve('tests/pages/approval032.cjs'));
const assert = require('node:assert/strict');
withFixturePage(async page=>{
  await page.addInitScript(()=>{
    const schedule = window.setInterval;
    window.setInterval = function(fn,delay,...args) {
      if (delay!==5500) return schedule(fn,delay,...args);
      window.pollOnce=fn;
      return 0;
    };
  });
  await page.reload();
  const events = await page.evaluate(async()=>{
    const records = [], posts=[];
    let hidden = false, state='running', reads=0, seq=0, doneSeq=0;
    const host={id:'sample',name:'Fixture',home:'/fixture',online:true,items:[],lastGit:Date.now(),socket:'/fixture/herdr.sock'};
    Object.defineProperty(document,'hidden',{get:()=>hidden,configurable:true});
    window.Android={call(n,op,request){
      const args=JSON.parse(request);
      if(op==='notify'){posts.push(args.text);return reply(n,true);}
      if(op==='exec')return reply(n,args.cmd.includes('list-panes')?'__HERDR__\n':'');
      if(op==='rpc'&&args.method==='session.snapshot'){
        reads++;
        return reply(n,{snapshot:{workspaces:[{workspace_id:'w',label:'test'}],
          panes:[{pane_id:'p',workspace_id:'w',terminal_id:'t'}],
          agents:[{pane_id:'p',agent:'codex',name:'CI',agent_status:state,
            state_change_seq:seq,completion_seq:doneSeq||undefined}]}});
      }
      reply(n,null,'unexpected method '+op);
    }};
    demo=false;
    localStorage.notify='1';
    hosts=[host];nav.hidden=false;
    async function tick(next,background,nextSeq=seq,nextDoneSeq=doneSeq){
      hidden=background;
      state=next;
      seq=nextSeq;
      doneSeq=nextDoneSeq;
      await window.pollOnce();
      records.push({hidden,state,reads,posts:posts.splice(0),seen:host.items[0]?.status});
    }
    await tick('running',false);
    await tick('blocked',true);
    await tick('done',true);
    await tick('done',false);
    await tick('done',false);
    await tick('blocked',false);
    await tick('error',false);
    // Focused Herdr 0.9.5 pi pane completes via working -> idle with matching completion_seq.
    await tick('working',false,10,0);
    await tick('idle',false,11,11);
    await tick('idle',false,11,11);
    localStorage.notify='0';
    await tick('done',false);
    return records;
  });
  console.log(JSON.stringify(events,null,2));
  assert.deepEqual(events.map(e=>e.reads),[1,1,1,2,3,4,5,6,7,8,9]);
  assert.deepEqual(events.map(e=>e.seen),['running','running','running','done','done','blocked','error','working','idle','idle','done']);
  assert.deepEqual(events.map(e=>e.posts.length),[0,0,0,1,0,1,1,0,1,0,0]);
  console.log('PASS foreground-only control without an SSH subscription: two hidden polls skipped, only last state notified on resume');
  console.log('PASS foreground blocked, done and error transitions, duplicate suppression, opt-out');
}).catch(e=>{ console.error(e); process.exitCode=1; });
