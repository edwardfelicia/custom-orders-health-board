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
const PEOPLE=new Set(['Drew','Vicky','Emily','Arra']);
const TERMINAL=new Set(['complete','completed','done','closed','cancelled',
  'canceled','abandoned','archived']);
function safeLink(task){
  const url=String(task?.url||'');
  return /^https:\/\/app\.clickup\.com\/[^\s<>"']+$/i.test(url)?
    url:'https://app.clickup.com/t/'+encodeURIComponent(String(task?.id||''));
}
function collect(feeds,scored,stamp){
  const found=new Set(),items=[];
  for(const source of SOURCES){
    const entry=feeds?.[source.key],tasks=entry?.tasks;
    if(!Array.isArray(tasks))continue;
    const normalized=scored?.[source.key]||[];
    const lookup=new Map(normalized.map(o=>[String(o.task_id),o]));
    for(const task of tasks){
      const id=String(task?.id||'');
      if(!id||found.has(id))continue;
      const waiting=source.key==='custom'?
        // Custom Orders has an established Waiting On field and decoder.
        actions.waitingOn_(task,entry.definitions):
        actions.waitingOn_(task,entry.definitions);
      if(!PEOPLE.has(waiting))continue;
      const status=String(task.status?.status||'').trim().toLowerCase();
      const type=String(task.status?.type||'').trim().toLowerCase();
      if(TERMINAL.has(status)||type==='closed'||type==='done')continue;
      const scoredRow=lookup.get(id);
      if(scoredRow?.is_terminal)continue;
      found.add(id);
      items.push({
        key:source.key,label:source.label,reviewKind:source.reviewKind,
        task_id:id,name:String(task.name||'(untitled)').slice(0,220),
        url:safeLink(task),waiting_on:waiting,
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
  return{source:'explicit-waiting-on',synced_at:stamp,items,
    scanned_sources:SOURCES.filter(x=>Array.isArray(feeds?.[x.key]?.tasks)).length};
}
module.exports={PEOPLE,SOURCES,collect};
