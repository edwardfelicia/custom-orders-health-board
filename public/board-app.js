(function () {
  'use strict';
  const state = {board:null, stage:'', parkedOpen:false, tab:'today', guildTab:'today', workspace:'overview', overviewShowAll:false, followupPerson:'', focusKey:'',focusIndex:0,focusChoice:'',focusUserSelected:false,essentialsOnly:false};
  const portfolio=window.NFOverview;
  const teamFollowups=window.NFTeamFollowups;
  const followupComposer=window.NFFollowupComposer;
  const followupTracker=window.NFFollowupTracker;
  const followupAutopilot=window.NFFollowupAutopilot;
  const changeBriefView=window.NFChangeBriefView;
  const dailyBriefCore=window.NFDailyBrief;
  const commandCenter=window.NFCommandCenter;
  const decisionRegisterView=window.NFDecisionRegisterView;
  let decisionRegisterSnapshot=null,decisionRegisterGeneration=0;
  const exceptionAlertCore=window.NFExceptionAlerts;
  const guildTimelineView=window.NFGuildTimelineView;
  const focusQueue=window.NFFocusQueue;
  const initiativeFocus=window.NFInitiativeFocus;
  const productFocus=window.NFProductFocus;
  const productReviewContext=window.NFProductReviewContext;
  const roadmapDecisions=window.NFRoadmapDecisions;
  const roadmapDecisionUI=window.NFRoadmapDecisionUI;
  const actionCore=window.NFActionCore;
  const trendView=window.NFTrendView;
  const storageMeter=window.NFStorageUsage;
  const actionStore=window.NFActionState;
  const activityCore=window.NFActivityLog;
  const activityUI=window.NFActivityUI;
  let activityEvents=[];
  let actionStorage=null;
  try{actionStorage=window.localStorage;}catch(e){}
  let lastDailyModel=null;
  const exceptionAlerts=exceptionAlertCore?.create({
    storage:actionStorage,Notification:window.Notification,
    getViewer:()=>window.boardBridge?.getViewerId?.()||'',
    isHidden:()=>document.hidden,getWindow:()=>window
  })||null;
  let actionViewer='',actionPlan=actionStore.initial();
  let activeFocusItem=null;
  const cloudModel=window.NFCloudModel;
  let personalReady=false,cloudConnecting=false,personalUnsubscribe=null;
  let cloudViewer='',cloudData={prefs:{},actions:{},reviews:{},activity:{}};
  let initiativeSaving=false;
  function initiativeView(){
    return initiativeFocus?initiativeFocus.project(state.board,cloudData.prefs):null;
  }
  function cloudStatus(message,type){
    const el=document.getElementById('cloud-save-status');
    if(!el)return;
    el.textContent=message;
    el.dataset.status=type||'pending';
  }
  async function saveCloudPrefs(patch){
    if(!personalReady||!window.boardBridge?.savePreferences){
      cloudStatus('☁ Cloud not connected','error');return false;
    }
    try{
      cloudStatus('☁ Saving…','pending');
      await window.boardBridge.savePreferences(patch);
      cloudStatus('☁ Saved to cloud','ok');
      return true;
    }catch(error){
      cloudStatus('☁ Not saved to cloud','error');
      setNotice('Cloud save failed. Your change is not confirmed across devices: '+
        (error.code||error.message||'Connection error'),'error');
      return false;
    }
  }
  function applyCloudPrefs(prefs){
    if(!prefs)return;
    if(typeof prefs.theme==='string'&&window.NFTheme?.setFromCloud)
      window.NFTheme.setFromCloud(prefs.theme);
    // Workspace navigation is intentionally per-device. Cloud preferences are
    // shared with a phone, and must never navigate that device remotely.
    // Legacy cloud 'workspace' is ignored; localStorage remembers each device.
    const filters={
      'focus-queue-filter':prefs.focusQueue,
      'focus-health-filter':prefs.focusHealth,
      'focus-workspace-filter':prefs.focusWorkspace
    };
    for(const [id,value] of Object.entries(filters)){
      const control=document.getElementById(id);
      if(control&&!(id==='focus-queue-filter'&&control.value==='coverage')&&typeof value==='string'&&[...control.options].some(o=>o.value===value))
        control.value=value;
    }
    if(typeof prefs.focusKey==='string'&&prefs.focusKey!==state.focusKey){
      state.focusKey=prefs.focusKey;
      state.focusIndex=0;
    }
    const person=String(prefs.clickUpUserId||'');
    actionPlan.personId=/^\d{1,30}$/.test(person)?person:'';
  }
  function receiveCloud(kind,values,fromCache){
    cloudData[kind]=values||{};
    decisionRegisterView?.setPersonal(kind,values,fromCache);
    if(kind==='prefs')applyCloudPrefs(cloudData.prefs);
    else if(kind==='actions')actionPlan.entries=cloudModel.actionPlan(cloudData.prefs,cloudData.actions).entries;
    else if(kind==='reviews')reviewed=cloudModel.reviews(cloudData.reviews);
    else if(kind==='activity')activityEvents=activityCore?.sanitize(cloudData.activity)||[];
    activityUI?.update(activityEvents,personalReady);
    followupTracker?.update(activityEvents,personalReady&&
      typeof window.boardBridge?.createActivityEvents==='function');
    if(fromCache)cloudStatus('☁ Cached · waiting for server','pending');
    else cloudStatus('☁ Saved to cloud','ok');
    if(state.board)render();
  }
  async function startPersonalCloud(){
    const bridge=window.boardBridge;
    const id=bridge&&typeof bridge.getViewerId==='function'?String(bridge.getViewerId()||''):'';
    if(!id||!bridge.readPersonal||!cloudModel){
      if(!id)cloudStatus('☁ Sign in to sync','pending');
      return;
    }
    if((personalReady||cloudConnecting)&&cloudViewer===id)return;
    cloudViewer=id;cloudConnecting=true;personalReady=false;
    if(personalUnsubscribe){personalUnsubscribe();personalUnsubscribe=null;}
    cloudStatus('☁ Connecting to cloud…','pending');
    try{
      let current=await bridge.readPersonal();
      // One-time import protects previously saved Phase 2 browser records.
      let oldTheme='',oldWorkspace='';
      try {
        if(actionStorage?.getItem(window.NFTheme?.KEY))oldTheme=window.NFTheme.current();
        oldWorkspace=actionStorage?.getItem('nf-dashboard-workspace-v2')||'';
      }catch(e){}
      const local=actionStore.load(actionStorage,id);
      const oldReviewed=reviews.load(reviewStorage);
      const pending=cloudModel.migration(current,local,oldReviewed,
        {theme:oldTheme,workspace:oldWorkspace});
      if(pending.prefs){
        for(const entry of pending.actions)
          await bridge.saveAction(entry.kind,entry.task,entry.value);
        for(const entry of pending.reviews)
          await bridge.saveReview(entry.kind,entry.task,entry.value);
        await bridge.savePreferences({...pending.prefs,legacyMigrated:true});
        current=await bridge.readPersonal();
        for(const entry of pending.actions)
          if(!current.actions[entry.kind+':'+entry.task])
            throw new Error('Legacy action verification failed: '+entry.kind);
        for(const entry of pending.reviews)
          if(!current.reviews[entry.kind+':'+entry.task])
            throw new Error('Legacy review verification failed: '+entry.kind);
      }
      cloudData=current;
      decisionRegisterView?.setPersonal('all',current,false);
      actionViewer=id;
      actionPlan=cloudModel.actionPlan(current.prefs,current.actions);
      reviewed=cloudModel.reviews(current.reviews);
      activityEvents=activityCore?.sanitize(current.activity)||[];
      applyCloudPrefs(current.prefs);
      personalReady=true;
      cloudConnecting=false;
      activityUI?.update(activityEvents,true);
      personalUnsubscribe=bridge.subscribePersonal(receiveCloud,function(error){
        decisionRegisterView?.setPersonal('actions',{},true);
        cloudStatus('☁ Cloud connection interrupted','error');
        setNotice('Personal sync interrupted: '+(error.code||error.message||'Unknown error'),'error');
      });
      cloudStatus('☁ Saved to cloud','ok');
      if(state.board)render();
    }catch(error){
      cloudConnecting=false;
      personalReady=false;
      activityUI?.update(activityEvents,false);
      cloudStatus('☁ Cloud unavailable · not synced','error');
      setNotice('Private cloud access is not active. Avoid clearing this browser until migration succeeds. '+
        (error.code||error.message||'Verify deployed Firestore rules.'),'error');
    }
  }
  const actionExpanded={mine:false,waiting:false,planned:false,verify:false,reviewed:false};
  function ensureActionViewer(){
    const id=window.boardBridge&&typeof window.boardBridge.getViewerId==='function'?
      String(window.boardBridge.getViewerId()||''):'';
    // Once the private cloud snapshot is loaded it always wins over stale browser state.
    if(personalReady){actionViewer=id;return;}
    if(id!==actionViewer){actionViewer=id;actionPlan=actionStore.load(actionStorage,id);}
  }
  function persistActionPlan(){
    const saved=actionStore.save(actionStorage,actionViewer,actionPlan);
    if(!saved){
      setNotice('Action plan kept in this session only. Sign in with your approved account and enable browser storage to persist it.','error');
    }
    return saved;
  }
  function easternISO(){
    // Follow-up dates and Reviewed roll on the Eastern calendar at midnight.
    return actionStore.easternWorkdayDate();
  }
  const reviews = window.NFReviewState;
  let reviewStorage = null;
  try { reviewStorage = window.localStorage; } catch (_) { /* In-memory reviews still work. */ }
  let reviewed = reviews.load(reviewStorage);
  let activeReviewWorkday=reviews.workdayKey();
  // A new Eastern calendar day begins at 12 AM ET (DST-aware).
  function reviewDayRollover(){
    updateDateTiles();
    refreshReviewResetText();
    const next=reviews.workdayKey();
    if(next===activeReviewWorkday)return;
    activeReviewWorkday=next;
    if(state.board)render();
  }
  function scheduleReviewRollover(){
    const ms=Date.parse(reviews.nextMidnightET())-Date.now()+120;
    window.setTimeout(function(){
      reviewDayRollover();
      scheduleReviewRollover();
    },Math.max(250,ms));
  }
  function syncId() { return state.board && state.board.meta && state.board.meta.last_sync || ''; }
  function isVisible(o, kind) {
    return !reviews.isHidden(reviewed,kind||'custom',o.task_id,syncId());
  }
  function reviewResetCaption(){
    return 'Resets '+reviews.resetLabel();
  }
  function refreshReviewResetText(){
    document.querySelectorAll('.review-reset-caption').forEach(node=>{
      node.textContent=reviewResetCaption();
    });
  }
  function reviewControl(o, kind) {
    if (o.health!=='red' && o.health!=='amber') return '';
    const workspace=['custom','mold','roadmap','adhoc','improvements'].includes(kind)?kind:'custom';
    return '<label class="review-control"><input type="checkbox" data-review-id="'+esc(o.task_id)+
      '" data-review-kind="'+workspace+'" aria-label="Mark '+esc(o.name)+' reviewed. '+esc(reviewResetCaption())+'"> Reviewed</label>'+
      (reviews.isReturned(reviewed,workspace,o.task_id,syncId())?
        '<span class="review-returned" title="Previously reviewed, the ClickUp warning remains unresolved.">↻ Still needs attention</span>':'');
  }
  function refreshReviewBars() {
    const barIds={custom:'custom-reviewed-bar',mold:'guild-reviewed-bar',
      adhoc:'adhoc-reviewed-bar',improvements:'improvements-reviewed-bar',roadmap:'roadmap-reviewed-bar'};
    for (const kind of Object.keys(barIds)) {
      const bar=byId(barIds[kind]);
      if (!bar) continue;
      const total=reviews.countHidden(reviewed,kind,syncId());
      bar.hidden=total===0;
      const count=bar.querySelector('[data-reviewed-count]');
      if (count) count.textContent=String(total);
    }
  }
  function updateSnapshot(data) {
    state.board=data;
    const flagged=[];
    (data.orders||[]).concat(data.closeout||[]).forEach(function(o) {
      if ((o.health==='red'||o.health==='amber') && o.task_id) flagged.push(reviews.key('custom',o.task_id));
    });
    ((data.mold_tracker && data.mold_tracker.orders)||[]).forEach(function(o) {
      if ((o.health==='red'||o.health==='amber') && o.task_id) flagged.push(reviews.key('mold',o.task_id));
    });
    for (const kind of ['adhoc','improvements','roadmap']) {
      const tracker=data.workstreams&&data.workstreams[kind];
      ((tracker&&tracker.orders)||[]).forEach(function(o){
        if((o.health==='red'||o.health==='amber')&&o.task_id)
          flagged.push(reviews.key(kind,o.task_id));
      });
    }
    reviewed=reviews.reconcile(reviewed,syncId(),flagged);
    reviews.save(reviewStorage,reviewed);
    render();
  }
  function markReviewed(box) {
    if (!box.checked) return;
    const kind=box.dataset.reviewKind;
    const id=box.dataset.reviewId;
    const stream=state.board.workstreams&&state.board.workstreams[kind];
    const source=kind==='mold'?
      ((state.board.mold_tracker&&state.board.mold_tracker.orders)||[]):
      (kind==='adhoc'||kind==='improvements'||kind==='roadmap')?((stream&&stream.orders)||[]):
      [].concat(state.board.orders||[],state.board.closeout||[]);
    const item=source.find(function(o) {return String(o.task_id)===id;});
    if (!item || !syncId() || (item.health!=='red' && item.health!=='amber')) return;
    reviewed=reviews.mark(reviewed,kind,id,syncId());
    reviews.save(reviewStorage,reviewed); // Legacy browser backup.
    if(personalReady)window.boardBridge.saveReview(kind,id,reviewed[reviews.key(kind,id)])
      .then(()=>cloudStatus('☁ Saved to cloud','ok'))
      .catch(error=>{cloudStatus('☁ Not saved to cloud','error');
        setNotice('Reviewed flag was not saved to cloud: '+(error.code||error.message),'error');});
    else cloudStatus('☁ Reviewed not synced','error');
    render();
    if(state.workspace==='overview'){
      showFocusFeedback(reviewResetCaption()+'. The underlying warning remains red/amber.');
    }
  }
  async function markReviewedProduct(box){
    if(!box.checked)return;
    const selected=activeFocusItem;
    if(!selected?.isProductGroup||
       String(box.dataset.reviewProduct||'')!==selected.productId||
       String(box.dataset.reviewGroup||'')!==selected.actionId){
      box.checked=false;
      showFocusFeedback('The selected product changed. Reopen its review.',true);
      return;
    }
    const refs=selected.alertItems.filter(x=>x?.order?.task_id&&
      ['red','amber'].includes(x.health)&&
      !reviews.isHidden(reviewed,'roadmap',x.order.task_id,syncId()));
    if(!refs.length||refs.length>400||!syncId()){
      box.checked=false;
      showFocusFeedback('No eligible child alerts, or too many to review together. Adjust the filter.',true);
      return;
    }
    if(!personalReady||!window.boardBridge?.saveReviewsBatch){
      box.checked=false;
      showFocusFeedback('Cloud is not connected. Product alerts were not marked Reviewed.',true);
      return;
    }
    const next=refs.map(item=>{
      const task=String(item.order.task_id);
      return{kind:'roadmap',task,
        entry:reviews.mark(reviewed,'roadmap',task,syncId())[reviews.key('roadmap',task)]};
    });
    box.disabled=true;
    cloudStatus('☁ Saving selected product alerts…','pending');
    try{
      await window.boardBridge.saveReviewsBatch(next);
      reviewed={...reviewed,...Object.fromEntries(next.map(x=>[
        reviews.key(x.kind,x.task),x.entry
      ]))};
      reviews.save(reviewStorage,reviewed);
      cloudStatus('☁ Saved to cloud','ok');
      render();
      showFocusFeedback(next.length+' individual task alerts marked Reviewed until '+
        reviews.resetLabel()+'. No task status, health, or new sibling was changed.');
    }catch(error){
      box.checked=false;box.disabled=false;
      cloudStatus('☁ Not saved to cloud','error');
      showFocusFeedback('Product Reviewed could not be saved. All alerts remain actionable: '+
        (error.code||error.message||'Check cloud access'),true);
    }
  }
  function undoReviews(kind) {
    reviewed=reviews.restore(reviewed,kind,syncId());
    reviews.save(reviewStorage,reviewed);
    if(personalReady)window.boardBridge.clearReviews(kind,syncId())
      .then(()=>cloudStatus('☁ Saved to cloud','ok'))
      .catch(error=>{cloudStatus('☁ Not saved to cloud','error');
        setNotice('Could not sync undo: '+(error.code||error.message),'error')});
    render();
  }
  const byId = function (id) { return document.getElementById(id); };
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const healthRank = {red:0,amber:1,green:2,parked:3};
  const esc = function (val) {
    return String(val == null ? '' : val).replace(/[&<>"']/g,function (c) {
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  };
  const txt = function (id, value) { const node=byId(id); if (node) node.textContent=String(value); };
  function link(o) {
    const u = /^https:\/\/app\.clickup\.com\//.test(String(o.url || '')) ? o.url : '';
    return u ? '<a class="order-title" href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">'+esc(o.name)+'</a>' : '<strong>'+esc(o.name)+'</strong>';
  }
  function fmtDay(day) {
    if (!day) return 'Not set';
    const x=String(day).slice(0,10).split('-');
    if (x.length!==3) return String(day);
    const mon=months[Number(x[1])-1];
    return (mon || '')+' '+Number(x[2])+(x[0]!==reviews.workdayKey().slice(0,4)?', '+x[0]:'');
  }
  function calendarDate(zone,now){
    return new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short',
      month:'short',day:'numeric',year:'numeric'}).format(now||new Date());
  }
  function calendarClock(zone,now){
    // Render hours and minutes in each explicit zone, never seconds.
    return new Intl.DateTimeFormat('en-US',{timeZone:zone,
      hour:'numeric',minute:'2-digit',hour12:true}).format(now||new Date());
  }
  function updateDateTiles(){
    const now=new Date();
    txt('today-date',calendarDate('America/New_York',now));
    txt('today-clock',calendarClock('America/New_York',now));
    txt('manila-date',calendarDate('Asia/Manila',now));
    txt('manila-clock',calendarClock('Asia/Manila',now));
  }
  function syncTime(iso) {
    if (!iso) return 'Never synced';
    const date=new Date(iso);
    if (isNaN(date.getTime())) return 'Not available';
    return new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',
      month:'short',day:'numeric',hour:'numeric',minute:'2-digit',
      timeZoneName:'short',hour12:true}).format(date);
  }
  function flagHtml(o) {
    if (!o.flags || !o.flags.length) return '<span class="flag green">No flags</span>';
    return o.flags.map(function (f) {
      return '<span class="flag '+(f.severity==='red'?'red':'amber')+'" title="'+esc(f.id)+'">'+esc(f.reason)+'</span>';
    }).join('');
  }
  function dots(o) {return '<span class="health-dot '+esc(o.health||'green')+'" aria-label="'+esc(o.health)+'"></span>';}
  function waitText(o) {
    return o.days_waiting == null ? 'Not tracked' : String(o.days_waiting)+'d waiting';
  }
  function client(o) {return o.company || o.customer_name || 'Client not recorded';}
  function statusHtml(o) {
    // Normalized Playbook stage, with actual ClickUp legacy value shown.
    const raw=String(o.status||'');
    const stage=String(o.stage||'Unknown');
    let html='<strong>'+esc(stage)+'</strong>';
    if (stage.toLowerCase()!==raw.toLowerCase() && stage!=='Unknown') {
      html+='<span class="cell-secondary legacy-stage">ClickUp: '+esc(raw)+'</span>';
    }
    if (stage==='Issue') {
      html+='<span class="cell-secondary issue-type">Issue Type: '+esc(o.issue_type||'not recorded')+'</span>';
    }
    return html;
  }
  function deliveryWatch(o) {
    if (!o.delivered_on) return 'Receipt date not verified';
    const days=o.days_since_delivery;
    if (days===null || days===undefined || days<0) return 'Check Delivered On date';
    if (days<30) return (30-days)+' days left in 30-day watch';
    return '30-day watch reached; closeout review required';
  }
  function dueBox(o) {
    const overdue = o.flags && o.flags.some(function (f) {return f.id==='H1';});
    return '<div class="due-box '+(overdue?'over':'')+'">DUE<strong>'+esc(fmtDay(o.due_date))+'</strong></div>';
  }
  function claudeButton(o, kind) {
    return '<span class="prompt-actions" role="group" aria-label="Review prompts for '+esc(o.name)+'">'+
      '<button type="button" class="claude-copy-btn" data-claude-id="'+esc(o.task_id)+
      '" data-claude-kind="'+esc(kind||'order')+'" aria-label="Copy full investigation prompt for '+esc(o.name)+'">Copy Full Prompt</button>'+
      '<button type="button" class="claude-copy-btn claude-copy-quick-btn" data-quick-id="'+esc(o.task_id)+
      '" data-quick-kind="'+esc(kind||'order')+'" aria-label="Copy quick investigation prompt for '+esc(o.name)+'">Copy Quick Prompt</button>'+
      '<button type="button" class="review-brief-open" data-review-brief-id="'+esc(o.task_id)+
      '" data-review-brief-kind="'+esc(kind||'order')+'" aria-label="View AI review brief for '+esc(o.name)+'">View Review Brief</button>'+
      '</span>';
  }
  function tinyOrder(o) {
    return '<article class="order-row">'+dots(o)+'<div class="order-main">'+link(o)+
      '<div class="order-sub">'+esc(client(o))+' · '+esc(o.stage||o.status)+' · Waiting on '+esc(o.waiting_on||'not set')+'</div>'+
      '<div class="badges">'+flagHtml(o)+'</div>'+claudeButton(o)+(o.is_parked?'':reviewControl(o,'custom'))+'</div>'+dueBox(o)+'</article>';
  }
  function empty(title, detail) {
    return '<div class="empty"><strong>'+esc(title)+'</strong>'+esc(detail||'')+'</div>';
  }
  function setNotice(message, type) {
    const el=byId('notice');
    if (!message) { el.hidden=true; el.textContent=''; return; }
    el.hidden=false;el.className='notice'+(type==='error'?' error':'');el.textContent=message;
  }
  function updateHeader(meta) {
    const dot=byId('sync-dot');
    // The dashboard re-reads Firestore every 5 minutes while open. That is not
    // a ClickUp sync. Expect a server sync about every 30 minutes; warn at
    // 45 minutes and report overdue at 60. Never trust the snapshot's cached
    // "stale" flag, which was calculated only when it was first published.
    const ms=meta.last_sync?Date.now()-Date.parse(meta.last_sync):NaN;
    const age=Number.isFinite(ms)?Math.max(0,Math.floor(ms/60000)):NaN;
    const overdue=!Number.isFinite(age)||age>=60;
    const delayed=!overdue&&age>=45;
    dot.className='sync-dot'+(meta.latest_result==='error'?' error':overdue||delayed?' warning':'');
    txt('sync-state',meta.latest_result==='error'?'Sync error':overdue?'Sync overdue':delayed?'Sync delayed':'Synced');
    txt('sync-time',meta.last_sync?
      'Last synced '+syncTime(meta.last_sync)+(Number.isFinite(age)?' · '+age+' min ago':'')+
      ' · expected about every 30 min':'Awaiting first sync · expected every 30 min');
    if (meta.latest_error) setNotice('The latest sync failed: '+meta.latest_error+'. Showing the last good snapshot.','error');
    else if (overdue) setNotice(meta.last_sync?
      'ClickUp data is '+age+' minutes old. Scheduled updates are expected about every 30 minutes, but no fresh snapshot has arrived. Check the GitHub Actions Sync ClickUp workflow; the site Refresh button cannot run ClickUp.':
      'No ClickUp snapshot yet. Run the read-only Sync ClickUp workflow in GitHub Actions after approval.');
    else if(delayed) setNotice('ClickUp data is '+age+' minutes old. The approximately 30-minute GitHub Actions sync may be delayed. Refreshing this page cannot start it.');
    else setNotice('');
  }
  function stageOrders(list) {return state.stage ? list.filter(function (o) {return o.stage===state.stage;}) : list;}
  function drawPipeline() {
    const items=state.board.pipeline;
    byId('pipeline').innerHTML=items.map(function (p) {
      const visible=(state.board.orders||[]).filter(function(o){return o.stage===p.stage&&isVisible(o,'custom');});
      const visibleRed=visible.filter(function(o){return o.health==='red';}).length;
      const visibleAmber=visible.filter(function(o){return o.health==='amber';}).length;
      return '<button type="button" data-stage="'+esc(p.stage)+'" class="stage-chip '+(state.stage===p.stage?'selected':'')+'" aria-pressed="'+(state.stage===p.stage)+'">'+
        '<span class="stage-title">'+esc(p.stage)+'</span><span class="stage-main">'+p.total+'</span><span class="stage-meta">'+
        (visibleRed?'<strong class="stage-red">'+visibleRed+' red</strong>':'0 red')+' · '+
        (visibleAmber?'<strong class="stage-amber">'+visibleAmber+' amber</strong>':'0 amber')+'</span></button>';
    }).join('');
    byId('clear-stage').hidden=!state.stage;
    byId('pipeline').querySelectorAll('[data-stage]').forEach(function (el) {
      el.addEventListener('click',function () {
        state.stage=state.stage===this.dataset.stage?'':this.dataset.stage;
        renderToday();
      });
    });
  }
  // A health filter chosen from a red/amber summary applies to all Custom
  // Orders attention subqueues, not just the final active-order table.
  function matchesCustomHealth(o) {
    const health=byId('health-filter').value;
    return health==='all'||o.health===health;
  }
  function drawMyMove() {
    const rows=stageOrders(state.board.my_move).filter(function(o){return (o.health==='red'||o.health==='amber')&&isVisible(o,'custom')&&matchesCustomHealth(o);});
    txt('my-move-count',rows.length);
    byId('my-move').innerHTML=rows.length?rows.map(tinyOrder).join(''):
      empty('Your queue is clear','Nothing needing your move in this view.');
  }
  function journalSummary(kind,id,person=''){
    const key=activityCore?.taskKey(kind,id);
    return key?activityCore.summary(activityEvents,key,person):null;
  }
  function activityButton(kind,id){
    const key=activityCore?.taskKey(kind,id);
    return key?'<button type="button" class="activity-open" data-activity-kind="'+
      esc(kind)+'" data-activity-id="'+esc(id)+'" aria-label="View user-recorded evidence for '+esc(id)+
      '">Record / view evidence</button>':'';
  }
  function journalBadge(kind,id){
    const entry=journalSummary(kind,id)?.last;
    if(!entry)return'';
    const type=activityCore.TYPES.find(t=>t.id===entry.eventType);
    return '<p class="activity-inline"><strong>Last user-recorded step:</strong> '+
      esc(type?.label||entry.eventType)+' · '+esc(activityCore.compactTime(entry))+
      ' · <em>User-confirmed, not independently verified by the dashboard.</em></p>';
  }
  function followupDecision(item){
    const order=item.order||{},id=order.task_id;
    const record=journalSummary(item.key,id,order.waiting_on)||activityCore.summary([],item.key+':'+id);
    const date=actionStore.get(actionPlan,item.key,id).review||order.next_review_on||'';
    return activityCore.followupStatus(record,date,easternISO());
  }
  function openActivity(button){
    if(!activityCore||!activityUI||!state.board)return;
    const kind=String(button.dataset.activityKind||''),id=String(button.dataset.activityId||'');
    if(!activityCore.taskKey(kind,id))return;
    const rows=kind==='guild'?(state.board.mold_tracker?.orders||[]):
      kind==='custom'?[...(state.board.orders||[]),...(state.board.closeout||[])]:
      state.board.workstreams?.[kind]?.orders||[];
    const task=rows.find(x=>String(x.task_id)===id);
    const title=task?.name||button.dataset.activityName||'ClickUp task '+id;
    const opened=activityUI.open({kind,id,title,url:'https://app.clickup.com/t/'+id,
      syncedAt:state.board.meta?.last_sync||'',ready:personalReady&&
      typeof window.boardBridge?.createActivityEvent==='function'},activityEvents,
      async event=>{
        if(!personalReady||!window.boardBridge?.createActivityEvent)
          throw Error('Private cloud is not connected. No record was saved.');
        const result=await window.boardBridge.createActivityEvent(event);
        const verified=activityCore.normalize(result?.data,result?.id);
        if(!verified)throw Error('Private cloud did not return a verifiable saved event');
        activityEvents=[verified,...activityEvents.filter(x=>x.id!==verified.id)]
          .sort((a,b)=>b.at-a.at||b.id.localeCompare(a.id)).slice(0,500);
        activityUI.update(activityEvents,true);
        cloudStatus('☁ Evidence event confirmed in private cloud','ok');
        if(state.board)render();
      },button);
    if(!opened)setNotice('Could not open the evidence journal for this task.','error');
  }
  function copyText(value) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(value);
    return new Promise(function (resolve,reject) {
      const area=document.createElement('textarea'); area.value=value; area.style.position='fixed';
      area.style.left='-9999px';document.body.appendChild(area);area.select();
      try { if (!document.execCommand('copy')) throw new Error('Copy not supported');resolve(); }
      catch(e) {reject(e);} finally {area.remove();}
    });
  }
  function reviewTaskFromSnapshot(id,kind){
    const board=state.board;if(!board||!id)return null;
    const stream=board.workstreams&&board.workstreams[kind];
    const rows=kind==='mold'?(board.mold_tracker?.orders||[]):
      ['adhoc','improvements','roadmap'].includes(kind)?(stream?.orders||[]):
      [].concat(board.orders||[],board.closeout||[],board.parked||[]);
    return rows.find(o=>String(o.task_id)===String(id))||null;
  }
  function productQuickContext(group){
    const plan=actionStore.get(actionPlan,'roadmap',group.actionId);
    return {product:group.product,siblings:group.siblings,alerts:group.alertItems,
      coverageComplete:group.coverageComplete,action:{
        group:'product review',evidence:'Product-level coordination',nextReview:plan.review||''
      }};
  }
  function quickReviewContent(task,kind,extra){
    if(!window.NFReviewBrief?.quick)throw Error('Quick brief builder unavailable');
    return window.NFReviewBrief.quick({
      task,kind,syncedAt:state.board?.meta?.last_sync||'',...(extra||{})
    });
  }
  function copyQuickReviewPrompt(button){
    if(!state.board)return;
    const productId=String(button.dataset.quickProductId||'');
    let task,kind,extra={};
    if(productId){
      const group=activeFocusItem;
      if(!group?.isProductGroup||group.productId!==productId){
        setNotice('The selected product changed. Reopen its review and copy again.','error');
        return;
      }
      task=group.product;kind='roadmapProduct';extra=productQuickContext(group);
    }else{
      const id=String(button.dataset.quickId||'');
      kind=String(button.dataset.quickKind||'');
      task=reviewTaskFromSnapshot(id,kind);
      if(!task){
        setNotice('The selected task is no longer available in the snapshot. Refresh and retry.','error');
        return;
      }
      const workstream=kind==='order'?'custom':kind==='mold'?'guild':kind;
      if(actionCore&&actionPlan&&actionStore.key(workstream,task.task_id)){
        const manual=actionStore.get(actionPlan,workstream,task.task_id);
        extra.action=actionCore.classify({key:workstream,label:workstream,order:task},
          actionPlan.personId,manual,easternISO(),false);
      }
    }
    let prompt;
    try{prompt=quickReviewContent(task,kind,extra);}
    catch(e){
      setNotice('Unable to prepare the Quick Investigation prompt. Refresh the dashboard.','error');
      return;
    }
    const label=button.textContent;
    copyText(prompt).then(function(){
      button.textContent='Copied!';
      setNotice('Quick Investigation copied for "'+task.name+
        '". Paste it into your authorized Claude or ChatGPT session. No messages or tasks changed.');
      setTimeout(function(){if(button.isConnected)button.textContent=label;},2500);
    }).catch(function(){
      setNotice('Clipboard access failed. Select View Review Brief to copy the on-screen Quick Investigation text.','error');
    });
  }
  function openReviewBrief(button){
    if(!state.board||!window.NFReviewBrief||!window.NFReviewBriefUI||!window.claudePrompts)return;
    const groupId=String(button.dataset.reviewBriefProductId||''),grouped=Boolean(groupId);
    let task,kind,full,extra={};
    if(grouped){
      const group=activeFocusItem;
      if(!group?.isProductGroup||group.productId!==groupId){
        setNotice('Selected product changed. Reopen its review brief.','error');return;
      }
      task=group.product;kind='roadmapProduct';
      extra=productQuickContext(group);
      const plan=actionStore.get(actionPlan,'roadmap',group.actionId);
      full=window.claudePrompts.roadmapProduct(task,group.siblings,group.alertItems,{
        coverageComplete:group.coverageComplete,nextReview:plan.review||''
      });
    }else{
      const id=String(button.dataset.reviewBriefId||'');
      kind=String(button.dataset.reviewBriefKind||'');
      task=reviewTaskFromSnapshot(id,kind);
      if(!task||typeof window.claudePrompts[kind]!=='function'){
        setNotice('Selected task not found in the latest snapshot.','error');return;
      }
      full=window.claudePrompts[kind](task);
      const workstream=kind==='order'?'custom':kind==='mold'?'guild':kind;
      if(actionCore&&actionPlan&&actionStore.key(workstream,task.task_id)){
        const manual=actionStore.get(actionPlan,workstream,task.task_id);
        const action=actionCore.classify({key:workstream,label:workstream,order:task},
          actionPlan.personId,manual,easternISO(),false);
        extra.action=action;
        full+='\n\nDASHBOARD ACTION PLAN (read-only context; independently verify in ClickUp):'+
          '\nAction classification: '+action.group+
          '\nOwner basis: '+action.evidence+
          '\nNext internal review: '+(action.nextReview||'Not recorded')+
          (action.nextReview?' ('+action.reviewSource+')':'')+
          '\nA browser-local date or ownership choice does not update ClickUp or prove a scheduled follow-up was sent.'+
          '\nConfirm the actual owner, task status and next review before recommending changes. Do not mark a warning cleared merely because it is scheduled.';
      }
    }
    try{
      const syncedAt=state.board?.meta?.last_sync||'';
      const quick=quickReviewContent(task,kind,extra);
      if(!window.NFReviewBriefUI.open({task,quick,full,syncedAt},button))
        throw Error('Review dialog unavailable');
    }catch(e){setNotice('Could not prepare the Review Brief. Reload and try again.','error');}
  }
  function copyClaudePrompt(button) {
    const id=button.dataset.claudeId;
    const kind=button.dataset.claudeKind;
    const board=state.board;
    if (!board || !id) return;
    const stream=board.workstreams&&board.workstreams[kind];
    const rows=kind==='mold' ? (board.mold_tracker&&board.mold_tracker.orders||[]) :
      (kind==='adhoc'||kind==='improvements'||kind==='roadmap') ? ((stream&&stream.orders)||[]) :
      [].concat(board.orders||[],board.closeout||[],board.parked||[]);
    const item=rows.find(function(o){return String(o.task_id)===String(id);});
    if (!item || !window.claudePrompts || typeof window.claudePrompts[kind] !== 'function') {
      setNotice('Unable to build this task prompt. Reload the dashboard and try again.','error');
      return;
    }
    let prompt;
    try {
      prompt=window.claudePrompts[kind](item);
      const workstream=kind==='order'?'custom':kind==='mold'?'guild':kind;
      if(actionCore && actionPlan && actionStore.key(workstream,item.task_id)){
        const taskContext={key:workstream,label:workstream,order:item};
        const manual=actionStore.get(actionPlan,workstream,item.task_id);
        const action=actionCore.classify(taskContext,actionPlan.personId,manual,easternISO(),false);
        prompt+='\n\nDASHBOARD ACTION PLAN (read-only context; independently verify in ClickUp):'+
          '\nAction classification: '+action.group+
          '\nOwner basis: '+action.evidence+
          '\nNext internal review: '+(action.nextReview||'Not recorded')+
          (action.nextReview?' ('+action.reviewSource+')':'')+
          '\nA browser-local date or ownership choice does not update ClickUp or prove a scheduled follow-up was sent.'+
          '\nConfirm the actual owner, task status and next review before recommending changes. Do not mark a warning cleared merely because it is scheduled.';
      }
    } catch(e) {setNotice('The task prompt could not be prepared.','error');return;}
    const label=button.textContent;
    copyText(prompt).then(function(){
      button.textContent='Copied!';
      setNotice('Prompt copied for "'+item.name+'". Paste it into ChatGPT or Claude in an appropriately authorized project or conversation. No messages or tasks were changed.');
      setTimeout(function(){if(button.isConnected)button.textContent=label;},2500);
    }).catch(function(){
      setNotice('Clipboard access failed. Use HTTPS, allow clipboard permission and try again.','error');
    });
  }
  function prepareProductReviewFromRoadmap(productId){
    const context=productReviewContext?.resolve(roadmapData(),productId);
    if(!context||typeof window.claudePrompts?.roadmapProduct!=='function')
      throw Error('The product is no longer in the current Roadmap snapshot');
    // Snapshot review history and internal check-backs are independent of
    // whether the task is currently visible in Address the next alert.
    const all=portfolio?.build(state.board,(kind,id)=>
      reviews.isHidden(reviewed,kind,id,syncId()))?.priorities||[];
    const groupKey=productFocus?.groupActionId(productId,all)||'';
    const nextReview=groupKey?
      actionStore.get(actionPlan,'roadmap',groupKey).review||'':'';
    const syncedAt=state.board?.meta?.last_sync||'';
    const task=context.product;
    const full=window.claudePrompts.roadmapProduct(task,context.siblings,context.alerts,{
      coverageComplete:context.coverageComplete,nextReview
    })+'\n\nLAUNCH PRIORITIES HANDOFF: This whole-product prompt is available independently of the daily Focus queue. The red/amber IDs above are snapshot warnings, including any already marked Reviewed. They are not proof that an action is still needed. Verify the live parent, all current children and prior communications before making recommendations.';
    const quick=quickReviewContent(task,'roadmapProduct',{
      ...context,action:{group:'product review',
        evidence:'Opened from Launch priorities; not limited to the current alert queue',
        nextReview}
    });
    return {task,full,quick,syncedAt};
  }
  function openProductPromptFromRoadmap(button){
    const productId=String(button.dataset.roadmapProductPromptId||'');
    const mode=String(button.dataset.roadmapProductPromptMode||'');
    if(!['full','quick','view'].includes(mode))return;
    let content;
    try{content=prepareProductReviewFromRoadmap(productId);}
    catch(error){
      setNotice('Could not build the full product review from this snapshot. Refresh the Roadmap and retry.','error');
      return;
    }
    if(mode==='view'){
      if(!window.NFReviewBriefUI?.open(content,button))
        setNotice('The on-screen Product Review Brief could not be opened.','error');
      return;
    }
    const original=button.textContent,copy=mode==='full'?content.full:content.quick;
    copyText(copy).then(function(){
      button.textContent='Copied!';
      setNotice((mode==='full'?'Full':'Quick')+' whole-product prompt copied for "'+
        content.task.name+'". This is a read-only snapshot; check live ClickUp. Nothing was sent or edited.');
      setTimeout(function(){if(button.isConnected)button.textContent=original;},2500);
    }).catch(function(){
      setNotice('Clipboard access failed. Use View Review Brief on this product to read and copy the on-screen text.','error');
    });
  }
  function copyProductReviewPrompt(button){
    const item=activeFocusItem,id=String(button.dataset.claudeProductId||'');
    if(!item?.isProductGroup||item.productId!==id||
       typeof window.claudePrompts?.roadmapProduct!=='function'){
      setNotice('The selected product changed. Reopen it and copy again.','error');
      return;
    }
    const groupPlan=actionStore.get(actionPlan,'roadmap',item.actionId);
    let prompt;
    try{
      prompt=window.claudePrompts.roadmapProduct(
        item.product,item.siblings,item.alertItems,{
          coverageComplete:item.coverageComplete,nextReview:groupPlan.review||''
        });
    }catch(e){
      setNotice('Unable to prepare this product review prompt.','error');return;
    }
    const label=button.textContent;
    copyText(prompt).then(function(){
      button.textContent='Copied!';
      setNotice('Product review prompt copied for "'+item.product.name+
        '". Paste into an appropriately authorized EJ ChatGPT or Claude session. Nothing was sent or edited.');
      window.setTimeout(function(){if(button.isConnected)button.textContent=label;},2500);
    }).catch(function(){
      setNotice('Clipboard access failed. Allow clipboard permission and retry.','error');
    });
  }
  function followupSelection(person){
    if(!state.board||!teamFollowups)return null;
    return teamFollowups.select(state.board,portfolio,function(kind,id){
      return reviews.isHidden(reviewed,kind,id,syncId());
    },person);
  }
  function openFollowupTracker(person,preselected=[],mode='chat-sent',trigger){
    if(!activityCore||!followupTracker)return;
    const who=teamFollowups.personName(person);
    if(!who)return;
    const selected=followupSelection(who);
    const items=selected?.items||[];
    const keys=(Array.isArray(preselected)?preselected:[]).map(item=>
      typeof item==='string'?item:activityCore.taskKey(item?.key,item?.order?.task_id)).filter(Boolean);
    const open=followupTracker.open({
      person:who,items,preselectedKeys:keys,mode,
      events:activityEvents,today:easternISO(),syncedAt:state.board?.meta?.last_sync||'',
      ready:personalReady&&typeof window.boardBridge?.createActivityEvents==='function'
    },async details=>{
      if(!personalReady||typeof window.boardBridge?.createActivityEvents!=='function')
        throw Error('Private cloud is not connected. Nothing was saved.');
      if(details.person!==who||!['chat-sent','chat-reply-observed','chat-checkback-scheduled']
        .includes(details.eventType))throw Error('Invalid manual confirmation');
      const fresh=followupSelection(who);
      const allowed=new Set((fresh?.items||[]).map(item=>
        activityCore.taskKey(item.key,item.order?.task_id)));
      for(const entry of activityCore.chatHistory(activityEvents,who))
        allowed.add(entry.taskKey);
      if(!details.items?.length||details.items.some(item=>!allowed.has(item.key)))
        throw Error('Task evidence changed. Refresh the live source and reopen history.');
      const records=details.items.map(item=>({
        taskKey:item.key,eventType:details.eventType,
        sourceUrl:item.sourceUrl,recipient:who,reviewOn:details.reviewOn||''
      }));
      const stored=await window.boardBridge.createActivityEvents(records);
      if(!Array.isArray(stored)||stored.length!==records.length)
        throw Error('Cloud confirmation incomplete. Check saved history before retrying.');
      const verified=stored.map(entry=>activityCore.normalize(entry?.data,entry?.id));
      if(verified.some((entry,i)=>!entry||entry.taskKey!==records[i].taskKey||
        entry.recipient.toLowerCase()!==who.toLowerCase()||
        entry.eventType!==details.eventType))
        throw Error('Cloud readback mismatch. Check saved history before retrying.');
      const merged=new Map(activityEvents.map(event=>[event.id,event]));
      verified.forEach(event=>merged.set(event.id,event));
      activityEvents=[...merged.values()].sort((a,b)=>b.at-a.at||b.id.localeCompare(a.id)).slice(0,500);
      activityUI?.update(activityEvents,true);
      followupTracker?.update(activityEvents,true);
      cloudStatus('☁ Manual Chat evidence saved to private cloud','ok');
      if(state.board)render();
      return verified;
    },trigger);
    if(!open)setNotice('No current or past Chat follow-up items for '+who+'.','error');
  }
  function drawContactHistory(byPerson){
    const selected=byPerson.find(entry=>entry.person===state.followupPerson)?.result;
    const who=selected?.person||'';
    const events=activityCore?.chatHistory(activityEvents,who)||[];
    const fallback=events[0]?.recipient||'';
    const button=byId('followup-history-open');
    button.disabled=!who&&!fallback;
    button.textContent='Record / review'+(who?' '+who:'');
    if(selected?.items?.length){
      const totals=activityCore.teamSummary(selected.items,activityEvents,easternISO(),item=>
        actionStore.get(actionPlan,item.key,item.order?.task_id).review||
        item.order?.next_review_on||'');
      txt('followup-contact-summary','Google Chat (manually recorded): '+
        totals.contacted+'/'+totals.visible+' contacted · '+totals.awaiting+
        ' awaiting · '+totals.due+' check-backs due · '+totals.replied+
        ' replies · '+totals.unrecorded+' without a Chat send record.');
    }else{
      txt('followup-contact-summary',events.length?
        'No current Waiting On teammate selected · '+events.length+
        ' recent manually recorded Chat events are available.':
        'No manually recorded Google Chat contact yet. Copying a draft does not create a record.');
    }
    txt('followup-contact-count',events.length);
    const list=byId('followup-contact-events');
    list.innerHTML=events.slice(0,10).map(e=>{
      const label=activityCore.TYPES.find(t=>t.id===e.eventType)?.label||e.eventType;
      const id=e.taskKey.split(':')[1];
      const known=state.board?.followup_index?.items?.find(row=>
        String(row.task_id)===id)?.name||'Task '+id;
      return '<li><button type="button" data-followup-history-person="'+esc(e.recipient)+
        '" data-followup-history-task="'+esc(e.taskKey)+'">'+
        esc(label)+' · '+esc(known)+'</button><span>'+
        esc(activityCore.compactTime(e))+
        (e.reviewOn?' · Check back '+esc(e.reviewOn):'')+
        ' · User-confirmed, not independently verified</span></li>';
    }).join('')||'<li><span>No manual Google Chat history for this teammate yet.</span></li>';
  }
  function drawChangeBrief(){
    const brief=changeBriefView?.project(state.board?.change_brief);
    const box=byId('smart-changes-columns');
    if(!box||!brief)return;
    if(brief.status!=='ready'){
      txt('smart-changes-source',brief.status==='baseline'?
        'First complete sync recorded · US Eastern':
        'Comparison coverage not verified');
      txt('smart-changes-summary',brief.status==='baseline'?
        'Baseline saved automatically. Meaningful changes appear after the next successful ClickUp sync.':
        'No reliable change comparison available. Missing data is not evidence of resolution.');
      txt('smart-changes-quiet','No manual setup or tracking is required.');
      txt('smart-changes-coverage',brief.note||
        'Only two complete source scans can establish a reliable change.');
      box.innerHTML='';
      return;
    }
    const count=brief.counts,important=count.new+count.updated+count.cleared;
    txt('smart-changes-source','Compared '+syncTime(brief.before)+
      ' → '+syncTime(brief.after)+' · ET');
    txt('smart-changes-summary',important?
      count.new+' newly surfaced · '+count.updated+' important changes · '+
      count.cleared+' no longer Waiting On':
      'No important changes between these two successful ClickUp syncs.');
    txt('smart-changes-quiet',count.unchanged+' unchanged monitored task'+
      (count.unchanged===1?'':'s')+' kept out of this update. All tasks remain in their workstream views.');
    txt('smart-changes-coverage',(brief.omitted?
      brief.omitted+' additional change detail'+(brief.omitted===1?'':'s')+
      ' not expanded here to keep this brief readable. ':'')+
      'Cleared Waiting On means the field is no longer present, not that work was completed. '+
      'Google Chat delivery/replies are not independently monitored.');
    function taskRow(event){
      return '<li class="smart-changes-task">'+
        '<span class="smart-changes-kind">'+esc(event.label||event.workstream)+'</span>'+
        '<a href="'+esc(event.url)+'" target="_blank" rel="noopener noreferrer">'+
        esc(event.name)+' ↗</a><small>'+esc(changeBriefView.details(event))+'</small></li>';
    }
    box.innerHTML=['new','updated','cleared'].map(function(kind){
      const values=brief.groups[kind];
      const n=kind==='new'?count.new:kind==='updated'?count.updated:count.cleared;
      if(!n)return'';
      const visible=values.slice(0,4),rest=values.slice(4);
      return '<section class="smart-changes-lane" data-kind="'+kind+'">'+
        '<h3>'+esc(changeBriefView.labels[kind])+' <span>'+n+'</span></h3>'+
        '<ul class="smart-changes-list">'+visible.map(taskRow).join('')+'</ul>'+
        (rest.length?'<details class="smart-changes-more"><summary>Show '+rest.length+
          ' more change'+(rest.length===1?'':'s')+'</summary>'+
          '<ul class="smart-changes-list">'+rest.map(taskRow).join('')+'</ul></details>':'')+
        (values.length<n?'<p class="smart-changes-quiet">'+
          (n-values.length)+' additional '+kind+' item'+(n-values.length===1?'':'s')+
          ' summarized only; open the relevant ClickUp workstream for details.</p>':'')+
        '</section>';
    }).join('')||(important?'':'<p class="smart-changes-banner">Everything observed is unchanged. No rechecking required just for this sync.</p>');
  }
  function registeredTaskEvidence(key){
    // Exact task evidence from the five already-loaded ClickUp feeds only.
    // No outgoing calls, inferred names or fuzzy matching.
    const match=/^(custom|guild|roadmap|improvements|adhoc):([A-Za-z0-9_-]{1,90})$/
      .exec(String(key||''));
    if(!match||!state.board)return null;
    const kind=match[1],taskId=match[2];
    const stream=state.board.workstreams?.[kind];
    const candidates=kind==='guild'?state.board.mold_tracker?.orders:
      kind==='custom'?[...(state.board.orders||[]),
        ...(state.board.closeout||[]),...(state.board.parked||[])]:
      kind==='roadmap'?[...(stream?.orders||[]),
        ...(stream?.review_tasks||[])]:(stream?.orders||[]);
    if(!Array.isArray(candidates))return null;
    const task=candidates.find(o=>String(o?.task_id||'')===taskId);
    if(!task||typeof task.status!=='string'||!task.status.trim())return null;
    return{verified:true,status:task.status,health:String(task.health||'unscored')};
  }
  function decisionRegisterCard(entry){
    if(!decisionRegisterView)return '';
    const context=decisionRegisterView.issueContext(
      decisionRegisterSnapshot,entry?.key,Date.now(),registeredTaskEvidence(entry?.key));
    if(!context)return '';
    return '<section class="decision-existing" data-open-task="'+
      String(context.openTaskConflict===true)+'" aria-label="Previously registered decision context">'+
      '<strong>'+esc(context.openTaskConflict?
        'Registered decision completed · ClickUp task remains open':context.summary)+'</strong>'+
      '<small>Decision ID: '+esc(context.id)+' · Decision: '+esc(context.status)+'</small>'+
      '<ul>'+context.points.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>'+
      '<small>Private reference only. Verify the original source and current ClickUp task. '+
      'No existing approval or dashboard action is inferred.</small></section>';
  }
  function drawCommandCenter(daily,model,plan){
    const panel=byId('command-center-cards'),trust=byId('command-center-trust');
    if(!commandCenter||!panel||!trust)return;
    const result=commandCenter.build({board:state.board,daily,portfolio:model,
      followup:plan,nowMs:Date.now()});
    txt('command-center-summary',result.summary);
    trust.dataset.status=result.trust.status;
    const age=result.trust.minutes===null?'':result.trust.minutes+' min since last successful sync · ';
    trust.innerHTML='<strong>'+esc(result.trust.title)+'</strong>'+
      '<span>'+esc(age+result.trust.detail)+'</span>';
    const reference=byId('decision-register-reference');
    if(reference&&decisionRegisterView){
      const info=decisionRegisterView.summaryLabel(decisionRegisterSnapshot,Date.now());
      reference.dataset.status=info.status;
      reference.textContent=info.text;
    }
    panel.innerHTML=result.cards.map(c=>
      '<a class="command-card" data-command-key="'+esc(c.key)+'" href="'+esc(c.href)+'">'+
      '<span class="command-label">'+esc(c.name)+'</span>'+
      '<strong class="command-value">'+esc(c.value)+'</strong>'+
      '<small>'+esc(c.detail)+'</small></a>').join('');
    panel.querySelectorAll('a[href="#catch-all-summary"]').forEach(link=>link.addEventListener('click',()=>{
      const detail=byId('catch-all-summary');if(!detail)return;detail.open=true;
      const lane=link.dataset.commandKey==='gaps'?'coverage':link.dataset.commandKey==='waiting'?'tracked':'';
      if(lane){const group=detail.querySelector('details[data-group="'+lane+'"]');if(group)group.open=true;}
    }));
    byId('command-center-source-list').innerHTML=result.sources.map(s=>
      '<li data-available="'+String(s.available)+'">'+esc(s.name)+' · '+
      (s.available?esc(s.red+' red / '+s.amber+' amber'):'unavailable')+'</li>').join('');
  }
  function drawDailyBrief(precomputedPortfolio){
    const target=byId('daily-brief-priorities'),counts=byId('daily-brief-counters');
    if(!target||!counts||!dailyBriefCore||!changeBriefView||!portfolio)return;
    const changed=changeBriefView.project(state.board?.change_brief),
      prioritized=precomputedPortfolio||portfolio.build(state.board,(kind,id)=>
        reviews.isHidden(reviewed,kind,id,syncId()),initiativeView()),
      plan=autoFollowupPlan();
    const productReviewKeys={};
    if(productFocus&&personalReady&&decisionRegisterView?.hasPersonalReady?.()){
      const groupIds=new Map();
      for(const item of prioritized.priorities){
        const parent=item.key==='roadmap'&&productFocus.parentId(item);
        if(!parent||!state.board?.workstreams?.roadmap?.products?.some(p=>String(p.task_id)===parent))continue;
        if(!groupIds.has(parent))groupIds.set(parent,productFocus.groupActionId(parent,prioritized.priorities));
        const id=groupIds.get(parent);if(id)productReviewKeys[item.key+':'+item.order.task_id]='roadmap:'+id;
      }
    }
    const daily=dailyBriefCore.build({board:state.board,
      changes:changed,followupPlan:plan,privateReady:personalReady,
      portfolioPriorities:prioritized.priorities,todayET:easternISO(),nowMs:Date.now(),reference:decisionRegisterSnapshot,
      productReviewKeys,...(personalReady&&decisionRegisterView?.hasPersonalReady?.()?{personalActions:actionPlan.entries}:{})});
    lastDailyModel=daily;
    drawCommandCenter(daily,prioritized,plan);
    txt('daily-brief-sync',daily.syncedAt?
      'ClickUp read '+syncTime(daily.syncedAt)+' · ET':
      'No verified source sync yet');
    txt('daily-brief-summary',dailyBriefCore.summary(daily));
    const list=[];
    if(daily.status==='ready'){
      if(daily.counts.due)list.push(['due',daily.counts.due+' check-back'+
        (daily.counts.due===1?'':'s')+' due']);
      if(daily.counts.replies)list.push(['exception',daily.counts.replies+
        ' recorded repl'+(daily.counts.replies===1?'y':'ies')+' to review']);
      if(daily.changesVerified){
        const changedCount=daily.counts.new+daily.counts.updated;
        if(changedCount)list.push(['exception',changedCount+' ClickUp changes']);
        if(daily.counts.cleared)list.push(['clear',daily.counts.cleared+
          ' no longer Waiting On']);
      }
      if(!list.length)list.push(['clear','No new verified exceptions']);
      if(daily.coordination?.counts.coverage)list.push(['exception',daily.coordination.counts.coverage+' evidence gaps (separate checks)']);
    }else list.push(['exception','Source requires verification']);
    counts.innerHTML=list.map(([kind,text])=>
      '<span class="daily-brief-counter" data-kind="'+kind+'">'+esc(text)+'</span>').join('');
    const labels={checkback:'Check-back due',reply:'Recorded reply',
      'new-waiting':'New Waiting On',handoff:'Handoff changed',
      'new-risk':'New task alert',changed:'ClickUp change',
      critical:'Existing critical alert'};
    target.innerHTML=daily.priorities.length?
      daily.priorities.map(entry=>
        '<article class="daily-brief-item">'+
          '<span class="daily-brief-kind">'+esc(labels[entry.kind]||'Review')+
            ' · '+esc(entry.workstream||'ClickUp')+'</span>'+
          '<a href="'+esc(entry.url)+'" target="_blank" rel="noopener noreferrer">'+
            esc(entry.title)+' ↗</a>'+
          '<p>'+esc(entry.reason)+'</p>'+
          decisionRegisterCard(entry)+
          (commandCenter?
            (function(){
              const ctx=commandCenter.taskContext(entry,prioritized);
              return '<details class="task-evidence"><summary>Task evidence &amp; next checks</summary>'+
                '<div class="task-evidence-content">'+
                (ctx.found?
                  '<p><strong>Snapshot status:</strong> '+esc(ctx.status)+'</p>'+
                  '<p><strong>Due / review:</strong> '+esc(ctx.due)+'</p>'+
                  '<p><strong>Assignee:</strong> '+esc(ctx.owner)+'</p>'+
                  '<p><strong>Waiting On:</strong> '+esc(ctx.waiting)+'</p>':
                  '<p>Not in the current red/amber task projection; verify the linked ClickUp task.</p>')+
                '<p><strong>Workstream check:</strong> '+esc(ctx.playbook)+'</p>'+
                '<p>Snapshot-only context. Open the linked ClickUp task to confirm live comments and approvals.</p>'+
                '</div></details>';
            })():'')+
          (entry.nextAction?
            '<div class="daily-brief-next" data-lane="'+esc(entry.nextAction.lane)+'">'+
              '<strong>'+esc(entry.nextAction.label)+'</strong>'+
              '<span>'+esc(entry.nextAction.next)+'</span>'+
              '<small>'+esc(entry.nextAction.basis)+'</small>'+
            '</div>':'')+
          (entry.canCopy&&entry.person?
            '<div class="daily-brief-actions"><button type="button" '+
              'class="daily-brief-copy" data-daily-copy="'+esc(entry.person)+'">'+
              'Copy suggested '+esc(entry.person)+' follow-up</button></div>':'')+
        '</article>').join(''):
      '<p class="daily-brief-empty">'+(daily.status==='ready'?
        'No immediate priority identified within available coverage. '+
        'Evidence gaps, tracked commitments and open risks remain available separately.':
        'A dependable top-three brief cannot be prepared until the latest ClickUp source is verified.')+
      '</p>';
    txt('daily-brief-limit',daily.note+
      ' Only genuine new exceptions can trigger an optional browser notification. '+
      'Messages are never sent to teammates.');
    updateDailyAlertControls();
    // OS alerts are explicitly opt-in and only delivered while the tab is
    // open in the background. No permission prompts during ordinary renders.
    exceptionAlerts?.notify(daily);
  }
  function updateDailyAlertControls(){
    const enable=byId('daily-brief-alerts-enable'),disable=byId('daily-brief-alerts-disable');
    if(!enable||!disable)return;
    const s=exceptionAlerts?.status()||'unsupported';
    enable.hidden=s==='on'||s==='unsupported'||s==='denied'||s==='unavailable';
    disable.hidden=s!=='on';
    txt('daily-brief-alert-status',s==='on'?
      'Enabled · exceptions only · dashboard must remain open':
      s==='denied'?'Browser notifications blocked in device settings':
      s==='unsupported'?'Browser does not support this notification method':
      s==='unavailable'?'Sign in before enabling browser alerts':
      'Optional · only when the dashboard stays open');
  }
  async function enableDailyAlerts(button){
    if(!lastDailyModel||!exceptionAlerts)return;
    button.disabled=true;
    const result=await exceptionAlerts.request(lastDailyModel);
    button.disabled=false;
    updateDailyAlertControls();
    if(result==='granted')
      setNotice('Quiet browser alerts enabled for NEW exceptions only. The app must remain open in a browser tab; no email or Google Chat message will be sent.');
    else if(result==='denied')
      setNotice('Browser notification permission was not granted. Daily brief remains available here.','error');
    else setNotice('Browser alerts could not be enabled on this device. The in-app daily brief still works.','error');
  }
  function autoFollowupPlan(byPerson){
    const source=state.board?.followup_index,
      sourceReady=source?.source==='explicit-waiting-on'&&Array.isArray(source.items);
    const results=byPerson||teamFollowups.pendingPeople(state.board,portfolio,
      (kind,id)=>reviews.isHidden(reviewed,kind,id,syncId()));
    const sync=state.board?.meta?.last_sync;
    const age=sync?Date.now()-Date.parse(sync):Infinity;
    const sourceFresh=Boolean(sync&&Number.isFinite(age)&&age>=-10*60000&&
      age<=3*3600000&&state.board?.meta?.stale!==true&&
      state.board?.meta?.latest_result!=='error');
    return followupAutopilot?.build(results,followupDecision,{
      sourceReady,evidenceReady:personalReady,sourceFresh,
      unavailable:sourceReady?Math.max(0,5-(source.scanned_sources||0)):5
    })||null;
  }
  function drawAutoFollowups(plan){
    const panel=byId('followup-auto-list'),footnote=byId('followup-auto-footnote');
    if(!panel||!footnote)return;
    if(!plan?.sourceReady){
      txt('followup-auto-source','ClickUp Waiting On sync unavailable');
      txt('followup-auto-summary','No verified Waiting On snapshot yet. A missing source is not an all-clear.');
      panel.innerHTML='<p class="followup-auto-quiet">No draft prepared until a verified ClickUp snapshot is available.</p>';
      footnote.hidden=true;return;
    }
    const t=plan.totals;
    txt('followup-auto-source',!plan.evidenceReady?
      (5-plan.unavailable)+' of 5 workstreams scanned · Contact history loading':
      plan.unavailable?(5-plan.unavailable)+' of 5 workstreams scanned · Partial coverage':
      'All five workstreams scanned · US Eastern');
    txt('followup-auto-summary',!plan.evidenceReady?
      'Private contact history not ready: full preview available, one-click suggested copy paused.':
      t.ready+' possible new check-in'+(t.ready===1?'':'s')+
      ' · '+t.review+' existing conversations / sources to review'+
      (t.waiting?' · '+t.waiting+' waiting quietly':'')+
      (t.skipped?' · '+t.skipped+' task links need verification':''));
    const active=plan.people.filter(group=>group.urgent>0);
    const latest=changeBriefView?.project(state.board?.change_brief);
    // Only a verified two-sync comparison may quiet familiar groups. Manual
    // check-backs and observed replies are never hidden by a lack of task edits.
    const canQuiet=latest?.status==='ready'&&!plan.unavailable&&plan.evidenceReady;
    const changed=latest?.changedKeys||new Set();
    const needsNewAction=group=>Boolean(group.checkDue.length||group.replyReview.length||
      group.items.some(entry=>changed.has(entry.item.key+':'+entry.item.order.task_id)));
    const shown=canQuiet?active.filter(needsNewAction):active;
    const familiar=canQuiet?active.filter(group=>!needsNewAction(group)):[];
    footnote.hidden=false;
    if(!active.length){
      panel.innerHTML='<p class="followup-auto-quiet">'+
        (plan.unavailable?'No new contact suggested in the available workstreams. Other sources may be missing.':
        t.visible?'No new contact suggested. Some Waiting On tasks have recorded holds or future reviews.':
        'No visible explicit Waiting On tasks in the latest snapshot.')+
        ' No manual entry needed.</p>';
      return;
    }
    function renderCard(group){
      const review=group.review.length,ready=group.ready.length,quiet=group.waiting.length;
      const highlightRank=entry=>entry.decision?.kind==='check-due'?0:
        entry.decision?.kind==='reply-review'?1:
        changed.has(entry.item.key+':'+entry.item.order.task_id)?2:3;
      const highlighted=group.items.filter(entry=>entry.bucket!=='waiting')
        .slice().sort((a,b)=>highlightRank(a)-highlightRank(b)).slice(0,2);
      const guidance=group.guidance||{lane:'verify',label:'Verify sources first',
        next:'Check current task and communications before contacting someone.'};
      return '<article class="followup-auto-card">'+
        '<div class="followup-auto-card-head"><h3>'+esc(group.person)+'</h3>'+
        '<span class="followup-auto-card-label">'+group.items.length+
        ' current Waiting On task'+(group.items.length===1?'':'s')+'</span></div>'+
        '<div class="followup-auto-counts">'+
        (ready?'<span class="followup-auto-pill" data-kind="ready">'+ready+
          ' possible new check-in'+(ready===1?'':'s')+'</span>':'')+
        (review?'<span class="followup-auto-pill" data-kind="review">'+review+
          ' to verify first</span>':'')+
        (quiet?'<span class="followup-auto-pill" data-kind="waiting">'+quiet+
          ' waiting / scheduled</span>':'')+
        '</div>'+
        '<div class="followup-next" data-lane="'+esc(guidance.lane)+'">'+
          '<strong>'+esc(guidance.label)+'</strong>'+
          '<span>'+esc(guidance.next)+'</span></div>'+
        '<ul class="followup-auto-tasklist">'+highlighted.map(entry=>{
          return '<li><a href="'+esc(entry.item.order.url)+'" target="_blank" rel="noopener noreferrer">'+
            esc(entry.item.order.name||'Untitled task')+' ↗</a>'+
            '<small>'+esc(entry.decision?.text||'Check source first')+'</small></li>';
        }).join('')+'</ul>'+
        '<p class="followup-auto-hint">'+
          (!plan.evidenceReady?'Private contact history unavailable. ':
            review?'Recorded contact, reply, or uncertainty needs a live check. ':
            'No contact evidence recorded in this journal. ')+
          'Google Chat is not synced.</p>'+
        '<div class="followup-auto-actions">'+
        (ready&&group.copyEnabled?'<button type="button" data-followup-fast-copy="'+esc(group.person)+
          '">Copy '+ready+' suggested task'+(ready===1?'':'s')+'</button>':'')+
        '<button type="button" data-followup-fast-review="'+esc(group.person)+
          '">Preview all '+group.items.length+'</button></div></article>';
    }
    const quietList=familiar.length?
      '<details id="followup-auto-unchanged" class="followup-auto-unchanged">'+
      '<summary>'+familiar.length+' familiar teammate group'+
      (familiar.length===1?'':'s')+
      ' · unchanged since last sync · available anytime</summary>'+
      '<p class="followup-auto-unchanged-note">No new ClickUp change was detected for these tasks. '+
      'Their Waiting On values remain active; check earlier Chat messages before sending.</p>'+
      '<div class="followup-auto-list">'+familiar.map(renderCard).join('')+'</div></details>':'';
    panel.innerHTML=(shown.length?shown.map(renderCard).join(''):
      '<p class="followup-auto-quiet">No newly changed follow-ups. '+
      'Existing Waiting On tasks remain available below, without needing to reread them.</p>')+
      quietList;
  }
  function copyReady(person,button){
    const who=teamFollowups?.personName(person);
    if(!who||!followupAutopilot)return;
    // Recompute immediately before clipboard use; never trust cached DOM or
    // stale task selections after a ClickUp snapshot or private note refresh.
    const plan=autoFollowupPlan();
    const group=plan?.people?.find(p=>p.person.toLowerCase()===who.toLowerCase());
    const draft=followupAutopilot.readyDraft(group,teamFollowups.message);
    if(!plan?.sourceReady||plan.unavailable||!plan.evidenceReady||
      !group?.copyEnabled||!draft){
      setNotice('No uncontacted check-in candidates verified in this snapshot. Check previous Chat messages or use Preview all.','error');
      return;
    }
    const label=button.textContent;button.disabled=true;
    copyText(draft).then(()=>{
      if(button.isConnected)button.textContent='Copied ✓';
      setNotice('Copied '+group.ready.length+' possible new check-in task'+
        (group.ready.length===1?'':'s')+' for '+who+
        '. Check prior Google Chat messages before sending. Nothing was sent or recorded automatically.');
    }).catch(()=>{
      setNotice('Clipboard unavailable. Use Preview all to select and copy manually.','error');
    }).finally(()=>{
      setTimeout(()=>{if(button.isConnected){button.disabled=false;button.textContent=label;}},1800);
    });
  }
  function drawTeamFollowups(){
    if(!teamFollowups)return;
    const reviewedHere=function(kind,id){
      return reviews.isHidden(reviewed,kind,id,syncId());
    };
    const byPerson=teamFollowups.pendingPeople(state.board,portfolio,reviewedHere);
    const quickPlan=autoFollowupPlan(byPerson);
    drawAutoFollowups(quickPlan);
    if(!byPerson.some(entry=>entry.person.toLowerCase()===state.followupPerson.toLowerCase())){
      // Auto-select the most useful next teammate, not the largest busywork list.
      state.followupPerson=quickPlan?.people?.find(p=>p.urgent>0)?.person||
        quickPlan?.people?.[0]?.person||'';
    }
    const people=byId('followup-people');
    people.hidden=byPerson.length===0;
    const focusedPerson=people.contains(document.activeElement)?
      document.activeElement?.dataset?.followupPerson:'';
    people.innerHTML=byPerson.map(function(entry){
      const person=entry.person;
      return '<button type="button" data-followup-person="'+esc(person)+
        '" aria-pressed="'+String(person===state.followupPerson)+'">'+
        esc(person)+' <span>'+String(entry.result?.eligible||0)+'</span></button>';
    }).join('');
    if(focusedPerson){
      const button=[...people.querySelectorAll('[data-followup-person]')].find(el=>
        el.dataset.followupPerson===focusedPerson);
      if(button)button.focus({preventScroll:true});
    }
    drawContactHistory(byPerson);
    const candidates=teamFollowups.verifyCandidates(state.board,reviewedHere);
    const reviewBox=byId('waiting-on-review'),
      indicator=byId('followup-review-indicator'),
      reviewList=byId('waiting-on-review-list');
    const needsReview=candidates.ready?candidates.items.length:0;
    reviewBox.hidden=!needsReview;
    indicator.hidden=!needsReview;
    indicator.title=needsReview+' possible Waiting On gaps to verify';
    txt('waiting-on-review-count',needsReview);
    reviewList.innerHTML=needsReview?candidates.items.map(function(item){
      const task=item.order||{};
      return '<li><a href="'+esc(task.url)+
        '" target="_blank" rel="noopener noreferrer">'+
        esc(task.name||'Untitled task')+' ↗</a>'+
        '<span>'+esc(item.label)+' · '+esc(task.status||'Waiting or blocked')+
        '</span></li>';
    }).join(''):'';
    const list=byId('followup-items'),copy=byId('followup-copy'),
      quickCopy=byId('followup-ready-copy');
    quickCopy.hidden=true;quickCopy.disabled=true;
    if(!byPerson.length){
      // No one with a pending task: remove all teammate chips, including the
      // previously selected person if their outstanding count became zero.
      const index=state.board?.followup_index;
      const ready=index?.source==='explicit-waiting-on'&&Array.isArray(index.items);
      const unavailable=ready?Math.max(0,5-(index.scanned_sources||0)):0;
      txt('followup-status',!ready?'Waiting for the latest ClickUp sync.':
        unavailable?'No verified follow-ups in available sources · '+
          unavailable+' sources unavailable':'No teammate follow-ups right now.');
      list.innerHTML=ready?
        '<li class="followup-empty">No one to follow up with right now.</li>':'';
      copy.disabled=true;copy.textContent='Preview & copy';return;
    }
    const selected=byPerson.find(entry=>entry.person===state.followupPerson)?.result;
    if(!selected||!selected.ready){
      txt('followup-status',state.board?.followup_index?.source==='explicit-waiting-on'?
        'No teammates in the ClickUp Waiting On options yet.':
        'Waiting for the latest ClickUp sync.');
      list.innerHTML='';copy.disabled=true;copy.textContent='Preview & copy';return;
    }
    const amount=selected.items.length;
    const candidate=selected.items.filter(item=>followupDecision(item).draftEligible);
    txt('followup-status',(amount?amount+' Waiting On '+selected.person+' · '+
      candidate.length+' possible check-in(s) · '+(amount-candidate.length)+
      ' need verification before messaging':
      '0 follow-ups for '+selected.person+' · All clear')+
      (selected.unavailable?' · '+selected.unavailable+' sources unavailable':''));
    copy.disabled=amount===0;
    copy.textContent='Preview & copy '+amount;
    quickCopy.hidden=candidate.length===0;
    quickCopy.disabled=candidate.length===0;
    quickCopy.textContent='Copy '+candidate.length+' suggested';
    quickCopy.title='Copy only tasks without a recorded contact hold. A blank journal is not proof no message was sent.';
    copy.title='Preview, select, and edit a Google Chat draft. All visible tasks are initially selected; no message is sent.';
    list.innerHTML=amount?selected.items.map(function(item){
      const order=item.order||{};
      const source=order.is_parked?'On hold · Waiting On':'Waiting On';
      const product=teamFollowups.productName(item);
      const decision=followupDecision(item);
      return '<li class="followup-item">'+
        (product?'<div class="followup-product">PRODUCT: '+esc(product)+'</div>':'')+
        '<a href="'+esc(order.url)+'" target="_blank" rel="noopener noreferrer">'+
          esc(order.name||'Untitled task')+' ↗</a>'+
        '<span><i class="followup-dot '+esc(item.health)+'" aria-hidden="true"></i>'+
          esc(item.label)+' · '+source+'</span>'+
        '<span class="activity-followup-status" data-kind="'+esc(decision.kind)+'">'+
          esc(decision.text)+' · '+(decision.draftEligible?'Check-in candidate':'Verify before sending')+
          '</span><small>'+esc(decision.reason)+'</small>'+
        activityButton(item.key,order.task_id)+
        '</li>';
    }).join('') :'<li class="followup-empty">0 follow-ups · All clear for this teammate.</li>';
  }
  function copyTeam(person,button){
    const selected=followupSelection(person);
    if(!selected?.ready||!selected.items?.length){
      setNotice('No visible Waiting On tasks for '+person+' to preview.');return;
    }
    state.followupPerson=selected.person;
    const entries=selected.items.map(item=>({item,decision:followupDecision(item)}));
    const opened=followupComposer?.open({
      person:selected.person,entries,syncedAt:state.board?.meta?.last_sync||'',
      unavailable:selected.unavailable
    },copyText,button,(count,who)=>{
      setNotice('Copied '+count+' selected Waiting On task'+(count===1?'':'s')+
        ' for '+who+'. Review prior contact and live ClickUp before sending. Nothing was sent automatically.');
    },record=>{
      openFollowupTracker(record.person,record.items,'chat-sent',button);
    });
    if(!opened)setNotice('Unable to open the copy-only follow-up preview. Please refresh and retry.','error');
  }
  function copyChase(name, button) {
    if(name==='Vicky'){copyTeam('Vicky',button);return;}
    const group=state.board.chase.find(function (g) {return g.name===name;});
    if (!group) return;
    const rows=stageOrders(group.orders).filter(function(o){return (o.health==='red'||o.health==='amber')&&isVisible(o,'custom')&&matchesCustomHealth(o);});
    const lines=['Follow-up for '+name,''];
    rows.forEach(function (o,i) {
      lines.push((i+1)+'. '+o.name+' | '+o.status+' | '+waitText(o)+
        (o.due_date?' | due '+fmtDay(o.due_date):' | due date not set'));
      const reasons=(o.flags||[]).map(function (f) {return f.reason;});
      lines.push('   Pending: '+(reasons.length?reasons.join('; '):'Waiting on '+name));
      lines.push('   '+o.url);
    });
    copyText(lines.join('\n')).then(function () {
      button.textContent='Copied ✓';setTimeout(function(){button.textContent='Copy list';},2000);
    }).catch(function () {setNotice('Clipboard access is unavailable in this browser. Try a current HTTPS browser.','error');});
  }
  function drawChase() {
    const groups=state.board.chase.map(function (g) {return {name:g.name,orders:stageOrders(g.orders).filter(function(o){return (o.health==='red'||o.health==='amber')&&isVisible(o,'custom')&&matchesCustomHealth(o);})};})
      .filter(function (g) {return g.orders.length;});
    byId('chase').innerHTML=groups.length?groups.map(function (g) {
      return '<div class="chase-group"><div class="chase-head"><div class="chase-name">'+esc(g.name)+
        '<span class="count-pill">'+g.orders.length+'</span></div><button class="copy-button" data-copy="'+esc(g.name)+'">'+(g.name==='Vicky'?'Copy top 10 message':'Copy list')+'</button></div>'+
        g.orders.map(function (o) {return '<div class="chase-item"><span>'+link(o)+'<br>'+claudeButton(o)+reviewControl(o,'custom')+'</span><span class="wait-tag">'+esc(waitText(o))+'</span></div>';}).join('')+'</div>';
    }).join(''):empty('No follow-ups here','Nothing waiting on others in this view.');
    byId('chase').querySelectorAll('[data-copy]').forEach(function (b) {
      b.addEventListener('click',function () {copyChase(this.dataset.copy,this);});
    });
  }
  function sortedOrders(orders) {
    const sort=byId('sort-select').value;
    return orders.slice().sort(function (a,b) {
      if (sort==='name') return a.name.localeCompare(b.name);
      if (sort==='wait') return (b.days_waiting||0)-(a.days_waiting||0)||a.name.localeCompare(b.name);
      if (sort==='due') return (a.due_date||'9999-12-31').localeCompare(b.due_date||'9999-12-31');
      return (healthRank[a.health]-healthRank[b.health]) ||
        (a.due_date||'9999-12-31').localeCompare(b.due_date||'9999-12-31');
    });
  }
  function filteredOrders() {
    const query=byId('search').value.trim().toLowerCase();
    const health=byId('health-filter').value;
    const who=byId('waiting-filter').value;
    return sortedOrders(stageOrders(state.board.orders).filter(function (o) {
      if (o.health==='green') return false;
       if (!isVisible(o,'custom')) return false;
      if (health!=='all' && o.health!==health) return false;
      if (who==='blank' && o.waiting_on) return false;
      if (who!=='all' && who!=='blank' && o.waiting_on!==who) return false;
      if (query && [o.name,o.company,o.customer_name,o.status,o.order_no].join(' ').toLowerCase().indexOf(query)<0) return false;
      return true;
    }));
  }
  function tableOrder(o) {
    return '<tr><td><span class="health-tag '+esc(o.health)+'">'+esc(o.health)+'</span></td><td class="order-cell">'+link(o)+
      '<div class="cell-secondary">'+esc(client(o))+'</div>'+claudeButton(o)+reviewControl(o,'custom')+'</td><td>'+statusHtml(o)+'</td><td>'+esc(o.waiting_on||'Not set')+'</td>'+
      '<td>'+esc(waitText(o))+(o.status_since_source==='estimate'?' <span title="Estimated from date updated">~</span>':'')+'</td><td>'+esc(fmtDay(o.due_date))+'</td>'+
      '<td>'+esc(fmtDay(o.production_eta))+'</td><td>'+esc(o.payment_status||'Not set')+'</td><td class="small-flags">'+flagHtml(o)+'</td></tr>';
  }
  function mobileOrder(o) {
    return '<article class="mobile-order-card"><div class="mobile-top">'+dots(o)+'<div>'+link(o)+'<div class="order-sub">'+esc(client(o))+'</div></div></div>'+
      '<div class="mobile-meta"><span>'+esc(o.stage||o.status)+'</span><span>Waiting: '+esc(o.waiting_on||'Not set')+'</span><span>'+esc(waitText(o))+'</span><span>Due: '+esc(fmtDay(o.due_date))+'</span></div>'+
      '<div class="badges">'+flagHtml(o)+'</div>'+claudeButton(o)+reviewControl(o,'custom')+'</article>';
  }
  function renderTable(orders) {
    if (!orders.length) return empty('Nothing matches','Try clearing a filter or searching for a different name.');
    return '<div class="table-wrap desktop-table"><table><thead><tr><th>Health</th><th>Order / client</th><th>Status</th><th>Waiting on</th><th>Days</th><th>Due</th><th>Prod. ETA</th><th>Payment</th><th>Flags</th></tr></thead><tbody>'+
      orders.map(tableOrder).join('')+'</tbody></table></div><div class="mobile-order">'+orders.map(mobileOrder).join('')+'</div>';
  }
  function drawAll() {
    const rows=filteredOrders();
    txt('order-count',rows.length);
    byId('all-orders').innerHTML=rows.length?renderTable(rows):
      empty('No custom order alerts','Active orders with no current flags are on the On-track tab.');
  }
  function closeoutCard(o) {
    const time=deliveryWatch(o);
    return '<article class="order-row closeout-row">'+dots(o)+
      '<div class="order-main">'+link(o)+
      '<div class="order-sub">Payment: '+esc(o.payment_status||'Not marked')+' · Delivered On: '+esc(fmtDay(o.delivered_on))+' · '+esc(time)+'</div>'+
      '<div class="badges">'+flagHtml(o)+'</div>'+claudeButton(o)+reviewControl(o,'custom')+'</div>'+
      '<span class="closeout-status">Delivered</span></article>';
  }
  function drawCloseout() {
    const delivered=state.board.closeout||[];
    const actionable=delivered.filter(function(o){return (o.health==='red'||o.health==='amber')&&isVisible(o,'custom')&&matchesCustomHealth(o);});
    txt('closeout-count',actionable.length);
    const red=actionable.filter(function(o){return o.health==='red';}).length;
    const amber=actionable.filter(function(o){return o.health==='amber';}).length;
    txt('closeout-summary',red+' payment checks · '+amber+' follow-up reviews');
    byId('closeout-orders').innerHTML=actionable.length?actionable.map(closeoutCard).join(''):
      empty('No delivered orders need attention','Delivered orders without warnings appear on the On-track tab until completion.');
  }
  function moldCell(o) {
    return '<tr><td><span class="health-tag '+esc(o.health)+'">'+esc(o.health)+'</span></td>'+
      '<td class="order-cell">'+link(o)+'<div class="mold-row-action">'+claudeButton(o,'mold')+reviewControl(o,'mold')+'</div></td><td>'+esc(o.status)+'</td>'+
      '<td>'+esc(fmtDay(o.due_date))+'</td>'+
      '<td>'+esc(o.days_since_update==null?'Unknown':o.days_since_update+'d ago')+'</td>'+
      '<td>'+esc(o.priority||'Normal')+'</td><td class="small-flags">'+flagHtml(o)+'</td></tr>';
  }
  function moldMobile(o) {
    return '<article class="mobile-order-card"><div class="mobile-top">'+dots(o)+'<div>'+link(o)+'</div></div>'+
      '<div class="mobile-meta"><span>'+esc(o.status)+'</span><span>Due: '+esc(fmtDay(o.due_date))+
      '</span><span>Updated: '+esc(o.days_since_update==null?'Unknown':o.days_since_update+'d ago')+
      '</span><span>Priority: '+esc(o.priority||'Normal')+'</span></div>'+
      '<div class="badges">'+flagHtml(o)+'</div>'+claudeButton(o,'mold')+reviewControl(o,'mold')+'</article>';
  }
  function drawMold() {
    const tracker=state.board.mold_tracker||{};
    const all=tracker.orders||[];
    const alerts=all.filter(function(o){return (o.health==='red'||o.health==='amber')&&isVisible(o,'mold');});
    txt('mold-count',alerts.length);
    const counts=tracker.counts||{red:0,amber:0,green:0,complete:0};
    byId('mold-summary').innerHTML=
      '<span class="tracker-badge red">'+esc(alerts.filter(o=>o.health==='red').length)+' urgent</span>'+
      '<span class="tracker-badge amber">'+esc(alerts.filter(o=>o.health==='amber').length)+' watch</span>'+
      '<span class="tracker-badge green">'+esc(counts.green||0)+' on track</span>'+
      (counts.complete?'<span class="tracker-badge muted">'+esc(counts.complete)+' complete</span>':'');
    const q=byId('mold-search').value.trim().toLowerCase();
    const health=byId('mold-filter').value;
    const rows=alerts.filter(o=>(health==='all'||o.health===health)&&
      (!q||(o.name+' '+o.status).toLowerCase().includes(q)));
    const out=byId('mold-orders');
    if(!rows.length) {
      out.innerHTML=empty(alerts.length?'Nothing matches the tracker filters':'No Guild alerts',
        alerts.length?'Clear the search or health filter.':'Green tasks are on the On-track tab. New tasks appear after a successful sync.');
      return;
    }
    out.innerHTML='<div class="table-wrap desktop-table"><table><thead><tr><th>Health</th><th>Task</th>'+
      '<th>Status</th><th>Target date</th><th>Last updated</th><th>Priority</th><th>Flags</th>'+
      '</tr></thead><tbody>'+rows.map(moldCell).join('')+'</tbody></table></div>'+
      '<div class="mobile-order">'+rows.map(moldMobile).join('')+'</div>';
  }

  function drawParked() {
    const list=state.board.parked;
    txt('parked-counter',list.length);
    const reviewCount=state.board.counts.parked_overdue||0;txt('parked-review-label',reviewCount ? ' · '+reviewCount+' overdue review'+(reviewCount===1?'':'s') : '');
    byId('parked-list').innerHTML=list.length?list.map(tinyOrder).join(''):
      empty('No orders parked','There are no paused orders in this list.');
    byId('parked-list').hidden=!state.parkedOpen;
    byId('parked-toggle').setAttribute('aria-expanded',String(state.parkedOpen));
    txt('parked-caret',state.parkedOpen?'Hide −':'Show +');
  }
  function drawGuildTimeline(){
    // This does not contribute to ClickUp health totals or action queues.
    const ids=['guild-timeline-status','guild-timeline-summary',
      'guild-timeline-gantt','guild-timeline-table'];
    if(!guildTimelineView||!guildTimelineView.render||!byId(ids[0]))return;
    const result=guildTimelineView.render(state.board.guild_timeline);
    for(const [i,key] of ['status','summary','chart','table'].entries())
      byId(ids[i]).innerHTML=result[key]||'';
  }
  function drawGuildOntrack() {
    const tracker=state.board.mold_tracker||{};
    const all=(tracker.orders||[]).filter(function(o){return o.health==='green';});
    txt('guild-ontrack-count',all.length);
    const query=byId('guild-ontrack-search').value.trim().toLowerCase();
    const rows=all.filter(function(o){return !query||(o.name+' '+o.status).toLowerCase().includes(query);});
    if(byId('guild-ontrack-sort').value==='name')rows.sort(function(a,b){return a.name.localeCompare(b.name);});
    else rows.sort(function(a,b){return (a.due_date||'9999-12-31').localeCompare(b.due_date||'9999-12-31')||a.name.localeCompare(b.name);});
    byId('guild-ontrack-orders').innerHTML=rows.length?
      '<div class="table-wrap desktop-table"><table><thead><tr><th>Health</th><th>Task</th><th>Status</th><th>Target date</th><th>Last updated</th><th>Priority</th><th>Flags</th></tr></thead><tbody>'+
      rows.map(moldCell).join('')+'</tbody></table></div><div class="mobile-order">'+rows.map(moldMobile).join('')+'</div>':
      empty(all.length?'No matching Guild tasks':'No Guild tasks are on track','Try another search, or monitor the Today tab for tasks with warnings.');
  }
  function drawCustomOntrack() {
    const all=(state.board.orders||[]).filter(function(o){return o.health==='green';});
    txt('ontrack-count',all.length);
    const query=byId('ontrack-search').value.trim().toLowerCase();
    const who=byId('ontrack-waiting-filter').value;
    const rows=all.filter(function(o){
      if(who==='blank'&&o.waiting_on)return false;
      if(who!=='blank'&&who!=='all'&&o.waiting_on!==who)return false;
      return !query||[o.name,o.company,o.customer_name,o.status,o.order_no].join(' ').toLowerCase().includes(query);
    });
    const sort=byId('ontrack-sort').value;
    rows.sort(function(a,b){
      if(sort==='name')return a.name.localeCompare(b.name);
      if(sort==='wait')return (b.days_waiting||0)-(a.days_waiting||0)||a.name.localeCompare(b.name);
      return (a.due_date||'9999-12-31').localeCompare(b.due_date||'9999-12-31')||a.name.localeCompare(b.name);
    });
    byId('ontrack-orders').innerHTML=rows.length?renderTable(rows):
      empty(all.length?'No matching on-track orders':'No active orders are on track','Green orders will appear here once all current health flags clear.');
    const delivered=(state.board.closeout||[]).filter(function(o){return o.health==='green';});
    txt('ontrack-closeout-count',delivered.length);
    byId('ontrack-closeout-orders').innerHTML=delivered.length?delivered.map(closeoutCard).join(''):
      empty('No delivered orders without warnings','Any eligible delivered orders awaiting final closeout appear here.');
  }

  // Other workstreams have independent ClickUp health rules: never apply
  // Custom Orders payment or Guild mold checks to these task lists.
  function workstreamRow(o,kind) {
    return '<tr><td><span class="health-tag '+esc(o.health)+'">'+esc(o.health)+'</span></td>'+
      '<td class="order-cell">'+link(o)+
      '<div class="workstream-task-controls">'+claudeButton(o,kind)+reviewControl(o,kind)+'</div></td>'+
      '<td>'+esc(o.status)+'</td><td>'+esc(o.owner||'Unassigned')+'</td>'+
      '<td>'+esc(fmtDay(o.due_date))+'</td><td>'+esc(o.days_since_update==null?'Unknown':o.days_since_update+'d ago')+'</td>'+
      '<td>'+esc(o.priority||'Normal')+'</td>'+
      '<td class="small-flags workstream-flags">'+flagHtml(o)+'</td></tr>';
  }
  function workstreamMobile(o,kind) {
    return '<article class="mobile-order-card"><div class="mobile-top">'+dots(o)+'<div>'+link(o)+'</div></div>'+
      '<div class="workstream-mobile-meta"><span>'+esc(o.status)+'</span>'+
      '<span>Owner: '+esc(o.owner||'Unassigned')+'</span>'+
      '<span>Due: '+esc(fmtDay(o.due_date))+'</span>'+
      '<span>Updated: '+esc(o.days_since_update==null?'Unknown':o.days_since_update+'d ago')+'</span>'+
      '<span>Priority: '+esc(o.priority||'Normal')+'</span></div>'+
      '<div class="badges">'+flagHtml(o)+'</div>'+
      '<div class="workstream-task-controls">'+claudeButton(o,kind)+reviewControl(o,kind)+'</div></article>';
  }
  function workstreamTable(rows,kind) {
    if(!rows.length)return empty('No matching tasks','Clear filters or switch tabs to see more tasks.');
    return '<div class="table-wrap desktop-table workstream-table"><table><thead><tr>'+
      '<th>Health</th><th>Task</th><th>Status</th><th>Assignee</th>'+
      '<th>Due / next review</th><th>Last update</th><th>Priority</th><th>Flags</th>'+
      '</tr></thead><tbody>'+rows.map(o=>workstreamRow(o,kind)).join('')+'</tbody></table></div>'+
      '<div class="mobile-order">'+rows.map(o=>workstreamMobile(o,kind)).join('')+'</div>';
  }
  function sortWorkstream(rows,sort) {
    return rows.slice().sort(function(a,b){
      if(sort==='name')return a.name.localeCompare(b.name);
      if(sort==='priority') {
        const rank={urgent:0,high:1,normal:2,low:3};
        const p=(rank[a.priority]??4)-(rank[b.priority]??4);
        if(p)return p;
      }
      return (a.due_date||'9999-12-31').localeCompare(b.due_date||'9999-12-31')||
        a.name.localeCompare(b.name);
    });
  }
  function initiativeTaskCard(o,mode,canAct){
    const id=String(o.task_id||''),current=mode==='focus',waiting=mode==='waiting';
    const verb=current?'pause':waiting?'resume':'start';
    const disabled=!personalReady||initiativeSaving||!canAct;
    const title=current?'Pause: waiting for input':waiting?'Resume this initiative':'Start this initiative';
    const checked=o.health==='red'||o.health==='amber';
    const warning=current&&checked?
      '<p class="initiative-source-warning">ClickUp reports an operational checkpoint warning. It is not a personal performance grade. '+esc((o.flags||[]).map(f=>f.reason).filter(Boolean)[0]||'Verify next action in ClickUp.')+'</p>':'';
    return '<article class="initiative-task initiative-task-'+esc(mode)+'">'+
      '<div class="initiative-task-head"><span class="initiative-state">'+
        (current?'CURRENT · 1 OF 1':waiting?'WAITING · NOT ACTIVE':'QUEUED · NOT STARTED')+'</span>'+
        '<span class="initiative-source-status">ClickUp: '+esc(o.status||'Unverified')+'</span></div>'+
      '<h3>'+link(o)+'</h3>'+
      '<p class="initiative-evidence">Assignee: '+esc(o.owner||'Not recorded')+
        ' · Next ClickUp checkpoint: '+esc(fmtDay(o.due_date))+
        ' · Updated: '+esc(o.days_since_update==null?'Unknown':o.days_since_update+'d ago')+'</p>'+
      warning+
      (waiting?'<p class="initiative-wait-note">Manually paused because input is needed. The ClickUp task remains open; no completion is claimed.</p>':'')+
      '<div class="initiative-task-actions">'+
        '<button type="button" class="initiative-control'+(current?' initiative-pause':'')+
          '" data-initiative-action="'+verb+'" data-initiative-id="'+esc(id)+
          '"'+(disabled?' disabled':'')+' title="'+(disabled?
          (!personalReady?'Private cloud must be connected before changing focus':
            'Complete or pause the current initiative before choosing another'):title)+'">'+title+'</button>'+
        claudeButton(o,'improvements')+
        (!current&&!waiting?'<button type="button" class="initiative-control initiative-pause"'+
          ' data-initiative-action="defer" data-initiative-id="'+esc(id)+
          '"'+(!personalReady||initiativeSaving?' disabled':'')+
          '>Waiting / delegated</button>':'')+
      '</div></article>';
  }
  function drawInitiativeFocus(){
    const view=initiativeView(),available=Boolean(view?.available);
    const sourceNote=byId('improvements-data-state');
    sourceNote.hidden=available;
    if(!available)sourceNote.textContent='Improvement Initiatives are awaiting a successful source sync. No work is scored or selected.';
    const counts=view?.counts||{focus:0,waiting:0,queued:0,complete:0};
    txt('improvements-count-red',counts.focus);
    txt('improvements-count-amber',counts.waiting);
    txt('improvements-count-green',counts.queued);
    txt('improvements-count-active',counts.complete);
    txt('improvements-attention-count',counts.focus);
    txt('improvements-waiting-count',counts.waiting);
    const current=view?.focus;
    byId('improvements-orders').innerHTML=!available?
      empty('Not synced yet','ClickUp data must be available before starting any initiative.'):
      current?initiativeTaskCard(current,'focus',true):
      '<div class="initiative-intro-empty"><strong>No initiative currently started</strong>'+
        '<p>Only an explicitly chosen improvement counts as work in progress. '+ 
        'Queue and waiting items do not add to your action alerts. '+ 
        'Completing a task in ClickUp makes it eligible to leave this lane on the next sync.</p>'+
        (view.next?'<p><strong>Suggested next:</strong> '+esc(view.next.name)+'</p>'+
          initiativeTaskCard(view.next,'next',true):
          '<p>No unstarted initiatives available. Check the waiting list or ClickUp.</p>')+
      '</div>';
    byId('improvements-paused').innerHTML=!available?
      empty('No data yet','The waiting queue appears after the next sync.'):
      view.waiting.length?view.waiting.map(o=>initiativeTaskCard(o,'waiting',!current)).join(''):
      empty('Nothing is waiting on outside input','When a current initiative needs someone else, use Pause and then start another.');
  }
  function drawInitiativeQueue(){
    const view=initiativeView();
    const rows=view?.queue||[];
    txt('improvements-ontrack-count',rows.length);
    const q=byId('improvements-ontrack-search').value.trim().toLowerCase();
    const sort=byId('improvements-ontrack-sort').value;
    const matches=rows.filter(o=>!q||(o.name+' '+o.status+' '+o.owner).toLowerCase().includes(q));
    if(sort==='name')matches.sort((a,b)=>a.name.localeCompare(b.name));
    else if(sort==='priority')matches.sort((a,b)=>{
      const p={urgent:0,high:1,normal:2,low:3};
      return (p[a.priority]??4)-(p[b.priority]??4)||a.name.localeCompare(b.name);
    });
    byId('improvements-ontrack-orders').innerHTML=!view?.available?
      empty('Not synced yet','Queue requires a saved ClickUp snapshot.'):
      matches.length?matches.map(o=>initiativeTaskCard(o,'queue',!view.focus)).join(''):
      empty(rows.length?'Nothing matches the search':'No queued improvements',
        rows.length?'Clear the search to show other initiatives.':
        'A new initiative can be chosen when ClickUp adds one. Waiting items have their own list.');
  }
  function initiativeFeedback(message,error){
    const el=byId('improvements-focus-feedback');
    el.hidden=!message;el.textContent=message||'';
    el.className='initiative-feedback'+(error?' error':'');
    if(state.workspace==='overview')showFocusFeedback(message,error);
  }
  async function handleInitiativeAction(button){
    if(!state.board||initiativeSaving)return;
    if(!personalReady||!window.boardBridge?.savePreferences){
      initiativeFeedback('Cloud preferences are not connected. No initiative was changed.',true);return;
    }
    const action=button.dataset.initiativeAction,id=String(button.dataset.initiativeId||'');
    if(['pause','defer'].includes(action)&&!window.confirm(
      'Confirm that this initiative is waiting for a decision, details, or work from someone else. '+
      'It will leave your current Focus queue and appear under Waiting. '+
      'This does not assign the task or change ClickUp. Continue?'))return;
    if(action==='resume'&&!window.confirm(
      'Resume this waiting initiative as your one current improvement?'))return;
    let patch;
    try{patch=initiativeFocus.transition(state.board,cloudData.prefs,action,id);}
    catch(e){initiativeFeedback(e.message||'This initiative is not eligible.',true);return;}
    initiativeSaving=true;render();
    try{
      cloudStatus('☁ Saving improvement focus…','pending');
      await window.boardBridge.savePreferences(patch);
      cloudData.prefs={...cloudData.prefs,...patch};
      cloudStatus('☁ Improvement focus saved','ok');
      initiativeFeedback(action==='pause'||action==='defer'?
        'Waiting on another person. The next eligible improvement is now at the end of your Focus queue.':
        action==='resume'?'Resumed. This is now your one active improvement.':
          'Started. This is your one active improvement until completed in ClickUp or paused.'); 
    }catch(error){
      cloudStatus('☁ Improvement change not saved','error');
      initiativeFeedback('Nothing was confirmed across devices. '+(error.code||error.message||'Cloud save failed'),true);
    }finally{initiativeSaving=false;render();}
  }
  function drawWorkstream(kind) {
    if(kind==='improvements')return drawInitiativeFocus();
    const tracker=state.board.workstreams&&state.board.workstreams[kind];
    const stream=tracker||{orders:[],counts:{active:0,red:0,amber:0,green:0,complete:0}};
    const all=stream.orders||[],counts=stream.counts||{};
    const visible=all.filter(o=>isVisible(o,kind));
    txt(kind+'-count-red',all.filter(o=>o.health==='red').length);
    txt(kind+'-count-amber',all.filter(o=>o.health==='amber').length);
    txt(kind+'-count-green',counts.green||0);
    txt(kind+'-count-active',counts.active||0);
    txt(kind+'-count-complete',counts.complete||0);
    const stateNote=byId(kind+'-data-state');
    stateNote.hidden=Boolean(tracker);
    if(!tracker) stateNote.textContent='Awaiting the next successful ClickUp sync for this newly connected list. Other workspaces remain available.';
    const alerts=visible.filter(o=>o.health==='red'||o.health==='amber');
    txt(kind+'-attention-count',alerts.length);
    const q=byId(kind+'-search').value.trim().toLowerCase();
    const filter=byId(kind+'-filter').value;
    const rows=sortWorkstream(alerts.filter(o=>
      (filter==='all'||o.health===filter)&&
      (!q||(o.name+' '+o.status+' '+o.owner).toLowerCase().includes(q))),byId(kind+'-sort').value);
    byId(kind+'-orders').innerHTML=rows.length?workstreamTable(rows,kind):
      empty(!tracker?'No synced tasks yet':alerts.length?'Nothing matches these filters':'No current alerts',
        !tracker?'A successful source sync is required.':
          alerts.length?'Try clearing your search or health filter.':
            'Open On-track for green tasks. Reviewed warnings return after the next sync if unresolved.');
  }
  function drawWorkstreamOntrack(kind) {
    if(kind==='improvements')return drawInitiativeQueue();
    const tracker=state.board.workstreams&&state.board.workstreams[kind];
    const all=((tracker&&tracker.orders)||[]).filter(o=>o.health==='green');
    txt(kind+'-ontrack-count',all.length);
    const q=byId(kind+'-ontrack-search').value.trim().toLowerCase();
    const rows=sortWorkstream(all.filter(o=>!q||
      (o.name+' '+o.status+' '+o.owner).toLowerCase().includes(q)),byId(kind+'-ontrack-sort').value);
    byId(kind+'-ontrack-orders').innerHTML=rows.length?workstreamTable(rows,kind):
      empty(!tracker?'Not synced yet':all.length?'Nothing matches your search':'No tasks currently on track',
        !tracker?'The list appears after the next ClickUp sync.':
          'Green means no current dashboard alert, not that the task is complete.');
  }
  function selectWorkstreamTab(kind,tab) {
    if(!['adhoc','improvements'].includes(kind))return;
    if(!['today','ontrack'].includes(tab))tab='today';
    byId(kind+'-today-panel').hidden=tab!=='today';
    byId(kind+'-ontrack-panel').hidden=tab!=='ontrack';
    document.querySelectorAll('[data-'+kind+'-tab]').forEach(function(button){
      const active=button.getAttribute('data-'+kind+'-tab')===tab;
      button.classList.toggle('active',active);
      if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    });
    byId('show-'+kind+'-on-track').setAttribute('aria-pressed',String(tab==='ontrack'));
    updateCounterShortcuts();
  }
  function showWorkstreamOntrack(kind) {
    if(!state.board)return;
    selectWorkspace(kind);
    byId(kind+'-ontrack-search').value='';
    byId(kind+'-ontrack-sort').value='due';
    selectWorkstreamTab(kind,'ontrack');
    drawWorkstreamOntrack(kind);
    scrollToPanel(kind+'-ontrack-panel');
  }
  function priorityReasonText(item) {
    return String(item.reason||'Verify the reason in the ClickUp task.');
  }
  function actionWorkItem(item){
    const o=item.order;
    const existing=actionStore.get(actionPlan,item.key,o.task_id);
    const review=o.next_review_on||'';
    const reviewTag=item.nextReview?
      '<span class="action-review-label">'+esc(item.nextReview)+' · '+esc(item.reviewSource)+'</span>':
      '<span class="action-review-label">No next review date</span>';
    const promptKind=item.key==='custom'?'order':item.key==='guild'?'mold':item.key;
    const ownerChoices=[
      ['','Use verified ClickUp owner'],['me','My next move'],['other','Waiting on others'],
      ['verify','Owner to verify']
    ];
    return '<article class="action-task">'+
      '<div class="action-task-top"><span class="overview-severity '+esc(o.health)+'">'+esc(o.health)+'</span>'+
      '<span class="overview-task-workspace">'+esc(item.label)+'</span>'+
      (item.dueReview?'<span class="action-due">Follow-up due</span>':'')+
      '</div><div class="action-task-title">'+link(o)+'</div>'+
      '<p class="action-evidence">'+esc(item.evidence)+'</p>'+
      '<div class="action-task-fields">'+
      '<label>Next review (this browser)<input type="date" data-action-edit="review" data-action-kind="'+
       esc(item.key)+'" data-action-id="'+esc(o.task_id)+'" aria-label="Next review date for '+esc(o.name)+
       '" value="'+esc(existing.review||'')+'"></label>'+
      '<label>Action owner<select data-action-edit="owner" data-action-kind="'+esc(item.key)+
       '" data-action-id="'+esc(o.task_id)+'" aria-label="Action owner for '+esc(o.name)+'">'+
       ownerChoices.map(([id,label])=>'<option value="'+id+'"'+(existing.owner===id?' selected':'')+'>'+esc(label)+'</option>').join('')+
      '</select></label></div>'+
      '<div class="action-task-footer">'+reviewTag+
      (item.reviewed?'<span class="action-reviewed-label">Reviewed · '+esc(reviewResetCaption())+'</span>':'')+
      claudeButton(o,promptKind)+'</div></article>';
  }
  function drawActionFocus(){
    if(!state.board||!actionCore)return;
    const model=actionCore.build(state.board,actionPlan.personId,actionPlan,easternISO(),
      (kind,id)=>reviews.isHidden(reviewed,kind==='guild'?'mold':kind,id,syncId()),
      {improvementFocusId:String(initiativeView()?.focus?.task_id||'')});
    const picker=byId('action-person');
    const selection=actionPlan.personId;
    // Do not destroy a native <select>'s options while a person is choosing
    // it in the persistent Settings menu: Chrome can report a stale menu
    // ("no list was loaded") if render() replaces the open dropdown.
    const available=model.assignees.slice();
    if(selection&&!available.some(a=>a.id===selection))
      available.push({id:selection,name:'Previous ClickUp ID '+selection+' (not in current tasks)'});
    const signature=JSON.stringify(available);
    if(picker.dataset.optionSignature!==signature){
      picker.innerHTML='<option value="">Not selected · verify ownership</option>'+
        available.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.name)+
          (a.name.startsWith('Previous ClickUp ID ')?'':' · #'+esc(a.id))+'</option>').join('');
      picker.dataset.optionSignature=signature;
    }
    if(picker.value!==selection)picker.value=selection;
    txt('action-person-status',selection?
      (model.assignees.find(a=>a.id===selection)?.name||'Previous ClickUp account')+
      ' · Private preference; ClickUp unchanged':
      'Not selected · ownership is not guessed');
    txt('overview-actions-caption','My move '+model.counts.mine+
      ' · Waiting '+model.counts.waiting+' · Scheduled '+model.counts.planned+
      ' · Verify '+model.counts.verify);
    for(const key of ['mine','waiting','planned','verify','reviewed']){
      const rows=model.groups[key]||[];
      txt('action-count-'+key,rows.length);
      const show=actionExpanded[key]?rows:rows.slice(0,key==='mine'?8:6);
      byId('action-list-'+key).innerHTML=show.length?show.map(actionWorkItem).join(''):
        empty(key==='mine'?'No immediate actions':key==='waiting'?'Nobody explicitly waiting':
          key==='planned'?'No future reviews scheduled':key==='verify'?'No owners to verify':'No reviewed alerts',
          key==='verify'?'Choose your ClickUp account or set an owner on a task.':
          key==='planned'?'Set the next review date on a task to schedule a follow-up.':
          'Tasks will appear here as ClickUp and your plan change.');
      const toggle=byId('action-toggle-'+key);
      toggle.hidden=rows.length<=(key==='mine'?8:6);
      toggle.textContent=actionExpanded[key]?'Show fewer ↑':'Show all '+rows.length+' ↓';
    }
  }
  function editActionPlan(control){
    if(!state.board)return;
    const kind=control.dataset.actionKind,id=control.dataset.actionId,field=control.dataset.actionEdit;
    if(!actionStore.key(kind,id))return;
    const value=control.value;
    if(field==='review'){
      if(value&&!actionStore.validDay(value)){
        setNotice('Choose a valid calendar date for the next review.','error');return;
      }
      actionPlan=actionStore.change(actionPlan,kind,id,{review:value});
    }else if(field==='owner'){
      if(value&&!['me','other','verify'].includes(value))return;
      actionPlan=actionStore.change(actionPlan,kind,id,{owner:value});
    }else return;
    persistActionPlan(); // Backup only; Firestore is the authoritative record.
    render();
    if(!personalReady){
      showFocusFeedback('☁ Not saved to cloud yet. Sign in and check the cloud status before clearing your browser.',true);
      return;
    }
    showFocusFeedback('☁ Saving next action to cloud…');
    window.boardBridge.saveAction(kind,id,actionStore.get(actionPlan,kind,id),field)
      .then(function(){
        cloudStatus('☁ Saved to cloud','ok');
        showFocusFeedback('✓ Saved to cloud and available on your other devices. Red/amber stays until the actual ClickUp issue clears.');
      }).catch(function(error){
        cloudStatus('☁ Not saved to cloud','error');
        showFocusFeedback('Cloud save failed: '+(error.code||error.message||'Check connection')+
          '. This change is not confirmed on other devices.',true);
      });
  }
  function focusOwnerOptions(selected) {
    return [
      ['','Use ClickUp assignment'],['me','I need to act'],
      ['other','Someone else needs to act'],['verify','Owner not confirmed']
    ].map(function(row){
      return '<option value="'+row[0]+'"'+(selected===row[0]?' selected':'')+'>'+
        esc(row[1])+'</option>';
    }).join('');
  }
  function focusChoicePanel(item,choice) {
    const o=item.order,isGroup=Boolean(item.isProductGroup);
    const local=actionStore.get(actionPlan,item.key,o.task_id);
    if(choice==='fix')return '<div class="focus-decision-body">'+
      '<h4>Update ClickUp</h4>'+
      (isGroup?'<p>Check each linked task and deliverable evidence. '+
        'Request approval for individual task changes or closure.</p>':
        '<p>Verify the flagged issue, update the real task, then check again after sync.</p>')+
      '<p class="focus-decision-caution">This does not mark anything done.</p>'+
      '</div>';
    if(choice==='waiting')return '<div class="focus-decision-body">'+
       '<h4>'+(isGroup?'Schedule an internal product check-back':'Schedule a check-back')+'</h4>'+
       (isGroup?'<p>One EJ product review checkpoint. Each child task keeps '+
         'its own assignee and Waiting On. This form sends no messages.</p>':
         '<p>Confirm the next owner and that your request was sent. This form does not send messages.</p>')+
       '<div class="focus-fields focus-followup-fields'+(isGroup?' product-group-followup':'')+'">'+
         (isGroup?'<input type="hidden" data-focus-followup-owner value="">':
           '<label>Who needs to act?<select data-action-edit="owner" data-focus-followup-owner '+
             'data-action-kind="'+esc(item.key)+'" data-action-id="'+esc(o.task_id)+
             '" aria-label="Next action owner for '+esc(o.name)+'">'+
             focusOwnerOptions(local.owner||'')+'</select></label>')+
         '<div class="followup-preset-field"><span class="followup-preset-label">'+
           'When should I check back? · ET</span>'+
           '<div class="followup-presets" role="group" aria-label="Check-back date shortcuts">'+
           [['tomorrow','Tomorrow'],['days2','2 days'],['days3','3 days'],
             ['week1','1 week'],['week2','2 weeks'],['month1','1 month'],
             ['custom','Custom']].map(function(preset){
             return '<button type="button" data-focus-followup-choice="'+preset[0]+
               '" aria-pressed="'+(local.review&&preset[0]==='custom'?'true':'false')+
               '">'+preset[1]+'</button>';
           }).join('')+'</div></div>'+
         '<label data-focus-followup-custom'+(local.review?'':' hidden')+'>'+
           'Custom check-back date<input type="date" data-action-edit="review" '+
           'data-focus-followup-date data-action-kind="'+esc(item.key)+
           '" data-action-id="'+esc(o.task_id)+'" aria-label="Custom check-back date for '+
           esc(o.name)+'" value="'+esc(local.review||'')+'"></label>'+
       '</div>'+
       '<div class="focus-followup-confirmation">'+
         '<p class="focus-followup-preview" data-focus-followup-preview role="status" aria-live="polite">'+
           'Choose a date. Nothing is saved until Confirm.</p>'+
         '<button type="button" class="focus-followup-confirm" data-focus-followup-confirm '+
           'data-action-kind="'+esc(item.key)+'" data-action-id="'+esc(o.task_id)+
           '" disabled>Confirm follow-up &amp; schedule</button>'+
       '</div>'+
       '<p class="focus-decision-caution">Only Confirm saves. ClickUp health and status stay unchanged.</p>'+
       '</div>';
    if(choice==='verify')return '<div class="focus-decision-body">'+
      '<h4>'+(isGroup?'Verify product deliverables':'Verify ownership')+'</h4>'+
      (isGroup?'<p>Inspect each task, actual owner, sibling evidence, dependencies and '+
        'previous product-wide communication with the product prompt.</p>':
        '<p>Check the task, comments and relevant messages. Use Copy Quick Prompt or Copy Full Prompt when you need investigation instructions.</p>')+
      '<p class="focus-decision-caution">Keep the warning visible until the facts are clear.</p>'+
      '</div>';
    return '';
  }
  // Changing a preset or owner is draft-only: no stored plan or cloud write.
  function followupInput(){
    const panel=byId('focus-card');
    if(!panel)return null;
    const selected=panel.querySelector('[data-focus-followup-choice][aria-pressed="true"]'),
      owner=panel.querySelector('[data-focus-followup-owner]'),
      custom=panel.querySelector('[data-focus-followup-date]'),
      customLabel=panel.querySelector('[data-focus-followup-custom]');
    if(!owner||!custom||!customLabel)return null;
    return {panel,choice:selected?.dataset.focusFollowupChoice||'',owner,custom,customLabel};
  }
  function updateFollowupPreview(){
    const input=followupInput();if(!input)return;
    const {panel,choice,custom,customLabel}=input,
      preview=panel.querySelector('[data-focus-followup-preview]'),
      button=panel.querySelector('[data-focus-followup-confirm]');
    if(!preview||!button)return;
    const isCustom=choice==='custom';
    customLabel.hidden=!isCustom;
    if(isCustom)custom.min=actionStore.reviewChoiceDate('tomorrow');
    const today=actionStore.easternWorkdayDate();
    const day=isCustom?custom.value:actionStore.reviewChoiceDate(choice);
    const valid=Boolean(day&&actionStore.validDay(day)&&day>today);
    button.disabled=!valid;
    button.dataset.confirmDate=valid?day:'';
    if(!choice)preview.textContent='Choose a date. Nothing saved yet.';
    else if(!valid)preview.textContent='Select a future date.';
    else{
      const readable=new Date(day+'T12:00:00Z').toLocaleDateString('en-US',{
        weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC'
      });
      preview.textContent='Next check: '+readable+' · Confirm to save.';
    }
  }
  async function confirmFocusFollowup(button){
    if(!state.board||state.focusChoice!=='waiting'||button.disabled)return;
    const input=followupInput();if(!input||!input.panel.contains(button))return;
    const kind=button.dataset.actionKind,id=button.dataset.actionId;
    if(actionStore.key(kind,id)!==state.focusKey){
      showFocusFeedback('The selected task changed. Reopen Waiting / follow up and choose again.',true);
      return;
    }
    // If midnight ET passed with the form open, require fresh confirmation
    // rather than silently saving a different date than the user previewed.
    const previewDate=button.dataset.confirmDate;
    const date=input.choice==='custom'?input.custom.value:
      actionStore.reviewChoiceDate(input.choice);
    if(previewDate!==date){
      updateFollowupPreview();
      showFocusFeedback('The workday changed. Review the updated date and confirm again.',true);
      return;
    }
    if(!date||!actionStore.validDay(date)||date<=actionStore.easternWorkdayDate()){
      updateFollowupPreview();
      showFocusFeedback('Choose a valid future check-back date before confirming.',true);
      return;
    }
    const owner=input.owner.value;
    if(!['','me','other','verify'].includes(owner))return;
    if(!personalReady||!window.boardBridge?.saveAction){
      showFocusFeedback('Cloud is not connected. Nothing has been scheduled or removed. Sign in and retry.',true);
      return;
    }
    const original=button.textContent;
    button.disabled=true;button.textContent='Saving…';
    try{
      // Both fields are committed after one explicit confirmation.
      await window.boardBridge.saveAction(kind,id,{owner,review:date});
      actionPlan=actionStore.change(actionPlan,kind,id,{owner,review:date});
      persistActionPlan();
      cloudStatus('☁ Saved to cloud','ok');
      render();
      const readable=new Date(date+'T12:00:00Z').toLocaleDateString('en-US',{
        month:'short',day:'numeric',year:'numeric',timeZone:'UTC'
      });
      showFocusFeedback('✓ Confirmed: follow-up saved for '+readable+
        '. Moved out of Needs my review into Scheduled reviews. Health remains red/amber.');
    }catch(error){
      button.disabled=false;button.textContent=original;
      cloudStatus('☁ Not saved to cloud','error');
      showFocusFeedback('The follow-up was not saved. The task is still in your queue: '+
        (error.code||error.message||'Check your connection'),true);
    }
  }
  function showFocusFeedback(message,isError) {
    const el=byId('focus-feedback');
    el.hidden=!message;
    el.className='focus-feedback'+(isError?' error':'');
    el.textContent=message||'';
  }
  function focusProductCard(item){
    const product=item.product||{},alerts=item.alertItems||[],siblings=item.siblings||[];
    const opened=siblings.filter(t=>!t.is_terminal),terminal=siblings.filter(t=>t.is_terminal);
    const red=alerts.filter(x=>x.health==='red').length;
    const reviewDate=actionStore.get(actionPlan,'roadmap',item.actionId).review;
    const progress=typeof product.project_progress==='number'&&
      Number.isFinite(product.project_progress)?
      product.project_progress.toFixed(1)+'%':'Not recorded';
    const href=/^https:\/\/app\.clickup\.com\//.test(String(product.url||''))?product.url:'';
    const choice=['fix','waiting','verify'].includes(state.focusChoice)?state.focusChoice:'';
    const title=String(product.name||'Product not identified');
    const taskRows=opened.map(function(t){
      const assignees=Array.isArray(t.assignees)?t.assignees.filter(x=>x?.id&&x?.name):[];
      const who=assignees.length?assignees.map(x=>String(x.name)).join(', '):
        'Unassigned in ClickUp';
      const hidden=reviews.isHidden(reviewed,'roadmap',t.task_id,syncId());
      const personal=actionStore.get(actionPlan,'roadmap',t.task_id);
      const status=String(t.status||'Not available');
      const health=['red','amber','green'].includes(t.health)?t.health:'unscored';
      const detail=[
        'Waiting On: '+(t.waiting_on||'Not verified'),
        'Dependency state: '+(t.dependency_state||'Not verified'),
        ...(t.blocking_ids?.length?['Blocked by task IDs: '+t.blocking_ids.join(', ')]:[]),
        ...(t.missing_dependency_ids?.length?
          ['Unresolved prerequisite IDs: '+t.missing_dependency_ids.join(', ')]:[]),
        ...(t.flags||[]).map(x=>x.reason).filter(Boolean)
      ];
      return '<tr><td>'+link(t)+activityButton('roadmap',t.task_id)+journalBadge('roadmap',t.task_id)+
        '<details class="product-review-details"><summary>Details</summary>'+
          detail.map(x=>'<div>'+esc(x)+'</div>').join('')+'</details></td>'+
        '<td>'+esc(status)+'</td>'+
        '<td>'+esc(who)+'</td>'+
        '<td><span class="product-task-health '+esc(health)+'">'+esc(health)+
          '</span>'+ (t.dependency_state&&t.dependency_state!=='unblocked'?
            '<span class="product-task-state">'+esc(t.dependency_state)+'</span>':'')+
          (hidden?'<span class="product-task-state">Reviewed until ET reset</span>':'')+
          (personal.review?'<span class="product-task-state">Task review: '+esc(personal.review)+'</span>':'')+
        '</td></tr>';
    }).join('');
    const actions=[['fix','Fix / update'],['waiting','Waiting / follow up'],
      ['verify','Need help verifying']];
    const completedText=terminal.length?
      '<details class="product-completed"><summary>'+terminal.length+
        ' closed/cancelled task record(s) · verify individual evidence</summary>'+
        '<ul>'+terminal.map(t=>'<li>'+link(t)+' · '+esc(t.status||'')+'</li>').join('')+'</ul></details>':'';
    return '<article class="focus-task product-focus-card">'+
      '<div class="focus-task-meta"><span class="overview-severity '+esc(item.health)+'">'+
        esc(item.health)+'</span><span class="overview-task-workspace">Product Roadmap</span>'+
        '<span class="focus-action-kind">'+alerts.length+' selected task alert(s)</span></div>'+
      '<div class="focus-product-context"><span class="focus-product-label">PRODUCT</span></div>'+
      '<h3 class="focus-task-title">'+esc(title)+'</h3>'+
      '<div class="product-focus-meta">'+
        '<span><strong>Status</strong> '+esc(product.status||'Not verified')+'</span>'+
        '<span><strong>ClickUp progress</strong> '+esc(progress)+'</span>'+
        '<span><strong>Target launch</strong> '+esc(product.target_launch||'Not assigned')+
          ' <small>(cohort)</small></span>'+
        (product.current_stage?
          '<span><strong>Stage</strong> '+esc(product.current_stage)+'</span>':'')+
      '</div>'+
      '<div class="product-focus-highlights">'+
        '<strong>'+opened.length+' outstanding deliverables</strong>'+
        '<span>'+red+' red · '+(alerts.length-red)+' amber selected alerts</span>'+
        (reviewDate?'<span>Internal review: '+esc(reviewDate)+' ET</span>':'')+
      '</div>'+
      (!item.coverageComplete?
        '<p class="product-focus-warning">Only available synced sibling tasks are shown. '+
        'Verify the full child-task list in ClickUp before concluding.</p>':'')+
      '<div class="product-task-table-wrap" role="region" aria-label="Outstanding tasks for '+esc(title)+'" tabindex="0">'+
        '<table class="product-task-table"><thead><tr><th>Task</th>'+
          '<th>ClickUp status</th><th>ClickUp assignee</th>'+
          '<th>Health / review</th></tr></thead><tbody>'+
          (taskRows||'<tr><td colspan="4">No outstanding sibling rows in the synced snapshot. Verify in ClickUp.</td></tr>')+
        '</tbody></table></div>'+
      completedText+
      '<p class="product-contact-note">Prior contact is <strong>not verified</strong> by the dashboard. '+
        'The product prompt checks actual task conversations and relevant authorized email before drafting.</p>'+
      '<div class="focus-task-primary">'+
        (href?'<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" '+
          'class="overview-open focus-clickup-link">Open Product in ClickUp ↗</a>':'')+
        '<button type="button" class="claude-copy-btn" data-claude-product-id="'+
          esc(item.productId)+'" aria-label="Copy full product investigation prompt for '+esc(title)+
          '">Copy Full Product Prompt</button>'+
        '<button type="button" class="claude-copy-btn claude-copy-quick-btn" data-quick-product-id="'+
          esc(item.productId)+'" aria-label="Copy quick product investigation prompt for '+esc(title)+
          '">Copy Quick Prompt</button>'+
        '<button type="button" class="review-brief-open" data-review-brief-product-id="'+
          esc(item.productId)+'" aria-label="View AI review brief for '+esc(title)+
          '">View Review Brief</button>'+
        '<button type="button" class="review-brief-open" data-roadmap-drew-id="'+esc(item.productId)+
          '" aria-label="View Drew decision brief for '+esc(title)+'">View Drew Brief</button>'+
        activityButton('roadmap',item.productId)+journalBadge('roadmap',item.productId)+
      '</div>'+
      '<section class="focus-decide" aria-label="Choose next step for this product">'+
        '<div class="focus-field-title">Next step for this product</div>'+
        '<div class="focus-choice-grid" role="group" aria-label="Product review options">'+
          actions.map(row=>'<button type="button" class="focus-choice'+
            (choice===row[0]?' selected':'')+'" data-focus-choice="'+row[0]+
            '" aria-pressed="'+String(choice===row[0])+
            '" aria-controls="focus-decision-panel"><strong>'+row[1]+'</strong></button>').join('')+
        '</div><div id="focus-decision-panel" class="focus-decision-panel" role="region">'+
          focusChoicePanel(item,choice)+'</div>'+
      '</section>'+
      '<div class="focus-checked"><div><strong>Reviewed · '+alerts.length+
        ' selected alerts</strong><span>'+esc(reviewResetCaption())+
        '. Each included task retains its own health and status.</span></div>'+
        '<label class="review-control"><input type="checkbox" data-review-product="'+
          esc(item.productId)+'" data-review-group="'+esc(item.actionId)+
          '" aria-label="Mark '+esc(alerts.length)+' selected task alerts for '+esc(title)+
          ' reviewed until the ET reset"> Reviewed</label></div>'+
    '</article>';
  }
  function focusInitiativeCard(item) {
    // Deliberately neutral: opportunity to make progress, not overdue scoring.
    // Keep source ClickUp facts visible without converting health to guilt.
    const o=item.order||{},started=Boolean(item.started);
    const id=esc(String(o.task_id||''));
    const href=/^https:\/\/app\.clickup\.com\//.test(String(o.url||''))?String(o.url):'';
    const healthy=['red','amber','green'].includes(o.health)?o.health:'unknown';
    const action=started?'pause':'defer';
    const currentText=started?'Current improvement · 1 of 1':'Suggested next · not started';
    const disabled=!personalReady||initiativeSaving;
    return '<article class="focus-task focus-initiative-card">'+
      '<div class="focus-task-meta"><span class="focus-initiative-badge">IMPROVEMENT · NOT AN ALERT</span>'+
        '<span class="overview-task-workspace">Improvement Initiatives</span>'+
        '<span class="focus-action-kind">'+esc(currentText)+'</span></div>'+
      '<h3 class="focus-task-title">'+link(o)+'</h3>'+
      '<p class="focus-initiative-description">'+
        (started?'This is your one selected improvement.':'This is the next eligible improvement to consider once other alerts are cleared.')+
        ' It stays available in this queue until completed in ClickUp, delegated, or paused for outside input.</p>'+
      '<div class="focus-initiative-source">ClickUp status: <strong>'+esc(o.status||'Unknown')+
        '</strong> · Source health: '+esc(healthy)+
        ' · Next checkpoint: '+esc(fmtDay(o.due_date))+
        ' · These are operational source facts, not personal overdue scores.</div>'+
      '<div class="focus-task-primary">'+
        (href?'<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" class="overview-open focus-clickup-link">Open in ClickUp ↗</a>':'')+
        claudeButton(o,'improvements')+'</div>'+
      '<div class="focus-initiative-actions">'+
        (started?'<span class="initiative-active-note">Already started · counts as 1 WIP</span>':
          '<button type="button" data-initiative-action="start" data-initiative-id="'+id+
          '" class="initiative-control"'+(disabled?' disabled':'')+'>Start this improvement</button>')+
        '<button type="button" data-initiative-action="'+action+'" data-initiative-id="'+id+
          '" class="initiative-control initiative-pause"'+(disabled?' disabled':'')+
          '>Waiting on someone / delegated</button></div>'+
      '<p class="focus-initiative-disclaimer">Mark the task complete in ClickUp once finished. After the next ClickUp sync, the next non-waiting initiative appears here automatically. '+
        'Use Waiting / delegated only for genuine external dependencies. No ClickUp status or assignee is changed by this board.</p>'+
      '</article>';
  }
  function focusTaskCard(item) {
    if(item.isProductGroup)return focusProductCard(item);
    const o=item.order,action=item.action;
    const promptKind=item.key==='custom'?'order':item.key==='guild'?'mold':item.key;
    const names={mine:'My next move',waiting:'Waiting on others',
      planned:'Review scheduled',verify:'Owner needs verification'};
    const href=/^https:\/\/app\.clickup\.com\//.test(String(o.url||''))?String(o.url):'';
    const reviewText=action.nextReview?
      '<span class="focus-review-source">'+esc(action.nextReview)+' · '+esc(action.reviewSource)+'</span>':
      '';
    const flags=Array.isArray(o.flags)?o.flags:[];
    const choice=['fix','waiting','verify'].includes(state.focusChoice)?state.focusChoice:'';
    const choices=[
      ['fix','Fix / update','I can take action or correct ClickUp.'],
      ['waiting','Waiting / follow up','Someone else needs to move next.'],
      ['verify','Need help verifying','I am not sure what is true or next.']
    ];
    const sourceHint=action.group==='planned'?
      'A follow-up is already scheduled for '+action.nextReview+'. The warning still needs to be resolved.':
      action.dueReview?'A follow-up is due. Check what actually happened before scheduling another.':
      action.ownerType==='other'?'ClickUp suggests someone else owns the next action; confirm that before choosing Waiting.':
      action.ownerType==='me'?'ClickUp suggests your action is next. If you cannot act yet, investigate or set a follow-up.':
      'ClickUp does not clearly establish the next action owner. Verify before assigning work.';
    // A generic roadmap subtask such as "Email Blast" needs its parent
    // product in the Focus card. The product name comes from the verified
    // ClickUp Product Roadmap parent, not a guessed SKU or title.
    const productContext=item.key==='roadmap'?
      '<div class="focus-product-context" title="Parent product in ClickUp">'+
        '<span class="focus-product-label">PRODUCT</span>'+
        '<strong>'+esc(o.product_name||'Product not identified')+'</strong></div>':'';
    return '<article class="focus-task">'+
      (item.catchAll?'<p class="catch-all-focus-reason">'+esc(item.catchAll.lane==='coverage'?(item.catchAll.urgentCheck?'Urgent evidence check: ':'Evidence gap only: '):'Catch-all: ')+esc(item.catchAll.reason)+'</p>':'')+
      '<div class="focus-task-meta"><span class="overview-severity '+esc(o.health)+'">'+esc(o.health)+'</span>'+
        '<span class="overview-task-workspace">'+esc(item.label)+'</span>'+
        '<span class="focus-action-kind">'+esc(names[action.group]||'Check ownership')+'</span></div>'+
      productContext+
      '<h3 class="focus-task-title">'+link(o)+'</h3>'+
      '<div class="focus-issue"><div class="focus-field-title">Why flagged</div>'+
        '<div class="focus-flag-list">'+(flags.length?flags.map(function(flag){
          return '<span class="flag '+(flag.severity==='red'?'red':'amber')+'">'+esc(flag.reason)+'</span>';
        }).join(''):'<span class="focus-no-flags">Review the task to verify the health warning.</span>')+'</div></div>'+
      '<p class="focus-ownership" title="'+esc(sourceHint)+'"><strong>ClickUp:</strong> '+esc(action.evidence)+
        (action.dueReview?' · <strong>Review due today or overdue</strong>':'')+'</p>'+
      ''+
      '<div class="focus-task-primary">'+
        (href?'<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" class="overview-open focus-clickup-link">Open in ClickUp ↗</a>':'')+
        claudeButton(o,promptKind)+activityButton(item.key,o.task_id)+'</div>'+journalBadge(item.key,o.task_id)+
      '<section class="focus-decide" aria-label="Choose what should happen next">'+
        '<div class="focus-decide-heading"><div class="focus-field-title">Next step</div>'+
        '</div>'+
        '<div class="focus-choice-grid" role="group" aria-label="Next step for this task">'+
          choices.map(function(row){
            const selected=choice===row[0];
            return '<button type="button" class="focus-choice'+(selected?' selected':'')+
              '" data-focus-choice="'+row[0]+'" aria-pressed="'+String(selected)+
              '" aria-controls="focus-decision-panel" title="'+esc(row[2])+'"><strong>'+row[1]+'</strong></button>';
          }).join('')+'</div>'+
        '<div id="focus-decision-panel" class="focus-decision-panel" role="region" aria-label="Guidance for selected next step">'+
          focusChoicePanel(item,choice)+'</div>'+
      '</section>'+
      '<div class="focus-checked"><div><strong>Reviewed</strong>'+
        '<span>'+esc(reviewResetCaption())+'. Does not resolve it.</span></div>'+
        (item.reviewed?'<span class="action-reviewed-label">Reviewed · Still '+esc(o.health)+'</span>':
          reviewControl(o,item.reviewKind))+'</div>'+
      (reviewText?'<div class="focus-task-footer">'+reviewText+'</div>':'')+
    '</article>';
  }

  function drawFocus() {
    if(!state.board||!portfolio||!focusQueue||!actionCore)return;
    const initiative=initiativeView();
    const model=portfolio.build(state.board,function(kind,id){
      return reviews.isHidden(reviewed,kind,id,syncId());
    },initiative);
    if(decisionRegisterView?.needsRefresh?.(model.priorities))drawDailyBrief(model);
    const now=easternISO(),groupIds=new Map();
    function productPlanId(item){
      const parent=productFocus?.parentId(item);
      if(!parent||!state.board?.workstreams?.roadmap?.products?.some(
          p=>String(p.task_id)===parent))return '';
      if(!groupIds.has(parent))
        groupIds.set(parent,productFocus.groupActionId(parent,model.priorities));
      return groupIds.get(parent);
    }
    const filtered=focusQueue.build(model.priorities,{
      queue:byId('focus-queue-filter').value,
      health:byId('focus-health-filter').value,
      workspace:byId('focus-workspace-filter').value
    },function(item){
      const manual=actionStore.get(actionPlan,item.key,item.order.task_id);
      const action=actionCore.classify({key:item.key,label:item.label,order:item.order},
        actionPlan.personId,manual,now,item.reviewed);
      // A product-level internal checkpoint has its own stable private record;
      // it never overwrites the individual child's owner or review plan.
      const productId=item.key==='roadmap'?productPlanId(item):'';
      const groupPlan=productId?actionStore.get(actionPlan,'roadmap',productId):null;
      if(groupPlan?.review){
        const due=groupPlan.review<=now;
        return {...action,group:due?'mine':'planned',nextReview:groupPlan.review,
          reviewSource:'EJ product-level check-back',dueReview:due,
          evidence:'Internal product review scheduled; child task ownership unchanged'};
      }
      return action;
    });
    const projection=productFocus?
      productFocus.build(filtered.items,state.board,model.priorities):
      {items:filtered.items,groupedProducts:0};
    // All operational alerts keep their current priority. Exactly one
    // available non-waiting improvement is always shown LAST as a neutral
    // action fallback even when the health/workstream filters are narrowed.
    const useAutoPriority=byId('focus-queue-filter').value==='ready'&&
      byId('focus-health-filter').value==='all'&&
      byId('focus-workspace-filter').value==='all'&&
      lastDailyModel?.status==='ready';
    const rows=focusQueue.prioritize(
      focusQueue.withInitiative(projection.items,initiative),
      lastDailyModel?.priorities||[],useAutoPriority);
    // Read values, not the browser's native dropdown option list. Mobile
    // browsers may not load a closed <details> native select menu at render time.
    const queueText={ready:'Needs my review',mine:'My next move',
      all:'All red / amber',coverage:'Evidence gaps'}[byId('focus-queue-filter').value]||'Needs my review';
    const healthText={all:'Red + Amber',red:'Red only',
      amber:'Amber only'}[byId('focus-health-filter').value]||'Red + Amber';
    const workspaceText={all:'All five',guild:'The Guild',
      custom:'Custom Orders',roadmap:'Product Roadmap',
      improvements:'Improvement Initiatives',
      adhoc:'Ad Hoc Tasks'}[byId('focus-workspace-filter').value]||'All five';
    txt('focus-filter-status',[queueText,healthText,workspaceText].join(' · '));
    // A saved/auto-displayed Focus card is not an explicit user selection:
    // surface the best current daily exception automatically after each sync.
    // Only a deliberate First / Previous / Next navigation pins the card.
    state.focusIndex=useAutoPriority&&!state.focusUserSelected?
      focusQueue.selectIndex(rows,'',0):
      focusQueue.selectIndex(rows,state.focusKey,state.focusIndex);
    const current=rows[state.focusIndex];
    activeFocusItem=current||null;
    const firstDaily=lastDailyModel?.priorities?.find(x=>
      rows.some(row=>row.isProductGroup?
        row.alertItems?.some(a=>focusQueue.key(a)===x.key):
        focusQueue.key(row)===x.key));
    txt('focus-priority-caption',useAutoPriority&&firstDaily&&rows.length?
      'Suggested by your Daily Operations Brief. Other immediate obligations and evidence gaps remain accessible.':
      'Current eligible alerts; use Advanced filters only when needed.');
    const nextKey=current?focusQueue.key(current):'';
    if(nextKey!==state.focusKey)state.focusChoice='';
    state.focusKey=nextKey;
    txt('focus-position',rows.length?(state.focusIndex+1)+' of '+rows.length+
      (projection.groupedProducts?' review items':''):'0 of 0');
    const fc=filtered.counts,urgent=fc.urgentCoverage||0,gaps=fc.coverage||0,attention=fc.attention||0;
    txt('focus-queue-status',(lastDailyModel?.status==='ready'?'':'Source check required · ')+attention+' need attention'+
      (urgent?' · '+urgent+' urgent evidence checks':'')+' · '+(gaps-urgent)+' other evidence gaps'+
      (fc.tracked?' · '+fc.tracked+' tracked / waiting':'')+(fc.approval?' · '+fc.approval+' existing approvals':'')+
      ' · '+fc.total+' open alerts'+
      (projection.groupedProducts?' · '+filtered.items.length+' task alerts / '+rows.length+' review items':'')+
      (rows.some(x=>x.isInitiative)?' · 1 improvement always last (not an alert)':''));
    const card=byId('focus-card');
    if(current){
      card.innerHTML=current.isInitiative?focusInitiativeCard(current):focusTaskCard(current);
    }else if(initiative?.available&&!initiative.focus&&!initiative.next&&filtered.items.length===0){
      card.innerHTML=empty('No immediate action available in this view',
        'No operational alerts match this selection. All Improvement Initiatives are completed or waiting for someone else.');
    }else if(filtered.counts.total===0&&model.totals.unavailable===0){
      card.innerHTML=empty('No red or amber alerts','Nothing needs review right now.');
    }else{
      card.innerHTML=empty('No tasks in this selection',byId('focus-queue-filter').value==='ready'?
        'No immediate obligations match this selection. Evidence gaps and open risks are available under Advanced filters.':'Try a different filter.');
    }
    byId('focus-first').disabled=!rows.length||state.focusIndex===0;
    byId('focus-prev').disabled=!rows.length||state.focusIndex===0;
    byId('focus-next').disabled=!rows.length||state.focusIndex===rows.length-1;
  }
  function moveFocus(direction){
    if(!state.board)return;
    state.focusIndex=Math.max(0,state.focusIndex+direction);
    state.focusKey='';state.focusChoice='';state.focusUserSelected=true;
    showFocusFeedback('');drawFocus();
    if(personalReady)saveCloudPrefs({focusKey:state.focusKey});
    byId('focus-card').focus({preventScroll:true});
  }
  function overviewCard(stream) {
    if(stream.key==='improvements'&&stream.focused){
      const count=stream.active;
      return '<article class="overview-stream-card initiative-overview-card">'+
        '<div class="overview-stream-heading"><h3>Improvement Initiatives</h3>'+
          '<span>'+count+' in focus</span></div>'+
        '<div class="initiative-overview-counts">'+
          '<strong>'+stream.queued+' queued</strong> · '+stream.waiting+' waiting on input</div>'+
        '<p class="initiative-overview-note">Only your explicitly started initiative contributes to action counts. Original ClickUp warnings remain in the source.</p>'+
        '<div class="overview-stream-footer"><small>Backlog is not a personal overdue metric.</small>'+
          '<button type="button" class="overview-open" data-overview-target="improvements" data-overview-health="all">Open focus →</button></div>'+
      '</article>';
    }
    const key=stream.key;
    const label=esc(stream.label);
    const controls=stream.available?
      '<div class="overview-card-counts">'+
        '<button type="button" class="overview-color-pill red" data-overview-target="'+esc(key)+'" data-overview-health="red" aria-label="Open '+label+' red tasks">'+esc(stream.red)+' red</button>'+
        '<button type="button" class="overview-color-pill amber" data-overview-target="'+esc(key)+'" data-overview-health="amber" aria-label="Open '+label+' amber tasks">'+esc(stream.amber)+' amber</button>'+
        '<span class="overview-color-pill green">'+esc(stream.green)+' green</span>'+
      '</div>':
      '<div class="overview-unavailable" role="status">Source not available in the current snapshot</div>';
    return '<article class="overview-stream-card'+(stream.available?'':' unavailable')+'">'+
      '<div class="overview-stream-heading"><h3>'+label+'</h3>'+
      (stream.available?'<span>'+esc(stream.active)+' active</span>':'<span>Not synced</span>')+'</div>'+
      controls+
      (stream.available?'<div class="overview-stream-footer">'+
        (stream.reviewed?'<small>'+esc(stream.reviewed)+' reviewed · '+esc(reviewResetCaption())+'</small>':'<small>All current warnings shown</small>')+
        '<button type="button" class="overview-open" data-overview-target="'+esc(key)+'" data-overview-health="all">View workspace →</button></div>':
        '<div class="overview-stream-footer"><button type="button" class="overview-open" data-overview-target="'+esc(key)+'" data-overview-health="all">Open workspace →</button></div>')+
      '</article>';
  }
  function overviewTaskCard(item) {
    const order=item.order;
    const promptKind=item.key==='custom'?'order':item.key==='guild'?'mold':item.key;
    const date=order.due_date?'Due / review '+fmtDay(order.due_date):'No ClickUp due date';
    return '<article class="overview-priority-card">'+
      '<div class="overview-task-meta"><span class="overview-severity '+esc(item.health)+'">'+esc(item.health)+'</span>'+
      '<span class="overview-task-workspace">'+esc(item.label)+'</span>'+
      '<span class="overview-task-due">'+esc(date)+'</span></div>'+
      '<div class="overview-task-title">'+link(order)+'</div>'+
      '<p class="overview-task-reason">'+esc(priorityReasonText(item))+'</p>'+
      '<div class="overview-task-actions">'+
        '<button type="button" class="overview-open" data-overview-target="'+esc(item.key)+'" data-overview-health="'+esc(item.health)+'">View queue →</button>'+
        claudeButton(order,promptKind)+(item.reviewed?
          '<span class="action-reviewed-label">Reviewed · '+esc(reviewResetCaption())+'</span>':
          reviewControl(order,item.reviewKind))+'</div>'+
      '</article>';
  }
  function drawOverview() {
    if (!state.board || !portfolio || typeof portfolio.build!=='function')return;
    const model=portfolio.build(state.board,function(kind,taskId) {
      return reviews.isHidden(reviewed,kind,taskId,syncId());
    },initiativeView());
    const totals=model.totals;
    for(const health of ['red','amber','green','active','reviewed'])
      txt('overview-count-'+health,totals[health]);
    // Normal source coverage is implicit in the main sync badge. Only show
    // the secondary status when data is incomplete or needs verification.
    const source=byId('overview-source-state');
    source.hidden=totals.unavailable===0&&totals.unscored===0;
    txt('overview-source-state',[
      totals.unavailable?totals.unavailable+' source(s) unavailable':'',
      totals.unscored?totals.unscored+' task(s) unscored':''
    ].filter(Boolean).join(' · '));
    const reviewedSummary=byId('overview-reviewed-summary'),
      parkedSummary=byId('overview-parked-info');
    reviewedSummary.hidden=!totals.reviewed;
    parkedSummary.hidden=!totals.parked;
    txt('overview-parked-info',totals.parked?totals.parked+' parked':'');
    byId('overview-review-note').hidden=!totals.reviewed&&!totals.parked;
    byId('overview-sources').innerHTML=model.sources.map(overviewCard).join('');
    const query=byId('overview-search').value.trim().toLowerCase();
    const scope=byId('overview-workspace-filter').value;
    const health=byId('overview-health-filter').value;
    const matches=model.priorities.filter(function(item){
      if(item.reviewed)return false;
      if(scope!=='all'&&item.key!==scope)return false;
      if(health!=='all'&&item.health!==health)return false;
      return !query||[item.label,item.order.name,item.order.status,
        item.order.owner,item.order.waiting_on,item.reason].join(' ').toLowerCase().includes(query);
    });
    txt('overview-priority-count',matches.length);
    const show=state.overviewShowAll?matches:matches.slice(0,12);
    byId('overview-priority-list').innerHTML=show.length?show.map(overviewTaskCard).join(''):
      empty(totals.unavailable===5?'No sources available':model.priorities.length?'No matching priority tasks':'No red or amber alerts',
        totals.unavailable===5?'The synced ClickUp snapshot is unavailable.':
          model.priorities.length?'Try clearing search or filters.':'Green items are in their individual On-track tabs. Reviewed alerts return at the next ET midnight if unresolved.');
    const toggle=byId('overview-show-more');
    toggle.hidden=matches.length<=12;
    toggle.textContent=state.overviewShowAll?'Show top 12 ↑':'Show all '+matches.length+' matching tasks ↓';
    return model;
  }
  function renderToday() {if(!state.board)return;drawPipeline();drawMyMove();drawChase();drawCloseout();drawMold();drawAll();drawParked();}
  function drawHistory() {
    if (!state.board) return;
    const history=state.board.history;
    const period=byId('history-period').value;
    const out=history.outcomes[period];
    const fields=[['Orders opened',out.opened],['Observed sample / fulfillment',out.reached_sample],
      ['Inquiry to order',out.conversion_pct===null?'N/A':out.conversion_pct+'%'],['Delivered / complete',out.delivered_or_complete],
      ['Abandoned',out.abandoned],['Cancelled',out.cancelled]];
    byId('history-kpis').innerHTML=fields.map(function (entry) {
      return '<div class="history-card"><span>'+esc(entry[0])+'</span><strong>'+esc(entry[1])+'</strong></div>';
    }).join('');
    const sampled=history.stage_times.filter(function (m) {return m.samples>0;});
    const max=Math.max(1,...sampled.map(function (m) {return m.median_days;}));
    byId('stage-times').innerHTML=sampled.length?history.stage_times.map(function(m) {
      return '<div class="stage-progress"><strong>'+esc(m.stage)+'</strong><div class="bar-track"><div class="bar-fill" style="width:'+
        (m.median_days===null?0:Math.max(1,Math.min(100,100*m.median_days/max)))+'%"></div></div><span class="value">'+
        (m.median_days===null?'Collecting data':m.median_days+'d median · '+m.samples+' observed')+'</span></div>';
    }).join(''):empty('Building stage history','Stage durations appear once the board has observed real transitions through to finished orders.');
    const finished=history.finished;
    byId('finished-orders').innerHTML=finished.length?'<div class="table-wrap"><table><thead><tr><th>Order</th><th>Client</th><th>Final status</th><th>Created</th><th>Closed</th><th>Total days</th></tr></thead><tbody>'+
      finished.map(function(o){return '<tr><td class="order-cell">'+link(o)+'</td><td>'+esc(o.company||o.customer_name||'Not set')+'</td><td>'+esc(o.status)+'</td><td>'+esc(fmtDay(o.created))+'</td><td>'+esc(fmtDay(o.closed))+'</td><td>'+(o.total_days==null?'Unknown':esc(o.total_days))+'</td></tr>';}).join('')+
      '</tbody></table></div>':empty('No completed orders in this snapshot','Finished orders appear after the first ClickUp sync.');
  }

  function roadmapData(){return state.board?.workstreams?.roadmap||null;}
  function roadmapProgress(product){
    const number=product.project_progress;
    const known=typeof number==='number'&&Number.isFinite(number);
    const pct=known?Math.max(0,Math.min(100,number)):0;
    return '<div class="roadmap-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+
      (known?pct:0)+'" aria-label="ClickUp Project Progress"><div style="width:'+pct+'%"></div></div>'+
      '<div class="roadmap-progress-caption"><span>ClickUp Project Progress</span><strong>'+
      (known?Number(pct.toFixed(1))+'%':'Not recorded')+'</strong></div>';
  }
  function roadmapTaskLine(o){
    return '<div class="roadmap-task"><div><span class="health-tag '+esc(o.health)+'">'+esc(o.health)+'</span> '+
      link(o)+'<small>'+esc(o.owner||'Assignee to verify')+' · '+esc(o.status)+
      ' · Checkpoint: '+esc(fmtDay(o.due_date))+'</small></div>'+
      '<div class="roadmap-task-actions">'+claudeButton(o,'roadmap')+reviewControl(o,'roadmap')+'</div></div>';
  }
  function roadmapProductCard(p,items){
    const sorted=items.slice().sort((a,b)=>{
      const h={red:0,amber:1,green:2};
      return(h[a.health]??4)-(h[b.health]??4)||
        (a.due_date||'9999-12-31').localeCompare(b.due_date||'9999-12-31');
    });
    return '<article class="roadmap-product">'+
      '<div class="roadmap-product-head"><div><strong><a target="_blank" rel="noopener noreferrer" href="'+esc(p.url)+'">'+esc(p.name)+'</a></strong>'+
      '<div class="roadmap-product-meta">'+esc(p.status)+' · '+esc(p.actionable)+' unblocked'+
      ' · '+esc(p.blocked)+' dependency-blocked'+(p.needs_verification?' · '+esc(p.needs_verification)+' to verify':'')+
      '</div></div><span class="roadmap-period">'+esc(p.target_launch)+'</span></div>'+
      roadmapProgress(p)+
      '<div class="roadmap-product-actions" role="group" aria-label="Product review actions for '+esc(p.name)+'">'+
        '<button type="button" class="claude-copy-btn" data-roadmap-product-prompt-id="'+esc(p.task_id)+
          '" data-roadmap-product-prompt-mode="full" aria-label="Copy full product investigation prompt for '+esc(p.name)+'">Copy Full Product Prompt</button>'+
        '<button type="button" class="claude-copy-btn claude-copy-quick-btn" data-roadmap-product-prompt-id="'+esc(p.task_id)+
          '" data-roadmap-product-prompt-mode="quick" aria-label="Copy quick product investigation prompt for '+esc(p.name)+'">Copy Quick Prompt</button>'+
        '<button type="button" class="review-brief-open" data-roadmap-product-prompt-id="'+esc(p.task_id)+
          '" data-roadmap-product-prompt-mode="view" aria-label="View AI review brief for '+esc(p.name)+'">View Review Brief</button>'+
        '<button type="button" class="button" data-roadmap-drew-id="'+esc(p.task_id)+
          '" aria-label="View Drew decision brief for '+esc(p.name)+'">View Drew Brief</button>'+
      '</div>'+
      '<details><summary>'+esc(items.length)+' actionable task'+(items.length===1?'':'s')+
      ' · '+esc(p.red)+' red, '+esc(p.amber)+' amber, '+esc(p.green)+' green</summary>'+
      (sorted.length?sorted.map(roadmapTaskLine).join(''):'<div class="roadmap-empty">No verified unblocked work for this product.</div>')+
      '</details></article>';
  }
  function selectRoadmapTab(tab){
    const valid=['products','alerts','dependencies','parking'];
    if(!valid.includes(tab))tab='products';
    for(const key of valid)byId('roadmap-'+key+'-panel').hidden=key!==tab;
    document.querySelectorAll('[data-roadmap-tab]').forEach(button=>{
      const selected=button.dataset.roadmapTab===tab;
      button.classList.toggle('active',selected);
      if(selected)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    });
  }
  function roadmapSimpleList(items){
    return items.length?items.map(p=>'<div class="roadmap-simple-item"><a href="'+esc(p.url)+
      '" target="_blank" rel="noopener noreferrer">'+esc(p.name)+'</a><small>'+
      esc(p.target_launch)+' · ClickUp progress: '+
      (p.project_progress===null?'Unknown':Number(p.project_progress.toFixed(1))+'%')+
      '</small></div>').join(''):'<p class="roadmap-empty">None in this group.</p>';
  }
  function roadmapDecisionsFor(productId){
    if(!roadmapDecisions||!roadmapData())return null;
    const product=(roadmapData().products||[]).find(p=>String(p.task_id)===String(productId));
    return product?roadmapDecisions.analyze(product,roadmapData()):null;
  }
  function openDrewBrief(productId,trigger){
    const analysis=roadmapDecisionsFor(productId);
    if(!analysis){setNotice('No verified scheduled product was found for this decision draft.','error');return;}
    const prompt=roadmapDecisions.decisionBrief(analysis,state.board?.meta?.last_sync||'');
    if(!roadmapDecisionUI?.open('Drew brief: '+analysis.product.name,prompt,
      state.board?.meta?.last_sync||'',trigger))
      setNotice('Could not display the on-screen decision brief.','error');
  }
  function openDrewDigest(trigger){
    if(!roadmapDecisions||!roadmapData()){
      setNotice('A verified Roadmap snapshot is required to prepare the management digest.','error');return;
    }
    const prompt=roadmapDecisions.portfolioBrief(roadmapData(),state.board?.meta?.last_sync||'');
    if(!roadmapDecisionUI?.open('Drew: Product Roadmap decision digest',prompt,
      state.board?.meta?.last_sync||'',trigger))
      setNotice('Could not display the Roadmap decision digest.','error');
  }
  function drawRoadmapDependencies(){
    const target=byId('roadmap-dependency-list'),status=byId('roadmap-dependency-coverage');
    if(!target||!status||!roadmapDecisions)return;
    const source=roadmapData(),analyses=roadmapDecisions.portfolio(source);
    const filter=byId('roadmap-dependency-search').value.trim().toLowerCase();
    const cards=analyses.filter(a=>!filter||
      (a.product.name+' '+a.product.cohort+' '+a.candidates.map(t=>t.name).join(' '))
        .toLowerCase().includes(filter));
    const partial=analyses.filter(a=>!a.coverage.complete).length;
    const unknown=analyses.reduce((sum,a)=>sum+a.unresolved.length,0);
    status.textContent=source?
      analyses.length+' scheduled product(s) · '+partial+
      ' with partial dependency coverage · '+unknown+
      ' missing/out-of-snapshot prerequisite reference(s).'+
      ' Dependency chain candidates are NOT a validated duration-based critical path.':
      'Roadmap snapshot unavailable. No dependency path is claimed.';
    target.innerHTML=cards.length?cards.map(a=>{
      const p=a.product;
      const caution=a.cautions.map(x=>'<p class="roadmap-dependency-note">'+esc(x)+'</p>').join('');
      const candidates=a.candidates.filter(t=>t.unblocks>0||t.state==='blocked'||
        t.state==='needs verification').slice(0,6);
      const rows=candidates.map(t=>{
        const chain=t.chain.map(id=>{
          const task=a.taskMap.get(id);
          return esc(task?.name||id);
        }).join(' → ');
        return '<li class="roadmap-dependency-task"><strong><a target="_blank" rel="noopener noreferrer" href="'+
          esc(t.url)+'">'+esc(t.name)+'</a></strong> · '+esc(t.state)+
          ' · '+t.unblocks+' known downstream task(s)'+
          '<small>Known dependency chain: '+(chain||'Not reconstructed')+
          '</small><small>ClickUp assignee: '+esc(t.assignees.join(', ')||'Not verified')+
          (t.waitingOn?' · Waiting On: '+esc(t.waitingOn):'')+
          '</small></li>';
      }).join('');
      return '<article class="roadmap-dependency-card">'+
        '<header class="roadmap-dependency-head"><div><h3><a href="'+esc(p.url)+
          '" target="_blank" rel="noopener noreferrer">'+esc(p.name)+'</a></h3>'+
          '<small>'+esc(p.cohort)+' · ClickUp progress: '+(p.progress===null?'Not recorded':p.progress+'%')+
          ' · '+(a.coverage.complete?'Sibling feed marked complete':'PARTIAL/UNVERIFIED coverage')+
          '</small></div><button type="button" class="button" data-roadmap-drew-id="'+esc(p.id)+
          '">View Drew Brief</button></header>'+
        '<div class="roadmap-dependency-badges"><span>'+a.counts.unblocked+' unblocked</span>'+
          '<span>'+a.counts.blocked+' blocked</span><span>'+a.counts['needs verification']+
          ' dependency checks</span><span>'+a.coverage.shown+' child records available</span></div>'+
        caution+(rows?'<ol class="roadmap-dependency-list">'+rows+'</ol>':
          '<p class="roadmap-dependency-note">No reconstructable dependency gate candidates from this snapshot. Verify live dependencies before claiming a critical path.</p>')+
        '</article>';
    }).join(''):empty(!source?'Roadmap snapshot unavailable':'No matching dependency candidates',
      !source?'Run the read-only sync before investigating.':
        'Search for a product or task, or inspect the complete Roadmap in ClickUp.');
  }
  function drawRoadmap(){
    if(!state.board)return;
    const data=roadmapData(),counts=data?.counts||{};
    for(const [key,value] of Object.entries({
      products:counts.products||0,active:counts.active||0,blocked:counts.blocked||0,
      verify:counts.missing_dependencies||0,parking:counts.parking||0
    }))txt('roadmap-count-'+key,value);
    const stateNote=byId('roadmap-data-state');
    stateNote.hidden=Boolean(data);
    if(!data)stateNote.textContent='Product Roadmap is not present in this snapshot. Run the updated read-only ClickUp sync; no roadmap task is shown as healthy until verified.';
    else if(data.source_warnings?.length){
      stateNote.hidden=false;stateNote.textContent='Source verification: '+data.source_warnings.join(' ');
    }
    const products=data?.products||[],tasks=data?.orders||[];
    const query=byId('roadmap-search').value.trim().toLowerCase();
    const cards=products.filter(p=>!query||(p.name+' '+p.target_launch).toLowerCase().includes(query)||
      tasks.some(t=>t.product_id===p.task_id&&t.name.toLowerCase().includes(query)));
    byId('roadmap-products-list').innerHTML=cards.length?
      cards.map(p=>roadmapProductCard(p,tasks.filter(t=>t.product_id===p.task_id))).join(''):
      empty(!data?'Roadmap waiting for sync':'No scheduled products match',
        !data?'The source is unavailable, not green.':'Review the search or Target Launch in ClickUp.');
    const filter=byId('roadmap-filter').value,alertQuery=byId('roadmap-alert-search').value.trim().toLowerCase();
    const alerts=tasks.filter(t=>['red','amber'].includes(t.health));
    txt('roadmap-attention-count',alerts.length);
    const visible=alerts.filter(t=>isVisible(t,'roadmap')&&(filter==='all'||t.health===filter)&&
      (!alertQuery||(t.name+' '+t.product_name+' '+t.owner).toLowerCase().includes(alertQuery)));
    byId('roadmap-alert-list').innerHTML=visible.length?visible.map(t=>
      '<article class="roadmap-product"><div class="roadmap-product-head"><div>'+
      '<strong>'+esc(t.product_name)+'</strong><div class="roadmap-product-meta">'+esc(t.target_launch)+
      ' · ClickUp progress: '+(t.project_progress===null?'Not recorded':Number(t.project_progress.toFixed(1))+'%')+'</div></div></div>'+
      '<div style="padding:0 18px 12px">'+roadmapTaskLine(t)+
      '<div class="badges">'+flagHtml(t)+'</div></div></article>').join(''):
      empty('No matching unblocked alerts',
        !data?'Awaiting a verified source sync.':'Only red or amber tasks with resolved dependencies appear here.');
    byId('roadmap-parking-list').innerHTML=roadmapSimpleList(data?.parking||[]);
    byId('roadmap-other-list').innerHTML=roadmapSimpleList([...(data?.held||[]),...(data?.unscheduled||[])]);
    drawRoadmapDependencies();
  }
  function copyRoadmapReview(){
    const rows=roadmapData()?.parking||[];
    const message='Drew, for the next product launch planning review, can we revisit these Parking Lot items and decide whether any need a Target Launch?\\n\\n'+
      (rows.length?rows.map((p,i)=>(i+1)+'. '+p.name+' ('+p.url+')').join('\\n'):'No current Parking Lot products in the latest verified snapshot.')+
      '\\n\\nSuggested next step: identify any items to plot into a launch period. No project dates or decisions have been assumed.';
    copyText(message.replaceAll(String.fromCharCode(92,110),String.fromCharCode(10))).then(()=>txt('roadmap-copy-status','Draft copied. Nothing was sent.'))
      .catch(()=>txt('roadmap-copy-status','Copy failed. No message was sent.'));
  }

  function drawTrends(){
    if(!state.board||!trendView)return;
    const meta=state.board.meta||{},sources=Array.isArray(meta.source_sync)?meta.source_sync:[];
    const scope=byId('trends-workstream').value,periodSelect=byId('trends-week');
    const model=trendView.build(state.board.trends,scope,periodSelect.value);
    const coverage=byId('trends-coverage');
    if(!model.available){
      coverage.textContent=model.message;
      periodSelect.innerHTML='<option value="">Awaiting first sync</option>';
      byId('trends-metrics').innerHTML='';
      byId('trends-chart').innerHTML='<p class="hint">Historical weekly counts start with the first completed Phase 3 sync. Earlier task activity is not reconstructed.</p>';
      byId('trends-table').innerHTML='';
    }else{
      periodSelect.innerHTML=model.weeks.slice().reverse().map(w=>'<option value="'+esc(w.week_start)+'"'+
        (w.week_start===model.week_start?' selected':'')+'>'+
        esc(w.week_start)+' ('+Number(w.days_observed)+' observed day'+
        (Number(w.days_observed)===1?'':'s')+')</option>').join('');
      const snapshotAge=meta.last_sync?Date.now()-new Date(meta.last_sync).getTime():Infinity;
      const stale=(!Number.isFinite(snapshotAge)||snapshotAge>(Number(meta.stale_hours)||2)*3600000);
      const legacy=model.timezone!=='America/New_York';
      coverage.textContent=(legacy?'Historical Manila weeks, awaiting first ET sync. ':'')+
        'Recording since '+model.first_observed+(legacy?' (legacy PHT). ':' (ET). ')+model.weeks.length+
        ' of '+model.retention_weeks+' retained calendar weeks. Week of '+model.week_start+
        ', '+model.weeks.find(w=>w.week_start===model.week_start).days_observed+
        ' observed day(s). '+(stale?'Source snapshot is stale. Check the sync warning above.':
        'Latest observation comes from a successful, complete read of all five ClickUp lists.');
      const selected=model.metrics;
      const metrics=[
        ['New alerts',selected.new_alerts,'Tasks newly flagged red or amber'],
        ['Warnings cleared',selected.cleared_warnings,'Health became green while task stayed active'],
        ['Cleared, same status',selected.cleared_same_status,'Subset of cleared warnings; not proof of progress'],
        ['Explicitly completed',selected.completed,'Observed move to ClickUp Complete / Done'],
        ['Persistent warnings',selected.persistent_warnings,'Still red or amber for 7+ observed days'],
        ['Dependency blocked',selected.dependency_blocked,'Roadmap tasks still awaiting prerequisites'],
        ['Persistent dependencies',selected.persistent_dependency_blocked,'Roadmap prerequisites unfulfilled for 7+ observed days']
      ];
      byId('trends-metrics').innerHTML=metrics.map(m=>
        '<div class="trends-metric"><span>'+esc(m[0])+'</span><strong>'+
        Number(m[1])+'</strong><small>'+esc(m[2])+'</small></div>').join('');
      const maximum=Math.max(1,...model.series.flatMap(s=>
        [s.new_alerts,s.cleared_warnings,s.completed]));
      const bars=[['new_alerts','new'],['cleared_warnings','clear'],['completed','done']];
      byId('trends-chart').innerHTML='<div class="trends-legend">'+
        '<span><b class="new"></b>New alerts</span>'+
        '<span><b class="clear"></b>Warnings cleared</span>'+
        '<span><b class="done"></b>Completed tasks</span></div>'+
        model.series.map(w=>'<div class="trends-week-row">'+
          '<div class="trends-week-label">'+esc(w.week_start)+'</div>'+
          '<div class="trends-week-bars">'+bars.map(([metric,css])=>
            '<div class="trends-bar" title="'+esc(w.week_start+': '+metric+' '+w[metric])+'" '+
            'aria-label="'+esc(w.week_start+' '+metric+' '+w[metric])+'">'+
            '<div class="trends-bar-fill '+css+'" style="width:'+
            (w[metric]>0?Math.max(1,Math.round(w[metric]/maximum*100)):0)+'%"></div></div>').join('')+
          '</div><div class="trends-week-value">'+
          Number(w.new_alerts)+' / '+Number(w.cleared_warnings)+' / '+Number(w.completed)+
          '</div></div>').join('');
      byId('trends-table').innerHTML='<table><thead><tr>'+
        '<th>Workstream</th><th>New alerts</th><th>Cleared</th>'+
        '<th>Completed</th><th>Persistent warnings</th>'+
        '<th>Dependency blocked</th><th>Red / amber at last observation</th>'+
        '</tr></thead><tbody>'+
        model.rows.map(w=>'<tr'+(model.scope===w.key?' class="is-selected"':'')+'>'+
          '<td>'+esc(w.name)+'</td><td>'+Number(w.new_alerts)+'</td>'+
          '<td>'+Number(w.cleared_warnings)+'</td><td>'+Number(w.completed)+'</td>'+
          '<td>'+Number(w.persistent_warnings)+'</td>'+
          '<td>'+Number(w.dependency_blocked)+'</td>'+
          '<td>'+Number(w.red)+' / '+Number(w.amber)+'</td></tr>').join('')+
        '</tbody></table>';
    }
    const labels=trendView.STREAMS;
    byId('trends-sources').innerHTML=labels.map(source=>{
      const s=sources.find(x=>x.key===source.key);
      if(!s)return '<div class="trends-source"><strong>'+esc(source.name)+
        '</strong><small>Source not yet included in a successful Phase 3 snapshot.</small></div>';
      const warnings=Array.isArray(s.notes)?s.notes:[];
      return '<div class="trends-source"><strong>'+esc(source.name)+'</strong>'+
        '<small>Last full read: '+esc(syncTime(s.last_success))+'</small>'+
        '<small>'+Number(s.tasks_read||0)+' tasks inspected, '+
        Number(s.api_calls||0)+' read-only API calls</small>'+
        (warnings.length?'<small class="source-warning">'+esc(warnings.join(' · '))+'</small>':
          '<small>No source-data warnings reported.</small>')+
        '</div>';
    }).join('');
  }
  function render() {
    if (!state.board) return;
    ensureActionViewer();
    const board=state.board;
    updateHeader(board.meta);
    refreshReviewResetText();
    if(storageMeter){
      storageMeter.render(board.storage_usage,document);
      storageMeter.renderGrowth(board.sync_json_growth,document);
    }
    const setup=byId('custom-setup-notice');
    if (setup) {
      const pending=board.meta && board.meta.setup_pending || [];
      setup.hidden=!pending.length;
      if (pending.length) setup.textContent='ClickUp workflow setup pending: '+pending.join('; ')+
        '. Legacy stages are interpreted by the updated Playbook. No ClickUp fields are changed by the board.';
    }
    // Include Delivered closeout warnings in the Custom Orders health cards.
    // Parked items are shown separately and are not immediate Today alerts.
    const customTasks=[].concat(board.orders||[],board.closeout||[]);
    txt('count-red',customTasks.filter(function(o){return o.health==='red';}).length);
    txt('count-amber',customTasks.filter(function(o){return o.health==='amber';}).length);
    txt('count-green',customTasks.filter(function(o){return o.health==='green';}).length);
    txt('count-active',board.counts.active);
    txt('count-parked',board.counts.parked);txt('count-closeout',board.counts.closeout||0);updateDateTiles();
    const guild=board.mold_tracker&&board.mold_tracker.counts||{};
    const guildOrders=(board.mold_tracker&&board.mold_tracker.orders)||[];
    txt('guild-count-red',guildOrders.filter(function(o){return o.health==='red';}).length);
    txt('guild-count-amber',guildOrders.filter(function(o){return o.health==='amber';}).length);
    txt('guild-count-green',guild.green||0);txt('guild-count-active',guild.active||0);
    txt('guild-count-complete',guild.complete||0);
    const overviewModel=drawOverview();
    drawChangeBrief();drawTeamFollowups();drawDailyBrief(overviewModel);drawActionFocus();drawFocus();drawTrends();renderToday();drawHistory();drawGuildOntrack();drawGuildTimeline();drawCustomOntrack();drawRoadmap();
    for(const kind of ['improvements','adhoc']) {
      drawWorkstream(kind);drawWorkstreamOntrack(kind);
    }
    refreshReviewBars();
  }
  function refreshDecisionReference(data,generation){
    // Publish the board and its reference together. While reading, retain the
    // preceding displayed pair, not a partially classified new board.
    if(generation!==decisionRegisterGeneration)return Promise.resolve();
    const viewer=window.boardBridge.getViewerId?.();
    const commit=value=>{
      if(generation!==decisionRegisterGeneration||
        (viewer!==undefined&&window.boardBridge.getViewerId?.()!==viewer))return;
      decisionRegisterSnapshot=value||{status:'unavailable',reason:'not_synced'};
      decisionRegisterView?.setSource(decisionRegisterSnapshot);
      updateSnapshot(data);
    };
    if(!window.boardBridge?.getDecisionRegister){
      commit({status:'unavailable',reason:'not_supported'});
      return Promise.resolve();
    }
    return window.boardBridge.getDecisionRegister().then(commit,()=>
      commit({status:'unavailable',reason:'access_or_read_failed'}));
  }
  function loadBoard() {
    // Browser refresh reads existing snapshots; it NEVER triggers a source sync.
    const generation=++decisionRegisterGeneration;
    return window.boardBridge.getBoard().then(data=>refreshDecisionReference(data,generation))
      .catch(function(err){if(generation===decisionRegisterGeneration)
        setNotice('Unable to load board: '+(err.message||'Unknown error'),'error');});
  }
  function syncBoard() {
    const button=byId('sync-btn');button.disabled=true;button.classList.add('syncing');
    txt('sync-state','Refreshing snapshot');
    const generation=++decisionRegisterGeneration;
    return window.boardBridge.getBoard().then(data=>refreshDecisionReference(data,generation))
      .catch(function(err){if(generation===decisionRegisterGeneration)
        setNotice('Refresh failed: '+(err.message||'Unknown error'),'error');})
      .finally(function(){button.disabled=false;button.classList.remove('syncing');});
  }
  function openAttentionQueue(kind,health) {
    if(!state.board || !['guild','custom','roadmap','improvements','adhoc'].includes(kind))return;
    if(!['all','red','amber'].includes(health))health='all';
    selectWorkspace(kind);
    if(kind==='custom') {
      selectTab('today');
      state.stage='';
      byId('search').value='';
      byId('waiting-filter').value='all';
      byId('health-filter').value=health;
      renderToday();
      // Focus the first actual matching queue rather than the pipeline header.
      const myMove=Number(byId('my-move-count').textContent)||0;
      const active=Number(byId('order-count').textContent)||0;
      const closeout=Number(byId('closeout-count').textContent)||0;
      scrollToPanel(myMove?'my-move':active?'all-orders':closeout?'closeout-orders':'today-panel');
    } else if(kind==='improvements') {
      selectWorkstreamTab('improvements','today');
      drawInitiativeFocus();
      scrollToPanel('improvements-orders');
      updateCounterShortcuts();return;
    } else if(kind==='roadmap') {
      selectRoadmapTab('alerts');
      byId('roadmap-alert-search').value='';
      byId('roadmap-filter').value=health;
      drawRoadmap();
      scrollToPanel('roadmap-alerts-panel');
    } else if(kind==='guild') {
      selectGuildTab('today');
      byId('mold-search').value='';
      byId('mold-filter').value=health;
      drawMold();
      scrollToPanel('mold-orders');
    } else {
      selectWorkstreamTab(kind,'today');
      byId(kind+'-search').value='';
      byId(kind+'-filter').value=health;
      drawWorkstream(kind);
      scrollToPanel(kind+'-orders');
    }
    updateCounterShortcuts();
  }
  function updateCounterShortcuts() {
    for(const kind of ['guild','custom','adhoc']) {
      const filter=byId(kind==='custom'?'health-filter':kind==='guild'?'mold-filter':kind+'-filter').value;
      const today=!byId(kind==='custom'?'today-panel':kind+'-today-panel').hidden;
      for(const h of ['red','amber'])
        byId('show-'+kind+'-'+h).setAttribute('aria-pressed',
          String(state.workspace===kind&&today&&filter===h));
    }
  }
  function scrollToPanel(id) {
    const destination=byId(id);
    if(!destination)return;
    const reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    destination.scrollIntoView({behavior:reduced?'auto':'smooth',block:'start'});
    destination.focus({preventScroll:true});
  }
  function showOnTrackOrders() {
    if(!state.board)return;
    selectWorkspace('custom');
    byId('ontrack-search').value='';
    byId('ontrack-waiting-filter').value='all';
    byId('ontrack-sort').value='due';
    selectTab('ontrack');
    drawCustomOntrack();
    scrollToPanel('ontrack-panel');
  }
  function showGuildOnTrack() {
    if(!state.board)return;
    selectWorkspace('guild');
    byId('guild-ontrack-search').value='';
    byId('guild-ontrack-sort').value='due';
    selectGuildTab('ontrack');
    drawGuildOntrack();
    scrollToPanel('guild-ontrack-panel');
  }
  function selectTab(tab) {
    if(!['today','history','ontrack'].includes(tab))tab='today';
    state.tab=tab;
    for(const name of ['today','history','ontrack'])byId(name+'-panel').hidden=name!==tab;
    document.querySelectorAll('[data-custom-tab]').forEach(function(button){
      const active=button.dataset.customTab===tab;
      button.classList.toggle('active',active);
      if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    });
    byId('show-on-track').setAttribute('aria-pressed',String(tab==='ontrack'));
    updateCounterShortcuts();
  }
  function selectGuildTab(tab) {
    if(!['today','ontrack','timeline'].includes(tab))tab='today';
    state.guildTab=tab;
    byId('guild-today-panel').hidden=tab!=='today';
    byId('guild-ontrack-panel').hidden=tab!=='ontrack';
    byId('guild-timeline-panel').hidden=tab!=='timeline';
    document.querySelectorAll('[data-guild-tab]').forEach(function(button){
      const active=button.dataset.guildTab===tab;
      button.classList.toggle('active',active);
      if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    });
    byId('show-guild-on-track').setAttribute('aria-pressed',String(tab==='ontrack'));
    updateCounterShortcuts();
  }
  function readStoredWorkspace() {
    // A new preference key makes Overview the first screen after upgrade.
    // Later visits remember the last workspace without carrying over old v1 defaults.
    try { const value=window.localStorage&&window.localStorage.getItem('nf-dashboard-workspace-v2');
      return ['overview','guild','custom','roadmap','improvements','adhoc'].includes(value)?value:'overview'; }
    catch(e) {return 'overview';}
  }
  function selectWorkspace(workspace, save) {
    if(!['overview','guild','custom','roadmap','improvements','adhoc'].includes(workspace))workspace='overview';
    state.workspace=workspace;
    for(const name of ['overview','guild','custom','roadmap','improvements','adhoc'])
      byId(name+'-workspace').hidden=workspace!==name;
    document.querySelectorAll('[data-workspace]').forEach(function(button){
      const active=button.dataset.workspace===workspace;
      button.classList.toggle('active',active);
      if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    });
    if(save!==false){
      // Keep the user's current workspace local to this browser/device only.
      try{window.localStorage?.setItem('nf-dashboard-workspace-v2',workspace)}catch(e){}
    }
    updateCounterShortcuts();
  }
  function setOverviewDensity(essentials){
    state.essentialsOnly=Boolean(essentials);
    const overview=byId('overview-workspace'),toggle=byId('overview-density-toggle');
    if(!overview||!toggle)return;
    overview.classList.toggle('overview-essentials',state.essentialsOnly);
    toggle.setAttribute('aria-pressed',String(state.essentialsOnly));
    toggle.textContent=state.essentialsOnly?'Show all dashboard sections':'Essentials only';
    toggle.title=state.essentialsOnly?
      'Show portfolio, filters, and long queues again':'Show just the daily workflow; nothing is deleted or changed';
  }
  function boot() {
    updateDateTiles();
    // Presentation choice is per-device. It never syncs or hides ClickUp source data.
    try{setOverviewDensity(localStorage.getItem('nf-overview-essentials')==='on');}
    catch(e){setOverviewDensity(false);}
    byId('overview-density-toggle').addEventListener('click',function(){
      setOverviewDensity(!state.essentialsOnly);
      try{localStorage.setItem('nf-overview-essentials',state.essentialsOnly?'on':'off');}catch(e){}
    });
    selectWorkspace(readStoredWorkspace(),false);
    selectTab('today');
    selectGuildTab('today');
    for(const kind of ['improvements','adhoc'])selectWorkstreamTab(kind,'today');
    selectRoadmapTab('products');
    byId('sync-btn').addEventListener('click',syncBoard);
    byId('daily-brief-alerts-enable').addEventListener('click',function(){
      enableDailyAlerts(this);
    });
    byId('daily-brief-alerts-disable').addEventListener('click',function(){
      exceptionAlerts?.disable();updateDailyAlertControls();
      setNotice('Browser alerts turned off. Daily brief remains available here.');
    });
    ['focus-queue-filter','focus-health-filter','focus-workspace-filter'].forEach(function(id){
      byId(id).addEventListener('change',function(){
        state.focusIndex=0;state.focusKey='';state.focusUserSelected=false;drawFocus();
        if(personalReady)saveCloudPrefs({
          ...(byId('focus-queue-filter').value==='coverage'?{}:{focusQueue:byId('focus-queue-filter').value}),
          focusHealth:byId('focus-health-filter').value,
          focusWorkspace:byId('focus-workspace-filter').value,focusKey:''
        });
      });
    });
    byId('overview-workspace').addEventListener('click',function(event){
      const initiativeButton=event.target.closest('button[data-initiative-action]');
      if(initiativeButton&&byId('focus-card').contains(initiativeButton)){
        handleInitiativeAction(initiativeButton);
        return;
      }
      const preset=event.target.closest('button[data-focus-followup-choice]');
      if(preset&&byId('focus-card').contains(preset)){
        const buttons=byId('focus-card').querySelectorAll('button[data-focus-followup-choice]');
        buttons.forEach(el=>el.setAttribute('aria-pressed',String(el===preset)));
        updateFollowupPreview();
        return;
      }
      const confirm=event.target.closest('[data-focus-followup-confirm]');
      if(confirm&&byId('focus-card').contains(confirm)){
        confirmFocusFollowup(confirm);
        return;
      }
      const button=event.target.closest('[data-focus-choice]');
      if(button&&byId('focus-card').contains(button)&&['fix','waiting','verify'].includes(button.dataset.focusChoice)){
        state.focusChoice=button.dataset.focusChoice;
        showFocusFeedback('');
        drawFocus();
      }
    });
    // Presets and owners in Focus are drafts, not auto-saved changes.
    for(const eventType of ['change','input']){
      byId('overview-workspace').addEventListener(eventType,function(event){
        if(!byId('focus-card').contains(event.target))return;
        if(event.target.closest('[data-focus-followup-owner],[data-focus-followup-date]'))
          updateFollowupPreview();
      });
    }
    byId('focus-first').addEventListener('click',()=>moveFocus(-state.focusIndex));
    byId('focus-prev').addEventListener('click',()=>moveFocus(-1));
    byId('focus-next').addEventListener('click',()=>moveFocus(1));
    byId('action-person').addEventListener('change',function(){
      const value=this.value;
      const options=actionCore.options(state.board);
      if(value&&!options.some(p=>p.id===value))return;
      actionPlan=actionStore.withPerson(actionPlan,value);
      persistActionPlan();render();
      if(personalReady)saveCloudPrefs({clickUpUserId:value});
      else cloudStatus('☁ ClickUp identity not synced','error');
    });
    for(const group of ['mine','waiting','planned','verify','reviewed']){
      byId('action-toggle-'+group).addEventListener('click',function(){
        actionExpanded[group]=!actionExpanded[group];drawActionFocus();
      });
    }
    byId('followup-panel').addEventListener('click',function(event){
      const historyEntry=event.target.closest('button[data-followup-history-person]');
      if(historyEntry){
        openFollowupTracker(historyEntry.dataset.followupHistoryPerson,
          [historyEntry.dataset.followupHistoryTask],'chat-reply-observed',historyEntry);
        return;
      }
      if(event.target.closest('#followup-history-open')){
        const recent=activityCore.chatHistory(activityEvents);
        const person=state.followupPerson||recent[0]?.recipient||'';
        if(person)openFollowupTracker(person,[],'chat-sent',event.target);
        return;
      }
      const activity=event.target.closest('[data-activity-kind][data-activity-id]');
      if(activity){openActivity(activity);return;}
      const button=event.target.closest('[data-followup-person]');
      if(button&&teamFollowups?.people(state.board).some(
          person=>person===button.dataset.followupPerson)){
        state.followupPerson=button.dataset.followupPerson;
        drawTeamFollowups();
      }
    });
    byId('followup-copy').addEventListener('click',function(){
      copyTeam(state.followupPerson,this);
    });
    byId('followup-ready-copy').addEventListener('click',function(){
      copyReady(state.followupPerson,this);
    });
    byId('overview-workspace').addEventListener('click',function(event){
      const dailyCopy=event.target.closest('button[data-daily-copy]');
      if(dailyCopy){copyReady(dailyCopy.dataset.dailyCopy,dailyCopy);return;}
      const ready=event.target.closest('button[data-followup-fast-copy]');
      if(ready){copyReady(ready.dataset.followupFastCopy,ready);return;}
      const preview=event.target.closest('button[data-followup-fast-review]');
      if(preview){copyTeam(preview.dataset.followupFastReview,preview);return;}
      const jump=event.target.closest('[data-action-jump]');
      if(jump){scrollToPanel('action-group-'+jump.dataset.actionJump);}
    });
    byId('overview-workspace').addEventListener('change',function(event){
      const edit=event.target.closest('[data-action-edit]');
      // Focus follow-up inputs are drafts until Confirm, unlike action-list edits.
      if(edit&&!byId('focus-card').contains(edit))editActionPlan(edit);
    });
    // Portfolio controls reuse the same per-task read-only copy/review actions.
    ['overview-search','overview-workspace-filter','overview-health-filter'].forEach(function(id){
      byId(id).addEventListener(id==='overview-search'?'input':'change',function(){
        state.overviewShowAll=false;
        drawOverview();
      });
    });
    for(const health of ['red','amber']) {
      byId('overview-show-'+health).addEventListener('click',function(){
        byId('focus-health-filter').value=health;
        byId('focus-workspace-filter').value='all';
        byId('focus-queue-filter').value='all';
        state.focusIndex=0;state.focusKey='';state.focusUserSelected=false;
        drawFocus();
        scrollToPanel('focus-section');
      });
    }
    byId('overview-show-more').addEventListener('click',function(){
      state.overviewShowAll=!state.overviewShowAll;
      drawOverview();
    });
    for(const kind of ['guild','custom','adhoc'])
      for(const health of ['red','amber'])
        byId('show-'+kind+'-'+health).addEventListener('click',function(){
          openAttentionQueue(kind,health);
        });
    byId('overview-workspace').addEventListener('click',function(event){
      const target=event.target.closest('[data-overview-target]');
      if(target&&byId('overview-workspace').contains(target))
        openAttentionQueue(target.dataset.overviewTarget,target.dataset.overviewHealth);
    });
    byId('show-improvements-red').addEventListener('click',function(){
      selectWorkspace('improvements');selectWorkstreamTab('improvements','today');
      scrollToPanel('improvements-orders');
    });
    byId('show-improvements-amber').addEventListener('click',function(){
      selectWorkspace('improvements');selectWorkstreamTab('improvements','today');
      scrollToPanel('improvements-paused');
    });
    byId('show-on-track').addEventListener('click',showOnTrackOrders);
    byId('show-guild-on-track').addEventListener('click',showGuildOnTrack);
    for(const kind of ['improvements','adhoc'])
      byId('show-'+kind+'-on-track').addEventListener('click',()=>showWorkstreamOntrack(kind));
    // Delegate per-task actions over the whole workstream to support hidden tabs.
    ['overview-workspace','custom-workspace','guild-workspace','roadmap-workspace','improvements-workspace','adhoc-workspace'].forEach(function(id){
      byId(id).addEventListener('click',function(event){
        const button=event.target.closest('[data-claude-id]');
        if(button&&byId(id).contains(button))copyClaudePrompt(button);
        const standalone=event.target.closest('[data-roadmap-product-prompt-id]');
        if(standalone&&byId(id).contains(standalone))openProductPromptFromRoadmap(standalone);
        const productButton=event.target.closest('[data-claude-product-id]');
        if(productButton&&byId(id).contains(productButton))
          copyProductReviewPrompt(productButton);
        const quickButton=event.target.closest('[data-quick-id],[data-quick-product-id]');
        if(quickButton&&byId(id).contains(quickButton))copyQuickReviewPrompt(quickButton);
        const activity=event.target.closest('[data-activity-kind][data-activity-id]');
        if(activity&&byId(id).contains(activity))openActivity(activity);
        const brief=event.target.closest('[data-review-brief-id],[data-review-brief-product-id]');
        if(brief&&byId(id).contains(brief))openReviewBrief(brief);
      });
      byId(id).addEventListener('change',function(event){
        const checkbox=event.target.closest('[data-review-id]');
        if(checkbox&&byId(id).contains(checkbox))markReviewed(checkbox);
        const productReview=event.target.closest('[data-review-product]');
        if(productReview&&byId(id).contains(productReview))
          markReviewedProduct(productReview);
      });
    });
    byId('clear-stage').addEventListener('click',function(){state.stage='';renderToday();});
    const barIds={custom:'custom-reviewed-bar',mold:'guild-reviewed-bar',
      improvements:'improvements-reviewed-bar',adhoc:'adhoc-reviewed-bar',roadmap:'roadmap-reviewed-bar'};
    for(const kind of Object.keys(barIds)) {
      const bar=byId(barIds[kind]);
      bar.querySelector('[data-undo-reviews]').addEventListener('click',function(){undoReviews(kind);});
    }
    byId('parked-toggle').addEventListener('click',function(){state.parkedOpen=!state.parkedOpen;drawParked();});
    ['search','waiting-filter','sort-select'].forEach(function(id){
      byId(id).addEventListener(id==='search'?'input':'change',drawAll);
    });
    byId('health-filter').addEventListener('change',function(){
      renderToday();
      updateCounterShortcuts();
    });
    byId('history-period').addEventListener('change',drawHistory);
    ['trends-week','trends-workstream'].forEach(id=>byId(id).addEventListener('change',drawTrends));
    byId('mold-search').addEventListener('input',drawMold);
    byId('mold-filter').addEventListener('change',drawMold);
    ['guild-ontrack-search','guild-ontrack-sort'].forEach(function(id){
      byId(id).addEventListener(id==='guild-ontrack-search'?'input':'change',drawGuildOntrack);
    });
    ['ontrack-search','ontrack-waiting-filter','ontrack-sort'].forEach(function(id){
      byId(id).addEventListener(id==='ontrack-search'?'input':'change',drawCustomOntrack);
    });
    document.querySelectorAll('[data-custom-tab]').forEach(function(b){
      b.addEventListener('click',function(){selectTab(this.dataset.customTab);});
    });
    document.querySelectorAll('[data-guild-tab]').forEach(function(b){
      b.addEventListener('click',function(){selectGuildTab(this.dataset.guildTab);});
    });
    for(const kind of ['adhoc']) {
      [kind+'-search',kind+'-filter',kind+'-sort'].forEach(function(id){
        byId(id).addEventListener(id===kind+'-search'?'input':'change',()=>drawWorkstream(kind));
      });
      [kind+'-ontrack-search',kind+'-ontrack-sort'].forEach(function(id){
        byId(id).addEventListener(id===kind+'-ontrack-search'?'input':'change',()=>drawWorkstreamOntrack(kind));
      });
      document.querySelectorAll('[data-'+kind+'-tab]').forEach(function(b){
        b.addEventListener('click',()=>selectWorkstreamTab(kind,b.getAttribute('data-'+kind+'-tab')));
      });
    }
    ['improvements-ontrack-search','improvements-ontrack-sort'].forEach(function(id){
      byId(id).addEventListener(id.endsWith('-search')?'input':'change',drawInitiativeQueue);
    });
    document.querySelectorAll('[data-improvements-tab]').forEach(function(b){
      b.addEventListener('click',()=>selectWorkstreamTab('improvements',b.dataset.improvementsTab));
    });
    byId('improvements-workspace').addEventListener('click',function(event){
      const button=event.target.closest('button[data-initiative-action]');
      if(button&&byId('improvements-workspace').contains(button))handleInitiativeAction(button);
    });
    ['roadmap-search','roadmap-alert-search','roadmap-filter','roadmap-dependency-search'].forEach(function(id){
      byId(id).addEventListener(id==='roadmap-filter'?'change':'input',drawRoadmap);
    });
    document.querySelectorAll('[data-roadmap-tab]').forEach(function(button){
      button.addEventListener('click',()=>selectRoadmapTab(button.dataset.roadmapTab));
    });
    byId('roadmap-copy-review').addEventListener('click',copyRoadmapReview);
    byId('roadmap-drew-digest').addEventListener('click',function(){openDrewDigest(this);});
    for(const container of ['roadmap-workspace','overview-workspace']){
      byId(container).addEventListener('click',function(event){
        const button=event.target.closest('[data-roadmap-drew-id]');
        if(button&&byId(container).contains(button))
          openDrewBrief(button.dataset.roadmapDrewId,button);
      });
    }
    document.querySelectorAll('[data-workspace]').forEach(function(b){
      b.addEventListener('click',function(){selectWorkspace(this.dataset.workspace);});
    });
    window.addEventListener('board-auth-ready',function(){
      startPersonalCloud();loadBoard();
    });
    window.addEventListener('nf-theme-changed',function(event){
      if(event?.detail?.theme)saveCloudPrefs({theme:event.detail.theme});
    });
    startPersonalCloud();
    loadBoard();
    window.setInterval(function(){
      // One existing five-minute snapshot read; opted-in hidden tabs may
      // receive exceptions. Browsers can throttle/suspend background tabs.
      if(!document.hidden||exceptionAlerts?.enabled())loadBoard();
    },300000);
    // A live tab resets at next midnight ET; suspended tabs catch up on focus.
    scheduleReviewRollover();
    window.setInterval(reviewDayRollover,60000);
    // Local reclassification only; no additional provider or Firestore reads.
    window.setInterval(()=>{if(state.board&&!document.hidden&&decisionRegisterView?.needsRefresh?.())drawFocus();},60000);
    // Browser-local clocks update without Firestore or ClickUp requests.
    window.setInterval(updateDateTiles,15000);
    window.addEventListener('focus',reviewDayRollover);
    window.addEventListener('focus',updateDateTiles);
    document.addEventListener('visibilitychange',function(){
      if(!document.hidden){reviewDayRollover();updateDateTiles();}
    });
  }
  if (document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
}());
