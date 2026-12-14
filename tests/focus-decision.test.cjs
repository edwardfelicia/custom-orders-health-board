const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const js=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
function fn(name){
 const a=js.indexOf('  function '+name+'(');if(a<0)throw Error('Missing '+name);
 const b=js.indexOf('\n  function ',a+5);return js.slice(a,b<0?js.length:b);
}
function build(){
 const state={focusChoice:'',focusKey:'custom:c1'};
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const context={
  state,esc,actionPlan:{entries:{}},actionStore:{get:()=>({review:'',owner:''})},
  focusOwnerOptions:()=>'<option value="">Use ClickUp assignment</option>',
  link:o=>'<a href="'+esc(o.url)+'">'+esc(o.name)+'</a>',
  claudeButton:()=>'<button>Copy prompt</button>',
  reviewControl:()=>'<label>Reviewed</label>'
 };
 const source=fn('focusChoicePanel')+'\n'+fn('focusTaskCard')+'\nreturn {focusChoicePanel,focusTaskCard};';
 const api=new Function(...Object.keys(context),source)(...Object.values(context));
 const task={key:'custom',label:'Custom Orders',reviewKind:'custom',reviewed:false,
  order:{task_id:'c1',name:'Test custom',health:'red',url:'https://app.clickup.com/t/c1',
    flags:[{id:'H1',severity:'red',reason:'Review pending'}]},
  action:{group:'waiting',ownerType:'other',evidence:'ClickUp Waiting On: Drew',
    nextReview:'',dueReview:false}};
 return {state,api,task};
}
test('Focus displays three clear choices and postpones the extra fields',()=>{
 const f=build();
 const s=f.api.focusTaskCard(f.task);
 for(const name of ['Fix / update','Waiting / follow up','Need help verifying'])
  assert(s.includes(name),name);
 for(const action of ['fix','waiting','verify'])
  assert.match(s,new RegExp('data-focus-choice="'+action+'"'));
 assert.doesNotMatch(s,/data-action-edit="review"/);
 assert.doesNotMatch(s,/data-action-edit="owner"/);
 assert.match(s,/Open in ClickUp/);
 assert.match(s,/Copy prompt/);
 assert.match(s,/Reviewed/);
 assert.match(s,/Review pending/);
 assert.match(s,/Clue from ClickUp/);
 assert.match(s,/someone else owns the next action/);
});
test('Fix guide requires a real ClickUp correction, never marks an alert done',()=>{
 const f=build();f.state.focusChoice='fix';
 const s=f.api.focusTaskCard(f.task);
 assert.match(s,/Resolve the actual cause in ClickUp/);
 assert.match(s,/Not a Done button/);
 assert.doesNotMatch(s,/data-action-edit="review"/);
 assert.doesNotMatch(s,/data-action-edit="owner"/);
});
test('Waiting guide only then reveals owner and next review inputs',()=>{
 const f=build();f.state.focusChoice='waiting';
 const s=f.api.focusTaskCard(f.task);
 assert.match(s,/Who needs to act\?/);
 assert.match(s,/When should I check back\?/);
 assert.match(s,/data-action-edit="review"/);
 assert.match(s,/data-action-edit="owner"/);
 assert.match(s,/browser/);
 assert.match(s,/does not send an email/);
});
test('Need help guide asks for evidence without inventing resolution',()=>{
 const f=build();f.state.focusChoice='verify';
 const s=f.api.focusTaskCard(f.task);
 assert.match(s,/Gather evidence before taking action/);
 assert.match(s,/Copy prompt/);
 assert.match(s,/Keep the task visible/);
 assert.doesNotMatch(s,/data-action-edit="review"/);
});
test('Choice buttons are accessible and change only the displayed guidance',()=>{
 const f=build();f.state.focusChoice='waiting';
 const s=f.api.focusTaskCard(f.task);
 assert.match(s,/aria-pressed="true"/);
 assert.match(s,/aria-controls="focus-decision-panel"/);
 assert.match(fn('boot'),/\[data-focus-choice\]/);
 assert.match(fn('drawFocus'),/state\.focusChoice=''/);
 assert.match(fn('moveFocus'),/state\.focusChoice=''/);
 assert.match(html,/id="focus-feedback"[^>]*aria-live="polite"/);
});
test('Saving dates and Reviewed do not claim that health was resolved',()=>{
 assert.match(fn('editActionPlan'),/showFocusFeedback/);
 assert.match(fn('persistActionPlan'),/return saved/);
 assert.match(fn('markReviewed'),/Reviewed until the next 6:00 AM Manila workday reset/);
 assert.doesNotMatch(fn('editActionPlan'),/ClickUp.*update\(/);
});
