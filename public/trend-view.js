/* Phase 3 browser projection: factual weekly metadata only, no inferred ROI or approvals. */
(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.NFTrendView=api;
}(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const STREAMS=[
  {key:'guild',name:'The Guild'},{key:'custom',name:'Custom Orders'},
  {key:'roadmap',name:'Product Roadmap'},
  {key:'improvements',name:'Improvement Initiatives'},{key:'adhoc',name:'Ad Hoc Tasks'}
 ];
 const METRICS=['new_alerts','cleared_warnings','cleared_same_status',
  'completed','persistent_warnings','dependency_blocked',
  'persistent_dependency_blocked','red','amber','green','active'];
 function empty(){return Object.fromEntries(METRICS.map(x=>[x,0]));}
 function count(w,k){
  const stream=w?.streams?.[k]||{};
  return Object.fromEntries(METRICS.map(n=>[n,Number.isFinite(Number(stream[n]))?
    Math.max(0,Number(stream[n])):0]));
 }
 function measure(w,scope){
  if(scope!=='all')return count(w,scope);
  const sum=empty();
  for(const {key} of STREAMS){
   const row=count(w,key);
   for(const metric of METRICS)sum[metric]+=row[metric];
  }
  return sum;
 }
 function build(trends,scope,week){
  if(!trends||trends.version!==1||!Array.isArray(trends.weeks)||!trends.weeks.length){
   return{available:false,message:'No trend baseline yet. Run the new read-only sync to start recording weekly observations.',
     weeks:[],series:[],metrics:empty(),rows:[],week_start:'',scope:'all'};
  }
  const normalizedScope=scope==='all'||STREAMS.some(s=>s.key===scope)?scope:'all';
  const weeks=trends.weeks.slice().filter(w=>/^\d{4}-\d\d-\d\d$/.test(w.week_start||''))
    .sort((a,b)=>a.week_start.localeCompare(b.week_start)).slice(-12);
  if(!weeks.length)return{available:false,message:'No valid weekly observations available.',
    weeks:[],series:[],metrics:empty(),rows:[],week_start:'',scope:normalizedScope};
  const selected=weeks.find(w=>w.week_start===week)||weeks[weeks.length-1];
  const series=weeks.map(w=>({week_start:w.week_start,days_observed:w.days_observed||0,
    ...measure(w,normalizedScope)}));
  return{
   available:true,scope:normalizedScope,week_start:selected.week_start,
   timezone:trends.timezone||'',
   first_observed:trends.first_observed||'',persistence_days:trends.persistence_days||7,
   retention_weeks:12,
   last_sync:trends.last_sync||'',
   weeks:weeks.map(w=>({week_start:w.week_start,days_observed:w.days_observed||0})),
   metrics:measure(selected,normalizedScope),series,
   rows:STREAMS.map(source=>({key:source.key,name:source.name,
     ...count(selected,source.key)}))
  };
 }
 return{STREAMS,METRICS,measure,build};
}));
