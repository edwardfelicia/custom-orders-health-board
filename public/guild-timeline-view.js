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
    return ['AT RISK','DELAYED','CRITICAL'].includes(s)?'risk':s==='ON TRACK'?'track':'unknown';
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
  function gantt(model){
    const p=model.parameters||{},list=model.items||[];
    const start=days(p.project_start),end=days(p.fulfillment_target);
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
      list.slice().sort(riskSort).map(item=>
        '<div class="guild-gantt-line"><span title="'+esc(item.product)+'">'+esc(item.product)+'</span><div class="guild-gantt-lane">'+
          overlays()+blocks(item)+'</div></div>').join('')+
      '</div></div>'+
      '<p class="guild-gantt-legend"><span class="mold">Mold</span><span class="sample">Sample</span><span class="production">Production</span>'+
      '<span class="pack">Pack</span><span class="ship">Sea shipping</span><span class="cny">CNY pause</span><span class="deadline">Boat deadline</span></p>';
  }
  function table(model){
    const rows=(model.items||[]).slice().sort(riskSort);
    return '<div class="guild-timeline-table-wrap" role="region" aria-label="Production product schedule" tabindex="0">'+
      '<table class="guild-timeline-table"><thead><tr><th>Product</th><th>Sheet health</th><th>Status</th><th>Quantity</th>'+
      '<th>Start</th><th>Production end</th><th>On boat</th><th>Arrival</th><th>Boat buffer</th><th>Open items / source notes</th></tr></thead><tbody>'+
      rows.map(item=>'<tr><td><strong>'+esc(item.product)+'</strong></td>'+
        '<td><span class="guild-risk-pill '+statusClass(item.health)+'">'+esc(item.health)+'</span></td>'+
        '<td>'+esc(item.status||'Unknown')+'</td><td>'+esc(item.quantity==null?'—':Number(item.quantity).toLocaleString('en-US'))+'</td>'+
        '<td>'+esc(pretty(item.start))+'</td><td>'+esc(pretty(item.production_end))+'</td>'+
        '<td>'+esc(pretty(item.on_boat))+'</td><td>'+esc(pretty(item.arrival))+'</td>'+
        '<td>'+esc(item.buffer_to_boat_days==null?'Unknown':item.buffer_to_boat_days+'d')+'</td>'+
        '<td class="guild-timeline-notes">'+esc(item.notes||'No sheet notes')+'</td></tr>').join('')+
      '</tbody></table></div>';
  }
  function render(model){
    if(!model||!['ok','stale'].includes(model.status)||!Array.isArray(model.items)||!model.items.length){
      return {status:'<div class="guild-timeline-unavailable" role="status"><strong>Production sheet not connected yet.</strong><br>'+
        'The ClickUp Mold &amp; Sample Tracker remains available. This is a separate read-only planning source. '+
        'An authorized service-account Viewer share and GitHub Actions source configuration are required before timeline data can appear.</div>',
        summary:'',chart:'',table:''};
    }
    const p=model.parameters||{},c=model.counts||{},stale=model.status==='stale';
    const dates='Boat deadline: <strong>'+esc(pretty(p.boat_deadline))+'</strong> · Fulfillment target: <strong>'+
      esc(pretty(p.fulfillment_target))+'</strong> · Factory CNY pause: <strong>'+
      esc(pretty(p.cny_start))+' – '+esc(pretty(p.cny_end))+'</strong>';
    const sourceLink=/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]+\/edit/.test(model.sheet_url||'')?
      '<a href="'+esc(model.sheet_url)+'" target="_blank" rel="noopener noreferrer">Open planning sheet ↗</a>':'';
    const status='<p class="guild-timeline-source '+(stale?'stale':'')+'" role="status">'+
      (stale?'<strong>Stale planning snapshot.</strong> The latest sheet read failed; these are previous values, not verified current milestones. ':
        '<strong>Planning source connected.</strong> ')+
      'Last successful sheet read: '+esc(pretty(String(model.read_at||'').slice(0,10)))+
      '. '+sourceLink+'</p>';
    const summary='<div class="guild-timeline-kpis" aria-label="Planning sheet summaries">'+
      '<div><strong>'+esc(c.products??model.items.length)+'</strong><span>Sheet products</span></div>'+
      '<div class="guild-timeline-kpi-risk"><strong>'+esc(c.at_risk??0)+'</strong><span>At risk in sheet</span></div>'+
      '<div><strong>'+esc(c.on_track??0)+'</strong><span>On track in sheet</span></div>'+
      '<div><strong>'+esc(c.unscored??0)+'</strong><span>Unscored in sheet</span></div></div>'+
      '<p class="guild-timeline-dates">'+dates+'</p>';
    return {status,summary,chart:gantt(model),table:table(model)};
  }
  return{render,gantt,table,riskSort,pretty};
}));
