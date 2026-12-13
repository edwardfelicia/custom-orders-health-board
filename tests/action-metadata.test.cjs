const test=require('node:test');
const assert=require('node:assert/strict');
const actions=require('../src/action-metadata.cjs');
const core=require('../src/board-core.cjs');
const defs={'review':{id:'review',name:'Next Review Date',type:'date'},
 'due':{id:'due',name:'Production ETA',type:'date'}};
test('Verified ClickUp assignee IDs and display names, never emails',()=>{
 const o=actions.assignees_({assignees:[
  {id:123,username:'EJ',email:'private@example.com'},
  {id:234,username:'Drew',email:'boss@example.com'},
  {id:123,username:'EJ'},
  {id:345,username:'other@example.com'}]});
 assert.deepEqual(o.map(a=>a.id),['123','234','345']);
 assert.equal(o[0].name,'EJ');
 assert(!JSON.stringify(o).includes('@'));
});
test('Next Review Date is only trusted from its named date field',()=>{
 const task={custom_fields:[{id:'review',value:String(Date.parse('2027-01-05T00:00:00Z'))},
 {id:'due',value:String(Date.parse('2027-01-03T00:00:00Z'))}]};
 assert.equal(actions.reviewField_(task,defs),'2027-01-05');
 assert.equal(actions.reviewField_(task,{'due':defs.due}),'');
 assert.equal(actions.reviewField_({...task,custom_fields:[]},defs),'');
});
test('No text or formula Next Review fields can masquerade as date',()=>{
 const bad={'review':{id:'review',name:'Next Review Date',type:'short_text'}};
 assert.equal(actions.reviewField_({custom_fields:[{id:'review',value:'2027-01-05'}]},bad),'');
});
test('All metadata leaves ClickUp task sensitive fields out',()=>{
 const raw={assignees:[{id:3,username:'EJ',email:'private@nf.com'}],
 custom_fields:[{id:'review',value:String(Date.parse('2027-01-06T00:00:00Z'))}],
 description:'private',shipping_address:'private'};
 const d=actions.decorate_(raw,defs);
 assert.equal(d.next_review_on,'2027-01-06');
 assert.equal(d.assignees[0].id,'3');
 assert(!JSON.stringify(d).includes('private'));
});
