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
      details:!valid?'Usage unavailable. Open Firebase or configure Cloud Monitoring.':
        'Cloud Monitoring storage, including data and indexes; '+
        'sampled '+new Date(stamp).toLocaleString('en-US',{timeZone:'Asia/Manila',
          month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+
        ' PHT. '+(status==='stale'?'Last-known value; monitoring needs attention.':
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
    note.textContent=m.status==='unknown'?'Monitoring unavailable':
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
  return{model,render};
}));
