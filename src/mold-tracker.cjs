/** The Guild Mold & Sample Tracker (ClickUp list 901329093756).
 * This is a separate workflow from New Custom Orders. Its own Waiting On
 * dropdown exists for coordination, but payment and production-stage rules
 * from New Custom Orders do not apply here.
 * Copy only task metadata, never descriptions, comments, files or contacts.
 */
const core=require('./board-core.cjs');
const actions=require('./action-metadata.cjs');
const LIST_ID='901329093756';
const STATUSES=['not yet started','in progress','complete'];
const HEALTH_RANK={red:0,amber:1,green:2,closed:3};
function normalizeTask_(task,stamp,definitions){
  if (!task || !task.id) throw new Error('Mold & Sample task is missing its ID');
  const url=String(task.url||'');
  const status=String(task.status?.status||'').trim().toLowerCase();
  return {
    task_id:String(task.id),
    name:String(task.name||'(untitled)'),
    url:/^https:\/\/app\.clickup\.com\//.test(url)?url:'https://app.clickup.com/t/'+encodeURIComponent(task.id),
    status,
    due_date:core.clickUpDateISO_(task.due_date),
    updated_at:core.dateTimeISO_(task.date_updated),
    priority:String(task.priority?.priority||''),
    ...actions.decorate_(task,definitions),
    is_terminal:status==='complete',
    synced_at:stamp
  };
}
function scoreTask_(task,today){
  const o={...task},flags=[];
  const flag=(id,severity,reason)=>flags.push({id,severity,reason});
  const dayDiff=core.daysBetween_(today,o.due_date);
  const updateDay=o.updated_at?core.dayISO_(o.updated_at):'';
  const daysSinceUpdate=core.daysBetween_(updateDay,today);
  o.days_since_update=daysSinceUpdate;
  o.is_terminal=o.status==='complete';
  if (o.is_terminal) {
    o.flags=[];o.health='closed';
    return o;
  }
  if (!STATUSES.includes(o.status))flag('M5','red','Unrecognized tracker status; review ClickUp');
  // A past target date remains actionable until a mold/sample task is complete.
  if (dayDiff!==null&&dayDiff<0) flag('M1','red','Target date is '+(-dayDiff)+' days past; confirm next milestone');
  else if(dayDiff!==null&&dayDiff<=2) flag('M2','amber','Target date in '+dayDiff+' days');
  if (!o.due_date)flag('M3','amber','Set a target or next review date');
  // Adapted from this ClickUp list's Freshness formula: a future due date is
  // on track; otherwise nudge after 4 days, escalate after 8 days.
  if (dayDiff===null||dayDiff<0) {
    if(daysSinceUpdate===null) flag('M4','amber','Last activity date not available');
    else if(daysSinceUpdate>=8) flag('M4','red','No ClickUp update for '+daysSinceUpdate+' days');
    else if(daysSinceUpdate>=4) flag('M4','amber','No ClickUp update for '+daysSinceUpdate+' days');
  }
  o.flags=flags;
  o.health=flags.some(f=>f.severity==='red')?'red':flags.length?'amber':'green';
  return o;
}
function rank_(a,b){
  const diff=(HEALTH_RANK[a.health]??4)-(HEALTH_RANK[b.health]??4);
  if(diff)return diff;
  const byDue=(a.due_date||'9999-12-31').localeCompare(b.due_date||'9999-12-31');
  if(byDue)return byDue;
  const pr={urgent:0,high:1,normal:2,low:3};
  return (pr[a.priority]??4)-(pr[b.priority]??4)||String(a.name).localeCompare(String(b.name));
}
module.exports={LIST_ID,normalizeTask_,scoreTask_,rank_};
