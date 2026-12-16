/* Copy-only Roadmap Decision Brief viewer. The browser handles no AI API and
 * never sends ClickUp comments or changes task data. */
(function(root){
 'use strict';
 const el=id=>document.getElementById(id);
 let trigger=null,initialized=false;
 function init(){
   if(initialized)return;
   const dialog=el('roadmap-decision-dialog');
   if(!dialog)return;
   initialized=true;
   el('roadmap-decision-close').addEventListener('click',()=>dialog.close());
   dialog.addEventListener('close',()=>{
     if(trigger?.isConnected)trigger.focus({preventScroll:true});
     trigger=null;
   });
   el('roadmap-decision-copy').addEventListener('click',async()=>{
     const text=el('roadmap-decision-text').value;
     try{
       if(!root.isSecureContext||!navigator.clipboard?.writeText)
         throw Error('Clipboard unavailable');
       await navigator.clipboard.writeText(text);
       el('roadmap-decision-status').textContent='Copied. Nothing was sent or edited.';
     }catch(e){
       el('roadmap-decision-status').textContent='Clipboard unavailable. Select the text above and copy manually.';
     }
   });
 }
 function open(title,text,source,button){
   init();
   const dialog=el('roadmap-decision-dialog');
   if(!initialized||!text)return false;
   trigger=button||null;
   el('roadmap-decision-title').textContent=String(title||'Decision brief for Drew');
   el('roadmap-decision-source').textContent=
     'Snapshot last synced: '+String(source||'Not verified')+
     ' · Draft only. Verify the live ClickUp evidence before acting.';
   el('roadmap-decision-text').value=String(text);
   el('roadmap-decision-status').textContent='';
   dialog.showModal();
   return true;
 }
 root.NFRoadmapDecisionUI={open};
}(typeof window!=='undefined'?window:globalThis));
