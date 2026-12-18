/* Private reference-only Decision Register view.
 * Deterministic IDs, no model calls, no writes or automatic suppression.
 * A nonmatching register is NOT proof that an issue was never handled.
 */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.NFDecisionRegisterView=api;
}(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const keyRx=/^(custom|guild|roadmap|improvements|adhoc):[A-Za-z0-9_-]{1,90}$/;
 const idRx=/^D-\d{8}-[A-Za-z0-9_-]{1,55}$/;
 const statusRx=/^(Pending|Approved|In progress|Waiting|Completed|Blocked|Skipped|Superseded)$/;
 const safeMs=t=>{const v=Date.parse(String(t||''));return Number.isFinite(v)?v:NaN;};
 const nonnegative=v=>Number.isInteger(v)&&v>=0?v:0;
 function state(summary,nowMs=Date.now()){
   if(!summary||summary.schema!==2||summary.status!=='ready'||
      !Array.isArray(summary.records))return{status:'unavailable',reason:summary?.reason||'not_loaded',records:[]};
   const read=safeMs(summary.read_at),age=nowMs-read;
   if(!Number.isFinite(read)||age< -10*60000||age>3*3600000)
     return{status:'stale',reason:'register_snapshot_old',records:[]};
   if(summary.records.length>300)return{status:'unavailable',reason:'too_many_records',records:[]};
   const valid=summary.records.every(r=>r&&idRx.test(String(r.id||''))&&
     (r.key===''||keyRx.test(String(r.key||'')))&&statusRx.test(String(r.status||'')));
   if(!valid)return{status:'unavailable',reason:'invalid_projection',records:[]};
   return{status:'ready',read_at:summary.read_at,records:summary.records,
     linked:nonnegative(summary.counts?.linked),
     unlinked:nonnegative(summary.counts?.unlinked),
     crossChannel:nonnegative(summary.counts?.cross_channel),
     external:nonnegative(summary.counts?.external),
     ambiguous:nonnegative(summary.counts?.ambiguous)};
 }
 function byTask(summary,key,nowMs=Date.now()){
   const view=state(summary,nowMs);
   if(view.status!=='ready'||!keyRx.test(String(key||'')))return [];
   return view.records.filter(r=>r.key===key).slice(0,12);
 }
 function issueContext(summary,key,nowMs=Date.now(),sourceTask=null){
   const matching=byTask(summary,key,nowMs);
   if(!matching.length)return null;
   const outstanding=matching.filter(r=>!['Completed','Skipped','Superseded'].includes(r.status));
   const current=outstanding[0]||matching[0],acts=current.actions||{};
   const points=[];
   // A completed DECISION or notification action is not a closed ClickUp task.
   // Show this only when the exact task exists in an independently refreshed
   // five-feed ClickUp snapshot. Do not infer status from register prose.
   const liveStatus=String(sourceTask?.status??'').trim().slice(0,85);
   const terminal=/^(done|complete|completed|closed|cancelled|canceled|archived)$/i;
   const openTask=sourceTask?.verified===true&&!!liveStatus&&!terminal.test(liveStatus);
   const completedDecision=matching.some(r=>r.status==='Completed');
   if(completedDecision&&openTask)points.push(
     'A registered decision was marked Completed, but ClickUp task is still "'+
     liveStatus+'". The completed item may be only one action; verify remaining work.');
   if(current.material_change)points.push('Register evidence/recommendation revision changed; recheck the current source.');
   if(current.trigger?.kind==='due')points.push('A machine-readable registered trigger is due. Verify current contact before following up.');
   if(current.trigger?.kind==='unstructured')points.push('Next trigger needs manual interpretation; not automatically overdue.');
   if(nonnegative(acts.proposed))points.push(acts.proposed+' proposed action(s), not authorized by their register status.');
   if(nonnegative(acts.unknown))points.push('Unknown/unproven outcome: confirm live evidence before any retry.');
   if(nonnegative(acts.deferred))points.push('Deferred action remains distinct from skipped or completed work.');
   if(current.has_alternative)points.push('Alternative or preference recorded; review the private register before deciding.');
   if(current.has_verified_acknowledgment)points.push('Acknowledgment evidence was recorded; check the original thread before repeating a response.');
   const checked=safeMs(current.last_verified);
   if(!Number.isFinite(checked))
     points.push('No parseable per-decision verification timestamp; inspect source evidence.');
   else if(nowMs-checked>7*86400000)
     points.push('Decision evidence last checked over seven days ago; verify material facts live.');
   if(current.has_conflict)points.push('Conflicting evidence or guidance recorded; compare original sources.');
   if(current.confidence==='Low'||current.confidence==='Blocked')points.push('Evidence confidence is limited; investigate before execution.');
   if(current.status==='Completed')points.push('Register records completion, but live ClickUp health is independent.');
   if(!points.length)points.push('Existing tracked decision. Reuse verified work where unchanged; recheck latest ClickUp evidence.');
   if(matching.length>1)points.push('Several distinct decisions share this task; do not merge their obligations.');
   return{
     count:matching.length,id:String(current.id),status:String(current.status),
     openTaskConflict:completedDecision&&openTask,
     priority:String(current.priority||'Unspecified'),
     summary:'Existing registered '+(matching.length===1?'decision':'decisions')+
       ' · '+String(current.status||'Unknown'),
     points:points.slice(0,7),
     pending:outstanding.length>0,
     due:outstanding.some(r=>r.trigger?.kind==='due'),
     materialChange:outstanding.some(r=>r.material_change),
     hasAlternative:matching.some(r=>r.has_alternative)
   };
 }
 function summaryLabel(summary,nowMs=Date.now()){
   const view=state(summary,nowMs);
   if(view.status==='stale')return{status:'stale',
     text:'Decision reference stale. Existing ClickUp checks remain authoritative; duplicates cannot be ruled out.'};
   if(view.status!=='ready')return{status:'unavailable',
     text:'Decision reference unavailable or not configured. No assumption of complete cross-channel coverage.'};
   return{status:'ready',
     text:'Private decision reference checked ('+
       new Date(safeMs(view.read_at)).toISOString().slice(0,16).replace('T',' ')+' UTC) · '+
       view.linked+' verified ClickUp task match'+(view.linked===1?'':'es')+
       (view.crossChannel?' · '+view.crossChannel+' linked from Gmail decisions':'')+
       (view.external?' · '+view.external+' outside the five dashboard feeds':'')+
       (view.ambiguous?' · '+view.ambiguous+' ambiguous, not linked':'')+
       (view.unlinked&&!view.external&&!view.ambiguous?
         ' · '+view.unlinked+' without a verified task match':'')+
       '. Gmail messages were not re-read; no match does not prove no prior contact.'};
 }
 return{state,byTask,issueContext,summaryLabel};
}));
