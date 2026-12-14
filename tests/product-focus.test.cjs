const test=require('node:test'),assert=require('node:assert/strict');
const focus=require('../public/product-focus.js');
const queue=require('../public/focus-queue.js');
const item=(id,product_id,key='roadmap',health='amber',extra={})=>({
 key,label:key,reviewKind:key,health,reviewed:false,order:{
  task_id:id,product_id,name:'Task '+id,status:'not started',
  health,updated_at:'2026-12-14T01:00:00Z',
  due_date:'',assignees:[],flags:[],...extra
 }
});
const a=item('email','product-a'),b=item('social','product-a','roadmap','red'),
 c=item('banner','product-b'),guild=item('guild-a','','guild','red'),
 custom=item('custom-a','','custom');
const parent=id=>({task_id:id,name:'Product '+id,url:'https://app.clickup.com/t/'+id,
 status:'live',project_progress:90,target_launch:'Q3 2026'});
const board={workstreams:{roadmap:{products:[parent('product-a'),parent('product-b')],
 review_task_coverage:{total:4,included:4,complete:true},
 review_tasks:[a.order,b.order,c.order,{...item('completed','product-a').order,
  status:'done',is_terminal:true}]}}};
const all=[guild,custom,a,b,c];
test('One verified parent makes one review item, with all eligible sibling rows',()=>{
 const out=focus.build(all,board,all);
 assert.equal(out.items.length,4);
 assert.equal(out.reviewItems,4);
 assert.equal(out.shownAlerts,5);
 assert.equal(out.groupedProducts,2);
 const product=out.items.find(x=>x.productId==='product-a');
 assert(product);
 assert.equal(product.isProductGroup,true);
 assert.equal(product.alertItems.length,2);
 assert.equal(product.health,'red');
 assert.equal(product.product.name,'Product product-a');
 assert.equal(product.siblings.length,3);
 assert.equal(product.siblings.filter(x=>x.is_terminal).length,1);
 assert.equal(product.order.task_id,product.actionId);
 assert.equal(focus.parentId(product.alertItems[0]),'product-a');
 assert.equal(queue.key(product),'roadmap:'+product.actionId);
 assert.equal(out.items[0].order.task_id,'guild-a');
 assert.equal(out.items[1].order.task_id,'custom-a');
});
test('Health and workstream filters constrain alerts but preserve sibling context',()=>{
 const onlyRed=queue.build(all,{queue:'all',health:'red',workspace:'all'},()=>({group:'mine'}));
 const grouped=focus.build(onlyRed.items,board,all);
 assert.equal(grouped.items.length,2);
 assert.equal(grouped.items[1].productId,'product-a');
 assert.equal(grouped.items[1].alertItems.length,1);
 assert.equal(grouped.items[1].siblings.length,3);
 const onlyRoadmap=queue.build(all,{queue:'all',health:'all',workspace:'roadmap'},()=>({group:'mine'}));
 assert.equal(focus.build(onlyRoadmap.items,board,all).items.length,2);
 const onlyCustom=queue.build(all,{queue:'all',health:'all',workspace:'custom'},()=>({group:'mine'}));
 assert.equal(focus.build(onlyCustom.items,board,all).items[0].order.task_id,'custom-a');
});
test('No guessed parent: unknown parent ID safely retains standalone task',()=>{
 const missing=item('unknown','does-not-exist');
 const unknownName=item('fuzzy','',{name:'Product product-a'});
 const out=focus.build([a,missing,unknownName],board,[...all,missing,unknownName]);
 assert.equal(out.items.length,3);
 assert.equal(out.items[0].isProductGroup,true);
 assert.equal(out.items[1].order.task_id,'unknown');
 assert.equal(out.items[2].order.task_id,'fuzzy');
 assert.equal(out.items[1].isProductGroup,undefined);
 assert.equal(focus.groupActionId('bad id',all),'');
});
test('Stable group appointment key is independent of filter and source ordering',()=>{
 const id=focus.groupActionId('product-a',all);
 assert.match(id,/^p_product-a_g2_[a-z0-9]+$/);
 assert.equal(id,focus.groupActionId('product-a',[...all].reverse()));
 assert.equal(id,focus.build([a],board,all).items[0].actionId);
 assert.notEqual(id,focus.groupActionId('product-a',[...all,item('new','product-a')]));
 assert.notEqual(id,focus.groupActionId('product-a',[...all.slice(0,3),
  {...b,order:{...b.order,status:'in review'}},c]));
});
test('New or changed siblings are never silently hidden behind an old group appointment',()=>{
 const oldId=focus.groupActionId('product-a',all);
 const newAll=[...all,item('next','product-a')];
 const newId=focus.groupActionId('product-a',newAll);
 assert.notEqual(oldId,newId);
 const oldPlan={['roadmap:'+oldId]:{review:'2027-01-05',owner:''}};
 assert.equal(oldPlan['roadmap:'+newId],undefined);
});
test('Older snapshots without sibling coverage are explicitly marked incomplete',()=>{
 const old={workstreams:{roadmap:{products:board.workstreams.roadmap.products,orders:[a.order,b.order]}}};
 const result=focus.build([a],old,all);
 assert.equal(result.items.length,1);
 assert.equal(result.items[0].coverageComplete,false);
 assert.equal(result.items[0].siblings.length,2);
});
test('Pure grouping cannot modify ClickUp task metadata or health totals',()=>{
 const source=JSON.stringify({all,board});
 const out=focus.build(all,board,all);
 assert.equal(JSON.stringify({all,board}),source);
 assert.equal(out.items[2].health,'red');
 assert.equal(all.length,5);
});

test('Mixed review-item pagination stays stable across filters and new sibling alerts',()=>{
 const original=focus.build(all,board,all).items;
 const selected=original.find(x=>x.productId==='product-a');
 assert(selected);
 const selectedKey=queue.key(selected);
 const index=queue.selectIndex(original,selectedKey,0);
 assert.equal(original[index].productId,'product-a');
 assert.equal(queue.selectIndex(original,selectedKey,3),index);
 const newSet=[...all,item('new-evidence','product-a')];
 const fresh=focus.build(newSet,board,newSet).items;
 assert.equal(fresh.length,original.length);
 assert.notEqual(fresh.find(x=>x.productId==='product-a').actionId,selected.actionId);
 assert.equal(queue.selectIndex(fresh,selectedKey,0),0);
 assert.equal(queue.selectIndex(original,'',0),0);
});
test('Reviewing only selected red alerts cannot automatically hide new amber siblings',()=>{
 const matched=queue.build(all,{queue:'all',health:'red',workspace:'roadmap'},()=>({group:'mine'}));
 const reviewed=focus.build(matched.items,board,all).items[0];
 assert.deepEqual(reviewed.alertItems.map(x=>x.order.task_id),['social']);
 const fresh=item('new-amber','product-a');
 const out=queue.build([...all,fresh],{queue:'ready',health:'all',workspace:'roadmap'},
   x=>({group:x.order.task_id==='social'?'planned':'mine'}));
 const product=focus.build(out.items,board,[...all,fresh]).items.find(x=>x.productId==='product-a');
 assert(product.alertItems.some(x=>x.order.task_id==='new-amber'));
 assert(product.alertItems.some(x=>x.order.task_id==='email'));
});
