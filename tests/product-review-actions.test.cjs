const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const js=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
const reviews=require('../public/review-state.js');
const actionStore=require('../public/action-state.js');
const cloudModel=require('../public/cloud-model.js');
function fn(name,async=false){
 const start=js.indexOf('  '+(async?'async ':'')+'function '+name+'(');
 assert(start>=0,'missing '+name);
 const rest=js.slice(start+8),m=/\n  (?:async )?function \w+\(/.exec(rest);
 const end=m?start+8+m.index:js.length;
 return js.slice(start,end);
}
const task=(id)=>({key:'roadmap',health:'amber',order:{task_id:id,health:'amber'}});
const group={isProductGroup:true,productId:'product-a',
 actionId:'p_product-a_g2_kjh5',alertItems:[task('email'),task('social')]};
const sync='2026-12-14T15:00:00Z';
function reviewCase(fails=false){
 let reviewed={},renders=0,batch=null,feedback=[];
 const storage={setItem:()=>{}},box={checked:true,disabled:false,
   dataset:{reviewProduct:'product-a',reviewGroup:group.actionId}};
 const state={workspace:'overview'},personalReady=true;
 const deps={activeFocusItem:group,personalReady,reviews,reviewed,
  reviewStorage:storage,cloudStatus:()=>{},state,render:()=>{renders++},
  syncId:()=>sync,showFocusFeedback:(text,error)=>feedback.push({text,error}),
  window:{boardBridge:{saveReviewsBatch:async rows=>{batch=rows;if(fails)throw Error('offline')}}}};
 const result=new Function(...Object.keys(deps),
  fn('markReviewedProduct',true)+'\nreturn {markReviewedProduct,get:()=>reviewed};')
   (...Object.values(deps));
 return{box,result,get batch(){return batch},get renders(){return renders},feedback};
}
test('Product Reviewed writes each included task through one atomic cloud batch',async()=>{
 const f=reviewCase();
 await f.result.markReviewedProduct(f.box);
 assert.equal(f.batch.length,2);
 assert.deepEqual(f.batch.map(x=>x.task),['email','social']);
 assert(f.batch.every(x=>x.kind==='roadmap'));
 assert(f.batch.every(x=>x.entry.hiddenUntil===reviews.nextMidnightET()));
 assert.equal(f.renders,1);
 assert.equal(reviews.countHidden(f.result.get(),'roadmap',sync),2);
 assert.equal(group.alertItems[0].order.health,'amber');
 assert.match(f.feedback.at(-1).text,/No task status, health, or new sibling was changed/);
 const cloud=fs.readFileSync(path.join(__dirname,'../public/cloud-gateway.js'),'utf8');
 assert.match(cloud,/function saveReviewsBatch\(entries\)/);
 assert.match(cloud,/writeBatch\(db\)/);
 assert.match(cloud,/if\(row\?\.kind!=='roadmap'\)/);
 assert.match(cloud,/return batch\.commit\(\)/);
});
test('Cloud failure leaves EVERY underlying task actionable; no false local mark',async()=>{
 const f=reviewCase(true);
 await f.result.markReviewedProduct(f.box);
 assert.equal(f.renders,0);
 assert.equal(f.box.checked,false);
 assert.equal(f.box.disabled,false);
 assert.equal(Object.keys(f.result.get()).length,0);
 assert.match(f.feedback.at(-1).text,/All alerts remain actionable/);
});
test('Invalid/stale selected product cannot mark an unrelated group Reviewed',async()=>{
 const f=reviewCase();
 f.box.dataset.reviewProduct='wrong';
 await f.result.markReviewedProduct(f.box);
 assert.equal(f.batch,null);
 assert.equal(f.renders,0);
 assert.equal(f.box.checked,false);
});
test('Product-level scheduled review persists without overwriting child action plans',async()=>{
 const now=Date.parse('2026-12-14T12:30:00Z'),date=actionStore.reviewChoiceDate('tomorrow',now);
 let calls=[],renders=0,feedback=[];
 const state={board:{},focusChoice:'waiting',focusKey:'roadmap:'+group.actionId};
 const actionPlan={...actionStore.initial(),entries:{
  'roadmap:email':{owner:'other',review:'2026-12-18'}
 }};
 const prior=JSON.stringify(actionPlan.entries['roadmap:email']);
 const owner={value:''},chosen={dataset:{focusFollowupChoice:'tomorrow'}},
  custom={value:'',disabled:false,min:''},customLabel={hidden:true},
  preview={textContent:''},confirm={disabled:true,textContent:'Confirm',
    dataset:{actionKind:'roadmap',actionId:group.actionId,confirmDate:''}};
 const panel={contains:x=>x===confirm,querySelector:selector=>({
  '[data-focus-followup-choice][aria-pressed="true"]':chosen,
  '[data-focus-followup-owner]':owner,
  '[data-focus-followup-date]':custom,
  '[data-focus-followup-custom]':customLabel,
  '[data-focus-followup-preview]':preview,
  '[data-focus-followup-confirm]':confirm
 })[selector]||null};
 const store={...actionStore,
  easternWorkdayDate:()=>actionStore.easternWorkdayDate(now),
  reviewChoiceDate:choice=>actionStore.reviewChoiceDate(choice,now)};
 const deps={state,button:confirm,actionPlan,actionStore:store,
  personalReady:true,window:{boardBridge:{saveAction:async(...args)=>calls.push(args)}},
  byId:()=>panel,render:()=>{renders++},persistActionPlan:()=>true,
  cloudStatus:()=>{},showFocusFeedback:(m)=>feedback.push(m)};
 const compiled=new Function(...Object.keys(deps),
  fn('followupInput')+fn('updateFollowupPreview')+fn('confirmFocusFollowup',true)+
  '\nreturn {updateFollowupPreview,confirmFocusFollowup,get:()=>actionPlan};')
   (...Object.values(deps));
 compiled.updateFollowupPreview();
 assert.equal(confirm.dataset.confirmDate,date);
 assert.equal(calls.length,0);
 await compiled.confirmFocusFollowup(confirm);
 assert.equal(calls.length,1);
 assert.deepEqual(calls[0],['roadmap',group.actionId,{owner:'',review:date}]);
 assert.equal(compiled.get().entries['roadmap:'+group.actionId].review,date);
 assert.equal(JSON.stringify(compiled.get().entries['roadmap:email']),prior);
 assert.equal(renders,1);
 assert.match(feedback.at(-1),/Moved out of Needs my review/);
 const projected=cloudModel.actionPlan({},{
  ['roadmap:'+group.actionId]:{owner:'',review:date},
  'roadmap:email':{owner:'other',review:'2026-12-18'}
 });
 assert.equal(projected.entries['roadmap:'+group.actionId].review,date);
 assert.equal(projected.entries['roadmap:email'].owner,'other');
});
