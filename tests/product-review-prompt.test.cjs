const test=require('node:test'),assert=require('node:assert/strict');
const prompt=require('../public/claude-prompts.js');
const product={task_id:'product-a',name:'Cat/Dog Mystery Dice Set',
 url:'https://app.clickup.com/t/product-a',status:'live',
 target_launch:'Q3 2026',project_progress:90.9};
const task=(id,name,props={})=>({
 task_id:id,name,url:'https://app.clickup.com/t/'+id,
 status:'not started',health:'amber',waiting_on:'',
 assignees:[],due_date:'',dependency_state:'blocked',flags:[],
 ...props
});
const siblings=[
 task('email','Email Blast',{assignees:[{id:'1',name:'Emily'}],waiting_on:'Emily'}),
 task('mailer','Retailer Mailer / Sale Sheet Sent',{assignees:[{id:'2',name:'Ellie'}]}),
 task('social','Instagram / Facebook',{dependency_state:'needs verification'}),
 task('banner','Website Banner',{status:'in progress',health:'green'}),
 task('tiktok','Social Media Push - TikTok',{status:'done',is_terminal:true}),
 task('video','Marketing Videos',{status:'on hold',dependency_state:'paused'})
];
const alerts=siblings.slice(0,3).map(o=>({order:o}));
test('Single product-level copy contains verified parent and each sibling task URL',()=>{
 const text=prompt.roadmapProduct(product,siblings,alerts,{coverageComplete:true,nextReview:'2026-12-21'});
 assert.match(text,/PRODUCT-LEVEL ROADMAP REVIEW/);
 assert.match(text,/Cat\/Dog Mystery Dice Set/);
 assert.match(text,/Verified parent task ID: product-a/);
 assert.match(text,/Project Progress: 90\.9%/);
 assert.match(text,/Target Launch cohort: Q3 2026/);
 assert.match(text,/Internal next review: 2026-12-21/);
 for(const task of siblings){
   assert(text.includes(task.name));
   assert(text.includes(task.url));
 }
 assert.match(text,/Retailer Mailer/);
 assert.match(text,/Email Blast/);
 assert.match(text,/Waiting On Emily/);
 assert.match(text,/full synced list/);
});
test('Research covers full product, historical outreach, dependencies and evidence per child',()=>{
 const text=prompt.roadmapProduct(product,siblings,alerts,{});
 for(const fragment of [
   'LIVE exact parent product and ALL outstanding child tasks',
   'comments and threaded replies','completed sibling tasks',
   'Norse Foundry Product Roadmap Playbook','authorized email conversations',
   'SHOPIFY WHEN RELEVANT','questions were asked','replies or proof have already arrived',
   'Never assume Not Started means unfinished','marketing done',
   'Consolidate NEW genuinely unanswered questions by recipient',
   'Do not infer a communication happened merely from an assignee',
   'Waiting On INDEPENDENTLY for every child task',
   'person/source/date','separate explicit user authorization',
   'task-specific edits','one coordinated product-wide resolution plan'
 ]) assert(text.includes(fragment),fragment);
});
test('Visible output has exactly four required headings and task-by-task action summary',()=>{
 const text=prompt.roadmapProduct(product,siblings,alerts,{});
 let last=0;
 for(const heading of ['1. Status Summary','2. Recommendation','3. Drafts','4. Action Summary']){
   const index=text.indexOf(heading);
   assert(index>last);last=index;
 }
 assert.match(text,/COMPACT task-by-task table/);
 assert.match(text,/Pending approval/);
 assert.match(text,/EXACTLY the four headings/);
 assert.match(text,/investigation is extensive/);
 assert.match(text,/Do not post ClickUp comments, email or tag anyone/);
});
test('Partial or missing sibling index is disclosed rather than treated as complete',()=>{
 const text=prompt.roadmapProduct(product,[],alerts,{coverageComplete:false});
 assert.match(text,/PARTIAL OR NOT VERIFIED/);
 assert.match(text,/Read live parent and all child tasks/);
 assert.match(text,/do not invent its requirements/);
});
test('Individual task prompts and four heading contract remain separate',()=>{
 const x=prompt.roadmap(siblings[0]);
 const y=prompt.roadmapProduct(product,siblings,alerts,{});
 assert.match(x,/Product Roadmap action review/);
 assert.doesNotMatch(x,/PRODUCT-LEVEL ROADMAP REVIEW/);
 assert.match(y,/PRODUCT-LEVEL ROADMAP REVIEW/);
 assert.throws(()=>prompt.roadmapProduct({},[],[]),/Missing verified product ID/);
});
