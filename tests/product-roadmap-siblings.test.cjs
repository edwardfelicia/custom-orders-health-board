const test=require('node:test'),assert=require('node:assert/strict');
const roadmap=require('../src/product-roadmap.cjs');
const parent={id:'product-a',name:'Cat/Dog Mystery Dice Set',status:{status:'live'},
 custom_fields:[{id:'launch',name:'Target Launch',value:'Q3 2026'},
  {id:'progress',name:'Project Progress',value:90.9}],
 url:'https://app.clickup.com/t/product-a'};
const task=(id,name,extra={})=>({id,parent:'product-a',name,status:{status:'not started'},
 custom_fields:[],assignees:[],dependencies:[],url:'https://app.clickup.com/t/'+id,
 ...extra});
const ready=task('email','Email Blast');
const blocked=task('social','Social Media Push',{
 dependencies:[{task_id:'social',depends_on:'email'}]});
const unverified=task('mailer','Retailer Mailer',{dependencies:undefined});
const completed=task('creative','Approved Marketing Art',{status:{status:'done'}});
const paused=task('video','Marketing Videos',{status:{status:'on hold'}});
const green=task('banner','Website Banner',{
 assignees:[{id:123,username:'Confirmed employee'}],
 due_date:Date.parse('2027-09-01T00:00:00Z')
});
const stamp='2026-12-14T12:00:00Z';
const day='2026-12-14';
test('All verified product siblings are available without changing scored health',()=>{
 const feed=[parent,ready,blocked,unverified,completed,paused,green];
 const input=JSON.stringify(feed);
 const snapshot=roadmap.assemble(feed,stamp,day,{});
 assert.equal(JSON.stringify(feed),input);
 assert.equal(snapshot.products[0].task_id,'product-a');
 assert.equal(snapshot.products[0].name,'Cat/Dog Mystery Dice Set');
 assert.equal(snapshot.products[0].status,'live');
 assert.equal(snapshot.products[0].project_progress,90.9);
 assert.equal(snapshot.orders.length,2);
 assert.deepEqual(snapshot.orders.map(o=>o.task_id).sort(),['banner','email']);
 assert.equal(snapshot.counts.blocked,1);
 assert.equal(snapshot.review_task_coverage.total,6);
 assert.equal(snapshot.review_task_coverage.included,6);
 assert.equal(snapshot.review_task_coverage.complete,true);
 assert.equal(snapshot.review_tasks.length,6);
 const byId=Object.fromEntries(snapshot.review_tasks.map(o=>[o.task_id,o]));
 assert.equal(byId.social.dependency_state,'blocked');
 assert.deepEqual(byId.social.blocking_ids,['email']);
 assert.equal(byId.social.health,'unscored');
 assert.equal(byId.mailer.dependency_state,'needs verification');
 assert.equal(byId.creative.is_terminal,true);
 assert.equal(byId.creative.dependency_state,'complete');
 assert.equal(byId.video.dependency_state,'paused');
 assert.equal(byId.email.health,'amber');
 assert.equal(byId.banner.health,'green');
 assert.equal(byId.banner.assignees[0].name,'Confirmed employee');
 assert.equal(byId.email.product_id,'product-a');
});
test('Missing hierarchy does not falsely attribute unrelated subtasks',()=>{
 const orphan=task('orphan','Random Parent',{parent:'not-loaded'});
 const snapshot=roadmap.assemble([parent,ready,orphan],stamp,day,{});
 assert.equal(snapshot.review_tasks.some(o=>o.task_id==='orphan'),false);
 assert(snapshot.source_warnings.some(w=>w.includes('Missing ancestor records')));
});
test('Only scheduled products are eligible for new grouped roadmap review',()=>{
 const held={...parent,id:'hold-product',name:'On-hold SKU',
 custom_fields:[{name:'Target Launch',value:'On Hold'}]};
 const heldTask=task('held','Wait',{parent:'hold-product'});
 const snapshot=roadmap.assemble([parent,ready,held,heldTask],stamp,day,{});
 assert.equal(snapshot.products.length,1);
 assert.equal(snapshot.review_tasks.some(o=>o.task_id==='held'),false);
 assert.equal(snapshot.held.length,1);
});
