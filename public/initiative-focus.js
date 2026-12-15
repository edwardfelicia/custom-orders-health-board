/* Personal Improvement Initiative WIP policy.
 * One explicitly started initiative; queued and waiting work is NOT graded as
 * personal overdue performance. Actual ClickUp health remains unchanged.
 * Pure projections and state transitions, never writes ClickUp.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFInitiativeFocus=api;
}(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const ID=/^[A-Za-z0-9_-]{1,90}$/;
  const MAX_PAUSED=30;
  const validId=id=>ID.test(String(id||''));
  function pausedIds(prefs){
    const raw=String(prefs&&prefs.initiativePausedIds||'');
    return [...new Set(raw.split(',').filter(validId))].slice(0,MAX_PAUSED);
  }
  function focusId(prefs){
    const id=String(prefs&&prefs.initiativeFocusId||'');
    return validId(id)?id:'';
  }
  const priority={urgent:0,high:1,normal:2,low:3};
  const status={ 'in progress':0,'for review':1,'to do':2 };
  function queueSort(a,b){
    const sa=status[a.status]??3,sb=status[b.status]??3;
    if(sa!==sb)return sa-sb;
    const da=String(a.due_date||'9999-12-31'),db=String(b.due_date||'9999-12-31');
    if(da!==db)return da.localeCompare(db);
    const pa=priority[a.priority]??4,pb=priority[b.priority]??4;
    if(pa!==pb)return pa-pb;
    return String(a.name||'').localeCompare(String(b.name||''))||
      String(a.task_id).localeCompare(String(b.task_id));
  }
  function project(board,prefs){
    const stream=board&&board.workstreams&&board.workstreams.improvements;
    const available=Boolean(stream&&Array.isArray(stream.orders));
    const rows=available?stream.orders.filter(o=>o&&validId(o.task_id)&&
      !o.is_terminal&&!o.is_parked):[];
    const paused=new Set(pausedIds(prefs));
    const waiting=rows.filter(o=>paused.has(String(o.task_id))).sort(queueSort);
    const eligible=rows.filter(o=>!paused.has(String(o.task_id)));
    const selected=focusId(prefs);
    const focus=eligible.find(o=>String(o.task_id)===selected)||null;
    const queue=eligible.filter(o=>!focus||String(o.task_id)!==String(focus.task_id))
      .sort(queueSort);
    const done=Number(stream?.counts?.complete||0);
    const rawCounts={red:rows.filter(o=>o.health==='red').length,
      amber:rows.filter(o=>o.health==='amber').length,
      green:rows.filter(o=>o.health==='green').length};
    return {available,focus,waiting,queue,next:queue[0]||null,
      counts:{focus:focus?1:0,waiting:waiting.length,queued:queue.length,
        complete:Number.isInteger(done)&&done>=0?done:0,sourceActive:rows.length,
        raw:rawCounts}};
  }
  function transition(board,prefs,action,id){
    const current=project(board,prefs),taskId=String(id||'');
    if(!current.available)throw Error('Improvement source is not synchronized.');
    if(!validId(taskId))throw Error('Invalid initiative task identifier.');
    const paused=pausedIds(prefs);
    const active=current.focus&&String(current.focus.task_id);
    if(action==='start'){
      if(active)throw Error('Pause or complete the current initiative before starting another.');
      if(!current.queue.some(o=>String(o.task_id)===taskId))
        throw Error('Only an available queued initiative can be started.');
      return{initiativeFocusId:taskId,initiativePausedIds:paused.join(',')};
    }
    if(action==='pause'){
      if(active!==taskId)throw Error('Only the current initiative can be paused.');
      const next=[...paused.filter(x=>x!==taskId),taskId];
      if(next.length>MAX_PAUSED)throw Error('Too many paused initiatives. Resume one first.');
      return{initiativeFocusId:'',initiativePausedIds:next.join(',')};
    }
    if(action==='defer'){
      // User confirms a real external dependency/hand-off. A queued
      // suggestion need not be falsely marked Started before parking it.
      if(!current.queue.some(o=>String(o.task_id)===taskId))
        throw Error('Only an available queued initiative can be deferred.');
      const next=[...paused,taskId];
      if(next.length>MAX_PAUSED)throw Error('Too many waiting initiatives. Resume one first.');
      return{initiativeFocusId:active||'',initiativePausedIds:next.join(',')};
    }
    if(action==='resume'){
      if(active)throw Error('Pause or complete the current initiative before resuming another.');
      if(!current.waiting.some(o=>String(o.task_id)===taskId))
        throw Error('Only a waiting initiative can be resumed.');
      return{initiativeFocusId:taskId,
        initiativePausedIds:paused.filter(x=>x!==taskId).join(',')};
    }
    throw Error('Unknown improvement action.');
  }
  return{project,transition,focusId,pausedIds,queueSort,validId,MAX_PAUSED};
}));
