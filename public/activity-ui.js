/* Accessible user-confirmed activity journal, private-cloud saved by board-app.
 * This dialog does not automatically verify, send or change ClickUp.
 */
(function(root){
 'use strict';
 const $=id=>document.getElementById(id);
 const core=()=>root.NFActivityLog;
 let active=null,items=[],saveHandler=null,returnFocus=null,busy=false;
 const types=()=>core()?.TYPES||[];
 function showHistory(){
   const out=$('activity-history');if(!out)return;
   if(!active){out.textContent='';return;}
   const history=items.filter(e=>e.taskKey===active.key).slice(0,35);
   out.replaceChildren();
   if(!history.length){const p=document.createElement('p');p.textContent='No user-recorded evidence for this task yet.';out.appendChild(p);return;}
   const list=document.createElement('ol');
   for(const event of history){
     const li=document.createElement('li'),label=types().find(x=>x.id===event.eventType)?.label||event.eventType;
     const title=document.createElement('strong');
     title.textContent=label+' · '+core().compactTime(event);
     li.appendChild(title);
     if(event.recipient){const who=document.createElement('span');who.textContent=' · Recipient: '+event.recipient;li.appendChild(who);}
     const link=document.createElement('a');link.href=event.sourceUrl;link.target='_blank';link.rel='noopener noreferrer';link.textContent=' Open ClickUp task ↗';
     li.appendChild(link);list.appendChild(li);
   }
   out.appendChild(list);
 }
 function refresh(){
   if(!active)return;
   $('activity-title').textContent=active.title;
   $('activity-origin').textContent='Task '+active.key+' · Snapshot '+(active.syncedAt||'not verified');
   $('activity-open-clickup').href=active.url;
   $('activity-recipient-row').hidden=$('activity-type').value!=='request-assigned';
   $('activity-save').disabled=busy||!active.ready;
   $('activity-status').textContent=active.ready?'Private per-user cloud journal · entries are user-confirmed, not independently verified.':
     'Private cloud not connected. Recording is unavailable; nothing will be saved.';
   showHistory();
 }
 function init(){
   const dlg=$('activity-dialog');if(!dlg||dlg.dataset.wired)return;
   dlg.dataset.wired='1';
   const select=$('activity-type');
   for(const type of types()){const o=document.createElement('option');o.value=type.id;o.textContent=type.label;select.appendChild(o);}
   select.addEventListener('change',refresh);
   $('activity-close').addEventListener('click',()=>dlg.close());
   dlg.addEventListener('close',()=>{
     active=null;busy=false;
     if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
     returnFocus=null;
   });
   $('activity-form').addEventListener('submit',async event=>{
     event.preventDefault();
     if(!active||!active.ready||busy||!saveHandler)return;
     const confirmed=$('activity-confirm').checked;
     if(!confirmed){$('activity-status').textContent='Confirm you personally checked the evidence before recording.';return;}
     const eventType=select.value,recipient=eventType==='request-assigned'?
       $('activity-recipient').value.trim():'';
     if(eventType==='request-assigned'&&!recipient){
       $('activity-status').textContent='Enter the exact verified Assigned Comment recipient.';return;
     }
     busy=true;refresh();$('activity-status').textContent='Saving to the private cloud…';
     try{
       await saveHandler({taskKey:active.key,eventType,sourceUrl:active.url,recipient});
       $('activity-confirm').checked=false;
       $('activity-recipient').value='';
       $('activity-status').textContent='Saved to private cloud. Live ClickUp state must still be independently checked.';
     }catch(error){$('activity-status').textContent='Not saved. '+(error?.message||'Check cloud permissions and retry.');}
     finally{busy=false;$('activity-save').disabled=!active?.ready;}
   });
 }
 function open(config,events,onSave,trigger){
   init();const key=core()?.taskKey(config.kind,config.id);
   if(!key||!/^https:\/\/app\.clickup\.com\/t\/[A-Za-z0-9_-]{1,90}\/?$/.test(config.url||''))return false;
   active={key,url:config.url,title:String(config.title||config.id),syncedAt:config.syncedAt||'',ready:!!config.ready};
   items=events||[];saveHandler=onSave;returnFocus=trigger;
   $('activity-type').value='investigated';$('activity-recipient').value='';
   $('activity-confirm').checked=false;refresh();$('activity-dialog').showModal();return true;
 }
 function update(events,ready){
   items=events||[];
   if(active){active.ready=!!ready;refresh();}
 }
 root.NFActivityUI={open,update};
}(typeof window!=='undefined'?window:globalThis));
