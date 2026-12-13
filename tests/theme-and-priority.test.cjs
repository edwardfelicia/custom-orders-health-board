const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const theme=require('../public/theme.js');
const overview=require('../public/overview-core.js');
const actions=require('../public/action-core.js');
const focus=require('../public/focus-queue.js');
const root=path.join(__dirname,'../public');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const dark=fs.readFileSync(path.join(root,'dark-mode.css'),'utf8');
function make(settings={}){
 const events={},mediaEvents={};
 const storage={items:{},getItem(k){return this.items[k]??null},
 setItem(k,v){this.items[k]=v}};
 if(settings.saved)storage.items[theme.KEY]=settings.saved;
 const select={value:'',listeners:{},addEventListener(type,fn){this.listeners[type]=fn;},
 change(value){this.value=value;this.listeners.change();}};
 const document={readyState:'loading',events:{},
  documentElement:{attrs:{},setAttribute(k,v){this.attrs[k]=v;}},
  getElementById(id){return id==='theme-select'?select:null;},
  addEventListener(type,fn){this.events[type]=fn;}};
 const media={matches:Boolean(settings.systemDark),addEventListener(type,fn){mediaEvents[type]=fn},
 emit(darkMode){this.matches=darkMode;if(mediaEvents.change)mediaEvents.change();}};
 const win={document,localStorage:storage,matchMedia:()=>media,
   addEventListener(type,fn){events[type]=fn;}};
 theme.init(win);
 return{win,storage,document,select,media,events};
}
test('Theme System immediately follows device preference before DOM is ready',()=>{
 const a=make({systemDark:true});
 assert.equal(a.document.documentElement.attrs['data-theme'],'dark');
 assert.equal(a.document.documentElement.attrs['data-theme-preference'],'system');
 a.document.events.DOMContentLoaded();
 assert.equal(a.select.value,'system');
 a.media.emit(false);
 assert.equal(a.document.documentElement.attrs['data-theme'],'light');
});
test('Explicit Dark persists; system changes do not override manual selection',()=>{
 const a=make({saved:'light',systemDark:true});
 assert.equal(a.document.documentElement.attrs['data-theme'],'light');
 a.document.events.DOMContentLoaded();
 a.select.change('dark');
 assert.equal(a.storage.items[theme.KEY],'dark');
 assert.equal(a.document.documentElement.attrs['data-theme'],'dark');
 a.media.emit(false);
 assert.equal(a.document.documentElement.attrs['data-theme'],'dark');
 const afterReload=make({saved:a.storage.items[theme.KEY]});
 assert.equal(afterReload.document.documentElement.attrs['data-theme'],'dark');
});
test('System can be restored and storage events update across browser tabs',()=>{
 const a=make({saved:'dark',systemDark:false});a.document.events.DOMContentLoaded();
 a.select.change('system');
 assert.equal(a.document.documentElement.attrs['data-theme'],'light');
 a.media.emit(true);
 assert.equal(a.document.documentElement.attrs['data-theme'],'dark');
 a.storage.items[theme.KEY]='light';
 a.events.storage({key:theme.KEY});
 assert.equal(a.select.value,'light');
 assert.equal(a.document.documentElement.attrs['data-theme'],'light');
});
test('Invalid storage and blocked storage safely fall back to System',()=>{
 assert.equal(theme.mode('oops'),'system');
 assert.equal(theme.effective('system',true),'dark');
 assert.equal(theme.effective('system',false),'light');
 const a=make({saved:'unknown',systemDark:true});
 assert.equal(a.document.documentElement.attrs['data-theme'],'dark');
 const broken={getItem(){throw Error('disabled')},setItem(){throw Error('disabled')}};
 assert.equal(theme.read(broken),'system');
 assert.equal(theme.save(broken,'dark'),false);
});
test('Dark stylesheet includes high-contrast forms, sign-in, controls and status colors',()=>{
 assert.match(dark,/html\[data-theme="dark"\]/);
 assert.match(dark,/color-scheme:dark/);
 for(const selector of ['.focus-card','.focus-choice','.action-task','.auth-card',
   '.review-control','.flag.red','.flag.amber','.flag.green','.theme-picker select',
   '.focus-fields input','.workspace-tab.active'])
   assert(dark.includes(selector),'Missing dark override for '+selector);
 assert.match(html,/<script src="\.\/theme\.js"><\/script>[\s\S]*?styles\.css/);
 assert.match(html,/<link rel="stylesheet" href="\.\/dark-mode\.css">/);
 assert.match(html,/id="theme-select"/);
});
test('The five pipeline priority slots appear in navigation in the requested order',()=>{
 const nav=html.slice(html.indexOf('<nav class="workspace-tabs"'),
   html.indexOf('</nav>',html.indexOf('<nav class="workspace-tabs"')));
 const indices=['The Guild','Custom Orders','Product Roadmap','Improvement Initiatives','Ad Hoc Tasks']
   .map(name=>nav.indexOf(name));
 assert(indices.every(x=>x>=0));
 assert(indices.every((n,i)=>i===0||indices[i-1]<n));
 assert.match(nav,/data-workspace="roadmap"/);
 assert.equal((html.match(/<option value="roadmap">Product Roadmap<\/option>/g)||[]).length,3);
});
test('Guild outranks Custom, Roadmap, Improvements, Ad Hoc, with launch-aware roadmap order',()=>{
 const task=(id,health,extra={})=>({task_id:id,name:id,health,
   due_date:'2026-12-20',flags:[{severity:health,reason:'Pending'}],...extra});
 const board={
   orders:[task('custom-red','red',{waiting_on:'Nobody'})],closeout:[],
   mold_tracker:{orders:[task('guild-amber','amber',{assignees:[{id:'77',name:'Assistant'}]})]},
   workstreams:{
     roadmap:{orders:[task('roadmap-red','red',{launch_rank:2027*4,assignees:[{id:'77',name:'Assistant'}]})]},
     improvements:{orders:[task('improve-red','red',{assignees:[{id:'77',name:'Assistant'}]})]},
     adhoc:{orders:[task('adhoc-red','red',{assignees:[{id:'77',name:'Assistant'}]})]}
   }
 };
 const out=overview.build(board);
 assert.deepEqual(out.priorities.map(x=>x.order.task_id),
   ['guild-amber','custom-red','roadmap-red','improve-red','adhoc-red']);
 assert.equal(out.totals.active,5);
 const result=focus.build(out.priorities,{queue:'all',health:'all',workspace:'all'});
 assert.deepEqual(result.items.map(x=>x.order.task_id),out.priorities.map(x=>x.order.task_id));
 const mine=actions.build(board,'77',{entries:{}},'2026-12-13');
 assert.deepEqual(mine.groups.mine.map(x=>x.order.task_id),
   ['guild-amber','custom-red','roadmap-red','improve-red','adhoc-red']);
 assert.equal(mine.total,5);
});
test('Within the same workstream red precedes amber, then due date',()=>{
 const task=(id,health,date)=>({task_id:id,name:id,health,due_date:date,flags:[]});
 const b={orders:[task('c-amber','amber','2026-12-01'),task('c-red-late','red','2026-12-20'),
   task('c-red-early','red','2026-12-10')],closeout:[],
   mold_tracker:{orders:[]},workstreams:{improvements:{orders:[]},adhoc:{orders:[]}}};
 assert.deepEqual(overview.build(b).priorities.map(x=>x.order.task_id),
   ['c-red-early','c-red-late','c-amber']);
});
