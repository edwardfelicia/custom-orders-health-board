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
   'COMMENT ROUTING GOAL','NOT force exactly one comment per person',
   'Do not infer a communication happened merely from an assignee',
   'Waiting On INDEPENDENTLY for every child task',
   'who/source/date','separate explicit user authorization',
   'task-specific edits','ONE coordinated product-wide resolution plan'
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

test('Product-wide prompt routes EACH comment to a verified ClickUp task or existing thread',()=>{
 const text=prompt.roadmapProduct(product,siblings,alerts,{});
 for(const phrase of [
  'FOR EVERY DRAFT','Recipient (name)','Channel (ClickUp comment',
  'Post on: [exact verified ClickUp TASK NAME](verified task URL) (Task ID)',
  'Comment type: New comment OR Reply to existing verified thread',
  'Related tasks: exact links','Why here: one short explanation',
  'Copy-ready comment','OUTSIDE the copy-ready comment',
  'Needs task/thread verification before posting','Never invent a link',
  'Do not invent comment or thread IDs'
 ]) assert(text.includes(phrase),phrase);
});
test('Multiple comments to one recipient are allowed when separate tasks require it',()=>{
 const text=prompt.roadmapProduct(product,siblings,alerts,{});
 for(const phrase of [
  'FEWEST JUSTIFIED comments in the RIGHT tasks',
  'different task branches',
  'distinct tasks, deliverables, approvals or conversations',
  'draft separate comments to the same person',
  'NOT forcibly into one comment per person',
  'combine them into one coherent task-specific comment',
  'Minimize new comments on the main parent product task',
  'genuinely product-wide decision',
  'Do not treat an intermediate summary or phase parent as the default',
  'do NOT draft a redundant new ask'
 ]) assert(text.includes(phrase),phrase);
});
test('Action Summary maps draft destinations and keeps approvals/write boundaries',()=>{
 const text=prompt.roadmapProduct(product,siblings,alerts,{});
 for(const phrase of [
  'Map each proposed Draft number to its exact Post on task',
  'Proposed, not posted','Already posted, awaiting reply','Already answered',
  'a copied draft is never evidence of a posted comment',
  'conditional until that comment is posted and verified',
  'Pending approval','Do not post ClickUp comments'
 ]) assert(text.includes(phrase),phrase);
 const headings=['1. Status Summary','2. Recommendation','3. Drafts','4. Action Summary'];
 const positions=headings.map(h=>text.lastIndexOf(h+':'));
 assert(positions.every((p,i)=>p>=0&&(i===0||p>positions[i-1])));
});
test('Comment routing rules remain limited to product-level roadmap prompt',()=>{
 const grouped=prompt.roadmapProduct(product,siblings,alerts,{});
 const individual=prompt.roadmap(siblings[0]);
 const custom=prompt.order({task_id:'a',name:'Example Order',flags:[]});
 assert(grouped.includes('COMMENT ROUTING GOAL'));
 for(const text of [individual,custom]){
   assert(!text.includes('COMMENT ROUTING GOAL'));
   assert(!text.includes('FOR EVERY DRAFT'));
   assert(!text.includes('Map each proposed Draft number'));
 }
});
