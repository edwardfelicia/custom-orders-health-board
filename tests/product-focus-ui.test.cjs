const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
const css=fs.readFileSync(path.join(__dirname,'../public/styles.css'),'utf8');
function fn(name,async=false){
 const anchor='  '+(async?'async ':'')+'function '+name+'(';
 const start=source.indexOf(anchor);assert(start>=0,'missing '+anchor);
 const rest=source.slice(start+anchor.length),match=/\n  (?:async )?function \w+\(/.exec(rest);
 const end=match?start+anchor.length+match.index:source.length;
 return source.slice(start,end);
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>
 ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link=o=>'<a href="'+esc(o.url)+'">'+esc(o.name)+'</a>';
const item={
 key:'roadmap',isProductGroup:true,label:'Product Roadmap',reviewKind:'roadmap',
 productId:'prod1',actionId:'p_prod1_g2_bcd9',health:'red',
 order:{task_id:'p_prod1_g2_bcd9',name:'Cat/Dog Mystery Dice Set'},
 product:{task_id:'prod1',name:'Cat/Dog Mystery Dice Set',
   url:'https://app.clickup.com/t/prod1',status:'live',
   project_progress:90.9,target_launch:'Q3 2026'},
 alertItems:[{key:'roadmap',health:'red',order:{task_id:'email'}},
   {key:'roadmap',health:'amber',order:{task_id:'banner'}}],
 siblings:[
 {task_id:'email',name:'Email Blast',url:'https://app.clickup.com/t/email',
  status:'not started',health:'amber',flags:[{reason:'No assigned owner'}],
  dependency_state:'blocked',assignees:[],waiting_on:'Emily',blocking_ids:['creative']},
 {task_id:'banner',name:'Website Banner',url:'https://app.clickup.com/t/banner',
  status:'in progress',health:'green',flags:[],dependency_state:'unblocked',
  assignees:[{id:'123',name:'Arra'}]},
 {task_id:'creative',name:'Creative proof',url:'https://app.clickup.com/t/creative',
  status:'done',is_terminal:true,assignees:[],flags:[]}
 ],coverageComplete:true
};
function ui(){
 const state={focusChoice:''},actionPlan={entries:{}};
 const store={get:(plan,kind,id)=>plan.entries[kind+':'+id]||{review:'',owner:''}};
 const context={state,actionPlan,actionStore:store,esc,link,
  reviews:{isHidden:()=>false},reviewed:{},syncId:()=> '2026-12-14T10:00:00Z',
  reviewResetCaption:()=> 'Resets midnight ET',
  focusChoicePanel:()=>'',focusOwnerOptions:()=>'',claudeButton:()=>'',reviewControl:()=>'',activityButton:()=>'',journalBadge:()=>''};
 const code=fn('focusProductCard')+fn('focusTaskCard')+
   '\nreturn {focusProductCard,focusTaskCard};';
 return {state,api:new Function(...Object.keys(context),code)(...Object.values(context))};
}
test('Grouped Product card is compact and keeps every task directly linked',()=>{
 const x=ui().api.focusTaskCard(item);
 assert.match(x,/class="focus-task product-focus-card"/);
 assert.match(x,/Cat\/Dog Mystery Dice Set/);
 assert.match(x,/90\.9%/);
 assert.match(x,/Target launch/);
 assert.match(x,/2 outstanding deliverables/);
 assert.match(x,/Email Blast/);assert.match(x,/Website Banner/);
 assert.match(x,/href="https:\/\/app\.clickup\.com\/t\/email"/);
 assert.match(x,/href="https:\/\/app\.clickup\.com\/t\/banner"/);
 assert.match(x,/Not started|not started/);
 assert.match(x,/Unassigned in ClickUp/);
 assert.match(x,/Arra/);
 assert.match(x,/No assigned owner/);
 assert.match(x,/blocked/);
 assert.match(x,/3 closed|1 closed/);
 assert.match(x,/not verified/);
 assert.match(x,/Open Product in ClickUp/);
 assert.match(x,/Copy Full Product Prompt/);
 assert.match(x,/Copy Quick Prompt/);
 assert.match(x,/data-quick-product-id="prod1"/);
 assert.match(x,/data-review-product="prod1"/);
 assert.match(x,/2 selected alerts/);
 assert.match(x,/data-focus-choice="waiting"/);
 assert.match(css,/\.product-task-table-wrap\{/);
 assert.match(css,/overflow-x:auto/);
});
test('An unknown verified owner remains labeled unassigned; no contact is invented',()=>{
 const x=ui().api.focusTaskCard({...item,siblings:[{...item.siblings[0],name:'<bad>'}]});
 assert.match(x,/&lt;bad&gt;/);
 assert.doesNotMatch(x,/<bad>/);
 assert.match(x,/Unassigned in ClickUp/);
 assert.doesNotMatch(x,/Already contacted/);
});
test('Sibling projection missing yields an explicit incomplete-state warning',()=>{
 const x=ui().api.focusTaskCard({...item,siblings:[],coverageComplete:false});
 assert.match(x,/Only available synced sibling tasks/);
 assert.match(x,/Verify the full child-task list in ClickUp/);
 assert.match(x,/No outstanding sibling rows/);
});
test('Existing task cards only dispatch when isProductGroup is true',()=>{
 assert.match(fn('focusTaskCard'),/if\(item\.isProductGroup\)return focusProductCard\(item\)/);
 assert.match(html,/product-focus\.js/);
 assert.match(source,/productFocus\.build\(filtered\.items,state\.board,model\.priorities\)/);
 assert.match(source,/task alerts \/ .* review items/);
});
test('Private group check-back reuses roadmap namespace without changing task keys',()=>{
 const snippet=fn('focusChoicePanel');
 assert.match(snippet,/isGroup\?'<input type="hidden" data-focus-followup-owner value="">/);
 assert.match(snippet,/Schedule an internal product check-back/);
 assert.match(snippet,/Each child task keeps/);
 assert.match(source,/actionStore\.get\(actionPlan,'roadmap',productId\)/);
 assert.match(fn('confirmFocusFollowup',true),/saveAction\(kind,id,\{owner,review:date\}\)/);
 assert.match(source,/saveReviewsBatch\(next\)/);
});
