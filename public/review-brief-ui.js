/* Read-only Review Brief dialog. Works entirely inside signed-in browser page.
 * No data persistence, AI API, ClickUp writes, or background requests. */
(function(root){
 'use strict';
 let current=null,returnFocus=null,initialized=false;
 const el=id=>document.getElementById(id);
 function render(){
   if(!current)return;
   el('review-brief-title').textContent=current.name;
   el('review-brief-source').textContent='Last source sync: '+(current.syncedAt||'Not verified')+
     ' · Dashboard snapshot only; check live ClickUp for evidence.';
   el('review-brief-quick').setAttribute('aria-pressed',String(current.mode==='quick'));
   el('review-brief-full').setAttribute('aria-pressed',String(current.mode==='full'));
   el('review-brief-mode-note').textContent=current.mode==='quick'?
     'Concise investigation checklist and snapshot context':
     'Complete existing investigation instructions';
   const area=el('review-brief-text');
   area.value=current.mode==='quick'?current.quick:current.full;
   area.scrollTop=0;
   el('review-brief-clickup').href=current.href;
   el('review-brief-copy-status').textContent='';
 }
 function init(){
   if(initialized)return;
   const dialog=el('review-brief-dialog');if(!dialog)return;
   initialized=true;
   for(const kind of ['quick','full'])
     el('review-brief-'+kind).addEventListener('click',()=>{
       if(!current)return;current.mode=kind;render();
     });
   el('review-brief-close').addEventListener('click',()=>dialog.close());
   dialog.addEventListener('close',()=>{
     current=null;
     if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
     returnFocus=null;
   });
   el('review-brief-copy').addEventListener('click',async()=>{
     if(!current)return;
     const copy=current.mode==='quick'?current.quick:current.full;
     try{
       if(!navigator.clipboard||!window.isSecureContext)throw Error('Unavailable');
       await navigator.clipboard.writeText(copy);
       el('review-brief-copy-status').textContent='Copied. No messages or tasks changed.';
     }catch(e){
       el('review-brief-copy-status').textContent=
         'Clipboard unavailable. Select and copy the text shown above manually.';
     }
   });
 }
 function open(details,trigger){
   init();
   if(!initialized||!details||!details.quick||!details.full)return false;
   const id=root.NFReviewBrief?.cleanId(details.task?.task_id);
   if(!id)return false;
   current={name:String(details.task.name||'Untitled task'),mode:'quick',
     quick:String(details.quick),full:String(details.full),
     syncedAt:String(details.syncedAt||''),href:'https://app.clickup.com/t/'+id};
   returnFocus=trigger;
   render();
   el('review-brief-dialog').showModal();
   return true;
 }
 root.NFReviewBriefUI={open};
}(typeof window!=='undefined'?window:globalThis));
