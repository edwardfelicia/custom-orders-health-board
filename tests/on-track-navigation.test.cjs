const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const app=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
function fn(name){const a=app.indexOf('  function '+name+'(');if(a<0)throw Error('Missing function '+name);
 const b=app.indexOf('\n  function ',a+5);
 return app.slice(a,b<0?app.length:b);
}
test('Workspaces have two-level accessible tab navigation',()=>{
 assert.match(html,/data-workspace="guild"/);
 assert.match(html,/data-workspace="custom"/);
 assert.match(html,/id="guild-workspace"/);
 assert.match(html,/id="custom-workspace"[^>]*hidden/);
 for(const t of ['today','ontrack'])assert.match(html,new RegExp('data-guild-tab="'+t+'"'));
 for(const t of ['today','history','ontrack'])assert.match(html,new RegExp('data-custom-tab="'+t+'"'));
});
test('All referenced static elements exist and HTML identifiers are unique',()=>{
 const ids=[...html.matchAll(/id="([^"]+)"/g)].map(x=>x[1]);
 assert.equal(ids.length,new Set(ids).size);
 const refs=[...app.matchAll(/byId\('([^']+)'\)/g)].map(x=>x[1]);
 for(const id of refs)assert.ok(ids.includes(id),'Unrecognized DOM ID '+id);
});
test('Guild and Custom Orders have separate red amber green active counters',()=>{
 for(const t of ['red','amber','green','active']){
  assert.match(html,new RegExp('id="count-'+t+'"'));
  assert.match(html,new RegExp('id="guild-count-'+t+'"'));
 }
 assert.match(fn('render'),/board\.mold_tracker&&board\.mold_tracker\.counts/);
});
test('Today views exclude green work while distinct On-track views include it',()=>{
 assert.match(fn('drawMyMove'),/o\.health==='red'\|\|o\.health==='amber'/);
 assert.match(fn('drawChase'),/o\.health==='red'\|\|o\.health==='amber'/);
 assert.match(fn('filteredOrders'),/o\.health==='green'\) return false/);
 assert.match(fn('drawMold'),/const alerts=all\.filter/);
 assert.match(fn('drawCustomOntrack'),/o\.health==='green'/);
 assert.match(fn('drawGuildOntrack'),/o\.health==='green'/);
 assert.match(fn('drawCustomOntrack'),/state\.board\.closeout/);
});
test('Summary buttons navigate to corresponding On-track tabs',()=>{
 assert.match(fn('showOnTrackOrders'),/selectWorkspace\('custom'\)/);
 assert.match(fn('showOnTrackOrders'),/selectTab\('ontrack'\)/);
 assert.match(fn('showGuildOnTrack'),/selectWorkspace\('guild'\)/);
 assert.match(fn('showGuildOnTrack'),/selectGuildTab\('ontrack'\)/);
});
test('Last workspace is stored without storing order data',()=>{
 const source=fn('readStoredWorkspace')+'\n'+fn('selectWorkspace');
 const elems={
  'overview-workspace':{hidden:true},
  'guild-workspace':{hidden:false},'custom-workspace':{hidden:true},
  'roadmap-workspace':{hidden:true},'improvements-workspace':{hidden:true},'adhoc-workspace':{hidden:true}
 };
 const tabs=[{dataset:{workspace:'overview'},classList:{toggle(){ }},setAttribute(){},removeAttribute(){}},
             {dataset:{workspace:'guild'},classList:{toggle(){ }},setAttribute(){},removeAttribute(){}},
             {dataset:{workspace:'custom'},classList:{toggle(){ }},setAttribute(){},removeAttribute(){}},
             {dataset:{workspace:'roadmap'},classList:{toggle(){ }},setAttribute(){},removeAttribute(){}},
             {dataset:{workspace:'improvements'},classList:{toggle(){ }},setAttribute(){},removeAttribute(){}},
             {dataset:{workspace:'adhoc'},classList:{toggle(){ }},setAttribute(){},removeAttribute(){}}];
 const saved=[];
 const ctx={state:{workspace:'guild'},personalReady:false,
  window:{localStorage:{getItem:()=> 'custom',setItem:(...a)=>saved.push(a)}},
  byId:id=>elems[id],updateCounterShortcuts:()=>{},document:{querySelectorAll:()=>tabs}};
 vm.createContext(ctx);vm.runInContext(source,ctx);
 assert.equal(vm.runInContext('readStoredWorkspace()',ctx),'custom');
 vm.runInContext("selectWorkspace('custom')",ctx);
 assert.equal(ctx.state.workspace,'custom');
 assert.equal(elems['guild-workspace'].hidden,true);
 assert.equal(elems['custom-workspace'].hidden,false);
 assert.deepEqual(saved,[['nf-dashboard-workspace-v2','custom']]);
});
test('No new workspace preference means Overview opens by default',()=>{
 const ctx={window:{localStorage:{getItem:()=>null}}};vm.createContext(ctx);
 vm.runInContext(fn('readStoredWorkspace'),ctx);
 assert.equal(vm.runInContext('readStoredWorkspace()',ctx),'overview');
});
test('Copy prompt buttons work across all workspace tabs',()=>{
 assert.match(fn('boot'),/\['overview-workspace','custom-workspace','guild-workspace','roadmap-workspace','improvements-workspace','adhoc-workspace'\]/);
 assert.match(fn('boot'),/closest\('\[data-claude-id\]'\)/);
 assert.match(fn('drawGuildOntrack'),/rows\.map\(moldCell\)/);
 assert.match(fn('drawCustomOntrack'),/renderTable\(rows\)/);
});
test('History, parked, and Closeout remain accessible',()=>{
 assert.match(html,/id="history-panel"/);
 assert.match(html,/id="parked-list"/);
 assert.match(html,/id="closeout-orders"/);
 assert.match(fn('drawCloseout'),/o\.health==='red'\|\|o\.health==='amber'/);
 assert.match(fn('drawCustomOntrack'),/ontrack-closeout-orders/);
});

