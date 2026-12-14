const test=require('node:test');
const assert=require('node:assert/strict');
const core=require('../src/board-core.cjs');
const TODAY='2026-12-13';
function order(p={}) {
  return Object.assign({
    task_id:'86test',name:'Test custom order',url:'https://app.clickup.com/t/86test',
    status:'production',waiting_on:'Vicky',payment_status:'Deposit Paid',
    status_since:'2026-12-11T08:00:00.000Z',waiting_since:'2026-12-11T08:00:00.000Z',
    status_since_source:'snapshot',
    due_date:'2026-12-22',production_eta:'',delivered_on:'',
    delivered_on_field_exists:true,issue_type:'',issue_type_field_exists:true,
    date_created:'2026-11-30T08:00:00.000Z',
    date_updated:'2026-12-12T08:00:00.000Z'
  },p);
}
function score(p={}) {return core.scoreOrder_(order(p),core.CONFIG,TODAY);}
function flag(o,id) {return o.flags.find(x=>x.id===id);}

test('new Playbook stages and old ClickUp aliases map to the same canonical labels',()=>{
  for(const [raw,want] of [
    ['sample','Sample'],['sample invoiced','Sample'],['sample shipped','Sample'],
    ['client approval','Client approval'],['artwork: for approval','Client approval'],
    ['artwork: in progress','Client approval'],
    ['production','Production'],['pre-production confirm','Production'],['in production','Production'],
    ['quote sent','Quote sent'],['awaiting deposit','Awaiting deposit'],
    ['issue','Issue'],['in shipping','In shipping'],['paused','Parked']
  ]) assert.equal(core.getStage_(raw),want,raw);
});

test('production accepts Deposit Paid and No Payment Needed without inventing a missing ETA',()=>{
  for (const pay of ['Deposit Paid','Paid in Full','No Payment Needed']) {
    const o=score({payment_status:pay});
    assert.equal(o.health,'green',pay);
    assert.equal(flag(o,'H7'),undefined,pay);
    assert.equal(flag(o,'H9'),undefined,pay);
  }
});

test('missing production payment record is a verification flag, not proof of nonpayment',()=>{
  const o=score({payment_status:''});
  assert.equal(flag(o,'H7').severity,'red');
  assert.match(flag(o,'H7').reason,/not verified/);
  assert.match(flag(o,'H7').reason,/do not assume unpaid/);
});
test('Balance Due in production is ambiguous, not automatically proof of unpaid deposit',()=>{
  const o=score({payment_status:'Balance Due'});
  assert.equal(flag(o,'H7').severity,'amber');
});
test('Sample Paid can be used at the Sample stage without triggering production deposit rules',()=>{
  const o=score({status:'sample',payment_status:'Sample Paid'});
  assert.equal(o.health,'green');
  assert.equal(flag(o,'H7'),undefined);
});

test('Delivered 30-day watch is based on Delivered On and ignores old fulfillment due date',()=>{
  const o=score({status:'delivered',payment_status:'Paid in Full',
    delivered_on:'2026-12-04',due_date:'2026-11-01',waiting_on:'Nobody'});
  assert.equal(o.health,'green');
  assert.equal(o.days_since_delivery,9);
  assert.equal(flag(o,'H1'),undefined);
  assert.equal(flag(o,'H8'),undefined);
});

test('Delivered never triggers automatic completion at 30 days',()=>{
  const o=score({status:'delivered',payment_status:'No Payment Needed',
    delivered_on:'2026-11-13'});
  assert.equal(o.health,'amber');
  assert.match(flag(o,'H8').reason,/30-day watch/);
  assert.equal(o.is_terminal,false);
});

test('Delivered missing receipt date is a traceable amber review, not a guessed date',()=>{
  const a=score({status:'delivered',payment_status:'Paid in Full',delivered_on:''});
  assert.equal(flag(a,'H8').severity,'amber');
  assert.match(flag(a,'H8').reason,/not recorded/);
  const b=score({status:'delivered',payment_status:'Paid in Full',
    delivered_on_field_exists:false});
  assert.match(flag(b,'H8').reason,/not configured/);
});

