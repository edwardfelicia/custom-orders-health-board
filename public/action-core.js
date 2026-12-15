/* Pure Phase 2 action projections. Risk/health and action date are independent.
 * No inference from task titles, scheduled comments, or Gmail.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.NFActionCore=api;}
(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const SOURCES=[{key:'guild',name:'The Guild'},{key:'custom',name:'Custom Orders'},{key:'roadmap',name:'Product Roadmap'},
  {key:'improvements',name:'Improvement Initiatives'},{key:'adhoc',name:'Ad Hoc Tasks'}];
 // Roadmap tasks are launch-prioritized within their workstream.
 const WORKSTREAM_RANK={guild:0,custom:1,roadmap:2,improvements:3,adhoc:4};
 const SEV={red:0,amber:1,green:2,parked:3};
 function entries(board,improvementFocusId){
   const out=[],seen=new Set();
   const limitInitiatives=improvementFocusId!==undefined;
   const chosen=String(improvementFocusId||'');
   for(const {key,name} of SOURCES){
     const rows=key==='custom'?[...(board?.orders||[]),...(board?.closeout||[])]:
       key==='guild'?(board?.mold_tracker?.orders||[]):(board?.workstreams?.[key]?.orders||[]);
     for(const order of rows){
       if(!order||!order.task_id||order.is_terminal||order.is_parked)continue;
       if(key==='improvements'&&limitInitiatives&&String(order.task_id)!==chosen)continue;
       const k=key+':'+order.task_id;if(seen.has(k))continue;seen.add(k);out.push({key,label:name,order});
     }
   }
   return out;
 }
 function options(board){
   const out=new Map();
   for(const x of entries(board))for(const person of (x.order.assignees||[])){
     const id=String(person.id||'');
     if(!/^\d{1,30}$/.test(id))continue;
     if(!out.has(id))out.set(id,{id,name:String(person.name||'ClickUp member '+id).slice(0,75)});
   }
   return [...out.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 }
 function ownerFromSource(x,personId){
   const o=x.order;
   if(x.key==='custom'){
     if(o.waiting_on==='Nobody')return{type:'me',evidence:'ClickUp Waiting On: Nobody'};
     if(['Drew','Vicky','Tim','Arra','Customer'].includes(o.waiting_on))
       return{type:'other',evidence:'ClickUp Waiting On: '+o.waiting_on};
     return{type:'verify',evidence:'ClickUp Waiting On missing or unrecognized'};
   }
   const members=(o.assignees||[]).filter(a=>/^\d{1,30}$/.test(String(a.id||'')));
   if(!members.length)return{type:'verify',evidence:'No verified ClickUp assignee'};
   if(!personId)return{type:'verify',evidence:'Select your ClickUp user ID to identify ownership'};
   const mine=members.filter(a=>String(a.id)===personId);
   if(mine.length===1&&members.length===1)return{type:'me',evidence:'Only ClickUp assignee: '+members[0].name};
   if(mine.length)return{type:'verify',evidence:'Shared ClickUp assignees; confirm next owner'};
   return{type:'other',evidence:'Assigned in ClickUp: '+members.map(a=>a.name).join(', ')};
 }
 function classify(x,personId,manual,today,reviewed){
   const p=manual||{},current=ownerFromSource(x,personId);
   const owner=['me','other','verify'].includes(p.owner)?p.owner:current.type;
   const sourceDate=/^\d{4}-\d{2}-\d{2}$/.test(x.order.next_review_on||'')?x.order.next_review_on:'';
   const localDate=/^\d{4}-\d{2}-\d{2}$/.test(p.review||'')?p.review:'';
   const review=localDate||sourceDate;
   const future=Boolean(review&&review>today),due=Boolean(review&&review<=today);
   const group=future?'planned':due?'mine':owner==='me'?'mine':owner==='other'?'waiting':'verify';
   return{...x,group,ownerType:owner,
     evidence:p.owner?'Manually set in this browser':current.evidence,
     nextReview:review,reviewSource:localDate?'Browser only':sourceDate?'ClickUp Next Review Date':'',
     dueReview:due,reviewed:Boolean(reviewed),ownerManual:Boolean(p.owner)};
 }
 function build(board,personId,plan,today,reviewCheck,opts){
   const groups={mine:[],waiting:[],planned:[],verify:[],reviewed:[]};
   // The action plan is a personal lane, not a penalty for the improvement backlog.
   const all=entries(board,opts&&Object.prototype.hasOwnProperty.call(opts,'improvementFocusId')?
     opts.improvementFocusId:undefined);
   for(const x of all){
     const manual=plan?.entries?.[x.key+':'+x.order.task_id]||{};
     const checked=typeof reviewCheck==='function'&&reviewCheck(x.key,x.order.task_id,x.order);
     const item=classify(x,personId,manual,today,checked);
     if(checked&&['red','amber'].includes(item.order.health))groups.reviewed.push(item);
     else groups[item.group].push(item);
   }
   const sort=(a,b)=>{
     const rank=(WORKSTREAM_RANK[a.key]??99)-(WORKSTREAM_RANK[b.key]??99);
     if(rank)return rank;
     // Product launch cohorts are scheduling priority, not a health signal.
     // Earlier target quarters must appear ahead of later quarters, even
     // when a later-quarter task has a more severe red/amber warning.
     if(a.key==='roadmap'&&b.key==='roadmap'){
       const aLaunch=Number.isFinite(a.order.launch_rank)?a.order.launch_rank:999999;
       const bLaunch=Number.isFinite(b.order.launch_rank)?b.order.launch_rank:999999;
       if(aLaunch!==bLaunch)return aLaunch-bLaunch;
     }
     const diff=(SEV[a.order.health]??9)-(SEV[b.order.health]??9);
     if(diff)return diff;
     const next=(a.nextReview||'9999-12-31').localeCompare(b.nextReview||'9999-12-31');
     if(next)return next;
     return (a.order.due_date||'9999-12-31').localeCompare(b.order.due_date||'9999-12-31')||
       String(a.order.name).localeCompare(String(b.order.name));
   };
   for(const values of Object.values(groups))values.sort(sort);
   return{groups,total:all.length,counts:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,v.length])),
     assignees:options(board)};
 }
 return{SOURCES,entries,options,ownerFromSource,classify,build};
}));
