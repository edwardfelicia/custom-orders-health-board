/* Executive synthesis from existing read-only projections. No requests, writes, or invented ownership. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.NFCommandCenter=api;
}(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const STREAMS=['guild','custom','roadmap','improvements','adhoc'];
 const names={guild:'The Guild',custom:'Custom Orders',roadmap:'Product Roadmap',
  improvements:'Improvement Initiatives',adhoc:'Ad Hoc Tasks'};
 const playbooks={
  guild:'Confirm production evidence, the responsible handoff, and any release approval. Planning dates alone are not approval.',
  custom:'Verify customer commitments, actual approval, current Waiting On and the next customer-facing obligation.',
  roadmap:'Check parent-product dependencies, launch quarter, blocked child tasks and the latest approval before any launch action.',
  improvements:'Check the single selected initiative; the backlog and paused work are not individual overdue alerts.',
  adhoc:'Verify the current assignee, deadline and outstanding request before recommending a reminder.'
 };
 function confidence(board,daily,nowMs){
  const raw=board?.meta?.last_sync||'',ms=Date.parse(raw);
  const now=Number.isFinite(nowMs)?nowMs:Date.now();
  const age=Number.isFinite(ms)?now-ms:NaN;
  const minutes=Number.isFinite(age)?Math.max(0,Math.floor(age/60000)):null;
  if(!raw||!Number.isFinite(ms))return{status:'unknown',title:'No verified sync',detail:'Open a current authenticated snapshot before acting.',minutes};
  if(board?.meta?.latest_result==='error'||board?.meta?.stale===true)
   return{status:'error',title:'Sync failed or flagged stale',detail:'Last successful snapshot may be outdated; verify live ClickUp.',minutes};
  if(daily?.status==='partial'||!STREAMS.every(k=>
    board?.meta?.source_sync?.some(x=>x.key===k&&x.last_success===raw&&Number.isInteger(x.tasks_read))))
   return{status:'partial',title:'Incomplete source coverage',detail:'One or more workstreams lack a verified current read. No all-clear.',minutes};
  if(age< -10*60000||age>=180*60000||daily?.status==='stale')
   return{status:'stale',title:'Snapshot too old',detail:'A page refresh is not a new ClickUp sync. Verify source freshness.',minutes};
  if(age>=60*60000)return{status:'overdue',title:'Sync overdue',detail:'Expected approximately every 30 minutes. Check GitHub sync workflow.',minutes};
  if(age>=45*60000)return{status:'delayed',title:'Sync delayed',detail:'Current snapshot may lag ClickUp. Verify time-sensitive actions.',minutes};
  if(daily?.status!=='ready')return{status:'unknown',title:'Verification incomplete',detail:'The daily brief is not currently verified.',minutes};
  return{status:'ready',title:'Five sources verified',detail:'Read-only snapshot; messages, approvals and live task status still need verification.',minutes};
 }
 function build(input={}){
  const board=input.board||{},daily=input.daily||{},portfolio=input.portfolio||{},
    followup=input.followup||{},nowMs=input.nowMs;
  const trust=confidence(board,daily,nowMs);
  const verified=daily.status==='ready'&&trust.status==='ready';
  const legacyCards=[
   {key:'priorities',name:'Review next',value:daily.status==='ready'?
     String((daily.priorities||[]).length):'—',
     detail:daily.status==='ready'?'Ranked checks, not assumed personal approvals.':
       'Requires a complete recent source.',href:'#daily-brief-section'},
   {key:'waiting',name:'Waiting on others',value:followup.sourceReady&&
     !followup.unavailable?String(followup.totals?.waiting||0):'—',
     detail:'Existing recorded holds; not necessarily tasks for you.',href:'#followup-auto-section'},
   {key:'changed',name:'New changes',value:daily.changesVerified?
     String((daily.counts?.new||0)+(daily.counts?.updated||0)):'—',
     detail:daily.changesVerified?'Compared across complete source syncs.':
       'Needs two complete verified syncs.',href:'#smart-changes-section'},
   {key:'risk',name:'Open red alerts',value:portfolio.totals?.unavailable===0?
     String(portfolio.totals.red||0):'—',
     detail:'Health warnings include reviewed items; verify actual ownership.',href:'#focus-section'}
  ];
  const cc=daily.coordination?.counts;
  const ready=verified&&daily.coordination?.sourceReady===true;
  const risk=portfolio.totals?.unavailable===0?String((portfolio.totals.red||0)+(portfolio.totals.amber||0)):'—';
  const cards=cc?[
   {key:'priorities',name:'Needs attention',value:ready?String(cc.attention+cc.urgentCoverage):'—',
    detail:ready?(cc.attention+' obligations · '+cc.urgentCoverage+' urgent evidence checks · up to 3 next'):'Verify the source; no all-clear.',href:'#daily-brief-section'},
   {key:'waiting',name:'Tracked / waiting',value:ready?String(cc.tracked):'—',
    detail:ready?(cc.handled+' handled waits · '+(cc.scheduled+(cc.assignedWaits||0))+' scheduled · '+cc.reviewed+' temporarily reviewed'):'Coverage must be verified.',href:'#catch-all-summary'},
   {key:'gaps',name:'Other evidence gaps',value:ready?String(cc.coverage-cc.urgentCoverage):'—',
    detail:ready?((cc.inventoryReviews||0)?cc.inventoryReviews+' Inventory checks; other targeted evidence checks, not new assignments.':'Targeted evidence checks, not new assignments.'):'Verify the source once.',href:'#catch-all-summary'},
   {key:'risk',name:'All open risks',value:risk,detail:'Red / amber task alerts, including tracked and reviewed items.',href:'#focus-section'}
  ]:legacyCards;
  return{trust,cards,verified,
   summary:trust.status==='ready'&&cc?
     (cc.approval+' existing approvals stay with their original operation. '+
      (daily.coordination.coverageComplete?'Use the immediate shortlist; open risks remain visible.':'Coverage is limited; an empty shortlist is not an all-clear.')):
     trust.status==='ready'?
     (daily.priorities?.length?
       'Review the highest-impact verified exceptions first. Most other work can remain in its workstream.':
       'No new verified brief priorities; unresolved Waiting On and health warnings can still exist.'):
     'Source confidence is limited. Do not treat an empty brief as an all-clear.',
   sources:(portfolio.sources||[]).filter(s=>STREAMS.includes(s.key)).map(s=>({
    key:s.key,name:names[s.key],available:!!s.available,red:s.red||0,amber:s.amber||0
   }))};
 }
 function taskContext(entry,model){
  const key=String(entry?.key||'');
  const found=(model?.priorities||[]).find(p=>p.key+':'+p.order?.task_id===key);
  if(!found)return{found:false,playbook:playbooks[key.split(':')[0]]||
    'Verify exact task evidence before deciding.'};
  const order=found.order||{};
  return{found:true,playbook:playbooks[found.key]||'Verify the current request.',
   status:String(order.status||'Not provided').slice(0,100),
   due:String(order.due_date||'Not provided').slice(0,50),
   waiting:String(order.waiting_on||'Not verified').slice(0,100),
   owner:String(order.owner||(order.assignees||[]).map(x=>x.name).filter(Boolean).join(', ')||
      'Not verified').slice(0,130),
   health:found.health,reason:String(found.reason||'').slice(0,300)};
 }
 return{build,confidence,taskContext,playbooks};
}));
