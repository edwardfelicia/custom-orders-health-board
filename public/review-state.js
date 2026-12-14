/* Reviewed action suppression expires at the next 06:00 Asia/Manila
 * workday boundary, not at midnight or when a new ClickUp sync arrives.
 * Health scores never change. Previous hiddenSync-only entries remain
 * backward-compatible until they naturally expire on the next snapshot.
 */
(function (root, factory) {
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFReviewState=api;
}(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const STORAGE_KEY='nf-operations-reviewed-v1',LIMIT=500,OFFSET=8*3600000,DAY=86400000;
  const SCOPES=['custom','mold','roadmap','adhoc','improvements'];
  function scope_(w){return SCOPES.includes(w)?w:'custom';}
  function key(w,id){return scope_(w)+':'+String(id);}
  function nextSixAM(ms=Date.now()){
    if(!Number.isFinite(ms))throw Error('Invalid clock');
    const m=new Date(ms+OFFSET),cutoff=Date.UTC(m.getUTCFullYear(),m.getUTCMonth(),m.getUTCDate(),-2);
    return new Date(ms<cutoff?cutoff:cutoff+DAY).toISOString();
  }
  function workdayKey(ms=Date.now()){
    if(!Number.isFinite(ms))throw Error('Invalid clock');
    const m=new Date(ms+OFFSET);
    if(m.getUTCHours()<6)m.setUTCDate(m.getUTCDate()-1);
    return m.toISOString().slice(0,10);
  }
  function validUntil(e){
    return e&&typeof e.hiddenUntil==='string'&&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(e.hiddenUntil)&&
      Number.isFinite(Date.parse(e.hiddenUntil));
  }
  function validEntry(e){
    return e&&typeof e==='object'&&typeof e.hiddenSync==='string'&&
      typeof e.returnedSync==='string'&&
      (e.hiddenUntil===undefined||e.hiddenUntil===''||validUntil(e));
  }
  function load(storage){
    try{
      const v=JSON.parse(storage.getItem(STORAGE_KEY)||'{}');
      if(!v||typeof v!=='object'||Array.isArray(v))return{};
      return Object.fromEntries(Object.entries(v).filter(([k,x])=>
        /^(custom|mold|roadmap|adhoc|improvements):[A-Za-z0-9_-]{1,90}$/.test(k)&&validEntry(x)).slice(-LIMIT));
    }catch(_){return{};}
  }
  function save(storage,records){
    try{storage.setItem(STORAGE_KEY,JSON.stringify(records));return true;}
    catch(_){return false;}
  }
  function isHidden(records,workspace,id,sync,ms=Date.now()){
    const e=records[key(workspace,id)];
    // For the new schema, expiry always overrides the legacy sync reference.
    if(validUntil(e))return Date.parse(e.hiddenUntil)>ms;
    return Boolean(sync&&e&&e.hiddenSync===sync);
  }
  function isReturned(records,workspace,id,sync,ms=Date.now()){
    const e=records[key(workspace,id)];
    return Boolean(sync&&e&&e.returnedSync===sync&&
      !isHidden(records,workspace,id,sync,ms));
  }
  function mark(records,workspace,id,sync,ms=Date.now()){
    if(!sync)return records;
    return {...records,[key(workspace,id)]:{
      hiddenSync:sync,returnedSync:'',hiddenUntil:nextSixAM(ms)
    }};
  }
  function restore(records,workspace,sync,ms=Date.now()){
    const prefix=scope_(workspace)+':';
    return Object.fromEntries(Object.entries(records).filter(([k])=>
      !(k.startsWith(prefix)&&isHidden(records,workspace,k.slice(prefix.length),sync,ms))));
  }
  function countHidden(records,workspace,sync,ms=Date.now()){
    const prefix=scope_(workspace)+':';
    return Object.keys(records).filter(k=>k.startsWith(prefix)&&
      isHidden(records,workspace,k.slice(prefix.length),sync,ms)).length;
  }
  function reconcile(records,sync,flaggedKeys,ms=Date.now()){
    if(!sync)return{};
    const keys=new Set(flaggedKeys),timestamp=Date.parse(sync),out={};
    for(const [k,e] of Object.entries(records)){
      if(!keys.has(k)||!validEntry(e))continue;
      if(validUntil(e)){
        // A 30-minute sync never unhides a task before its next 06:00 cutoff.
        if(Date.parse(e.hiddenUntil)>ms){out[k]=e;continue;}
        if(e.returnedSync===sync){out[k]=e;continue;}
        if(!e.returnedSync)out[k]={hiddenSync:'',returnedSync:sync,hiddenUntil:''};
        continue;
      }
      if(e.hiddenSync===sync||e.returnedSync===sync)out[k]=e;
      else if(e.returnedSync)continue;
      else if(e.hiddenSync&&Date.parse(e.hiddenSync)<timestamp)
        out[k]={hiddenSync:'',returnedSync:sync};
      else if(e.hiddenSync&&Date.parse(e.hiddenSync)>timestamp)out[k]=e;
    }
    return out;
  }
  return{STORAGE_KEY,key,load,save,isHidden,isReturned,mark,restore,
    countHidden,reconcile,nextSixAM,workdayKey};
}));
