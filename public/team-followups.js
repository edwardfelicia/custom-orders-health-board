/* Read-only, evidence-based coordination across ClickUp workstreams.
 * The dashboard NEVER sends a message, edits ClickUp or invents task ownership.
 * Custom Orders: exact Waiting On person. Other workstreams: sole named assignee.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFTeamFollowups=api;
}(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const PEOPLE=Object.freeze(['Drew','Vicky','Emily','Arra']);
  function personName(name){
    return PEOPLE.find(person=>person.toLowerCase()===String(name||'').trim().toLowerCase())||null;
  }
  function verified(item,person){
    const o=item.order||{};
    if(item.key==='custom')
      return String(o.waiting_on||'').trim().toLowerCase()===person.toLowerCase();
    const assignees=Array.isArray(o.assignees)?o.assignees:[];
    if(assignees.length!==1)return false;
    const first=String(assignees[0]?.name||'').trim().split(/\s+/)[0];
    return first.toLowerCase()===person.toLowerCase();
  }
  function select(board,portfolio,isReviewed,person='Vicky'){
    const who=personName(person);
    if(!who)return{person:'',items:[],eligible:0,unavailable:5};
    if(!board||!portfolio||typeof portfolio.build!=='function')
      return{person:who,items:[],eligible:0,unavailable:5};
    const model=portfolio.build(board,isReviewed);
    const seen=new Set(),all=[];
    // Portfolio sorts Guild > Custom > Roadmap > Improvements > Ad Hoc.
    for(const item of model.priorities){
      const o=item.order||{},id=String(o.task_id||'');
      if(!id||item.reviewed||!verified(item,who)||seen.has(id))continue;
      if(!/^https:\/\/app\.clickup\.com\/[^\s<>"']+$/i.test(String(o.url||'')))continue;
      seen.add(id);
      all.push(item);
    }
    return{person:who,items:all.slice(0,10),eligible:all.length,
      unavailable:model.totals.unavailable};
  }
  function message(result){
    const who=personName(result?.person)||'Vicky';
    const chosen=(Array.isArray(result?.items)?result.items:[]).slice(0,10);
    if(!chosen.length)return'';
    const lines=[
      'Hi '+who+'! Hope you are doing well.',
      '',
      'I am clearing a few priority ClickUp follow-ups that are marked as waiting on you or assigned to you. When you have a chance, could you please share the latest status? If anything is already resolved or needs clarification, just let me know.',
      ''
    ];
    chosen.forEach((item,i)=>{
      const name=String(item.order?.name||'Untitled task').replace(/[\r\n]+/g,' ').trim();
      const label=String(item.label||'ClickUp');
      lines.push((i+1)+'. ['+label+'] '+name);
      lines.push(String(item.order?.url||''));
    });
    lines.push('','Thank you, '+who+'!');
    return lines.join('\n');
  }
  return{PEOPLE,personName,verified,select,message};
}));
