const test=require('node:test'),assert=require('node:assert/strict');
const view=require('../public/trend-view.js');
const records=[
 {week_start:'2026-12-14',days_observed:2,streams:{
   guild:{new_alerts:3,cleared_warnings:2,completed:1,red:2,amber:1,active:5},
   custom:{new_alerts:4,cleared_warnings:1,cleared_same_status:1,completed:2,red:1,amber:4,active:11},
   roadmap:{dependency_blocked:195,persistent_dependency_blocked:8,active:41},
   improvements:{new_alerts:1},adhoc:{new_alerts:2}
 }},
 {week_start:'2026-12-21',days_observed:1,streams:{
   custom:{new_alerts:1,completed:1,red:0},roadmap:{dependency_blocked:188}
 }}
];
const input={version:1,first_observed:'2026-12-14',weeks:records,last_sync:'2026-12-21T01:00:00.000Z',
  retention_weeks:12,persistence_days:7};
test('Model correctly totals five sources without treating blocked work as health alert',()=>{
 const m=view.build(input,'all','2026-12-14');
 assert.equal(m.metrics.new_alerts,10);
 assert.equal(m.metrics.completed,3);
 assert.equal(m.metrics.dependency_blocked,195);
 assert.equal(m.metrics.red,3);
 assert.equal(m.rows.length,5);
});
test('Workstream filter keeps roadmap dependency blocks distinct from warnings',()=>{
 const m=view.build(input,'roadmap','2026-12-14');
 assert.equal(m.metrics.new_alerts,0);
 assert.equal(m.metrics.dependency_blocked,195);
 assert.equal(m.metrics.persistent_dependency_blocked,8);
 assert.equal(m.series[1].dependency_blocked,188);
});
test('Defaults to latest available week and preserves baseline date',()=>{
 const m=view.build(input,'all','missing');
 assert.equal(m.week_start,'2026-12-21');
 assert.equal(m.first_observed,'2026-12-14');
 assert.equal(m.metrics.completed,1);
});
test('Missing/legacy data is explicitly unavailable, not falsely zero progress',()=>{
 const m=view.build(null,'all','');
 assert.equal(m.available,false);
 assert.match(m.message,/No trend baseline yet/);
 assert.equal(view.build({version:0,weeks:records},'all','').available,false);
});
test('Empty source rows and nonnumeric counts cannot create fake results',()=>{
 const m=view.build({version:1,weeks:[{week_start:'2026-12-14',
   streams:{custom:{completed:'oops',new_alerts:-4}}}]},'all','');
 assert.equal(m.metrics.completed,0);
 assert.equal(m.metrics.new_alerts,0);
});

test('Weekly trends keep a strict rolling 12-week display even if the archive is longer',()=>{
 const longer=Array.from({length:17},(_,i)=>({week_start:new Date(Date.parse('2026-01-05T00:00:00Z')+i*7*86400000).toISOString().slice(0,10),days_observed:7,streams:{}}));
 const model=view.build({...input,weeks:longer},'all','');
 assert.equal(model.weeks.length,12);
 assert.equal(model.series.length,12);
 assert.equal(model.retention_weeks,12);
 assert.equal(model.weeks[0].week_start,longer[5].week_start);
 assert.equal(model.weeks.at(-1).week_start,longer.at(-1).week_start);
});
