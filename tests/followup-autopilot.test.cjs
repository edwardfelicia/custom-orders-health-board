const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const auto=require('../public/followup-autopilot.js');
const team=require('../public/team-followups.js');
const log=require('../public/activity-log.js');
const source=file=>fs.readFileSync(path.join(__dirname,'../public',file),'utf8');
const date='2026-12-17';
function task(key,id,name,who='Emily',other={}){
 return{key,task_id:id,name,waiting_on:who,health:'amber',
  url:'https://app.clickup.com/t/'+id,...other};
}
const index=(items,coverage=5)=>({followup_index:{
 source:'explicit-waiting-on',scanned_sources:coverage,
 people:['Emily','Vicky'],items
}});
function event(id,kind,taskId,type,person,when=1,reviewOn=''){
 return log.normalize({taskKey:kind+':'+taskId,
  eventType:type,sourceUrl:'https://app.clickup.com/t/'+taskId,
  recipient:person,recordedAt:when,reviewOn},id);
}
function plan(board,events=[],hidden=()=>false){
 const people=team.pendingPeople(board,null,hidden);
 return auto.build(people,item=>{
  const record=log.summary(events,log.taskKey(item.key,item.order.task_id),item.order.waiting_on);
  return log.followupStatus(record,item.order.next_review_on||'',date);
 },{sourceReady:board?.followup_index?.source==='explicit-waiting-on'&&
   Array.isArray(board.followup_index.items),
 unavailable:Math.max(0,5-(board?.followup_index?.scanned_sources||0))});
}
test('Missing or partial source is not treated as a verified all-clear',()=>{
 const empty=plan(null);
 assert.equal(empty.sourceReady,false);
 assert.equal(empty.people.length,0);
 assert.equal(empty.unavailable,5);
 const partial=plan(index([],3));
 assert.equal(partial.sourceReady,true);
 assert.equal(partial.totals.visible,0);
 assert.equal(partial.unavailable,2);
});
test('Auto-prepared draft keeps all eligible explicit tasks grouped by verified product parent',()=>{
 const board=index([
  task('roadmap','a','Marketing Videos','Emily',{product_id:'parent1',product_name:'Dice'}),
  task('roadmap','b','Retailer Mailer','Emily',{product_id:'parent1',product_name:'Dice'}),
  task('custom','c','Custom Waiting'),
  task('roadmap','d','Final Variant Name','Emily',{product_id:'parent2',product_name:'Counter Dice'})
 ]);
 const view=plan(board);
 const emily=view.people.find(p=>p.person==='Emily');
 assert.equal(emily.ready.length,4);
 assert.equal(emily.review.length,0);
 const draft=auto.readyDraft(emily,team.message);
 assert.equal((draft.match(/https:\/\/app\.clickup\.com\/t\//g)||[]).length,4);
 assert.equal((draft.match(/Product Roadmap — Dice\n/g)||[]).length,1);
 assert.match(draft,/• Marketing Videos\n  https:\/\/app\.clickup\.com\/t\/a/);
 assert.match(draft,/• Retailer Mailer\n  https:\/\/app\.clickup\.com\/t\/b/);
 assert.match(draft,/Custom Orders\n• Custom Waiting/);
 assert(!draft.includes(']('));
});
test('Known pending contact is not recopied: due check-back and verified reply are review-first',()=>{
 const board=index([
  task('custom','new','Unrecorded check-in'),
  task('custom','due','Previously contacted due'),
  task('roadmap','reply','Reply needs review'),
  task('roadmap','future','Chat waiting quietly')
 ]);
 const events=[
  event('event-0001','custom','due','chat-sent','Emily',1000,'2026-12-16'),
  event('event-0002','roadmap','reply','chat-reply-observed','Emily',1001),
  event('event-0003','roadmap','future','chat-sent','Emily',1002,'2026-12-19')
 ];
 const view=plan(board,events),g=view.people[0];
 assert.equal(g.ready.length,1);
 assert.equal(g.review.length,2);
 assert.equal(g.waiting.length,1);
 assert.equal(g.checkDue.length,1);
 assert.equal(g.replyReview.length,1);
 assert.equal(view.totals.attentionPeople,1);
 assert.equal(g.items[0].item.order.task_id,'due','Due check-back should be presented before new outreach');
 const draft=auto.readyDraft(g,team.message);
 assert.match(draft,/Unrecorded check-in/);
 for(const name of ['Previously contacted due','Reply needs review','Chat waiting quietly'])
  assert(!draft.includes(name),'Existing evidence must not be casually recopied');
});
test('Previously contacted recipient is not mistakenly suppressed for another teammate',()=>{
 const board=index([task('custom','common','Handoff for Vicky','Vicky')]);
 const events=[event('event-0001','custom','common','chat-sent','Emily',1000,'2026-12-20')];
 const view=plan(board,events);
 assert.equal(view.people[0].person,'Vicky');
 assert.equal(view.people[0].ready.length,1);
});
test('ClickUp Waiting On changes automatically remove resolved tasks on next snapshot',()=>{
 const records=[task('custom','a','Task A'),task('custom','b','Task B')];
 const before=plan(index(records));
 assert.equal(before.totals.ready,2);
 const after=plan(index(records.filter(r=>r.task_id!=='a')));
 assert.equal(after.totals.ready,1);
 assert.equal(after.totals.visible,1);
 assert(!auto.readyDraft(after.people[0],team.message).includes('Task A'));
 const reviewed=plan(index(records),[],(kind,id)=>id==='b');
 assert.equal(reviewed.totals.visible,1,'User-reviewed tasks are not automatically marked complete');
});
test('Unsafe links, IDs and unknown decisions never enter one-click copy',()=>{
 const b=index([task('custom','a','Safe'),
  {...task('custom','bad','Unsafe'),url:'https://app.clickup.com/t/other'},
  {...task('custom','suspicious','Unsafe token'),url:'https://app.clickup.com/t/suspicious?token=hello'}
 ]);
 const view=plan(b),g=view.people[0];
 assert.equal(g.ready.length,1);
 assert.equal(view.totals.skipped,2);
 assert.equal(auto.classify({kind:'new-unknown',draftEligible:true}),'review');
 assert.equal(auto.classify(null),'review');
 assert.equal(auto.classify({kind:'awaiting-reply',draftEligible:false}),'waiting');
 assert.equal(auto.safeItem({order:{task_id:'bad',url:'javascript:alert(1)'}}),null);
 const unknown=auto.build([{person:'Emily',result:{ready:true,items:[{
  key:'custom',label:'Custom Orders',health:'amber',order:task('custom','a','Safe')
 }]}}],()=>({kind:'new-unknown',draftEligible:true}),{sourceReady:true,unavailable:0});
 assert.equal(unknown.totals.ready,0);
 assert.equal(unknown.totals.review,1);
});
test('One-click suggestions pause safely until private contact evidence is loaded',()=>{
 const b=index([task('custom','fresh','Task with unknown contact history')]);
 const people=team.pendingPeople(b,null,null);
 const pending=auto.build(people,()=>({kind:'unverified',draftEligible:true}),{
  sourceReady:true,unavailable:0,evidenceReady:false
 });
 assert.equal(pending.evidenceReady,false);
 assert.equal(pending.totals.ready,0);
 assert.equal(pending.totals.review,1);
 assert.equal(auto.readyDraft(pending.people[0],team.message),'');
 const connected=auto.build(people,()=>({kind:'unverified',draftEligible:true}),{
  sourceReady:true,unavailable:0,evidenceReady:true
 });
 assert.equal(connected.totals.ready,1);
});
test('Quiet waiting teammates stay available without crowding new-action list',()=>{
 const b=index([task('custom','e','Emily waiting','Emily'),task('custom','v','Vicky new','Vicky')]);
 const events=[event('event-0001','custom','e','chat-sent','Emily',1000,'2026-12-22')];
 const view=plan(b,events);
 assert.equal(view.people[0].person,'Vicky');
 assert.equal(view.people[0].urgent,1);
 assert.equal(view.people[1].person,'Emily');
 assert.equal(view.people[1].urgent,0);
 assert.equal(view.totals.waiting,1);
});
test('The shortcut is clipboard-only and the full-task composer remains intact',()=>{
 const html=source('index.html'),app=source('board-app.js'),sw=source('sw.js'),
  module=source('followup-autopilot.js'),css=source('followup-autopilot.css');
 for(const id of ['followup-auto-section','followup-auto-list','followup-auto-summary',
  'followup-ready-copy','followup-copy','followup-composer-dialog'])
  assert(html.includes('id="'+id+'"'),id);
 assert(html.indexOf('src="./followup-autopilot.js"')<
   html.indexOf('src="./board-app.js"'));
 assert.match(sw,/followup-autopilot\.js/);
 assert.match(sw,/followup-autopilot\.css/);
 assert.match(app,/function drawAutoFollowups\(plan\)/);
 assert.match(app,/sourceReady,evidenceReady:personalReady/);
 assert.match(app,/function copyReady\(person,button\)/);
 assert.match(app,/copyText\(draft\)\.then\(/);
 assert.match(app,/copyTeam\(state\.followupPerson,this\)/);
 assert.match(app,/followupComposer\?\.open\(/);
 assert.match(css,/grid-template-columns:repeat\(2/);
 assert.match(css,/@media\(max-width:550px\)/);
 assert(!/fetch\s*\(|createActivityEvent\s*\(|sendMessage\s*\(|saveAction\s*\(/.test(module));
});

test('Phase 3 suggests a live-thread check rather than repeated outreach when contact is pending',()=>{
 const b=index([task('custom','due','Existing due request'),
                task('custom','new','Possible new check-in')]);
 const view=plan(b,[event('event-0001','custom','due','chat-sent','Emily',1000,'2026-12-16')]);
 const g=view.people.find(x=>x.person==='Emily');
 assert.equal(g.guidance.lane,'due');
 assert.match(g.guidance.next,/before another reminder/);
 assert.equal(g.ready.length,1);
 assert.equal(g.copyEnabled,true);
 const draft=auto.readyDraft(g,team.message);
 assert(!draft.includes('Existing due request'));
 assert(draft.includes('Possible new check-in'));
});
test('Phase 3 disables one-click suggested copying when any feed or private evidence is missing',()=>{
 const b=index([task('custom','x','Unverified Chat prior contact')],4);
 const partial=plan(b);
 assert.equal(partial.people[0].copyEnabled,false);
 assert.equal(partial.people[0].guidance.lane,'verify');
 assert.equal(auto.readyDraft(partial.people[0],team.message),'');
 const people=team.pendingPeople(index([task('custom','x','Unverified Chat prior contact')]),null,null);
 const loading=auto.build(people,()=>({kind:'unverified',draftEligible:true}),{
   sourceReady:true,unavailable:0,evidenceReady:false});
 assert.equal(loading.people[0].copyEnabled,false);
 assert.equal(auto.readyDraft(loading.people[0],team.message),'');
});
test('Phase 3 distinguishes user-confirmed replies, uncertain contact and quiet waiting',()=>{
 const reply=auto.guidance({checkDue:[],replyReview:[{}],review:[{}],ready:[]},true);
 assert.equal(reply.lane,'reply');
 const verify=auto.guidance({checkDue:[],replyReview:[],review:[{}],ready:[{}]},true);
 assert.equal(verify.lane,'verify');
 const possible=auto.guidance({checkDue:[],replyReview:[],review:[],ready:[{}]},true);
 assert.equal(possible.lane,'possible');
 assert.match(possible.next,/No contact was confirmed/);
 const waiting=auto.guidance({checkDue:[],replyReview:[],review:[],ready:[]},true);
 assert.equal(waiting.lane,'waiting');
 const app=source('board-app.js');
 assert.match(app,/followup-next/);
 assert.match(app,/ready&&group.copyEnabled/);
});

test('Phase 3 does not offer one-click drafts on a stale source even with complete contact history',()=>{
 const board=index([task('custom','x','Unverified prior message')]);
 const people=team.pendingPeople(board,null,null);
 const stale=auto.build(people,()=>({kind:'unverified',draftEligible:true}),{
   sourceReady:true,unavailable:0,evidenceReady:true,sourceFresh:false});
 assert.equal(stale.people[0].ready.length,1);
 assert.equal(stale.people[0].copyEnabled,false);
 assert.equal(stale.people[0].guidance.lane,'verify');
 assert.equal(auto.readyDraft(stale.people[0],team.message),'');
 assert.match(source('board-app.js'),/sourceFresh/);
});
