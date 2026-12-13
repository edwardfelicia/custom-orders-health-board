const test=require('node:test');
const assert=require('node:assert/strict');
const t=require('../src/mold-tracker.cjs');
const today='2026-12-13',stamp='2026-12-13T12:00:00Z';
const task={id:'x1',name:'Demo mold',status:{status:'in progress'},
  date_updated:String(Date.parse('2026-12-12T09:00:00Z')),
  markdown_description:'Do not copy this',
  assignees:[{email:'private@example.com'}]};
const score=over=>t.scoreTask_(t.normalizeTask_({...task,...over},stamp),today);
test('Tracker is bound to requested list',()=>assert.equal(t.LIST_ID,'901329093756'));
test('Tracker only copies sanitized metadata',()=>{
 const o=t.normalizeTask_(task,stamp);
 assert.equal(o.name,'Demo mold');
 assert(!Object.prototype.hasOwnProperty.call(o,'markdown_description'));
 assert.deepEqual(o.assignees,[]); // sanitized metadata has no raw email or identity
 assert(!Object.prototype.hasOwnProperty.call(o,'description'));
});
test('Future due date makes recently inactive tracker green',()=>{
 const o=score({date_updated:String(Date.parse('2026-11-01T00:00:00Z')),
   due_date:String(Date.parse('2026-12-24T12:00:00Z'))});
 assert.equal(o.health,'green');
});
test('Upcoming due date needs an amber review',()=>{
 const o=score({due_date:String(Date.parse('2026-12-14T12:00:00Z'))});
 assert.equal(o.health,'amber');
 assert(o.flags.some(f=>f.id==='M2'));
});
test('Past due date is red even after fresh update',()=>{
 const o=score({due_date:String(Date.parse('2026-12-01T12:00:00Z'))});
 assert.equal(o.health,'red');
 assert(o.flags.some(f=>f.id==='M1'));
});
test('No due date is hygiene amber until stale',()=>{
 assert.equal(score({}).health,'amber');
 const o=score({date_updated:String(Date.parse('2026-12-01T12:00:00Z'))});
 assert.equal(o.health,'red');
 assert(o.flags.some(f=>f.id==='M4'));
});
test('Complete tracker tasks are excluded from active by is_terminal',()=>{
 const o=score({status:{status:'complete'}});
 assert.equal(o.health,'closed');
 assert.equal(o.is_terminal,true);
});
test('Unexpected tracker statuses require review',()=>{
 const o=score({status:{status:'legacy'}});assert.equal(o.health,'red');
 assert(o.flags.some(f=>f.id==='M5'));
});
