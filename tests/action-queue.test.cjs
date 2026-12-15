const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function load(file){
 const source=fs.readFileSync(path.join(__dirname,'../public',file),'utf8');
 const ctx={module:{exports:{}},window:{}};vm.runInNewContext(source,ctx,{filename:file});
 return ctx.module.exports;
}
const store=load('action-state.js'),core=load('action-core.js');
const task=(id,health='red',other={})=>({task_id:id,name:'Task '+id,health,
 status:'in progress',due_date:'2026-12-01',flags:[],...other});
function board(){return{
 orders:[task('c1','red',{waiting_on:'Drew'}),task('c2','amber',{waiting_on:'Nobody'})],
 closeout:[task('c3','green',{status:'delivered',waiting_on:''})],parked:[],
 mold_tracker:{orders:[task('g1','red',{assignees:[{id:'123',name:'EJ'}]})]},
 workstreams:{adhoc:{orders:[task('a1','red',{assignees:[{id:'456',name:'Drew'}]})]},
 improvements:{orders:[task('i1','amber',{assignees:[]})]}}
};}
const today='2026-12-13';
test('Browser-local plans are isolated to the authenticated Firebase UID',()=>{
 const storage={data:{},getItem(k){return this.data[k]||null},setItem(k,v){this.data[k]=v}};
 let p=store.withPerson(store.initial(),'123');
 p=store.change(p,'custom','c1',{review:'2026-12-18',owner:'other'});
 assert.equal(store.save(storage,'firebaseA',p),true);
 assert.equal(store.load(storage,'firebaseB').personId,'');
 assert.equal(store.load(storage,'firebaseA').entries['custom:c1'].review,'2026-12-18');
 assert(!Object.values(storage.data)[0].includes('Task c1'));
 assert.equal(store.save(storage,'',p),false);
});
test('Invalid calendar dates cannot suppress tasks',()=>{
 for(const v of ['2026-02-30','2026-13-01','tomorrow','2026-2-2'])
   assert.equal(store.validDay(v),false);
 assert.equal(store.validDay('2028-02-29'),true);
 const p=store.change(store.initial(),'custom','c1',{review:'2026-02-30'});
 assert.equal(Object.keys(p.entries).length,0);
});
test('Custom Orders ownership uses explicit Waiting On without guessing',()=>{
 const b=board();
 assert.equal(core.ownerFromSource({key:'custom',order:b.orders[0]},'').type,'other');
 assert.equal(core.ownerFromSource({key:'custom',order:b.orders[1]},'').type,'me');
 assert.equal(core.ownerFromSource({key:'custom',order:b.closeout[0]},'').type,'verify');
});
test('Other pipelines need confirmed ClickUp assignee identity',()=>{
 const b=board();
 const x={key:'guild',order:b.mold_tracker.orders[0]};
 assert.equal(core.ownerFromSource(x,'').type,'verify');
 assert.equal(core.ownerFromSource(x,'123').type,'me');
 assert.equal(core.ownerFromSource(x,'456').type,'other');
 assert.equal(core.ownerFromSource({key:'improvements',order:b.workstreams.improvements.orders[0]},'123').type,'verify');
});
test('Future review moves a red or amber task to Scheduled without clearing health',()=>{
 const b=board(),p=store.change(store.initial(),'custom','c2',{review:'2026-12-20'});
 const planned=core.build(b,'123',p,today);
 assert(planned.groups.planned.some(x=>x.order.task_id==='c2'&&x.order.health==='amber'));
 assert(!planned.groups.mine.some(x=>x.order.task_id==='c2'));
 const due=core.build(b,'123',p,'2026-12-20');
 assert(due.groups.mine.some(x=>x.order.task_id==='c2'&&x.dueReview));
});
test('Due follow-up for another owner returns to My next move for follow-up',()=>{
 const b=board(),p=store.change(store.initial(),'custom','c1',{review:'2026-12-13'});
 const result=core.build(b,'123',p,today);
 assert(result.groups.mine.some(x=>x.order.task_id==='c1'&&x.dueReview));
});
test('ClickUp Next Review Date is recognized separately from task due date',()=>{
 const b=board();b.orders[0].next_review_on='2026-12-25';
 const planned=core.build(b,'123',store.initial(),today);
 assert(planned.groups.planned.some(x=>x.order.task_id==='c1'&&x.reviewSource==='ClickUp Next Review Date'));
 b.orders[0].next_review_on='';
 const waiting=core.build(b,'123',store.initial(),today);
 assert(waiting.groups.waiting.some(x=>x.order.task_id==='c1'));
});
test('Owner manual override is explicitly tagged; shared ClickUp ownership is unverified',()=>{
 const shared={key:'adhoc',order:task('shared','red',{assignees:[
   {id:'123',name:'EJ'},{id:'456',name:'Drew'}]})};
 assert.equal(core.ownerFromSource(shared,'123').type,'verify');
 const b=board(),p=store.change(store.initial(),'adhoc','a1',{owner:'me'});
 const result=core.build(b,'123',p,today);
 assert(result.groups.mine.some(x=>x.order.task_id==='a1'&&x.ownerManual));
});
test('Reviewed is separate from health and local scheduling',()=>{
 const b=board();const r=core.build(b,'123',store.initial(),today,
   (kind,id)=>kind==='custom'&&id==='c1');
 assert(r.groups.reviewed.some(x=>x.order.task_id==='c1'));
 assert.equal(b.orders[0].health,'red');
 assert.equal(r.total,6);
});
test('Completed, parked and duplicate work are not double-counted',()=>{
 const b=board();b.orders.push(b.orders[0]);b.mold_tracker.orders.push(task('g2','amber',{is_parked:true}));
 b.workstreams.adhoc.orders.push(task('a2','closed',{is_terminal:true}));
 assert.equal(core.build(b,'123',store.initial(),today).total,6);
});
test('Two browser modules expose API to runtime',()=>{
 for(const filename of ['action-state.js','action-core.js']){
  const source=fs.readFileSync(path.join(__dirname,'../public',filename),'utf8');
  const env={window:{}};vm.runInNewContext(source,env);assert(Object.keys(env.window).length===1);
 }
});

