/* Build a compact, explicit Waiting On index for all five ClickUp lists.
 * Read-only, metadata only. Includes nonterminal task rows even when green
 * or omitted from roadmap health due to blocked/dependency state.
 * An assignee alone NEVER establishes Waiting On.
 */
'use strict';
const core=require('./board-core.cjs');
const actions=require('./action-metadata.cjs');
const SOURCES=Object.freeze([
  {key:'guild',label:'The Guild',reviewKind:'mold'},
  {key:'custom',label:'Custom Orders',reviewKind:'custom'},
  {key:'roadmap',label:'Product Roadmap',reviewKind:'roadmap'},
  {key:'improvements',label:'Improvement Initiatives',reviewKind:'improvements'},
  {key:'adhoc',label:'Ad Hoc Tasks',reviewKind:'adhoc'}
]);
// These statuses suggest a dependency, not proof of a person waiting.
// Generic active/in-progress or paused tasks are NOT flagged.
const REVIEW_SIGNAL=/(?:\b(?:waiting|awaiting|blocked)\b|\b(?:for|pending)\s+approval\b|^client approval$)/i;
function needsWaitingOnReview(status,waiting){
  return !waiting&&REVIEW_SIGNAL.test(String(status||''));
}
const TERMINAL=new Set(['complete','completed','done','closed','cancelled',
  'canceled','abandoned','archived']);
function safeLink(task){
  const url=String(task?.url||'');
  return /^https:\/\/app\.clickup\.com\/[^\s<>"']+$/i.test(url)?
    url:'https://app.clickup.com/t/'+encodeURIComponent(String(task?.id||''));
}
// Resolve a roadmap child to its verified ClickUp root task, not by
// task-title matching or assumed proximity. Missing/cyclic ancestors stay unknown.
function roadmapProduct(task,roots){
  if(!task?.parent)return null;
  const visited=new Set([String(task.id)]);let current=task;
  while(current?.parent){
    const id=String(current.parent);
    if(visited.has(id))return null;
    visited.add(id);current=roots.get(id);
    if(!current)return null;
  }
  return current&&String(current.id)!==String(task.id)?current:null;
}
function collect(feeds,scored,stamp){
  const found=new Set(),items=[],reviewCandidates=[],candidateIds=new Set();
  const teamPeople=[],seenNames=new Set();
  for(const source of SOURCES){
    const entry=feeds?.[source.key],tasks=entry?.tasks;
    if(!Array.isArray(tasks))continue;
    for(const name of actions.waitingOnOptions_(entry.definitions)){
      const key=name.toLowerCase();
      if(seenNames.has(key))continue;
      seenNames.add(key);teamPeople.push(name);
    }
    const roadmapRoots=source.key==='roadmap'?
      new Map(tasks.filter(t=>t?.id).map(t=>[String(t.id),t])):null;
    const normalized=scored?.[source.key]||[];
    const lookup=new Map(normalized.map(o=>[String(o.task_id),o]));
    for(const task of tasks){
      const id=String(task?.id||'');
      if(!id||found.has(id))continue;
      const waiting=actions.waitingOn_(task,entry.definitions);
      const status=String(task.status?.status||'').trim().toLowerCase();
      const type=String(task.status?.type||'').trim().toLowerCase();
      if(TERMINAL.has(status)||type==='closed'||type==='done')continue;
      const scoredRow=lookup.get(id);
      if(scoredRow?.is_terminal)continue;
      if(!actions.isFollowupPerson_(waiting)){
        // Candidate only: a waiting/blocked status with no reliable Waiting On
        // choice. Never guess a person or mark the task as unhealthy.
        if(needsWaitingOnReview(status,waiting)&&!candidateIds.has(id)){
          candidateIds.add(id);
          reviewCandidates.push({
            key:source.key,label:source.label,reviewKind:source.reviewKind,
            task_id:id,name:String(task.name||'(untitled)').slice(0,220),
            url:safeLink(task),status:status.slice(0,64)
          });
        }
        continue;
      }
      const product=roadmapRoots?roadmapProduct(task,roadmapRoots):null;
      found.add(id);
      items.push({
        key:source.key,label:source.label,reviewKind:source.reviewKind,
        task_id:id,name:String(task.name||'(untitled)').slice(0,220),
        url:safeLink(task),waiting_on:waiting,
        ...(roadmapRoots?{product_id:product?String(product.id):'',
          product_name:product?String(product.name||'').trim().slice(0,240):''}:{}),
        status:status.slice(0,64),
        health:['red','amber','green'].includes(scoredRow?.health)?
          scoredRow.health:'unscored',
        due_date:core.dayISO_(task.due_date)||'',
        is_parked:Boolean(scoredRow?.is_parked)||
          ['paused','hold - do not make','on hold'].includes(status)
      });
    }
  }
  const healthRank={red:0,amber:1,unscored:2,green:3};
  items.sort((a,b)=>SOURCES.findIndex(s=>s.key===a.key)-
       SOURCES.findIndex(s=>s.key===b.key)||
    (healthRank[a.health]??4)-(healthRank[b.health]??4)||
    (a.due_date||'9999-12-31').localeCompare(b.due_date||'9999-12-31')||
    a.name.localeCompare(b.name));
  return{source:'explicit-waiting-on',synced_at:stamp,items,people:teamPeople,
    // Keep candidate list separate. It is a review queue, never a health flag.
    review_candidates:reviewCandidates.filter(row=>!found.has(row.task_id)),
    scanned_sources:SOURCES.filter(x=>Array.isArray(feeds?.[x.key]?.tasks)).length};
}
module.exports={SOURCES,needsWaitingOnReview,collect};
