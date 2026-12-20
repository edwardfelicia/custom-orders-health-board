const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const app=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
function fn(name){const a=app.indexOf('  function '+name+'(');if(a<0)throw Error('Missing '+name);
 const b=app.indexOf('\n  function ',a+5);
 return app.slice(a,b<0?app.length:b);
}
test('Overview opens first and keeps the previous workspace key isolated',()=>{
 assert.match(html,/class="workspace-tab active" data-workspace="overview"/);
 assert.match(html,/id="guild-workspace"[^>]*hidden/);
 assert.match(fn('readStoredWorkspace'),/nf-dashboard-workspace-v2/);
 assert.doesNotMatch(fn('readStoredWorkspace'),/workspace-v1/);
});
test('Eight red and amber counters are native accessible buttons',()=>{
 for(const kind of ['guild','custom','improvements','adhoc'])for(const color of ['red','amber']){
  assert.match(html,new RegExp('<button type="button" id="show-'+kind+'-'+color+'"'));
  assert.match(html,new RegExp('id="show-'+kind+'-'+color+'"[^>]*aria-controls='));
 }
});
test('Clicking Guild red counter opens filtered Today and resets stale search',()=>{
 const elements={'mold-search':{value:'old'},'mold-filter':{value:'all'}},calls=[];
 const ctx={state:{board:{}},byId:id=>elements[id],
  selectWorkspace:v=>calls.push('workspace '+v),
  selectGuildTab:v=>calls.push('tab '+v),
  drawMold:()=>calls.push('draw'),scrollToPanel:v=>calls.push('scroll '+v),
  updateCounterShortcuts:()=>calls.push('pressed')};
 vm.createContext(ctx);
 vm.runInContext(fn('openAttentionQueue'),ctx);
 vm.runInContext("openAttentionQueue('guild','red')",ctx);
 assert.equal(elements['mold-search'].value,'');
 assert.equal(elements['mold-filter'].value,'red');
 assert.deepEqual(calls,['workspace guild','tab today','draw','scroll mold-orders','pressed']);
});
test('Custom amber counter filters My Move, chase, closeout and active table',()=>{
 for(const name of ['drawMyMove','drawChase','drawCloseout'])
  assert.match(fn(name),/matchesCustomHealth\(o\)/);
 assert.match(fn('filteredOrders'),/health!==.*all/);
 const elements={'search':{value:'old'},'waiting-filter':{value:'Drew'},
   'health-filter':{value:'all'},
   'my-move-count':{textContent:'0'},'order-count':{textContent:'1'},
   'closeout-count':{textContent:'0'}},calls=[];
 const state={board:{},stage:'Production'};
 const ctx={state,byId:id=>elements[id],
  selectWorkspace:v=>calls.push(v),selectTab:v=>calls.push(v),
  renderToday:()=>calls.push('render'),scrollToPanel:v=>calls.push('scroll '+v),
  updateCounterShortcuts:()=>{}};
 vm.createContext(ctx);
 vm.runInContext(fn('openAttentionQueue'),ctx);
 vm.runInContext("openAttentionQueue('custom','amber')",ctx);
 assert.equal(state.stage,'');
 assert.equal(elements['health-filter'].value,'amber');
 assert.equal(elements['waiting-filter'].value,'all');
 assert.equal(elements.search.value,'');
 assert(calls.includes('scroll all-orders'));
});
test('Priority cards preserve Copy prompt and Reviewed controls without task writes',()=>{
 assert.match(fn('overviewTaskCard'),/claudeButton\(order,promptKind\)/);
 assert.match(fn('overviewTaskCard'),/reviewControl\(order,item.reviewKind\)/);
 assert.match(fn('boot'),/overview-workspace.*custom-workspace/);
 assert.match(fn('drawOverview'),/portfolio\.build\(state\.board/);
});

test('Overview is compact: one alert is visible while detailed views are collapsed',()=>{
  assert.match(html,/id="focus-card"[^>]*tabindex="-1"/);
  assert.match(html,/id="focus-next"/);
  assert.match(html,/id="focus-prev"/);
  assert.match(html,/id="focus-position"/);
  for(const id of ['overview-breakdown-details','overview-actions-details','overview-alerts-details'])
    assert.match(html,new RegExp('<details[^>]*id="'+id+'"'));
  assert.match(html,/<script src="\.\/focus-queue\.js"><\/script>/);
  assert.match(fn('render'),/drawFocus\(\)/);
});
test('Red and amber counters take the user to a single focus task, not a long list',()=>{
  assert.match(fn('boot'),/byId\('focus-health-filter'\)\.value=health/);
  assert.match(fn('boot'),/scrollToPanel\('focus-section'\)/);
  assert.match(fn('boot'),/moveFocus\(1\)/);
  assert.match(fn('boot'),/moveFocus\(-1\)/);
});
test('Focus mode allows action planning and does not falsely resolve health',()=>{
  assert.match(fn('focusChoicePanel'),/data-action-edit="review"/);
  assert.match(fn('focusChoicePanel'),/data-action-edit="owner"/);
  assert.match(fn('focusTaskCard'),/data-focus-choice="/);
  assert.match(fn('focusTaskCard'),/claudeButton\(o,promptKind\)/);
  assert.match(fn('focusTaskCard'),/reviewControl\(o,item\.reviewKind\)/);
  assert.match(fn('drawFocus'),/focusQueue\.build\(model\.priorities/);
  assert.match(fn('drawFocus'),/model\.totals\.unavailable===0/);
});

test('Manual and automatic refresh retain stale-warning state until a fresh snapshot is loaded',async()=>{
 const old={last_sync:new Date(Date.now()-3*3600000).toISOString(),
   latest_result:'ok',stale_hours:2};
 const button={disabled:false,classList:{add(){},remove(){}}};
 const dot={className:''};
 let notice='';
 const ctx={window:{boardBridge:{getBoard:async()=>({meta:old})}},
   byId:id=>id==='sync-btn'?button:id==='sync-dot'?dot:{},
   txt(){},syncTime:()=>'',Date,setNotice:msg=>{notice=msg;},
   decisionRegisterSnapshot:null,decisionRegisterGeneration:0,decisionRegisterView:{setSource(){}}};
 vm.createContext(ctx);
 vm.runInContext(fn('updateHeader')+'\n'+fn('refreshDecisionReference')+'\n'+fn('loadBoard')+'\n'+fn('syncBoard'),ctx);
 ctx.updateSnapshot=data=>ctx.updateHeader(data.meta);
 const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
 ctx.loadBoard();await tick();
 assert.match(notice,/ClickUp data is/);
 ctx.syncBoard();await tick();
 assert.match(notice,/ClickUp data is/);
 assert.equal(button.disabled,false);
 old.last_sync=new Date().toISOString();
 ctx.syncBoard();await tick();
 assert.equal(notice,'');
});

test('Selecting a workstream stays on this device and remote cloud prefs cannot navigate it',()=>{
 const local=fn('selectWorkspace'),remote=fn('applyCloudPrefs');
 assert.match(local,/nf-dashboard-workspace-v2/);
 assert.doesNotMatch(local,/saveCloudPrefs\(\{workspace\}\)/);
 assert.doesNotMatch(remote,/selectWorkspace\(prefs\.workspace/);
 const chosen=[],storage={setItem:(k,v)=>chosen.push([k,v])};
 const tabs=['overview','guild','custom','roadmap','improvements','adhoc'];
 const nodes=Object.fromEntries(tabs.map(x=>[x+'-workspace',{hidden:true}]));
 const state={workspace:'overview'};
 const doc={querySelectorAll:()=>tabs.map(x=>({
   dataset:{workspace:x},classList:{toggle(){}},
   setAttribute(){},removeAttribute(){}
 }))};
 const ctx={state,window:{localStorage:storage},document:doc,
   byId:id=>nodes[id],updateCounterShortcuts(){}};
 vm.createContext(ctx);
 vm.runInContext(local,ctx);
 vm.runInContext("selectWorkspace('guild')",ctx);
 assert.equal(state.workspace,'guild');
 assert.equal(nodes['guild-workspace'].hidden,false);
 assert.deepEqual(chosen,[['nf-dashboard-workspace-v2','guild']]);
});

test('Thirty-minute expected cadence is shown honestly and old data is never labelled Synced',()=>{
 const header=fn('updateHeader');
 const age=m=>new Date(Date.now()-m*60000).toISOString();
 const elements={'sync-dot':{className:''},'sync-state':{textContent:''},
   'sync-time':{textContent:''}},messages=[];
 const ctx={Date,byId:id=>elements[id],txt:(id,value)=>{elements[id].textContent=value;},
   setNotice:m=>messages.push(m),syncTime:()=> 'Dec 14, 2:04 AM (Manila)'};
 vm.createContext(ctx);vm.runInContext(header,ctx);
 const examine=m=>{
   vm.runInContext('updateHeader({last_sync:'+JSON.stringify(age(m))+
     ',latest_result:"ok",latest_error:"",stale_hours:2})',ctx);
   return {label:elements['sync-state'].textContent,
     notice:messages.at(-1),time:elements['sync-time'].textContent,
     dot:elements['sync-dot'].className};
 };
 assert.equal(examine(30).label,'Synced');
 assert.equal(examine(50).label,'Sync delayed');
 assert.match(examine(50).notice,/ClickUp data is/);
 const overdue=examine(68);
 assert.equal(overdue.label,'Sync overdue');
 assert.match(overdue.time,/expected about every 30 min/);
 assert.match(overdue.notice,/site Refresh button cannot run ClickUp/);
 assert.match(overdue.dot,/warning/);
});

test('Overview priorities hide actively reviewed alerts without falsifying health totals',()=>{
 const draw=fn('drawOverview');
 assert.match(draw,/if\(item\.reviewed\)return false/);
 assert.match(draw,/txt\('overview-count-'\+health,totals\[health\]\)/);
 assert.match(app,/scheduleReviewRollover\(\)/);
 assert.match(app,/window\.addEventListener\('focus',reviewDayRollover\)/);
});

test('Green severity badge retains a visible highlight in light and dark themes',()=>{
 const css=fs.readFileSync(path.join(__dirname,'../public/styles.css'),'utf8');
 const dark=fs.readFileSync(path.join(__dirname,'../public/dark-mode.css'),'utf8');
 const sw=fs.readFileSync(path.join(__dirname,'../public/sw.js'),'utf8');
 assert.match(fn('overviewTaskCard'),/class="overview-severity '\+esc\(item\.health\)/);
 assert.match(fn('focusTaskCard'),/class="overview-severity '\+esc\(o\.health\)/);
 assert.match(css,/\.overview-severity\.green\{background:var\(--green-soft\);color:#[a-f0-9]{6}\}/);
 assert.match(dark,/\.overview-severity\.green/);
 assert.match(dark,/background:#1b4436;color:#9af1c1/);
 assert.match(sw,/const VERSION='nf-focus-shell-\d{8}-[a-z0-9-]+';/);
});

test('Refresh publishes a matched board and reference only after both reads settle',async()=>{
 const old={status:'ready',read_at:'old'},next={status:'ready',read_at:'new'};
 let resolveReference;const commits=[],calls=[];
 const bridge={getViewerId:()=> 'same-user',getBoard:async()=>({meta:{last_sync:'next'}}),
   getDecisionRegister:()=>new Promise(resolve=>{resolveReference=resolve;})};
 const ctx={window:{boardBridge:bridge},decisionRegisterGeneration:0,decisionRegisterSnapshot:old,
  decisionRegisterView:{setSource:v=>calls.push(v)},updateSnapshot:data=>commits.push([data.meta.last_sync,ctx.decisionRegisterSnapshot]),
  setNotice:()=>{}};
 vm.createContext(ctx);
 vm.runInContext(fn('refreshDecisionReference')+'\n'+fn('loadBoard'),ctx);
 const done=ctx.loadBoard();await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(ctx.decisionRegisterSnapshot,old);assert.equal(commits.length,0);
 resolveReference(next);await done;
 assert.equal(commits.length,1);assert.equal(commits[0][0],'next');assert.equal(commits[0][1],next);
 assert.equal(calls.length,1);assert.equal(calls[0],next);
 bridge.getDecisionRegister=async()=>{throw Error('unavailable');};
 await ctx.loadBoard();assert.equal(commits[1][1].status,'unavailable');
});
