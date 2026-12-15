const test=require('node:test');
const assert=require('node:assert/strict');
const wip=require('../public/initiative-focus.js');
const item=(id,health,status='to do',extra={})=>({
  task_id:id,name:'Initiative '+id,status,health,priority:'normal',
  due_date:'2027-03-01',...extra
});
const fixture=()=>({workstreams:{improvements:{
  orders:[item('i1','red','in progress'),
    item('i2','amber','to do',{due_date:'2027-01-12'}),
    item('i3','green','to do',{due_date:'2027-03-09'})],
  counts:{active:3,red:1,amber:1,green:1,complete:2}
}}});
const prefs=(focus='',paused='')=>({initiativeFocusId:focus,initiativePausedIds:paused});

test('Nothing is claimed as personal WIP before explicit Start',()=>{
  const b=fixture(),v=wip.project(b,{});
  assert.equal(v.available,true);
  assert.equal(v.focus,null);
  assert.equal(v.counts.focus,0);
  assert.equal(v.counts.queued,3);
  assert.equal(v.counts.waiting,0);
  assert.equal(v.counts.complete,2);
  assert.equal(v.counts.raw.red,1);
  assert.equal(b.workstreams.improvements.orders[0].health,'red');
  assert.equal(v.next.task_id,'i1');
});

test('Only the manually selected initiative is current, regardless of backlog warnings',()=>{
  const b=fixture(),p=wip.transition(b,{},'start','i1'),v=wip.project(b,p);
  assert.deepEqual(p,prefs('i1',''));
  assert.equal(v.counts.focus,1);
  assert.equal(v.focus.task_id,'i1');
  assert.equal(v.counts.queued,2);
  assert.throws(()=>wip.transition(b,p,'start','i2'),/Pause or complete/);
});

test('Pausing for external input removes WIP until another initiative is started',()=>{
  const b=fixture(),started=wip.transition(b,{},'start','i1');
  const paused=wip.transition(b,started,'pause','i1');
  assert.deepEqual(paused,prefs('','i1'));
  const idle=wip.project(b,paused);
  assert.equal(idle.focus,null);
  assert.equal(idle.counts.waiting,1);
  assert.equal(idle.counts.queued,2);
  assert.equal(idle.next.task_id,'i2');
  const next=wip.transition(b,paused,'start','i2');
  assert.equal(wip.project(b,next).counts.focus,1);
  assert.equal(wip.project(b,next).counts.waiting,1);
  assert.throws(()=>wip.transition(b,next,'resume','i1'),/Pause or complete/);
  const pausedAgain=wip.transition(b,next,'pause','i2');
  const resumed=wip.transition(b,pausedAgain,'resume','i1');
  assert.equal(resumed.initiativeFocusId,'i1');
  assert.equal(resumed.initiativePausedIds,'i2');
});

test('A ClickUp completion releases WIP without falsely attributing list-wide totals',()=>{
  const b=fixture(),p=prefs('i1','i2');
  const prior=wip.project(b,p);
  assert.equal(prior.focus.task_id,'i1');
  // A completed ClickUp task disappears from the source active list on sync.
  b.workstreams.improvements.orders=b.workstreams.improvements.orders.filter(x=>x.task_id!=='i1');
  b.workstreams.improvements.counts.complete=3;
  const after=wip.project(b,p);
  assert.equal(after.focus,null);
  assert.equal(after.counts.complete,3);
  assert.equal(after.counts.waiting,1);
  assert.equal(after.next.task_id,'i3');
  assert.equal(after.counts.queued,1);
  assert.equal(b.workstreams.improvements.orders[0].health,'amber');
});

test('Pauses cannot hide unselected tasks and invalid IDs never enter preferences',()=>{
  const b=fixture();
  assert.throws(()=>wip.transition(b,{},'pause','i1'),/Only the current/);
  assert.throws(()=>wip.transition(b,{},'start','not-in-list'),/Only an available/);
  assert.throws(()=>wip.transition(b,{},'start','../secret'),/Invalid/);
  const v=wip.project(b,prefs('i1','i2,../secret,i2,unknown'));
  assert.equal(v.waiting.length,1);
  assert.equal(v.waiting[0].task_id,'i2');
  assert.equal(v.counts.queued,1);
  assert.equal(v.counts.focus,1);
});

test('Unavailable ClickUp workstream creates no fake achievement or active work',()=>{
  const v=wip.project({workstreams:{}},prefs('i1','i2'));
  assert.equal(v.available,false);
  assert.equal(v.counts.complete,0);
  assert.equal(v.counts.focus,0);
  assert.throws(()=>wip.transition({workstreams:{}},{},'start','i1'),/not synchronized/);
});

test('Backlog order is status/action based, never red/amber health blame',()=>{
  const b=fixture();
  const first=wip.project(b,{}).queue.map(x=>x.task_id);
  assert.deepEqual(first,['i1','i2','i3']);
  // Making queued tasks red has no influence on suggested work.
  b.workstreams.improvements.orders[2].health='red';
  assert.deepEqual(wip.project(b,{}).queue.map(x=>x.task_id),first);
});
