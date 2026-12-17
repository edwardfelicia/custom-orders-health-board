/*
 * Read-only, bounded change briefing from two genuinely successful ClickUp syncs.
 * No network calls, writes to ClickUp, client-side persistence, inferred completion
 * or fabricated history. Baseline is a compact private sync-state projection.
 */
'use strict';
const STREAMS=['guild','custom','roadmap','improvements','adhoc'];
const LABELS={guild:'The Guild',custom:'Custom Orders',roadmap:'Product Roadmap',
  improvements:'Improvement Initiatives',adhoc:'Ad Hoc Tasks'};
const MAX_ROWS=2400,MAX_EVENTS=90;
const VALID_HEALTH=new Set(['red','amber','green','unscored']);
const KEY=/^(guild|custom|roadmap|improvements|adhoc):[A-Za-z0-9_-]{1,90}$/;
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const clean=(x,n)=>String(x===null||x===undefined?'':x).replace(/[\r\n\t]+/g,' ')
  .replace(/\s+/g,' ').trim().slice(0,n);
const validDate=value=>{
  if(!value)return true;
  if(!DATE.test(value))return false;
  const ms=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value;
};
function rowsFor(board){
  return{
    guild:board?.mold_tracker?.orders,
    custom:Array.isArray(board?.orders)&&Array.isArray(board?.closeout)?
      [...board.orders,...board.closeout]:null,
    roadmap:board?.workstreams?.roadmap?.orders,
    improvements:board?.workstreams?.improvements?.orders,
    adhoc:board?.workstreams?.adhoc?.orders
  };
}
function rawEntry(row,source){
  const id=String(row?.task_id||'');
  const k=source+':'+id;
  if(!KEY.test(k))return null;
  const due=clean(row.due_date,10);
  if(!validDate(due))return null;
  return{k,n:clean(row.name,125)||'ClickUp task '+id,
    s:clean(row.status,68).toLowerCase(),d:due,w:'',o:clean(row.owner,80),
    h:VALID_HEALTH.has(row.health)?row.health:'unscored'};
}
function covers(board,stamp){
  if(!Number.isFinite(Date.parse(stamp||''))||board?.meta?.last_sync!==stamp||
    board?.followup_index?.source!=='explicit-waiting-on'||
    board?.followup_index?.scanned_sources!==5||
    !Array.isArray(board.followup_index.items))return false;
  const found=new Set();
  for(const feed of board?.meta?.source_sync||[]){
    if(STREAMS.includes(feed?.key)&&feed.last_success===stamp&&
      Number.isInteger(feed.tasks_read)&&feed.tasks_read>=0)found.add(feed.key);
  }
  return found.size===5;
}
function observe(board,stamp){
  if(!covers(board,stamp))return{ok:false,reason:'Incomplete or unverified ClickUp source coverage'};
  const feeds=rowsFor(board),byKey=new Map();
  if(STREAMS.some(key=>!Array.isArray(feeds[key])))
    return{ok:false,reason:'One or more workstream task feeds are missing'};
  for(const source of STREAMS){
    for(const row of feeds[source]){
      if(row?.is_terminal||row?.is_parked)continue;
      const entry=rawEntry(row,source);
      if(entry&&!byKey.has(entry.k))byKey.set(entry.k,entry);
      if(byKey.size>MAX_ROWS)return{ok:false,reason:'Too many tasks for a bounded comparison'};
    }
  }
  // Explicit index includes roadmap leaves omitted by the health scorer.
  // Only this verified index may establish a person's Waiting On handoff.
  for(const row of board.followup_index.items){
    const entry=rawEntry(row,row?.key);
    if(!entry)return{ok:false,reason:'An indexed Waiting On task has invalid metadata'};
    const who=clean(row.waiting_on,80);
    if(!who)return{ok:false,reason:'An indexed Waiting On task has no verified person'};
    const previous=byKey.get(entry.k);
    if(previous){
      previous.w=who;
      // Exact index metadata is authoritative for a verified Waiting On row.
      if(entry.s)previous.s=entry.s;
      previous.d=entry.d;
      if(entry.n)previous.n=entry.n;
    }else{
      entry.w=who;
      byKey.set(entry.k,entry);
    }
    if(byKey.size>MAX_ROWS)return{ok:false,reason:'Too many tasks for a bounded comparison'};
  }
  return{ok:true,baseline:{version:1,stamp,rows:[...byKey.values()]
    .sort((a,b)=>a.k.localeCompare(b.k))}};
}
function trusted(baseline,stamp){
  if(baseline?.version!==1||typeof baseline.stamp!=='string'||
    !Number.isFinite(Date.parse(baseline.stamp))||
    Date.parse(baseline.stamp)>=Date.parse(stamp)||
    !Array.isArray(baseline.rows)||baseline.rows.length>MAX_ROWS)return false;
  const seen=new Set();
  for(const row of baseline.rows){
    if(!row||!KEY.test(row.k)||seen.has(row.k))return false;
    seen.add(row.k);
    if(typeof row.n!=='string'||row.n.length>125||
      typeof row.s!=='string'||row.s.length>68||
      typeof row.d!=='string'||!validDate(row.d)||
      typeof row.w!=='string'||row.w.length>80||
      typeof row.o!=='string'||row.o.length>80||
      !VALID_HEALTH.has(row.h))return false;
  }
  return true;
}
const keyDetails=k=>{
  const pos=k.indexOf(':'),kind=k.slice(0,pos),id=k.slice(pos+1);
  return{key:k,workstream:kind,label:LABELS[kind],
    task_id:id,url:'https://app.clickup.com/t/'+id};
};
function fields(before,after){
  const result=[];
  for(const [key,label] of [['s','Status'],['d','Due date'],['o','Owner'],
    ['h','Health'],['n','Task name']]){
    if(before[key]===after[key])continue;
    result.push({field:key,label,from:before[key]||'Not set',to:after[key]||'Not set'});
  }
  return result;
}
function event(kind,row,more={}){
  return{kind,...keyDetails(row.k),name:row.n,
    health:row.h,waiting_on:row.w,...more};
}
const priority={handoff:0,'new-waiting':1,updated:2,'new-task':3,'cleared-waiting':4};
const severity={red:0,amber:1,unscored:2,green:3};
function compare(previous,current){
  const before=new Map(previous.rows.map(e=>[e.k,e])),after=new Set();
  const counts={new:0,new_waiting:0,updated:0,handoff:0,cleared:0,
    unchanged:0,monitored:current.rows.length};
  const changes=[];
  for(const row of current.rows){
    after.add(row.k);
    const prev=before.get(row.k);
    if(!prev){
      if(row.w){
        counts.new++;counts.new_waiting++;
        changes.push(event('new-waiting',row));
      }else if(['red','amber'].includes(row.h)){
        counts.new++;
        changes.push(event('new-task',row));
      }
      continue;
    }
    if(prev.w&&!row.w){
      counts.cleared++;
      changes.push(event('cleared-waiting',row,{from:prev.w}));
      continue;
    }
    if(prev.w!==row.w){
      if(prev.w&&row.w){
        counts.updated++;counts.handoff++;
        changes.push(event('handoff',row,{from:prev.w,to:row.w}));
      }else{
        counts.new++;counts.new_waiting++;
        changes.push(event('new-waiting',row));
      }
      continue;
    }
    const detail=fields(prev,row);
    if(detail.length){
      counts.updated++;
      changes.push(event('updated',row,{fields:detail}));
    }else counts.unchanged++;
  }
  for(const prev of previous.rows){
    if(after.has(prev.k)||!prev.w)continue;
    // The task left the explicit Waiting On feed or active view.
    // This is not proof it was finished or that a Chat reply arrived.
    counts.cleared++;
    changes.push(event('cleared-waiting',prev,{from:prev.w,missing:true}));
  }
  changes.sort((a,b)=>(priority[a.kind]??99)-(priority[b.kind]??99)||
    (severity[a.health]??9)-(severity[b.health]??9)||
    String(a.name).localeCompare(String(b.name))||a.key.localeCompare(b.key));
  return{counts,events:changes.slice(0,MAX_EVENTS),
    omitted:Math.max(0,changes.length-MAX_EVENTS)};
}
function build(previous,board,stamp){
  const fresh=observe(board,stamp);
  const inactive={version:1,source:'successive-readonly-syncs',status:'unavailable',
    before:'',after:stamp,counts:null,events:[],omitted:0,
    note:fresh.reason||'ClickUp comparison is not available'};
  if(!fresh.ok)return{baseline:previous||null,brief:inactive};
  const baseline=fresh.baseline;
  // Fail closed on implausible feed collapse, even when an API reported success.
  if(trusted(previous,stamp)&&previous.rows.length>=50&&
    baseline.rows.length<previous.rows.length*.2){
    return{baseline:previous,brief:{...inactive,status:'unavailable',
      note:'Task feed shrank unexpectedly; no cleared handoffs are inferred'}};
  }
  if(!trusted(previous,stamp)){
    return{baseline,brief:{version:1,source:'successive-readonly-syncs',status:'baseline',
      before:'',after:stamp,counts:null,events:[],omitted:0,
      note:'First complete baseline recorded. Comparing changes on the next successful sync.'}};
  }
  const compared=compare(previous,baseline);
  return{baseline,brief:{version:1,source:'successive-readonly-syncs',
    status:'ready',before:previous.stamp,after:stamp,...compared,
    note:'Changes observed between two successful ClickUp syncs. No completion or Chat delivery is inferred.'}};
}
module.exports={STREAMS,LABELS,MAX_ROWS,MAX_EVENTS,observe,trusted,compare,build};
