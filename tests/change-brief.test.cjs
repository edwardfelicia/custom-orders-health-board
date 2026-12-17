const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const brief=require('../src/change-brief.cjs');
const streams=brief.STREAMS;
const at=n=>'2026-12-17T'+String(n).padStart(2,'0')+':00:00.000Z';
function task(id,name,other={}) {
 return {task_id:id,name,url:'https://app.clickup.com/t/'+id,
   status:'in progress',health:'amber',due_date:'2026-12-24',
   owner:'Operations',is_terminal:false,...other};
}
function snapshot(hour,records={},waiting=[],coverage=5) {
 const stamp=at(hour);
 return{
  meta:{last_sync:stamp,source_sync:streams.slice(0,coverage).map(key=>({
    key,tasks_read:records[key]?.length||0,last_success:stamp
  }))},
  orders:records.custom||[],closeout:[],
  mold_tracker:{orders:records.guild||[]},
  workstreams:{
   roadmap:{orders:records.roadmap||[]},
   improvements:{orders:records.improvements||[]},
   adhoc:{orders:records.adhoc||[]}
  },
  followup_index:{source:'explicit-waiting-on',
    scanned_sources:coverage,items:waiting}
 };
}
function waiting(key,id,who,other={}) {
 return{key,task_id:id,name:'QA '+id,status:'in progress',health:'amber',
   due_date:'2026-12-24',url:'https://app.clickup.com/t/'+id,
   waiting_on:who,...other};
}
test('First complete sync builds baseline, never fabricates new or resolved tasks',()=>{
 const current=snapshot(1,{custom:[task('a','First')]},[waiting('custom','a','Emily')]);
 const initial=brief.build(null,current,at(1));
 assert.equal(initial.brief.status,'baseline');
 assert.equal(initial.brief.events.length,0);
 assert.equal(initial.brief.counts,null);
 assert.equal(initial.baseline.rows.length,1);
 assert.equal(initial.baseline.rows[0].w,'Emily');
 assert(!JSON.stringify(initial.baseline).includes('https://app.clickup.com'),
   'Sync state stores no redundant task links');
});
test('Successive complete syncs detect new Waiting On, owner/status/deadline changes, and cleared handoffs',()=>{
 const one=snapshot(1,{
  custom:[task('a','A'),task('b','B'),task('c','C'),task('d','D')],
  roadmap:[task('e','E')],
  adhoc:[task('f','F')]
 },[waiting('custom','a','Emily'),waiting('custom','b','Emily'),
    waiting('roadmap','e','Vicky')]);
 const before=brief.build(null,one,at(1)).baseline;
 const two=snapshot(2,{
  custom:[task('a','A'),task('b','B'),task('c','C',
    {status:'for review',due_date:'2027-01-11',owner:'Emily'}),
   task('d','D')],
  roadmap:[task('e','E'),task('g','G')],
  adhoc:[task('f','F'),task('h','H',{health:'red'})]
 },[waiting('custom','a','Drew'),waiting('roadmap','e','Vicky'),
    waiting('roadmap','g','Arra')]);
 const result=brief.build(before,two,at(2)).brief;
 assert.equal(result.status,'ready');
 assert.deepEqual(result.counts,{new:2,new_waiting:1,updated:2,handoff:1,cleared:1,
   unchanged:3,monitored:8});
 assert.deepEqual(result.events.map(e=>e.kind),
   ['handoff','new-waiting','updated','new-task','cleared-waiting']);
 const handoff=result.events.find(e=>e.kind==='handoff');
 assert.equal(handoff.from,'Emily');
 assert.equal(handoff.to,'Drew');
 assert.equal(handoff.url,'https://app.clickup.com/t/a');
 const update=result.events.find(e=>e.kind==='updated');
 assert.deepEqual(update.fields.map(x=>x.label),['Status','Due date','Owner']);
 assert.equal(result.events.find(e=>e.kind==='cleared-waiting').from,'Emily');
 assert(!result.events.some(e=>e.name==='D'),
   'Unchanged tasks must not crowd the attention feed');
});
test('Health deterioration and task renaming are important changes, not silent repeats',()=>{
 const base=brief.build(null,snapshot(1,{
  roadmap:[task('health','Naming work',{health:'green'})]},[]),at(1)).baseline;
 const current=snapshot(2,{
  roadmap:[task('health','Final Naming Work',{health:'red'})]},[]);
 const diff=brief.build(base,current,at(2)).brief;
 assert.equal(diff.counts.updated,1);
 assert.equal(diff.counts.unchanged,0);
 assert.deepEqual(diff.events[0].fields.map(f=>f.label),['Health','Task name']);
 assert.equal(diff.events[0].fields[0].from,'green');
 assert.equal(diff.events[0].fields[0].to,'red');
});
test('Missing tasks only clear a verified Waiting On handoff, never imply completion',()=>{
 const prev=snapshot(1,{custom:[task('w','Waiting'),task('green','Other',
  {health:'green'})]},[waiting('custom','w','Emily')]);
 const first=brief.build(null,prev,at(1)).baseline;
 const next=snapshot(2,{custom:[]},[]);
 const result=brief.build(first,next,at(2));
 assert.equal(result.brief.counts.cleared,1);
 assert.equal(result.brief.events.length,1);
 assert.equal(result.brief.events[0].kind,'cleared-waiting');
 assert.equal(result.brief.events[0].missing,true);
 assert.equal(result.brief.events[0].from,'Emily');
 assert(!JSON.stringify(result.brief).includes('completed'),
   'A missing task is never proof of completion');
});
test('Partial or invalid source coverage preserves previous baseline and never declares all-clear',()=>{
 const previous=brief.build(null,snapshot(1,{custom:[task('w','Wait')]},
  [waiting('custom','w','Emily')]),at(1)).baseline;
 const partial=snapshot(2,{custom:[]},[],4);
 const result=brief.build(previous,partial,at(2));
 assert.equal(result.brief.status,'unavailable');
 assert.equal(result.brief.counts,null);
 assert.deepEqual(result.baseline,previous);
 const noIndex=snapshot(2,{custom:[]},[]);
 noIndex.followup_index.source='inferred-assignment';
 assert.equal(brief.build(previous,noIndex,at(2)).brief.status,'unavailable');
 const invalid=snapshot(2,{custom:[task('bad','Bad',{due_date:'2026-02-30'})]},[]);
 assert.equal(brief.build(previous,invalid,at(2)).brief.status,'ready');
 assert.equal(brief.observe(invalid,at(2)).baseline.rows.length,0,
   'Malformed task dates do not enter trusted baseline');
});
test('Task IDs and dates are verified and an invalid Waiting On row blocks cleared claims',()=>{
 const wrong=snapshot(2,{custom:[]},[
  waiting('custom','a!','Emily')]);
 assert.equal(brief.observe(wrong,at(2)).ok,false);
 const invalid=snapshot(2,{custom:[]},[
  waiting('custom','okay','Emily',{due_date:'2026-02-30'})]);
 assert.equal(brief.observe(invalid,at(2)).ok,false);
 const wrongStamp=snapshot(2,{custom:[]},[]);
 assert.equal(brief.observe(wrongStamp,at(3)).ok,false);
 assert.equal(brief.trusted({version:1,stamp:at(2),
   rows:[{k:'custom:a',n:'a',s:'in progress',d:'2026-02-30',
     o:'',w:'',h:'amber'}]},at(3)),false);
});
test('Missing source metadata and implausible 80%-plus collapse do not erase baseline',()=>{
 const input=Array.from({length:60},(_,i)=>task('q'+i,'Task '+i));
 const prev=brief.build(null,snapshot(1,{roadmap:input},[
  waiting('roadmap','q0','Emily')]),at(1)).baseline;
 const now=snapshot(2,{roadmap:input.slice(0,2)},[]);
 const result=brief.build(prev,now,at(2));
 assert.equal(result.brief.status,'unavailable');
 assert.equal(result.brief.counts,null);
 assert.deepEqual(result.baseline,prev);
 assert.match(result.brief.note,/shrank unexpectedly/);
});
test('Private comparison is capped and new green tasks are quiet',()=>{
 const base=brief.build(null,snapshot(1,{adhoc:[task('a','A')]},[]),at(1)).baseline;
 const many=Array.from({length:110},(_,i)=>task('new'+i,'New '+i,
   {health:i%2?'red':'amber'}));
 many.push(task('green','Green',{health:'green'}),task('a','A'));
 const result=brief.build(base,snapshot(2,{adhoc:many},[]),at(2)).brief;
 assert.equal(result.events.length,brief.MAX_EVENTS);
 assert.equal(result.omitted,20);
 assert.equal(result.counts.new,110);
 assert.equal(result.counts.unchanged,1);
 assert(!result.events.some(e=>e.key==='adhoc:green'));
});
test('Existing sync worker only saves bounded current baseline to protected state and public brief',()=>{
 const script=fs.readFileSync(path.join(__dirname,'../scripts/sync.mjs'),'utf8');
 assert.match(script,/const changeBrief=require\('\.\.\/src\/change-brief\.cjs'\)/);
 assert.match(script,/changeBrief\.build\(old\.change_brief_baseline,board,stamp\)/);
 assert.match(script,/board\.change_brief=compared\.brief/);
 assert.match(script,/change_brief_baseline:compared\.baseline/);
 assert.match(script,/privateData,publishedData/);
 assert.match(script,/900000/);
 assert.match(script,/batch\.set\(stateRef,privateData\)/);
 assert.match(script,/batch\.set\(db\.doc\('board\/current'\),publishedData\)/);
});
