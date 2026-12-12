/* Runs app assets in Chromium. All SSH and GitHub data here is synthetic. */
const path = require('node:path');
const {chromium} = require('playwright');
const dir = path.resolve(process.argv[2] || 'assets');
(async()=>{
 const b = await chromium.launch({executablePath: process.env.CHROMIUM || '/usr/bin/chromium',args:['--no-sandbox']});
 try {
   const browser = await b.newPage({viewport:{width:390,height:800}});
   await browser.route('**/*', r=>r.fulfill({path:path.join(dir,path.basename(r.request().url()))}));
   await browser.goto('https://heeler.invalid/index.html');
   const results = await browser.evaluate(async()=>{
     const results={};
     const fakeHost={id:'fake1',name:'SSH only',addr:'test.invalid',user:'test',port:22,online:true,home:'/home/test',backends:['SSH'],items:[]};
     const host={...fakeHost,name:'Tmux host',id:'fake2',backends:['Tmux']};
     const p={id:'%1',key:'fake2:t:%1',group:'Work',name:'Agent',agent:true,backend:'tmux',kind:'claude',cwd:'/tmp/repo/sub',host};
     host.items=[p];
     hosts=[fakeHost,host];demo=false;
     go(0);
     newPane(true);
     results.canChooseSecondHost=!!document.querySelector('#machine option');
     dismiss();
     host.jump='jump-not-connected';
     addHost(host);
     results.editJump=document.querySelector('#jump')?.value;
     dismiss();
     const sent=[];
     window.Android={call(n,op,json){
       const args=JSON.parse(json);
       if(op==='exec')sent.push(args.cmd);
       let value=op==='exec'&&args.cmd.includes('gh ')?JSON.stringify([{title:'Real PR fixture',number:1}]):'';
       if(op==='exec'&&args.cmd.includes('list-panes'))value='tmux\n%1\tWork\tShell\tbash\t/tmp\t\t$1\n';
       setTimeout(()=>reply(n,value,null),0);
     }};
     openPane(p);
     document.querySelector('.caption button[aria-label="对话"]').click();
     host.items=[{...p,kind:'bash',agent:false}];
     const draft=document.querySelector('#draft');
     draft.value='sample text';
     draft.dispatchEvent(new Event('input'));
     document.querySelector('.send').click();
     await new Promise(r=>setTimeout(r,100));
     results.staleDraftRetained=draft.value==='sample text';
     results.sentToStalePane=sent.some(cmd=>/send-keys|paste-buffer/.test(cmd));
     leave();
     host.items=[p];
     filter='fake2';
     go(2);
     await new Promise(r=>setTimeout(r,100));
     results.mockPRLoaded=document.body.innerText.includes('Real PR fixture');
     startDemo();
     results.demoAgentCount=document.querySelectorAll('#rows .row').length;
     go(2);
     await new Promise(r=>setTimeout(r,100));
     results.prInDemo=document.body.innerText.includes('Real PR fixture');
     return results;
   });
   console.log(JSON.stringify(results,null,2));
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
