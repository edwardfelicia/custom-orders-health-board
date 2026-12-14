/* Read-only, top-ten Vicky supplier coordination over portfolio priority. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFVickyFollowups=api;
}(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  function verified(item){
    const o=item.order||{};
    if(item.key==='custom')return o.waiting_on==='Vicky';
    const a=Array.isArray(o.assignees)?o.assignees:[];
    return a.length===1&&/^vicky(?:\s|$)/i.test(String(a[0].name||'').trim());
  }
  function select(board,portfolio,isReviewed){
    if(!board||!portfolio||typeof portfolio.build!=='function')return{items:[],eligible:0,unavailable:5};
    const model=portfolio.build(board,isReviewed),seen=new Set(),all=[];
    // NFOverview.build sorts by Guild > Custom > Roadmap > Improvements > Ad Hoc.
    // Within Roadmap, earlier launch cohorts precede later ones.
    for(const item of model.priorities){
      const o=item.order||{},id=String(o.task_id||'');
      if(!id||item.reviewed||!verified(item)||!/^https:\/\/app\.clickup\.com\/[^\s<>"']+$/i.test(String(o.url||''))||seen.has(id))continue;
      seen.add(id);all.push(item);
    }
    return{items:all.slice(0,10),eligible:all.length,unavailable:model.totals.unavailable};
  }
  function message(result){
    const chosen=(result&&result.items||[]).slice(0,10);
    if(!chosen.length)return'';
    const lines=[
      'Hi Vicky! Hope you are doing well.',
      '',
      'I am consolidating a few priority ClickUp items currently showing as waiting on your input or assigned to you. When you have a chance, could you please take a look and share any updates? If something is already resolved or needs clarification, please let me know.',
      ''
    ];
    chosen.forEach((item,i)=>{
      const name=String(item.order.name||'Untitled task').replace(/[\r\n]+/g,' ').trim();
      lines.push((i+1)+'. ['+item.label+'] '+name);
      lines.push(item.order.url);
    });
    lines.push('','Thank you, Vicky!');
    return lines.join('\n');
  }
  return{select,message};
}));
