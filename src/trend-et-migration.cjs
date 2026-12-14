'use strict';
// One-time, bounded, auditable historical weekly trend migration. Never
// manufactures timestamped events from a Manila-week aggregate.
const MIGRATION_ID='legacy-pht-2026-12-14-to-et-week-v1';
const SOURCE_WEEK='2026-12-14';
const SOURCE_LAST_SYNC='2026-12-14T14:30:43.787Z';
const COUNTERS=['new_alerts','cleared_warnings','cleared_same_status','completed'];
const STREAMS=['guild','custom','roadmap','improvements','adhoc'];
function preflight(state,legacy,previous){
  if(previous?.legacy_et_migration?.id===MIGRATION_ID)return 'already-migrated';
  if(previous?.legacy_et_migration)return 'unrecognized-existing-migration';
  if(!legacy)return 'no-legacy-document';
  if(legacy.timezone!=='Asia/Manila'||legacy.week_start!==SOURCE_WEEK||
      legacy.last_sync!==SOURCE_LAST_SYNC||legacy.days_observed!==1)
    return 'legacy-archive-differs-from-audited-source';
  if(!state||state.timezone!=='America/New_York'||
      state.first_observed!==SOURCE_WEEK||!Array.isArray(state.weeks))
    return 'et-state-does-not-match-audited-baseline';
  if(!state.weeks.some(w=>w.week_start===SOURCE_WEEK))
    return 'target-et-week-not-present';
  if(!Number.isFinite(Date.parse(state.last_sync))||
      Date.parse(state.last_sync)<Date.parse(legacy.last_sync))
    return 'et-state-older-than-legacy';
  for(const kind of STREAMS)for(const field of COUNTERS){
    const value=legacy.streams?.[kind]?.[field];
    if(!Number.isInteger(value)||value<0||value>100000)
      return 'invalid-legacy-metric';
  }
  for(const kind of STREAMS){
    const completed=legacy.streams[kind].cleared_warnings;
    if(legacy.streams[kind].cleared_same_status>completed)
      return 'invalid-cleared-subset';
  }
  return '';
}
function convert(state,legacy,previous,stamp){
  const reason=preflight(state,legacy,previous);
  if(reason)return {changed:false,reason,state};
  const target=state.weeks.find(w=>w.week_start===SOURCE_WEEK);
  const additions={};
  const before={};
  for(const kind of STREAMS){
    additions[kind]={};before[kind]={};
    for(const field of COUNTERS){
      additions[kind][field]=legacy.streams[kind][field];
      before[kind][field]=target.streams?.[kind]?.[field]||0;
    }
  }
  // Stocks (red/amber/green, active, dependency_blocked, persistence)
  // MUST stay from the most recent ET snapshot, NEVER sum them.
  const afterWeeks=state.weeks.map(week=>{
    if(week.week_start!==SOURCE_WEEK)return week;
    return {...week,streams:Object.fromEntries(STREAMS.map(kind=>[
      kind,{...week.streams[kind],...Object.fromEntries(COUNTERS.map(
        metric=>[metric,before[kind][metric]+additions[kind][metric]]))}
    ]))};
  });
  const marker={
    id:MIGRATION_ID,source_archive:'weeklyHealthHistory/'+SOURCE_WEEK,
    source_cutoff:SOURCE_LAST_SYNC,reported_week:SOURCE_WEEK,
    migrated_at:stamp,source_timezone:'Asia/Manila',
    target_timezone:'America/New_York',
    precision:'weekly-aggregate; individual Guild clearance times unavailable',
    scope:'event counters only; latest stocks remain unchanged'
  };
  return {changed:true,reason:'',state:{...state,weeks:afterWeeks},
    marker,backup:{
      migration:marker,legacy_week:legacy,
      et_before:{week_start:target.week_start,last_sync:target.last_sync,
        streams:target.streams,days:target.days||[]},
      et_after:{week_start:SOURCE_WEEK,
        streams:afterWeeks.find(w=>w.week_start===SOURCE_WEEK)?.streams}
    },added:additions};
}
module.exports={MIGRATION_ID,SOURCE_WEEK,SOURCE_LAST_SYNC,COUNTERS,STREAMS,preflight,convert};
