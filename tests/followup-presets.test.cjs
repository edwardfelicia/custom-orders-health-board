const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
const action=require('../public/action-state.js');
function fn(name){
 const a=source.indexOf('  '+(name==='confirmFocusFollowup'?'async ':'')+'function '+name+'(');
 if(a<0)throw Error('Missing '+name);
 const b=source.indexOf('\n  function ',a+5),
   c=source.indexOf('\n  async function ',a+5);
 const end=[b,c].filter(x=>x>0);
 return source.slice(a,end.length?Math.min(...end):source.length);
}
const at=s=>Date.parse(s);
test('Preset choices switch on midnight ET, not midnight Philippines',()=>{
 const before=at('2026-12-15T04:59:00Z');
 const after=at('2026-12-15T05:00:00Z');
 assert.equal(action.easternWorkdayDate(before),'2026-12-14');
 assert.equal(action.easternWorkdayDate(after),'2026-12-15');
 for(const [preset,day] of [
  ['tomorrow','2026-12-15'],['days2','2026-12-16'],
  ['days3','2026-12-17'],['week1','2026-12-21'],
  ['week2','2026-12-28'],['month1','2027-01-14']
 ])assert.equal(action.reviewChoiceDate(preset,before),day,preset);
 assert.equal(action.reviewChoiceDate('tomorrow',after),'2026-12-16');
 assert.equal(action.reviewChoiceDate('custom',before),'');
});
test('Month option safely clamps at end of month',()=>{
 assert.equal(action.monthAfter('2027-01-31'),'2027-02-28');
 assert.equal(action.monthAfter('2028-01-31'),'2028-02-29');
 assert.equal(action.monthAfter('2026-12-31'),'2027-01-31');
 assert.equal(action.reviewChoiceDate('month1',at('2027-01-31T17:00:00Z')),'2027-02-28');
});
function fixture(overrides={}){
 const frozen=at('2026-12-14T12:00:00Z'),calls=[],feedback=[];
 const actionStore={...action,reviewChoiceDate:choice=>action.reviewChoiceDate(choice,frozen),
  easternWorkdayDate:()=>action.easternWorkdayDate(frozen)};
 const owner={value:'other'},
   choice={dataset:{focusFollowupChoice:'tomorrow'}},
   custom={value:'',min:'',disabled:false},
   customLabel={hidden:true},preview={textContent:''},
   button={disabled:true,textContent:'Confirm follow-up & schedule',
     dataset:{actionKind:'custom',actionId:'c1',confirmDate:''}},
   panel={contains:x=>x===button,querySelector:selector=>({
    '[data-focus-followup-choice][aria-pressed="true"]':choice,
    '[data-focus-followup-owner]':owner,
    '[data-focus-followup-date]':custom,
    '[data-focus-followup-custom]':customLabel,
    '[data-focus-followup-preview]':preview,
    '[data-focus-followup-confirm]':button
   })[selector]||null};
 const state={board:{},focusChoice:'waiting',focusKey:'custom:c1'};
 let renders=0,saved=0,actionPlan=action.initial();
 const gateway={saveAction:async(...args)=>{calls.push(args);if(overrides.reject)throw Error('Network error')}};
 const deps={
  state,button,actionStore,actionPlan,personalReady:overrides.ready!==false,
  window:{boardBridge:gateway},byId:()=>panel,render:()=>{renders++},
  persistActionPlan:()=>{saved++;return true},
  showFocusFeedback:(message,error)=>feedback.push({message,error}),
  cloudStatus:()=>{},
  updateFollowupPreview:undefined
 };
 const compiler=new Function(...Object.keys(deps),fn('followupInput')+'\n'+
   fn('updateFollowupPreview')+'\n'+fn('confirmFocusFollowup')+
   '\nreturn {followupInput,updateFollowupPreview,confirmFocusFollowup,plan:()=>actionPlan};');
 const api=compiler(...Object.values(deps));
 return{api,button,choice,owner,custom,customLabel,preview,calls,feedback,
  get renders(){return renders},get saved(){return saved}};
}
test('Tapping a date button only previews, then explicit Confirm saves exactly once',async()=>{
 const f=fixture();
 f.api.updateFollowupPreview();
 assert.equal(f.button.disabled,false);
 assert.equal(f.button.dataset.confirmDate,'2026-12-15');
 assert.match(f.preview.textContent,/Dec 15, 2026/);
 assert.equal(f.calls.length,0);assert.equal(f.renders,0);
 assert.deepEqual(f.api.plan().entries,{});
 await f.api.confirmFocusFollowup(f.button);
 assert.deepEqual(f.calls,[['custom','c1',{owner:'other',review:'2026-12-15'}]]);
 assert.equal(f.api.plan().entries['custom:c1'].review,'2026-12-15');
 assert.equal(f.renders,1);assert.equal(f.saved,1);
 assert.match(f.feedback.at(-1).message,/Confirmed.*Scheduled reviews/);
});
test('Custom button toggles date field; invalid dates never enable Confirm',()=>{
 const f=fixture();
 f.choice.dataset.focusFollowupChoice='custom';f.api.updateFollowupPreview();
 assert.equal(f.customLabel.hidden,false);assert.equal(f.button.disabled,true);
 f.custom.value='2026-02-30';f.api.updateFollowupPreview();
 assert.equal(f.button.disabled,true);
 f.custom.value='2026-12-14';f.api.updateFollowupPreview();
 assert.equal(f.button.disabled,true);
 f.custom.value='2026-12-17';f.api.updateFollowupPreview();
 assert.equal(f.button.disabled,false);
 assert.equal(f.button.dataset.confirmDate,'2026-12-17');
 f.choice.dataset.focusFollowupChoice='tomorrow';f.api.updateFollowupPreview();
 assert.equal(f.customLabel.hidden,true);
 assert.equal(f.button.dataset.confirmDate,'2026-12-15');
});
test('Offline or failed cloud saving cannot dismiss a task',async()=>{
 for(const opts of [{ready:false},{reject:true}]){
  const f=fixture(opts);f.api.updateFollowupPreview();
  await f.api.confirmFocusFollowup(f.button);
  assert.deepEqual(f.api.plan().entries,{});
  assert.equal(f.renders,0);assert.equal(f.saved,0);
  assert(f.feedback.at(-1).error);
  if(opts.reject)assert.equal(f.button.disabled,false);
 }
});
test('A stale preview date requires another explicit confirmation',async()=>{
 const f=fixture();f.api.updateFollowupPreview();
 f.button.dataset.confirmDate='2026-12-16';
 await f.api.confirmFocusFollowup(f.button);
 assert.equal(f.calls.length,0);assert.equal(f.renders,0);
 assert.equal(f.button.dataset.confirmDate,'2026-12-15');
 assert.match(f.feedback.at(-1).message,/workday changed/);
});
test('Preset buttons and owner inputs are drafts; only Confirm writes once',()=>{
 const boot=fn('boot');
 assert.match(boot,/button\[data-focus-followup-choice\]/);
 assert.match(boot,/setAttribute\('aria-pressed',String\(el===preset\)\)/);
 assert.match(boot,/if\(edit&&!byId\('focus-card'\)\.contains\(edit\)\)editActionPlan\(edit\)/);
 assert.match(boot,/updateFollowupPreview\(\)/);
 assert.match(boot,/confirmFocusFollowup\(confirm\)/);
 assert.doesNotMatch(fn('updateFollowupPreview'),/saveAction|actionStore\.change|render\(\)/);
 assert.match(source,/function easternISO\(\)\{\s+\/\/.*\n\s+return actionStore\.easternWorkdayDate\(\)/);
});
