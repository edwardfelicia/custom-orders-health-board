const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
const focus=require('../public/focus-queue.js');
const productFocus=require('../public/product-focus.js');
const portfolio=require('../public/overview-core.js');
const core=require('../public/action-core.js');
const store=require('../public/action-state.js');
function fn(name) {
  const start=app.indexOf('  function '+name+'(');
  assert(start>=0,'Missing function '+name);
  let end=app.indexOf('\n  function ',start+5);
  if(end<0)end=app.length;
  return app.slice(start,end);
}
function task(id,health,props={}) {
  return {task_id:id,name:id,url:'https://app.clickup.com/t/'+id,
    health,due_date:'2027-01-05',flags:[{id:'W1',severity:health,reason:'Test flag'}],...props};
}
function board(){
  return {
    orders:[task('custom-red','red',{waiting_on:'Drew'}),task('custom-amber','amber',{waiting_on:'Nobody'})],
    closeout:[],parked:[],
    mold_tracker:{orders:[task('guild-red','red',{assignees:[{id:'12',name:'EJ'}]})]},
    workstreams:{adhoc:{orders:[task('adhoc-red','red',{assignees:[{id:'12',name:'EJ'}]})]},
      improvements:{orders:[]}}
  };
}
function fixture(){
  const nodes={};
  for(const id of ['focus-queue-filter','focus-health-filter','focus-workspace-filter',
   'focus-card','focus-first','focus-prev','focus-next','focus-position','focus-queue-status',
   'focus-filter-status','focus-priority-caption'])
    nodes[id]={value:'all',textContent:'',innerHTML:'',disabled:false,focus(){this.focused=true;}};
  nodes['focus-queue-filter'].value='ready';
  const state={board:board(),focusKey:'',focusIndex:0,focusUserSelected:false},reviewed=new Set();
  let actionPlan=store.initial();
  const deps={state,portfolio,focusQueue:focus,productFocus,activeFocusItem:null,
    actionCore:core,actionStore:store,lastDailyModel:null,personalReady:false,decisionRegisterView:null,
    actionPlan,easternISO:()=> '2026-12-13',
    reviews:{isHidden:(_r,kind,id)=>reviewed.has(kind+':'+id)},
    reviewed,syncId:()=> '2026-12-13T01:00:00Z',byId:id=>nodes[id],
    txt:(id,v)=>{nodes[id].textContent=String(v)},
    empty:(heading)=>heading,focusTaskCard:item=>item.order.task_id,showFocusFeedback:()=>{},
    initiativeView:()=>null};
  const make=new Function(...Object.keys(deps),
    fn('drawFocus')+'\n'+fn('moveFocus')+'\nreturn {drawFocus,moveFocus};');
  const methods=make(...Object.values(deps));
  return {nodes,state,reviewed,plan:actionPlan,methods};
}
test('Focus shows Guild work first, then Custom Orders, with Next only navigating',()=>{
 const f=fixture();
 f.methods.drawFocus();
 assert.equal(f.nodes['focus-position'].textContent,'1 of 4');
 const first=f.nodes['focus-card'].innerHTML;
 assert.equal(first,'guild-red');
 f.methods.moveFocus(1);
 assert.equal(f.nodes['focus-position'].textContent,'2 of 4');
 assert.notEqual(f.nodes['focus-card'].innerHTML,first);
 assert.equal(portfolio.build(f.state.board).totals.red,3);
});
test('First jumps from any page directly to item 1 and disables on first item',()=>{
 const f=fixture();
 f.methods.drawFocus();
 assert.equal(f.nodes['focus-first'].disabled,true);
 assert.equal(f.nodes['focus-prev'].disabled,true);
 const first=f.nodes['focus-card'].innerHTML;
 f.methods.moveFocus(2);
 assert.equal(f.nodes['focus-position'].textContent,'3 of 4');
 assert.equal(f.nodes['focus-first'].disabled,false);
 assert.equal(f.nodes['focus-prev'].disabled,false);
 assert.notEqual(f.nodes['focus-card'].innerHTML,first);
 f.methods.moveFocus(-f.state.focusIndex);
 assert.equal(f.nodes['focus-card'].innerHTML,first);
 assert.equal(f.nodes['focus-position'].textContent,'1 of 4');
 assert.equal(f.nodes['focus-first'].disabled,true);
 assert.equal(f.nodes['focus-prev'].disabled,true);
 assert.equal(portfolio.build(f.state.board).totals.red,3);
 assert.match(html,/id="focus-first"[^>]*aria-label="Go to first alert"[^>]*disabled/);
 assert.match(fn('boot'),/byId\('focus-first'\)\.addEventListener\('click',\(\)=>moveFocus\(-state\.focusIndex\)\)/);
});
test('Scheduling future date removes only immediate focus, not health score',()=>{
 const f=fixture();
 f.methods.drawFocus();
 const first=f.nodes['focus-card'].innerHTML;
 const [kind,id]=first==='adhoc-red'?['adhoc','adhoc-red']:
  first==='custom-red'?['custom','custom-red']:['guild','guild-red'];
 f.plan.entries[kind+':'+id]={review:'2027-01-08',owner:''};
 f.methods.drawFocus();
 assert.equal(f.nodes['focus-position'].textContent,'1 of 3');
 assert.notEqual(f.nodes['focus-card'].innerHTML,first);
 assert.equal(portfolio.build(f.state.board).totals.red,3);
 f.nodes['focus-queue-filter'].value='all';
 // A real change event resets the cursor when changing queue mode.
 f.state.focusIndex=0;f.state.focusKey='';
 f.methods.drawFocus();
 assert.equal(f.nodes['focus-position'].textContent,'1 of 4');
});
test('Reviewed removes from immediate queue until next sync but not red count',()=>{
 const f=fixture();f.methods.drawFocus();
 const id=f.nodes['focus-card'].innerHTML;
 const kind=id.startsWith('adhoc')?'adhoc':id.startsWith('custom')?'custom':'mold';
 f.reviewed.add(kind+':'+id);
 f.methods.drawFocus();
 assert.equal(f.nodes['focus-position'].textContent,'1 of 3');
 assert.notEqual(f.nodes['focus-card'].innerHTML,id);
 assert.equal(portfolio.build(f.state.board,(_kind,task)=>task===id).totals.red,3);
});
test('Health shortcuts target Focus rather than closed priority details',()=>{
 assert.match(html,/id="overview-show-red"[^>]*aria-controls="focus-card"/);
 assert.match(html,/id="overview-show-amber"[^>]*aria-controls="focus-card"/);
 assert.match(fn('boot'),/scrollToPanel\('focus-section'\)/);
 assert.match(fn('boot'),/byId\('focus-health-filter'\)\.value=health/);
});
