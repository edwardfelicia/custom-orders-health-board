const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function moduleOf(name){const t=fs.readFileSync(path.join(__dirname,'../public',name),'utf8'),e={module:{exports:{}},window:{}};vm.runInNewContext(t,e);return e.module.exports;}
const v=moduleOf('vicky-followups.js'),portfolio=moduleOf('overview-core.js');
const task=(id,health,extra={})=>({task_id:id,name:'Task '+id,health,url:'https://app.clickup.com/t/'+id,due_date:'2026-12-20',flags:[{id:'H5',severity:health,reason:'Review checkpoint'}],...extra});
function board(){return{orders:[],closeout:[],mold_tracker:{orders:[]},workstreams:{roadmap:{orders:[]},improvements:{orders:[]},adhoc:{orders:[]}}};}
test('Vicky ownership uses exact Waiting On or sole verified assignee',()=>{
 const b=board();
 b.orders.push(task('yes','red',{waiting_on:'Vicky'}),task('no','red',{waiting_on:'Drew'}),task('green','green',{waiting_on:'Vicky'}),task('park','amber',{waiting_on:'Vicky',is_parked:true}),task('invalid','red',{waiting_on:'Vicky',url:'https://example.com'}));
 b.mold_tracker.orders.push(task('guild','amber',{assignees:[{name:'Vicky Chen'}]}),task('shared','red',{assignees:[{name:'Vicky Chen'},{name:'Other'}]}));
 const x=v.select(b,portfolio);assert.deepEqual(Array.from(x.items,z=>z.order.task_id),['guild','yes']);assert.equal(x.eligible,2);
});
test('Exactly top ten, workstream priority before urgency and earlier due dates',()=>{
 const b=board();for(let i=0;i<15;i++)b.orders.push(task('c'+i,i%2?'amber':'red',{waiting_on:'Vicky',due_date:'2026-12-'+String(10+i).padStart(2,'0')}));
 b.mold_tracker.orders.push(task('g','amber',{assignees:[{name:'Vicky'}]}));
 b.workstreams.roadmap.orders.push(task('r','red',{assignees:[{name:'Vicky'}],launch_rank:1}));
 const x=v.select(b,portfolio);assert.equal(x.eligible,17);assert.equal(x.items.length,10);
 assert.equal(x.items[0].order.task_id,'g');assert.equal(x.items[1].order.task_id,'c0');
 assert(!x.items.some(z=>z.key==='roadmap'));
 const msg=v.message(x);assert.match(msg,/Hi Vicky!/);assert.match(msg,/could you please take a look/);
 assert.equal((msg.match(/https:\/\/app\.clickup\.com\/t\//g)||[]).length,10);
 assert.doesNotMatch(msg,/\((?:RED|AMBER|GREEN)\)/i);
 assert.match(msg,/\[Custom Orders\] Task c0/);
});
test('Duplicates removed, missing sources disclosed, no message when nothing to send',()=>{
 const b=board(),t=task('same','red',{waiting_on:'Vicky'});b.orders.push(t);b.closeout.push({...t});
 assert.equal(v.select(b,portfolio).eligible,1);
 assert.equal(v.message({items:[]}), '');
 assert.equal(v.select({orders:[t],closeout:[]},portfolio).unavailable,4);
});
test('Copy UI loads module before app and remains unsent',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8'),js=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
 assert(html.includes('id="vicky-copy-top10"'));
 assert(html.indexOf('src="./vicky-followups.js"')<html.indexOf('src="./board-app.js"'));
 assert(js.includes('vickyFollowups.select(state.board,portfolio,function(kind,id)'));
 assert(js.includes("if(name==='Vicky'){copyVicky(button);return;}"));
});

test('Reviewed items are skipped in the polite Vicky top ten until 6 AM, other tasks fill the list',()=>{
 const b=board();
 b.orders.push(task('hidden','red',{waiting_on:'Vicky'}),task('visible','amber',{waiting_on:'Vicky'}));
 const selected=v.select(b,portfolio,(kind,id)=>kind==='custom'&&id==='hidden');
 assert.equal(selected.eligible,1);
 assert.deepEqual(Array.from(selected.items,x=>x.order.task_id),['visible']);
 assert(!v.message(selected).includes('/hidden'));
});
