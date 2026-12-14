const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function moduleOf(name){
 const text=fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
 const scope={module:{exports:{}},window:{}};
 vm.runInNewContext(text,scope);
 return scope.module.exports;
}
const followups=moduleOf('team-followups.js'),portfolio=moduleOf('overview-core.js');
const task=(id,health,extra={})=>({
 task_id:id,name:'Task '+id,health,url:'https://app.clickup.com/t/'+id,
 due_date:'2026-12-20',
 flags:[{id:'H5',severity:health,reason:'Verify latest checkpoint'}],
 ...extra
});
function board(){return{orders:[],closeout:[],mold_tracker:{orders:[]},
 workstreams:{roadmap:{orders:[]},improvements:{orders:[]},adhoc:{orders:[]}}};}
test('Drew Vicky Emily and Arra are the only explicit follow-up choices',()=>{
 assert.deepEqual(Array.from(followups.PEOPLE),['Drew','Vicky','Emily','Arra']);
 assert.equal(followups.personName(' vicky '),'Vicky');
 assert.equal(followups.personName('Tina'),null);
 assert.equal(followups.select(board(),portfolio,null,'Tina').eligible,0);
});
test('Custom Orders must explicitly name Waiting On; no inferred assignee for orders',()=>{
 const b=board();
 b.orders.push(task('vicky','red',{waiting_on:'Vicky'}),
  task('drew','amber',{waiting_on:'Drew'}),
  task('emily','red',{waiting_on:'Emily'}),
  task('arra','amber',{waiting_on:'Arra'}),
  task('wrong','red',{waiting_on:'Customer',assignees:[{name:'Vicky Chen'}]}),
  task('green','green',{waiting_on:'Vicky'}),
  task('parked','red',{waiting_on:'Vicky',is_parked:true}),
  task('invalid','red',{waiting_on:'Vicky',url:'https://bad.site/t/invalid'}));
 for(const person of followups.PEOPLE){
   const result=followups.select(b,portfolio,null,person);
   assert.equal(result.person,person);
   assert.equal(result.eligible,1);
   assert.equal(result.items[0].order.task_id,person.toLowerCase());
 }
});
test('Non-custom workstreams require one named assignee, never shared or partial names',()=>{
 const b=board();
 b.mold_tracker.orders.push(task('guild','amber',{assignees:[{name:'Drew Smith'}]}),
  task('shared','red',{assignees:[{name:'Emily M.'},{name:'Other'}]}));
 b.workstreams.roadmap.orders.push(task('roadmap','red',{assignees:[{name:'Emily'}]}));
 b.workstreams.improvements.orders.push(task('improve','amber',{assignees:[{name:'Arra Mae'}]}));
 b.workstreams.adhoc.orders.push(task('adhoc','red',{assignees:[{name:'Vicky Chen'}]}),
  task('prefix','red',{assignees:[{name:'Vickyson'}]}),
  task('unverified','red',{owner:'Drew',assignees:[]}));
 const ids=person=>Array.from(followups.select(b,portfolio,null,person).items,
   x=>x.order.task_id);
 assert.deepEqual(ids('Drew'),['guild']);
 assert.deepEqual(ids('Vicky'),['adhoc']);
 assert.deepEqual(ids('Emily'),['roadmap']);
 assert.deepEqual(ids('Arra'),['improve']);
});
test('Reviewed hides priority links until next workday and duplicates are removed',()=>{
 const b=board(),t=task('repeat','red',{waiting_on:'Vicky'});
 b.orders.push(t,task('hidden','red',{waiting_on:'Vicky'}));
 b.closeout.push({...t});
 const found=followups.select(b,portfolio,(kind,id)=>kind==='custom'&&id==='hidden','Vicky');
 assert.equal(found.eligible,1);
 assert.equal(found.items.length,1);
 assert.equal(found.items[0].order.task_id,'repeat');
 assert(!followups.message(found).includes('/hidden'));
});
test('Priority and top ten mirror the full portfolio, not arbitrary member ordering',()=>{
 const b=board();
 for(let i=0;i<15;i++)b.orders.push(task('c'+i,i%2?'amber':'red',
  {waiting_on:'Drew',due_date:'2026-12-'+String(10+i).padStart(2,'0')}));
 b.mold_tracker.orders.push(task('g','amber',{assignees:[{name:'Drew'}]}));
 b.workstreams.roadmap.orders.push(task('r','red',{assignees:[{name:'Drew'}],launch_rank:1}));
 const selection=followups.select(b,portfolio,null,'Drew');
 assert.equal(selection.eligible,17);
 assert.equal(selection.items.length,10);
 assert.equal(selection.items[0].order.task_id,'g');
 assert.equal(selection.items[1].order.task_id,'c0');
 assert(!selection.items.some(x=>x.key==='roadmap'));
 const draft=followups.message(selection);
 assert.match(draft,/Hi Drew!/);
 assert.match(draft,/could you please share the latest status/);
 assert.equal((draft.match(/https:\/\/app\.clickup\.com\/t\//g)||[]).length,10);
 assert.doesNotMatch(draft,/\((?:RED|AMBER|GREEN)\)/);
 assert.match(draft,/\[Custom Orders\] Task c0/);
});
test('Empty or incomplete sources produce no draft and disclose unavailable sources',()=>{
 const b=board();
 assert.equal(followups.message(followups.select(b,portfolio,null,'Emily')),'');
 assert.equal(followups.select({orders:[task('one','red',{waiting_on:'Emily'})],closeout:[]},
   portfolio,null,'Emily').unavailable,4);
 assert.equal(followups.select(null,portfolio,null,'Arra').eligible,0);
});
test('Follow-up is a floating native popover with four people and no auto-send',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
 const app=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
 assert.match(html,/id="followup-fab"[^>]*popovertarget="followup-panel"/);
 assert.match(html,/id="followup-panel"[^>]*popover="auto"/);
 for(const person of followups.PEOPLE)
   assert(html.includes('data-followup-person="'+person+'"'));
 assert.match(html,/id="followup-copy"/);
 assert(!html.includes('id="vicky-digest-count"'));
 assert(html.indexOf('src="./team-followups.js"')<html.indexOf('src="./board-app.js"'));
 assert.match(app,/drawTeamFollowups\(\)/);
 assert.match(app,/copyTeam\(state\.followupPerson,this\)/);
 assert.match(app,/teamFollowups\.select\(state\.board,portfolio/);
 assert.match(app,/reviews\.isHidden\(reviewed,kind,id,syncId\(\)\)/);
 assert.match(app,/Nothing was sent automatically/);
 assert(!app.includes('sendMessage('));
 assert(!app.includes('vicky-digest-count'));
});
test('Minimal responsive layout, Pomodoro collision handling and favicon are wired',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
 const css=fs.readFileSync(path.join(__dirname,'../public/styles.css'),'utf8');
 const dark=fs.readFileSync(path.join(__dirname,'../public/dark-mode.css'),'utf8');
 const sw=fs.readFileSync(path.join(__dirname,'../public/sw.js'),'utf8');
 const icon=fs.readFileSync(path.join(__dirname,'../public/favicon.svg'),'utf8');
 assert.match(html,/rel="icon" type="image\/svg\+xml" href="\.\/favicon\.svg"/);
 assert.match(icon,/<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
 assert.match(css,/\.followup-fab\{position:fixed/);
 assert.match(css,/\.followup-panel\{position:fixed/);
 assert.match(css,/:has\(#pomo-launcher\[data-corner="bottom-left"\]\)/);
 assert.match(css,/\.workspace-tabs\{display:flex;flex-wrap:nowrap/);
 assert.match(dark,/\.followup-panel/);
 assert.match(sw,/\.\/team-followups\.js/);
 assert.match(sw,/\.\/favicon\.svg/);
 assert(!sw.includes('./vicky-followups.js'));
});
