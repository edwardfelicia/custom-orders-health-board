const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../public/overview-core.js'),'utf8');
const env={module:{exports:{}},window:{}};
vm.runInNewContext(source,env,{filename:'public/overview-core.js'});
const overview=env.module.exports;
const row=(id,health,extra={})=>({task_id:id,name:'Task '+id,health,
  due_date:'2026-12-20',flags:health==='green'?[]:[{id:'H1',severity:health,reason:'Verify checkpoint'}],...extra});
function snapshot(){
 return {
  orders:[row('c1','red'),row('c2','green')],
  closeout:[row('c3','amber',{status:'delivered'})],
  parked:[row('p1','amber',{is_parked:true})],
  mold_tracker:{orders:[row('g1','amber'),row('g2','green')],counts:{active:2}},
  workstreams:{
   adhoc:{orders:[row('a1','red'),row('a2','green')]},
   improvements:{orders:[row('i1','red'),row('i2','amber')]}
  }
 };
}
test('Four existing feeds plus unavailable fifth roadmap source appear transparently',()=>{
 const out=overview.build(snapshot());
 assert.equal(out.sources.length,5);
 assert.equal(out.totals.active,9);
 assert.equal(out.totals.parked,1);
 assert.equal(out.totals.red,3);
 assert.equal(out.totals.amber,3);
 assert.equal(out.totals.green,3);
 assert.equal(out.priorities.length,6);
 assert.equal(out.sources.find(s=>s.key==='custom').active,3);
 assert.equal(out.sources.find(s=>s.key==='custom').amber,1);
});
test('Reviewed is action state, not a cleared red health warning',()=>{
 const out=overview.build(snapshot(),(kind,id)=>kind==='custom'&&id==='c1');
 assert.equal(out.totals.red,3);
 assert.equal(out.totals.reviewed,1);
 assert.equal(out.totals.active,9);
 assert.equal(out.sources.find(s=>s.key==='custom').reviewed,1);
 assert(out.priorities.some(p=>p.order.task_id==='c1'&&p.reviewed));
});
test('Missing source must be unavailable, not falsely zero and healthy',()=>{
 const b=snapshot();delete b.workstreams.improvements;
 const out=overview.build(b);
 const s=out.sources.find(x=>x.key==='improvements');
 assert.equal(s.available,false);
 assert.equal(out.totals.available,3);
 assert.equal(out.totals.unavailable,2);
 assert(!out.priorities.some(p=>p.key==='improvements'));
});
test('Same order in active and closeout is counted only once',()=>{
 const b=snapshot();
 b.closeout.push(b.orders[0]);
 const out=overview.build(b);
 assert.equal(out.sources.find(s=>s.key==='custom').active,3);
 assert.equal(out.totals.active,9);
});
test('Priority follows Guild, Custom Orders, then Improvements, then Ad Hoc',()=>{
 const b=snapshot();
 b.mold_tracker.orders[0].due_date='2026-12-10';
 b.workstreams.improvements.orders[0].due_date='2026-12-01';
 const out=overview.build(b);
 assert.deepEqual(Array.from(out.priorities,x=>x.order.task_id),
   ['g1','c1','c3','i1','i2','a1']);
 assert.deepEqual(Array.from(out.sources,x=>x.key),
   ['guild','custom','roadmap','improvements','adhoc']);
 assert.equal(out.totals.red,3);
 assert.equal(out.totals.amber,3);
});
test('Completed and parked entries are not counted in active work',()=>{
 const b=snapshot();
 b.workstreams.adhoc.orders.push(row('a3','closed',{is_terminal:true}));
 b.mold_tracker.orders.push(row('g3','amber',{is_parked:true}));
 const out=overview.build(b);
 assert.equal(out.totals.active,9);
});
test('Unscored tasks are not silently classified as green',()=>{
 const b=snapshot();b.workstreams.adhoc.orders.push(row('missing','unknown'));
 const out=overview.build(b);
 assert.equal(out.totals.green,3);
 assert.equal(out.totals.unscored,1);
});
test('UMD helper is exposed to authenticated page without importing task data',()=>{
 const b={window:{}};
 vm.runInNewContext(source,b,{filename:'public/overview-core.js'});
 assert.equal(typeof b.window.NFOverview.build,'function');
});

test('Improvement backlog and externally waiting work never inflate personal alert totals',()=>{
 const b=snapshot();
 const initiative={
  available:true,focus:b.workstreams.improvements.orders[0],
  counts:{focus:1,waiting:0,queued:1,complete:0}
 };
 const model=overview.build(b,()=>false,initiative);
 const stream=model.sources.find(x=>x.key==='improvements');
 assert.equal(stream.active,1);
 assert.equal(stream.red,0);
 assert.equal(stream.amber,0);
 assert.equal(stream.queued,1);
 assert.equal(stream.sourceActive,2);
 assert.equal(model.totals.red,2);
 assert.equal(model.totals.amber,2);
 assert.equal(b.workstreams.improvements.orders[1].health,'amber');
 const waiting=overview.build(b,()=>false,{available:true,focus:null,
   counts:{focus:0,queued:0,waiting:2,complete:0}});
 assert.equal(waiting.sources.find(x=>x.key==='improvements').active,0);
 assert(!waiting.priorities.some(x=>x.key==='improvements'));
 assert.equal(waiting.totals.active,7);
});
