const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');

test('On Track has a keyboard-accessible summary card and a scroll destination',()=>{
  assert.match(html,/<button type="button" class="stat-card stat-green stat-action" id="show-on-track"/);
  assert.match(html,/aria-controls="all-active-orders-section"/);
  assert.match(html,/id="all-active-orders-section" tabindex="-1"/);
  assert.match(app,/byId\('show-on-track'\)\.addEventListener\('click',showOnTrackOrders\)/);
});

test('On Track shortcut clears other filters, sets healthy and navigates to the visible list',()=>{
  const fnSource=app.match(/  function showOnTrackOrders\(\) \{[\s\S]*?\n  \}\n  function selectTab\(/);
  assert.ok(fnSource,'Expected the shortcut function before selectTab');
  const elements={
    search:{value:'Lostech'},
    'health-filter':{value:'amber'},
    'waiting-filter':{value:'Drew'},
    'sort-select':{value:'wait'},
    'all-active-orders-section':{
      scrollIntoView(opts){this.scroll=opts;},
      focus(opts){this.focusOpts=opts;}
    }
  };
  let tab=null, renderCount=0;
  const state={board:{orders:[{health:'green'}]},stage:'In Production',healthyOpen:false};
  const ctx={
    state,
    byId:id=>elements[id],
    selectTab:name=>{tab=name;},
    renderToday:()=>{renderCount++;},
    window:{matchMedia:()=>({matches:false})}
  };
  vm.createContext(ctx);
  vm.runInContext(fnSource[0].replace(/\n  function selectTab\($/,''),ctx);
  vm.runInContext('showOnTrackOrders()',ctx);
  assert.equal(tab,'today');
  assert.equal(state.stage,'');
  assert.equal(state.healthyOpen,true);
  assert.equal(elements.search.value,'');
  assert.equal(elements['health-filter'].value,'green');
  assert.equal(elements['waiting-filter'].value,'all');
  assert.equal(elements['sort-select'].value,'health');
  assert.equal(renderCount,1);
  assert.equal(elements['all-active-orders-section'].scroll.behavior,'smooth');
  assert.equal(elements['all-active-orders-section'].focusOpts.preventScroll,true);
});

test('With no snapshot loaded, On Track click does not change filters',()=>{
  const fnSource=app.match(/  function showOnTrackOrders\(\) \{[\s\S]*?\n  \}\n  function selectTab\(/);
  const ctx={state:{board:null,stage:'Some stage'},byId:()=>{throw Error('should not reach UI');}};
  vm.createContext(ctx);
  vm.runInContext(fnSource[0].replace(/\n  function selectTab\($/,''),ctx);
  vm.runInContext('showOnTrackOrders()',ctx);
  assert.equal(ctx.state.stage,'Some stage');
});

test('On Track card reflects active Healthy dropdown filter for assistive tech',()=>{
  assert.match(app,/setAttribute\('aria-pressed',String\(byId\('health-filter'\)\.value==='green'\)\)/);
});
