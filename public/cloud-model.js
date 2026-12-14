/* Pure migration and sanitization helpers. Cloud is the canonical state.
 * Preserve pre-existing browser data once, without overwriting existing cloud fields.
 */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.NFCloudModel=api;
}(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const scopes=['custom','guild','roadmap','improvements','adhoc'];
 function actionEntry(v){
   if(!v||typeof v!=='object')return null;
   const owner=['me','other','verify'].includes(v.owner)?v.owner:'';
   const review=/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v.review||'')?v.review:'';
   return owner||review?{owner,review}:null;
 }
 function actionPlan(prefs,docs){
   const entries={};
   for(const [id,data] of Object.entries(docs||{})){
     if(!/^(custom|guild|roadmap|improvements|adhoc):[A-Za-z0-9_-]{1,90}$/.test(id))continue;
     const entry=actionEntry(data);if(entry)entries[id]=entry;
   }
   const person=String(prefs&&prefs.clickUpUserId||'');
   return {personId:/^\d{1,30}$/.test(person)?person:'',entries};
 }
 function reviews(docs){
   const result={};
   for(const [id,v] of Object.entries(docs||{})){
     if(!/^(custom|mold|roadmap|improvements|adhoc):[A-Za-z0-9_-]{1,90}$/.test(id))continue;
     if(!v||typeof v.hiddenSync!=='string'||typeof v.returnedSync!=='string')continue;
     result[id]={hiddenSync:v.hiddenSync,returnedSync:v.returnedSync,
     ...(typeof v.hiddenUntil==='string'?{hiddenUntil:v.hiddenUntil}:{})};
   }
   return result;
 }
 function migration(cloud,local,reviewed,extra={}){
   if(cloud&&cloud.prefs&&cloud.prefs.legacyMigrated)return {actions:[],reviews:[],prefs:null};
   const presentActions=cloud&&cloud.actions||{},presentReviews=cloud&&cloud.reviews||{},
     presentPrefs=cloud&&cloud.prefs||{};
   const actions=[],reviewsToWrite=[],prefs={};
   for(const [id,v] of Object.entries(local&&local.entries||{})){
     if(Object.prototype.hasOwnProperty.call(presentActions,id))continue;
     const data=actionEntry(v);if(!data)continue;
     const split=id.indexOf(':'),kind=id.slice(0,split),task=id.slice(split+1);
     if(!scopes.includes(kind)||!/^[A-Za-z0-9_-]{1,90}$/.test(task))continue;
     actions.push({kind,task,value:data});
   }
   for(const [id,v] of Object.entries(reviewed||{})){
     if(Object.prototype.hasOwnProperty.call(presentReviews,id))continue;
     if(!/^(custom|mold|roadmap|improvements|adhoc):[A-Za-z0-9_-]{1,90}$/.test(id))continue;
     if(!v||typeof v.hiddenSync!=='string'||typeof v.returnedSync!=='string')continue;
     reviewsToWrite.push({kind:id.slice(0,id.indexOf(':')),task:id.slice(id.indexOf(':')+1),
       value:{hiddenSync:v.hiddenSync,returnedSync:v.returnedSync,
         ...(typeof v.hiddenUntil==='string'?{hiddenUntil:v.hiddenUntil}:{})}});
   }
   const person=String(local&&local.personId||'');
   if(!('clickUpUserId' in presentPrefs)&&/^\d{1,30}$/.test(person))prefs.clickUpUserId=person;
   for(const [name,value,valid] of [
     ['theme',extra.theme,['light','dark','system']],
     ['workspace',extra.workspace,['overview',...scopes]]
   ])if(!Object.prototype.hasOwnProperty.call(presentPrefs,name)&&valid.includes(value))
       prefs[name]=value;
   return {actions,reviews:reviewsToWrite,
     prefs:actions.length||reviewsToWrite.length||Object.keys(prefs).length?prefs:null};
 }
 return{actionEntry,actionPlan,reviews,migration};
}));
