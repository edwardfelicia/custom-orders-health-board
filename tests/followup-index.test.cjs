const test=require('node:test'),assert=require('node:assert/strict');
const index=require('../src/followup-index.cjs'),metadata=require('../src/action-metadata.cjs');
const people=['Nobody','Drew','Vicky','Emily','Arra','Tim','Customer'];
function definitions(){
 return {'waiting-id':{id:'waiting-id',name:'Waiting On',type:'drop_down',
   type_config:{options:people.map((name,i)=>({id:'option-'+i,name,orderindex:i}))}}};
}
function raw(id,person,status='in progress',extra={}){
 return {id,name:'Task '+id,url:'https://app.clickup.com/t/'+id,status:{status},
   custom_fields:[{id:'waiting-id',name:'Waiting On',
     value:person===null?null:'option-'+people.indexOf(person)}],...extra};
}
function allFeeds(){
 const defs=definitions();
 return {guild:{definitions:defs,tasks:[raw('guild','Vicky')]},
  custom:{definitions:defs,tasks:[raw('custom','Vicky')]},
  roadmap:{definitions:defs,tasks:[raw('roadmap','Vicky','blocked')]},
  improvements:{definitions:defs,tasks:[raw('improvements','Vicky')]},
  adhoc:{definitions:defs,tasks:[raw('adhoc','Vicky','to do')]}};
}
test('Waiting On resolves dropdown by option UUID or index, never assignee',()=>{
 const defs=definitions();
 assert.equal(metadata.waitingOn_(raw('a','Emily'),defs),'Emily');
 const x=raw('b','Drew');x.custom_fields[0].value=1;
 assert.equal(metadata.waitingOn_(x,defs),'Drew');
 const y=raw('c','Arra');y.custom_fields[0].value={id:'option-4'};
 assert.equal(metadata.waitingOn_(y,defs),'Arra');
 const z=raw('d','Vicky');z.custom_fields[0].value='made-up-id';
 z.assignees=[{username:'Vicky'}];
 assert.equal(metadata.waitingOn_(z,defs),'');
 assert.equal(metadata.waitingOn_(raw('e',null),defs),'');
});
test('Collect all five sources including green and blocked roadmap leaves',()=>{
 const feeds=allFeeds();
 const scored={guild:[{task_id:'guild',health:'green'}],
   custom:[{task_id:'custom',health:'amber'}],
   roadmap:[],improvements:[{task_id:'improvements',health:'red'}],
   adhoc:[{task_id:'adhoc',health:'green'}]};
 const result=index.collect(feeds,scored,'2026-12-14T12:30:00Z');
 assert.equal(result.source,'explicit-waiting-on');
 assert.equal(result.scanned_sources,5);
 assert.deepEqual(result.items.map(x=>x.key),
   ['guild','custom','roadmap','improvements','adhoc']);
 assert.deepEqual(result.items.map(x=>x.health),
   ['green','amber','unscored','red','green']);
 assert(result.items.every(x=>x.waiting_on==='Vicky'));
});
test('Exclude completed but keep explicitly Waiting On task without health score',()=>{
 const feeds=allFeeds();
 feeds.adhoc.tasks.push(raw('completed','Vicky','complete'));
 feeds.adhoc.tasks.push(raw('closed','Emily','closed'));
 feeds.adhoc.tasks.push(raw('unset',null));
 feeds.adhoc.tasks.push(raw('other','Customer'));
 feeds.adhoc.tasks.push(raw('unavailable','Arra','in progress',{custom_fields:[]}));
 feeds.adhoc.tasks.push(raw('pending','Drew','in progress',{assignees:[]}));
 feeds.adhoc.tasks.push({...raw('guild','Vicky')});
 const result=index.collect(feeds,{},'2026-12-14T12:30:00Z');
 assert(!result.items.some(x=>['completed','closed','unset','other','unavailable'].includes(x.task_id)));
 assert(result.items.some(x=>x.task_id==='pending'&&x.waiting_on==='Drew'));
 assert.equal(result.items.filter(x=>x.task_id==='guild').length,1);
});
test('No waiting field on a feed yields nothing, does not guess from assignee',()=>{
 const feeds=allFeeds();
 for(const entry of Object.values(feeds)){
   entry.tasks=[{id:'shared',name:'Maybe',status:{status:'to do'},
     assignees:[{username:'Drew'}],custom_fields:[]}];
 }
 const result=index.collect(feeds,{},'2026-12-14T12:30:00Z');
 assert.equal(result.items.length,0);
 assert.equal(result.scanned_sources,5);
});
test('Sync builds cross-workstream feed without more ClickUp API calls',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const src=fs.readFileSync(path.join(__dirname,'../scripts/sync.mjs'),'utf8');
 assert.match(src,/const followupIndex=require\('\.\.\/src\/followup-index\.cjs'\)/);
 assert.match(src,/board\.followup_index=followupIndex\.collect\(/);
 assert.match(src,/guild:moldFeed,custom:\{tasks,definitions\},roadmap:roadmapSource/);
 const roadmap=fs.readFileSync(path.join(__dirname,'../src/product-roadmap.cjs'),'utf8');
 assert.match(roadmap,/waiting_on:actions\.waitingOn_\(task,definitions\)/);
});

