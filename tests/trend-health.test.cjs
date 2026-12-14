const test=require('node:test'),assert=require('node:assert/strict');
const trend=require('../src/trend-health.cjs');
const at=(d)=>d+'T01:00:00.000Z';
const t=(task_id,status,health)=>({task_id,status,health});
const fields=()=>{
  return{guild:[],custom:[],roadmap:[],improvements:[],adhoc:[]};
};
const append=(f,k,rows)=>{f[k]=rows;return f;};
function pass(prev,feeds,day){return trend.evolve(prev,feeds,at(day),day);}
const stream=(s,k='custom')=>s.weeks.at(-1).streams[k];
test('Monday start uses Eastern reporting day and ISO calendar boundaries',()=>{
 assert.equal(trend.monday('2026-12-14'),'2026-12-14');
 assert.equal(trend.monday('2027-01-03'),'2026-12-28');
 assert.equal(trend.monday('2027-01-04'),'2027-01-04');
 assert.equal(trend.diffDays('2026-12-14','2026-12-21'),7);
});
test('First successful observation creates a baseline, never fabricated historical progress',()=>{
 let f=append(fields(),'custom',[t('a','inquiry','amber'),t('b','complete','closed')]);
 let s=pass(null,f,'2026-12-14'),x=stream(s);
 assert.equal(x.new_alerts,0);
 assert.equal(x.completed,0);
 assert.equal(x.amber,1);
 assert.equal(x.active,1);
 assert.equal(s.first_observed,'2026-12-14');
 assert.equal(s.weeks.length,1);
 assert(!JSON.stringify(trend.publish(s)).includes('"items"'));
});
test('New alert, metadata-only clear, explicit completion tracked separately',()=>{
 let f=append(fields(),'custom',[t('a','inquiry','green'),t('b','inquiry','red')]);
 let s=pass(null,f,'2026-12-14');
 f=append(fields(),'custom',[t('a','inquiry','red'),t('b','inquiry','green')]);
 s=pass(s,f,'2026-12-15');
 assert.equal(stream(s).new_alerts,1);
 assert.equal(stream(s).cleared_warnings,1);
 assert.equal(stream(s).cleared_same_status,1);
 assert.equal(stream(s).completed,0);
 f=append(fields(),'custom',[t('a','complete','closed'),t('b','inquiry','green')]);
 s=pass(s,f,'2026-12-16');
 assert.equal(stream(s).completed,1);
 assert.equal(stream(s).cleared_warnings,1,'completion is not a green correction');
});
test('Re-fetching same state creates no new events, and disappearing tasks are not resolved',()=>{
 const f=append(fields(),'guild',[t('m1','in progress','red')]);
 let s=pass(null,f,'2026-12-14');
 s=pass(s,f,'2026-12-15');
 const none=fields();s=pass(s,none,'2026-12-16');
 assert.equal(stream(s,'guild').new_alerts,0);
 assert.equal(stream(s,'guild').cleared_warnings,0);
 assert.equal(stream(s,'guild').completed,0);
 assert.equal(stream(s,'guild').active,0);
});
test('On hold or parked does not clear a warning, cancellation does not count as completion',()=>{
 let s=pass(null,append(fields(),'custom',[t('c','inquiry','red')]),'2026-12-14');
 s=pass(s,append(fields(),'custom',[t('c','paused','parked')]),'2026-12-15');
 assert.equal(stream(s).cleared_warnings,0);
 s=pass(s,append(fields(),'custom',[t('c','cancelled','closed')]),'2026-12-16');
 assert.equal(stream(s).completed,0);
});
test('Seven-day persistent warnings and dependency blocks use separate measures',()=>{
 const f=append(fields(),'roadmap',[
  {task_id:'a',state:'active',status:'not started',health:'amber'},
  {task_id:'b',state:'blocked',status:'not started',health:''}
 ]);
 let s=pass(null,f,'2026-12-14');
 s=pass(s,f,'2026-12-21');
 assert.equal(stream(s,'roadmap').persistent_warnings,1);
 assert.equal(stream(s,'roadmap').dependency_blocked,1);
 assert.equal(stream(s,'roadmap').persistent_dependency_blocked,1);
 assert.equal(stream(s,'roadmap').new_alerts,0);
});
test('Roadmap blocked work never reports a cleared warning when parked',()=>{
 const a=append(fields(),'roadmap',[{task_id:'x',state:'active',status:'to do',health:'amber'}]);
 let s=pass(null,a,'2026-12-14');
 const b=append(fields(),'roadmap',[{task_id:'x',state:'excluded',status:'to do'}]);
 s=pass(s,b,'2026-12-15');
 assert.equal(stream(s,'roadmap').cleared_warnings,0);
});
test('Weekly event counts aggregate, current stocks overwrite, old weeks retain their endpoint',()=>{
 let f=append(fields(),'adhoc',[t('a','to do','green')]);
 let s=pass(null,f,'2026-12-14');
 f=append(fields(),'adhoc',[t('a','to do','red')]);
 s=pass(s,f,'2026-12-15');
 s=pass(s,f,'2026-12-16');
 assert.equal(stream(s,'adhoc').new_alerts,1);
 assert.equal(stream(s,'adhoc').red,1);
 assert.equal(s.weeks[0].days.length,3);
 f=append(fields(),'adhoc',[t('a','complete','closed')]);
 s=pass(s,f,'2026-12-21');
 assert.equal(s.weeks.length,2);
 assert.equal(s.weeks[0].streams.adhoc.red,1);
 assert.equal(stream(s,'adhoc').completed,1);
 assert.equal(stream(s,'adhoc').red,0);
});
test('Same sync stamp cannot count twice',()=>{
 const f=append(fields(),'custom',[t('a','inquiry','red')]);
 const one=pass(null,f,'2026-12-14');
 assert.equal(pass(one,f,'2026-12-14'),one);
});
test('Only 12 Monday-start weeks retained without truncating current episode age',()=>{
 const f=append(fields(),'custom',[t('a','inquiry','amber')]);
 let s=pass(null,f,'2026-01-05');
 for(let i=1;i<=14;i++){
  const d=new Date(Date.parse('2026-01-05T00:00:00Z')+i*7*86400000).toISOString().slice(0,10);
  s=pass(s,f,d);
 }
 assert.equal(s.weeks.length,12);
 assert.equal(s.first_observed,'2026-01-05');
 assert.equal(stream(s).persistent_warnings,1);
 assert.equal(s.weeks[0].week_start,'2026-01-26');
});
test('Published history contains no task IDs, task names, comments, or personal records',()=>{
 const f=append(fields(),'custom',[{task_id:'private-123',name:'Sensitive',status:'inquiry',health:'amber'}]);
 const s=pass(null,f,'2026-12-14'),pub=JSON.stringify(trend.publish(s));
 assert(!pub.includes('private-123'));
 assert(!pub.includes('Sensitive'));
 assert(!pub.includes('"items"'));
 assert.equal(trend.publish(s).retention_weeks,12);
});

