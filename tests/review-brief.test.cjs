const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const brief=require('../public/review-brief.js');
const prompt=require('../public/claude-prompts.js');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const task={task_id:'86ak-brief-1',name:'Test Sample Request',status:'in progress',
 health:'red',waiting_on:'Vicky',assignees:[{name:'Vicky'}],
 due_date:'2026-12-20',flags:[{id:'H2',severity:'red',reason:'Review late'}]};
test('Quick brief is short, source-attributed and approval-gated',()=>{
 const s=brief.quick({task,kind:'adhoc',syncedAt:'2026-12-16T00:00:00Z'});
 assert.match(s,/SNAPSHOT, not a verified live ClickUp review/);
 assert.match(s,/Ad Hoc Tasks/);assert.match(s,/Test Sample Request/);
 assert.match(s,/86ak-brief-1/);assert.match(s,/Review late/);
 assert.match(s,/2026-12-16T00:00:00Z/);
 assert.match(s,/four headings|1. Status Summary, 2. Recommendation, 3. Drafts, 4. Action Summary/i);
 assert.match(s,/STOP for explicit user approval/);
 assert.match(s,/unresolved Assigned Comments/);
 assert.match(s,/An @mention is not an assignment/);
 assert(!s.includes('utm_'));
});
test('Product quick brief includes the group plus individually identifiable child tasks',()=>{
 const product={...task,task_id:'prod-a',name:'QA Product',target_launch:'Q1 2027',project_progress:55};
 const children=[{task_id:'design-1',name:'Product Design',status:'in progress',health:'amber',waiting_on:'Drew'},
  {task_id:'moq-2',name:'MOQ',status:'not started',health:'unscored',waiting_on:'Vicky'}];
 const s=brief.quick({task:product,kind:'roadmapProduct',product,siblings:children,
  alerts:[children[0]],coverageComplete:false});
 assert.match(s,/PARTIAL\/UNVERIFIED/);
 assert.match(s,/Product Design/);assert.match(s,/design-1/);
 assert.match(s,/MOQ/);assert.match(s,/moq-2/);
 assert.match(s,/Parent product/);
 assert.match(s,/evaluate each deliverable independently/);
});
test('Quick brief is not a substitute for the existing full prompt',()=>{
 const q=brief.quick({task,kind:'adhoc'});
 const f=prompt.adhoc(task);
 assert(f.length>q.length/2);
 assert.match(f,/OUTPUT CONTRACT/);
 assert.doesNotMatch(q,/RESEARCH CHECKLIST \(execute in this review/);
 assert.throws(()=>brief.quick({task:{name:'No id'}}),/verified task ID/);
 assert.equal(brief.cleanId('abc?token=x'),'');
});
test('UI wiring exposes a keyboard-accessible modal without changing task copy actions',()=>{
 const html=read('public/index.html'),app=read('public/board-app.js'),
  sw=read('public/sw.js'),styles=read('public/review-brief.css');
 for(const name of ['review-brief.css','review-brief.js','review-brief-ui.js'])
  assert(html.includes('./'+name),name);
 for(const id of ['review-brief-dialog','review-brief-quick','review-brief-full',
   'review-brief-copy','review-brief-text','review-brief-close','review-brief-clickup'])
  assert(html.includes('id="'+id+'"'),id);
 assert.match(html,/<dialog[^>]*aria-labelledby="review-brief-title"/);
 assert.match(html,/<textarea readonly/);
 assert.match(app,/function openReviewBrief\(button\)/);
 assert.match(app,/data-review-brief-id/);
 assert.match(app,/data-review-brief-product-id/);
 assert.match(app,/Copy Product Review Prompt/);
 assert.match(app,/copyClaudePrompt\(button\)/);
 assert.match(app,/copyProductReviewPrompt\(productButton\)/);
 assert.match(sw,/review-brief.css/);
 assert.match(sw,/review-brief.js/);
 assert.match(sw,/review-brief-ui.js/);
 assert.match(styles,/\.review-brief-dialog::backdrop/);
 assert.match(styles,/@media\(max-width:680px\)/);
});

test('Product-level Focus renderer contains the parent-specific Review Brief button',()=>{
 const ui=read('public/board-app.js');
 const start=ui.indexOf('  function focusProductCard(');
 const end=ui.indexOf('\n  function ',start+4);
 assert(start>=0&&end>start);
 const body=ui.slice(start,end);
 const esc=x=>String(x??'').replace(/&/g,'&amp;');
 const context={
  actionStore:{get:()=>({review:''})},
  actionPlan:{},reviews:{isHidden:()=>false},
  reviewed:{},syncId:()=>'',esc,link:o=>esc(o.name),
  reviewResetCaption:()=> 'Resets next midnight ET',
  state:{focusChoice:''},focusChoicePanel:()=>''
 };
 const render=new Function(...Object.keys(context),body+'\nreturn focusProductCard;')(
   ...Object.values(context));
 const html=render({isProductGroup:true,productId:'product-1',actionId:'group-1',
  health:'amber',product:{task_id:'product-1',name:'QA Product',status:'in progress',
    url:'https://app.clickup.com/t/product-1',target_launch:'Q1 2027',project_progress:55},
  alertItems:[{health:'amber'}],siblings:[],coverageComplete:false});
 assert.match(html,/data-claude-product-id="product-1"/);
 assert.match(html,/data-review-brief-product-id="product-1"/);
 assert.match(html,/View Review Brief/);
 assert.match(html,/Only available synced sibling tasks are shown/);
});