test('New workspaces have Today and On-track tabs and retain source data in snapshots',()=>{
 for(const k of ['adhoc','improvements']) {
  assert.match(html,new RegExp('data-workspace="'+k+'"'));
  assert.match(html,new RegExp('id="'+k+'-workspace"'));
  for(const tab of ['today','ontrack'])assert.match(html,new RegExp('data-'+k+'-tab="'+tab+'"'));
  for(const color of ['red','amber','green','active'])assert.match(html,new RegExp('id="'+k+'-count-'+color+'"'));
 }
 assert.match(fn('render'),/drawWorkstream\(kind\);drawWorkstreamOntrack\(kind\)/);
 assert.match(fn('drawWorkstream'),/o\.health==='red'\|\|o\.health==='amber'/);
 assert.match(fn('drawWorkstreamOntrack'),/o\.health==='green'/);
});
test('New workstreams honor browser-local reviewed state and Copy Claude prompts',()=>{
 assert.match(fn('reviewControl'),/adhoc','improvements/);
 assert.match(fn('updateSnapshot'),/data\.workstreams/);
 assert.match(fn('copyClaudePrompt'),/board\.workstreams/);
 assert.match(fn('boot'),/improvements-workspace','adhoc-workspace/);
 assert.match(fn('workstreamRow'),/claudeButton\(o,kind\)\+reviewControl\(o,kind\)/);
});

test('Portfolio Overview has its own controls and a dedicated priority panel',()=>{
 assert.match(html,/id="overview-workspace"/);
 assert.match(html,/id="overview-priority-list"/);
 assert.match(html,/id="overview-sources"/);
 assert.match(html,/<script src="\.\/overview-core\.js"><\/script>/);
 for(const id of ['overview-search','overview-workspace-filter','overview-health-filter'])
   assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(fn('render'),/drawOverview\(\);/);
});
test('Each red or amber health card filters the corresponding Today view',()=>{
 for(const kind of ['custom','guild','improvements','adhoc'])
   for(const health of ['red','amber'])
     assert.match(html,new RegExp('id="show-'+kind+'-'+health+'"'));
 assert.match(fn('boot'),/openAttentionQueue\(kind,health\)/);
 assert.match(fn('openAttentionQueue'),/selectWorkspace\(kind\)/);
 assert.match(fn('drawCloseout'),/matchesCustomHealth\(o\)/);
 assert.match(fn('drawMyMove'),/matchesCustomHealth\(o\)/);
});
