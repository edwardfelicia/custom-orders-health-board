/** Read-only Product Roadmap adapter.
 * ClickUp hierarchy and directional task dependencies determine readiness.
 * Target Launch determines product ordering, never a fabricated delivery date.
 * The template and its descendants, parked/held products, blocked tasks,
 * missing dependency evidence, and closed tasks never enter action alerts.
 */
const core=require('./board-core.cjs');
const actions=require('./action-metadata.cjs');
const LIST_ID='901328341270';
const TEMPLATE_ID='86ak8fd13';
const VIEW_URL='https://app.clickup.com/90132418704/v/l/li/901328341270';
const END_STATES=new Set(['done','complete','closed','cancelled']);
const PAUSED_STATES=new Set(['blocked','hold - do not make','on hold']);
const ranking={red:0,amber:1,green:2};
function lower(value){return String(value==null?'':value).trim().toLowerCase();}
function status(task){return lower(task&&task.status&&task.status.status||task&&task.status);}
function finished(task){
  const state=status(task);
  return END_STATES.has(state)||(['done','closed'].includes(lower(task?.status?.type))&&state!=='ready to launch'&&state!=='live');
}
function field(task,name){
  return (Array.isArray(task.custom_fields)?task.custom_fields:[]).find(f=>lower(f.name)===lower(name));
}
function launch(task,definitions){
  const defs=Object.values(definitions||{});
  const definition=defs.find(d=>lower(d.name)==='target launch');
  const f=(Array.isArray(task.custom_fields)?task.custom_fields:[]).find(item=>
    (definition&&String(item.id)===String(definition.id))||lower(item.name)==='target launch');
  const raw=f?.value;
  if(raw===undefined||raw===null||raw==='')return '';
  if(raw&&typeof raw==='object'&&(raw.name||raw.label))return String(raw.name||raw.label).trim();
  // ClickUp list GET returns dropdown option IDs or order indices, unlike the
  // connector's resolved get_task display value. Resolve from the live field definition.
  const options=(definition?.type_config?.options||f?.type_config?.options||[]);
  const optionId=(raw&&typeof raw==='object'?(raw.id??raw.orderindex):raw);
  const option=options.find(o=>String(o.id)===String(optionId)||
    String(o.orderindex)===String(optionId));
  if(option)return String(option.name||option.label||'').trim();
  const literal=String(raw||'').trim();
  if(lower(literal)==='parking lot'||lower(literal)==='on hold'||quarterIndex(literal)!==null)
    return literal;
  return 'Unknown Target Launch option';
}
function progress(task){
  const v=field(task,'Project Progress')?.value;
  const n=Number(v&&typeof v==='object'?v.percent_complete:v);
  return (v!==undefined&&v!==null&&Number.isFinite(n))?Math.max(0,Math.min(100,n)):null;
}
function quarterIndex(text){
  const q=/^Q([1-4])\s+(20\d\d)$/i.exec(text);
  if(q)return Number(q[2])*4+Number(q[1])-1;
  const h=/^Holiday\s+(20\d\d)$/i.exec(text);
  // Holiday is a named Q4 planning cohort, not an exact deadline.
  return h?Number(h[1])*4+3:null;
}
function launchGroup(text){
  const s=lower(text);
  if(s==='parking lot')return 'parking';
  if(s==='on hold')return 'hold';
  if(quarterIndex(text)!==null)return 'scheduled';
  return 'unscheduled';
}
function safeUrl(task){return /^https:\/\/app\.clickup\.com\//.test(String(task.url||''))?
  String(task.url):'https://app.clickup.com/t/'+encodeURIComponent(String(task.id));}
