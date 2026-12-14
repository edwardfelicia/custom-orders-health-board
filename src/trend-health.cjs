/*
 * Phase 3: bounded, evidence-limited health observations from successful ClickUp
 * snapshots. No messages, supplier claims, or individual productivity attribution.
 * This code holds only task ID, observed status, health, and first-observed dates.
 */
'use strict';
const WORKSTREAMS=['guild','custom','roadmap','improvements','adhoc'];
const RETENTION_WEEKS=12, PERSIST_DAYS=7;
const VALID_HEALTH=new Set(['red','amber','green']);
const METRICS=[
  'new_alerts','cleared_warnings','cleared_same_status','completed',
  'persistent_warnings','dependency_blocked','persistent_dependency_blocked',
  'red','amber','green','active'
];
function date(value){
  const s=String(value||'').slice(0,10);
  return /^\d{4}-\d\d-\d\d$/.test(s)&&!Number.isNaN(Date.parse(s+'T00:00:00Z'))?s:'';
}
function monday(day){
  if(!date(day))throw new Error('A valid Eastern observation day is required');
  const d=new Date(day+'T00:00:00Z');
  d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));
  return d.toISOString().slice(0,10);
}
function diffDays(start,end){
  if(!date(start)||!date(end))return null;
  return Math.floor((Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000);
}
function freshMetrics(){return Object.fromEntries(METRICS.map(k=>[k,0]));}
function freshWeek(week){
  return{week_start:week,days:[],last_sync:'',streams:Object.fromEntries(WORKSTREAMS.map(k=>[k,freshMetrics()]))};
}
function classify(row,kind){
  if(!row||!row.task_id)return null;
  const status=String(row.status||'').toLowerCase().slice(0,85);
  const id=String(row.task_id);
  if(!/^[A-Za-z0-9_-]{1,95}$/.test(id))return null;
  const health=VALID_HEALTH.has(row.health)?row.health:'';
  let state='';
  if(kind==='roadmap'){
    state=['active','blocked','unknown','excluded','complete','cancelled'].includes(row.state)?row.state:'unknown';
  }else if(kind==='custom'){
    if(status==='complete')state='complete';
    else if(['abandoned','cancelled','paused'].includes(status))state='excluded';
    else state='active';
  }else{
    state=status==='complete'||row.is_terminal?'complete':'active';
  }
  return {state,health:state==='active'?health:'',status};
}
function sourceState(feeds){
  const result={};
  for(const key of WORKSTREAMS){
    if(!Array.isArray(feeds?.[key]))throw new Error('Missing complete feed for '+key);
    for(const raw of feeds[key]){
      const item=classify(raw,key);
      if(!item)continue;
      result[key+':'+String(raw.task_id)]=item;
    }
  }
  return result;
}
function evolve(previous,feeds,stamp,day){
  const key=monday(day),today=date(day);
  if(!Number.isFinite(Date.parse(stamp)))throw new Error('Invalid sync time');
  const incoming=sourceState(feeds);
  // Manila-aggregated weekly totals cannot be accurately reclassified into
  // ET by relabeling their Monday dates. Keep the legacy archive untouched
  // and start a new observed ET baseline on the first successful ET sync.
  const trusted=previous&&previous.version===1&&
    previous.timezone==='America/New_York'&&previous.items&&
    typeof previous.items==='object'&&Array.isArray(previous.weeks);
  if(trusted&&previous.last_sync===stamp)return previous;
  const old=trusted?previous.items:{},baseline=!trusted;
  const weeks=trusted?previous.weeks.map(w=>({
    week_start:w.week_start,days:Array.isArray(w.days)?w.days.slice(0,7):[],
    last_sync:w.last_sync||'',
    streams:Object.fromEntries(WORKSTREAMS.map(k=>[k,{
      ...freshMetrics(),...(w.streams?.[k]||{})
    }]))
  })):[];
  let current=weeks.find(w=>w.week_start===key);
  if(!current){current=freshWeek(key);weeks.push(current);}
  current.days=[...new Set([...current.days,today])].sort().slice(-7);
  current.last_sync=stamp;
  const next={};
  for(const [identity,now] of Object.entries(incoming)){
    const kind=identity.split(':',1)[0],metrics=current.streams[kind],before=old[identity];
    const oldAlert=before&&before.state==='active'&&['red','amber'].includes(before.health);
    const activeAlert=now.state==='active'&&['red','amber'].includes(now.health);
    const since=activeAlert?(oldAlert&&date(before.alert_since)?before.alert_since:today):'';
    const blocked=now.state==='blocked';
    const blockSince=blocked&&before?.state==='blocked'&&date(before.block_since)?
      before.block_since:blocked?today:'';
    next[identity]={...now,alert_since:since,block_since:blockSince};
    if(!baseline&&before){
      if(activeAlert&&!oldAlert)metrics.new_alerts++;
      if(oldAlert&&now.state==='active'&&now.health==='green'){
        metrics.cleared_warnings++;
        if(before.status===now.status)metrics.cleared_same_status++;
      }
      if(before.state!=='complete'&&now.state==='complete')
        metrics.completed++;
    }
    if(now.state==='active'){
      metrics.active++;
      if(VALID_HEALTH.has(now.health))metrics[now.health]++;
      if(activeAlert&&diffDays(since,today)>=PERSIST_DAYS)metrics.persistent_warnings++;
    }
    if(blocked){
      metrics.dependency_blocked++;
      if(diffDays(blockSince,today)>=PERSIST_DAYS)
        metrics.persistent_dependency_blocked++;
    }
  }
  // Recompute the week-endpoint balances from this successful full snapshot.
  // Event counters accumulate within the week, while stocks are point-in-time.
  const stock=['active','red','amber','green','persistent_warnings',
    'dependency_blocked','persistent_dependency_blocked'];
  // The loop above incremented existing weekly stocks; reset and recount.
  for(const kind of WORKSTREAMS)for(const k of stock)current.streams[kind][k]=0;
  for(const [identity,row] of Object.entries(next)){
    const kind=identity.split(':',1)[0],metrics=current.streams[kind];
    if(row.state==='active'){
      metrics.active++;
      if(VALID_HEALTH.has(row.health))metrics[row.health]++;
      if(['red','amber'].includes(row.health)&&diffDays(row.alert_since,today)>=PERSIST_DAYS)
        metrics.persistent_warnings++;
    }
    if(row.state==='blocked'){
      metrics.dependency_blocked++;
      if(diffDays(row.block_since,today)>=PERSIST_DAYS)
        metrics.persistent_dependency_blocked++;
    }
  }
  const limit=monday(new Date(Date.parse(key+'T00:00:00Z')-
    (RETENTION_WEEKS-1)*7*86400000).toISOString().slice(0,10));
  return{
    version:1,timezone:'America/New_York',
    first_observed:trusted&&date(previous.first_observed)?previous.first_observed:today,
    last_sync:stamp,retention_weeks:RETENTION_WEEKS,persistence_days:PERSIST_DAYS,
    items:next,weeks:weeks.filter(w=>w.week_start>=limit).sort((a,b)=>a.week_start.localeCompare(b.week_start))
  };
}
function publish(state){
  if(!state||!Array.isArray(state.weeks))throw new Error('Missing trend state');
  return{
    version:state.version,timezone:state.timezone,
    first_observed:state.first_observed,last_sync:state.last_sync,
    retention_weeks:state.retention_weeks,persistence_days:state.persistence_days,
    weeks:state.weeks.map(w=>({week_start:w.week_start,days_observed:w.days.length,
      last_sync:w.last_sync,streams:w.streams}))
  };
}
// Server-only archive of weekly aggregates. No task IDs, names or episode data.
function archiveRecords(state,seed=false){
  const rows=publish(state).weeks;
  return (seed?rows:rows.slice(-1)).map(w=>({
    schema_version:1,timezone:state.timezone,...w
  }));
}
module.exports={WORKSTREAMS,RETENTION_WEEKS,PERSIST_DAYS,METRICS,
  monday,diffDays,freshMetrics,classify,sourceState,evolve,publish,archiveRecords};
