/**
 * Read-only ClickUp tracking for Ad Hoc Tasks and Improvement Initiatives.
 * Different from Custom Orders (payment gates) and The Guild (mold stages).
 * No raw comments, descriptions, customer records, emails, attachments or credentials.
 * Only a bounded, typed review-target marker may be derived from the existing feed.
 */
const core=require('./board-core.cjs');
const actions=require('./action-metadata.cjs');
const TRACKERS=Object.freeze({
  adhoc:Object.freeze({
    key:'adhoc',list_id:'901327827443',name:'Ad Hoc Tasks',
    view_url:'https://app.clickup.com/90132418704/v/l/6-901327827443-1'
  }),
  improvements:Object.freeze({
    key:'improvements',list_id:'1400670000001914',name:'Improvement Initiatives',
    view_url:'https://app.clickup.com/90132418704/v/l/6-1400670000001914-1'
  })
});
const VALID_STATUSES=new Set(['to do','in progress','for review','complete']);
const rank={red:0,amber:1,green:2,closed:3};
function tracker_(kind) {
  if(!Object.prototype.hasOwnProperty.call(TRACKERS,kind))
    throw new Error('Unknown workstream key');
  return TRACKERS[kind];
}
function normalizeTask_(task,kind,stamp,definitions) {
  tracker_(kind);
  if(!task || !task.id)throw new Error('Workstream task is missing an ID');
  const status=String(task.status&&task.status.status||'').trim().toLowerCase();
  const priority=String(task.priority&&task.priority.priority||'').trim().toLowerCase();
  const url=String(task.url||'');
  // Retain display names only, never assignee emails or account identifiers.
  const names=(Array.isArray(task.assignees)?task.assignees:[])
    .map(a=>String(a&&a.username||'').trim())
    .filter(name=>name&&!name.includes('@')).slice(0,8);
  const normalized={
    task_id:String(task.id),name:String(task.name||'(untitled)'),
    url:/^https:\/\/app\.clickup\.com\//.test(url)?url:
      'https://app.clickup.com/t/'+encodeURIComponent(String(task.id)),
    status,priority,owner:names.join(', '),due_date:core.clickUpDateISO_(task.due_date),
    ...actions.decorate_(task,definitions),
    updated_at:core.dateTimeISO_(task.date_updated),
    is_terminal:status==='complete',synced_at:stamp
  };
  const context=require('./review-context.cjs').sourceReview(task,kind,normalized);
  return context?{...normalized,review_context:context}:normalized;
}
function scoreTask_(input,today) {
  const o={...input},flags=[];
  const flag=(id,severity,reason)=>flags.push({id,severity,reason});
  o.is_terminal=o.status==='complete';
  const due=core.daysBetween_(today,o.due_date);
  const updateDay=o.updated_at?core.dayISO_(o.updated_at):'';
  const age=core.daysBetween_(updateDay,today);
  o.days_since_update=age;
  if(o.is_terminal) {
    o.flags=[];o.health='closed';return o;
  }
  if(!VALID_STATUSES.has(o.status))
    flag('W0','red','Unrecognized ClickUp status; review tracker configuration');
  // A ClickUp due date here is an action checkpoint, not proof of a delayed
  // delivery, missed savings target or supplier commitment.
  if(due!==null && due<0)
    flag('W1','red','ClickUp checkpoint '+(-due)+' days past; verify next action or review date');
  else if(due!==null && due<=2)
    flag('W2','amber','ClickUp checkpoint in '+due+' days');
  if(!o.due_date)flag('W3','amber','No next checkpoint or review date set');
  if(!o.owner)flag('W4','amber','No ClickUp assignee; verify action owner');
  if(o.priority==='urgent'&&!o.due_date)
    flag('W5','red','Urgent task without a scheduled checkpoint');
  if(due===null||due<0) {
    if(age===null)flag('W6','amber','Last ClickUp activity not available');
    else if(age>=8)flag('W6','red','No ClickUp update for '+age+' days; review status');
    else if(age>=4)flag('W6','amber','No ClickUp update for '+age+' days; check next action');
  }
  if(o.status==='for review'&&age!==null&&age>=4&&!(due!==null&&due>2))
    flag('W7','amber','For review: verify decision owner and next review date');
  o.flags=flags;
  o.health=flags.some(f=>f.severity==='red')?'red':flags.length?'amber':'green';
  return o;
}
function prioritySort_(a,b) {
  const diff=(rank[a.health]??4)-(rank[b.health]??4);
  if(diff)return diff;
  const dates=(a.due_date||'9999-12-31').localeCompare(b.due_date||'9999-12-31');
  if(dates)return dates;
  const p={urgent:0,high:1,normal:2,low:3};
  return (p[a.priority]??4)-(p[b.priority]??4)||a.name.localeCompare(b.name);
}
function assemble_(tasks,kind) {
  const def=tracker_(kind);
  const active=tasks.filter(o=>!o.is_terminal).sort(prioritySort_);
  return {
    list_id:def.list_id,name:def.name,view_url:def.view_url,
    counts:{active:active.length,
      red:active.filter(o=>o.health==='red').length,
      amber:active.filter(o=>o.health==='amber').length,
      green:active.filter(o=>o.health==='green').length,
      complete:tasks.length-active.length},
    orders:active
  };
}
module.exports={TRACKERS,normalizeTask_,scoreTask_,prioritySort_,assemble_};