test('Roadmap launch period sorts before severity in every action group, while other workstream precedence stays intact',()=>{
 const b=board();
 const make=(id,launch,health,extra={})=>task(id,health,{
   launch_rank:launch,assignees:[{id:'123',name:'EJ'}],...extra
 });
 const q1=2027*4,q2=2027*4+1;
 b.workstreams.roadmap={orders:[
   make('q2-red',q2,'red'),
   make('q1-amber',q1,'amber'),
   make('q1-red',q1,'red'),
   make('q2-amber',q2,'amber'),
   make('unknown-launch',null,'red')
 ]};
 const result=core.build(b,'123',store.initial(),today);
 const roadmap=result.groups.mine.filter(x=>x.key==='roadmap').map(x=>x.order.task_id);
 assert.equal(roadmap.join('|'),'q1-red|q1-amber|q2-red|q2-amber|unknown-launch');
 assert.equal(result.groups.mine[0].key,'guild');
 assert(result.groups.mine.some(x=>x.key==='custom'));
 const scheduled=store.change(store.initial(),'roadmap','q1-amber',{review:'2026-12-19'});
 const another=store.change(scheduled,'roadmap','q2-red',{review:'2026-12-19'});
 const planned=core.build(b,'123',another,today);
 assert.equal(planned.groups.planned.filter(x=>x.key==='roadmap').map(x=>x.order.task_id).join('|'),
   'q1-amber|q2-red');
});

test('Personal action queues include only the explicitly selected improvement initiative',()=>{
 const b=board();
 b.workstreams.improvements.orders.push(task('i2','red'),task('i3','amber'));
 const action=core.build(b,'123',{entries:{}},'2026-12-15',()=>false,{improvementFocusId:'i2'});
 const improvements=Object.values(action.groups).flat().filter(x=>x.key==='improvements');
 assert.deepEqual(improvements.map(x=>x.order.task_id),['i2']);
 const none=core.build(b,'123',{entries:{}},'2026-12-15',()=>false,{improvementFocusId:''});
 assert.equal(Object.values(none.groups).flat().filter(x=>x.key==='improvements').length,0);
 assert.equal(b.workstreams.improvements.orders.filter(x=>x.health==='red').length,1,
   'Source ClickUp warnings remain intact');
});
