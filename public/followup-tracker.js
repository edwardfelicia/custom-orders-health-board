/* Explicit, human-confirmed Google Chat follow-up journal.
 * No Google Chat integration, no message send, no ClickUp mutations.
 * All cloud writes are performed by the caller after an explicit attestation. */
(function(root,factory){
 const api=factory(root);
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.NFFollowupTracker=api;
}(typeof window!=='undefined'?window:globalThis,function(root){
 'use strict';
 const $=id=>document.getElementById(id);
 const core=()=>root.NFActivityLog;
 const TYPES=['chat-sent','chat-reply-observed','chat-checkback-scheduled'];
 let current=null,returnFocus=null,reopenPanel=false,wired=false;
 const create=(tag,cls,text)=>{
   const node=document.createElement(tag);
   if(cls)node.className=cls;
   if(text!==undefined)node.textContent=text;
   return node;
 };
 function entriesFor(person,items,events){
   const entries=[],seen=new Set();
   for(const item of Array.isArray(items)?items:[]){
     const id=String(item?.order?.task_id||''),key=core()?.taskKey(item?.key,id);
     if(!key||seen.has(key))continue;
     const url='https://app.clickup.com/t/'+id;
     seen.add(key);
     entries.push({key,url,title:String(item.order?.name||'Untitled task').replace(/\s+/g,' '),
       source:String(item.label||'ClickUp')+(item.key==='roadmap'?
         ' · '+String(root.NFTeamFollowups?.productName(item)||'Product not identified'):''),
       current:true});
   }
   for(const e of core()?.chatHistory(events,person)||[]){
     if(seen.has(e.taskKey))continue;
     const [kind,id]=e.taskKey.split(':');
     const key=core().taskKey(kind,id);
     if(!key)continue;
     seen.add(key);
     entries.push({key,url:'https://app.clickup.com/t/'+id,
       title:'Previously recorded task '+id,
       source:'Historical Chat record · not confirmed as currently Waiting On',current:false});
   }
   return entries.slice(0,100);
 }
 function history(){
   return current?core().chatHistory(current.events,current.person):[];
 }
 function recordFor(entry){
   return core().summary(current.events,entry.key,current.person);
 }
 function selectedEntries(){
   return current?current.entries.filter(entry=>current.selected.has(entry.key)):[];
 }
 function renderTasks(){
   if(!current)return;
   const list=$('followup-tracker-items');list.replaceChildren();
   if(!current.entries.length){
     list.appendChild(create('li','followup-tracker-empty',
       'No current or previously recorded tasks for this teammate.'));return;
   }
   const fragment=document.createDocumentFragment();
   for(const entry of current.entries){
     const li=create('li','followup-tracker-item');
     const label=create('label','followup-tracker-task');
     const checkbox=create('input');
     checkbox.type='checkbox';checkbox.value=entry.key;
     checkbox.checked=current.selected.has(entry.key);
     checkbox.setAttribute('aria-label','Select '+entry.title);
     label.appendChild(checkbox);
     label.appendChild(create('strong','',entry.title));
     li.appendChild(label);
     const detail=create('div','followup-tracker-task-context',entry.source);
     li.appendChild(detail);
     const record=recordFor(entry);
     let status='No manually recorded Google Chat send for this teammate';
     if(record.chatPending)status=record.chatReviewOn&&record.chatReviewOn<=current.today?
       'Contact recorded · check-back due':
       'Contact recorded · awaiting reply'+(record.chatReviewOn?' · check back '+record.chatReviewOn:'');
     else if(record.chatReply)status='Chat reply recorded · review next action';
     else if(record.chatLastSent)status='Previous Chat contact recorded';
     li.appendChild(create('div','followup-tracker-task-status',status));
     const link=create('a','followup-tracker-task-link','Open exact ClickUp task ↗');
     link.href=entry.url;link.target='_blank';link.rel='noopener noreferrer';
     li.appendChild(link);fragment.appendChild(li);
   }
   list.appendChild(fragment);
 }
 function renderHistory(){
   if(!current)return;
   const list=$('followup-tracker-history');list.replaceChildren();
   const recent=history();
   $('followup-tracker-history-count').textContent=String(recent.length);
   if(!recent.length){
     list.appendChild(create('li','followup-tracker-empty',
       'No user-confirmed Google Chat history for this person.'));return;
   }
   const titles=new Map(current.entries.map(e=>[e.key,e.title]));
   for(const e of recent.slice(0,40)){
     const li=create('li','followup-tracker-history-row');
     const label=core().TYPES.find(t=>t.id===e.eventType)?.label||e.eventType;
     const name=titles.get(e.taskKey)||'ClickUp task '+e.taskKey.split(':').at(-1);
     li.appendChild(create('strong','',label));
     li.appendChild(create('span','',core().compactTime(e)+' · '+name+
       (e.reviewOn?' · Check back '+e.reviewOn:'')));
     const link=create('a','','View ClickUp task ↗');
     link.href=e.sourceUrl;link.rel='noopener noreferrer';link.target='_blank';
     li.appendChild(link);list.appendChild(li);
   }
 }
 function syncForm(){
   if(!current)return;
   const mode=$('followup-tracker-type').value,
     chosen=selectedEntries(),date=$('followup-tracker-date').value,
     needsDate=mode==='chat-checkback-scheduled';
   const dateRow=$('followup-tracker-date-row');
   dateRow.hidden=mode==='chat-reply-observed';
   const dateField=$('followup-tracker-date');
   dateField.required=needsDate;
   dateField.disabled=mode==='chat-reply-observed';
   const duplicate=mode==='chat-sent'&&chosen.some(entry=>recordFor(entry).chatPending);
   const unscheduled=mode==='chat-checkback-scheduled'&&
     chosen.some(entry=>!recordFor(entry).chatPending);
   const dupRow=$('followup-tracker-duplicate-row');
   dupRow.hidden=!duplicate;
   if(!duplicate)$('followup-tracker-duplicate').checked=false;
   const description=mode==='chat-sent'?
     'I personally sent a Google Chat message to '+current.person+
       ' covering every checked ClickUp task. Copying text alone is NOT sending.':
     mode==='chat-reply-observed'?
     'I personally viewed a real Google Chat reply from '+current.person+
       ' about every checked task. A reply does not prove ClickUp work is finished.':
     'I am deliberately scheduling a private check-back for each checked task. This does not contact anyone.';
   $('followup-tracker-confirm-label').textContent=description;
   const count=chosen.length;
   $('followup-tracker-selected').textContent=count+' selected of '+current.entries.length+
     ' · '+(duplicate?'A previous contact is still awaiting a reply.':
       unscheduled?'A check-back requires a previously recorded, still-pending Chat send.':
         'Verify the real conversation before recording.');
   let note='';
   if(!current.ready)note='Private cloud is not connected. Recording is unavailable; nothing will be saved.';
   else if(duplicate)note='Duplicate-contact warning: one or more selected tasks already have an outstanding Google Chat contact. Confirm this is a genuinely new message before recording another.';
   else if(unscheduled)note='Cannot schedule a Chat check-back without a still-pending manually recorded Chat send. Adjust the selection.';
   else note='These are your own manual evidence records, not independently verified by Google Chat or ClickUp.';
   $('followup-tracker-warning').textContent=note;
   const dateOkay=mode==='chat-reply-observed'||(!date&&!needsDate)||
     (core().validDate(date)&&date>=current.today);
   const ready=Boolean(current.ready&&!current.busy&&count&&dateOkay&&!unscheduled&&
     (!duplicate||$('followup-tracker-duplicate').checked)&&
     $('followup-tracker-confirm').checked);
   $('followup-tracker-save').disabled=!ready;
   $('followup-tracker-save').textContent=current.busy?'Recording…':
     mode==='chat-sent'?'Record sent for '+count:
       mode==='chat-reply-observed'?'Record '+count+' verified '+(count===1?'reply':'replies'):
         'Schedule '+count+' check-back'+(count===1?'':'s');
 }
 function update(events,ready){
   if(!current)return;
   current.events=events||[];
   current.ready=Boolean(ready);
   // Add historical tasks that just received a record, retaining current selection.
   current.entries=entriesFor(current.person,current.visibleItems,current.events);
   renderTasks();renderHistory();syncForm();
 }
 async function save(event){
   event.preventDefault();
   if(!current||current.busy)return;
   syncForm();
   if($('followup-tracker-save').disabled)return;
   const session=current,mode=$('followup-tracker-type').value;
   if(!TYPES.includes(mode))return;
   const items=selectedEntries();
   const reviewOn=mode==='chat-reply-observed'?'':$('followup-tracker-date').value;
   const details={person:session.person,eventType:mode,reviewOn,
     items:items.map(entry=>({key:entry.key,sourceUrl:entry.url}))};
   session.busy=true;syncForm();
   $('followup-tracker-status').textContent='Saving explicit confirmation to the private cloud…';
   try{
     const verified=await session.onSave(details);
     if(current!==session)return;
     if(!Array.isArray(verified)||verified.length!==items.length)
       throw Error('Saved record count could not be verified. Refresh history before retrying.');
     const merged=new Map(session.events.map(event=>[event.id,event]));
     verified.forEach(event=>merged.set(event.id,event));
     session.events=[...merged.values()]
       .sort((a,b)=>b.at-a.at||b.id.localeCompare(a.id)).slice(0,500);
     session.selected.clear();
     $('followup-tracker-confirm').checked=false;
     $('followup-tracker-duplicate').checked=false;
     $('followup-tracker-date').value='';
     $('followup-tracker-status').textContent='Saved '+verified.length+
       ' user-confirmed '+(mode==='chat-sent'?'send':mode==='chat-reply-observed'?'reply':'check-back')+
       ' record'+(verified.length===1?'':'s')+' in your private journal. No chat was sent and ClickUp was not modified.';
     update(session.events,session.ready);
   }catch(error){
     if(current===session)$('followup-tracker-status').textContent=
       'Save could not be confirmed. '+String(error?.message||'Check cloud access.')+
       ' Review history before retrying to avoid duplicate records.';
   }finally{
     session.busy=false;
     if(current===session)syncForm();
   }
 }
 function init(){
   if(wired)return true;
   const dialog=$('followup-tracker-dialog');
   if(!dialog)return false;
   wired=true;
   $('followup-tracker-close').addEventListener('click',()=>dialog.close());
   $('followup-tracker-type').addEventListener('change',()=>{
     if(!current)return;
     $('followup-tracker-confirm').checked=false;
     $('followup-tracker-duplicate').checked=false;
     $('followup-tracker-date').value='';
     syncForm();
   });
   $('followup-tracker-items').addEventListener('change',event=>{
     const checkbox=event.target.closest('input[type="checkbox"]');
     if(!current||!checkbox)return;
     if(checkbox.checked)current.selected.add(checkbox.value);
     else current.selected.delete(checkbox.value);
     $('followup-tracker-confirm').checked=false;
     syncForm();
   });
   for(const id of ['followup-tracker-confirm','followup-tracker-duplicate',
     'followup-tracker-date']){
     $(id).addEventListener('change',syncForm);
     if(id==='followup-tracker-date')$(id).addEventListener('input',syncForm);
   }
   $('followup-tracker-select-all').addEventListener('click',()=>{
     if(!current)return;
     current.selected=new Set(current.entries.map(e=>e.key));
     $('followup-tracker-confirm').checked=false;renderTasks();syncForm();
   });
   $('followup-tracker-select-none').addEventListener('click',()=>{
     if(!current)return;
     current.selected.clear();
     $('followup-tracker-confirm').checked=false;renderTasks();syncForm();
   });
   $('followup-tracker-form').addEventListener('submit',save);
   dialog.addEventListener('close',()=>{
     current=null;
     const panel=$('followup-panel');
     if(reopenPanel&&panel&&!panel.matches(':popover-open')&&panel.showPopover)
       panel.showPopover();
     reopenPanel=false;
     if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
     returnFocus=null;
   });
   return true;
 }
 function open(config,onSave,trigger){
   if(!init()||!config||typeof onSave!=='function')return false;
   const person=root.NFTeamFollowups?.personName(config.person);
   if(!person)return false;
   const dialog=$('followup-tracker-dialog');
   if(dialog.open)return false;
   const events=Array.isArray(config.events)?config.events:[];
   const items=Array.isArray(config.items)?config.items:[];
   const entries=entriesFor(person,items,events);
   if(!entries.length)return false;
   const preset=new Set(Array.isArray(config.preselectedKeys)?config.preselectedKeys:[]);
   current={person,visibleItems:items,entries,events,ready:!!config.ready,
     today:core().validDate(config.today)?config.today:new Date().toISOString().slice(0,10),
     selected:new Set(entries.filter(e=>preset.has(e.key)).map(e=>e.key)),
     onSave,busy:false};
   returnFocus=trigger||null;
   $('followup-tracker-title').textContent='Chat follow-ups · '+person;
   $('followup-tracker-source').textContent='ClickUp source sync: '+
     String(config.syncedAt||'not verified')+
     ' · Private, per-user manual journal. Records are not proof of actual Google Chat delivery.';
   $('followup-tracker-type').value=TYPES.includes(config.mode)?config.mode:'chat-sent';
   $('followup-tracker-date').value='';
   $('followup-tracker-date').min=current.today;
   $('followup-tracker-confirm').checked=false;
   $('followup-tracker-duplicate').checked=false;
   $('followup-tracker-status').textContent='';
   renderTasks();renderHistory();syncForm();
   const panel=$('followup-panel');
   reopenPanel=Boolean(panel?.matches(':popover-open'));
   if(reopenPanel)panel.hidePopover();
   try{dialog.showModal();return true;}
   catch(error){
     current=null;
     if(reopenPanel&&panel?.showPopover)panel.showPopover();
     reopenPanel=false;
     return false;
   }
 }
 return{open,update};
}));