test('Candidate reminders only follow explicit pending-status signals',()=>{
 for(const label of ['blocked','waiting for review','awaiting artwork',
   'pending approval','artwork: for approval','client approval'])
   assert.equal(index.needsWaitingOnReview(label,''),true,label);
 for(const label of ['in progress','to do','inquiry','paused','production',
   'final payment','quote sent'])
   assert.equal(index.needsWaitingOnReview(label,''),false,label);
 for(const choice of ['Nobody','Customer','Drew','Emily'])
   assert.equal(index.needsWaitingOnReview('blocked',choice),false,choice);
});
test('All five sources create review candidates without inventing a next person',()=>{
 const feeds=allFeeds();
 const statuses=['waiting for reply','client approval','blocked',
   'pending approval','awaiting response'];
 Object.values(feeds).forEach((feed,i)=>{
   feed.tasks=[raw('needs'+i,null,statuses[i]),
     raw('normal'+i,null,'in progress'),
     raw('nobody'+i,'Nobody',statuses[i]),
     raw('customer'+i,'Customer',statuses[i]),
     raw('done'+i,null,'complete')];
 });
 const result=index.collect(feeds,{},'2026-12-14T12:30:00Z');
 assert.equal(result.items.length,0);
 assert.equal(result.review_candidates.length,5);
 assert.deepEqual(result.review_candidates.map(x=>x.key),index.SOURCES.map(x=>x.key));
 assert(result.review_candidates.every(x=>!('waiting_on' in x)&&
   !('assignees' in x)&&x.url.startsWith('https://app.clickup.com/')));
 assert(!JSON.stringify(result).includes('private'));
});
test('A later verified Waiting On match removes any earlier duplicate candidate',()=>{
 const feeds=allFeeds();
 for(const feed of Object.values(feeds))feed.tasks=[];
 feeds.guild.tasks=[raw('same',null,'blocked')];
 feeds.custom.tasks=[raw('same','Emily','in progress')];
 const result=index.collect(feeds,{},'2026-12-14T12:30:00Z');
 assert.equal(result.items.length,1);
 assert.equal(result.items[0].waiting_on,'Emily');
 assert.equal(result.review_candidates.length,0);
});

