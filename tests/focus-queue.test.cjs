const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../public/focus-queue.js'),'utf8');
const env={module:{exports:{}},window:{}};
vm.runInNewContext(src,env,{filename:'focus-queue.js'});
const focus=env.module.exports;
const row=(id,health,group='verify',reviewed=false,workspace='custom')=>({
  key:workspace,order:{task_id:id,name:id},health,reviewed,group
});
const items=[
 row('red-1','red'),row('red-2','red','planned'),
 row('amber-1','amber','mine'),row('amber-2','amber','waiting',true),
 row('green','green')
];
const classify=x=>({group:x.group});
test('Ready shows unresolved red and amber except planned and reviewed',()=>{
 const result=focus.build(items,{queue:'ready',health:'all',workspace:'all'},classify);
 assert.deepEqual(Array.from(result.items,x=>x.order.task_id),['red-1','amber-1']);
 assert.equal(result.counts.total,4);
 assert.equal(result.counts.ready,2);
 assert.equal(result.counts.planned,1);
 assert.equal(result.counts.reviewed,1);
});
test('All alerts includes planned but never resurfaced Reviewed warnings before 6 AM',()=>{
 const result=focus.build(items,{queue:'all',health:'all',workspace:'all'},classify);
 assert.deepEqual(Array.from(result.items,x=>x.order.task_id),['red-1','red-2','amber-1']);
 assert.equal(result.counts.total,4);
 assert.equal(result.counts.reviewed,1);
});
test('Health, workstream and My Next Move filters are independent',()=>{
 const onlyAmber=focus.build(items,{queue:'all',health:'amber',workspace:'all'},classify);
 assert.equal(onlyAmber.items.length,1);
 const mine=focus.build(items,{queue:'mine',health:'all',workspace:'all'},classify);
 assert.equal(mine.items.length,1);
 assert.equal(mine.items[0].order.task_id,'amber-1');
 const none=focus.build(items,{queue:'ready',health:'all',workspace:'guild'},classify);
 assert.equal(none.items.length,0);
});
test('Selected task persists through rerenders and advances when scheduled',()=>{
 const ready=focus.build(items,{queue:'ready',health:'all',workspace:'all'},classify);
 const first=focus.selectIndex(ready.items,'custom:red-1',0);
 assert.equal(first,0);
 const remaining=ready.items.slice(1);
 assert.equal(focus.selectIndex(remaining,'custom:red-1',0),0);
 assert.equal(remaining[0].order.task_id,'amber-1');
 assert.equal(focus.selectIndex(ready.items,'',99),1);
});
test('Queue does not mutate source alert health or simulate green',()=>{
 const copy=JSON.stringify(items);
 focus.build(items,{queue:'ready',health:'all',workspace:'all'},classify);
 assert.equal(JSON.stringify(items),copy);
 assert.equal(items[0].health,'red');
 assert.equal(focus.build([],{},classify).counts.total,0);
});
test('UMD exposes helper to runtime without external dependencies',()=>{
 const browser={window:{}};vm.runInNewContext(src,browser);
 assert.equal(typeof browser.window.NFFocusQueue.build,'function');
});
