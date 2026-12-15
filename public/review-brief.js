/* Client-side, read-only short investigation brief; no external calls. */
(function(root,factory){
 'use strict';const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.NFReviewBrief=api;
}(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const val=x=>x===null||x===undefined||x===''?'Not verified':String(x);
 const cleanId=id=>/^[A-Za-z0-9_-]{1,90}$/.test(String(id||''))?String(id):'';
 function quick({task,kind,product,siblings=[],alerts=[],coverageComplete,action,syncedAt}={}){
  if(!task||!cleanId(task.task_id))throw Error('Missing verified task ID');
  const group=Boolean(product),stream=group?'Product Roadmap':
   ({order:'Custom Orders',mold:'The Guild',roadmap:'Product Roadmap',
     adhoc:'Ad Hoc Tasks',improvements:'Improvement Initiatives'})[kind]||val(kind);
  const flags=(Array.isArray(task.flags)?task.flags:[]).map(f=>
   val(f.severity).toUpperCase()+' '+val(f.id)+': '+val(f.reason));
  const lines=[
   'QUICK INVESTIGATION — dashboard SNAPSHOT, not a verified live ClickUp review.',
   'Workstream: '+stream,
   (group?'Parent product: ':'Task: ')+val(task.name),
   'ClickUp task ID: '+cleanId(task.task_id),
   'Open exact ClickUp task: https://app.clickup.com/t/'+cleanId(task.task_id),
   'Snapshot status: '+val(task.status),
   'Snapshot health: '+val(task.health),
   'Snapshot Waiting On: '+val(task.waiting_on),
   'Snapshot assignees: '+(Array.isArray(task.assignees)&&task.assignees.length?
    task.assignees.map(x=>val(x.name)).join(', '):'Not verified'),
   'Snapshot due/checkpoint: '+val(task.due_date),
   'Snapshot last synced: '+val(syncedAt),
   'Dashboard flags: '+(flags.join('; ')||'None supplied')
  ];
  if(action)lines.push('Internal action classification: '+val(action.group)+
   ' | Basis: '+val(action.evidence)+' | Next internal review: '+val(action.nextReview));
  if(group){
   const rows=Array.isArray(siblings)?siblings:[],items=Array.isArray(alerts)?alerts:[];
   lines.push('Launch cohort: '+val(product.target_launch)+
    ' | Project Progress: '+val(product.project_progress)+
    ' | Child-list coverage: '+(coverageComplete===true?'complete synced list':'PARTIAL/UNVERIFIED')+
    ' | Synced child records: '+rows.length+' | Selected alerts: '+items.length,
    'Snapshot child task index (independently verify in ClickUp):');
   lines.push(...rows.slice(0,65).map((t,i)=>(i+1)+'. '+val(t.name)+
    ' | ID '+val(t.task_id)+' | status '+val(t.status)+
    ' | health '+val(t.health)+' | Waiting On '+val(t.waiting_on)));
   if(rows.length>65)lines.push('Child task index truncated; retrieve omitted tasks from ClickUp.');
  }
  lines.push('','INVESTIGATION CHECKLIST — READ ONLY until explicit user approval:',
   '1. Open the exact live ClickUp task. Check description, fields, assignees, comments, replies, attachments, timestamps, relevant subtasks and dependencies.',
   '2. Verify previous communication and unresolved Assigned Comments before suggesting outreach. Never duplicate requests or infer contact from Waiting On alone.',
   '3. Consult the authorized workstream Playbook, relevant emails and Shopify records only when needed and accessible. Disclose missing sources; never invent policy, payment, approval or evidence.',
   '4. Classify warnings as valid, stale ClickUp data, missing verification or possible dashboard-rule mismatch. Identify the actual next action, owner, and justified check-back.',
   '5. For product reviews, evaluate each deliverable independently and route proposed comments to the correct child task/thread. Consolidate related requests, but allow separate comments to the same person when distinct tasks justify them.',
   '6. For each action-requesting draft, identify the verified recipient, exact ClickUp destination and Assigned Comment action. An @mention is not an assignment; avoid duplicate pending assignments.',
   '7. Final answer: exactly 1. Status Summary, 2. Recommendation, 3. Drafts, 4. Action Summary. Provide brief evidence, draft destinations, proposed field updates and approval status.',
   '8. STOP for explicit user approval before any ClickUp edit, comment, assignment, message, closure or dashboard scheduling. Re-read saved changes after approval.',
   'Quick mode is shorter than Full Investigation. Live evidence and authorized Playbooks take priority over this dashboard snapshot.'
  );
  return lines.join('\n');
 }
 return {quick,cleanId};
}));
