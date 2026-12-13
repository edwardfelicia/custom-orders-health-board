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
