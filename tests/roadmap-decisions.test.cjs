const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const model=require('../public/roadmap-decisions.js');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const product={task_id:'prod1',name:'Example Product',url:'https://app.clickup.com/t/prod1',
  status:'in progress',target_launch:'Q1 2027',launch_rank:8108,project_progress:27.5};
const row=(id,name,state,blocking=[],missing=[],other={})=>({
 task_id:id,product_id:'prod1',name,status:'to do',dependency_state:state,
 blocking_ids:blocking,missing_dependency_ids:missing,
 url:'https://app.clickup.com/t/'+id,assignees:[],is_terminal:false,...other
});
const tasks=[
 row('design','Design review','unblocked',[],[],{assignees:[{name:'Vicky'}]}),
 row('proof','Proof approval','blocked',['design']),
 row('listing','Listing work','blocked',['proof']),
 row('campaign','Email campaign','blocked',['listing']),
 row('unknown','Unknown prerequisite','needs verification',[],['outside-123']),
 row('finished','Done task','complete',[],[],{is_terminal:true}),
 row('paused','On hold','paused')
];
const source={products:[product],review_tasks:tasks,review_task_coverage:{
  total:7,included:7,complete:true},orders:[],parking:[],held:[],unscheduled:[]};
test('Dependency graph uses exact directional prerequisite -> dependent and downstream gate count',()=>{
 const a=model.analyze(product,source);
 assert.deepEqual(a.edges.map(e=>e.from+'>'+e.to),
  ['design>proof','proof>listing','listing>campaign']);
 assert.equal(a.candidates[0].id,'design');
 assert.equal(a.candidates[0].unblocks,3);
 assert.deepEqual(a.taskMap.get('campaign').blocking,['listing']);
 assert.deepEqual(a.candidates.find(t=>t.id==='campaign').chain,
  ['design','proof','listing','campaign']);
 assert.equal(a.counts.blocked,3);
 assert.equal(a.counts.complete,1);
 assert.equal(a.coverage.complete,true);
 assert(a.unresolved.includes('outside-123'));
});
test('Partial feed never claims coverage completeness or infers absent prerequisites',()=>{
 const partial=model.analyze(product,{...source,review_tasks:tasks.slice(1,4),
  review_task_coverage:{total:25,included:3,complete:false}});
 assert.equal(partial.coverage.complete,false);
 assert.equal(partial.coverage.total,25);
 assert(partial.unresolved.includes('design'));
 assert.match(partial.cautions.join(' '),/Partial child-task coverage/);
 assert.equal(partial.taskMap.has('design'),false);
 const fallback=model.analyze(product,{orders:tasks.slice(0,1),products:[product]});
 assert.equal(fallback.coverage.complete,false);
 assert.match(fallback.cautions.join(' '),/Full sibling task feed unavailable/);
});
test('Cycles are marked as uncertain rather than silently interpreted as validated paths',()=>{
 const cyclic=model.analyze(product,{...source,review_tasks:[
  row('one','One','blocked',['two']),
  row('two','Two','blocked',['one'])]});
 assert(cyclic.cycles.length>=1);
 assert.match(cyclic.cautions.join(' '),/Cycle detected/);
 assert(cyclic.candidates.some(t=>t.cycle));
});
test('Never mix task IDs across parents or trust unsafe URL and HTML',()=>{
 const dangerous=model.analyze(product,{...source,review_tasks:[
  row('ok','<img src=x onerror=alert(1)>','unblocked',[],[],{
   url:'https://example.com/evil',assignees:[{name:'Arra'}]}),
  row('other','Different product','blocked',[],[],{product_id:'prod2'}),
  row('bad?token=x','Bad id','unblocked')
 ]});
 assert.equal(dangerous.tasks.length,1);
 assert.equal(dangerous.tasks[0].url,'https://app.clickup.com/t/ok');
 assert.equal(dangerous.tasks[0].name,'<img src=x onerror=alert(1)>');
 assert(!model.analyze({task_id:'no?token=x'},source));
});
test('Decision Brief copy contains factual source, limited questions and approval gate',()=>{
 const a=model.analyze(product,source);
 const brief=model.decisionBrief(a,'2026-12-16T00:00:00Z');
 assert.match(brief,/DREW DECISION BRIEF/);
 assert.match(brief,/Snapshot last synced: 2026-12-16T00:00:00Z/);
 assert.match(brief,/planning cohort only/);
 assert.match(brief,/NOT duration-based critical path/);
 assert.match(brief,/Proof approval/);
 assert.match(brief,/outside-123/);
 assert.match(brief,/Questions FOR DREW/i);
 assert.match(brief,/STOP for explicit user approval/);
 assert.match(brief,/No message was sent/);
 assert.doesNotMatch(brief,/Drew has approved/);
});
test('Portfolio brief includes scheduled products and Parking Lot without inventing launch dates',()=>{
 const text=model.portfolioBrief({...source,parking:[
  {task_id:'parked1',name:'Paused product',target_launch:'Parking Lot',
    url:'https://app.clickup.com/t/parked1'}
 ]},'2026-12-16T02:30:00Z');
 assert.match(text,/Example Product/);
 assert.match(text,/Paused product \| Parking Lot/);
 assert.match(text,/NOT a validated critical path/);
 assert.match(text,/STOP: User must approve/);
 assert.doesNotMatch(text,/launch on January/);
});
test('Dashboard uses only read-only local Roadmap sources and existing copy workflows remain',()=>{
 const app=read('public/board-app.js'),html=read('public/index.html'),
  sw=read('public/sw.js');
 for(const id of ['roadmap-dependency-list','roadmap-dependency-coverage',
  'roadmap-dependency-search','roadmap-drew-digest','roadmap-decision-dialog',
  'roadmap-decision-text','roadmap-decision-copy'])
  assert(html.includes('id="'+id+'"'),id);
 assert.match(app,/function drawRoadmapDependencies\(\)/);
 assert.match(app,/function openDrewBrief\(productId,trigger\)/);
 assert.match(app,/function openDrewDigest\(trigger\)/);
 assert.match(app,/data-roadmap-drew-id/);
 assert.match(app,/Copy Full Product Prompt/);
 assert.match(app,/Copy Quick Prompt/);
 assert.match(sw,/roadmap-decisions\.js/);
 assert.match(sw,/roadmap-decisions\.css/);
 assert(!read('public/roadmap-decisions.js').includes('fetch('));
});
