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
 // Operational review dates are Eastern calendar dates. The review plan
 // stores a date only, not a fabricated time of day or a Manila offset.
 const etFormatter=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',
   year:'numeric',month:'2-digit',day:'2-digit'});
 function easternWorkdayDate(ms=Date.now()){
   if(!Number.isFinite(ms))throw Error('Invalid current timestamp');
   const parts=etFormatter.formatToParts(new Date(ms));
   const get=k=>parts.find(p=>p.type===k).value;
   return get('year')+'-'+get('month')+'-'+get('day');
 }
 function dayAfter(day,days){
   if(!validDay(day)||!Number.isInteger(days))return'';
   const d=new Date(day+'T00:00:00Z');
   d.setUTCDate(d.getUTCDate()+days);
   return d.toISOString().slice(0,10);
 }
 function monthAfter(day){
   if(!validDay(day))return'';
   const [y,m,d]=day.split('-').map(Number);
   const last=new Date(Date.UTC(y,m+1,0)).getUTCDate();
   return new Date(Date.UTC(y,m,Math.min(d,last))).toISOString().slice(0,10);
 }
 // Presets add Eastern calendar dates. Months clamp to the last valid date.
 function reviewChoiceDate(choice,ms=Date.now()){
   const base=easternWorkdayDate(ms);
   if(choice==='month1')return monthAfter(base);
   const offsets={tomorrow:1,days2:2,days3:3,week1:7,week2:14};
   return Object.prototype.hasOwnProperty.call(offsets,choice)?
     dayAfter(base,offsets[choice]):'';
 }
 return{PREFIX,KINDS,validDay,key,load,save,change,withPerson,get,initial,
   easternWorkdayDate,reviewChoiceDate,dayAfter,monthAfter};
}));
