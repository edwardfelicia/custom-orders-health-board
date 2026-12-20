/* Private decision reference and shared catch-all eligibility. No writes, inbox
 * scans, fuzzy joins, hidden approvals or LLM calls. Health is never modified. */
(function(root,factory){
 const api=factory(root);
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.NFDecisionRegisterView=api;
}(typeof window!=='undefined'?window:globalThis,function(root){
 'use strict';
 const keyRx=/^(custom|guild|roadmap|improvements|adhoc):[A-Za-z0-9_-]{1,90}$/;
 const idRx=/^D-\d{8}-[A-Za-z0-9_-]{1,55}$/;
 const statusRx=/^(Pending|Approved|In progress|Waiting|Completed|Blocked|Skipped|Superseded)$/;
 const safeMs=t=>{const n=Date.parse(String(t||''));return Number.isFinite(n)?n:NaN;};
 const nonnegative=n=>Number.isInteger(n)&&n>=0?n:0;
 let source=null,personal={actions:{},ready:false},latest=null;
 function reset(){source=null;personal={actions:{},ready:false};latest=null;}
 function setSource(value){source=value||null;latest=null;}
 function getSource(){return source;}
 function setPersonal(kind,value,fromCache=false){
  if(kind==='all')personal={actions:value?.actions||{},ready:!fromCache};
  else if(kind==='actions')personal={actions:value||{},ready:!fromCache};
  if(kind==='all'||kind==='actions')latest=null;
 }
 function state(summary,nowMs=Date.now()){
  if(!summary||![2,3].includes(summary.schema)||summary.status!=='ready'||!Array.isArray(summary.records))
   return{status:'unavailable',reason:summary?.reason||'not_loaded',records:[]};
  const age=nowMs-safeMs(summary.read_at);
  if(!Number.isFinite(age)||age< -600000||age>10800000)return{status:'stale',reason:'register_snapshot_old',records:[]};
  if(summary.records.length>300||!summary.records.every(r=>r&&idRx.test(String(r.id||''))&&
    (r.key===''||keyRx.test(String(r.key||'')))&&statusRx.test(String(r.status||''))))
   return{status:'unavailable',reason:'invalid_projection',records:[]};
  return{status:'ready',schema:summary.schema,read_at:summary.read_at,records:summary.records,
   linked:nonnegative(summary.counts?.linked),unlinked:nonnegative(summary.counts?.unlinked),
   crossChannel:nonnegative(summary.counts?.cross_channel),external:nonnegative(summary.counts?.external),
   ambiguous:nonnegative(summary.counts?.ambiguous)};
 }
 function byTask(summary,key,nowMs=Date.now()){
  const v=state(summary,nowMs);return v.status==='ready'&&keyRx.test(String(key||''))?
   v.records.filter(r=>r.key===key):[];
 }
 function issueContext(summary,key,nowMs=Date.now(),sourceTask=null){
  const matches=byTask(summary,key,nowMs);if(!matches.length)return null;
  const outstanding=matches.filter(r=>!['Completed','Skipped','Superseded'].includes(r.status));
  const current=outstanding[0]||matches[0],a=current.actions||{},points=[];
  const status=String(sourceTask?.status||'').trim().slice(0,85);
  const open=sourceTask?.verified===true&&!!status&&!/^(done|complete|completed|closed|cancelled|canceled|archived)$/i.test(status);
  const conflict=matches.some(r=>r.status==='Completed')&&open;
  if(conflict)points.push('A registered decision was marked Completed, but ClickUp task is still "'+status+'". Verify the remaining obligation, not the entire history again.');
  if(current.material_change)points.push('Register evidence/recommendation revision changed; recheck the current source.');
  if(current.trigger?.due_at&&safeMs(current.trigger.due_at)<=nowMs)points.push('A registered check-back is due. Check the existing request before another reminder.');
  if(current.trigger?.kind==='ambiguous-time')points.push('The trigger includes timing that needs interpretation; no due date was invented.');
  if(current.trigger?.kind==='unstructured')points.push('Event-based or unstructured trigger: not automatically overdue. The lead operation checks the original thread.');
  if(nonnegative(a.proposed))points.push(a.proposed+' proposed action(s), not authorized by their register status.');
  if(nonnegative(a.unknown))points.push('Unknown/unproven outcome: reconcile live evidence before retrying.');
  if(nonnegative(a.deferred))points.push('Deferred action remains distinct from skipped or completed work.');
  if(current.has_pending_acknowledgment)points.push('An acknowledgment remains pending in its original thread.');
  if(current.has_alternative)points.push('Alternative or preference recorded; review it before deciding.');
  if(current.has_conflict)points.push('Conflicting evidence or guidance recorded; compare the original sources.');
  if(!Number.isFinite(safeMs(current.last_verified)))points.push('No parseable decision verification timestamp.');
  else if(nowMs-safeMs(current.last_verified)>7*86400000)points.push('Decision evidence is over seven days old; verify material facts.');
  if(!points.length)points.push('Reuse the verified investigation where unchanged; preserve the next owner and trigger.');
  if(matches.length>1)points.push('Separate decisions share this task. Their obligations have not been merged.');
  return{count:matches.length,id:current.id,status:current.status,openTaskConflict:conflict,
   priority:current.priority||'Unspecified',summary:'Existing registered '+(matches.length===1?'decision':'decisions')+' · '+current.status,
   points:points.slice(0,7),pending:outstanding.length>0,
   due:outstanding.some(r=>r.trigger?.due_at&&safeMs(r.trigger.due_at)<=nowMs),
   materialChange:outstanding.some(r=>r.material_change),hasAlternative:matches.some(r=>r.has_alternative)};
 }
 function summaryLabel(summary,nowMs=Date.now()){
  const v=state(summary,nowMs);
  if(v.status==='stale')return{status:'stale',text:'Decision reference stale. Catch-all coverage is incomplete; no all-clear is inferred.'};
  if(v.status!=='ready'){
   const reasons={action_status:'Unsupported action status in the register.',decision_status:'Unsupported decision status in the register.',
    invalid_records:'Register IDs or action links need validation.',layout:'Register columns need validation.',
    coverage:'Register exceeds the bounded coverage limit.',access_or_read_failed:'Private reference could not be read.',
    read_failed:'The last source read failed.',not_configured:'Register connection is not configured.'};
   return{status:'unavailable',text:'Decision reference unavailable. '+(reasons[v.reason]||'Private source is loading or inaccessible.')+
    ' Catch-all coverage is incomplete; this is not proof that prior work was unhandled.'};
  }
  return{status:'ready',text:'Private decision reference checked ('+
   new Date(safeMs(v.read_at)).toISOString().slice(0,16).replace('T',' ')+' UTC) · '+v.linked+
   ' verified ClickUp task match'+(v.linked===1?'':'es')+
   (v.crossChannel?' · '+v.crossChannel+' linked from Gmail decisions':'')+
   (v.external?' · '+v.external+' outside the five dashboard feeds':'')+
   (v.ambiguous?' · '+v.ambiguous+' ambiguous, not linked':'')+
   '. Original inboxes are not re-read; no match does not prove no prior contact.'};
 }
 function taskKey(item){return String(item?.key||'')+':'+String(item?.order?.task_id||'');}
 function token(item){const o=item?.order||{};return JSON.stringify([taskKey(item),o.status,o.due_date,item?.health,
  o.waiting_on,o.updated_at,o.date_updated,o.next_review_on,o.is_terminal,item?.reviewed,o.priority,o.review_context,(o.flags||[]).map(f=>[f.id,f.severity,f.reason])]);}
 function validDay(s){return /^\d{4}-\d{2}-\d{2}$/.test(s||'')&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&
  new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;}
 function assess(summary,item,options={}){
  const now=Number.isFinite(options.nowMs)?options.nowMs:Date.now(),v=state(summary,now);
  const key=taskKey(item),records=v.records.filter(r=>r.key===key),event=options.event;
  const o=item?.order||{},dueDay=validDay(o.due_date)?o.due_date:'',today=options.todayET||'';
  const context=o.review_context||{},suggested=item?.key==='adhoc'&&context.kind==='suggested-review'&&context.review_on===dueDay&&!!dueDay;
  const inventory=suggested&&context.specialist==='inventory';
  const critical=/^(urgent|critical|1)$/i.test(String(o.priority?.id??o.priority?.priority??o.priority??''))||
   records.some(r=>r.risk==='Critical'||r.priority==='Critical')||(o.flags||[]).some(f=>f.id==='W0'||f.id==='W5');
  const urgentEvidence=options.sourceFresh!==false&&!o.is_terminal&&
   (Boolean(!suggested&&dueDay&&today&&dueDay<=today)||critical);
  const result=(lane,code,reason,rank=5)=>({key,lane,code,reason,rank,token:token(item),
   urgentCheck:lane==='coverage'&&Boolean(urgentEvidence),
   attentionType:lane!=='attention'?'':(['due','deadline','checkback','uncovered-due'].includes(code)?'due-check':
    ['conflict','scope','plan','outcome'].includes(code)?'decision-check':'change-check'),
   decisionIds:records.map(r=>r.id),leads:[...new Set(records.map(r=>r.lead_operation||'Unspecified'))],
   specialist:inventory?'Inventory':'',pendingProposals:records.reduce((n,r)=>n+(r.actions?.proposed||0),0),
   reviewOn:validDay(context.review_on)?context.review_on:'',
   eventWait:records.some(r=>r.trigger?.kind==='unstructured'),hasAlternative:records.some(r=>r.has_alternative)});
  if(options.sourceFresh===false)return result('coverage','source','ClickUp coverage is incomplete. Verify the source before deciding.',0);
  if(records.some(r=>(r.actions?.unknown||0)+(r.actions?.executing||0)+(r.actions?.failed||0)>0))
   return result('attention','outcome','An action outcome is uncertain. Reconcile it without re-executing.',0);
  const taskUpdated=safeMs(o.updated_at||o.date_updated);
  // A dated assigned clarification must be independently corroborated.
  // Preserve each decision, conflict and gated proposal; do not declare
  // completion or waive an independent deadline, approval or new event.
  const proof=records.filter(r=>r.binding?.unchanged===true&&r.binding?.anchor&&
    safeMs(r.binding.task_updated_at)===taskUpdated&&safeMs(r.binding.verified_at)>=taskUpdated&&
    r.assigned_reply_verified_at?.slice(0,10)===context.contact_on&&
    r.review_context_verified_at?.slice(0,10)===context.contact_on&&
    safeMs(r.review_context_verified_at)>=taskUpdated&&
    safeMs(r.assigned_reply_verified_at)<=now&&safeMs(r.review_context_verified_at)<=now&&
    now-safeMs(r.binding.verified_at)<=7*86400000)
    .sort((a,b)=>safeMs(b.binding.verified_at)-safeMs(a.binding.verified_at))[0];
  const assignedWait=v.status==='ready'&&v.schema===3&&item?.key==='custom'&&context.kind==='assigned-checkback'&&
    validDay(context.contact_on)&&validDay(context.review_on)&&context.review_on>today&&context.contact_on<=today&&
    context.review_on===(o.next_review_on||dueDay)&&!critical&&!urgentEvidence&&!!proof&&
    !event?.exception&&records.every(r=>r.status==='Waiting'&&r.has_evidence&&r.has_waiting_owner&&
      r.waiting_owner_matches_source===true&&r.trigger_waits_for_owner===true&&r.has_substantive_outcome&&!r.duplicate_action_key&&
      !(r.actions?.unknown||r.actions?.executing||r.actions?.failed||r.actions?.blocked||r.actions?.approved||r.has_pending_acknowledgment)&&
      (!(r.actions?.proposed)||r.proposals_wait_for_reply===true)&&
      Number.isFinite(safeMs(r.updated_at))&&safeMs(r.updated_at)<=safeMs(proof.binding.verified_at)+60000&&
      (!r.trigger?.due_at||safeMs(r.trigger.due_at)>now));
  if(records.some(r=>r.has_conflict)&&!assignedWait)return result('attention','conflict','Conflicting evidence remains recorded. Reuse the existing decision and resolve only the conflict.',1);
  const changedSinceReference=records.some(r=>r.binding?.anchor&&Number.isFinite(taskUpdated)&&
   taskUpdated!==safeMs(r.binding.task_updated_at));
  if(!assignedWait&&(changedSinceReference||records.some(r=>r.binding?.anchor&&r.binding?.unchanged===false)))
   return result('attention','changed','Evidence changed since the recorded review. Check only the changed facts and remaining obligation.',1);
  if(records.some(r=>r.trigger?.due_at&&safeMs(r.trigger.due_at)<=now&&!['Completed','Skipped','Superseded'].includes(r.status)))
   return result('attention','due','A recorded commitment/check-back is due. Reuse the previous investigation.',1);
  if(!suggested&&records.some(r=>r.binding?.task_due_at&&safeMs(r.binding.task_due_at)<=now&&
      safeMs(r.binding.task_due_at)>safeMs(r.binding.verified_at)))
   return result('attention','deadline','The task deadline passed after the last verified review.',0);
  if(event&&['checkback','reply'].includes(event.kind))return result('attention',event.kind,event.reason,1);
  const manual=options.personalReady&&options.manual||{},review=validDay(manual.review)?manual.review:
   validDay(o.next_review_on)?o.next_review_on:'';
  const groupReview=options.personalReady&&validDay(options.groupReview)?options.groupReview:'';
  const checkbacks=[review,groupReview].filter(Boolean).sort();
  if(checkbacks[0]&&today&&checkbacks[0]<=today)return result('attention','checkback','An explicitly scheduled internal review is due.',1);
  if(assignedWait)return result('tracked','assigned-wait',
    'Assigned clarification already verified. Await the existing reply or review on '+context.review_on+
    '. Unresolved conflicts and reply-gated proposals remain open; no approval or completion inferred.',9);
  const current=records.length>0&&v.schema===3&&records.every(r=>r.binding?.unchanged===true&&r.has_evidence&&
   Number.isFinite(taskUpdated)&&taskUpdated===safeMs(r.binding.task_updated_at)&&
   taskUpdated<=safeMs(r.binding.verified_at)&&
   Number.isFinite(safeMs(r.binding.verified_at))&&now-safeMs(r.binding.verified_at)<=7*86400000);
  // Never quiet a newer observed event behind a cached approval or waiting plan.
  if(event?.exception&&safeMs(options.eventObservedAt)>safeMs(summary?.read_at))
   return result('attention','new',event.reason||'New evidence arrived after the decision reference was read.',2);
  if(current&&records.some(r=>r.has_pending_acknowledgment||(r.actions?.proposed||0)+(r.actions?.approved||0)>0))
   return result('approval','approval','Existing approval/acknowledgment remains with its lead operation. Reuse its action IDs; do not create another proposal.',2);
  const quiet=current&&records.every(r=>['Waiting','In progress'].includes(r.status)&&r.has_waiting_owner&&
   ['future','unstructured'].includes(r.trigger?.kind)&&r.has_substantive_outcome&&!r.duplicate_action_key&&
   !(r.actions?.blocked||0)&&!(r.actions?.unknown||0)&&!(r.actions?.executing||0)&&!(r.actions?.failed||0)&&
   !(r.actions?.proposed||0)&&!(r.actions?.approved||0)&&!r.has_pending_acknowledgment);
  if(quiet)return result('tracked','handled','Previously handled; source facts unchanged. Waiting on the recorded owner/trigger, not a new investigation.',9);
  if(event?.exception)return result('attention','new',event.reason||'A new material exception needs a bounded check.',2);
  if(checkbacks[0]&&today&&checkbacks[0]>today&&!urgentEvidence)
   return result('tracked','scheduled','An explicit future check-back is scheduled; source risk remains visible in All open risks.',9);
  if(item?.reviewed&&!urgentEvidence)return result('tracked','reviewed','Temporarily Reviewed in this dashboard. This is not operational completion.',9);
  if(records.some(r=>r.status==='Completed')&&!o.is_terminal)
   return result('attention','scope','A decision was completed, but the task is still open. Check the specific remaining obligation or needed record correction.',3);
  if(suggested&&!critical&&v.status==='ready')return result('coverage',inventory?'inventory-review':'suggested-review',
    inventory?'Inventory intake: reconcile existing PO/restock or meeting evidence first. The date is a suggested internal review target, not a verified external deadline.':
     'Suggested internal review target: confirm the next action or actual external commitment; not a new emergency.',5);
  if(v.status!=='ready')return result('coverage','register','Prior decision coverage is unavailable. Do not repeat outreach or infer that this issue is new.',4);
  if(records.length)return result('coverage','evidence','A prior decision exists, but its current scope, trigger or verification is incomplete. Use a short evidence check, not a fresh full investigation.',4);
  if(dueDay&&today&&dueDay<=today)return result('attention','uncovered-due','A due task has no matching verified outcome/check-back. Check the uncovered obligation.',3);
  const noOwner=(!o.waiting_on||/^(none|nobody|unknown|unassigned)$/i.test(o.waiting_on))&&
   !(o.assignees||[]).some(a=>a&&/^\d{1,30}$/.test(String(a.id||'')));
  if(!dueDay&&!review&&noOwner)return result('attention','plan','Active warning has no due date, next checkpoint or clear next owner. Verify the necessary plan once.',4);
  return result('coverage','uncovered',
   'No current issue-level review evidence covers this warning. Verify only the missing decision or commitment.',4);
 }
 function immediate(row){return row?.lane==='attention'||(row?.lane==='coverage'&&row.urgentCheck===true);}
 function plan(input={}){
  const summary=Object.prototype.hasOwnProperty.call(input,'reference')?input.reference:source;
  const opts={nowMs:input.nowMs,todayET:input.todayET,sourceFresh:input.sourceFresh,
   personalReady:input.personalReady??personal.ready,eventObservedAt:input.eventObservedAt};
  const events=new Map((input.events||[]).map(x=>[x.key,x]));
  const manual=input.personalActions||personal.actions||{};
  const seenKeys=new Set();
  const rows=(input.priorities||[]).filter(x=>{
   const key=taskKey(x);if(!keyRx.test(key)||seenKeys.has(key))return false;seenKeys.add(key);return true;
  }).map(item=>{
   const a=assess(summary,item,{...opts,event:events.get(taskKey(item)),manual:manual[taskKey(item)],
    groupReview:manual[input.productReviewKeys?.[taskKey(item)]]?.review});
   return{...a,title:String(item.order?.name||'ClickUp task'),due:item.order?.due_date||'',item};
  });
  const rank=(a,b)=>Number(immediate(b))-Number(immediate(a))||a.rank-b.rank||(a.item.health==='red'?0:1)-(b.item.health==='red'?0:1)||
   (a.due||'9999-12-31').localeCompare(b.due||'9999-12-31')||a.key.localeCompare(b.key);
  rows.sort(rank);
  const status=state(summary,opts.nowMs);
  const counts={attention:0,tracked:0,approval:0,coverage:0,urgentCoverage:0,handled:0,scheduled:0,reviewed:0,
   dueChecks:0,decisionChecks:0,changeChecks:0,assignedWaits:0,inventoryReviews:0,suggestedReviews:0};
  for(const row of rows){
   counts[row.lane]++;
   if(row.urgentCheck)counts.urgentCoverage++;
   if(row.lane==='tracked'&&['handled','scheduled','reviewed'].includes(row.code))counts[row.code]++;
   if(row.code==='assigned-wait')counts.assignedWaits++;
   if(row.code==='inventory-review')counts.inventoryReviews++;
   if(row.code==='suggested-review')counts.suggestedReviews++;
   if(row.attentionType==='due-check')counts.dueChecks++;
   if(row.attentionType==='decision-check')counts.decisionChecks++;
   if(row.attentionType==='change-check')counts.changeChecks++;
  }
  const model={rows,byKey:new Map(rows.map(x=>[x.key,x])),referenceStatus:status.status,
   sourceReady:input.sourceFresh!==false,
   coverageComplete:status.status==='ready'&&status.schema===3&&input.sourceFresh!==false&&
    !rows.some(x=>x.lane==='coverage'||x.eventWait||x.code==='assigned-wait')&&status.unlinked===0,
   counts,
   external:status.unlinked||0,externalRecords:status.records.filter(r=>!r.key).map(r=>({
    id:r.id,status:r.status,lead:r.lead_operation||'Unspecified',
    uncertain:(r.actions?.unknown||0)+(r.actions?.executing||0)+(r.actions?.failed||0)>0,
    pending:(r.actions?.proposed||0)+(r.actions?.approved||0)>0||r.has_pending_acknowledgment===true,
    due:!!r.trigger?.due_at&&safeMs(r.trigger.due_at)<=(opts.nowMs||Date.now())})),
   readAt:status.read_at||'',asOf:Date.now()};
  if(input.publish===true){latest=model;renderCoordination(model);}
  return model;
 }
 function needsRefresh(items=[]){return !latest||Date.now()-latest.asOf>=180000||
  items.some(item=>latest.byKey.get(taskKey(item))?.token!==token(item));}
 function assessmentFor(item){
  const found=latest?.byKey?.get(taskKey(item));
  // A missing or expired assessment must not restore the old inbox-like queue.
  return found&&found.token===token(item)&&!needsRefresh()?found:
   {key:taskKey(item),lane:'coverage',code:'assessment',urgentCheck:false,
    reason:'Classification needs refresh; do not treat this warning as a new obligation.'};
 }
 function renderCoordination(model){
  if(!root?.document)return;
  const doc=root.document,reference=doc.getElementById('decision-register-reference');
  if(!reference)return;
  let panel=doc.getElementById('catch-all-summary');
  if(!panel){panel=doc.createElement('details');panel.id='catch-all-summary';panel.className='command-sources';
   panel.setAttribute('aria-label','Cross-operation catch-all coverage');reference.after(panel);}
  const wasOpen=panel.open,openGroups=new Set(Array.from(panel.querySelectorAll('details[data-group][open]'),el=>el.dataset.group));
  panel.replaceChildren();panel.open=wasOpen;
  const c=model.counts;
  const heading=doc.createElement('summary');
  heading.textContent=c.attention+' need attention now · '+c.tracked+' tracked / waiting · '+
   c.approval+' existing approvals · '+c.coverage+' evidence gaps'+
   (c.urgentCoverage?' ('+c.urgentCoverage+' urgent checks)':'');panel.append(heading);
  const note=doc.createElement('p');note.textContent='Daily Brief and default Focus show immediate obligations or independently urgent evidence checks. '+
   'Ordinary gaps are not new work. Existing approvals stay with their lead operation; open risks remain visible. '+
   (model.coverageComplete?'':'Coverage is limited; this is not an all-clear.');panel.append(note);
  if(!model.sourceReady||model.referenceStatus!=='ready'){
   const warning=doc.createElement('p');warning.className='catch-all-source-warning';
   warning.textContent=!model.sourceReady?
    'ClickUp coverage is incomplete. Verify the source once; task-level warnings below are not newly assigned work.':
    'Shared Decision Register reference is '+model.referenceStatus+'. Verify the source once, not each affected item. Independent urgent deadlines may still need a targeted check.';
   panel.append(warning);
  }
  const groups=[['attention','Immediate obligations'],['tracked','Tracked / waiting'],['approval','Existing approvals'],['coverage','Evidence gaps / targeted checks']];
  for(const [lane,label] of groups){
   const rows=model.rows.filter(x=>x.lane===lane);
   if(!rows.length)continue;
   const group=doc.createElement('details');group.className='catch-all-lane';group.dataset.group=lane;group.open=openGroups.has(lane);
   const h=doc.createElement('summary');h.textContent=label+' — '+rows.length;group.append(h);
   const reasons=new Map();
   for(const row of rows){
    const bucket=reasons.get(row.code)||{reason:row.reason,rows:[]};bucket.rows.push(row);reasons.set(row.code,bucket);
   }
   for(const [code,bucket] of reasons){
    const sub=doc.createElement('details');sub.className='catch-all-reason';sub.dataset.group=lane+':'+code;sub.open=openGroups.has(sub.dataset.group);
    const title=doc.createElement('summary');title.textContent=bucket.rows.length+' · '+bucket.reason;sub.append(title);
    for(const row of bucket.rows.slice(0,100)){
     const p=doc.createElement('p'),a=doc.createElement('a');
     a.href='https://app.clickup.com/t/'+row.key.split(':')[1];a.target='_blank';a.rel='noopener noreferrer';a.textContent=row.title;
     p.append(a,doc.createTextNode(' — '+(row.item.label||row.item.key)+(row.urgentCheck?' · Urgent evidence check':'')+
      (row.decisionIds.length?' · '+row.decisionIds.join(', ')+' / '+row.leads.join(', '):'')+
      (row.pendingProposals?' · '+row.pendingProposals+' proposed actions remain open':'')+
      (row.specialist?' · '+row.specialist+' review':'')+(row.code==='assigned-wait'?' · Check-back '+row.reviewOn:'')));
     sub.append(p);
    }
    if(bucket.rows.length>100){const p=doc.createElement('p');p.textContent=(bucket.rows.length-100)+' more available in the existing workstream and Focus filters.';sub.append(p);}
    group.append(sub);
   }
   panel.append(group);
  }
  if(model.external){const p=doc.createElement('p');p.textContent=model.external+' register references are outside the five tracked task feeds or not uniquely matched. No Inventory rescan was launched.';panel.append(p);
   for(const row of model.externalRecords.slice(0,12)){const p=doc.createElement('p');
    p.textContent=row.id+' / '+row.lead+' / '+row.status+' - '+(row.uncertain?'Outcome needs reconciliation':
     row.due?'Registered trigger due':row.pending?'Existing approval remains pending':'Use the lead operation checkpoint; no task match inferred');panel.append(p);}
   if(model.external>12){const p=doc.createElement('p');p.textContent='Further external references remain in the register; this is a bounded summary.';panel.append(p);}
  }
 }
 function coordinateBrief(input,base){
  if(!base){latest=null;return base;}
  const rows=(input.portfolioPriorities||[]).slice(),seen=new Set(rows.map(taskKey));
  const events=base.status==='ready'?(base.exceptions||[]):[];
  for(const e of events)if(keyRx.test(e.key)&&!seen.has(e.key)){
   rows.push({key:e.key.split(':')[0],health:e.health,reviewed:false,label:e.workstream,
    order:{task_id:e.key.split(':')[1],url:e.url,name:e.title,waiting_on:e.person,status:''}});seen.add(e.key);
  }
  const args={priorities:rows,events,sourceFresh:base.status==='ready',nowMs:input.nowMs,todayET:input.todayET,
   eventObservedAt:input.board?.meta?.last_sync,
   personalReady:input.privateReady&&personal.ready,productReviewKeys:input.productReviewKeys,publish:!!root?.document};
  if(Object.prototype.hasOwnProperty.call(input,'reference'))args.reference=input.reference;
  if(input.personalActions){args.personalActions=input.personalActions;args.personalReady=true;}
  const coordinated=plan(args);
  const coordination={counts:coordinated.counts,coverageComplete:coordinated.coverageComplete,
   referenceStatus:coordinated.referenceStatus,sourceReady:coordinated.sourceReady,external:coordinated.external};
  if(base.status!=='ready')return{...base,coordination};
  const eligible=coordinated.rows.filter(immediate);
  const existing=new Map([...(base.priorities||[]),...events].map(e=>[e.key,e]));
  const priorities=eligible.slice(0,3).map(r=>{
   const previous=existing.get(r.key),o=r.item.order||{};
   const item={kind:previous?.kind||'catch-all',key:r.key,url:'https://app.clickup.com/t/'+r.key.split(':')[1],
    title:o.name||previous?.title||'ClickUp task',person:o.waiting_on||previous?.person||'',workstream:r.item.label||r.item.key,
    reason:r.reason,health:r.item.health,priority:r.rank,exception:previous?.exception===true,
    // Keep the existing optional copy-only shortcut only for an independently
    // eligible NEW candidate. Never turn a recorded approval into fresh outreach.
    canCopy:r.code==='new'&&previous?.canCopy===true&&r.decisionIds.length===0,
    catchAllCode:r.code,catchAllLane:r.lane,attentionType:r.attentionType};
   item.nextAction={lane:'verify',label:r.lane==='coverage'?'Urgent evidence check':
    r.attentionType==='due-check'?'Check the due obligation':r.attentionType==='decision-check'?'Verify the decision or blocker':'Review the material change',
    next:r.reason,basis:r.decisionIds.length?'Existing decision: '+r.decisionIds.join(', ')+'. Do not restart verified work.':
     'No sufficient current issue-level outcome is available. A missing match is not proof of no prior contact.'};
   return item;
  });
  const active=new Set(eligible.map(x=>x.key));
  const exceptions=events.filter(e=>active.has(e.key));
  return{...base,priorities,exceptions,quiet:eligible.length===0,
   counts:{...base.counts,due:exceptions.filter(x=>x.kind==='checkback').length,
    replies:exceptions.filter(x=>x.kind==='reply').length,critical:priorities.filter(x=>x.kind==='critical').length},
   canNotify:exceptions.length>0,notificationKeys:exceptions.map(x=>x.kind+':'+x.key),
   coordination,
   note:'Catch-all: reuse verified outcomes; separate non-urgent evidence gaps from changed or due obligations. '+
    'Maximum three, never a quota. Original inboxes and event triggers are not independently monitored.'};
 }
 function coordinatedSummary(model,legacy){
  if(!model?.coordination)return typeof legacy==='function'?legacy(model):model?.note||'Source verification required.';
  const c=model.coordination.counts,n=c.attention+c.urgentCoverage;
  if(model.status!=='ready')return (model.note||'ClickUp source verification required.')+
   ' '+c.coverage+' source-dependent evidence gaps, not new tasks.';
  const newCount=(model.exceptions||[]).length;
  const changeNote=newCount?newCount+' items may need attention from new evidence. ':
   !model.changesVerified?'No verified new exceptions yet; source comparison is building. ':'';
  const prefix=n?n+' immediate checks ('+c.attention+' obligations; '+c.urgentCoverage+' urgent evidence checks). '+
   (n>3?(n-3)+' more remain beyond the top three. ':''):
   'No additional dashboard decisions identified within available coverage. ';
  const detail=c.tracked+' tracked / waiting; '+c.approval+' existing approvals; '+
   (c.coverage-c.urgentCoverage)+' other evidence gaps. '+(c.inventoryReviews?c.inventoryReviews+' for Inventory reconciliation. ':'')+(model.coordination.referenceStatus!=='ready'?
    'Verify the shared reference source rather than repeating each investigation. ':'');
  return changeNote+prefix+detail+
   (model.coordination.external?' '+model.coordination.external+' external/unmatched references need their lead operation.':'')+
   (model.coordination.coverageComplete?'':' Coverage is limited; this is not a cross-channel all-clear.');
 }
 // Adapter installed before board-app captures these existing APIs. Keeping the
 // pure builders intact preserves legacy workstream/notification behavior and
 // avoids adding another board, write path or provider call.
 if(root?.document&&root.NFDailyBrief&&!root.NFDailyBrief.coordinated){
  const daily=root.NFDailyBrief,build=daily.build,summary=daily.summary;
  daily.build=input=>coordinateBrief(input,build(input));
  daily.summary=model=>coordinatedSummary(model,summary);
  daily.coordinated=true;
 }
 return{state,byTask,issueContext,summaryLabel,setSource,getSource,setPersonal,hasPersonalReady:()=>personal.ready,reset,assess,plan,assessmentFor,needsRefresh,immediate,
  coordinateBrief,coordinatedSummary};
}));
