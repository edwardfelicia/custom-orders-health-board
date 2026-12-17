/* Read-only browser projection of the two-sync change briefing.
 * This module never caches board data, writes to Firestore or infers completion.
 */
(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.NFChangeBriefView=api;
}(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const keys=new Set(['guild','custom','roadmap','improvements','adhoc']);
 const kinds=new Set(['new-waiting','new-task','handoff','updated','cleared-waiting']);
 const labels={new:'New / newly surfaced',updated:'Important changes',cleared:'Waiting On cleared'};
 const groups={ 'new-waiting':'new','new-task':'new',
   handoff:'updated',updated:'updated','cleared-waiting':'cleared'};
 const label=(kind)=>kinds.has(kind)?groups[kind]:'';
 const validStamp=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
 const clean=(v,n)=>String(v===null||v===undefined?'':v).replace(/[\r\n\t]+/g,' ')
   .replace(/\s+/g,' ').trim().slice(0,n);
 function row(x){
   if(!x||!kinds.has(x.kind)||!keys.has(x.workstream))return null;
   const id=String(x.task_id||'');
   if(!/^[A-Za-z0-9_-]{1,90}$/.test(id)||
      x.key!==x.workstream+':'+id||
      x.url!=='https://app.clickup.com/t/'+id)return null;
   const out={kind:x.kind,group:label(x.kind),key:x.key,
     label:clean(x.label,50),task_id:id,url:x.url,
     name:clean(x.name,125)||'Task '+id,
     health:['red','amber','green','unscored'].includes(x.health)?x.health:'unscored',
     waiting_on:clean(x.waiting_on,80)};
   if(x.kind==='handoff'||x.kind==='cleared-waiting')out.from=clean(x.from,80);
   if(x.kind==='handoff')out.to=clean(x.to,80);
   if(x.kind==='cleared-waiting')out.missing=x.missing===true;
   if(x.kind==='updated')out.fields=(Array.isArray(x.fields)?x.fields:[])
     .filter(f=>['s','d','o','h','n'].includes(f?.field))
     .slice(0,5).map(f=>({field:f.field,
       label:{s:'Status',d:'Due date',o:'Owner',h:'Health',n:'Task name'}[f.field],
       from:clean(f.from,80),to:clean(f.to,80)}));
   return out;
 }
 function project(input){
   const blank={status:'unavailable',before:'',after:'',counts:null,
     groups:{new:[],updated:[],cleared:[]},changedKeys:new Set(),
     omitted:0,note:'Change comparison is not available.'};
   if(input?.version!==1||input?.source!=='successive-readonly-syncs'||
     !['baseline','ready','unavailable'].includes(input.status))return blank;
   const common={...blank,status:input.status,note:clean(input.note,210),
     before:validStamp(input.before)?input.before:'',
     after:validStamp(input.after)?input.after:''};
   if(input.status!=='ready')return common;
   if(!common.before||!common.after||Date.parse(common.after)<=Date.parse(common.before)||
      !input.counts||typeof input.counts!=='object')return blank;
   const names=['new','new_waiting','updated','handoff','cleared','unchanged','monitored'];
   if(names.some(k=>!Number.isSafeInteger(input.counts[k])||
     input.counts[k]<0||input.counts[k]>100000))return blank;
   const result={...common,status:'ready',
     counts:Object.fromEntries(names.map(k=>[k,input.counts[k]])),
     omitted:Number.isSafeInteger(input.omitted)?Math.max(0,input.omitted):0};
   const events=(Array.isArray(input.events)?input.events:[])
     .slice(0,90).map(row).filter(Boolean);
   for(const e of events){
     result.groups[e.group].push(e);
     if(e.kind!=='cleared-waiting')result.changedKeys.add(e.key);
   }
   return result;
 }
 function details(entry){
   switch(entry?.kind){
    case 'new-waiting':return'Newly observed Waiting On: '+entry.waiting_on;
    case 'new-task':return'Newly surfaced red/amber task; verify in ClickUp.';
    case 'handoff':return'Waiting On changed: '+entry.from+' → '+entry.to;
    case 'cleared-waiting':return'No longer explicitly Waiting On: '+entry.from+
      '. This is not proof of completion.';
    case 'updated':return (entry.fields||[]).map(f=>
      f.label+': '+f.from+' → '+f.to).join(' · ');
    default:return'Inspect the live ClickUp task.';
   }
 }
 return{project,details,labels};
}));
