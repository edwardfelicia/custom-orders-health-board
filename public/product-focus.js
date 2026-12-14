/* Focus Product Roadmap aggregation. Presentation and private review planning
 * only. Genuine task health, sources and per-task ClickUp identity never merge.
 */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFProductFocus=api;
}(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  function parentId(item){
    const id=String(item?.order?.product_id||'');
    return /^[A-Za-z0-9_-]{1,65}$/.test(id)?id:'';
  }
  function groupActionId(id,priorities){
    if(!/^[A-Za-z0-9_-]{1,65}$/.test(String(id||'')))return '';
    const members=(Array.isArray(priorities)?priorities:[])
      .filter(item=>item?.key==='roadmap'&&parentId(item)===id)
      .map(item=>{
        const task=item.order||{};
        return [String(task.task_id||''),String(task.status||''),
          String(task.health||item.health||''),String(task.due_date||''),
          String(task.updated_at||''),String(task.waiting_on||''),
          (task.assignees||[]).map(x=>String(x.id||'')).sort().join(','),
          (task.flags||[]).map(f=>String(f.id||'')+':'+String(f.severity||'')).sort().join(',')
        ].join('|');
      }).sort();
    if(!members.length)return '';
    // Deterministic 32-bit content signature: newly alerted/changed siblings
    // do not silently inherit an older product-level review appointment.
    const signature=members.join('\n');
    let h=2166136261;
    for(let i=0;i<signature.length;i++)
      h=Math.imul(h^signature.charCodeAt(i),16777619)>>>0;
    return 'p_'+id+'_g'+members.length.toString(36)+'_'+h.toString(36);
  }
  function build(rows,board,allPriorities){
    const current=Array.isArray(rows)?rows:[];
    const all=Array.isArray(allPriorities)?allPriorities:current;
    const roadmap=board?.workstreams?.roadmap||{};
    const products=new Map((roadmap.products||[])
      .filter(p=>p&&/^[A-Za-z0-9_-]{1,65}$/.test(String(p.task_id||'')))
      .map(p=>[String(p.task_id),p]));
    const hasFullList=Array.isArray(roadmap.review_tasks);
    const siblings=hasFullList?roadmap.review_tasks:roadmap.orders||[];
    const groups=new Map(),items=[];
    for(const item of current){
      const id=parentId(item),product=id&&products.get(id);
      // A missing or unverified product parent is NEVER grouped by name.
      if(item?.key!=='roadmap'||!product){
        items.push(item);continue;
      }
      let group=groups.get(id);
      if(!group){
        const actionId=groupActionId(id,all);
        if(!actionId){items.push(item);continue;}
        const matched=siblings.filter(t=>String(t?.product_id||'')===id);
        group={isProductGroup:true,key:'roadmap',label:'Product Roadmap',
          reviewKind:'roadmap',product,productId:id,actionId,
          order:{task_id:actionId,product_id:id,product_name:String(product.name||''),
            name:String(product.name||''),url:String(product.url||''),health:item.health},
          health:item.health,reviewed:false,action:item.action,
          alertItems:[],siblings:matched,
          coverageComplete:hasFullList&&roadmap.review_task_coverage?.complete===true,
          hasSiblingSnapshot:hasFullList};
        groups.set(id,group);items.push(group);
      }
      group.alertItems.push(item);
      if(item.health==='red')group.health='red';
      group.order.health=group.health;
    }
    return{items,reviewItems:items.length,shownAlerts:current.length,
      groupedProducts:groups.size};
  }
  return{parentId,groupActionId,build};
}));
