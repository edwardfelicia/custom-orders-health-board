/* Reviewed hides a flagged task until the next US Eastern calendar day
 * (00:00 America/New_York), not a sync or the device's local midnight.
 * Legacy hiddenUntil timestamps are honored until they naturally expire.
 */
(function (root, factory) {
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFReviewState=api;
}(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const STORAGE_KEY='nf-operations-reviewed-v1',LIMIT=500;
  const SCOPES=['custom','mold','roadmap','adhoc','improvements'];
  const eastern=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',
    year:'numeric',month:'2-digit',day:'2-digit'});
  function scope_(w){return SCOPES.includes(w)?w:'custom';}
  function key(w,id){return scope_(w)+':'+String(id);}
  function workdayKey(ms=Date.now()){
    if(!Number.isFinite(ms))throw Error('Invalid clock');
    const parts=eastern.formatToParts(new Date(ms));
    const get=k=>parts.find(p=>p.type===k).value;
    return get('year')+'-'+get('month')+'-'+get('day');
  }
  function nextMidnightET(ms=Date.now()){
    if(!Number.isFinite(ms))throw Error('Invalid clock');
    const target=new Date(Date.parse(workdayKey(ms)+'T12:00:00Z')+
      86400000).toISOString().slice(0,10);
    // Search for the first instant belonging to tomorrow in New York.
    // Midnight ET is UTC 04:00 during EDT, UTC 05:00 during EST, so do
    // not use a fixed UTC offset or a fixed 24-hour interval.
    let lo=Math.floor(ms),hi=lo+36*3600000;
    while(lo<hi){
      const mid=Math.floor((lo+hi)/2);
      if(workdayKey(mid)>=target)hi=mid;else lo=mid+1;
    }
    return new Date(lo).toISOString();
  }
  function resetManila(ms=Date.now()){
    const reset=new Date(nextMidnightET(ms));
    return new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Manila',
      weekday:'short',month:'short',day:'numeric',hour:'numeric',
      minute:'2-digit',hour12:true}).format(reset)+' PHT';
  }
  function resetLabel(ms=Date.now()){
    return '12:00 AM ET · '+resetManila(ms);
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
      hiddenSync:sync,returnedSync:'',hiddenUntil:nextMidnightET(ms)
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
        // A 30-minute sync never unhides a task before the stored cutoff.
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
    countHidden,reconcile,nextMidnightET,resetManila,resetLabel,workdayKey};
}));
