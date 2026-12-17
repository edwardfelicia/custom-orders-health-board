/* Zero-entry ET daily operations digest built from existing private read-only data.
 * No API calls, scheduled writes, message sends, inferred Google Chat activity,
 * or account activity tracking. Source uncertainty is always explicit.
 */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.NFDailyBrief=api;
}(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const keyRx=/^(custom|guild|roadmap|improvements|adhoc):[A-Za-z0-9_-]{1,90}$/;
 const dayRx=/^\d{4}-\d{2}-\d{2}$/;
 const allowedKinds=new Set(['checkback','reply','new-waiting','handoff','new-risk','changed','critical']);
 const healthRank={red:0,amber:1,unscored:2,green:3};
 const groups=['guild','custom','roadmap','improvements','adhoc'];
 function validDay(value){
   if(typeof value!=='string'||!dayRx.test(value))return false;
   const ms=Date.parse(value+'T00:00:00Z');
   return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value;
 }
 function canonicalUrl(key){
   if(!keyRx.test(String(key||'')))return'';
   return'https://app.clickup.com/t/'+String(key).split(':')[1];
 }
 function clean(value,max=120){
   return String(value??'').replace(/[\r\n\t]+/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
 }
 function sourceComplete(board){
   const meta=board?.meta,idx=board?.followup_index;
   if(idx?.source!=='explicit-waiting-on'||idx.scanned_sources!==5||
     !Array.isArray(idx.items)||!meta?.last_sync)return false;
   return groups.every(k=>meta.source_sync?.some(x=>x.key===k&&
     x.last_success===meta.last_sync&&Number.isInteger(x.tasks_read)));
 }
 function candidate(options){
   const key=String(options.key||''),url=canonicalUrl(key);
   if(!url||options.url!==url)return null;
   const kind=options.kind;
   if(!allowedKinds.has(kind))return null;
   const priority=Number(options.priority);
   if(!Number.isFinite(priority))return null;
   return{kind,key,url,title:clean(options.title)||'ClickUp task',
     person:clean(options.person,80),workstream:clean(options.workstream,60),
     reason:clean(options.reason,260),health:healthRank[options.health]===undefined?
       'unscored':options.health,priority,
     exception:options.exception===true,canCopy:options.canCopy===true};
 }
 // Source-bounded next-step language. Neither an assignee nor a Waiting On
 // name proves that this user owes a decision, a message was sent, or work is done.
 // Never infer approval ownership from a task title or a red health indicator.
 function nextAction(entry){
   const person=clean(entry.person,80);
   const identified=person&&!/^(nobody|none|unknown|unassigned|n\/a)$/i.test(person);
   const external=/^(customer|client|supplier|factory|vendor)$/i.test(person);
   if(entry.kind==='checkback')return{
     lane:'your-check',label:'Your check-back',
     next:'Check the actual conversation for a reply before considering another follow-up.',
     basis:'User-recorded due check-back; delivery and reply are not provider-verified.'};
   if(entry.kind==='reply')return{
     lane:'your-check',label:'Your review',
     next:'Read the confirmed reply and task state; decide the next step after verification.',
     basis:'User-confirmed reply, not independently read from Google Chat.'};
   if(entry.kind==='new-waiting'||entry.kind==='handoff')return{
     lane:identified?(external?'external':'teammate'):'verify',
     label:identified?(external?'Waiting on external party':'Waiting on teammate'):'Verify next owner',
     next:identified?'Verify the live Waiting On field and previous outreach before contacting '+person+'.':
       'Verify the current Waiting On owner and the unresolved request.',
     basis:identified?'Explicit Waiting On in the latest ClickUp change. No contact inferred.':
       'The source does not identify a trustworthy Waiting On person.'};
   if(entry.kind==='critical'&&identified)return{
     lane:external?'external':'teammate',
     label:external?'Waiting on external party · verify':'Waiting on teammate · verify',
     next:'Check the live red alert and any previous request to '+person+'; do not assume it can safely wait.',
     basis:'Existing red alert with a named Waiting On value; not a new event.'};
   if(entry.kind==='critical')return{
     lane:'verify',label:'Verify next owner',
     next:'Inspect the unresolved red alert and identify its actual next-action owner.',
     basis:'Existing red health is not proof of a personal decision or an outstanding message.'};
   return{
     lane:'verify',label:'Verify next owner',
     next:'Inspect the latest ClickUp change, open request and responsible person before deciding who acts.',
     basis:'A source change alone does not establish decision ownership or task completion.'};
 }
 function build(input){
   const today=input?.todayET||'';
   const board=input?.board,changed=input?.changes;
   const base={source:'existing-private-clickup-snapshot',day:today,
     syncedAt:board?.meta?.last_sync||'',status:'unavailable',
     note:'Awaiting an authorized, complete read-only ClickUp snapshot.',
     changesVerified:false,privateReady:input?.privateReady===true,
     counts:{new:0,updated:0,cleared:0,due:0,replies:0,critical:0},
     priorities:[],exceptions:[],notificationKeys:[],teammates:[],quiet:false,
     canNotify:false};
   if(!validDay(today)||!base.syncedAt||
     !Number.isFinite(Date.parse(base.syncedAt)))return base;
   const sourceOk=sourceComplete(board);
   const now=Number.isFinite(input.nowMs)?input.nowMs:Date.now();
   const age=now-Date.parse(base.syncedAt);
   const stale=board?.meta?.stale===true||board?.meta?.latest_result==='error'||
     age>3*3600000||age< -10*60000;
   if(!sourceOk||stale){
     return{...base,status:stale?'stale':'partial',
       note:stale?'ClickUp snapshot is stale or its latest update failed. New alerts are paused.':
         'Some ClickUp workstreams are unavailable. No all-clear or outbound alert is inferred.'};
   }
   const changesVerified=changed?.status==='ready'&&
     changed.after===base.syncedAt&&changed.counts&&changed.groups;
   const all=new Map(),signal=new Map(),people=new Map();
   const add=data=>{
     const entry=candidate(data);if(!entry)return;
     const old=all.get(entry.key);
     if(!old||entry.priority<old.priority)all.set(entry.key,entry);
     if(entry.exception){
       const existing=signal.get(entry.key);
       if(!existing||entry.priority<existing.priority)signal.set(entry.key,entry);
     }
   };
   const plan=input?.followupPlan;
   if(input?.privateReady===true&&plan?.sourceReady&&plan.evidenceReady&&plan.unavailable===0){
     for(const group of plan.people||[]){
       const ready=new Set((group.ready||[]).map(e=>
         String(e.item?.key||'')+':'+String(e.item?.order?.task_id||'')));
       if(group.ready?.length)people.set(group.person,{
         person:group.person,ready:group.ready.length});
       for(const e of group.checkDue||[]){
         const item=e.item,who=group.person;
         const key=String(item.key)+':'+String(item.order?.task_id);
         add({key,url:item.order?.url,kind:'checkback',title:item.order?.name,
           person:who,workstream:item.label,health:item.health,priority:0,
           reason:'Recorded contact has a check-back due. Check the real conversation first.',
           exception:true,canCopy:false});
       }
       for(const e of group.replyReview||[]){
         const item=e.item,key=String(item.key)+':'+String(item.order?.task_id);
         add({key,url:item.order?.url,kind:'reply',title:item.order?.name,
           person:group.person,workstream:item.label,health:item.health,priority:1,
           reason:'User-confirmed reply needs the next action reviewed in live ClickUp.',
           exception:true,canCopy:false});
       }
       // Never infer a sent Chat message from a copy action or an empty journal.
       // Ready draft availability is shown as an option, NOT an automatic send.
       for(const e of group.ready||[]){
         const item=e.item,key=String(item.key)+':'+String(item.order?.task_id);
         if(ready.has(key)&&changesVerified&&changed.changedKeys?.has(key)){
           add({key,url:item.order?.url,kind:'new-waiting',title:item.order?.name,
             person:group.person,workstream:item.label,health:item.health,
             priority:3,reason:'Waiting On changed in the latest ClickUp sync; prior Chat contact is not independently known.',
             exception:true,canCopy:true});
         }
       }
     }
   }
   if(changesVerified){
     const merged=[...(changed.groups.new||[]),...(changed.groups.updated||[])];
     for(const ev of merged){
       const key=ev.key,k=ev.kind;
       if(!canonicalUrl(key)||ev.url!==canonicalUrl(key))continue;
       if(!['new-waiting','handoff','new-task','updated'].includes(k))continue;
       const fields=Array.isArray(ev.fields)?ev.fields:[];
       const meaningful=k!=='updated'||fields.some(f=>
         ['s','d','o','h'].includes(f.field));
       if(!meaningful)continue;
       const alertKind=k==='new-task'?'new-risk':k==='updated'?'changed':k;
       const rank=k==='new-waiting'?3:k==='handoff'?2:
         k==='new-task'&&ev.health==='red'?2:k==='new-task'?4:4;
       add({key,url:ev.url,kind:alertKind,title:ev.name,person:ev.waiting_on,
         workstream:ev.label,health:ev.health,priority:rank,
         reason:k==='new-waiting'?'New explicit Waiting On in ClickUp. Verify previous outreach.':
           k==='handoff'?'Waiting On reassigned. Check the live task before contacting the new person.':
           k==='new-task'?'New red/amber task observed. Inspect the live source.':
           'A meaningful ClickUp field changed. Review the live task.',
         exception:true,canCopy:Boolean(input?.privateReady&&plan?.sourceReady&&
           plan?.evidenceReady&&plan.unavailable===0&&plan?.people?.some(g=>
           g.person.toLowerCase()===String(ev.waiting_on||'').toLowerCase()&&
           g.ready?.some(e=>e.item?.key+':'+e.item?.order?.task_id===key&&
             e.item?.order?.url===canonicalUrl(key))))});
     }
   }
   for(const raw of Array.isArray(input?.portfolioPriorities)?input.portfolioPriorities:[]){
     if(raw?.reviewed||raw.health!=='red')continue;
     const key=String(raw.key||'')+':'+String(raw.order?.task_id||'');
     add({key,url:raw.order?.url,kind:'critical',
       title:raw.order?.name,person:raw.order?.waiting_on,
       workstream:raw.label,health:'red',priority:7,exception:false,
       reason:'Existing red alert. Verify the live ClickUp checkpoint and next step.'});
   }
   const order=(a,b)=>a.priority-b.priority||
     (healthRank[a.health]??8)-(healthRank[b.health]??8)||
     a.title.localeCompare(b.title)||a.key.localeCompare(b.key);
   const exceptions=[...signal.values()].sort(order);
   const priorities=[...all.values()].sort(order).slice(0,3).map(entry=>({
     ...entry,nextAction:nextAction(entry)
   }));
   const counts={new:changesVerified?changed.counts.new:0,
     updated:changesVerified?changed.counts.updated:0,
     cleared:changesVerified?changed.counts.cleared:0,
     due:exceptions.filter(x=>x.kind==='checkback').length,
     replies:exceptions.filter(x=>x.kind==='reply').length,
     critical:priorities.filter(x=>x.kind==='critical').length};
   return{...base,status:'ready',changesVerified:Boolean(changesVerified),
     counts,priorities,exceptions,notificationKeys:exceptions.map(x=>x.kind+':'+x.key),
     teammates:[...people.values()],quiet:exceptions.length===0,
     canNotify:exceptions.length>0,
     note:changesVerified?'Based on two verified ClickUp syncs and optional user-confirmed contact history.':
       'Change comparison is building. Existing critical warnings remain visible; no new-change or all-clear claim.'};
 }
 function summary(model){
   if(model?.status!=='ready')return model?.note||
     'Not enough verified source information.';
   if(model.exceptions.length===0)return model.changesVerified?
     'No newly verified exceptions. Unchanged tasks remain in their workstream views.':
     'No verified new exceptions yet. Comparing successful ClickUp syncs.';
   return model.exceptions.length+' items may need attention: '+
     model.counts.due+' check-backs due, '+model.counts.replies+
     ' recorded replies, '+(model.exceptions.length-model.counts.due-model.counts.replies)+
     ' ClickUp changes.';
 }
 return{build,summary,canonicalUrl,sourceComplete,nextAction};
}));
