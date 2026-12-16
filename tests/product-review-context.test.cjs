const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const ctx=require('../public/product-review-context.js');
const prompts=require('../public/claude-prompts.js');
const quick=require('../public/review-brief.js');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const product={task_id:'parent-one',name:'QA Parent',status:'in progress',
  url:'https://app.clickup.com/t/parent-one',target_launch:'Q2 2027',
  project_progress:55};
const task=(id,name,health,extra={})=>({task_id:id,name,
  product_id:'parent-one',status:'to do',health,
  url:'https://app.clickup.com/t/'+id,assignees:[],blocking_ids:[],
  missing_dependency_ids:[],...extra});
const actionable=[task('alert-red','Awaiting approval','red'),
  task('healthy-listing','Verified listing','green')];
const children=[...actionable,
  task('blocked-proof','Blocked packaging proof','unscored',
    {dependency_state:'blocked',blocking_ids:['alert-red']}),
  task('done-design','Completed design','green',{status:'done',is_terminal:true}),
  task('other-parent-child','Must exclude','red',{product_id:'parent-two'})];
const data={products:[product],orders:actionable,review_tasks:children,
  review_task_coverage:{complete:false,total:10,included:5}};
test('Scheduled parent review includes ALL available children, not only actionable or currently alerted tasks',()=>{
  const result=ctx.resolve(data,'parent-one');
  assert.equal(result.product,product);
  assert.deepEqual(result.siblings.map(x=>x.task_id),
    ['alert-red','healthy-listing','blocked-proof','done-design']);
  assert.deepEqual(result.alerts.map(x=>x.task_id),['alert-red']);
  assert.equal(result.coverageComplete,false);
  assert.equal(result.hasSiblingSnapshot,true);
});
test('A reviewed alert never removes an entire product or child from standalone prompt source',()=>{
  // Reviewed state belongs to the private action queue, not this Roadmap dataset.
  const first=ctx.resolve(data,'parent-one');
  const after=ctx.resolve({...data,reviewed:{'roadmap:alert-red':true}},'parent-one');
  assert.deepEqual(after.siblings.map(x=>x.task_id),
    first.siblings.map(x=>x.task_id));
  assert.equal(after.alerts.length,1);
  const full=prompts.roadmapProduct(after.product,after.siblings,after.alerts,{
    coverageComplete:after.coverageComplete,nextReview:''});
  assert.match(full,/PRODUCT-LEVEL ROADMAP REVIEW/);
  assert.match(full,/blocked-proof/);
  assert.match(full,/done-design/);
  assert.match(full,/alert-red/);
  assert.match(full,/PARTIAL OR NOT VERIFIED/);
  assert.match(full,/separate explicit user authorization/i);
  assert.match(full,/explicit user authorization/);
});
test('When full sibling feed is unavailable, never imply coverage is complete',()=>{
  const fallback=ctx.resolve({products:[product],orders:actionable,
    review_task_coverage:{complete:true}},'parent-one');
  assert.equal(fallback.coverageComplete,false);
  assert.equal(fallback.hasSiblingSnapshot,false);
  assert.deepEqual(fallback.siblings.map(x=>x.task_id),
    ['alert-red','healthy-listing']);
  const missing=ctx.resolve({products:[product],review_tasks:[],
    review_task_coverage:{complete:true}},'parent-one');
  assert.equal(missing.siblings.length,0);
  assert.equal(missing.coverageComplete,true);
});
test('Whole-product prompts remain selectable in Chrome as well as manually copyable',()=>{
  const info=ctx.resolve(data,'parent-one');
  const q=quick.quick({task:info.product,kind:'roadmapProduct',
    product:info.product,siblings:info.siblings,
    alerts:info.alerts,coverageComplete:info.coverageComplete});
  assert.match(q,/QUICK INVESTIGATION/);
  assert.match(q,/Parent product: QA Parent/);
  assert.match(q,/blocked-proof/);
  assert.match(q,/STOP for explicit user approval/);
  assert(!q.includes('No messages or tasks were edited automatically'));
  const app=read('public/board-app.js'),html=read('public/index.html'),sw=read('public/sw.js');
  assert.match(app,/function prepareProductReviewFromRoadmap\(productId\)/);
  assert.match(app,/function openProductPromptFromRoadmap\(button\)/);
  assert.match(app,/data-roadmap-product-prompt-mode="full"/);
  assert.match(app,/data-roadmap-product-prompt-mode="quick"/);
  assert.match(app,/data-roadmap-product-prompt-mode="view"/);
  assert.match(app,/data-roadmap-drew-id/);
  assert.match(html,/product-review-context\.js/);
  assert.match(html,/button-alignment\.css/);
  assert.match(sw,/product-review-context\.js/);
  assert.match(sw,/button-alignment\.css/);
});
test('Snapshot resolver refuses unknown or malformed parent IDs and never crosses product identity',()=>{
  assert.equal(ctx.resolve(data,'parent-two'),null);
  assert.equal(ctx.resolve(data,'parent-one?auth=x'),null);
  assert.equal(ctx.resolve(data,'<img src=x>'),null);
  assert.equal(ctx.resolve({products:[]},'parent-one'),null);
  assert.equal(ctx.resolve(null,'parent-one'),null);
  assert.equal(ctx.validId('parent-one'),true);
  assert.equal(ctx.validId('parent-one?x'),false);
});
test('Button alignment removes per-button indentation, keeps themed colors, and adapts to small screens',()=>{
  const app=read('public/board-app.js'),css=read('public/button-alignment.css');
  assert.match(app,/class="prompt-actions"/);
  assert.match(app,/class="roadmap-product-actions"/);
  assert.match(css,/#app button\{box-sizing:border-box;text-indent:0\}/);
  assert.match(css,/\.prompt-actions/);
  assert.match(css,/\.roadmap-product-actions/);
  assert.match(css,/justify-content:center/);
  assert.match(css,/align-items:center/);
  assert.match(css,/@media\(max-width:680px\)/);
  assert.match(css,/@media\(max-width:390px\)/);
});
