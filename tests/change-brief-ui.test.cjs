const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const view=require('../public/change-brief-view.js');
const file=name=>fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
const before='2026-12-17T04:30:00.000Z',after='2026-12-17T05:00:00.000Z';
function event(kind,id,more={}){
 return {kind,key:'custom:'+id,workstream:'custom',label:'Custom Orders',
   task_id:id,name:'Synthetic QA '+id,url:'https://app.clickup.com/t/'+id,
   health:'amber',waiting_on:'Emily',...more};
}
const complete={
 version:1,source:'successive-readonly-syncs',status:'ready',before,after,
 counts:{new:2,new_waiting:1,updated:2,handoff:1,cleared:1,unchanged:19,monitored:24},
 omitted:0,note:'Only observed differences',events:[
  event('new-waiting','fresh'),
  event('new-task','new-task'),
  event('handoff','moved',{from:'Emily',to:'Drew',waiting_on:'Drew'}),
  event('updated','due',{fields:[{field:'d',label:'Due date',from:'2026-12-17',to:'2026-12-20'}]}),
  event('cleared-waiting','cleared',{from:'Emily',waiting_on:'',missing:true})
 ]};
test('Verified change briefing groups only meaningful differences and preserves quiet count',()=>{
 const result=view.project(complete);
 assert.equal(result.status,'ready');
 assert.equal(result.counts.unchanged,19);
 assert.deepEqual(result.groups.new.map(e=>e.kind),['new-waiting','new-task']);
 assert.deepEqual(result.groups.updated.map(e=>e.kind),['handoff','updated']);
 assert.deepEqual(result.groups.cleared.map(e=>e.kind),['cleared-waiting']);
 assert.deepEqual([...result.changedKeys].sort(),
  ['custom:due','custom:fresh','custom:moved','custom:new-task']);
 assert.match(view.details(result.groups.updated[0]),/Emily → Drew/);
 assert.match(view.details(result.groups.updated[1]),/Due date: 2026-12-17 → 2026-12-20/);
 const health=view.project({...complete,events:[event('updated','health',{
   fields:[{field:'h',from:'amber',to:'red'},{field:'n',from:'Old name',to:'New name'}]})]});
 assert.match(view.details(health.groups.updated[0]),/Health: amber → red/);
 assert.match(view.details(health.groups.updated[0]),/Task name: Old name → New name/);
 assert.match(view.details(result.groups.cleared[0]),/not proof of completion/);
});
test('Unknown, malicious or mismatched task links are dropped from the rendered brief',()=>{
 const invalid=JSON.parse(JSON.stringify(complete));
 invalid.events=[
  event('new-task','okay'),
  event('new-task','bad',{url:'https://attacker.example/t/bad'}),
  event('updated','id',{key:'custom:other'}),
  event('new-task','script',{url:'javascript:alert(1)'}),
  event('updated','bad2',{workstream:'unknown'}),
  event('cleared-waiting','bad3',{task_id:'../danger'})
 ];
 const result=view.project(invalid);
 assert.equal(result.groups.new.length,1);
 assert.equal(result.groups.updated.length,0);
 assert.equal(result.groups.cleared.length,0);
 assert.deepEqual([...result.changedKeys],['custom:okay']);
});
test('No baseline or degraded coverage is never represented as a completed sync or an all-clear',()=>{
 for(const status of ['baseline','unavailable']){
   const result=view.project({version:1,source:'successive-readonly-syncs',
     status,after,note:'Sources incomplete',events:complete.events});
   assert.equal(result.status,status);
   assert.equal(result.counts,null);
   assert.equal(result.groups.new.length,0);
   assert.equal(result.changedKeys.size,0);
 }
 assert.equal(view.project(undefined).status,'unavailable');
 assert.equal(view.project({...complete,before:after}).status,'unavailable');
 assert.equal(view.project({...complete,counts:{...complete.counts,cleared:-1}}).status,'unavailable');
});
test('Overview includes change-only section and keeps full all-task preview and optional history',()=>{
 const html=file('index.html'),app=file('board-app.js'),sw=file('sw.js'),
  css=file('change-brief.css'),client=file('change-brief-view.js');
 for(const id of ['smart-changes-section','smart-changes-source','smart-changes-summary',
  'smart-changes-columns','smart-changes-quiet','followup-auto-unchanged'])
   assert(id==='followup-auto-unchanged'?app.includes('id="'+id+'"'):
     html.includes('id="'+id+'"'),id);
 assert(html.indexOf('id="smart-changes-section"')<
   html.indexOf('id="followup-auto-section"'));
 assert(html.indexOf('src="./change-brief-view.js"')<
   html.indexOf('src="./board-app.js"'));
 assert.match(app,/function drawChangeBrief\(\)/);
 assert.match(app,/const overviewModel=drawOverview\(\);\s*drawChangeBrief\(\);drawTeamFollowups\(\);drawDailyBrief\(overviewModel\)/);
 assert.match(app,/const canQuiet=latest\?\.status==='ready'&&!plan\.unavailable&&plan\.evidenceReady/);
 assert.match(app,/group\.checkDue\.length\|\|group\.replyReview\.length/);
 assert.match(app,/Preview all/);
 assert.match(html,/id="followup-composer-dialog"/);
 assert.match(html,/id="followup-history-open"/);
 assert.match(sw,/change-brief-view\.js/);
 assert.match(sw,/change-brief\.css/);
 assert.match(css,/@media\(max-width:600px\)/);
 assert.doesNotMatch(client,/fetch\s*\(|localStorage|sessionStorage|createActivityEvents|sendMessage/);
 assert.doesNotMatch(app.slice(app.indexOf('function drawChangeBrief()'),app.indexOf('function autoFollowupPlan(')),
   /saveAction\(|createActivityEvent\(/);
});
