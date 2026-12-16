/* Immutable private, user-confirmed evidence projections.
 * Google Chat copy does not constitute sending, replying, or ClickUp verification.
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
  {id:'needs-verification',label:'Evidence needs re-verification'},
  {id:'chat-sent',label:'Google Chat message personally confirmed sent'},
  {id:'chat-reply-observed',label:'Google Chat reply personally verified'},
  {id:'chat-checkback-scheduled',label:'Google Chat check-back manually scheduled'}
 ]);
 const allowed=new Set(TYPES.map(t=>t.id));
 const CHAT_TYPES=new Set(['chat-sent','chat-reply-observed','chat-checkback-scheduled']);
 const keyRx=/^(custom|guild|roadmap|improvements|adhoc):[A-Za-z0-9_-]{1,90}$/;
 const urlRx=/^https:\/\/app\.clickup\.com\/t\/[A-Za-z0-9_-]{1,90}\/?$/;
 function taskKey(kind,id){const key=String(kind||'')+':'+String(id||'');return keyRx.test(key)?key:'';}
 function validDate(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const d=new Date(value+'T00:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
 }
 function normalize(entry,id){
  if(!entry||typeof entry!=='object'||!keyRx.test(String(entry.taskKey||''))||
    !allowed.has(entry.eventType))return null;
  const at=entry.recordedAt;
  const ms=typeof at?.toMillis==='function'?at.toMillis():
   typeof at?.seconds==='number'?at.seconds*1000:Number.isFinite(at)?at:Date.parse(String(at||''));
  if(!Number.isFinite(ms)||ms<=0)return null;
  const sourceUrl=urlRx.test(String(entry.sourceUrl||''))?entry.sourceUrl:'';
  if(!sourceUrl)return null;
  const recipient=typeof entry.recipient==='string'&&entry.recipient.length<=80?
    entry.recipient.trim():'';
  if(CHAT_TYPES.has(entry.eventType)&&!recipient)return null;
  if(entry.eventType==='request-assigned'&&!recipient)return null;
  const reviewOn=entry.reviewOn===undefined?'':entry.reviewOn;
  if(typeof reviewOn!=='string'||(reviewOn&&!validDate(reviewOn)))return null;
  if(reviewOn&&!['chat-sent','chat-checkback-scheduled'].includes(entry.eventType))return null;
  if(entry.eventType==='chat-checkback-scheduled'&&!reviewOn)return null;
  const eventId=String(id||entry.id||'');
  if(!/^[A-Za-z0-9_-]{8,100}$/.test(eventId))return null;
  return{id:eventId,taskKey:entry.taskKey,eventType:entry.eventType,sourceUrl,
   recipient,reviewOn,at:ms};
 }
 function sanitize(data){
  const items=Object.entries(data||{}).map(([id,o])=>normalize(o,id)).filter(Boolean);
  items.sort((a,b)=>b.at-a.at||b.id.localeCompare(a.id));
  return items.slice(0,500);
 }
 function summary(events,key,person=''){
  const entries=(events||[]).filter(e=>e.taskKey===key)
   .slice().sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
  const last=entries[entries.length-1]||null;
  const wanted=String(person||'').trim().toLowerCase();
  let pending=null,reply=null,completion=null,investigated=null,approval=null,uncertain=false;
  let chatLastSent=null,chatPending=null,chatReply=null,chatReviewOn='',chatSchedule=null;
  for(const e of entries){
   if(e.eventType==='investigated')investigated=e;
   if(e.eventType==='approved')approval=e;
   if(e.eventType==='request-assigned'){pending=e;reply=null;completion=null;uncertain=false;}
   if(e.eventType==='reply-observed'){pending=null;reply=e;uncertain=false;}
   if(e.eventType==='completed'){pending=null;reply=null;completion=e;chatPending=null;chatReviewOn='';uncertain=false;}
   if(e.eventType==='needs-verification')uncertain=true;
   if(wanted&&e.recipient?.toLowerCase()!==wanted)continue;
   if(e.eventType==='chat-sent'){
     chatLastSent=e;chatPending=e;chatReply=null;chatReviewOn=e.reviewOn||'';chatSchedule=null;
   }
   if(e.eventType==='chat-reply-observed'){
     chatPending=null;chatReply=e;chatReviewOn='';chatSchedule=null;
   }
   if(e.eventType==='chat-checkback-scheduled'&&chatPending){
     chatReviewOn=e.reviewOn;chatSchedule=e;
   }
  }
  return{last,pending,reply,completion,investigated,approval,uncertain,count:entries.length,
    chatLastSent,chatPending,chatReply,chatReviewOn,chatSchedule};
 }
 function followupStatus(record,nextReview,today){
  const date=record?.chatPending?record.chatReviewOn:(nextReview||'');
  const due=Boolean(validDate(date)&&date<=today);
  const future=Boolean(validDate(date)&&date>today);
  if(record.uncertain)return{kind:'needs-verification',text:'Evidence needs re-verification',
    draftEligible:false,reason:'Previous communication evidence remains uncertain. Check the live thread before sending anything new.'};
  if(record.chatPending)return{kind:due?'check-due':'awaiting-reply',
    text:due?'Google Chat check-back due · contact recorded':
      future?'Google Chat contact recorded · check back '+date:
        'Google Chat contact recorded · awaiting reply',
    draftEligible:false,reason:'You confirmed a Google Chat message was sent. Review the actual conversation before sending another follow-up.'};
  if(record.chatReply)return{kind:'reply-review',text:'Google Chat reply recorded · review next action',
    draftEligible:false,reason:'You manually confirmed a Chat reply. Inspect Google Chat and the live ClickUp task before deciding what changed.'};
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
 function chatHistory(events,person=''){
  const name=String(person||'').trim().toLowerCase();
  return (events||[]).filter(e=>CHAT_TYPES.has(e.eventType)&&
    (!name||e.recipient?.toLowerCase()===name))
    .slice().sort((a,b)=>b.at-a.at||b.id.localeCompare(a.id)).slice(0,100);
 }
 function teamSummary(items,events,today,reviewFor){
  const totals={visible:0,contacted:0,awaiting:0,due:0,replied:0,unrecorded:0,verify:0};
  for(const item of items||[]){
    const key=taskKey(item.key,item.order?.task_id);
    if(!key)continue;
    totals.visible++;
    const record=summary(events,key,item.order?.waiting_on||'');
    if(record.chatLastSent)totals.contacted++;
    if(record.chatPending){
      if(validDate(record.chatReviewOn)&&record.chatReviewOn<=today)totals.due++;
      else totals.awaiting++;
    }else if(record.chatReply)totals.replied++;
    else if(!record.chatLastSent)totals.unrecorded++;
    const date=typeof reviewFor==='function'?reviewFor(item):'';
    if(!followupStatus(record,date,today).draftEligible)totals.verify++;
  }
  return totals;
 }
 function compactTime(event){return event?new Date(event.at).toISOString().replace('T',' ').slice(0,16)+' UTC':'';}
 return{TYPES,CHAT_TYPES,taskKey,urlRx,validDate,normalize,sanitize,summary,followupStatus,
  chatHistory,teamSummary,compactTime};
}));
