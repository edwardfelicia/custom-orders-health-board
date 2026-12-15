/* Portfolio view over the existing authenticated ClickUp snapshot.
 * Never reads external data, changes ClickUp, or changes health scoring.
 * Red/amber health counts always include genuine unresolved warnings; Reviewed is tracked separately.
 */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFOverview=api;
}(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const SOURCES=[
    {key:'guild',label:'The Guild',reviewKind:'mold'},
    {key:'custom',label:'Custom Orders',reviewKind:'custom'},
    {key:'roadmap',label:'Product Roadmap',reviewKind:'roadmap'},
    {key:'improvements',label:'Improvement Initiatives',reviewKind:'improvements'},
    {key:'adhoc',label:'Ad Hoc Tasks',reviewKind:'adhoc'}
  ];
  // Roadmap priority is after Custom Orders and before Improvements.
  const workstreamRank={guild:0,custom:1,roadmap:2,improvements:3,adhoc:4};
  const weight={red:0,amber:1,green:2};
  const priorityRank={urgent:0,high:1,normal:2,low:3};
  function uniqueActive_(rows) {
    const seen=new Set();
    return (Array.isArray(rows)?rows:[]).filter(function(o){
      if(!o||!o.task_id||o.is_terminal||o.is_parked)return false;
      const id=String(o.task_id);
      if(seen.has(id))return false;
      seen.add(id);
      return true;
    });
  }
  function getSource_(board,key) {
    if(!board)return null;
    if(key==='custom') {
      if(!Array.isArray(board.orders)||!Array.isArray(board.closeout))return null;
      return uniqueActive_([].concat(board.orders,board.closeout));
    }
    if(key==='guild')return board.mold_tracker&&Array.isArray(board.mold_tracker.orders)?
      uniqueActive_(board.mold_tracker.orders):null;
    const s=board.workstreams&&board.workstreams[key];
    return s&&Array.isArray(s.orders)?uniqueActive_(s.orders):null;
  }
  function comparePriority_(a,b) {
    const stream=(workstreamRank[a.key]??99)-(workstreamRank[b.key]??99);
    if(stream)return stream;
    if(a.key==='roadmap'&&b.key==='roadmap'){
      const launch=(a.order.launch_rank??999999)-(b.order.launch_rank??999999);
      if(launch)return launch;
    }
    const h=(weight[a.health]??99)-(weight[b.health]??99);
    if(h)return h;
    const due=(a.due_date||'9999-12-31').localeCompare(b.due_date||'9999-12-31');
    if(due)return due;
    const p=(priorityRank[a.priority]??5)-(priorityRank[b.priority]??5);
    if(p)return p;
    return String(a.order.name||'').localeCompare(String(b.order.name||''))||
      a.key.localeCompare(b.key);
  }
  function build(board,isReviewed,initiative) {
    const hide=typeof isReviewed==='function'?isReviewed:function(){return false;};
    const sources=[],priorities=[];
    const totals={red:0,amber:0,green:0,active:0,reviewed:0,unscored:0,
      available:0,unavailable:0,parked:Array.isArray(board&&board.parked)?board.parked.length:0};
    for(const src of SOURCES) {
      const rawRows=getSource_(board,src.key);
      const focused=src.key==='improvements'&&initiative&&initiative.available;
      // A planned or externally blocked initiative is not a personal alert.
      // Its original ClickUp health stays intact in the source workstream.
      const rows=focused?(initiative.focus?[initiative.focus]:[]):rawRows;
      const found=rawRows!==null;
      const status={key:src.key,label:src.label,reviewKind:src.reviewKind,available:found,
        red:0,amber:0,green:0,active:0,reviewed:0,unscored:0,
        queued:focused?initiative.counts.queued:0,
        waiting:focused?initiative.counts.waiting:0,
        sourceActive:found?rawRows.length:0,
        focused:Boolean(focused)};
      if(!found){totals.unavailable++;sources.push(status);continue;}
      totals.available++;
      status.active=rows.length;
      if(focused){
        // An initiative is optional WIP, not an overdue personnel score.
        // Count the explicit single WIP item, but do NOT convert ClickUp
        // checkpoint health to personal red/amber/green alerts.
        totals.active+=status.active;
        sources.push(status);
        continue;
      }
      for(const item of rows) {
        const health=item.health;
        if(health==='green')status.green++;
        else if(health==='red'||health==='amber'){
          status[health]++;
          const reviewed=Boolean(hide(src.reviewKind,String(item.task_id),item));
          if(reviewed)status.reviewed++;
          priorities.push({key:src.key,label:src.label,reviewKind:src.reviewKind,
              order:item,health,reviewed,priority:item.priority||'',
              due_date:item.due_date||'',reason:(item.flags||[])
                .filter(f=>f&&f.severity===health).map(f=>f.reason).filter(Boolean)[0]||
                (item.flags||[]).map(f=>f&&f.reason).filter(Boolean)[0]||
                'Check the live ClickUp task to verify the warning.'});
        } else status.unscored++;
      }
      for(const key of ['red','amber','green','active','reviewed','unscored'])totals[key]+=status[key];
      sources.push(status);
    }
    priorities.sort(comparePriority_);
    return {sources,totals,priorities};
  }
  return {SOURCES,build};
}));
