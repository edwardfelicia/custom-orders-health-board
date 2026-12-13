/* Phase 2: per-Firebase-user browser-local action plans (no ClickUp writes).
 * Only task IDs, chosen owner, ClickUp user ID and date are stored.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.NFActionState=api;}
(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const PREFIX='nf-operations-actions-v1:',KINDS=['custom','guild','roadmap','adhoc','improvements'],MAX=500;
 function validDay(s){
   if(!/^\d{4}-\d{2}-\d{2}$/.test(String(s||'')))return false;
   const [y,m,d]=s.split('-').map(Number);
   if(y<2000||y>2100||m<1||m>12||d<1||d>31)return false;
   const a=new Date(Date.UTC(y,m-1,d));return a.getUTCFullYear()===y&&a.getUTCMonth()===m-1&&a.getUTCDate()===d;
 }
 function key(kind,id){return KINDS.includes(kind)&&/^[A-Za-z0-9_-]{1,90}$/.test(String(id||''))?kind+':'+id:'';}
 function clean(v){
   if(!v||typeof v!=='object')return null;
   const review=validDay(v.review)?v.review:'',owner=['me','other','verify'].includes(v.owner)?v.owner:'';
   return review||owner?{review,owner}:null;
 }
 function initial(){return{personId:'',entries:{}};}
 function load(storage,viewer){
   if(!/^[A-Za-z0-9_-]{1,150}$/.test(String(viewer||'')))return initial();
   try{
     const v=JSON.parse(storage.getItem(PREFIX+viewer)||'{}');if(!v||typeof v!=='object')return initial();
     const entries=Object.fromEntries(Object.entries(v.entries||{}).filter(([k,x])=>
       /^(custom|guild|roadmap|adhoc|improvements):[A-Za-z0-9_-]{1,90}$/.test(k)&&clean(x))
       .slice(-MAX).map(([k,x])=>[k,clean(x)]));
     return{personId:/^\d{1,30}$/.test(String(v.personId||''))?String(v.personId):'',entries};
   }catch(e){return initial();}
 }
 function save(storage,viewer,plan){
   if(!/^[A-Za-z0-9_-]{1,150}$/.test(String(viewer||'')))return false;
   try{storage.setItem(PREFIX+viewer,JSON.stringify(plan));return true;}catch(e){return false;}
 }
 function change(plan,kind,id,patch){
   const k=key(kind,id);if(!k)return plan;
   const old=clean(plan.entries&&plan.entries[k])||{review:'',owner:''},newEntry=clean({...old,...patch});
   const entries={...(plan.entries||{})};if(newEntry)entries[k]=newEntry;else delete entries[k];
   for(const extra of Object.keys(entries).slice(0,Math.max(0,Object.keys(entries).length-MAX)))delete entries[extra];
   return{...plan,entries};
 }
 function withPerson(plan,id){return{...plan,personId:/^\d{1,30}$/.test(String(id||''))?String(id):''};}
 function get(plan,kind,id){return(plan&&plan.entries&&plan.entries[key(kind,id)])||{review:'',owner:''};}
 return{PREFIX,KINDS,validDay,key,load,save,change,withPerson,get,initial};
}));
