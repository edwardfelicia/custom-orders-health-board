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
  const SOURCES=Object.freeze([
    {key:'guild',label:'The Guild',reviewKind:'mold'},
    {key:'custom',label:'Custom Orders',reviewKind:'custom'},
    {key:'roadmap',label:'Product Roadmap',reviewKind:'roadmap'},
    {key:'improvements',label:'Improvement Initiatives',reviewKind:'improvements'},
    {key:'adhoc',label:'Ad Hoc Tasks',reviewKind:'adhoc'}
  ]);
  const NOT_PEOPLE=new Set(['nobody','customer','none','n/a','unknown',
    'not set','unassigned','other','supplier','factory','vendor']);
  function personName(name){
    const value=String(name||'').trim().replace(/\s+/g,' ');
    return value&&value.length<=80&&!/[<>@\r\n]/.test(value)&&
      !NOT_PEOPLE.has(value.toLowerCase())?value:null;
  }
  function people(board){
    const source=board?.followup_index;
    if(!source||source.source!=='explicit-waiting-on')return [];
    const seen=new Set(),all=[];
    function include(value){
      const name=personName(value),key=name?.toLowerCase();
      if(!key||seen.has(key)||all.length>=100)return;
      seen.add(key);all.push(name);
    }
    // Live ClickUp Waiting On option definitions, including names with no
    // active tasks. Old snapshots still display verified current names.
    for(const option of Array.isArray(source.people)?source.people:[])include(option);
    for(const row of Array.isArray(source.items)?source.items:[])include(row.waiting_on);
    return all;
  }
  function verified(item,person){
    const name=personName(person);
    return Boolean(name&&String(item?.order?.waiting_on||
      item?.waiting_on||'').trim().toLowerCase()===name.toLowerCase());
  }
  function select(board,portfolio,isReviewed,person=''){
    const options=people(board),requested=String(person||'').trim();
    const asked=personName(requested);
    const who=options.find(x=>x.toLowerCase()===(asked||'').toLowerCase())||
      (!requested?options[0]:null);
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
  // Only show buttons for people with actionable, verified Waiting On tasks.
  // Keep people() intact so a teammate reappears on the next sync or review reset.
  function pendingPeople(board,portfolio,isReviewed){
    return people(board).map(function(person){
      return {person,result:select(board,portfolio,isReviewed,person)};
    }).filter(entry=>entry.result.ready&&entry.result.eligible>0);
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
  function productName(item){
    if(item?.key!=='roadmap')return '';
    const name=String(item.order?.product_name||'').trim().replace(/[\r\n]+/g,' ');
    return name||'Product not identified';
  }
  // Clipboard-only Google Chat text. Include every visible Waiting On item,
  // even when evidence or a scheduled review warrants verification first.
  // Group roadmap children only by an explicit parent product ID.
  function message(result){
    const who=personName(result?.person);
    const chosen=(Array.isArray(result?.items)?result.items:[]).filter(item=>
      /^https:\/\/app\.clickup\.com\/[^\s<>"']+$/i.test(String(item?.order?.url||'')));
    if(!who||!chosen.length)return'';
    const lines=[
      'Hi '+who+'! Hope you are doing well.','',
      'Could you share a quick status on the '+chosen.length+' ClickUp item'+
        (chosen.length===1?'':'s')+' currently marked Waiting On: '+who+
        '? If any already have an update, a link to the latest ClickUp note is enough.',''
    ];
    const groups=new Map();
    for(const item of chosen){
      const parent=String(item.order?.product_id||'').trim();
      const key=item.key==='roadmap'?
        'roadmap:'+(parent?'parent:'+parent:'unverified-task:'+String(item.order?.task_id||'')):
        'workstream:'+String(item.key||'');
      if(!groups.has(key)){
        groups.set(key,{label:String(item.label||'ClickUp')+
          (item.key==='roadmap'?' — '+productName(item):''),items:[]});
      }
      groups.get(key).items.push(item);
    }
    for(const group of groups.values()){
      lines.push(group.label);
      for(const item of group.items){
        const name=String(item.order?.name||'Untitled task')
          .replace(/[\r\n\t]+/g,' ').replace(/\s+/g,' ').trim();
        lines.push('• '+(name||'Untitled task'));
        lines.push('  '+String(item.order.url));
      }
      lines.push('');
    }
    lines.push('Thank you, '+who+'!');
    return lines.join('\n');
  }
  return{people,personName,verified,select,pendingPeople,verifyCandidates,productName,message};
}));
