/* Phase 4 Gmail thread mapping. No message content is stored or mailed.
 * Explicit user save persists only verified per-task pointers to private cloud.
 * Mailbox metadata is paused; linked threads open directly in Gmail.
 */
(function(root){
 'use strict';
 const core=root.NFGmailCore;
 if(!core)return;
 const state={orders:[],links:{},viewer:'',off:null,
   starting:false,ready:false,filter:'all',importRecords:[],importBusy:false};
 const byId=id=>document.getElementById(id);
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>
   ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const label={review:'Needs review',reply:'Reply needed (user-set)',
   waiting:'Waiting on someone else (user-set)',reference:'Informational'};
 const category={client:'Client',billing:'Billing',artwork:'Artwork',
   shipping:'Shipping',other:'Other'};
 function status(message,type='info'){
   const node=byId('gmail-status');
   if(node){node.textContent=message;node.dataset.status=type;}
 }
 function viewer(){
   const b=root.boardBridge;
   return b&&typeof b.getViewerId==='function'?String(b.getViewerId()||''):'';
 }
 function viewerEmail(){
   const b=root.boardBridge;
   return b&&typeof b.getViewerEmail==='function'?String(b.getViewerEmail()||''):'';
 }
 function showOrders(){
   const select=byId('gmail-task'),previous=select.value;
   const query=byId('gmail-task-search').value.trim().toLowerCase();
   const list=state.orders.filter(t=>
     !query||(t.name+' '+t.task_id+' '+(t.company||t.customer_name||'')).toLowerCase().includes(query));
   select.innerHTML='<option value="">Select verified ClickUp task</option>'+
     list.map(t=>'<option value="'+esc(t.task_id)+'">'+esc(t.name)+'</option>').join('');
   if(list.some(t=>t.task_id===previous))select.value=previous;
 }
 function orders(items){
   const unique=new Map();
   for(const task of Array.isArray(items)?items:[]){
     if(task&&/^[A-Za-z0-9_-]{1,90}$/.test(String(task.task_id||'')))
       unique.set(String(task.task_id),task);
   }
   state.orders=[...unique.values()].sort((a,b)=>a.name.localeCompare(b.name));
   if(state.ready){showOrders();render();}
 }
 function linkCard(doc){
   const key=core.threadKey(doc),task=state.orders.find(o=>o.task_id===doc.taskId);
   const orderName=task?.name||'ClickUp task '+doc.taskId;
   const taskLink=/^https:\/\/app\.clickup\.com\//.test(task?.url||'')?task.url:
     'https://app.clickup.com/t/'+encodeURIComponent(doc.taskId);
   const gmailUrl=viewerEmail()?
     'https://mail.google.com/mail/u/'+encodeURIComponent(viewerEmail())+'/#all/'+doc.threadId:
     doc.url;
   return '<article class="gmail-link-card" data-gmail-key="'+esc(key)+'">'+
     '<div><strong><a href="'+esc(taskLink)+'" target="_blank" rel="noopener noreferrer">'+
       esc(orderName)+'</a></strong>'+
     '<div class="gmail-card-sub">'+esc(category[doc.category])+
       ' · Linked manually; review in Gmail before taking action</div></div>'+
     '<div class="gmail-card-actions">'+
       '<label>Action <select data-gmail-action="'+esc(key)+'" aria-label="Gmail action classification for '+esc(orderName)+'">'+
         core.ACTIONS.map(x=>'<option value="'+esc(x)+'"'+
           (doc.action===x?' selected':'')+'>'+esc(label[x])+'</option>').join('')+'</select></label>'+
       '<a class="overview-open" href="'+esc(gmailUrl)+'" target="_blank" rel="noopener noreferrer">Open Gmail ↗</a>'+
       '<button type="button" class="gmail-unlink" data-gmail-remove="'+esc(key)+'">Unlink</button>'+
     '</div></article>';
 }
 function render(){
   const all=Object.values(state.links).filter(core.validRecord);
   const query=byId('gmail-filter-search').value.trim().toLowerCase();
   const filtered=all.filter(x=>{
     if(state.filter!=='all'&&x.action!==state.filter)return false;
     const task=state.orders.find(t=>t.task_id===x.taskId);
     return !query||String(task?.name||x.taskId).toLowerCase().includes(query)||
       x.threadId.toLowerCase().includes(query)||String(task?.company||'').toLowerCase().includes(query);
   }).sort((a,b)=>a.taskId.localeCompare(b.taskId)||a.threadId.localeCompare(b.threadId));
   byId('gmail-links-count').textContent=String(all.length);
   byId('gmail-links-list').innerHTML=filtered.length?filtered.map(linkCard).join(''):
     '<p class="gmail-empty">'+(all.length?'No links match the current filter.':
       'No verified thread links saved. Select a ClickUp order and paste its Gmail thread URL.')+'</p>';

 }
 async function subscribe(){
   const b=root.boardBridge,id=viewer();
   if(!id||!b?.subscribeGmailLinks){
     if(!id)status('Sign in to the approved company account to save thread links.','pending');
     return;
   }
   if(state.viewer===id&&(state.ready||state.starting))return;
   state.viewer=id;state.starting=true;state.ready=false;
   if(state.off){state.off();state.off=null;}
   status('Loading private Gmail thread links…','pending');
   try{
     state.off=b.subscribeGmailLinks((docs,fromCache)=>{
       state.links=docs||{};state.ready=true;state.starting=false;render();
       status(fromCache?'Cached links, waiting for cloud confirmation.':
         'Private Gmail thread links synced to your account.',fromCache?'pending':'ok');
     },error=>{
       state.starting=false;state.ready=false;
       status('Gmail link sync failed: '+String(error?.code||error?.message||'Unknown error'),'error');
     });
   }catch(error){
     state.starting=false;state.ready=false;
     status('Could not load Gmail thread links: '+String(error?.message||error),'error');
   }
 }
 async function save(event){
   event.preventDefault();
   if(!viewer()){status('Sign in before linking Gmail threads.','error');return;}
   const taskId=byId('gmail-task').value;
   if(!state.orders.some(o=>o.task_id===taskId)){
     status('Select an existing ClickUp task.','error');return;
   }
   try{
     const record=core.normalize({
       taskId,value:byId('gmail-thread').value,
       category:byId('gmail-category').value,action:byId('gmail-action').value
     },viewerEmail());
     status('Saving verified thread pointer…','pending');
     await root.boardBridge.saveGmailLink(record);
     byId('gmail-thread').value='';
     status('Thread pointer saved to your private cloud. Gmail content was not copied.','ok');
   }catch(error){status('Could not save: '+String(error?.message||error),'error');}
 }
 async function changeAction(key,action){
   const doc=state.links[key];
   if(!core.validRecord(doc)||!core.ACTIONS.includes(action))return;
   try{
     await root.boardBridge.saveGmailLink({...doc,action});
     status('Manual action classification saved. It does not change ClickUp.','ok');
   }catch(error){status('Could not save action: '+String(error?.message||error),'error');render();}
 }
 async function remove(key){
   const doc=state.links[key];
   if(!core.validRecord(doc))return;
   if(!root.confirm('Unlink this Gmail thread from the ClickUp task? The email stays in Gmail.'))return;
   try{
     await root.boardBridge.deleteGmailLink(doc.taskId,doc.threadId);
     status('Thread link removed from your dashboard. Gmail was not modified.','ok');
   }catch(error){status('Could not unlink: '+String(error?.message||error),'error');}
 }
 async function previewImport(event){
   state.importRecords=[];
   const button=byId('gmail-import-apply'),file=event.target.files?.[0];
   button.disabled=true;
   const output=byId('gmail-import-preview');
   if(!file){output.textContent='Choose a verified CSV export.';return;}
   if(file.size>65536){output.textContent='CSV too large (maximum 64 KB).';return;}
   if(!viewer()||!state.ready||!state.orders.length){
     output.textContent='Sign in and load the latest ClickUp board first.';return;
   }
   try{
     const result=core.importCsv(await file.text(),viewerEmail(),
       state.orders.map(task=>task.task_id),Object.keys(state.links));
     state.importRecords=result.records;
     output.textContent=result.records.length+' new links ready, '+
       result.duplicates+' duplicate/already saved, '+result.rejected.length+
       ' rejected. '+(result.rejected.length?'Exceptions: '+
       result.rejected.slice(0,3).join('; ')+'. ':'')+'Nothing has been saved yet.';
     button.disabled=!result.records.length;
   }catch(error){output.textContent='Invalid CSV: '+String(error.message||error);}
 }
 async function importVerified(){
   if(state.importBusy||!state.ready||!viewer()||!state.importRecords.length)return;
   state.importBusy=true;
   byId('gmail-import-apply').disabled=true;
   const items=state.importRecords.slice(),output=byId('gmail-import-preview');
   let saved=0,skipped=0,failed=0;
   for(const record of items){
     if(state.links[core.threadKey(record)]){skipped++;continue;}
     try{await root.boardBridge.saveGmailLink(record);saved++;}
     catch(error){failed++;}
     output.textContent='Importing: '+saved+' saved, '+skipped+
       ' already linked, '+failed+' failed of '+items.length+'.';
   }
   state.importBusy=false;state.importRecords=[];
   byId('gmail-import-file').value='';
   output.textContent='Import finished: '+saved+' saved, '+skipped+
     ' previously linked, '+failed+' failed. Existing annotations were not overwritten.';
   status(failed?'Some Gmail links could not be saved. Check the import summary.':
     'Gmail links saved privately. No email was read or sent.',failed?'error':'ok');
 }
 function boot(){
   if(!byId('gmail-links-list'))return;
   byId('gmail-add-form').addEventListener('submit',save);
   byId('gmail-import-file').addEventListener('change',previewImport);
   byId('gmail-import-apply').addEventListener('click',importVerified);
   byId('gmail-task-search').addEventListener('input',showOrders);
   byId('gmail-filter-search').addEventListener('input',render);
   byId('gmail-action-filter').addEventListener('change',event=>{
     state.filter=event.target.value;render();
   });
   byId('gmail-links-list').addEventListener('change',event=>{
     const ctrl=event.target.closest('[data-gmail-action]');
     if(ctrl)changeAction(ctrl.dataset.gmailAction,ctrl.value);
   });
   byId('gmail-links-list').addEventListener('click',event=>{
     const removeButton=event.target.closest('[data-gmail-remove]');
     if(removeButton)remove(removeButton.dataset.gmailRemove);
   });
   root.addEventListener('board-auth-ready',subscribe);
   subscribe();
   showOrders();render();
 }
 root.NFGmailMap={setOrders:orders,render};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);
 else boot();
}(typeof window!=='undefined'?window:globalThis));
