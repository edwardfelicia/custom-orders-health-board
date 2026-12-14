/* Bounded sync-document JSON-size monitor.
 * Measures UTF-8 JSON for the two documents already written per sync:
 * internal/syncState and board/current. Excludes this monitor's own fields.
 * NOT billed Firestore storage, indexes, weekly archives, or private user docs.
 * Never scans documents, adds Firestore operations, or infers quota percentage.
 */
'use strict';
const DAY_MS=86400000;
const HISTORY_DAYS=35;
const MAX_SNAPSHOT_BYTES=900000;
// A growth warning requires BOTH relative and material absolute expansion.
const WARN_BYTES=64*1024, WARN_PCT=25;
const ALERT_BYTES=128*1024, ALERT_PCT=50;
function dayNumber(day){
  if(typeof day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(day))return null;
  const n=Date.parse(day+'T00:00:00Z');
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===day?n:null;
}
function size(value){
  return Number.isSafeInteger(value)&&value>=0&&value<=MAX_SNAPSHOT_BYTES;
}
function sanitized(history,today){
  const end=dayNumber(today);
  if(end===null)return [];
  const byDay=new Map();
  for(const item of Array.isArray(history)?history:[]){
    const at=dayNumber(item?.day);
    if(at===null||at>end||end-at>=HISTORY_DAYS*DAY_MS)continue;
    if(!size(item.board_bytes)||!size(item.state_bytes))continue;
    byDay.set(item.day,{day:item.day,board_bytes:item.board_bytes,
      state_bytes:item.state_bytes,total_bytes:item.board_bytes+item.state_bytes});
  }
  return [...byDay.values()].sort((a,b)=>a.day.localeCompare(b.day));
}
function observe(previous,day,stamp,boardBytes,stateBytes){
  const now=dayNumber(day);
  if(now===null||!Number.isFinite(Date.parse(stamp||''))||
     !size(boardBytes)||!size(stateBytes))throw Error('Invalid sync JSON measurement');
  const rows=sanitized(previous,day).filter(row=>row.day!==day);
  const current={day,board_bytes:boardBytes,state_bytes:stateBytes,
    total_bytes:boardBytes+stateBytes};
  // Compare to a genuine 7-day-old checkpoint (up to 3 extra days old if
  // an unattended day was missed). Never reconstruct or invent prior sizes.
  const cutoff=now-7*DAY_MS;
  const baseline=rows.filter(row=>{
    const n=dayNumber(row.day);
    return n!==null&&n<=cutoff&&n>=cutoff-3*DAY_MS;
  }).at(-1);
  const delta=baseline?current.total_bytes-baseline.total_bytes:null;
  const pct=baseline&&baseline.total_bytes>0?
    Math.round(delta/baseline.total_bytes*1000)/10:null;
  let level='baseline';
  if(pct!==null){
    level=delta>=ALERT_BYTES&&pct>=ALERT_PCT?'critical':
      delta>=WARN_BYTES&&pct>=WARN_PCT?'warning':'normal';
  }
  const history=[...rows,current].sort((a,b)=>a.day.localeCompare(b.day))
    .slice(-HISTORY_DAYS);
  const summary={source:'sync-json-only',measured_at:stamp,day,
    current_bytes:current.total_bytes,board_bytes:boardBytes,state_bytes:stateBytes,
    level,baseline_day:baseline?.day||null,baseline_bytes:baseline?.total_bytes??null,
    change_bytes:delta,change_pct:pct};
  return {summary,history};
}
module.exports={DAY_MS,HISTORY_DAYS,WARN_BYTES,WARN_PCT,ALERT_BYTES,ALERT_PCT,
  dayNumber,sanitized,observe};
