const test=require('node:test');
const assert=require('node:assert/strict');
const t=require('../src/workstream-tracker.cjs');
const today='2026-12-13',stamp='2026-12-13T12:00:00Z';
const raw={id:'x7',name:'Test improvement',status:{status:'in progress'},
  date_updated:String(Date.parse('2026-12-12T02:00:00Z')),
  assignees:[{username:'EJ',email:'private@example.com'}],
  description:'Private project notes',markdown_description:'Private notes'};
const make=(over={},kind='improvements')=>t.scoreTask_(t.normalizeTask_({...raw,...over},kind,stamp),today);
test('Approved lists are fixed and separate',()=>{
 assert.equal(t.TRACKERS.adhoc.list_id,'901327827443');
 assert.equal(t.TRACKERS.improvements.list_id,'1400670000001914');
 assert.throws(()=>t.normalizeTask_(raw,'other',stamp),/Unknown workstream/);
});
test('Only safe metadata and names are included',()=>{
 const n=t.normalizeTask_(raw,'adhoc',stamp);
 assert.equal(n.owner,'EJ');
 assert.equal(n.url,'https://app.clickup.com/t/x7');
 assert.deepEqual(n.assignees,[]); // no numeric ClickUp ID to validate
 for(const key of ['description','markdown_description','email','comments','attachments','custom_fields'])
   assert.equal(Object.prototype.hasOwnProperty.call(n,key),false,key);
});
test('Upcoming due date is amber but a later date is green',()=>{
 const tomorrow=String(Date.parse('2026-12-14T12:00:00Z'));
 const later=String(Date.parse('2026-12-25T12:00:00Z'));
 assert.equal(make({due_date:tomorrow}).health,'amber');
 assert.equal(make({due_date:later}).health,'green');
});
test('Past due date red, even with recent activity',()=>{
 const o=make({due_date:String(Date.parse('2026-12-01T12:00:00Z'))});
 assert.equal(o.health,'red');
 assert(o.flags.some(f=>f.id==='W1'));
});
test('Missing due date is amber, stale without future date red',()=>{
 assert.equal(make().health,'amber');
 const old=make({date_updated:String(Date.parse('2026-12-01T12:00:00Z'))});
 assert.equal(old.health,'red');
 assert(old.flags.some(f=>f.id==='W6'));
});
test('Missing assignee is review amber even with future due date',()=>{
 const o=make({assignees:[],due_date:String(Date.parse('2026-12-28T12:00:00Z'))});
 assert.equal(o.health,'amber');
 assert(o.flags.some(f=>f.id==='W4'));
});
test('Urgent without a due date is red',()=>{
 const o=make({priority:{priority:'urgent'}});
 assert.equal(o.health,'red');
 assert(o.flags.some(f=>f.id==='W5'));
});
test('Complete is closed and excluded from active work',()=>{
 const x=make({status:{status:'complete'}});
 assert.equal(x.health,'closed');
 const s=t.assemble_([x,make({due_date:String(Date.parse('2026-12-28T12:00:00Z'))})],'improvements');
 assert.equal(s.counts.active,1);
 assert.equal(s.counts.complete,1);
 assert.equal(s.orders.length,1);
});
test('Unknown status cannot silently show green',()=>{
 const o=make({status:{status:'blocked'},due_date:String(Date.parse('2026-12-28T12:00:00Z'))});
 assert.equal(o.health,'red');
 assert(o.flags.some(f=>f.id==='W0'));
});
test('Workstream sorting puts red before amber before green',()=>{
 const tasks=[
  make({id:'g',due_date:String(Date.parse('2026-12-28T12:00:00Z'))}),
  make({id:'r',due_date:String(Date.parse('2026-12-01T12:00:00Z'))}),
  make({id:'a'})
 ];
 const s=t.assemble_(tasks,'adhoc');
 assert.deepEqual(s.orders.map(o=>o.health),['red','amber','green']);
});
