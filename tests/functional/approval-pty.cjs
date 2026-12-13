// Run from a HeelerAndroid checkout on Linux with tmux, Node and Playwright.
// Private tmux server. The only foreground program is the local byte recorder.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');
const {setTimeout:delay} = require('node:timers/promises');
const {withFixturePage} = require(path.resolve('tests/pages/approval032.cjs'));
const home = fs.mkdtempSync(path.join(os.tmpdir(),'heeler-approval-'));
const env = {PATH:process.env.PATH, HOME:home, TMUX_TMPDIR:home, TERM:'xterm-256color', LC_ALL:'C.UTF-8', SHELL:'/bin/bash'};
const run = (cmd,...args) => execFileSync(cmd,args,{encoding:'utf8',env,cwd:home,timeout:5000,stdio:['ignore','pipe','pipe']});
const tmux = (...args) => run('tmux','-u','-f','/dev/null',...args);
const status = value => tmux('set-option','-p','-t','%0','@heeler-status',value);
const input = () => fs.readFileSync(path.join(home,'keys'),'utf8');
async function wait(predicate) {
  for(let i=0; i<100; ++i) {if(predicate())return; await delay(30);}
  throw Error('timeout waiting for isolated PTY');
}
const menu = [
  'Would you like to run the following command?', 'Environment: local', '$ echo demo',
  '› 1. Yes, proceed (y)', "  2. Yes, and don't ask again for commands that start with echo (p)",
  '  3. No, and tell Codex what to do differently (esc)', 'Press enter to confirm or esc to cancel',
].join('\n');
const live = 'state=blocked:app=codex:turn=57';
async function harness(page) {
  fs.writeFileSync(path.join(home,'keys'),'');
  fs.writeFileSync(path.join(home,'recorder.cjs'),
    "process.stdin.setRawMode(true); console.log("+JSON.stringify(menu)+"); process.stdin.on('data',b=>require('fs').appendFileSync('keys',b));");
  tmux('new-session','-x','140','-y','32','-d','-s','test','node','recorder.cjs');
  await wait(()=>tmux('capture-pane','-t','%0','-p').includes('Press enter'));
  let flip, attempted = 0;
  // Execute only the application's own tmux inventory, capture and digit requests.
  await page.exposeFunction('localPTY',cmd=>{
    if (!cmd.startsWith("/bin/sh -c ") || !/tmux (list-panes|-N (capture-pane|display-message))/.test(cmd))
      throw Error('Unexpected request');
    if (cmd.includes('send-keys')) {
      if(!cmd.includes('@heeler-status'))throw Error('missing last-minute approval guard');
      attempted++;
      if (flip) status(flip);
    }
    return run('/bin/sh','-c',cmd);
  });
  for (const [key,change] of [['1',null],['2',null],['3',null],['1',live.replace('57','58')],['1',live.replace('blocked','working')]]) {
    const prior = input(), n = attempted;
    flip = change; status(live);
    await page.evaluate(async()=>{
      if (current) leave();
      dismiss();
      window.Android = {call(id,op,raw){
        if (op==='resize'||op==='close') return reply(id,true);
        if (op!=='exec') return reply(id,null,'unexpected bridge method');
        localPTY(JSON.parse(raw).cmd).then(x=>reply(id,x),()=>reply(id,null,'target check failed'));
      }};
      demo = false;
      const host = {id:'isolated',online:true,demo:true,home:'/fixture',name:'Private tmux'};
      hosts = [host];
      host.items=fromTmux(host,await exec(host,tmuxInventoryCommand()));
      if (host.items.length!==1 || !host.items[0].foreground || host.items[0].kind!=='codex') throw Error('unexpected pane');
      openPane(host.items[0],'chat');
      clearInterval(poller);
      document.querySelector('#toast').textContent='';
    });
    await page.locator('#blocked .answer').tap();
    const choices = page.locator('.approval .cell');
    assert.equal(await choices.count(),3);
    assert.equal(input(),prior);
    await choices.nth(Number(key)-1).tap();
    await wait(()=>attempted>n);
    if (change) await page.waitForFunction(()=>document.querySelector('#toast').textContent==='target check failed');
    else await wait(()=>input()===prior+key);
    await delay(100);
    assert.equal(attempted,n+1);
    assert.equal(input(),change?prior:prior+key);
    console.log('PASS',change?'final guard stopped '+change:'single byte '+key+' arrived in private raw PTY');
  }
  assert.equal(input(),'123');
}
withFixturePage(harness).catch(e=>{ console.error(e); process.exitCode=1; }).finally(()=>{
  try {tmux('kill-server');}catch{}
  fs.rmSync(home,{recursive:true,force:true});
});
