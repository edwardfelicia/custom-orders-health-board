/* Focus-mode queue: operational red/amber alerts, then one non-penalized initiative.
 * Filters action attention only. Neither reviewing nor scheduling changes health.
 * Browser-only, no ClickUp writes or hidden data access.
 */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFFocusQueue=api;
}(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  function key(item){return item&&item.key&&item.order&&item.order.task_id?
    item.key+':'+item.order.task_id:'';}
  function allowed(item,filter,action){
    if(!item||!['red','amber'].includes(item.health))return false;
    // Reviewed alerts remain counted in health, not in actionable queues.
    if(item.reviewed)return false;
    if(filter.health!=='all'&&filter.health!==item.health)return false;
    if(filter.workspace!=='all'&&filter.workspace!==item.key)return false;
    const group=action&&action.group||'verify';
    if(filter.queue==='ready'&&(item.reviewed||group==='planned'))return false;
    if(filter.queue==='mine'&&(item.reviewed||group!=='mine'))return false;
    return true;
  }
  function build(priorities,filter,classify) {
    const opts={queue:['ready','all','mine'].includes(filter&&filter.queue)?filter.queue:'ready',
      health:['all','red','amber'].includes(filter&&filter.health)?filter.health:'all',
      workspace:filter&&typeof filter.workspace==='string'?filter.workspace:'all'};
    const all=Array.isArray(priorities)?priorities:[];
    const results=[],counts={total:0,ready:0,planned:0,reviewed:0};
    for(const item of all){
      if(!item||!['red','amber'].includes(item.health))continue;
      const action=typeof classify==='function'?classify(item):{group:'verify'};
      const enriched={...item,action};
      counts.total++;
      if(item.reviewed)counts.reviewed++;
      else if(action.group==='planned')counts.planned++;
      else counts.ready++;
      if(allowed(item,opts,action))results.push(enriched);
    }
    return {items:results,counts,filter:opts};
  }
  // A single Improvement Initiative is a deliberate non-alert fallback.
  // It is ALWAYS last, even with red/amber or owner filters. That makes the
  // Focus queue useful once other issues are cleared without falsely counting
  // the improvement as an overdue health warning or changing ClickUp.
  function withInitiative(items,view) {
    const rows=Array.isArray(items)?items.slice():[];
    if(!view||!view.available)return rows;
    const chosen=view.focus||view.next;
    if(!chosen||!chosen.task_id)return rows;
    if(rows.some(x=>x.key==='improvements'&&
        String(x.order?.task_id)===String(chosen.task_id)))return rows;
    return rows.concat([{
      key:'improvements',label:'Improvement Initiatives',
      reviewKind:'improvements',order:chosen,health:'initiative',
      isInitiative:true,started:Boolean(view.focus),reviewed:false,
      action:{group:'mine',ownerType:'me',
        evidence:'Personal improvement selection; not an overdue ClickUp health alert'}
    }]);
  }
  // Rank the normal daily queue by verified Daily Operations Brief suggestions
  // while preserving every other item, stable ordering, and improvement-last.
  // Grouped Roadmap products match their exact child alert IDs.
  function prioritize(items,dailyPriorities,enabled){
    const input=Array.isArray(items)?items:[];
    if(!enabled||!Array.isArray(dailyPriorities)||!dailyPriorities.length)
      return input.slice();
    const ranks=new Map();
    for(const value of dailyPriorities){
      const k=String(value?.key||'');
      if(!/^(guild|custom|roadmap|improvements|adhoc):[A-Za-z0-9_-]{1,90}$/.test(k)||
        ranks.has(k))continue;
      ranks.set(k,ranks.size);
    }
    if(!ranks.size)return input.slice();
    const score=item=>{
      if(item?.isInitiative)return Number.MAX_SAFE_INTEGER;
      const keys=item?.isProductGroup?
        (Array.isArray(item.alertItems)?item.alertItems:[]).map(key):[key(item)];
      return keys.reduce((best,k)=>Math.min(best,ranks.get(k)??100000),100000);
    };
    return input.map((item,index)=>({item,index,rank:score(item)}))
      .sort((a,b)=>a.rank-b.rank||a.index-b.index).map(x=>x.item);
  }
  function selectIndex(items,currentKey,fallback) {
    if(!Array.isArray(items)||!items.length)return 0;
    const found=items.findIndex(item=>key(item)===currentKey);
    if(found>=0)return found;
    const index=Number.isInteger(fallback)?fallback:0;
    return Math.min(Math.max(0,index),items.length-1);
  }
  return {key,allowed,build,withInitiative,prioritize,selectIndex};
}));
