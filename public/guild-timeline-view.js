/* Pure, DOM-independent, XSS-safe Guild planning renderer.
 * Source is a separate Google Sheet, not ClickUp task health or evidence of a
 * confirmed factory milestone. Only protected Firestore snapshot is consumed.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFGuildTimelineView=api;
}(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  const pretty=s=>/^\d{4}-\d{2}-\d{2}$/.test(String(s||''))?
    new Date(s+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'}):'—';
  const days=s=>/^\d{4}-\d{2}-\d{2}$/.test(String(s||''))?Date.parse(s+'T00:00:00Z')/86400000:NaN;
  function statusClass(s){
    return ['AT RISK','LATE','DELAYED','CRITICAL'].includes(s)?'risk':
      s==='WATCH'?'watch':s==='ON TRACK'?'track':
      s==='NOT ON THE BOAT'?'excluded':'unknown';
  }
  function riskSort(a,b){
    const rank=x=>statusClass(x.health)==='risk'?0:statusClass(x.health)==='unknown'?1:2;
    return rank(a)-rank(b)||
      (Number.isFinite(a.buffer_to_boat_days)?a.buffer_to_boat_days:9999)-
      (Number.isFinite(b.buffer_to_boat_days)?b.buffer_to_boat_days:9999)||
      String(a.product).localeCompare(String(b.product));
  }
  function monthLabels(start,end){
    const labels=[];
    let dt=new Date(start*86400000);dt.setUTCDate(1);
    for(let n=0;n<15&&dt.getTime()/86400000<=end;n++,dt.setUTCMonth(dt.getUTCMonth()+1)){
      const x=dt.getTime()/86400000;
      labels.push({pct:Math.max(0,Math.min(100,(x-start)*100/(end-start))),
        label:dt.toLocaleDateString('en-US',{month:'short',year:'2-digit',timeZone:'UTC'})});
    }
    return labels;
  }
  function clientItems(model){
    const rows=Array.isArray(model?.items)?model.items.slice():[];
    return model?.source_tab==='Client View'?
      rows.sort((a,b)=>(a.source_row||0)-(b.source_row||0)):rows.sort(riskSort);
  }
  function gantt(model){
    const p=model.parameters||{},list=clientItems(model).filter(item=>
      item.scope==='factory'&&Number.isFinite(days(item.start)));
    const start=days(p.project_start),end=days(p.chart_end||p.fulfillment_target);
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)
      return '<p class="guild-timeline-empty">The spreadsheet has no usable chart date range.</p>';
    const pct=d=>Math.min(100,Math.max(0,(d-start)*100/(end-start)));
    const marks=monthLabels(start,end);
    const markHtml=marks.map(m=>'<span class="guild-gantt-month" style="left:'+m.pct.toFixed(2)+'%">'+esc(m.label)+'</span>').join('');
    const boat=days(p.boat_deadline),cny1=days(p.cny_start),cny2=days(p.cny_end);
    const overlays=()=>{
      let s='';
      if(Number.isFinite(cny1)&&Number.isFinite(cny2)&&cny2>cny1)
        s+='<span class="guild-gantt-cny" style="left:'+pct(cny1).toFixed(2)+'%;width:'+(pct(cny2)-pct(cny1)).toFixed(2)+'%" title="Factory CNY pause"></span>';
      if(Number.isFinite(boat))s+='<span class="guild-gantt-deadline" style="left:'+pct(boat).toFixed(2)+'%" title="Boat deadline"></span>';
      return s;
    };
    const order=['start','mold_end','sample_end','production_end','on_boat','arrival'];
    const types=['mold','sample','production','pack','ship'];
    const blocks=item=>{
      let out='';
      const doneFrom=days(item.done_from),now=days(item.start);
      if(Number.isFinite(doneFrom)&&Number.isFinite(now)&&now>doneFrom){
        out+='<span class="guild-gantt-segment guild-gantt-done" style="left:'+
          pct(doneFrom).toFixed(2)+'%;width:'+(pct(now)-pct(doneFrom)).toFixed(2)+
          '%" title="Work shown as completed in Client View"></span>';
      }
      for(let i=0;i<types.length;i++){
        const a=days(item[order[i]]),b=days(item[order[i+1]]);
        if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a||b<=start||a>=end)continue;
        const left=pct(a),width=Math.max(0,pct(b)-left);
        if(width<0.2)continue;
        out+='<span class="guild-gantt-segment guild-gantt-'+types[i]+'" style="left:'+left.toFixed(2)+'%;width:'+width.toFixed(2)+'%" title="'+
          esc(types[i]+' '+pretty(item[order[i]])+' to '+pretty(item[order[i+1]]))+'"></span>';
      }
      return out;
    };
    return '<div class="guild-gantt-scroll" role="region" aria-label="Planning Gantt chart (horizontally scrollable)" tabindex="0">'+
      '<div class="guild-gantt-chart">'+
      '<div class="guild-gantt-line guild-gantt-header"><strong>Planned product</strong><div class="guild-gantt-lane">'+markHtml+overlays()+'</div></div>'+
      list.map(item=>
        '<div class="guild-gantt-line"><span title="'+esc(item.product)+'">'+esc(item.product)+'</span><div class="guild-gantt-lane">'+
          overlays()+blocks(item)+'</div></div>').join('')+
      '</div></div>'+
      '<p class="guild-gantt-legend"><span class="done">Shown as done</span><span class="mold">Mold</span><span class="sample">Sample</span><span class="production">Production</span>'+
      '<span class="pack">Pack</span><span class="ship">Sea shipping</span><span class="cny">CNY pause</span><span class="deadline">Boat deadline</span></p>';
  }
  function table(model){
    const rows=clientItems(model);
    return '<div class="guild-timeline-table-wrap" role="region" aria-label="Client View product schedule" tabindex="0">'+
      '<table class="guild-timeline-table"><thead><tr>'+
      '<th>Product</th><th>Where it is now</th><th>Expected on the boat</th>'+
      '<th>Days to spare</th><th>Status</th><th>Next step</th></tr></thead><tbody>'+
      rows.map(item=>'<tr><td><strong>'+esc(item.product)+'</strong></td>'+
        '<td>'+esc(item.status||'Not provided')+'</td>'+
        '<td>'+esc(pretty(item.on_boat))+'</td>'+
        '<td>'+esc(item.buffer_to_boat_days==null?'—':item.buffer_to_boat_days)+'</td>'+
        '<td><span class="guild-risk-pill '+statusClass(item.health)+'">'+
          esc(item.sheet_status||'Not provided')+'</span></td>'+
        '<td class="guild-timeline-notes">'+esc(item.notes||'No next step recorded')+
          '</td></tr>').join('')+
      '</tbody></table></div>';
  }
  function render(model){
    // Before the first successful Client View sync, do NOT display the
    // older Timeline-tab Firestore payload as though it came from Client View.
    const ready=model&&['ok','stale'].includes(model.status)&&
      model.source_tab==='Client View'&&Array.isArray(model.items)&&model.items.length;
    if(!ready){
      return {status:'<div class="guild-timeline-unavailable" role="status"><strong>Client View has not been synchronized yet.</strong><br>'+
        'The dashboard will not substitute data from the internal Timeline tab. '+
        'Check the next authorized GitHub Actions read-only sync and the Sheet Viewer permission. '+
        'The separate ClickUp Mold &amp; Sample Tracker remains available.</div>',
        summary:'',chart:'',table:''};
    }
    const p=model.parameters||{},c=model.counts||{},stale=model.status==='stale';
    const dates='Boat deadline: <strong>'+esc(pretty(p.boat_deadline))+'</strong>'+
      (p.latest_arrival?' · Latest planned arrival: <strong>'+
        esc(pretty(p.latest_arrival))+'</strong>':'')+
      (p.cny_start&&p.cny_end?' · Factory CNY pause: <strong>'+
        esc(pretty(p.cny_start))+' – '+esc(pretty(p.cny_end))+'</strong>':'');
    const sourceLink=/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]+\/edit/.test(model.sheet_url||'')?
      '<a href="'+esc(model.sheet_url)+'" target="_blank" rel="noopener noreferrer">Open Client View tab ↗</a>':'';
    const status='<p class="guild-timeline-source '+(stale?'stale':'')+'" role="status">'+
      (stale?'<strong>Stale Client View snapshot.</strong> The latest Sheet read failed; previous Client View values are shown. ':
        '<strong>Source: Client View tab (read-only).</strong> ')+
      'Last successful Sheet read: '+esc(pretty(String(model.read_at||'').slice(0,10)))+
      '. '+sourceLink+'</p>';
    const summary='<div class="guild-timeline-kpis" aria-label="Client View status counts">'+
      '<div><strong>'+esc(c.products??model.items.length)+'</strong><span>Client View products</span></div>'+
      '<div><strong>'+esc(c.on_track??0)+'</strong><span>On track</span></div>'+
      '<div><strong>'+esc(c.watch??0)+'</strong><span>Watch</span></div>'+
      '<div class="guild-timeline-kpi-risk"><strong>'+esc(c.at_risk??0)+'</strong><span>At risk</span></div>'+
      '<div class="guild-timeline-kpi-risk"><strong>'+esc(c.late??0)+'</strong><span>Late</span></div>'+
      '<div><strong>'+esc(c.not_on_boat??0)+'</strong><span>Not on the boat</span></div></div>'+
      '<p class="guild-timeline-dates">'+dates+'</p>'+
      (model.source_updated?'<p class="guild-timeline-updated">'+
        esc(model.source_updated)+'</p>':'');
    return{status,summary,chart:gantt(model),table:table(model)};
  }
  return{render,gantt,table,riskSort,pretty};
}));
