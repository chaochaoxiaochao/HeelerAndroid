// Survey every .ansi file for all eight permission-capable programs in pinned Heeler.
// The fixed list describes expected Android behavior, not a Swift parity oracle.
const path = require('node:path'), fs = require('node:fs'), vm = require('node:vm');
const {buttons:styledKeys, styled, textFor, cwdFor, labelFor} = require('./approval-vectors.cjs');
const root = path.resolve(process.env.HEELER_IOS || 'upstream','Tests/HeelerTests/ChatFixtures/screens');
const source = fs.readFileSync('assets/detail.js','utf8');
const parse = vm.runInNewContext(fs.readFileSync('assets/approval.js','utf8')+'\n'+source.slice(source.indexOf('function approvalChoices('),source.indexOf('const approvalWrites')) + 'approvalChoices',{ demo:false });
const digest=require('node:crypto').createHash('sha256');
const screens=[];
let count=0,active=0,buttons=0;
for(const program of ['claude','codex','grok','agy','omp','opencode','devin','droid']){
  const folder = path.join(root,program), list=fs.readdirSync(folder).filter(f=>f.endsWith('.ansi')).sort();
  const matched=[];
  for(const name of list){
    const data=fs.readFileSync(path.join(folder,name));
    digest.update(name).update(data);
    const text=textFor(program,data), cwd=cwdFor(program);
    const pane={kind:program,cwd,agent:true,status:'blocked',backend:'herdr',id:'p3',terminal:'t7',
      session:{agent:program,kind:'id',value:'corpus'}};
    const keys=Array.from(parse(program,text,pane),item=>item[0]);
    screens.push({name,text,kind:program,keys,cwd});
    if(keys.length){matched.push(name+'='+keys.join(','));active++;buttons+=keys.length;}
  }
  count+=list.length;
  console.log(program,matched.length,'/',list.length,matched.join(' '));
}
console.log(count,'screens',active,'matches',buttons,'keys',count-active,'fallbacks');
const assert = require('node:assert/strict');
assert.equal(digest.digest('hex'),'88630bcec2931ea9acff5532eca8fdc1a2b1005d355760790facaafdcbbe9602');
const expected = {
  ...styledKeys,
  "claude-02-c1-bash-blocked.ansi": "1234",
  "claude-03-bash-touch-permission.ansi": "1234",
  "claude-03-c1-focus-no.ansi": "1234",
  "claude-22-c7-edit.ansi": "123",
  "claude-24-c8-webfetch.ansi": "123",
  "claude-43-c12-read-file.ansi": "12",
  "codex-01-x1-exec.ansi": "123",
  "codex-02-x2-patch.ansi": "123",
  "grok-12-permission-command.ansi": "234",
  "grok-13-permission-compound.ansi": "23",
  "grok-14-permission-edit.ansi": "234",
  "agy-135-nocolor-perm-run-command-92x47.ansi": "1234",
  "agy-139-nocolor-perm-file-create-92x47.ansi": "12",
  "agy-141-nocolor-perm-file-edit-92x47.ansi": "12",
  "agy-30-perm-run-command-default-120x40.ansi": "1234",
  "agy-47-perm-file-edit-default-120x40.ansi": "12",
  "agy-48-perm-file-edit-default-40x30.ansi": "12",
  "agy-48-perm-file-edit-default-62x20.ansi": "12",
  "agy-48-perm-file-edit-default-62x41.ansi": "12",
  "agy-55-perm-run-command-190x49.ansi": "1234",
  "agy-77-accept-edits-run-command-120x40.ansi": "1234",
  "agy-99-perm-file-create-default-120x40.ansi": "12",
  "agy-99-perm-file-create-default-40x30.ansi": "12",
  "agy-99-perm-file-create-default-62x41.ansi": "12"
};
const {withFixturePage,connectFixture}=require(path.resolve("tests/pages/approval032.cjs"));
withFixturePage(async page=>{
  let serial=0;
  for(const s of screens) {
    const keys = Array.from(expected[s.name] || '');
    assert.deepEqual(s.keys,keys,s.name);
    for(const key of keys.length ? keys : [null]) {
      await page.evaluate(connectFixture,{...s,backend:"herdr",serial:++serial});
      await page.locator('#blocked .answer').tap();
      const choices=page.locator('.approval button.cell');
      const labels = (await choices.allTextContents()).map(s=>s.trim());
      if (styled(s.kind)) assert.deepEqual(labels,keys.map(k=>labelFor(s.kind,k)),s.name);
      else assert.deepEqual(labels.map(s=>s.trim()[0]),keys,s.name);
      assert.ok(await page.getByRole('button',{name:'查看实时终端',exact:true}).isVisible(),s.name);
      assert.deepEqual(await page.evaluate(()=>fixture.writes),[],s.name);
      if (key) {
        await choices.nth(keys.indexOf(key)).tap();
        await page.waitForFunction(()=>fixture.writes.length);
        assert.deepEqual(await page.evaluate(()=>fixture.writes),[{method:'agent.send_keys',params:{target:'p3',keys:[key]}}],s.name);
      }
      assert.deepEqual(await page.evaluate(()=>fixture.unexpected),[],s.name);
    }
    if (serial%50===0) console.log('Scenarios',serial);
  }
  console.log('PASS',screens.length,'upstream screens opened,',serial,'scenarios,',buttons,'keys,',count-active,'fallback menus with zero writes');
}).catch(e=>{console.error(e);process.exitCode=1;});
