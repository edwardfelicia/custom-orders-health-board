/* Optional, user-permissioned browser-only exception alerts.
 * No emails, Google Chat messages, push subscription, server job, or user
 * activity telemetry. When the dashboard is closed, there is no delivery.
 * Only anonymous counters appear in the OS notification; no task details.
 */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.NFExceptionAlerts=api;
}(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const KEY='nf-exception-alerts-v1';
 function digest(value){
   let h=2166136261;
   for(let i=0;i<value.length;i++){
     h^=value.charCodeAt(i);
     h=Math.imul(h,16777619);
   }
   return(h>>>0).toString(36);
 }
 function create(options={}){
   const storage=options.storage;
   const Notice=options.Notification;
   const getViewer=options.getViewer||(()=> '');
   const hidden=options.isHidden||(()=>false);
   const getWindow=options.getWindow||(()=>null);
   function key(){
     const id=String(getViewer()||'');
     return/^\d{1,30}$/.test(id)?KEY+'-'+digest(id):'';
   }
   function read(){
     const k=key();
     if(!k||!storage)return null;
     try{
       const raw=storage.getItem(k);
       if(!raw)return null;
       const value=JSON.parse(raw);
       if(value?.v!==1||typeof value.enabled!=='boolean')return null;
       return value;
     }catch(e){return null;}
   }
   function put(value){
     const k=key();
     if(!k||!storage)return false;
     try{storage.setItem(k,JSON.stringify(value));return true;}
     catch(e){return false;}
   }
   function permission(){return typeof Notice?.permission==='string'?
     Notice.permission:'unsupported';}
   function enabled(){
     const state=read();
     return Boolean(state?.enabled&&permission()==='granted');
   }
   function status(){
     if(!key())return'unavailable';
     if(permission()==='unsupported')return'unsupported';
     if(permission()==='denied')return'denied';
     return enabled()?'on':'off';
   }
   function hashes(model){
     if(model?.status!=='ready'||!Array.isArray(model.notificationKeys))return[];
     return [...new Set(model.notificationKeys.filter(x=>
       typeof x==='string'&&x.length<=230).map(digest))].slice(0,200);
   }
   function existing(model){
     const state=read(),day=model?.day;
     if(!state||state.day!==day)return[];
     return Array.isArray(state.seen)?
       state.seen.filter(x=>/^[0-9a-z]{1,12}$/.test(x)).slice(-300):[];
   }
   function markSeen(model){
     if(model?.status!=='ready'||!/^\d{4}-\d{2}-\d{2}$/.test(model.day))return false;
     const state=read();
     if(!state)return false;
     const seen=existing(model),latest=hashes(model);
     return put({v:1,enabled:state.enabled,day:model.day,
       seen:[...new Set([...seen,...latest])].slice(-300)});
   }
   function disable(){
     const state=read();
     return put({v:1,enabled:false,day:state?.day||'',seen:state?.seen||[]});
   }
   async function request(model){
     if(!key()||typeof Notice?.requestPermission!=='function')return'unsupported';
     if(permission()==='denied')return'denied';
     let result;
     try{result=await Notice.requestPermission();}catch(e){result='denied';}
     if(result!=='granted')return result||'denied';
     // Granting permission is not consent to alert about existing tasks.
     // Seed the current exceptions so only later NEW ones can notify.
     const current=read();
     const day=model?.day||'',old=current?.day===day?current.seen||[]:[];
     const fresh=hashes(model);
     put({v:1,enabled:true,day,seen:[...new Set([...old,...fresh])].slice(-300)});
     return enabled()?'granted':'unavailable';
   }
   function notify(model){
     if(!enabled()||model?.status!=='ready'||model.canNotify!==true||
        !hidden()||!/^\d{4}-\d{2}-\d{2}$/.test(model.day))return false;
     const prior=new Set(existing(model)),unseen=hashes(model).filter(x=>!prior.has(x));
     if(!unseen.length)return false;
     let notice;
     try{
       notice=new Notice('NF Operations · needs your attention',{
         body:unseen.length+' new exception'+(unseen.length===1?'':'s')+
           '. Open the private dashboard to review.',
         tag:'nf-operations-exceptions',renotify:false,
         silent:true,icon:'./icon-192.png'
       });
       const win=getWindow();
       if(notice&&win&&typeof notice.onclick!=='undefined'){
         notice.onclick=()=>{try{win.focus();}catch(e){}};
       }
     }catch(e){
       return false; // Unsupported platform: no false delivered notification.
     }
     if(!notice)return false;
     const before=read();
     put({v:1,enabled:before.enabled,day:model.day,
       seen:[...new Set([...existing(model),...unseen])].slice(-300)});
     return true;
   }
   return{status,enabled,permission,request,disable,notify,markSeen};
 }
 return{create,digest};
}));
