const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const brief=require('../public/daily-brief.js'),change=require('../public/change-brief-view.js');
const timestamp='2026-12-17T06:00:00.000Z',now=Date.parse(timestamp)+15*60000;
function task(kind,id,name,who='Emily',health='amber'){
 return{key:kind,label:kind==='custom'?'Custom Orders':'Product Roadmap',
  health,order:{task_id:id,name,waiting_on:who,url:'https://app.clickup.com/t/'+id}};
}
function board(){
 return{meta:{last_sync:timestamp,latest_result:'ok',stale:false,
  source_sync:['custom','guild','roadmap','improvements','adhoc'].map(key=>({
   key,last_success:timestamp,tasks_read:12}))},
  followup_index:{source:'explicit-waiting-on',scanned_sources:5,items:[]}};
}
function row(kind,id,eventKind,other={}){
 return{kind:eventKind,key:kind+':'+id,workstream:kind,task_id:id,
  url:'https://app.clickup.com/t/'+id,name:'QA '+id,
  health:'amber',label:kind==='custom'?'Custom Orders':'Product Roadmap',
  waiting_on:'Emily',...other};
}
function changeBrief(events,counts={new:0,new_waiting:0,updated:0,
 handoff:0,cleared:0,unchanged:9,monitored:10}){
 return change.project({version:1,source:'successive-readonly-syncs',status:'ready',
  before:'2026-12-17T05:30:00.000Z',after:timestamp,counts,omitted:0,events});
}
const due=task('custom','due','Follow-up check-back','Emily','red');
const reply=task('roadmap','reply','Verified response','Vicky');
const newItem=task('custom','fresh','New handoff','Emily');
const group=(person,extras={})=>({person,ready:[],checkDue:[],replyReview:[],...extras});
function input(options={}){
 return{board:board(),todayET:'2026-12-17',nowMs:now,
  privateReady:true,portfolioPriorities:[],followupPlan:{
   sourceReady:true,evidenceReady:true,unavailable:0,people:[]},
  changes:changeBrief([]),...options};
}
test('Daily top three prioritizes due check-backs, verified replies and changed handoffs',()=>{
 const result=brief.build(input({
  changes:changeBrief([
   row('custom','fresh','new-waiting'),
   row('custom','shift','handoff',{from:'Drew',to:'Emily'})
  ],{new:1,new_waiting:1,updated:1,handoff:1,cleared:1,unchanged:6,monitored:10}),
  followupPlan:{sourceReady:true,evidenceReady:true,unavailable:0,people:[
   group('Emily',{ready:[{item:newItem}],checkDue:[{item:due}],}),
   group('Vicky',{replyReview:[{item:reply}]})
  ]},
  portfolioPriorities:[{key:'custom',label:'Custom Orders',health:'red',
   reviewed:false,order:{task_id:'critical',name:'Urgent old red',url:'https://app.clickup.com/t/critical'}}]
 }));
 assert.equal(result.status,'ready');
 assert.equal(result.priorities.length,3);
 assert.deepEqual(result.priorities.map(x=>x.kind),['checkback','reply','handoff']);
 assert.equal(result.counts.due,1);
 assert.equal(result.counts.replies,1);
 assert.equal(result.counts.cleared,1);
 assert(result.exceptions.length>=4);
 assert(result.canNotify);
 assert.equal(result.priorities[0].person,'Emily');
 assert(!result.priorities.some(x=>x.kind==='critical'));
});
test('Unknown prior contact blocks automatic Chat draft but never hides verified changes',()=>{
 const changes=changeBrief([row('custom','fresh','new-waiting')],{
  new:1,new_waiting:1,updated:0,handoff:0,cleared:0,unchanged:9,monitored:10});
 const noHistory=brief.build(input({changes,privateReady:false}));
 assert.equal(noHistory.priorities.length,1);
 assert.equal(noHistory.priorities[0].canCopy,false);
 assert.equal(noHistory.priorities[0].kind,'new-waiting');
 assert.equal(noHistory.canNotify,true);
 const validated=brief.build(input({changes,followupPlan:{
  sourceReady:true,evidenceReady:true,unavailable:0,
  people:[group('Emily',{ready:[{item:newItem}]})]}}));
 assert.equal(validated.priorities[0].canCopy,true);
});
test('Existing red alert remains available without becoming a repeated notification',()=>{
 const result=brief.build(input({changes:change.project({
  version:1,source:'successive-readonly-syncs',status:'baseline',
  before:'',after:timestamp,counts:null,events:[]}),
 portfolioPriorities:[{key:'custom',label:'Custom Orders',health:'red',reviewed:false,
  order:{task_id:'alert',name:'Known red alert',url:'https://app.clickup.com/t/alert'}}]}));
 assert.equal(result.priorities.length,1);
 assert.equal(result.priorities[0].kind,'critical');
 assert.equal(result.exceptions.length,0);
 assert.equal(result.canNotify,false);
 assert.match(result.note,/Change comparison is building/);
 assert.match(brief.summary(result),/No verified new exceptions yet/);
});
test('Incomplete feeds and stale snapshots fail closed with no exception notification',()=>{
 const partial=board();partial.followup_index.scanned_sources=4;
 const miss=brief.build(input({board:partial,changes:changeBrief([row('custom','a','new-waiting')])}));
 assert.equal(miss.status,'partial');assert.equal(miss.priorities.length,0);
 assert.equal(miss.canNotify,false);
 const bad=board();bad.meta.stale=true;
 const old=brief.build(input({board:bad}));
 assert.equal(old.status,'stale');
 const errored=board();errored.meta.latest_result='error';
 assert.equal(brief.build(input({board:errored})).status,'stale');
 const expired=brief.build(input({nowMs:now+5*3600000}));
 assert.equal(expired.status,'stale');
 const snapshotMismatch=brief.build(input({changes:change.project({
  version:1,source:'successive-readonly-syncs',status:'ready',
  before:'2026-12-17T05:30:00Z',after:'2026-12-17T05:55:00Z',
  counts:{new:1,new_waiting:1,updated:0,handoff:0,cleared:0,unchanged:2,monitored:3},
  events:[row('custom','a','new-waiting')],omitted:0})}));
 assert.equal(snapshotMismatch.changesVerified,false);
 assert.equal(snapshotMismatch.exceptions.length,0);
});
test('No duplicate priorities when a check-back also had a ClickUp status change',()=>{
 const changed=changeBrief([row('custom','due','updated',{fields:[
  {field:'s',from:'in progress',to:'for review'}]})],{
  new:0,new_waiting:0,updated:1,handoff:0,cleared:0,unchanged:8,monitored:9});
 const result=brief.build(input({changes:changed,followupPlan:{
  sourceReady:true,evidenceReady:true,unavailable:0,
  people:[group('Emily',{checkDue:[{item:due}]})]
 }}));
 assert.equal(result.exceptions.length,1);
 assert.equal(result.priorities[0].kind,'checkback');
 assert.equal(result.counts.due,1);
});
test('Only validated matching ClickUp URLs enter copy actions and daily list',()=>{
 const changed=changeBrief([row('custom','fresh','new-waiting')],{
  new:1,new_waiting:1,updated:0,handoff:0,cleared:0,unchanged:0,monitored:1});
 const tampered={...newItem,order:{...newItem.order,url:'https://other.example/t/fresh'}};
 const result=brief.build(input({changes:changed,followupPlan:{
  sourceReady:true,evidenceReady:true,unavailable:0,
  people:[group('Emily',{ready:[{item:tampered}]})]
 }}));
 assert.equal(result.priorities.length,1);
 assert.equal(result.priorities[0].canCopy,false,
   'Never offer a copy shortcut for a candidate with a mismatched source URL');
 assert.equal(brief.canonicalUrl('custom:../bad'),'');
 assert.equal(brief.canonicalUrl('custom:ok'),'https://app.clickup.com/t/ok');
});
test('Index and PWA wire daily summary before existing Overview without new provider calls',()=>{
 const read=n=>fs.readFileSync(path.join(__dirname,'../public',n),'utf8');
 const html=read('index.html'),app=read('board-app.js'),sw=read('sw.js');
 for(const id of ['daily-brief-section','daily-brief-summary','daily-brief-priorities',
  'daily-brief-counters','daily-brief-alerts-enable','daily-brief-alerts-disable'])
   assert(html.includes('id="'+id+'"'),id);
 assert(html.indexOf('id="daily-brief-section"')<html.indexOf('id="overview-title"'));
 assert(html.indexOf('src="./daily-brief.js"')<html.indexOf('src="./board-app.js"'));
 assert.match(sw,/daily-brief\.js/);assert.match(sw,/exception-alerts\.js/);
 assert.match(sw,/daily-brief\.css/);
 assert.match(app,/function drawDailyBrief\(precomputedPortfolio\)/);
 assert.match(app,/drawTeamFollowups\(\);drawDailyBrief\(overviewModel\)/);
 assert.match(app,/if\(!document\.hidden\|\|exceptionAlerts\?\.enabled\(\)\)loadBoard\(\)/);
 assert.doesNotMatch(read('daily-brief.js'),/fetch\s*\(|sendMessage\s*\(|createActivityEvent|localStorage/);
});

test('Phase 2 distinguishes user check-back, teammate Waiting On, and owner verification without guessing decisions',()=>{
 const check=brief.nextAction({kind:'checkback',person:'Emily'});
 assert.equal(check.lane,'your-check');
 assert.match(check.basis,/not provider-verified/);
 const reply=brief.nextAction({kind:'reply'});
 assert.equal(reply.label,'Your review');
 const handoff=brief.nextAction({kind:'handoff',person:'Emily'});
 assert.equal(handoff.lane,'teammate');
 assert.match(handoff.next,/previous outreach/);
 const unknown=brief.nextAction({kind:'new-waiting',person:''});
 assert.equal(unknown.lane,'verify');
 assert.doesNotMatch(unknown.next,/contact .*\./);
 const nobody=brief.nextAction({kind:'new-waiting',person:'Nobody'});
 assert.equal(nobody.lane,'verify');
 const customer=brief.nextAction({kind:'handoff',person:'Customer'});
 assert.equal(customer.lane,'external');
 assert.match(customer.label,/external/);
 const red=brief.nextAction({kind:'critical',person:'Drew'});
 assert.equal(red.lane,'teammate');
 assert.match(red.next,/do not assume it can safely wait/);
 const changed=brief.nextAction({kind:'changed',person:'Emily'});
 assert.equal(changed.lane,'verify');
 assert.doesNotMatch(changed.label,/decision/i);
});
test('Phase 2 next-action evidence is present on ranked cards without changing exception counts',()=>{
 const result=brief.build(input({changes:changeBrief([row('custom','fresh','new-waiting')],{
  new:1,new_waiting:1,updated:0,handoff:0,cleared:0,unchanged:0,monitored:1})}));
 assert.equal(result.priorities.length,1);
 assert.equal(result.priorities[0].nextAction.lane,'teammate');
 assert.equal(result.exceptions.length,1);
 assert.equal(result.notificationKeys.length,1);
 const app=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
 assert.match(app,/daily-brief-next/);
 assert.match(app,/esc\(entry\.nextAction\.next\)/);
});
