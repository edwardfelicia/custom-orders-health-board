const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const road=require('../src/product-roadmap.cjs'),trend=require('../src/trend-health.cjs');
const source=fs.readFileSync(path.join(__dirname,'../scripts/sync.mjs'),'utf8');
const stamp='2026-12-14T00:00:00.000Z',day='2026-12-14';
const task=(id,parent,status='not started',deps=[])=>
 ({id,name:id,parent,status:{status,type:status==='done'?'closed':'open'},
   dependencies:deps.map(depends_on=>({task_id:id,depends_on})),
   assignees:[{id:'123',username:'QA'}],custom_fields:[]});
const product=(id,launch)=>({...task(id,null),custom_fields:[{name:'Target Launch',value:{name:launch}}]});
test('Roadmap trace excludes template, summary phases and preserves blocked evidence privately',()=>{
 const root=product('real','Q1 2027'),template=product(road.TEMPLATE_ID,'Q1 2027');
 const phase=task('phase','real'),ready=task('ready','phase');
 const waiting=task('waiting','phase','not started',['ready']);
 const done=task('finished','phase','done'),parked=product('park','Parking Lot');
 const data=road.assemble([root,phase,ready,waiting,done,template,
   task('templChild',road.TEMPLATE_ID),parked,task('parkChild','park')],stamp,day);
 const state=Object.fromEntries(data.trend_items.map(t=>[t.task_id,t.state]));
 assert.equal(state.ready,'active');
 assert.equal(state.waiting,'blocked');
 assert.equal(state.finished,'complete');
 assert.equal(state.parkChild,'excluded');
 assert.equal(state.phase,undefined);
 assert.equal(state.templChild,undefined);
 assert.equal(data.counts.blocked,1);
});
test('Trace and snapshot keep completion separate from unblocking and green',()=>{
 const f={guild:[],custom:[],improvements:[],adhoc:[],roadmap:[]};
 const first=road.assemble([product('real','Q1 2027'),task('a','real')],stamp,day);
 const state1=trend.evolve(null,{...f,roadmap:first.trend_items},stamp,day);
 const future=road.assemble([product('real','Q1 2027'),task('a','real','done')],
   '2026-12-15T00:00:00Z','2026-12-15');
 const state2=trend.evolve(state1,{...f,roadmap:future.trend_items},
  '2026-12-15T00:00:00Z','2026-12-15');
 assert.equal(state2.weeks[0].streams.roadmap.completed,1);
 assert.equal(state2.weeks[0].streams.roadmap.cleared_warnings,0);
});
test('Sync includes required source diagnostics but cannot publish trace IDs',()=>{
 assert.match(source,/delete roadmapBoard\.trend_items;/);
 assert.match(source,/board\.trends=trends\.publish\(currentTrends\)/);
 assert.match(source,/board\.meta\.source_sync=sourceSync/);
 assert.match(source,/trend_state:currentTrends/);
 assert.match(source,/batch\.set\(db\.doc\('board\/current'\),publishedData\)/);
});

test('Sync archives one per-week aggregate doc atomically without ever deleting older history',()=>{
 assert.match(source,/trends\.archiveRecords\(currentTrends,old\.trend_archive_version!==1\)/);
 assert.match(source,/trend_archive_version:1/);
 assert.match(source,/weeklyHealthHistory\//);
 assert.match(source,/batch\.set\(db\.doc\('weeklyHealthHistory\/ET_'\+week\.week_start\),week\)/);
 assert.doesNotMatch(source,/batch\.delete\(db\.doc\('weeklyHealthHistory/);
 const rules=fs.readFileSync(path.join(__dirname,'../firestore.rules'),'utf8');
 assert.match(rules,/match \/weeklyHealthHistory\/\{weekStart\} \{/);
 assert.match(rules,/allow get, list: if approved\(\)/);
});
