/* Explicit Waiting On only, across all five read-only ClickUp source feeds.
 * Includes active green/unscored/blocked tasks, not only health alerts.
 * No assignee guesswork, no sending, no ClickUp modifications.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFTeamFollowups=api;
}(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const PEOPLE=Object.freeze(['Drew','Vicky','Emily','Arra']);
  const SOURCES=Object.freeze([
    {key:'guild',label:'The Guild',reviewKind:'mold'},
    {key:'custom',label:'Custom Orders',reviewKind:'custom'},
    {key:'roadmap',label:'Product Roadmap',reviewKind:'roadmap'},
    {key:'improvements',label:'Improvement Initiatives',reviewKind:'improvements'},
    {key:'adhoc',label:'Ad Hoc Tasks',reviewKind:'adhoc'}
  ]);
  function personName(name){
    return PEOPLE.find(person=>person.toLowerCase()===String(name||'').trim().toLowerCase())||null;
  }
  function verified(item,person){
    return Boolean(personName(person)&&String(item?.order?.waiting_on||
      item?.waiting_on||'').trim().toLowerCase()===person.toLowerCase());
  }
  function select(board,portfolio,isReviewed,person='Vicky'){
    const who=personName(person);
    if(!who)return{person:'',items:[],eligible:0,unavailable:5,ready:false};
    const source=board?.followup_index;
    if(!source||source.source!=='explicit-waiting-on'||!Array.isArray(source.items))
      return{person:who,items:[],eligible:0,unavailable:5,ready:false};
    const reviewed=typeof isReviewed==='function'?isReviewed:()=>false;
    const seen=new Set(),items=[];
    for(const row of source.items){
      const src=SOURCES.find(x=>x.key===row.key);
      const id=String(row.task_id||'');
      if(!src||!id||!verified(row,who)||seen.has(id))continue;
      if(reviewed(src.reviewKind,id,row))continue;
      if(!/^https:\/\/app\.clickup\.com\/[^\s<>"']+$/i.test(String(row.url||'')))continue;
      seen.add(id);
      items.push({key:src.key,label:src.label,reviewKind:src.reviewKind,
        health:row.health||'unscored',order:row});
    }
    return{person:who,items,eligible:items.length,ready:true,
      unavailable:Math.max(0,5-(source.scanned_sources||0))};
  }
  function verifyCandidates(board,isReviewed){
    const data=board?.followup_index;
    if(data?.source!=='explicit-waiting-on'||!Array.isArray(data.review_candidates))
      return {ready:false,items:[]};
    const reviewed=typeof isReviewed==='function'?isReviewed:()=>false;
    const seen=new Set(),items=[];
    for(const row of data.review_candidates){
      const src=SOURCES.find(x=>x.key===row?.key);
      const id=String(row?.task_id||'');
      if(!src||!id||seen.has(id)||reviewed(src.reviewKind,id,row))continue;
      if(!/^https:\/\/app\.clickup\.com\/[^\s<>"']+$/i.test(String(row?.url||'')))continue;
      seen.add(id);
      items.push({key:src.key,label:src.label,order:row});
    }
    return{ready:true,items};
  }
  function message(result){
    const who=personName(result?.person);
    const chosen=Array.isArray(result?.items)?result.items:[];
    if(!who||!chosen.length)return'';
    const lines=[
      'Hi '+who+'! Hope you are doing well.','',
      'I am clearing the ClickUp items currently marked as Waiting On: '+who+
        '. Could you share the latest status or let me know which ones need clarification?',''
    ];
    chosen.forEach((item,i)=>{
      const name=String(item.order?.name||'Untitled task').replace(/[\r\n]+/g,' ').trim();
      const label=String(item.label||'ClickUp');
      lines.push((i+1)+'. ['+label+'] '+name);
      lines.push(String(item.order?.url||''));
    });
    lines.push('','Thank you, '+who+'!');
    return lines.join('\n');
  }
  return{PEOPLE,personName,verified,select,verifyCandidates,message};
}));