test('Dynamic team options from list definitions include future colleagues without code edits',()=>{
 const feeds=allFeeds();
 const extras=[
   {id:'option-7',name:'Jordan Lee',orderindex:7},
   {id:'option-8',name:'Customer',orderindex:8},
   {id:'option-9',name:'Nobody',orderindex:9}
 ];
 feeds.improvements.definitions['waiting-id'].type_config.options.push(...extras);
 feeds.improvements.tasks.push({
   ...raw('joiner','Drew'),
   custom_fields:[{id:'waiting-id',name:'Waiting On',value:'option-7'}]
 });
 const outcome=index.collect(feeds,{},'2026-12-14T12:30:00Z');
 assert.deepEqual(outcome.people,['Drew','Vicky','Emily','Arra','Tim','Jordan Lee']);
 assert(outcome.items.some(x=>x.task_id==='joiner'&&x.waiting_on==='Jordan Lee'));
 assert(!outcome.people.includes('Nobody'));
 assert(!outcome.people.includes('Customer'));
 assert.equal(metadata.waitingOn_(feeds.improvements.tasks.at(-1),
   feeds.improvements.definitions),'Jordan Lee');
});
test('Teammates with zero tasks still appear from the Waiting On option catalog',()=>{
 const feeds=allFeeds();
 for(const feed of Object.values(feeds))feed.tasks=[];
 const output=index.collect(feeds,{},'2026-12-14T12:30:00Z');
 assert.deepEqual(output.people,['Drew','Vicky','Emily','Arra','Tim']);
 assert.equal(output.items.length,0);
 assert.equal(output.scanned_sources,5);
});
test('Unknown option IDs never become names, and generic options are not teammates',()=>{
 const defs=definitions();
 const a=raw('unknown','Drew');
 a.custom_fields[0].value='invalid-field-option';
 assert.equal(metadata.waitingOn_(a,defs),'');
 assert.equal(metadata.waitingOn_(raw('nobody','Nobody'),defs),'Nobody');
 assert.equal(metadata.isFollowupPerson_('Nobody'),false);
 assert.equal(metadata.isFollowupPerson_('Customer'),false);
 assert.equal(metadata.isFollowupPerson_('Tim'),true);
 assert.equal(metadata.waitingOnOptions_(defs).includes('Tim'),true);
 assert.equal(metadata.isFollowupPerson_('Jordan Lee'),true);
});

test('Options without IDs cannot match an undefined ClickUp value',()=>{
 const definitions={f:{id:'f',name:'Waiting On',type:'drop_down',
   type_config:{options:[{name:'Jordan Lee'},{name:'Sam Taylor'}]}}};
 const unknown={custom_fields:[{id:'f',name:'Waiting On',value:{note:'no option'}}]};
 assert.equal(metadata.waitingOn_(unknown,definitions),'');
 const named={custom_fields:[{id:'f',name:'Waiting On',value:{name:'Sam Taylor'}}]};
 assert.equal(metadata.waitingOn_(named,definitions),'Sam Taylor');
});

test('Roadmap follow-ups use verified ancestor product names, not task-title guesses',()=>{
 const feeds=allFeeds();
 for(const feed of Object.values(feeds))feed.tasks=[];
 feeds.roadmap.tasks=[
  {id:'product',name:'Cat/Dog Mystery Dice Set',status:{status:'in progress'}},
  {id:'phase',name:'Marketing',parent:'product',status:{status:'in progress'}},
  raw('blast','Emily','in progress',{name:'Email Blast',parent:'phase'}),
  raw('orphan','Emily','in progress',{name:'Marketing Videos',parent:'missing'}),
  raw('cycle-a','Emily','in progress',{name:'Retailer Mailer',parent:'cycle-b'}),
  raw('cycle-b','Emily','in progress',{name:'Cyclic',parent:'cycle-a'})
 ];
 const output=index.collect(feeds,{},'2026-12-15T08:00:00Z');
 const byId=id=>output.items.find(x=>x.task_id===id);
 assert.equal(byId('blast').product_name,'Cat/Dog Mystery Dice Set');
 assert.equal(byId('blast').product_id,'product');
 for(const id of ['orphan','cycle-a','cycle-b'])assert.equal(byId(id).product_name,'');
 assert(!output.items.some(x=>x.task_id==='product'));
});
