const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const log=require('../public/activity-log.js');
const file=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const task='roadmap:qa-child-a';
function event(id,type,at,person=''){
 return log.normalize({taskKey:task,eventType:type,
  sourceUrl:'https://app.clickup.com/t/qa-child-a',recipient:person,
  recordedAt:{toMillis:()=>at}},id);
}
test('Task and source URL identifiers are strict: no token-bearing URLs or arbitrary keys',()=>{
 assert.equal(log.taskKey('roadmap','qa-child-a'),task);
 assert.equal(log.taskKey('roadmap','qa?key=secret'),'');
 assert.equal(log.taskKey('other','qa-child-a'),'');
 assert(log.urlRx.test('https://app.clickup.com/t/qa-child-a'));
 assert(!log.urlRx.test('https://app.clickup.com/t/qa-child-a?token=secret'));
 assert(!log.urlRx.test('https://example.com/t/qa-child-a'));
 assert.equal(log.normalize({taskKey:task,eventType:'fake',recordedAt:1,sourceUrl:'https://app.clickup.com/t/qa-child-a'},'event-123'),null);
});
test('User-confirmed assigned request blocks duplicate draft, including on due check-back',()=>{
 const events=[event('event-0001','investigated',1000),
   event('event-0002','request-assigned',2000,'Vicky')];
 const current=log.summary(events,task);
 assert.equal(current.pending.recipient,'Vicky');
 assert.equal(log.followupStatus(current,'2026-12-18','2026-12-16').draftEligible,false);
 const due=log.followupStatus(current,'2026-12-16','2026-12-16');
 assert.equal(due.kind,'check-due');assert.equal(due.draftEligible,false);
});
test('Recorded response and completion suppress repeat outreach, without claiming ClickUp sync changed',()=>{
 const events=[event('event-0001','request-assigned',1000,'Drew'),
  event('event-0002','reply-observed',2000)];
 const responded=log.summary(events,task);
 assert.equal(responded.pending,null);
 assert.equal(log.followupStatus(responded,'','2026-12-16').kind,'reply-review');
 const completed=log.summary([...events,event('event-0003','completed',3000)],task);
 assert.equal(log.followupStatus(completed,'','2026-12-16').draftEligible,false);
 assert.equal(log.followupStatus(completed,'','2026-12-16').kind,'completed-check');
});
test('Needs-verification never clears an unresolved assignment or enables duplicate outreach',()=>{
 const records=[event('event-0001','request-assigned',1000,'Tim'),
  event('event-0002','needs-verification',2000)];
 const current=log.summary(records,task);
 assert.equal(current.pending.recipient,'Tim');
 assert.equal(current.uncertain,true);
 assert.equal(log.followupStatus(current,'','2026-12-16').kind,'needs-verification');
 assert.equal(log.followupStatus(current,'','2026-12-16').draftEligible,false);
});
test('Missing evidence and future check-backs are explicitly different states',()=>{
 const empty=log.summary([],task);
 assert.equal(log.followupStatus(empty,'','2026-12-16').kind,'unverified');
 assert.equal(log.followupStatus(empty,'','2026-12-16').draftEligible,true);
 const planned=log.followupStatus(empty,'2026-12-19','2026-12-16');
 assert.equal(planned.kind,'scheduled');assert.equal(planned.draftEligible,false);
});
test('Private cloud journal is append-only, scoped and timestamped by server',()=>{
 const rules=file('firestore.rules'),gateway=file('public/cloud-gateway.js');
 assert.match(rules,/match \/privateUsers\/\{userId\}\/activityEvents\/\{eventId\}/);
 assert.match(rules,/allow create: if owns\(userId\)/);
 assert.match(rules,/allow update, delete: if false/);
 assert.match(rules,/request\.resource\.data\.recordedAt == request\.time/);
 assert.match(rules,/request\.resource\.data\.eventType != 'request-assigned'/);
 assert.match(gateway,/createActivityEvent\(event\)/);
 assert.match(gateway,/recordedAt:serverTimestamp\(\)/);
 assert.match(gateway,/orderBy\('recordedAt','desc'\),limit\(500\)/);
 assert.doesNotMatch(gateway,/clickup\.com\/api|fetch\(.+clickup/i);
});
test('UI keeps explicit confirmation and explains recorded evidence is not independent verification',()=>{
 const html=file('public/index.html'),ui=file('public/activity-ui.js'),
  board=file('public/board-app.js'),sw=file('public/sw.js');
 for(const x of ['activity-dialog','activity-confirm','activity-save','activity-recipient','activity-history'])
  assert(html.includes('id="'+x+'"'));
 assert.match(html,/not independently verify/i);
 assert.match(html,/type="checkbox" id="activity-confirm" required/);
 assert.match(ui,/confirmed=\$\('activity-confirm'\)\.checked/);
 assert.match(board,/function followupDecision\(item\)/);
 assert.match(board,/candidate=selected\.items\.filter\(item=>followupDecision\(item\)\.draftEligible\)/);
 assert.match(board,/teamFollowups\.message\(selected\)/);
 assert.doesNotMatch(board,/teamFollowups\.message\(\{\.\.\.selected,items:candidate\}\)/);
 assert.match(board,/function openActivity\(button\)/);
 assert.match(board,/activityButton\('roadmap',t\.task_id\)/);
 assert.match(board,/activityButton\(item\.key,o\.task_id\)/);
 assert.match(sw,/activity-log\.js/);assert.match(sw,/activity-ui\.css/);
});
