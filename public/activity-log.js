/* Private, manual evidence journal projections.
 * The dashboard never independently verifies communication or ClickUp changes.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.NFActivityLog=api;}
(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const TYPES=Object.freeze([
  {id:'investigated',label:'Live task investigated'},
  {id:'recommended',label:'Recommendation prepared'},
  {id:'approved',label:'Recommendation approved'},
  {id:'request-assigned',label:'Assigned Comment verified in ClickUp'},
  {id:'reply-observed',label:'Reply verified in ClickUp'},
  {id:'completed',label:'Task completion verified in ClickUp'},
  {id:'needs-verification',label:'Evidence needs re-verification'}
 ]);
 const allowed=new Set(TYPES.map(t=>t.id));
 const keyRx=/^(custom|guild|roadmap|improvements|adhoc):[A-Za-z0-9_-]{1,90}$/;
 const urlRx=/^https:\/\/app\.clickup\.com\/t\/[A-Za-z0-9_-]{1,90}\/?$/;
 function taskKey(kind,id){const key=String(kind||'')+':'+String(id||'');return keyRx.test(key)?key:'';}
 function normalize(entry,id){
  if(!entry||typeof entry!=='object'||!keyRx.test(String(entry.taskKey||''))||!allowed.has(entry.eventType))return null;
  const at=entry.recordedAt;
  const ms=typeof at?.toMillis==='function'?at.toMillis():
   typeof at?.seconds==='number'?at.seconds*1000:Number.isFinite(at)?at:Date.parse(String(at||''));
  if(!Number.isFinite(ms)||ms<=0)return null;
  const sourceUrl=urlRx.test(String(entry.sourceUrl||''))?entry.sourceUrl:'';
  if(!sourceUrl)return null;
  const recipient=typeof entry.recipient==='string'&&entry.recipient.length<=80?entry.recipient:'';
  const eventId=String(id||entry.id||'');
  if(!/^[A-Za-z0-9_-]{8,100}$/.test(eventId))return null;
  return{id:eventId,taskKey:entry.taskKey,eventType:entry.eventType,sourceUrl,recipient,at:ms};
 }
 function sanitize(data){
  const items=Object.entries(data||{}).map(([id,o])=>normalize(o,id)).filter(Boolean);
  items.sort((a,b)=>b.at-a.at||b.id.localeCompare(a.id));
  return items.slice(0,500);
 }
 function summary(events,key){
  const entries=(events||[]).filter(e=>e.taskKey===key).slice().sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
  const last=entries[entries.length-1]||null;
  let pending=null,reply=null,completion=null,investigated=null,approval=null,uncertain=false;
  for(const e of entries){
   if(e.eventType==='investigated')investigated=e;
   if(e.eventType==='approved')approval=e;
   if(e.eventType==='request-assigned'){pending=e;reply=null;completion=null;uncertain=false;}
   if(e.eventType==='reply-observed'){pending=null;reply=e;uncertain=false;}
   if(e.eventType==='completed'){pending=null;reply=null;completion=e;uncertain=false;}
   if(e.eventType==='needs-verification'){uncertain=true;}
  }
  return{last,pending,reply,completion,investigated,approval,uncertain,count:entries.length};
 }
 function followupStatus(record,nextReview,today){
  const due=Boolean(/^\d{4}-\d{2}-\d{2}$/.test(nextReview||'')&&nextReview<=today);
  const future=Boolean(/^\d{4}-\d{2}-\d{2}$/.test(nextReview||'')&&nextReview>today);
  if(record.uncertain)return{kind:'needs-verification',text:'Evidence needs re-verification',
    draftEligible:false,reason:'Previous communication evidence remains uncertain. Check the live thread before sending anything new.'};
  if(record.pending)return{kind:due?'check-due':'awaiting-reply',
    text:due?'Check-back due · assigned request recorded':'Assigned request recorded · awaiting reply',
    draftEligible:false,reason:'A user-confirmed Assigned Comment was recorded. Inspect its actual live resolution before sending a duplicate.'};
  if(record.reply)return{kind:'reply-review',text:'Reply recorded · review next action',
    draftEligible:false,reason:'A reply was recorded. Review it in ClickUp before sending a new request.'};
  if(record.completion)return{kind:'completed-check',text:'Completion recorded · verify source',
    draftEligible:false,reason:'A manual completion record does not override the current ClickUp snapshot.'};
  if(due)return{kind:'check-due',text:'Review date due · contact unverified',
    draftEligible:true,reason:'Internal check-back is due, but no verified assigned request is recorded.'};
  if(future)return{kind:'scheduled',text:'Internal review scheduled · contact unverified',
    draftEligible:false,reason:'Internal date is in the future; do not assume outreach has occurred.'};
  return{kind:'unverified',text:'Prior contact not verified',draftEligible:true,
    reason:'Waiting On alone does not prove a request was sent.'};
 }
 function compactTime(event){return event?new Date(event.at).toISOString().replace('T',' ').slice(0,16)+' UTC':'';}
 return{TYPES,taskKey,urlRx,normalize,sanitize,summary,followupStatus,compactTime};
}));