function taskOwner(task){
  return (Array.isArray(task.assignees)?task.assignees:[])
    .map(p=>({id:String(p&&p.id||''),name:String(p&&p.username||'').slice(0,75)}))
    .filter(p=>/^\d{1,30}$/.test(p.id)&&p.name&&!p.name.includes('@')).slice(0,8);
}
function dependencyCheck(task,index){
  if(!Array.isArray(task.dependencies))return{ready:false,unknown:true,waiting:[],missing:[]};
  const all=task.dependencies.filter(d=>String(d&&d.task_id)===String(task.id));
  const ids=[...new Set(all.map(d=>String(d.depends_on||'')).filter(Boolean))];
  const waiting=[],missing=[];
  for(const id of ids){
    const prerequisite=index.get(id);
    if(!prerequisite)missing.push(id);
    else if(!finished(prerequisite))waiting.push(id);
  }
  return{ready:waiting.length===0&&missing.length===0,unknown:missing.length>0,
    waiting,missing};
}
function normalizeTask(task,product,stamp,definitions){
  const assignees=taskOwner(task),date=core.clickUpDateISO_(task.due_date);
  return{task_id:String(task.id),name:String(task.name||'(untitled)').slice(0,240),
    url:safeUrl(task),status:status(task),owner:assignees.map(p=>p.name).join(', '),
    assignees,due_date:date,updated_at:core.dateTimeISO_(task.date_updated),
    waiting_on:actions.waitingOn_(task,definitions),
    next_review_on:'',priority:lower(task.priority&&task.priority.priority),
    product_id:product.task_id,product_name:product.name,
    target_launch:product.target_launch,launch_rank:product.launch_rank,
    project_progress:product.project_progress,workstream:'roadmap',is_terminal:false,
    synced_at:stamp};
}
function score(task,today){
  const o={...task},flags=[];
  const warn=(id,severity,reason)=>flags.push({id,severity,reason});
  const due=core.daysBetween_(today,o.due_date);
  if(due!==null&&due<0)warn('R1','red','ClickUp action checkpoint '+(-due)+' days past. Verify the next move, not a claimed missed launch.');
  else if(due!==null&&due<=2)warn('R2','amber','ClickUp action checkpoint in '+due+' days.');
  if(!o.assignees.length)warn('R3','amber','No confirmed task assignee. Verify who should move this task.');
  if(!o.due_date)warn('R4','amber','No task checkpoint set. Review scheduling without inventing a deadline.');
  // Age is visible as context, not automatic proof of a production delay.
  o.days_since_update=core.daysBetween_(core.dayISO_(o.updated_at),today);
  o.flags=flags;
  o.health=flags.some(f=>f.severity==='red')?'red':flags.length?'amber':'green';
  return o;
}
function compare(a,b){
  if(a.launch_rank!==b.launch_rank)return a.launch_rank-b.launch_rank;
  const risk=(ranking[a.health]??4)-(ranking[b.health]??4);
  if(risk)return risk;
  const due=(a.due_date||'9999-12-31').localeCompare(b.due_date||'9999-12-31');
  if(due)return due;
  return a.product_name.localeCompare(b.product_name)||a.name.localeCompare(b.name);
}
function assemble(tasks,stamp,today,definitions){
  if(!Array.isArray(tasks))throw new Error('Product Roadmap feed is not an array');
  const index=new Map(tasks.filter(x=>x&&x.id).map(x=>[String(x.id),x]));
  const children=new Map();
  for(const task of tasks){
    const id=String(task?.parent||'');
    if(id)children.set(id,(children.get(id)||0)+1);
  }
  const ancestry=new Map();
  function rootFor(task){
    const id=String(task.id);
    if(ancestry.has(id))return ancestry.get(id);
    const path=[],seen=new Set();let cursor=task;
    while(cursor&&cursor.parent){
      const cursorId=String(cursor.id);
      if(seen.has(cursorId)){cursor=null;break;}
      path.push(cursorId);seen.add(cursorId);
      cursor=index.get(String(cursor.parent));
    }
    const root=cursor&&cursor.id?cursor:null;
    for(const k of [...path,id])ancestry.set(k,root);
    return root;
  }
  const rawRoots=tasks.filter(t=>t&&t.id&&!t.parent);
  const roots=rawRoots.filter(t=>String(t.id)!==TEMPLATE_ID);
  const metadata={tasks:tasks.length,roots:rawRoots.length,
    roots_with_launch_field:roots.filter(t=>Boolean(field(t,'Target Launch'))).length,
    resolved_launch_options:roots.filter(t=>launch(t,definitions)!=='Unknown Target Launch option').length};
  const products=[],orders=[],parking=[],held=[],unscheduled=[],verification=[],trend_items=[];
  const counts={products:0,active:0,red:0,amber:0,green:0,blocked:0,
    missing_dependencies:0,parking:0,hold:0,unscheduled:0,complete:0};
  let missingDependencyField=0,missingHierarchy=0;
  const productById=new Map();
  for(const parent of roots){
    if(finished(parent)){counts.complete++;continue;}
    const target=launch(parent,definitions),group=launchGroup(target);
    const product={task_id:String(parent.id),name:String(parent.name||'(untitled)').slice(0,240),
      url:safeUrl(parent),status:status(parent),target_launch:target||'Not assigned',
      launch_group:group,launch_rank:quarterIndex(target)??999999,
      project_progress:progress(parent),actionable:0,red:0,amber:0,green:0,blocked:0,
      needs_verification:0};
    productById.set(product.task_id,product);
    if(group==='parking'){parking.push(product);counts.parking++;}
    else if(group==='hold'){held.push(product);counts.hold++;}
    else if(group==='unscheduled'){unscheduled.push(product);counts.unscheduled++;}
    else{products.push(product);counts.products++;}
  }
  for(const task of tasks){
    if(!task||!task.id||String(task.id)===TEMPLATE_ID)continue;
    const root=rootFor(task);
    if(!root){missingHierarchy++;continue;}
    if(String(root.id)===TEMPLATE_ID||String(task.id)===String(root.id))continue;
    if(children.has(String(task.id)))continue; // Summary phases cannot double-count progress.
    const currentStatus=status(task),taskId=String(task.id);
    if(finished(task)){
      trend_items.push({task_id:taskId,status:currentStatus,
        state:currentStatus==='cancelled'?'cancelled':'complete'});
      continue;
    }
    const product=productById.get(String(root.id));
    if(!product||product.launch_group!=='scheduled'){
      trend_items.push({task_id:taskId,status:currentStatus,state:'excluded'});
      continue;
    }
    if(PAUSED_STATES.has(currentStatus)){
      trend_items.push({task_id:taskId,status:currentStatus,state:'excluded'});
      continue;
    }
    const deps=dependencyCheck(task,index);
    if(!Array.isArray(task.dependencies)){missingDependencyField++;product.needs_verification++;
      trend_items.push({task_id:taskId,status:currentStatus,state:'unknown'});continue;}
    if(deps.unknown){counts.missing_dependencies++;product.needs_verification++;
      trend_items.push({task_id:taskId,status:currentStatus,state:'unknown'});
      if(verification.length<30)verification.push({task_id:String(task.id),product_id:product.task_id,
        product_name:product.name,name:String(task.name||''),reason:'Unresolved prerequisite reference',
        missing:deps.missing.slice(0,5)});
      continue;
    }
    if(!deps.ready){product.blocked++;counts.blocked++;
      trend_items.push({task_id:taskId,status:currentStatus,state:'blocked'});continue;}
    const entry=score(normalizeTask(task,product,stamp,definitions),today);
    orders.push(entry);product.actionable++;product[entry.health]++;counts[entry.health]++;
    trend_items.push({task_id:taskId,status:currentStatus,state:'active',health:entry.health});
  }
  products.sort((a,b)=>a.launch_rank-b.launch_rank||a.name.localeCompare(b.name));
  parking.sort((a,b)=>a.name.localeCompare(b.name));
  held.sort((a,b)=>a.name.localeCompare(b.name));
  unscheduled.sort((a,b)=>a.name.localeCompare(b.name));
  orders.sort(compare);
  counts.active=orders.length;
  // The Focus product review needs siblings that are blocked, not yet ready,
  // green or explicitly complete. The health engine above is untouched.
  // This is a bounded projection from the SAME authorized full ClickUp feed;
  // never fetch Gmail, infer hierarchy or expose private messages.
  const scoredById=new Map(orders.map(o=>[String(o.task_id),o]));
  // Keep the protected board/current Firestore document safely below 1 MiB.
  // Incomplete coverage is explicit in both the card and copied prompt.
  const review_tasks=[],reviewMax=425;
  let reviewTotal=0;
  for(const task of tasks){
    if(!task||!task.id||String(task.id)===TEMPLATE_ID||
       children.has(String(task.id)))continue;
    const root=rootFor(task);
    if(!root||String(root.id)===TEMPLATE_ID||String(root.id)===String(task.id))continue;
    const parent=productById.get(String(root.id));
    if(!parent||parent.launch_group!=='scheduled')continue;
    reviewTotal++;
    if(review_tasks.length>=reviewMax)continue;
    const scored=scoredById.get(String(task.id));
    const ended=finished(task),paused=PAUSED_STATES.has(status(task));
    const deps=!ended&&!paused?dependencyCheck(task,index):null;
    const dependency_state=ended?'complete':paused?'paused':
      deps?.unknown?'needs verification':deps&&!deps.ready?'blocked':
      scored?'unblocked':'unverified';
    const normalized=scored||normalizeTask(task,parent,stamp,definitions);
    review_tasks.push({...normalized,health:scored?scored.health:'unscored',
      flags:scored?scored.flags:[],is_terminal:ended,dependency_state,
      blocking_ids:deps?.waiting?.slice(0,15)||[],
      missing_dependency_ids:deps?.missing?.slice(0,15)||[]});
  }
  review_tasks.sort((a,b)=>a.product_id.localeCompare(b.product_id)||
    Number(a.is_terminal)-Number(b.is_terminal)||
    a.name.localeCompare(b.name)||a.task_id.localeCompare(b.task_id));
  const review_task_coverage={total:reviewTotal,included:review_tasks.length,
    complete:reviewTotal===review_tasks.length};
  return {list_id:LIST_ID,view_url:VIEW_URL,name:'Product Roadmap',
    counts,orders,products,parking,held,unscheduled,verification,trend_items,
    review_tasks,review_task_coverage,source_diagnostics:metadata,
    source_warnings: [
      ...(!review_task_coverage.complete?['Product review sibling list was capped; some task rows are unavailable.']:[]),
      ...(missingDependencyField?['ClickUp list omitted dependency data for '+missingDependencyField+' tasks; they are not treated as ready.']:[]),
      ...(missingHierarchy?['Missing ancestor records for '+missingHierarchy+' tasks; verify the source feed.']:[]),
      ...(counts.missing_dependencies?['Unresolved prerequisite IDs in '+counts.missing_dependencies+' tasks.']:[]),
      ...(unscheduled.some(p=>p.target_launch==='Unknown Target Launch option')?['At least one Target Launch dropdown value could not be resolved; verify field definitions.']:[])
    ],synced_at:stamp};
}
module.exports={LIST_ID,TEMPLATE_ID,VIEW_URL,finished,launch,progress,quarterIndex,
  launchGroup,dependencyCheck,normalizeTask,score,compare,assemble};
