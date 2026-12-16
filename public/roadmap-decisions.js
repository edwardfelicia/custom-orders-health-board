/* Read-only Product Roadmap dependency candidates and copyable management brief.
 * Dependency links alone are NOT a true schedule critical path: no verified
 * task durations, float, resource calendar, or approved exact launch dates.
 */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.NFRoadmapDecisions=api;
}(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const ID=/^[A-Za-z0-9_-]{1,90}$/;
 const URL=/^https:\/\/app\.clickup\.com\/t\/[A-Za-z0-9_-]{1,90}\/?$/;
 const text=(v,n=180)=>String(v??'').replace(/[\r\n\t]/g,' ').trim().slice(0,n);
 const uniq=xs=>[...new Set(xs)];
 function safeTask(raw,productId){
   const id=text(raw?.task_id,100);
   if(!ID.test(id)||text(raw?.product_id,100)!==productId)return null;
   const depends=raw?.blocking_ids,missing=raw?.missing_dependency_ids;
   const state=text(raw?.dependency_state||'unverified',40).toLowerCase();
   const allowed=['complete','paused','blocked','needs verification','unblocked','unverified'];
   return{id,name:text(raw.name)||'Untitled task',
     url:URL.test(String(raw.url||''))?String(raw.url):'https://app.clickup.com/t/'+id,
     state:allowed.includes(state)?state:'unverified',
     status:text(raw.status,70),dueDate:text(raw.due_date,12),
     assignees:Array.isArray(raw.assignees)?raw.assignees.filter(x=>x&&x.name)
       .map(x=>text(x.name,70)).slice(0,8):[],
     waitingOn:text(raw.waiting_on,70),
     terminal:raw.is_terminal===true,
     blocking:uniq(Array.isArray(depends)?depends.map(x=>text(x,100)).filter(x=>ID.test(x)):[]).slice(0,15),
     missing:uniq(Array.isArray(missing)?missing.map(x=>text(x,100)).filter(x=>ID.test(x)):[]).slice(0,15)};
 }
 function analyze(product,source){
   const productId=text(product?.task_id,100),rows=source?.review_tasks;
   if(!ID.test(productId))return null;
   const hasReview=Array.isArray(rows);
   const base=hasReview?rows:(source?.orders||[]);
   const taskMap=new Map();
   for(const raw of base){
     const task=safeTask(raw,productId);
     if(task&&!taskMap.has(task.id))taskMap.set(task.id,task);
   }
   const tasks=[...taskMap.values()];
   const dependents=new Map(tasks.map(t=>[t.id,[]])),outbound=[],unresolved=new Set(),cycles=new Set();
   for(const t of tasks){
     for(const id of t.missing)unresolved.add(id);
     for(const id of t.blocking){
       const upstream=taskMap.get(id);
       if(!upstream){unresolved.add(id);continue;}
       dependents.get(id).push(t.id);
       outbound.push({from:id,to:t.id});
     }
   }
   // Memoized predecessor paths, with recursion-stack cycle detection.
   const memo=new Map(),active=new Set();
   function pathTo(id){
     if(memo.has(id))return memo.get(id);
     if(active.has(id)){cycles.add(id);return{idChain:[id],cycle:true};}
     const node=taskMap.get(id);
     if(!node)return{idChain:[],cycle:false};
     active.add(id);
     let best={idChain:[id],cycle:false};
     for(const prev of node.blocking){
       if(!taskMap.has(prev))continue;
       const found=pathTo(prev);
       if(found.cycle)best.cycle=true;
       const candidate=found.idChain.includes(id)?found.idChain:[...found.idChain,id];
       if(candidate.length>best.idChain.length)best.idChain=candidate.slice(0,40);
     }
     active.delete(id);memo.set(id,best);return best;
   }
   for(const task of tasks)pathTo(task.id);
   const downstreamMemo=new Map();
   function downstream(id,stack=new Set()){
     if(downstreamMemo.has(id))return downstreamMemo.get(id);
     if(stack.has(id))return new Set();
     const next=new Set(stack);next.add(id);const total=new Set();
     for(const child of dependents.get(id)||[]){
       total.add(child);
       for(const desc of downstream(child,next))total.add(desc);
     }
     downstreamMemo.set(id,total);return total;
   }
   const candidates=tasks.filter(t=>!t.terminal&&t.state!=='paused')
     .map(t=>({...t,unblocks:downstream(t.id).size,chain:pathTo(t.id).idChain,
       cycle:pathTo(t.id).cycle}))
     .sort((a,b)=>b.unblocks-a.unblocks||b.chain.length-a.chain.length||
       ({'needs verification':0,blocked:1,unverified:2,unblocked:3}[a.state]??4)-
       ({'needs verification':0,blocked:1,unverified:2,unblocked:3}[b.state]??4)||
       a.name.localeCompare(b.name)).slice(0,12);
   const coverage=source?.review_task_coverage||{};
   const complete=hasReview&&coverage.complete===true;
   const declared=Number.isInteger(coverage.total)?coverage.total:tasks.length;
   const stateCounts=Object.fromEntries(['unblocked','blocked','needs verification','unverified','paused','complete']
     .map(k=>[k,tasks.filter(t=>t.state===k).length]));
   const cautions=[];
   if(!complete)cautions.push(hasReview?
     'Partial child-task coverage; some dependency links or downstream tasks may be absent.':
     'Full sibling task feed unavailable; using action-ready tasks only. Dependencies cannot be fully reconstructed.');
   if(unresolved.size)cautions.push(unresolved.size+' prerequisite ID(s) missing/outside the available snapshot: '+[...unresolved].slice(0,12).join(', ')+(unresolved.size>12?' (additional IDs omitted)':'')+'. Confirm in live ClickUp.');
   if(cycles.size)cautions.push('Cycle detected in available dependency references; verify the actual ClickUp graph.');
   if(tasks.some(t=>t.state==='unverified'))cautions.push('Some tasks have unverified dependency state.');
   if(!tasks.length)cautions.push('No usable child-task records for this product in the available snapshot.');
   return{product:{id:productId,name:text(product.name),url:URL.test(String(product.url||''))?
       product.url:'https://app.clickup.com/t/'+productId,
       cohort:text(product.target_launch,70)||'Unassigned cohort',
       progress:Number.isFinite(product.project_progress)?product.project_progress:null,
       launchRank:Number.isFinite(product.launch_rank)?product.launch_rank:999999,
       status:text(product.status,70)},
     tasks,taskMap,edges:outbound,candidates,coverage:{complete,shown:tasks.length,total:declared},
     counts:stateCounts,unresolved:[...unresolved].slice(0,30),
     cycles:[...cycles].slice(0,30),cautions};
 }
 function portfolio(source){
   const products=Array.isArray(source?.products)?source.products:[];
   return products.map(product=>analyze(product,source)).filter(Boolean)
    .sort((a,b)=>a.product.launchRank-b.product.launchRank||a.product.name.localeCompare(b.product.name));
 }
 function decisionBrief(analysis,syncedAt){
   if(!analysis)return'';
   const p=analysis.product,lines=[
     'DREW DECISION BRIEF — DRAFT FOR INTERNAL REVIEW (NOT SENT)',
     'Product: '+p.name,'Product ClickUp: '+p.url,
     'Target Launch: '+p.cohort+' (planning cohort only; NOT an approved exact date)',
     'ClickUp Project Progress: '+(p.progress===null?'Not recorded':p.progress+'%'),
     'Snapshot last synced: '+text(syncedAt,80)+'. Live ClickUp MUST be checked before any action.',
     'COVERAGE: '+(analysis.coverage.complete?'Reported sibling snapshot complete':'PARTIAL/UNVERIFIED')+
      ' ('+analysis.coverage.shown+' visible children for this product; '+analysis.coverage.total+' children reported across all products).',
     '',
     '1. VERIFIED SNAPSHOT FACTS (not proof of current live status)',
     'Dependency states in included tasks: '+Object.entries(analysis.counts).map(([k,v])=>k+' '+v).join('; ')+'.',
     'Recorded dependency edges: '+analysis.edges.length+'. Missing/out-of-snapshot prerequisite IDs: '+analysis.unresolved.length+'.'
   ];
   const evidence=analysis.candidates.filter(t=>t.unblocks>0||t.state==='blocked'||
       t.state==='needs verification').slice(0,6);
   if(evidence.length){
     lines.push('Dependency-gate candidates (NOT duration-based critical path):');
     for(const t of evidence){
       const chain=t.chain.map(id=>analysis.taskMap.get(id)?.name||id).join(' -> ');
       lines.push('- '+t.name+' ['+t.state+']; could unblock '+t.unblocks+
         ' known downstream task(s); chain '+chain+
         '; owner '+(t.assignees.join(', ')||'not verified')+
         '; source '+t.url);
     }
   }else lines.push('No confirmed dependency-gate candidate from the available snapshot.');
   lines.push('','2. UNRESOLVED EVIDENCE / RISKS');
   if(analysis.cautions.length)for(const issue of analysis.cautions)lines.push('- '+issue);
   if(analysis.unresolved.length)lines.push('- Missing/out-of-snapshot prerequisite IDs to verify: '+
     analysis.unresolved.join(', '));
   else lines.push('- No additional snapshot coverage issues recorded; still verify live task state.');
   lines.push('','3. QUESTIONS FOR DREW TO CONSIDER (not assigned decisions)');
   const questions=[
     'Which blocker or ownership issue requires your decision, if any, versus normal team coordination?'
   ];
   if(analysis.unresolved.length||analysis.cycles.length||!analysis.coverage.complete)
     questions.push('Can we confirm the missing/uncertain prerequisite links before choosing a sequence?');
   if(analysis.candidates.some(t=>!t.assignees.length))
     questions.push('Who should own the unassigned dependency-gate tasks, according to live ClickUp?');
   if(analysis.candidates.some(t=>t.unblocks>0))
     questions.push('Which verified prerequisite can the responsible owner clear first to release downstream work?');
   questions.push('Does this launch cohort remain appropriate after the live dependency and capacity review?');
   for(const q of questions)lines.push('- '+q);
   lines.push('','4. PROPOSED NEXT STEP / APPROVAL GATE',
     'Investigate the exact linked tasks, owner assignments, existing Assigned Comments and replies; prepare the smallest necessary questions. Do not assume Drew must approve normal operational work.',
     'STOP for explicit user approval before posting any message, Assigned Comment, changing ClickUp or resolving dashboard warnings.',
     'This is a copy-only draft. No message was sent and no task was edited.');
   return lines.join('\n').slice(0,13000);
 }
 function portfolioBrief(source,syncedAt){
   const analyses=portfolio(source);
   const lines=['DREW ROADMAP DECISION DIGEST — COPY-ONLY DRAFT (NOT SENT)',
     'Snapshot sync: '+text(syncedAt,80)+' · Verify all live ClickUp tasks.',
     'Target Launch is a planning COHORT, not a fixed deadline.',
     'Dependency gate candidates are NOT a validated critical path without durations, resource constraints and float.',
     ''];
   if(!analyses.length)lines.push('No scheduled products available in this read-only snapshot.');
   for(const a of analyses.slice(0,8)){
     const p=a.product,gate=a.candidates.find(t=>t.unblocks>0)||a.candidates[0];
     lines.push(p.name+' | '+p.cohort+' | '+p.url,
       '  '+(a.coverage.complete?'Sibling feed marked complete':'PARTIAL sibling coverage')+
       ' · '+a.counts.blocked+' blocked · '+a.counts['needs verification']+' needs verification');
     if(gate)lines.push('  Examine: '+gate.name+' ('+gate.state+') — '+gate.url);
     if(a.cautions.length)lines.push('  Verify: '+a.cautions.join(' '));
   }
   const parked=[...(source?.parking||[]),...(source?.held||[]),...(source?.unscheduled||[])];
   lines.push('','Scheduling review candidates (NOT approved for launch):');
   if(!parked.length)lines.push('None in the available snapshot.');
   else for(const p of parked.slice(0,15))
     lines.push('- '+text(p.name)+' | '+text(p.target_launch,60)+' | '+
       (URL.test(String(p.url||''))?p.url:'https://app.clickup.com/t/'+text(p.task_id,90)));
   if(analyses.length>8||parked.length>15)lines.push('List truncated; open dashboard for remaining products.');
   lines.push('','Questions to REVIEW, not assume approved:',
     '1. Which verified cross-product dependency or missing owner is blocking the next useful deliverable?',
     '2. Which Parking Lot/held/unscheduled item, if any, should be considered for a Target Launch cohort?',
     '3. Which details should be checked live before proposing a decision?',
     'STOP: User must approve recipients and exact message before sending. Never treat copied text as an Assigned Comment or completed ClickUp action.');
   return lines.join('\n').slice(0,16000);
 }
 return{analyze,portfolio,decisionBrief,portfolioBrief,safeTask};
}));
