/* Tiny, truthful header meter based only on server-fetched Firestore
 * Cloud Monitoring data; never guesses whole-database usage from local JSON.
 */
(function(root,factory){
  'use strict';const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFStorageUsage=api;
}(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const GIB=1024**3;
  function model(value,nowMs=Date.now()){
    const bytes=value?.bytes,stamp=Date.parse(value?.sampled_at||'');
    const valid=Number.isSafeInteger(bytes)&&bytes>=0&&
      Number.isFinite(stamp)&&stamp<=nowMs+5*60000;
    const pct=valid?bytes/GIB*100:null;
    const old=valid&&nowMs-stamp>24*3600000;
    const status=valid?(value.status==='ok'&&!old?'ok':'stale'):'unknown';
    const severity=status==='unknown'?'unknown':status==='stale'?'stale':
      pct>=90?'critical':pct>=70?'warning':'normal';
    let formatted='';
    if(valid){
      const mib=bytes/1048576;
      formatted=mib<0.1?(bytes/1024).toFixed(bytes?1:0)+' KiB':
        mib<10?mib.toFixed(1)+' MiB':Math.round(mib).toLocaleString('en-US')+' MiB';
    }
    return {status,severity,bytes:valid?bytes:null,pct,
      fill:valid?Math.min(100,Math.max(0,pct)):0,
      label:!valid?'Not connected':formatted+' / 1 GiB',
      details:!valid?'No verified Cloud Monitoring storage sample is available. Open Firebase usage for official operation metrics.':
        'Cloud Monitoring storage, including data and indexes; '+
        'sampled '+new Date(stamp).toLocaleString('en-US',{timeZone:'America/New_York',
          month:'short',day:'numeric',hour:'numeric',minute:'2-digit',
          timeZoneName:'short'})+
        '. '+(status==='stale'?'Last-known value; monitoring needs attention.':
        '1 GiB is the free storage allowance, not a hard cap.'),
      hasValue:valid};
  }
  function render(value,root=document,nowMs=Date.now()){
    const m=model(value,nowMs);
    const strip=root.getElementById('db-storage-strip'),
      label=root.getElementById('db-storage-label'),
      track=root.getElementById('db-storage-track'),
      fill=root.getElementById('db-storage-fill'),
      note=root.getElementById('db-storage-note');
    if(!strip||!label||!track||!fill||!note)return m;
    strip.dataset.level=m.severity;
    label.textContent=m.label;
    fill.style.width=m.fill+'%';
    note.textContent=m.status==='unknown'?'Storage metric unavailable':
      m.status==='stale'?'Last reading · stale':
      m.pct>=90?'Near free storage allowance':
      m.pct>=70?'Storage increasing':'';
    strip.title=m.details;
    track.setAttribute('aria-label','Firestore storage used out of the 1 GiB free allowance');
    track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','100');
    if(m.hasValue){
      track.setAttribute('aria-valuenow',String(Math.min(100,Math.round(m.pct*10)/10)));
      track.setAttribute('aria-valuetext',m.label+(m.status==='stale'?' (stale)':''));
    }else{
      track.removeAttribute('aria-valuenow');
      track.setAttribute('aria-valuetext','Storage usage unavailable');
    }
    return m;
  }
  // A separate partial metric: UTF-8 JSON lengths of the two server-written
  // sync documents. This is NEVER Firestore's total stored data or quota.
  function growthModel(value,nowMs=Date.now()){
    const bytes=value?.current_bytes,stamp=Date.parse(value?.measured_at||'');
    const valid=value?.source==='sync-json-only'&&Number.isSafeInteger(bytes)&&
      bytes>=0&&Number.isFinite(stamp)&&stamp<=nowMs+5*60000;
    if(!valid)return{level:'unknown',label:'Unavailable',change:'No sync sample yet',
      details:'Only two sync-document JSON payloads are tracked. The rest of Firestore and indexes are excluded.'};
    const stale=nowMs-stamp>24*3600000;
    const level=stale?'stale':
      ['baseline','normal','warning','critical'].includes(value.level)?
        value.level:'baseline';
    const sizeKiB=bytes/1024;
    const label=sizeKiB<1000?
      sizeKiB.toLocaleString('en-US',{maximumFractionDigits:1})+' KiB':
      (bytes/1048576).toLocaleString('en-US',{maximumFractionDigits:2})+' MiB';
    const compared=typeof value.baseline_day==='string'&&
      /^\d{4}-\d\d-\d\d$/.test(value.baseline_day)&&
      Number.isFinite(value.change_pct)&&Number.isSafeInteger(value.change_bytes);
    const pct=compared?value.change_pct:0;
    const change=stale?'Last sample is stale':
      !compared?'7-day baseline building':
      (pct>0?'+':'')+pct.toFixed(1)+'% since '+value.baseline_day.slice(5);
    const details='Approximate UTF-8 JSON for board/current and internal/syncState, '+
      'excluding measurement metadata. Not billed Firestore storage. '+
      'Excludes user documents, weekly archives, indexes and backups. '+
      'This is not a fraction of the 1 GiB free allowance.'+
      (stale?' Last measurement may be outdated.':'');
    return{level,label,change,details};
  }
  function renderGrowth(value,root=document,nowMs=Date.now()){
    const m=growthModel(value,nowMs);
    const wrap=root.getElementById('sync-json-growth'),
      label=root.getElementById('sync-json-value'),
      trend=root.getElementById('sync-json-trend');
    if(!wrap||!label||!trend)return m;
    wrap.dataset.level=m.level;
    wrap.title=m.details;
    label.textContent=m.label;
    trend.textContent=m.change;
    return m;
  }
  return{model,render,growthModel,renderGrowth};
}));