test('Archive can seed existing 12 reported weeks and future writes update only current week',()=>{
 const f=append(fields(),'custom',[t('never-publish-task-id','inquiry','amber')]);
 let s=pass(null,f,'2026-01-05');
 for(let i=1;i<=15;i++){
  const d=new Date(Date.parse('2026-01-05T00:00:00Z')+i*7*86400000).toISOString().slice(0,10);
  s=pass(s,f,d);
 }
 assert.equal(s.weeks.length,12);
 const initial=trend.archiveRecords(s,true),next=trend.archiveRecords(s,false);
 assert.equal(initial.length,12);
 assert.equal(next.length,1);
 assert.equal(next[0].week_start,s.weeks.at(-1).week_start);
 assert.equal(initial[0].week_start,s.weeks[0].week_start);
 assert.equal(next[0].timezone,'America/New_York');
 assert.equal(next[0].schema_version,1);
 assert(!JSON.stringify(initial).includes('never-publish-task-id'));
 assert(!JSON.stringify(initial).includes('"items"'));
});

test('Older Manila weekly history is not silently reclassified into ET weeks',()=>{
 const feeds=append(fields(),'custom',[t('c','inquiry','red')]);
 const old=pass(null,feeds,'2026-12-13');
 old.timezone='Asia/Manila';
 old.weeks[0].streams.custom.new_alerts=72;
 const recent=pass(old,feeds,'2026-12-14');
 assert.equal(recent.timezone,'America/New_York');
 assert.equal(recent.weeks.length,1);
 assert.equal(recent.weeks[0].week_start,'2026-12-14');
 assert.equal(recent.weeks[0].streams.custom.new_alerts,0);
 assert.equal(recent.first_observed,'2026-12-14');
 assert.equal(trend.archiveRecords(recent)[0].timezone,'America/New_York');
});