test('In shipping without balance evidence is flagged, but No Payment Needed passes',()=>{
  assert.equal(flag(score({status:'in shipping',payment_status:'Balance Due'}),'H7').severity,'red');
  assert.equal(flag(score({status:'in shipping',payment_status:'Multiple Order'}),'H7').severity,'amber');
  assert.equal(score({status:'in shipping',payment_status:'No Payment Needed'}).health,'green');
});

test('Open Issue cannot disappear into green and requires recorded type and owner',()=>{
  const o=score({status:'issue',waiting_on:'Drew',payment_status:'Paid in Full'});
  assert.equal(o.stage,'Issue');
  assert.equal(o.health,'red');
  assert.equal(flag(o,'H13').severity,'red');
  assert.equal(flag(o,'H14').severity,'amber');
  const typed=score({status:'issue',waiting_on:'Drew',issue_type:'Damage'});
  assert.equal(flag(typed,'H14'),undefined);
});

test('inquiry waiting on client is not itself a stall',()=>{
  const o=score({status:'inquiry',waiting_on:'Customer',
    status_since:'2026-10-01T00:00:00.000Z',
    waiting_since:'2026-10-01T00:00:00.000Z'});
  assert.equal(flag(o,'H5'),undefined);
  assert.equal(flag(o,'H11'),undefined);
  assert.equal(o.health,'green');
});

test('30-day quote review is conditional, never a confirmed abandonment',()=>{
  const o=score({status:'quote sent',waiting_on:'Customer',payment_status:'',
    status_since:'2026-10-10T00:00:00.000Z',
    waiting_since:'2026-10-10T00:00:00.000Z'});
  assert.match(flag(o,'H11').reason,/Possible 30-day/);
  assert.match(flag(o,'H11').reason,/Verify last NF email/);
  const paid=score({status:'quote sent',waiting_on:'Customer',payment_status:'Sample Paid',
    status_since:'2026-10-10T00:00:00.000Z',
    waiting_since:'2026-10-10T00:00:00.000Z'});
  assert.equal(flag(paid,'H11'),undefined);
});

test('Paused and completed work do not receive live production or no-reply flags',()=>{
  const paused=score({status:'paused',payment_status:''});
  assert.equal(paused.health,'parked');
  assert.deepEqual(paused.flags,[]);
  const done=score({status:'complete',payment_status:''});
  assert.equal(done.health,'closed');
  assert.deepEqual(done.flags,[]);
});

test('Delivered On and Issue Type are read from actual ClickUp definitions by name',()=>{
  const definitions={
    'date-id':{id:'date-id',name:'Delivered On',type:'date',type_config:{}},
    'issue-id':{id:'issue-id',name:'Issue Type',type:'drop_down',
      type_config:{options:[{id:'damaged',name:'Damage',orderindex:0}]}}
  };
  const task={
    id:'abc',name:'Example',url:'https://app.clickup.com/t/abc',
    status:{status:'issue'},due_date:null,
    date_created:'1794086400000',date_updated:'1794086400000',
    custom_fields:[{id:'date-id',value:String(Date.parse('2026-12-12T18:00:00Z'))},
      {id:'issue-id',value:'damaged'}]
  };
  const normalized=core.normalizeTask_(task,definitions,null,'2026-12-13T00:00:00.000Z');
  assert.equal(normalized.delivered_on,'2026-12-13');
  assert.equal(normalized.issue_type,'Damage');
  assert.equal(normalized.delivered_on_field_exists,true);
  assert.equal(normalized.issue_type_field_exists,true);
});

test('Issue belongs to an active pipeline, Delivered to closeout and Completed is terminal',()=>{
  const ts='2026-12-13T00:00:00.000Z';
  const items=[
    score({task_id:'issue1',status:'issue',issue_type:'Damage'}),
    score({task_id:'delivered1',status:'delivered',payment_status:'Paid in Full',delivered_on:'2026-12-12'}),
    score({task_id:'complete1',status:'complete'})
  ];
  const board=core.assembleBoard_(items,[],[{started_at:ts,result:'ok'}],core.CONFIG,ts,[]);
  assert.ok(board.pipeline.some(s=>s.stage==='Issue'&&s.total===1));
  assert.ok(board.orders.some(x=>x.task_id==='issue1'));
  assert.ok(board.closeout.some(x=>x.task_id==='delivered1'));
  assert.ok(!board.orders.some(x=>x.task_id==='complete1'));
});
