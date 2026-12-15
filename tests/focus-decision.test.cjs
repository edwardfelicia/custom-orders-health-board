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
  state,esc,reviewResetCaption:()=> 'Resets 12:00 AM ET · 1:00 PM PHT',actionPlan:{entries:{}},actionStore:{get:()=>({review:'',owner:''})},
  focusOwnerOptions:()=>'<option value="">Use ClickUp assignment</option>',
  link:o=>'<a href="'+esc(o.url)+'">'+esc(o.name)+'</a>',
  claudeButton:()=>'<button>Copy prompt</button>',
  reviewControl:()=>'<label>Reviewed</label>',activityButton:()=>'',journalBadge:()=>''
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
 assert.match(s,/title="ClickUp suggests/);
 assert.match(s,/someone else owns the next action/);
});
test('Fix guide requires a real ClickUp correction, never marks an alert done',()=>{
 const f=build();f.state.focusChoice='fix';
 const s=f.api.focusTaskCard(f.task);
 assert.match(s,/Update ClickUp/);
 assert.match(s,/does not mark anything done/);
 assert.doesNotMatch(s,/data-action-edit="review"/);
 assert.doesNotMatch(s,/data-action-edit="owner"/);
});
test('Waiting offers tap-friendly ET date buttons and requires confirmation before scheduling',()=>{
 const f=build();f.state.focusChoice='waiting';
 const s=f.api.focusTaskCard(f.task);
 assert.match(s,/Who needs to act\?/);
 assert.match(s,/When should I check back\?/);
 assert.match(s,/data-focus-followup-owner/);
 assert.match(s,/data-focus-followup-choice/);
 assert.match(s,/data-focus-followup-date/);
 for(const preset of ['tomorrow','days2','days3','week1','week2','month1','custom'])
   assert(s.includes('data-focus-followup-choice="'+preset+'"'),preset);
 assert.match(s,/class="followup-presets"/);
 assert.doesNotMatch(s,/<select data-focus-followup-choice/);
 assert.match(s,/aria-pressed=/);
 assert.match(s,/data-focus-followup-confirm/);
 assert.match(s,/disabled>Confirm follow-up/);
 assert.match(s,/Nothing is saved until Confirm/);
 assert.match(s,/Only Confirm saves/);
 assert.match(s,/does not send messages/);
 assert.match(fn('boot'),/if\(edit&&!byId\('focus-card'\)\.contains\(edit\)\)/);
});
test('Need help guide asks for evidence without inventing resolution',()=>{
 const f=build();f.state.focusChoice='verify';
 const s=f.api.focusTaskCard(f.task);
 assert.match(s,/Verify ownership/);
 assert.match(s,/Copy prompt/);
 assert.match(s,/Keep the warning visible/);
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
 assert.match(fn('markReviewed'),/reviewResetCaption\(\)/);
 assert.doesNotMatch(fn('editActionPlan'),/ClickUp.*update\(/);
});

test('Compact Focus keeps real flags, an explicit Confirm, and read-only cautions',()=>{
 const f=build();
 const blank=f.api.focusTaskCard(f.task);
 assert.match(blank,/Why flagged/);
 assert.match(blank,/Next step/);
 assert.doesNotMatch(blank,/STEP 1|STEP 2|Clue from ClickUp|focus-health-note/);
 assert.doesNotMatch(blank,/No next review scheduled/);
 f.state.focusChoice='waiting';
 const waiting=f.api.focusTaskCard(f.task);
 assert.match(waiting,/disabled>Confirm follow-up/);
 assert.match(waiting,/Only Confirm saves/);
 assert.match(waiting,/health and status stay unchanged/);
 assert.match(waiting,/does not send messages/);
});
