const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const core=require('../public/activity-log.js');
const source=path=>fs.readFileSync(require('node:path').join(__dirname,'..',path),'utf8');
const url=id=>'https://app.clickup.com/t/'+id;
const task='roadmap:qa-product';
function evt(id,type,at,recipient='Emily',reviewOn='',which=task){
 return core.normalize({taskKey:which,eventType:type,sourceUrl:url(which.split(':')[1]),
   recipient,reviewOn,recordedAt:{toMillis:()=>at}},id);
}
const taskRow=(id='qa-product',who='Emily')=>({
 key:'roadmap',label:'Product Roadmap',order:{
  task_id:id,name:'QA '+id,waiting_on:who,url:url(id)
 }});
test('Google Chat journal entries require strict user-confirmed fields and real dates',()=>{
 assert(core.TYPES.some(t=>t.id==='chat-sent'));
 assert(core.TYPES.some(t=>t.id==='chat-reply-observed'));
 assert(core.TYPES.some(t=>t.id==='chat-checkback-scheduled'));
 assert.equal(core.validDate('2026-12-17'),true);
 assert.equal(core.validDate('2026-02-30'),false);
 assert.equal(core.validDate('2026-13-01'),false);
 assert.equal(core.validDate('2026-12-17T00:00:00Z'),false);
 assert.equal(evt('chat-00001','chat-sent',2000).eventType,'chat-sent');
 assert.equal(core.normalize({taskKey:task,eventType:'chat-sent',sourceUrl:url('qa-product'),
  recipient:'',recordedAt:2000},'chat-00001'),null);
 assert.equal(core.normalize({taskKey:task,eventType:'chat-checkback-scheduled',sourceUrl:url('qa-product'),
  recipient:'Emily',recordedAt:2000},'chat-00001'),null);
 assert.equal(core.normalize({taskKey:task,eventType:'chat-sent',sourceUrl:url('qa-product'),
  recipient:'Emily',reviewOn:'2026-02-30',recordedAt:2000},'chat-00001'),null);
 assert.equal(core.normalize({taskKey:task,eventType:'chat-reply-observed',sourceUrl:url('qa-product'),
  recipient:'Emily',reviewOn:'2026-12-18',recordedAt:2000},'chat-00001'),null);
 assert.equal(evt('chat-00001','chat-sent',2000,'Emily','2026-12-18').reviewOn,'2026-12-18');
});
test('Copy is not a send; manual sent record blocks duplicate outreach and enables ET due check',()=>{
 const empty=core.summary([],task,'Emily');
 assert.equal(empty.chatPending,null);
 assert.equal(core.followupStatus(empty,'','2026-12-17').draftEligible,true);
 const sent=evt('chat-00002','chat-sent',2000,'Emily','2026-12-18');
 const record=core.summary([sent],task,'Emily');
 assert.equal(record.chatPending.eventType,'chat-sent');
 assert.equal(record.chatReviewOn,'2026-12-18');
 assert.equal(core.followupStatus(record,'','2026-12-17').kind,'awaiting-reply');
 assert.equal(core.followupStatus(record,'','2026-12-18').kind,'check-due');
 assert.equal(core.followupStatus(record,'','2026-12-18').draftEligible,false);
 assert.match(core.followupStatus(record,'','2026-12-18').reason,/actual conversation/);
});
test('Manual check-back reschedules pending Chat only; reply clears Chat pending without completing ClickUp',()=>{
 const events=[
  evt('chat-00001','chat-sent',1000,'Emily','2026-12-18'),
  evt('chat-00002','chat-checkback-scheduled',2000,'Emily','2026-12-22')
 ];
 let state=core.summary(events,task,'Emily');
 assert.equal(state.chatReviewOn,'2026-12-22');
 assert.equal(core.followupStatus(state,'','2026-12-19').kind,'awaiting-reply');
 assert.equal(core.followupStatus(state,'','2026-12-22').kind,'check-due');
 events.push(evt('chat-00003','chat-reply-observed',3000,'Emily'));
 state=core.summary(events,task,'Emily');
 assert.equal(state.chatPending,null);
 assert.equal(state.chatReviewOn,'');
 assert.equal(state.chatReply.eventType,'chat-reply-observed');
 assert.equal(core.followupStatus(state,'','2026-12-23').kind,'reply-review');
 assert.equal(core.followupStatus(state,'','2026-12-23').draftEligible,false);
 assert.equal(state.completion,null,'A Chat reply must never mark the ClickUp task completed');
 events.push(evt('chat-00004','chat-checkback-scheduled',4000,'Emily','2026-12-25'));
 state=core.summary(events,task,'Emily');
 assert.equal(state.chatReviewOn,'','Cannot schedule an outstanding Chat check-back after a reply');
});
test('Recipient-specific statuses cannot claim a new teammate was previously contacted',()=>{
 const emily=evt('chat-00001','chat-sent',1000,'Emily','2026-12-18');
 const arra=evt('chat-00002','chat-sent',2000,'Arra','2026-12-20');
 assert.equal(core.summary([emily],task,'Arra').chatPending,null);
 assert.equal(core.summary([emily],task,'Emily').chatPending.id,'chat-00001');
 assert.equal(core.summary([emily,arra],task,'Emily').chatReviewOn,'2026-12-18');
 assert.equal(core.summary([emily,arra],task,'Arra').chatReviewOn,'2026-12-20');
 assert.deepEqual(core.chatHistory([emily,arra],'Emily').map(e=>e.id),['chat-00001']);
});
test('Private history retains user-confirmed events even after a Waiting On task is reviewed',()=>{
 const events=[evt('chat-00001','chat-sent',1000),evt('chat-00002','chat-reply-observed',2000),
  evt('chat-00003','chat-sent',3000,'Drew','', 'custom:old-removed')];
 const history=core.chatHistory(events,'Emily');
 assert.equal(history.length,2);
 assert.deepEqual(history.map(e=>e.eventType),['chat-reply-observed','chat-sent']);
 assert(history.every(e=>e.sourceUrl===url('qa-product')));
});
test('Per-person follow-up summary distinguishes awaiting, due, replied and not recorded',()=>{
 const items=[taskRow('a'),taskRow('b'),taskRow('c'),taskRow('d')];
 const events=[
  evt('chat-00001','chat-sent',1000,'Emily','2026-12-20','roadmap:a'),
  evt('chat-00002','chat-sent',2000,'Emily','2026-12-17','roadmap:b'),
  evt('chat-00003','chat-sent',3000,'Emily','','roadmap:c'),
  evt('chat-00004','chat-reply-observed',4000,'Emily','','roadmap:c')
 ];
 const summary=core.teamSummary(items,events,'2026-12-17',()=> '');
 assert.deepEqual(summary,{visible:4,contacted:3,awaiting:1,due:1,replied:1,
   unrecorded:1,verify:3});
});
test('Private cloud uses atomic writeBatch, readback, and strict recipient/date event rules',()=>{
 const gateway=source('public/cloud-gateway.js'),rules=source('firestore.rules'),
  html=source('public/index.html'),board=source('public/board-app.js'),
  tracker=source('public/followup-tracker.js'),composer=source('public/followup-composer.js'),
  sw=source('public/sw.js');
 assert.match(gateway,/async function createActivityEvents\(events\)/);
 assert.match(gateway,/const batch=writeBatch\(db\)/);
 assert.match(gateway,/await batch\.commit\(\)/);
 assert.match(gateway,/getDocFromServer/);
 assert.match(gateway,/recordedAt:serverTimestamp\(\)/);
 assert.match(rules,/match \/privateUsers\/\{userId\}\/activityEvents\/\{eventId\}/);
 assert.match(rules,/allow update, delete: if false/);
 assert.match(rules,/chat-sent/);
 assert.match(rules,/chat-reply-observed/);
 assert.match(rules,/chat-checkback-scheduled/);
 assert.match(rules,/request\.resource\.data\.recordedAt == request\.time/);
 assert.match(rules,/request\.resource\.data\.get\('reviewOn',''\)/);
 assert.match(html,/id="followup-tracker-dialog"/);
 assert.match(html,/id="followup-tracker-confirm" required/);
 assert.match(html,/id="followup-history-open"/);
 assert.match(board,/function drawContactHistory\(byPerson\)/);
 assert.match(board,/createActivityEvents\(records\)/);
 assert.match(composer,/session\.lastCopied/);
 assert.match(composer,/followup-composer-record/);
 assert.match(tracker,/followup-tracker-duplicate/);
 assert.match(tracker,/current\.ready/);
 assert.match(sw,/followup-tracker\.js/);
 assert.match(sw,/followup-tracker\.css/);
 assert(!/sendMessage\(|fetch\(|clickup\.com\/api/.test(tracker));
});
