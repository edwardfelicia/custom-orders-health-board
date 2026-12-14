const test=require('node:test'),assert=require('node:assert/strict');
const b=require('../src/board-core.cjs');
const today='2026-12-13';
const base={task_id:'sample',name:'Demo Sample',status:'inquiry',waiting_on:'Customer',
  payment_status:'',due_date:'2026-12-20',status_since:'2026-12-12T08:00:00.000Z',
  waiting_since:'2026-12-12T08:00:00.000Z',status_since_source:'snapshot'};
function score(v){return b.scoreOrder_({...base,...v},b.CONFIG,today);}
test('H1: overdue task is red',()=>{const o=score({due_date:'2026-12-10'});assert.equal(o.health,'red');assert(o.flags.some(x=>x.id==='H1'));});
test('H2: your move due soon',()=>assert(score({waiting_on:'Nobody',due_date:'2026-12-15'}).flags.some(x=>x.id==='H2')));
test('H3: no due date',()=>assert(score({due_date:''}).flags.some(x=>x.id==='H3')));
test('H4: nobody for 7 days',()=>assert(score({waiting_on:'Nobody',waiting_since:'2026-12-05T00:00:00Z'}).flags.some(x=>x.id==='H4'&&x.severity==='red')));
test('H5: Vicky 10 days',()=>assert(score({waiting_on:'Vicky',waiting_since:'2026-12-01T00:00:00Z'}).flags.some(x=>x.id==='H5'&&x.severity==='red')));
test('H6: missing waiting-on',()=>assert(score({waiting_on:''}).flags.some(x=>x.id==='H6')));
test('H7: ambiguous Balance Due in production prompts verification, not nonpayment',()=>assert(score({status:'in production',payment_status:'Balance Due'}).flags.some(x=>x.id==='H7'&&x.severity==='amber')));
test('H8: missing Delivered On prevents verified 30-day watch',()=>assert(score({status:'delivered',payment_status:'Paid in Full',status_since:'2026-12-02T00:00:00Z'}).flags.some(x=>x.id==='H8'&&x.severity==='amber')));
test('H9: ETA past in production',()=>assert(score({status:'in production',payment_status:'Deposit Paid',production_eta:'2026-12-09'}).flags.some(x=>x.id==='H9')));
test('H10: paused review overdue only',()=>{let o=score({status:'paused',due_date:'2026-12-12'});assert.equal(o.health,'amber');assert.deepEqual(o.flags.map(x=>x.id),['H10']);});
test('H11: long quote waiting clock prompts conditional verification, not abandonment',()=>assert(score({status:'quote sent',waiting_on:'Customer',status_since:'2026-11-01T00:00:00Z',waiting_since:'2026-11-01T00:00:00Z'}).flags.some(x=>x.id==='H11'&&x.reason.includes('Verify last NF email'))));
test('H12: unknown status',()=>assert(score({status:'something unexpected'}).flags.some(x=>x.id==='H12')));
test('Eastern dates from UTC epoch',()=>assert.equal(b.dayISO_(Date.parse('2026-12-12T17:00:00Z')),'2026-12-12'));
test('read-only build makes coherent board',()=>{const stamp='2026-12-13T12:00:00Z';const rows=[score({status:'inquiry',waiting_on:'Nobody'})];const board=b.assembleBoard_(rows,[],[{started_at:stamp,result:'ok'}],b.CONFIG,stamp);assert.equal(board.counts.active,1);assert.equal(board.orders.length,1);assert.equal(board.my_move.length,1);});

test('Delivered suppresses original fulfillment due date and Waiting On staleness',()=>{
  const o=score({status:'delivered',payment_status:'Paid in Full',
    due_date:'2026-10-01',waiting_on:'Nobody',
    status_since:'2026-12-12T00:00:00Z',waiting_since:'2026-11-01T00:00:00Z',
    delivered_on:'2026-12-12',delivered_on_field_exists:true});
  assert.equal(o.health,'green');
  assert.deepEqual(o.flags,[]);
});
test('Delivered with missing payment status is a review, not a presumed unpaid order',()=>{
  const o=score({status:'delivered',payment_status:'',due_date:'2026-10-01',
    status_since:'2026-12-12T00:00:00Z'});
  assert.equal(o.health,'amber');
  assert(o.flags.some(x=>x.id==='H7'&&x.severity==='amber'));
  assert(!o.flags.some(x=>x.id==='H1'));
});
test('Delivered with explicit outstanding balance remains red',()=>{
  const o=score({status:'delivered',payment_status:'Balance Due'});
  assert.equal(o.health,'red');
  assert(o.flags.some(x=>x.id==='H7'&&x.severity==='red'));
});
test('Separate active orders, closeout, parked and mold/sample queues',()=>{
  const stamp='2026-12-13T12:00:00Z';
  const rows=[score({status:'inquiry'}),score({status:'delivered',payment_status:'Paid in Full'}),
    score({status:'paused'})];
  const mold=[{task_id:'m1',name:'Mold',status:'in progress',health:'amber',
    flags:[{id:'M3',severity:'amber',reason:'Set target'}],is_terminal:false}];
  const board=b.assembleBoard_(rows,[],[{started_at:stamp,result:'ok'}],b.CONFIG,stamp,mold);
  assert.equal(board.counts.active,1);
  assert.equal(board.counts.closeout,1);
  assert.equal(board.closeout.length,1);
  assert.equal(board.counts.parked,1);
  assert.equal(board.mold_tracker.counts.active,1);
  assert.equal(board.mold_tracker.orders.length,1);
  assert(!board.pipeline.some(x=>x.stage==='Delivered'));
  assert(!board.orders.some(x=>x.status==='delivered'));
});
