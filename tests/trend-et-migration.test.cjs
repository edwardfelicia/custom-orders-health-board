const test=require('node:test'),assert=require('node:assert/strict');
const migration=require('../src/trend-et-migration.cjs');
const trend=require('../src/trend-health.cjs');
const fs=require('node:fs'),path=require('node:path');
const keys=migration.STREAMS;
function data(){
 const streams=Object.fromEntries(keys.map(k=>[k,{
   new_alerts:0,cleared_warnings:0,cleared_same_status:0,completed:0,
   persistent_warnings:0,dependency_blocked:0,persistent_dependency_blocked:0,
   red:0,amber:0,green:0,active:0
 }]));
 const legacy=JSON.parse(JSON.stringify(streams));
 legacy.custom.cleared_warnings=9;legacy.custom.cleared_same_status=8;
 legacy.custom.completed=6;legacy.guild.cleared_warnings=2;
 legacy.guild.cleared_same_status=1;legacy.roadmap.dependency_blocked=195;
 legacy.roadmap.red=25;
 streams.custom.cleared_warnings=1;streams.custom.completed=2;
 streams.guild.cleared_warnings=2;streams.guild.cleared_same_status=1;
 streams.roadmap.dependency_blocked=195;streams.roadmap.red=25;
 const state={version:1,timezone:'America/New_York',
  first_observed:'2026-12-14',last_sync:'2026-12-14T15:15:55.041Z',
  weeks:[{week_start:'2026-12-14',days:['2026-12-14'],
    last_sync:'2026-12-14T15:15:55.041Z',streams}]};
 const old={legacy_et_migration:null};
 const doc={timezone:'Asia/Manila',week_start:'2026-12-14',
  last_sync:'2026-12-14T14:30:43.787Z',days_observed:1,streams:legacy};
 return{old,state,doc};
}
test('Only audited event counters are added, not current active stocks',()=>{
 const {old,state,doc}=data();
 const result=migration.convert(state,doc,old,'2026-12-14T15:40:00.000Z');
 assert.equal(result.changed,true);
 const week=result.state.weeks[0],streams=week.streams;
 assert.equal(streams.custom.cleared_warnings,10);
 assert.equal(streams.custom.cleared_same_status,8);
 assert.equal(streams.custom.completed,8);
 assert.equal(streams.guild.cleared_warnings,4);
 assert.equal(streams.guild.cleared_same_status,2);
 assert.equal(streams.roadmap.dependency_blocked,195);
 assert.equal(streams.roadmap.red,25);
 assert.equal(streams.roadmap.completed,0);
 assert.equal(result.state.timezone,'America/New_York');
 assert.equal(result.state.weeks.length,1);
 assert.equal(result.state.weeks[0].days.length,1);
 assert.equal(result.marker.precision.includes('weekly-aggregate'),true);
 assert.equal(result.backup.legacy_week.timezone,'Asia/Manila');
 assert.equal(result.backup.et_before.streams.custom.completed,2);
 assert.equal(result.backup.et_after.streams.custom.completed,8);
 // Pure conversion must not mutate its input or legacy archival source.
 assert.equal(state.weeks[0].streams.custom.completed,2);
 assert.equal(doc.streams.custom.completed,6);
 const archive=trend.archiveRecords(result.state);
 assert.equal(archive.length,1);
 assert.equal(archive[0].streams.custom.completed,8);
 assert.equal(archive[0].timezone,'America/New_York');
});
test('Migration is idempotent and never merges an older archive twice',()=>{
 const {state,doc,old}=data();
 const once=migration.convert(state,doc,old,'2026-12-14T15:40:00Z');
 const twice=migration.convert(once.state,doc,
   {legacy_et_migration:once.marker},'2026-12-14T16:00:00Z');
 assert.equal(twice.changed,false);
 assert.equal(twice.reason,'already-migrated');
 assert.equal(twice.state.weeks[0].streams.custom.completed,8);
});
test('Conflicting historical week, timezone or timestamp is rejected',()=>{
 const {state,doc,old}=data();
 for(const changed of [
  {timezone:'America/New_York'}, {week_start:'2026-12-07'},
  {last_sync:'2026-12-14T14:35:00Z'},{days_observed:2}
 ]) {
  const candidate={...doc,...changed};
  const res=migration.convert(state,candidate,old,'2026-12-14T16:00:00Z');
  assert.equal(res.changed,false,JSON.stringify(changed));
 }
 assert.equal(migration.convert({...state,first_observed:'2026-12-07'},
   doc,old,'2026-12-14T16:00:00Z').changed,false);
 assert.equal(migration.convert({...state,timezone:'Asia/Manila'},
   doc,old,'2026-12-14T16:00:00Z').changed,false);
});
test('Invalid or negative historical metrics never reach ET live state',()=>{
 const {state,doc,old}=data();
 doc.streams.custom.completed=-1;
 assert.equal(migration.convert(state,doc,old,'2026-12-14T16:00:00Z').changed,false);
 doc.streams.custom.completed=6;
 doc.streams.custom.cleared_same_status=10;
 assert.equal(migration.convert(state,doc,old,'2026-12-14T16:00:00Z').changed,false);
});
test('One-time Firestore migration is batched atomically with backup and marker',()=>{
 const sync=fs.readFileSync(path.join(__dirname,'../scripts/sync.mjs'),'utf8');
 assert.match(sync,/etMigration\.convert\(currentTrends,/);
 assert.match(sync,/legacy_et_migration:historyMigration\?\.changed\?historyMigration\.marker/);
 assert.match(sync,/batch\.create\(db\.doc\('internal\/etTrendMigrationBackup_20261214'\)/);
 assert.match(sync,/batch\.set\(stateRef,privateData\)/);
 assert.match(sync,/batch\.set\(db\.doc\('board\/current'\),publishedData\)/);
 assert.match(sync,/weeklyHealthHistory\/ET_/);
 assert.doesNotMatch(sync,/await import\('\.\/audit-et-history\.mjs'\)/);
});
