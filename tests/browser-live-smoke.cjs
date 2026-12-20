/* Public-deployment browser smoke test. All authenticated data are synthetic.
 * No user credentials, Firestore records, or ClickUp writes are accessed.
 */
const assert=require('node:assert/strict');
const { chromium }=require('playwright');
const fs=require('node:fs'),path=require('node:path');
const localFile=file=>fs.readFileSync(path.join(__dirname,'../public',file),'utf8');
const base='https://edwardfelicia.github.io/custom-orders-health-board/';
const here=new Date().toISOString();
const report=[];
let browser;
async function check(name,fn) {
  try { const note=await fn();report.push({name,ok:true,note:note||''});console.log('PASS '+name+(note?' :: '+note:''));}
  catch(e){report.push({name,ok:false,error:e.message});console.error('FAIL '+name+' :: '+e.stack);}
}
function task(id,name,health,extra={}) {
  return {task_id:id,name,url:'https://app.clickup.com/t/'+id,
    status:'in progress',health,priority:'normal',due_date:'2027-01-10',
    flags:health==='green'?[]:[{id:'QA',severity:health,reason:'Synthetic QA checkpoint'}],
    owner:'QA Owner',assignees:[{id:'123',name:'QA Owner'}],
    days_waiting:1,days_since_update:1,days_in_status:1,next_review_on:'',
    ...extra};
}
const customRed=task('qa-custom-red','QA Custom Red','red',{waiting_on:'Nobody',stage:'Inquiry',company:'Synthetic customer',customer_name:'Synthetic customer',order_no:'Q-0001',payment_status:'Not set'});
const customAmber=task('qa-custom-amber','QA Custom Waiting','amber',{waiting_on:'Vicky',stage:'Inquiry',company:'Synthetic customer',customer_name:'Synthetic customer'});
const customGreen=task('qa-custom-green','QA Custom Green','green',{waiting_on:'Nobody',stage:'Inquiry',company:'Synthetic customer',customer_name:'Synthetic customer'});
const delivered=task('qa-delivered','QA Delivered Closeout','amber',{status:'delivered',stage:'Delivered',waiting_on:'Nobody',delivered_on:'2026-12-01',days_since_delivery:13,payment_status:'Not set'});
const guildAmber=task('qa-guild','QA Guild Alert','amber');
const roadmapQ1=task('qa-roadmap-q1','QA Name Approval','amber',{product_id:'qa-product-q1',product_name:'QA First Product',target_launch:'Q1 2027',launch_rank:2027*4,project_progress:12.5});
const roadmapQ1green=task('qa-roadmap-green','QA Ready Listing','green',{product_id:'qa-product-q1',product_name:'QA First Product',target_launch:'Q1 2027',launch_rank:2027*4,project_progress:12.5});
const roadmapQ2=task('qa-roadmap-q2','QA Future SKU','red',{product_id:'qa-product-q2',product_name:'QA Second Product',target_launch:'Q2 2027',launch_rank:2027*4+1,project_progress:80});
const product=(id,name,target,rank,progress,stats)=>({
 task_id:id,name,url:'https://app.clickup.com/t/'+id,status:'not started',
 target_launch:target,launch_rank:rank,project_progress:progress,
 actionable:stats.actionable,red:stats.red,amber:stats.amber,green:stats.green,
 blocked:stats.blocked,needs_verification:0
});
const period={opened:3,reached_sample:1,conversion_pct:null,delivered_or_complete:1,abandoned:0,cancelled:0};
const board={
 meta:{title:'QA synthetic board',timezone:'Asia/Manila',last_sync:here,latest_result:'ok',latest_error:'',stale_hours:2,source:'QA fixture',
    source_sync:['guild','custom','roadmap','improvements','adhoc'].map(key=>({
      key,label:key,tasks_read:key==='roadmap'?898:14,api_calls:3,last_success:here,notes:[]
    }))},
 counts:{active:3,red:1,amber:1,green:1,parked:1,parked_overdue:0,closeout:1,closeout_red:0,closeout_amber:1},
 pipeline:[{stage:'Inquiry',total:3,red:1,amber:1}],
 my_move:[customRed,customGreen],chase:[{name:'Vicky',orders:[customAmber]}],
 orders:[customRed,customAmber,customGreen],closeout:[delivered],
 followup_index:{source:'explicit-waiting-on',people:['Vicky'],scanned_sources:5,
  review_candidates:[],items:[
   {key:'custom',task_id:customAmber.task_id,name:customAmber.name,url:customAmber.url,
    waiting_on:'Vicky',status:customAmber.status,health:'amber'},
   {key:'roadmap',task_id:roadmapQ1.task_id,name:roadmapQ1.name,url:roadmapQ1.url,
    waiting_on:'Vicky',status:roadmapQ1.status,health:'amber',
    product_name:'QA First Product'}
  ]},
 parked:[task('qa-custom-parked','QA Parked Custom','parked',{is_parked:true,waiting_on:'Nobody',stage:'Inquiry'})],
 mold_tracker:{orders:[guildAmber,task('qa-guild-green','QA Guild Green','green')],counts:{active:2,red:0,amber:1,green:1,complete:0}},
 workstreams:{
   roadmap:{orders:[roadmapQ1,roadmapQ1green,roadmapQ2],
     products:[product('qa-product-q1','QA First Product','Q1 2027',2027*4,12.5,{actionable:2,red:0,amber:1,green:1,blocked:4}),
       product('qa-product-q2','QA Second Product','Q2 2027',2027*4+1,80,{actionable:1,red:1,amber:0,green:0,blocked:8})],
     review_tasks:[
       {...roadmapQ1,dependency_state:'unblocked',blocking_ids:[],missing_dependency_ids:[],is_terminal:false},
       {...roadmapQ1green,dependency_state:'unblocked',blocking_ids:[],missing_dependency_ids:[],is_terminal:false},
       task('qa-roadmap-proof','QA Packaging Proof','unscored',{
         product_id:'qa-product-q1',dependency_state:'blocked',
         blocking_ids:['qa-roadmap-q1'],missing_dependency_ids:[],is_terminal:false}),
       task('qa-roadmap-publish','QA Publish','unscored',{
         product_id:'qa-product-q1',dependency_state:'blocked',
         blocking_ids:['qa-roadmap-proof'],missing_dependency_ids:[],is_terminal:false}),
       {...roadmapQ2,dependency_state:'needs verification',
         blocking_ids:[],missing_dependency_ids:['qa-missing-predecessor'],is_terminal:false}
     ],
     review_task_coverage:{total:8,included:5,complete:false},
     parking:[product('qa-parked','QA Parked Product','Parking Lot',999999,3,{actionable:0,red:0,amber:0,green:0,blocked:0})],
     held:[],unscheduled:[],source_warnings:[],
     counts:{products:2,active:3,red:1,amber:1,green:1,blocked:12,missing_dependencies:0,parking:1,hold:0,unscheduled:0,complete:0}},
   improvements:{orders:[
     task('qa-improve','QA Improvement Alert','red'),
     task('qa-improve-2','QA Queued Improvement','amber',{status:'to do',due_date:'2027-02-01'}),
     task('qa-improve-3','QA Later Improvement','green',{status:'to do',due_date:'2027-03-02'})
   ],counts:{active:3,red:1,amber:1,green:1,complete:1}},
   adhoc:{orders:[task('qa-adhoc','QA Ad Hoc Alert','amber'),task('qa-adhoc-green','QA Ad Hoc Green','green')],counts:{active:2,red:0,amber:1,green:1,complete:0}}
 },
 trends:{version:1,timezone:'Asia/Manila',first_observed:'2026-12-14',
    last_sync:here,retention_weeks:12,persistence_days:7,
    weeks:[{week_start:'2026-12-14',days_observed:2,last_sync:here,streams:{
      guild:{new_alerts:1,cleared_warnings:1,completed:0,red:0,amber:1},
      custom:{new_alerts:3,cleared_warnings:2,cleared_same_status:1,completed:1,red:1,amber:2},
      roadmap:{new_alerts:1,cleared_warnings:0,completed:1,red:1,amber:1,dependency_blocked:12,persistent_dependency_blocked:4},
      improvements:{new_alerts:1,cleared_warnings:0,red:1},
      adhoc:{new_alerts:1,cleared_warnings:0,red:0,amber:1}
    }}]},
 history:{outcomes:{'30':period,'90':period,all:period},stage_times:[],finished:[]}
};
// Synthetic Client View from the same tab the sync worker reads.
// Keep product details fake: this browser smoke test runs on the public origin.
board.guild_timeline={
 status:'ok',source:'google-sheet',source_tab:'Client View',
 read_at:here,source_updated:'Updated synthetic QA snapshot',
 sheet_url:'https://docs.google.com/spreadsheets/d/synthetic-test-sheet-00000000000000/edit?gid=1253493922',
 parameters:{project_start:'2026-11-01',chart_end:'2027-05-15',
   boat_deadline:'2027-05-01',latest_arrival:'2027-04-29',
   cny_start:'2027-02-03',cny_end:'2027-02-23'},
 counts:{products:1,on_track:0,watch:1,at_risk:0,late:0,not_on_boat:0,unscored:0},
 items:[{source_row:6,product:'QA Sample Item',status:'Sample',
  sheet_status:'Watch',health:'WATCH',notes:'QA source files to confirm.',
  scope:'factory',on_boat:'2027-03-23',buffer_to_boat_days:39,
  start:'2026-12-18',done_from:'2026-11-01',mold_end:'2026-12-18',
  sample_end:'2027-01-02',production_end:'2027-02-01',arrival:'2027-04-29'}]
};
// Register records below are synthetic. No internal links, contacts or user data
// are ever committed into the test fixture.
const decisionRegisterFixture={
 status:'ready',schema:2,read_at:here,attempted_at:here,reason:'',
 counts:{linked:1,unlinked:1,open:1,actions:1,cross_channel:0,external:1,ambiguous:0,gmail_threads:0},
 records:[
  {id:'D-20261219-QA',key:'custom:qa-custom-red',status:'Completed',
   priority:'High',confidence:'Medium',risk:'Moderate',has_alternative:true,
   has_preference:true,has_conflict:false,has_evidence:true,
   last_verified:here,updated_at:here,trigger:{kind:'unstructured',due_at:''},
   actions:{proposed:0,approved:0,executing:0,verified:1,blocked:0,failed:0,unknown:0,deferred:0},
   has_approved_reference:false,has_verified_acknowledgment:false,
   material_change:false,signature:'synthetic-private-hash'},
  {id:'D-20261219-QB',key:'',status:'Waiting',priority:'Normal',
   confidence:'Low',risk:'Low',has_alternative:false,
   has_preference:false,has_conflict:false,has_evidence:false,
   last_verified:here,updated_at:here,trigger:{kind:'none',due_at:''},
   actions:{proposed:0,approved:0,executing:0,verified:0,blocked:0,failed:0,unknown:0,deferred:0},
   has_approved_reference:false,has_verified_acknowledgment:false,
   material_change:false,signature:'synthetic-private-hash'}
 ]
};
// This module is served at auth.js *only in the synthetic browser context*.
const fakeAuth=[
 "(function(){",
 "window.__qaCalls=[];",
 "window.__qaPrefs={legacyMigrated:true,spotifyEnabled:false,alarmEnabled:false};",
 "window.__qaReviews={};window.__qaActions={};window.__qaActivity={};window.__qaFocus=null;",
 "window.boardBridge={",
 "getViewerId:()=> '123456789',",
 "getViewerEmail:()=> 'questmaster@norsefoundry.com',",
 "getBoard:async()=>{window.__qaCalls.push(['getBoard']);return structuredClone(window.__qaBoard);},",
 "getDecisionRegister:async()=>{window.__qaCalls.push(['getDecisionRegister']);return structuredClone(window.__qaDecisionRegister);},",
 "readPersonal:async()=>({prefs:window.__qaPrefs,actions:window.__qaActions,reviews:window.__qaReviews,activity:window.__qaActivity}),",
 "subscribePersonal:(cb)=>{window.__qaPersonal=cb;return ()=>{};},",
 "subscribeFocus:(cb)=>{window.__qaFocusListener=cb;cb(window.NFPomodoroCore?window.NFPomodoroCore.idle():{phase:'idle'},false);return ()=>{};},",
 "subscribeSessions:(cb)=>{cb([],false);return ()=>{};},",
 "savePreferences:async patch=>{window.__qaCalls.push(['savePreferences',patch]);Object.assign(window.__qaPrefs,patch);window.__qaPersonal?.('prefs',window.__qaPrefs,false);},",
 "saveAction:async (kind,id,value)=>{window.__qaCalls.push(['saveAction',kind,id]);window.__qaActions[kind+':'+id]=value;},",
 "createActivityEvent:async event=>{window.__qaCalls.push(['createActivityEvent',event]);const id='qa-event-'+window.__qaCalls.length;window.__qaActivity[id]={...event,recordedAt:Date.now()};window.__qaPersonal?.('activity',window.__qaActivity,false);return {id,data:window.__qaActivity[id]};},",
 "createActivityEvents:async events=>{window.__qaCalls.push(['createActivityEvents',events]);if(window.__qaBatchFail)throw Error('Synthetic cloud failure');const stamp=Date.now();const rows=events.map((event,i)=>{const id='qa-batch-'+stamp+'-'+i;const data={...event,recordedAt:stamp+i};window.__qaActivity[id]=data;return {id,data};});window.__qaPersonal?.('activity',window.__qaActivity,false);return rows;},",
 "saveReview:async (kind,id,value)=>{window.__qaCalls.push(['saveReview',kind,id]);window.__qaReviews[kind+':'+id]=value;},",
 "clearReviews:async (kind)=>{window.__qaCalls.push(['clearReviews',kind]);for(const key of Object.keys(window.__qaReviews))if(key.startsWith(kind+':'))delete window.__qaReviews[key];},",
 "commandFocus:async (action,device,prefs)=>{window.__qaCalls.push(['commandFocus',action]);const core=window.NFPomodoroCore;const out=core.transition(window.__qaFocus,action,Date.now(),{settings:prefs,deviceId:device,nextId:'qa-session-'+window.__qaCalls.length});if(out){window.__qaFocus=out.state;window.__qaFocusListener?.(out.state,false);}return {changed:!!out,record:out?.record||null};}",
 "};",
 "const o=document.getElementById('auth-overlay');o.hidden=true;o.style.display='none';",
 "})();"
].join('\n');
async function syntheticContext(viewport) {
  const ctx=await browser.newContext({viewport,permissions:['clipboard-read','clipboard-write','notifications'],serviceWorkers:'block'});
  await ctx.addInitScript({content:'window.__qaBoard='+JSON.stringify(board)+';window.__qaDecisionRegister='+JSON.stringify(decisionRegisterFixture)+';'});
  // Production availability is tested separately. Candidate PR shell and
  // scripts are injected on the public origin for isolated, synthetic QA.
  await ctx.route('**/custom-orders-health-board/',route=>route.fulfill({
    status:200,contentType:'text/html',body:localFile('index.html')}));
  const candidates=[
    'styles.css','dark-mode.css','focus-companion.css','roadmap.css','trends.css',
    'review-brief.css','activity-ui.css','followup-composer.css','followup-tracker.css','followup-autopilot.css','change-brief.css','daily-brief.css','command-center.css','decision-register.css','focus-simplified.css','roadmap-decisions.css','button-alignment.css',
    'guild-timeline.css','responsive.css','initiative-focus.css','select-controls.css',
    'review-state.js','overview-core.js','guild-timeline-view.js','team-followups.js','followup-composer.js','followup-tracker.js','followup-autopilot.js','change-brief-view.js','daily-brief.js','command-center.js','decision-register-view.js','exception-alerts.js','action-state.js','cloud-model.js',
    
    'pomodoro-core.js','action-core.js','focus-queue.js','initiative-focus.js','claude-prompts.js',
    'review-brief.js','review-brief-ui.js','activity-log.js','activity-ui.js',
    'roadmap-decisions.js','roadmap-decision-ui.js','product-review-context.js',
    'trend-view.js','board-app.js','pomodoro-app.js','theme.js'
  ];
  for(const file of candidates)
    await ctx.route('**/'+file+'*',route=>route.fulfill({
      status:200,contentType:file.endsWith('.css')?'text/css':'text/javascript',
      body:localFile(file)}));
  await ctx.route('**/auth.js*',route=>route.fulfill({status:200,contentType:'text/javascript',body:fakeAuth}));
  const p=await ctx.newPage(),errors=[];
  p.setDefaultTimeout(4500);
  p.on('pageerror',error=>errors.push(error.message));
  await p.goto(base,{waitUntil:'domcontentloaded',timeout:45000});
  try {
    await p.waitForFunction(
      ()=>document.querySelectorAll('#overview-sources .overview-stream-card').length===5,
      null,{timeout:20000});
  } catch(error) {
    const status=await p.locator('#overview-source-state').textContent().catch(()=>'(missing)');
    console.error('SYNTHETIC QA STATUS (synthetic only): '+String(status).slice(0,180));
    console.error('SYNTHETIC QA ERRORS (synthetic only): '+JSON.stringify(errors.slice(0,5)));
    throw error;
  }
  return {ctx,p,errors};
}
async function main(){
  browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const ctx=await browser.newContext({serviceWorkers:'block'}),unauth=await ctx.newPage();
  unauth.setDefaultTimeout(4500);
  await check('Production homepage loads and auth overlay is present',async()=>{
    const response=await unauth.goto(base,{waitUntil:'domcontentloaded',timeout:45000});
    assert.equal(response.status(),200);
    assert.match(await unauth.title(),/NF Operations Health Board/);
    assert.equal(await unauth.locator('#auth-overlay').isVisible(),true);
  });
  await check('Deployed PWA assets and manifest are available',async()=>{
    // Browser-origin fetch is authoritative here: some GitHub Pages edges reject
    // Playwright's separate APIRequestContext user agent for static assets.
    const statuses=await unauth.evaluate(async()=>{
      const paths=['manifest.webmanifest','sw.js','board-app.js','roadmap.css'];
      const output=[];
      for(const file of paths){
        const res=await fetch('./'+file,{cache:'no-store'});
        output.push({file,status:res.status,url:res.url});
      }
      return output;
    });
    for(const z of statuses)console.log('BROWSER ASSET '+z.file+': HTTP '+z.status+' '+z.url);
    assert.deepEqual(statuses.filter(z=>z.status!==200),[]);
  });
  await ctx.close();
  const {ctx:authed,p:page,errors}=await syntheticContext({width:1440,height:900});
  await check('Wide desktop shell keeps its original centered content column',async()=>{
    const original=page.viewportSize();
    await page.setViewportSize({width:1920,height:1000});
    try{
      const bounds=await page.evaluate(()=>{
        const rect=s=>document.querySelector(s).getBoundingClientRect();
        const main=rect('.page'),inner=rect('.db-storage-strip'),
          brand=rect('.brand-lockup');
        return {width:main.width,left:main.left,
          contentLeft:inner.left,brandLeft:brand.left,
          viewport:document.documentElement.clientWidth};
      });
      assert(Math.abs(bounds.width-1416)<2,'Expected the original 1416px page cap');
      assert(Math.abs(bounds.left-(1920-1416)/2)<3,'Expected a centered page');
      assert(Math.abs(bounds.contentLeft-bounds.brandLeft)<10,
        'Page content should align with its header on large screens');
      assert.equal(bounds.viewport,1920,'No desktop-width overflow');
    }finally{await page.setViewportSize(original);}
  });
  async function chooseTheme(value){
    const select=page.locator('#theme-select');
    if(!(await select.isVisible()))
      await page.locator('.header-tools > summary').click();
    await select.selectOption(value);
  }
  await check('ET and Manila header clocks display hours and minutes only',async()=>{
    const eastern=await page.locator('#today-clock').innerText();
    const manila=await page.locator('#manila-clock').innerText();
    assert.match(eastern,/^\d{1,2}:\d{2} [AP]M$/);
    assert.match(manila,/^\d{1,2}:\d{2} [AP]M$/);
  });
  await check('Simulated authenticated Overview renders five sources',async()=>{
    assert.equal(await page.locator('#overview-sources .overview-stream-card').count(),5);
    assert.equal(await page.locator('#sync-state').innerText(),'Synced');
  });
  await check('Decision Register reference shows only exact private matches, never another inbox',async()=>{
    await page.locator('[data-workspace="overview"]').first().click();
    await page.waitForFunction(()=>document.querySelector('#decision-register-reference')?.dataset.status==='ready');
    const status=await page.locator('#decision-register-reference').innerText();
    assert.match(status,/Private decision reference checked/);
    assert.match(status,/outside the five dashboard feeds/);
    const relation=await page.evaluate(()=>
      window.NFDecisionRegisterView.issueContext(window.__qaDecisionRegister,'custom:qa-custom-red',Date.now()));
    assert.equal(relation.id,'D-20261219-QA');
    assert(relation.points.some(x=>/alternative/i.test(x)));
    const open=await page.evaluate(()=>window.NFDecisionRegisterView.issueContext(
      window.__qaDecisionRegister,'custom:qa-custom-red',Date.now(),
      {verified:true,status:'in progress',health:'red'}));
    assert.equal(open.openTaskConflict,true);
    assert.match(open.points[0],/ClickUp task is still/);
    const visible=page.locator('#daily-brief-priorities .daily-brief-item')
      .filter({hasText:'QA Custom Red'});
    if(await visible.count()){
      assert.match(await visible.first().innerText(),
        /Registered decision completed.*ClickUp task remains open/);
      assert.equal(await visible.first().locator('.decision-existing[data-open-task="true"]').count(),1);
    }
    assert.equal(await page.locator('#decision-register-reference a').count(),0);
    const probe=await page.evaluate(()=>window.__qaCalls.filter(x=>x[0]==='getDecisionRegister').length);
    assert.equal(probe,1,'One private read per board load, no per-card reads');
  });
  await check('Executive summary integrates with manual mode, old sections and responsive controls',async()=>{
    await page.locator('[data-workspace="overview"]').first().click();
    assert.equal(await page.locator('#command-center-cards .command-card').count(),4);
    assert.equal(await page.locator('#command-center-sources').count(),1);
    const mode=page.locator('#overview-density-toggle');
    if((await mode.getAttribute('aria-pressed'))==='true')await mode.click();
    assert.equal(await page.locator('#overview-section').isVisible(),true);
    await mode.click();
    assert.equal(await mode.getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#overview-section').isVisible(),false);
    assert.equal(await page.locator('#focus-section').isVisible(),true);
    assert.equal(await page.locator('#manual-review-guide').count(),1);
    await mode.click();
    assert.equal(await page.locator('#overview-section').isVisible(),true);
    assert.equal(await mode.getAttribute('aria-pressed'),'false');
    const evidence=page.locator('#daily-brief-priorities details.task-evidence').first();
    if(await evidence.count()){
      await evidence.locator('summary').click();
      assert.match(await evidence.innerText(),/ClickUp|Snapshot|Workstream check/);
    }
  });
  await check('Guild Production Timeline displays only the synthetic Client View payload',async()=>{
    await page.locator('[data-workspace="guild"]').first().click();
    await page.locator('[data-guild-tab="timeline"]').click();
    assert.match(await page.locator('#guild-timeline-status').innerText(),/Source: Client View tab/);
    const table=page.locator('#guild-timeline-table');
    assert.match(await table.innerText(),/QA Sample Item/);
    assert.match(await table.innerText(),/QA source files to confirm/);
    assert.match(await table.innerText(),/Days to spare/i);
    assert.match(await table.innerText(),/Watch/);
    assert.equal(await table.locator('tbody tr').count(),1);
    assert.match(await page.locator('#guild-timeline-gantt').innerHTML(),/guild-gantt-done/);
    await page.locator('[data-workspace="overview"]').first().click();
  });
  await check('Weekly trend UI shows verified source totals, baseline and retention',async()=>{
    await page.locator('[data-workspace="overview"]').first().click();
    await page.locator('#overview-trends-details summary').click();
    const info=await page.locator('#trends-coverage').innerText();
    assert.match(info,/Recording since 2026-12-14/);
    assert.match(info,/12 retained calendar weeks/);
    assert.equal(await page.locator('#trends-metrics .trends-metric').count(),7);
    assert.match(await page.locator('#trends-metrics').innerText(),/Persistent dependencies/);
    assert.equal(await page.locator('#trends-table tbody tr').count(),5);
    assert.equal(await page.locator('#trends-sources .trends-source').count(),5);
  });
  await check('Trend filters keep roadmap dependency blockers separate from alert health',async()=>{
    await page.locator('#trends-workstream').selectOption('roadmap');
    const metrics=await page.locator('#trends-metrics').innerText();
    assert.match(metrics,/Dependency blocked\s+12/);
    assert.match(metrics,/Persistent dependencies\s+4/);
    assert.equal(await page.locator('#trends-week').inputValue(),'2026-12-14');
    await page.locator('#trends-workstream').selectOption('all');
  });
  await check('All five operational workspaces can be opened',async()=>{
    for(const name of ['guild','custom','roadmap','improvements','adhoc']){
      await page.locator('[data-workspace="'+name+'"]').first().click();
      assert.equal(await page.locator('#'+name+'-workspace').isVisible(),true,name);
    }
  });
  await check('Desktop navigation never moves mobile through synchronized cloud workspace prefs',async()=>{
    await page.locator('[data-workspace="overview"]').first().click();
    await page.evaluate(()=>{
      window.__qaPersonal?.('prefs',{...window.__qaPrefs,workspace:'guild'},false);
    });
    assert.equal(await page.locator('#overview-workspace').isVisible(),true,
      'Remote workspace field must not navigate this device');
    await page.locator('[data-workspace="guild"]').first().click();
    assert.equal(await page.locator('#guild-workspace').isVisible(),true);
    const saved=await page.evaluate(()=>window.__qaCalls.filter(c=>c[0]==='savePreferences'));
    assert(!saved.some(c=>Object.prototype.hasOwnProperty.call(c[1],'workspace')),
      'Navigation must not be sent to shared cloud prefs');
  });
  await check('Roadmap sorted Q1 before Q2, ClickUp progress preserved',async()=>{
    await page.locator('[data-workspace="roadmap"]').first().click();
    const names=await page.locator('#roadmap-products-list .roadmap-product-head strong').allInnerTexts();
    assert.deepEqual(names,['QA First Product','QA Second Product']);
    const progress=await page.locator('#roadmap-products-list .roadmap-progress-caption strong').allInnerTexts();
    assert.deepEqual(progress,['12.5%','80%']);
    assert.equal((await page.locator('#roadmap-count-active').innerText()).trim(),'3');
    assert.equal((await page.locator('#roadmap-count-blocked').innerText()).trim(),'12');
  });
  await check('Roadmap excludes blocked work and template from execution',async()=>{
    const text=await page.locator('#roadmap-products-list').innerText();
    assert(!text.includes('QA Blocked'));
    assert(!text.includes('Product Name'));
    assert(!text.includes('QA Parked Product'));
  });
  await check('Roadmap product expansion reveals actionable tasks',async()=>{
    await page.locator('#roadmap-products-list summary').first().click();
    assert.match(await page.locator('#roadmap-products-list').innerText(),/QA Name Approval/);
    assert.match(await page.locator('#roadmap-products-list').innerText(),/QA Ready Listing/);
  });
  await check('Roadmap search restricts products without losing progress',async()=>{
    await page.locator('#roadmap-search').fill('First Product');
    assert.equal(await page.locator('#roadmap-products-list .roadmap-product').count(),1);
    await page.locator('#roadmap-search').fill('');
    assert.equal(await page.locator('#roadmap-products-list .roadmap-product').count(),2);
  });
  await check('Roadmap unblocked alerts favor nearer launch over later red tasks',async()=>{
    await page.locator('[data-roadmap-tab="alerts"]').click();
    const rows=await page.locator('#roadmap-alert-list .roadmap-product-head strong').allInnerTexts();
    assert.deepEqual(rows,['QA First Product','QA Second Product']);
    await page.locator('#roadmap-filter').selectOption('red');
    assert.equal(await page.locator('#roadmap-alert-list .roadmap-product').count(),1);
    await page.locator('#roadmap-filter').selectOption('all');
  });
  await check('Reviewed alert hides temporarily, Undo restores without changing health',async()=>{
    // Re-render removes a checked alert immediately. Playwright .check()
    // retries the next checkbox after detachment and could review both.
    await page.evaluate(()=>{
      const checkbox=document.querySelector('#roadmap-alert-list [data-review-kind="roadmap"]');
      checkbox.checked=true;
      checkbox.dispatchEvent(new Event('change',{bubbles:true}));
    });
    assert.equal(await page.locator('#roadmap-alert-list .roadmap-product').count(),1);
    assert.equal((await page.locator('#roadmap-attention-count').innerText()).trim(),'2');
    await page.locator('#roadmap-reviewed-bar [data-undo-reviews]').click();
    assert.equal(await page.locator('#roadmap-alert-list .roadmap-product').count(),2);
  });
  await check('Whole-product Full Prompt remains available after alert Reviewed, with Quick and on-screen fallback',async()=>{
    await page.locator('[data-workspace="roadmap"]').first().click();
    await page.locator('[data-roadmap-tab="products"]').click();
    const card=page.locator('#roadmap-products-list .roadmap-product').filter({hasText:'QA First Product'});
    assert.equal(await card.count(),1);
    const bar=card.locator('.roadmap-product-actions');
    const controls=bar.locator('button');
    assert.equal(await controls.count(),4);
    const fullButton=bar.locator('[data-roadmap-product-prompt-mode="full"]');
    const quickButton=bar.locator('[data-roadmap-product-prompt-mode="quick"]');
    const viewButton=bar.locator('[data-roadmap-product-prompt-mode="view"]');
    assert.equal(await fullButton.innerText(),'Copy Full Product Prompt');
    assert.equal(await quickButton.innerText(),'Copy Quick Prompt');
    assert.equal(await viewButton.innerText(),'View Review Brief');
    await fullButton.click();
    const original=await page.evaluate(()=>navigator.clipboard.readText());
    assert(original.includes('PRODUCT-LEVEL ROADMAP REVIEW'));
    assert(original.includes('QA First Product'));
    assert(original.includes('QA Name Approval'));
    assert(original.includes('QA Ready Listing'));
    assert(original.includes('QA Packaging Proof'));
    assert(original.includes('QA Publish'));
    assert(original.includes('PARTIAL OR NOT VERIFIED'));
    assert(original.includes('LAUNCH PRIORITIES HANDOFF'));
    assert(original.includes('explicit user authorization'));
    await quickButton.click();
    const short=await page.evaluate(()=>navigator.clipboard.readText());
    assert(short.includes('QUICK INVESTIGATION'));
    assert(short.includes('Parent product: QA First Product'));
    assert(short.includes('QA Packaging Proof'));
    assert(short.includes('STOP for explicit user approval'));
    await viewButton.click();
    const modal=page.locator('#review-brief-dialog');
    assert.equal(await modal.isVisible(),true);
    assert.equal(await page.locator('#review-brief-text').inputValue(),short);
    await page.locator('#review-brief-full').click();
    assert.equal(await page.locator('#review-brief-text').inputValue(),original);
    await page.keyboard.press('Escape');
    assert.equal(await modal.isVisible(),false);
    assert.equal(await viewButton.evaluate(e=>document.activeElement===e),true);
    // Mark the ONLY Q1 Amber alert Reviewed. The parent must remain searchable,
    // and copying its whole-product prompt must not unmark it or change ClickUp.
    await page.locator('[data-roadmap-tab="alerts"]').click();
    await page.evaluate(()=>{
      const box=document.querySelector('#roadmap-alert-list [data-review-kind="roadmap"][data-review-id="qa-roadmap-q1"]');
      if(!box)throw Error('Q1 review checkbox missing');
      box.checked=true;box.dispatchEvent(new Event('change',{bubbles:true}));
    });
    assert.equal(await page.locator('#roadmap-alert-list .roadmap-product').count(),1);
    await page.locator('[data-roadmap-tab="products"]').click();
    await page.locator('#roadmap-search').fill('First Product');
    assert.equal(await card.count(),1);
    await fullButton.click();
    const after=await page.evaluate(()=>navigator.clipboard.readText());
    assert.equal(after,original);
    assert.equal(await page.evaluate(()=>window.__qaCalls.filter(c=>c[0]==='saveReview').length)>0,true);
    await page.locator('#roadmap-search').fill('');
    await page.locator('[data-roadmap-tab="alerts"]').click();
    assert.equal((await page.locator('#roadmap-reviewed-bar [data-reviewed-count]').innerText()).trim(),'1');
    await page.locator('#roadmap-reviewed-bar [data-undo-reviews]').click();
    await page.locator('[data-roadmap-tab="products"]').click();
    // Keep all later synthetic checks independent from this review marker.
    const layout=await bar.evaluate(el=>{
      const box=el.getBoundingClientRect();
      const nodes=[...el.querySelectorAll('button')];
      const rects=nodes.map(n=>n.getBoundingClientRect());
      const margins=nodes.map(n=>getComputedStyle(n).marginLeft);
      return {inside:rects.every(r=>r.left>=box.left-1&&r.right<=box.right+1),
        nonoverlapping:rects.every((r,i)=>rects.every((b,j)=>
          i===j||r.right<=b.left+1||b.right<=r.left+1||
          r.bottom<=b.top+1||b.bottom<=r.top+1)),
        margins,heights:rects.map(r=>r.height)};
    });
    assert(layout.inside&&layout.nonoverlapping,'Product action buttons should be aligned and not overlap');
    assert(layout.margins.every(m=>m==='0px'));
    assert(layout.heights.every(h=>h>=35));
  });
  await check('Roadmap dependency candidates expose limited evidence and copy-only Drew briefing',async()=>{
    await page.locator('[data-workspace="roadmap"]').first().click();
    await page.locator('[data-roadmap-tab="dependencies"]').click();
    const cards=page.locator('#roadmap-dependency-list .roadmap-dependency-card');
    assert.equal(await cards.count(),2);
    assert.match(await page.locator('#roadmap-dependency-coverage').innerText(),/partial dependency coverage/i);
    const q1=cards.filter({hasText:'QA First Product'});
    assert.match(await q1.innerText(),/QA Name Approval/);
    assert.match(await q1.innerText(),/QA Packaging Proof/);
    assert.match(await q1.innerText(),/QA Publish/);
    assert.match(await q1.innerText(),/known downstream task/);
    assert.match(await q1.innerText(),/PARTIAL\/UNVERIFIED coverage/);
    await q1.locator('[data-roadmap-drew-id]').click();
    const dialog=page.locator('#roadmap-decision-dialog');
    assert.equal(await dialog.isVisible(),true);
    const brief=await page.locator('#roadmap-decision-text').inputValue();
    assert.match(brief,/DREW DECISION BRIEF/);
    assert.match(brief,/STOP for explicit user approval/);
    assert.match(brief,/PARTIAL\/UNVERIFIED/);
    assert.match(brief,/qa-roadmap-q1/);
    await page.locator('#roadmap-decision-copy').click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),brief);
    await page.keyboard.press('Escape');
    assert.equal(await dialog.isVisible(),false);
    await page.locator('#roadmap-dependency-search').fill('Second Product');
    assert.equal(await cards.count(),1);
    assert.match(await cards.first().innerText(),/qa-missing-predecessor/);
    await page.locator('#roadmap-dependency-search').fill('');
    await page.locator('#roadmap-drew-digest').click();
    const digest=await page.locator('#roadmap-decision-text').inputValue();
    assert.match(digest,/DREW ROADMAP DECISION DIGEST/);
    assert.match(digest,/QA Parked Product/);
    assert.match(digest,/NOT a validated critical path/);
    await page.locator('#roadmap-decision-close').click();
    assert.equal(await dialog.isVisible(),false);
  });
  await check('Parking Lot kept separate and Drew review draft is copy-only',async()=>{
    await page.locator('[data-roadmap-tab="parking"]').click();
    assert.match(await page.locator('#roadmap-parking-list').innerText(),/QA Parked Product/);
    await page.locator('#roadmap-copy-review').click();
    await page.waitForTimeout(250);
    assert.match(await page.locator('#roadmap-copy-status').innerText(),/Draft copied/);
    const text=await page.evaluate(()=>navigator.clipboard.readText());
    assert(text.includes('QA Parked Product'));
    assert(text.includes('Drew'));
    assert(!await page.evaluate(()=>window.__qaCalls.some(c=>c[0]==='send')));
  });
  await check('Roadmap Copy Full Prompt includes launch, progress and safety hold',async()=>{
    await page.locator('[data-roadmap-tab="alerts"]').click();
    await page.locator('#roadmap-alert-list [data-claude-kind="roadmap"]').first().click();
    await page.waitForTimeout(200);
    const text=await page.evaluate(()=>navigator.clipboard.readText());
    assert(text.includes('QA First Product'));
    assert(text.includes('Q1 2027'));
    assert(text.includes('Playbook'));
    assert(text.includes('hold all posting and ClickUp changes'));
  });
  await check('Copy Quick Prompt equals the on-screen Quick Investigation',async()=>{
    const quickButton=page.locator('#roadmap-alert-list [data-quick-kind="roadmap"]').first();
    assert.equal(await quickButton.innerText(),'Copy Quick Prompt');
    await quickButton.click();
    const pasted=await page.evaluate(()=>navigator.clipboard.readText());
    assert(pasted.includes('QUICK INVESTIGATION'));
    assert(pasted.includes('QA Name Approval'));
    assert(pasted.includes('STOP for explicit user approval'));
    assert(!pasted.includes('PRODUCT-LEVEL ROADMAP REVIEW'));
    await page.locator('#roadmap-alert-list [data-review-brief-id]').first().click();
    assert.equal(await page.locator('#review-brief-text').inputValue(),pasted);
    await page.locator('#review-brief-close').click();
    const fullButton=page.locator('#roadmap-alert-list [data-claude-kind="roadmap"]').first();
    assert.match(await fullButton.getAttribute('aria-label'),/Copy full investigation prompt/);
    await fullButton.click();
    const full=await page.evaluate(()=>navigator.clipboard.readText());
    assert(full.includes('OUTPUT CONTRACT'));
    assert(full.length>pasted.length);
  });
  await check('On-screen Review Brief supports Quick, Full, copy and keyboard close',async()=>{
    await page.locator('#roadmap-alert-list [data-review-brief-id]').first().click();
    const dialog=page.locator('#review-brief-dialog');
    assert.equal(await dialog.isVisible(),true);
    assert.equal(await page.locator('#review-brief-quick').getAttribute('aria-pressed'),'true');
    const quick=await page.locator('#review-brief-text').inputValue();
    assert(quick.includes('QUICK INVESTIGATION'));
    assert(quick.includes('QA Name Approval'));
    assert(quick.includes('STOP for explicit user approval'));
    assert(quick.includes('Dashboard flags'));
    await page.locator('#review-brief-copy').click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),quick);
    await page.locator('#review-brief-full').click();
    assert.equal(await page.locator('#review-brief-full').getAttribute('aria-pressed'),'true');
    const full=await page.locator('#review-brief-text').inputValue();
    assert(full.includes('OUTPUT CONTRACT'));
    assert(full.includes('QA First Product'));
    assert(full.length>quick.length);
    await page.keyboard.press('Escape');
    assert.equal(await dialog.isVisible(),false);
    assert.equal(await page.locator('#roadmap-alert-list [data-review-brief-id]').first().evaluate(e=>e===document.activeElement),true);
  });
  await check('Simplified focus defaults to automatic next priority and puts controls in Settings or Advanced',async()=>{
    await page.locator('[data-workspace="overview"]').first().click();
    const advanced=page.locator('#focus-advanced-filters');
    assert.equal(await advanced.getAttribute('open'),null,
      'The three daily filters should start collapsed');
    assert.equal(await page.locator('#focus-queue-filter').isVisible(),false);
    assert.match(await page.locator('#focus-title').innerText(),/Next priority to review/);
    assert.match(await page.locator('#focus-priority-caption').innerText(),/Current eligible|Daily Operations Brief/);
    assert.equal(await page.locator('#action-person').isVisible(),false,
      'ClickUp identity should not be another daily task control');
    await page.locator('#board-settings summary').click();
    assert.equal(await page.locator('#action-person').isVisible(),true);
    assert.match(await page.locator('#board-settings').innerText(),/My ClickUp account/);
    assert.match(await page.locator('#board-settings').innerText(),/not to assign tasks in ClickUp/);
    assert.equal(await page.locator('#action-person').inputValue(),'');
    await page.locator('#board-settings summary').click();
    await advanced.locator('summary').click();
    assert.equal(await page.locator('#focus-queue-filter').isVisible(),true);
    assert.match(await page.locator('#focus-filter-status').innerText(),/Needs my review/);
    assert.match(await page.locator('#focus-filter-status').innerText(),/All five/);
    assert.equal(await page.locator('#focus-queue-filter option[value="coverage"]').count(),1);
    await page.locator('#focus-queue-filter').selectOption('coverage');
    assert.match(await page.locator('#focus-filter-status').innerText(),/Evidence gaps/);
    await page.locator('#focus-queue-filter').selectOption('ready');
    assert.equal((await page.locator('#focus-section').innerText()).includes('My ClickUp assignee'),false);
  });
  await check('Overview Review Brief works for grouped or individual Roadmap tasks',async()=>{
    await page.locator('[data-workspace="overview"]').first().click();
    await page.locator('#focus-queue-filter').selectOption('all');
    await page.locator('#focus-workspace-filter').selectOption('roadmap');
    const group=page.locator('#focus-card [data-review-brief-product-id]');
    const individual=page.locator('#focus-card [data-review-brief-id]');
    assert((await group.count())+(await individual.count())>=1,
      'The current Focus item must expose an on-screen Review Brief');
    if(await group.count()){
      const copyQuick=page.locator('#focus-card [data-quick-product-id]');
      const copyFull=page.locator('#focus-card [data-claude-product-id]');
      assert.equal(await copyQuick.count(),1);
      assert.equal(await copyFull.count(),1);
      assert.equal(await copyFull.innerText(),'Copy Full Product Prompt');
      await copyQuick.click();
      const copiedQuick=await page.evaluate(()=>navigator.clipboard.readText());
      await group.click();
      const quick=await page.locator('#review-brief-text').inputValue();
      assert.equal(quick,copiedQuick);
      assert(quick.includes('Parent product:'));
      assert(quick.includes('Snapshot child task index'));
      assert(quick.includes('PARTIAL/UNVERIFIED'));
      await page.locator('#review-brief-full').click();
      const full=await page.locator('#review-brief-text').inputValue();
      assert(full.includes('PRODUCT-LEVEL ROADMAP REVIEW'));
      assert(full.includes('FOR EVERY DRAFT'));
      await page.locator('#review-brief-close').click();
      await copyFull.click();
      assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),full);
      await group.click();
    }else{
      const copyQuick=page.locator('#focus-card [data-quick-id]');
      assert.equal(await copyQuick.count(),1);
      await copyQuick.click();
      const pastedQuick=await page.evaluate(()=>navigator.clipboard.readText());
      await individual.first().click();
      const quick=await page.locator('#review-brief-text').inputValue();
      assert.equal(quick,pastedQuick);
      assert(quick.includes('Product Roadmap'));
      assert(quick.includes('QA Name Approval'));
      await page.locator('#review-brief-full').click();
      assert((await page.locator('#review-brief-text').inputValue()).includes('OUTPUT CONTRACT'));
    }
    await page.locator('#review-brief-close').click();
    assert.equal(await page.locator('#review-brief-dialog').isVisible(),false);
  });
  await check('Overview Focus filter can isolate roadmap alerts',async()=>{
    await page.locator('[data-workspace="overview"]').first().click();
    await page.locator('#focus-queue-filter').selectOption('all');
    await page.locator('#focus-workspace-filter').selectOption('roadmap');
    assert.match(await page.locator('#focus-card').innerText(),/QA Name Approval/);
    // Two operational roadmap alerts, plus the always-last improvement.
    assert.match(await page.locator('#focus-position').innerText(),/1 of 3/);
    await page.locator('#focus-next').click();
    assert.match(await page.locator('#focus-card').innerText(),/QA Future SKU/);
  });
  await check('User-confirmed evidence journal is explicit and smart follow-ups avoid repeat requests',async()=>{
    await page.locator('[data-workspace="overview"]').first().click();
    await page.locator('#focus-queue-filter').selectOption('all');
    await page.locator('#focus-workspace-filter').selectOption('roadmap');
    const button=page.locator('#focus-card [data-activity-kind="roadmap"]').first();
    assert.equal(await button.count(),1);
    await button.click();
    assert.equal(await page.locator('#activity-dialog').isVisible(),true);
    assert.match(await page.locator('#activity-status').innerText(),/not independently verified/i);
    await page.locator('#activity-type').selectOption('request-assigned');
    await page.locator('#activity-recipient').fill('Vicky');
    // No confirmation: native form validity must prevent any cloud write.
    const pre=await page.evaluate(()=>window.__qaCalls.filter(x=>x[0]==='createActivityEvent').length);
    await page.locator('#activity-save').click();
    assert.equal(await page.evaluate(()=>window.__qaCalls.filter(x=>x[0]==='createActivityEvent').length),pre);
    await page.locator('#activity-confirm').check();
    await page.locator('#activity-save').click();
    await page.waitForFunction(()=>window.__qaCalls.some(x=>x[0]==='createActivityEvent'));
    const posted=await page.evaluate(()=>window.__qaCalls.find(x=>x[0]==='createActivityEvent')[1]);
    assert.equal(posted.eventType,'request-assigned');
    assert.equal(posted.recipient,'Vicky');
    assert.match(posted.sourceUrl,/^https:\/\/app\.clickup\.com\/t\//);
    const recorded=await page.evaluate(()=>Object.entries(window.__qaActivity)
      .map(([id,data])=>({id,key:data.taskKey,type:data.eventType,url:data.sourceUrl,time:data.recordedAt})));
    assert.equal(recorded.length,1);
    assert.equal(recorded[0].type,'request-assigned');
    // The subscriber refresh may finish just after the fake write is recorded.
    try {
      await page.waitForFunction(()=>document.querySelector('#activity-history')?.textContent
        .includes('Assigned Comment verified in ClickUp'),null,{timeout:3500});
    }catch(error){
      const details=await page.evaluate(()=>({
        activity:window.__qaActivity,
        hasCallback:typeof window.__qaPersonal,
        normalized:window.NFActivityLog.sanitize(window.__qaActivity),
        status:document.getElementById('activity-status')?.textContent,
        history:document.getElementById('activity-history')?.textContent,
        title:document.getElementById('activity-title')?.textContent
      }));
      console.error('JOURNAL QA DIAGNOSTICS (synthetic only): '+JSON.stringify(details));
      await page.locator('#activity-close').click();
      throw error;
    }
    await page.locator('#activity-close').click();
    assert.equal(await page.locator('#activity-dialog').isVisible(),false);
    await page.locator('#followup-fab').click();
    assert.equal(await page.locator('#followup-panel').isVisible(),true);
    const items=page.locator('#followup-items .followup-item');
    if(await items.count()!==2){
      const diag=await page.evaluate(()=>({
        snapshotIndex:window.__qaBoard.followup_index,
        sourcePeople:window.NFTeamFollowups.people(window.__qaBoard),
        rawPending:window.NFTeamFollowups.pendingPeople(window.__qaBoard,null,()=>false)
          .map(x=>({person:x.person,eligible:x.result.eligible,ids:x.result.items.map(y=>y.order.task_id)})),
        selected:document.querySelector('#followup-status')?.textContent,
        chips:document.querySelector('#followup-people')?.textContent,
        list:document.querySelector('#followup-items')?.textContent,
        activity:window.NFActivityLog.sanitize(window.__qaActivity)
      }));
      console.error('SMART FOLLOWUP QA DIAGNOSTICS (synthetic only): '+JSON.stringify(diag));
    }
    assert.equal(await items.count(),2);
    assert.match(await items.filter({hasText:'QA Name Approval'}).innerText(),/Verify before sending/);
    assert.match(await items.filter({hasText:'QA Custom Waiting'}).innerText(),/Check-in candidate/);
    assert.match(await page.locator('#followup-copy').innerText(),/Preview & copy 2/);
    const priorCalls=await page.evaluate(()=>window.__qaCalls.length);
    await page.locator('#followup-copy').click();
    assert.equal(await page.locator('#followup-composer-dialog').isVisible(),true);
    assert.equal(await page.locator('#followup-composer-items input:checked').count(),2);
    let draft=await page.locator('#followup-composer-text').inputValue();
    assert(draft.includes('QA Custom Waiting'));
    assert(draft.includes('QA Name Approval'));
    assert(draft.includes('Product Roadmap — QA First Product'));
    assert.equal((draft.match(/https:\/\/app\.clickup\.com\/t\//g)||[]).length,2);
    assert.match(await page.locator('#followup-composer-selected-count').innerText(),/2 of 2 selected · 1 need verification/);
    assert.match(await page.locator('#followup-composer-items').innerText(),/Verify before sending/);
    await page.locator('#followup-composer-select-candidates').click();
    assert.equal(await page.locator('#followup-composer-items input:checked').count(),1);
    draft=await page.locator('#followup-composer-text').inputValue();
    assert(draft.includes('QA Custom Waiting'));
    assert(!draft.includes('QA Name Approval'));
    await page.locator('#followup-composer-copy').click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),draft);
    await page.locator('#followup-composer-select-none').click();
    assert.equal(await page.locator('#followup-composer-copy').isDisabled(),true);
    await page.locator('#followup-composer-select-all').click();
    draft=await page.locator('#followup-composer-text').inputValue();
    assert(draft.includes('QA Name Approval'));
    const edited=draft.replace('Hope you are doing well.','Following up on our tasks.');
    await page.locator('#followup-composer-text').fill(edited);
    await page.locator('#followup-composer-copy').click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),edited);
    // A changed selection cannot silently copy stale edited text.
    await page.locator('#followup-composer-items input').first().uncheck();
    assert.equal(await page.locator('#followup-composer-copy').isDisabled(),true);
    assert.match(await page.locator('#followup-composer-hint').innerText(),/Regenerate/);
    await page.locator('#followup-composer-regenerate').click();
    assert.equal(await page.locator('#followup-composer-copy').isEnabled(),true);
    assert.equal((await page.locator('#followup-composer-text').inputValue()).includes('Following up on our tasks.'),false);
    await page.locator('#followup-composer-close').click();
    assert.equal(await page.locator('#followup-composer-dialog').isVisible(),false);
    const afterCalls=await page.evaluate(()=>window.__qaCalls.length);
    assert.equal(afterCalls,priorCalls,'Copying and selecting must never write private cloud or ClickUp');
    if(await page.locator('#followup-panel').isVisible())await page.locator('#followup-fab').click();
  });
  await check('Zero-entry follow-ups auto-rank teammates, copy safe candidates and remove resolved tasks after sync',async()=>{
    try{
    const initial=await page.evaluate(()=>window.__qaCalls.length);
    const card=page.locator('#followup-auto-list .followup-auto-card').first();
    assert.equal(await card.count(),1,'The synthetic Vicky tasks should be grouped into one person');
    assert.match(await card.innerText(),/Vicky/);
    assert.match(await card.innerText(),/1 possible new check-in/);
    assert((await card.innerText()).includes('1 waiting / scheduled'));
    assert.match(await page.locator('#followup-auto-summary').innerText(),/1 possible new check-in/);
    await card.locator('button[data-followup-fast-copy]').click();
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-followup-fast-copy]')].some(
      button=>button.textContent.includes('Copied')),null,{timeout:3500});
    const copied=await page.evaluate(()=>navigator.clipboard.readText());
    assert.match(copied,/QA Custom Waiting/);
    assert(!copied.includes('QA Name Approval'),'Recorded assigned request must not be recopy-default');
    assert.equal((copied.match(/https:\/\/app\.clickup\.com\/t\//g)||[]).length,1);
    assert.equal(await page.evaluate(()=>window.__qaCalls.length),initial,
      'One-click prep and copy must not write cloud records or send messages');
    await card.locator('button[data-followup-fast-review]').click();
    assert.equal(await page.locator('#followup-composer-dialog').isVisible(),true);
    const allText=await page.locator('#followup-composer-text').inputValue();
    assert.match(allText,/QA Name Approval/);
    assert.match(allText,/QA Custom Waiting/);
    assert.equal((allText.match(/https:\/\/app\.clickup\.com\/t\//g)||[]).length,2);
    await page.locator('#followup-composer-close').click();
    // Simulate a later read-only sync clearing Waiting On for one task.
      await page.evaluate(()=>{
        window.__qaOriginalWaiting=structuredClone(window.__qaBoard.followup_index.items);
        window.__qaBoard.followup_index.items=window.__qaBoard.followup_index.items.filter(
          task=>task.task_id!=='qa-custom-amber');
      });
      await page.locator('#sync-btn').click();
      await page.waitForFunction(()=>document.querySelector('#followup-auto-list')?.textContent
        .includes('No new contact suggested'),null,{timeout:5000});
      assert.equal(await page.locator('#followup-auto-list [data-followup-fast-copy]').count(),0);
      assert(! (await page.locator('#followup-auto-list').innerText()).includes('QA Custom Waiting'));
      await page.evaluate(()=>document.getElementById('followup-panel').showPopover());
      assert.equal(await page.locator('#followup-items .followup-item').count(),1,
        'A sync clearing Waiting On must remove the task without manual records');
      await page.evaluate(()=>document.getElementById('followup-panel').hidePopover());
      // A partial source is not silently presented as an all-clear.
      await page.evaluate(()=>{
        window.__qaBoard.followup_index.items=structuredClone(window.__qaOriginalWaiting);
        window.__qaBoard.followup_index.scanned_sources=4;
      });
      await page.locator('#sync-btn').click();
      await page.waitForFunction(()=>document.querySelector('#followup-auto-source')?.textContent
        .includes('Partial coverage'),null,{timeout:5000});
      assert.match(await page.locator('#followup-auto-source').innerText(),/4 of 5 workstreams scanned/);
    }finally{
      await page.evaluate(()=>{
        for(const id of ['followup-composer-dialog','followup-tracker-dialog']){
          const dlg=document.getElementById(id);if(dlg?.open)dlg.close();
        }
        const pop=document.getElementById('followup-panel');
        if(pop?.matches(':popover-open'))pop.hidePopover();
        if(window.__qaOriginalWaiting)
          window.__qaBoard.followup_index.items=window.__qaOriginalWaiting;
        window.__qaBoard.followup_index.scanned_sources=5;
      });
      await page.locator('#sync-btn').click();
      await page.waitForFunction(()=>document.querySelector('#followup-auto-source')?.textContent
        .includes('All five workstreams scanned'),null,{timeout:5000});
    }
  });
  await check('Smart changes show verified sync differences and quietly collapse unchanged follow-ups',async()=>{
    const saveCalls=()=>page.evaluate(()=>window.__qaCalls.filter(
      c=>['saveAction','saveReview','savePreferences','createActivityEvent','createActivityEvents'].includes(c[0])).length);
    const initial=await saveCalls();
    assert.match(await page.locator('#smart-changes-summary').innerText(),
      /No reliable change comparison available/);
    try{
      await page.evaluate(()=>{
        const end=new Date().toISOString(),start=new Date(Date.now()-30*60000).toISOString();
        window.__qaBoard.change_brief={
          version:1,source:'successive-readonly-syncs',status:'ready',
          before:start,after:end,note:'Both sources observed',
          counts:{new:0,new_waiting:0,updated:0,handoff:0,cleared:0,unchanged:14,monitored:14},
          omitted:0,events:[]
        };
      });
      await page.locator('#sync-btn').click();
      await page.waitForFunction(()=>document.querySelector('#smart-changes-quiet')?.textContent
        .includes('14 unchanged monitored'));
      assert.match(await page.locator('#smart-changes-summary').innerText(),
        /No important changes/);
      assert.equal(await page.locator('#followup-auto-list > .followup-auto-card').count(),0,
        'Unchanged teammates are quiet in the main daily brief');
      assert.equal(await page.locator('#followup-auto-unchanged').count(),1);
      assert.match(await page.locator('#followup-auto-unchanged summary').innerText(),
        /1 familiar teammate group/);
      await page.locator('#followup-auto-unchanged summary').click();
      assert.match(await page.locator('#followup-auto-unchanged').innerText(),/Vicky/);
      assert.match(await page.locator('#followup-auto-unchanged').innerText(),/Copy 1 suggested task/);
      // A useful task change resurfaces the teammate automatically.
      await page.evaluate(()=>{
        const b=window.__qaBoard.change_brief;
        b.counts={new:1,new_waiting:1,updated:1,handoff:0,cleared:1,
          unchanged:11,monitored:14};
        b.events=[
          {kind:'new-waiting',key:'custom:qa-custom-amber',workstream:'custom',
            label:'Custom Orders',task_id:'qa-custom-amber',name:'QA Custom Waiting',
            url:'https://app.clickup.com/t/qa-custom-amber',health:'amber',waiting_on:'Vicky'},
          {kind:'updated',key:'roadmap:qa-roadmap-q1',workstream:'roadmap',
            label:'Product Roadmap',task_id:'qa-roadmap-q1',name:'QA Name Approval',
            url:'https://app.clickup.com/t/qa-roadmap-q1',health:'amber',waiting_on:'Vicky',
            fields:[{field:'d',label:'Due date',from:'2027-01-10',to:'2027-01-14'}]},
          {kind:'cleared-waiting',key:'guild:qa-removed',workstream:'guild',
            label:'The Guild',task_id:'qa-removed',name:'QA Removed Handoff',
            url:'https://app.clickup.com/t/qa-removed',health:'amber',
            waiting_on:'',from:'Emily',missing:true}
        ];
      });
      await page.locator('#sync-btn').click();
      await page.waitForFunction(()=>document.querySelector('#smart-changes-summary')?.textContent
        .includes('1 newly surfaced'));
      assert.match(await page.locator('#smart-changes-summary').innerText(),/1 important changes/);
      assert.match(await page.locator('#smart-changes-summary').innerText(),/1 no longer Waiting On/);
      assert.equal(await page.locator('#smart-changes-columns .smart-changes-lane').count(),3);
      assert.match(await page.locator('#smart-changes-columns').innerText(),/Due date: 2027-01-10 → 2027-01-14/);
      assert.match(await page.locator('#smart-changes-columns').innerText(),/not proof of completion/);
      assert.equal(await page.locator('#followup-auto-list > .followup-auto-card').count(),1,
        'New handoff resurface the correct teammate without any user log');
      assert.equal(await page.locator('#followup-auto-unchanged').count(),0);
      // Incomplete source coverage cannot be misrepresented as resolved or quiet.
      await page.evaluate(()=>{
        window.__qaBoard.change_brief={
          version:1,source:'successive-readonly-syncs',status:'unavailable',
          before:'',after:new Date().toISOString(),counts:null,events:[],
          note:'Incomplete or unverified ClickUp source coverage'};
      });
      await page.locator('#sync-btn').click();
      await page.waitForFunction(()=>document.querySelector('#smart-changes-summary')?.textContent
        .includes('No reliable change comparison'));
      assert.match(await page.locator('#smart-changes-coverage').innerText(),
        /Incomplete or unverified/);
      assert.equal(await page.locator('#followup-auto-list > .followup-auto-card').count(),1);
      assert.equal(await saveCalls(),initial,'Change cards must never create private journal or ClickUp writes');
    }finally{
      await page.evaluate(()=>{delete window.__qaBoard.change_brief;});
      await page.locator('#sync-btn').click();
      await page.waitForFunction(()=>document.querySelector('#smart-changes-summary')?.textContent
        .includes('No reliable change comparison'));
    }
  });
  await check('Daily brief auto-prioritizes new exceptions, preserves copy safety and optional alert consent',async()=>{
    const before=await page.evaluate(()=>window.__qaCalls.filter(x=>
      ['savePreferences','saveReview','saveAction','createActivityEvent','createActivityEvents'].includes(x[0])).length);
    assert.match(await page.locator('#daily-brief-summary').innerText(),
      /No verified new exceptions yet/);
    assert((await page.locator('#daily-brief-priorities .daily-brief-item').count())<=3);
    const initialAlert=await page.locator('#daily-brief-alert-status').innerText();
    assert.match(initialAlert,/Optional|Browser/);
    try{
      await page.evaluate(()=>{
        const end=window.__qaBoard.meta.last_sync;
        const before=new Date(Date.parse(end)-30*60000).toISOString();
        window.__qaBoard.change_brief={
          version:1,source:'successive-readonly-syncs',status:'ready',
          before,after:end,note:'Both complete sources observed',
          counts:{new:1,new_waiting:1,updated:1,handoff:0,cleared:1,
            unchanged:10,monitored:14},omitted:0,events:[
            {kind:'new-waiting',key:'custom:qa-custom-amber',workstream:'custom',
              label:'Custom Orders',task_id:'qa-custom-amber',name:'QA Custom Waiting',
              url:'https://app.clickup.com/t/qa-custom-amber',
              health:'amber',waiting_on:'Vicky'},
            {kind:'updated',key:'roadmap:qa-roadmap-q1',workstream:'roadmap',
              label:'Product Roadmap',task_id:'qa-roadmap-q1',name:'QA Name Approval',
              url:'https://app.clickup.com/t/qa-roadmap-q1',health:'amber',waiting_on:'Vicky',
              fields:[{field:'d',label:'Due date',from:'2027-01-10',to:'2027-01-14'}]},
            {kind:'cleared-waiting',key:'guild:qa-removed',workstream:'guild',
              label:'The Guild',task_id:'qa-removed',name:'QA Removed Handoff',
              url:'https://app.clickup.com/t/qa-removed',health:'amber',
              waiting_on:'',from:'Emily',missing:true}
          ]
        };
      });
      await page.locator('#sync-btn').click();
      await page.waitForFunction(()=>document.querySelector('#daily-brief-summary')?.textContent
        .includes('2 items may need attention'));
      assert.match(await page.locator('#daily-brief-counters').innerText(),/2 ClickUp changes/);
      assert.match(await page.locator('#daily-brief-counters').innerText(),/1 no longer Waiting On/);
      assert.equal(await page.locator('#daily-brief-priorities .daily-brief-item').count(),3);
      assert.match(await page.locator('#daily-brief-priorities').innerText(),/QA Custom Waiting/);
      assert.match(await page.locator('#daily-brief-priorities').innerText(),/QA Name Approval/);
      const ready=page.locator('#daily-brief-priorities button[data-daily-copy="Vicky"]');
      assert.equal(await ready.count(),1);
      await ready.click();
      const text=await page.evaluate(()=>navigator.clipboard.readText());
      assert.match(text,/QA Custom Waiting/);
      assert(!text.includes('QA Name Approval'),
        'An existing assigned request must not automatically enter the new outreach draft');
      assert.equal((text.match(/https:\/\/app\.clickup\.com\/t\//g)||[]).length,1);
      assert.equal(await page.evaluate(()=>window.__qaCalls.filter(x=>
        ['savePreferences','saveReview','saveAction','createActivityEvent','createActivityEvents'].includes(x[0])).length),
        before,'Draft copy creates no private cloud write or message');
      assert.equal(await page.locator('#daily-brief-alerts-disable').isVisible(),false);
      const enable=page.locator('#daily-brief-alerts-enable');
      if(await enable.isVisible()){
        await enable.click();
        assert.match(await page.locator('#daily-brief-alert-status').innerText(),/Enabled/);
        assert.equal(await page.locator('#daily-brief-alerts-disable').isVisible(),true);
        await page.locator('#daily-brief-alerts-disable').click();
        assert.equal(await page.locator('#daily-brief-alerts-disable').isVisible(),false);
      }
      await page.evaluate(()=>{window.__qaBoard.meta.stale=true;});
      await page.locator('#sync-btn').click();
      await page.waitForFunction(()=>document.querySelector('#daily-brief-summary')?.textContent
        .includes('stale'));
      assert.equal(await page.locator('#daily-brief-priorities .daily-brief-item').count(),0);
    } finally{
      await page.evaluate(()=>{
        delete window.__qaBoard.change_brief;
        delete window.__qaBoard.meta.stale;
      });
      await page.locator('#sync-btn').click();
      await page.waitForFunction(()=>document.querySelector('#daily-brief-summary')?.textContent
        .includes('No verified new exceptions yet'));
    }
  });
  await check('Manual Google Chat history tracks verified send, due check-back, reply and duplicate warning',async()=>{
    try{
    await page.evaluate(()=>{const p=document.getElementById('followup-panel');if(!p.matches(':popover-open'))p.showPopover();});
    assert.equal(await page.locator('#followup-panel').isVisible(),true);
    await page.locator('#followup-copy').click();
    assert.equal(await page.locator('#followup-composer-record').isDisabled(),true,
      'Copying has not happened; no contact can be recorded from this preview');
    await page.locator('#followup-composer-select-candidates').click();
    const cloudBefore=await page.evaluate(()=>window.__qaCalls.filter(c=>c[0]==='createActivityEvents').length);
    await page.locator('#followup-composer-copy').click();
    await page.waitForFunction(()=>document.querySelector('#followup-composer-record')?.disabled===false,null,{timeout:3500});
    assert.equal(await page.locator('#followup-composer-record').isEnabled(),true);
    assert.equal(await page.evaluate(()=>window.__qaCalls.filter(c=>c[0]==='createActivityEvents').length),cloudBefore,
      'Copying must not create an evidence record');
    await page.locator('#followup-composer-record').click();
    assert.equal(await page.locator('#followup-tracker-dialog').isVisible(),true);
    assert.equal(await page.locator('#followup-tracker-items input:checked').count(),1);
    assert.equal(await page.locator('#followup-tracker-save').isDisabled(),true);
    const min=await page.locator('#followup-tracker-date').getAttribute('min');
    const next=new Date(Date.parse(min+'T00:00:00Z')+86400000).toISOString().slice(0,10);
    await page.locator('#followup-tracker-date').fill(next);
    await page.locator('#followup-tracker-confirm').check();
    assert.equal(await page.locator('#followup-tracker-save').isEnabled(),true);
    // A failed server write must not fake evidence or mark contact as recorded.
    await page.evaluate(()=>{window.__qaBatchFail=true});
    await page.locator('#followup-tracker-save').click();
    assert.match(await page.locator('#followup-tracker-status').innerText(),/could not be confirmed/);
    assert.equal(await page.locator('#followup-tracker-history-count').innerText(),'0');
    await page.evaluate(()=>{window.__qaBatchFail=false});
    await page.locator('#followup-tracker-save').click();
    await page.waitForFunction(()=>document.querySelector('#followup-tracker-history-count')?.textContent==='1');
    let records=await page.evaluate(()=>window.__qaCalls.filter(c=>c[0]==='createActivityEvents'));
    assert.equal(records.length,cloudBefore+2,'A failed attempt and a confirmed send are explicit separate actions');
    assert.equal(records.at(-1)[1].length,1);
    assert.equal(records.at(-1)[1][0].eventType,'chat-sent');
    assert.equal(records.at(-1)[1][0].recipient,'Vicky');
    assert.equal(records.at(-1)[1][0].reviewOn,next);
    assert.match(await page.locator('#followup-tracker-status').innerText(),/Saved 1 user-confirmed send record/);
    // Recontact prevention: another send now needs a distinct duplicate-warning acknowledgement.
    await page.locator('#followup-tracker-items input[value="custom:qa-custom-amber"]').check();
    await page.locator('#followup-tracker-confirm').check();
    assert.equal(await page.locator('#followup-tracker-duplicate-row').isVisible(),true);
    assert.equal(await page.locator('#followup-tracker-save').isDisabled(),true);
    await page.locator('#followup-tracker-duplicate').check();
    assert.equal(await page.locator('#followup-tracker-save').isEnabled(),true);
    // Do not save the duplicate; manually schedule a new check-back instead.
    await page.locator('#followup-tracker-type').selectOption('chat-checkback-scheduled');
    await page.locator('#followup-tracker-date').fill(min);
    await page.locator('#followup-tracker-confirm').check();
    await page.locator('#followup-tracker-save').click();
    await page.waitForFunction(()=>document.querySelector('#followup-tracker-history-count')?.textContent==='2');
    const due=await page.locator('#followup-tracker-items').innerText();
    assert.match(due,/check-back due/);
    // Reply is manually verified, and never automatically completes the ClickUp task.
    await page.locator('#followup-tracker-type').selectOption('chat-reply-observed');
    await page.locator('#followup-tracker-items input[value="custom:qa-custom-amber"]').check();
    await page.locator('#followup-tracker-confirm').check();
    await page.locator('#followup-tracker-save').click();
    await page.waitForFunction(()=>document.querySelector('#followup-tracker-history-count')?.textContent==='3');
    assert.match(await page.locator('#followup-tracker-items').innerText(),/reply recorded/);
    const types=await page.evaluate(()=>Object.values(window.__qaActivity)
      .filter(e=>e.taskKey==='custom:qa-custom-amber').map(e=>e.eventType));
    assert.deepEqual(types.sort(),['chat-checkback-scheduled','chat-reply-observed','chat-sent']);
    const calls=await page.evaluate(()=>window.__qaCalls.filter(c=>c[0]==='createActivityEvents'));
    assert.equal(calls.length,cloudBefore+4);
    await page.locator('#followup-tracker-close').click();
    if(!(await page.locator('#followup-panel').isVisible()))await page.locator('#followup-fab').click();
    assert.match(await page.locator('#followup-contact-summary').innerText(),/1\/2 contacted/);
    assert.match(await page.locator('#followup-contact-summary').innerText(),/1 replies/);
    const status=await page.locator('#followup-items .followup-item').filter({hasText:'QA Custom Waiting'}).innerText();
    assert.match(status,/Google Chat reply recorded/);
    if(await page.locator('#followup-panel').isVisible())await page.locator('#followup-fab').click();
    } finally {
      await page.evaluate(()=>{
        for(const id of ['followup-tracker-dialog','followup-composer-dialog']){
          const d=document.getElementById(id);if(d?.open)d.close();
        }
        const p=document.getElementById('followup-panel');
        if(p?.matches(':popover-open'))p.hidePopover();
      });
    }
  });
  await check('Action owner selection saves only private preferences',async()=>{
    await page.locator('#board-settings summary').click();
    await page.locator('#action-person').selectOption('123');
    await page.waitForTimeout(150);
    const calls=await page.evaluate(()=>window.__qaCalls);
    assert(calls.some(c=>c[0]==='savePreferences'&&c[1].clickUpUserId==='123'));
    assert.match(await page.locator('#action-person-status').innerText(),/QA Owner/);
    await page.locator('#board-settings summary').click();
  });
  await check('Action queue prefers Q1 amber ahead of Q2 red despite severity',async()=>{
    await page.locator('#overview-actions-details summary').click();
    if(await page.locator('#action-toggle-mine').isVisible())
      await page.locator('#action-toggle-mine').click();
    const list=await page.locator('#action-list-mine').innerText();
    const near=list.indexOf('QA Name Approval'),later=list.indexOf('QA Future SKU');
    assert(near>=0&&later>=0,'Both roadmap actions must be visible');
    assert(near<later,'Q1 must precede Q2 in My next move');
  });
  await check('Guild and Custom Orders retain Today / On-track / History',async()=>{
    await page.locator('[data-workspace="guild"]').first().click();
    assert.equal((await page.locator('#guild-count-active').innerText()).trim(),'2');
    await page.locator('[data-guild-tab="ontrack"]').click();
    assert.match(await page.locator('#guild-ontrack-orders').innerText(),/QA Guild Green/);
    await page.locator('[data-workspace="custom"]').first().click();
    await page.locator('[data-custom-tab="history"]').click();
    assert.equal(await page.locator('#history-kpis').isVisible(),true);
    await page.locator('[data-custom-tab="ontrack"]').click();
    assert.match(await page.locator('#ontrack-orders').innerText(),/QA Custom Green/);
    await page.locator('[data-custom-tab="today"]').click();
    assert.match(await page.locator('#all-orders').innerText(),/QA Custom Red/);
  });
  await check('Improvement Initiatives and Ad Hoc views render independently',async()=>{
    await page.locator('[data-workspace="improvements"]').first().click();
    assert.match(await page.locator('#improvements-orders').innerText(),/QA Improvement Alert/);
    await page.locator('[data-workspace="adhoc"]').first().click();
    assert.match(await page.locator('#adhoc-orders').innerText(),/QA Ad Hoc Alert/);
    await page.locator('[data-adhoc-tab="ontrack"]').click();
    assert.match(await page.locator('#adhoc-ontrack-orders').innerText(),/QA Ad Hoc Green/);
  });
  await check('Verified daily changes select next focus automatically and user navigation remains stable',async()=>{
    const {ctx:isolated,p:ip,errors:isolatedErrors}=await syntheticContext({width:390,height:844});
    try{
      assert.equal(await ip.locator('#focus-advanced-filters').getAttribute('open'),null);
      await ip.evaluate(()=>{
        const current=window.__qaBoard,end=current.meta.last_sync;
        current.change_brief={
          version:1,source:'successive-readonly-syncs',status:'ready',
          before:new Date(Date.parse(end)-30*60000).toISOString(),after:end,
          note:'Verified ClickUp comparison',omitted:0,
          counts:{new:1,new_waiting:1,updated:0,handoff:0,cleared:0,
            unchanged:12,monitored:13},
          events:[{kind:'new-waiting',key:'custom:qa-custom-amber',
            workstream:'custom',label:'Custom Orders',task_id:'qa-custom-amber',
            name:'QA Custom Waiting',url:'https://app.clickup.com/t/qa-custom-amber',
            health:'amber',waiting_on:'Vicky'}]
        };
      });
      await ip.locator('#sync-btn').click();
      await ip.waitForFunction(()=>document.querySelector('#focus-card')?.textContent
        .includes('QA Custom Waiting'),null,{timeout:7000});
      assert.match(await ip.locator('#focus-priority-caption').innerText(),
        /Suggested by your Daily Operations Brief/);
      const top=await ip.locator('#focus-card').innerText();
      await ip.locator('#focus-next').click();
      const pinned=await ip.locator('#focus-card').innerText();
      assert.notEqual(top,pinned);
      await ip.locator('#sync-btn').click();
      await ip.waitForFunction(()=>!document.querySelector('#sync-btn')?.disabled);
      assert.equal(await ip.locator('#focus-card').innerText(),pinned,
        'Explicit Next should stay selected across a benign refresh');
      await ip.locator('#board-settings summary').click();
      const bounds=await ip.evaluate(()=>{
        const rect=document.querySelector('.header-tools-panel').getBoundingClientRect();
        return{left:rect.left,right:rect.right,w:document.documentElement.clientWidth};
      });
      assert(bounds.left>=-1&&bounds.right<=bounds.w+1,
        'Settings must remain within the phone viewport');
      assert.deepEqual(isolatedErrors,[]);
    }finally{await isolated.close();}
  });
  await check('Evergreen Focus initiative is last, never a red/amber penalty, and advances on handoff',async()=>{
    const {ctx:isolated,p:ip,errors:isolatedErrors}=await syntheticContext({width:411,height:814});
    ip.on('dialog',dialog=>dialog.accept());
    try{
      await ip.locator('[data-workspace="overview"]').first().click();
      // An unrelated narrow filter cannot accidentally make the entire action
      // queue empty while a non-waiting improvement still exists.
      await ip.locator('#focus-advanced-filters summary').click();
      await ip.locator('#focus-health-filter').selectOption('red');
      await ip.locator('#focus-workspace-filter').selectOption('guild');
      await ip.locator('#focus-card .focus-initiative-card').waitFor();
      assert.match(await ip.locator('#focus-card').innerText(),/QA Improvement Alert/);
      assert.match(await ip.locator('#focus-card').innerText(),/IMPROVEMENT · NOT AN ALERT/);
      assert.match(await ip.locator('#focus-card').innerText(),/Source health: red/);
      const red=await ip.locator('#overview-count-red').innerText();
      await ip.locator('#focus-card [data-initiative-action="defer"]').click();
      await ip.waitForFunction(()=>document.querySelector('#focus-card .focus-task-title')?.textContent.includes('QA Queued Improvement'));
      assert.equal((await ip.locator('#improvements-count-amber').innerText()).trim(),'1');
      assert.equal(await ip.locator('#overview-count-red').innerText(),red);
      await ip.locator('#focus-card [data-initiative-action="start"]').click();
      await ip.locator('#focus-card .initiative-active-note').waitFor();
      assert.equal((await ip.locator('#improvements-count-red').innerText()).trim(),'1');
      await ip.locator('#focus-card [data-initiative-action="pause"]').click();
      await ip.waitForFunction(()=>document.querySelector('#focus-card .focus-task-title')?.textContent.includes('QA Later Improvement'));
      assert.match(await ip.locator('#focus-card').innerText(),/Source health: green/);
      await ip.locator('#focus-card [data-initiative-action="defer"]').click();
      await ip.waitForFunction(()=>document.querySelector('#improvements-count-amber')?.textContent==='3');
      assert.equal(await ip.locator('#focus-card .focus-initiative-card').count(),0);
      assert.match(await ip.locator('#focus-card').innerText(),/All Improvement Initiatives are completed or waiting for someone else/);
      const calls=await ip.evaluate(()=>window.__qaCalls);
      assert.equal(calls.filter(x=>x[0]==='savePreferences'&&
        Object.prototype.hasOwnProperty.call(x[1],'initiativeFocusId')).length,4);
      assert(!calls.some(x=>x[0]==='writeClickUp'||x[0]==='completeClickUp'));
      assert.deepEqual(isolatedErrors,[]);
    }finally{await isolated.close();}
  });
  await check('Closing a suggested improvement in ClickUp reveals the next without auto-start',async()=>{
    const {ctx:isolated,p:ip,errors:isolatedErrors}=await syntheticContext({width:749,height:654});
    try{
      await ip.locator('[data-workspace="overview"]').first().click();
      await ip.locator('#focus-advanced-filters summary').click();
      await ip.locator('#focus-health-filter').selectOption('red');
      await ip.locator('#focus-workspace-filter').selectOption('guild');
      await ip.locator('#focus-card .focus-initiative-card').waitFor();
      assert.match(await ip.locator('#focus-card').innerText(),/QA Improvement Alert/);
      await ip.evaluate(()=>{
        const stream=window.__qaBoard.workstreams.improvements;
        stream.orders=stream.orders.filter(o=>o.task_id!=='qa-improve');
        stream.counts.active=2;stream.counts.complete=2;
      });
      await ip.locator('#sync-btn').click();
      await ip.waitForFunction(()=>document.querySelector('#focus-card .focus-task-title')?.textContent.includes('QA Queued Improvement'));
      assert.equal((await ip.locator('#improvements-count-red').innerText()).trim(),'0');
      assert.match(await ip.locator('#focus-card').innerText(),/Suggested next · not started/);
      assert.deepEqual(isolatedErrors,[]);
    }finally{await isolated.close();}
  });
  await check('Improvement focus: one active, externally blocked not counted, resume after next completes',async()=>{
    page.on('dialog',dialog=>dialog.accept());
    await page.locator('[data-workspace="improvements"]').first().click();
    assert.equal((await page.locator('#improvements-count-red').innerText()).trim(),'0');
    assert.equal((await page.locator('#improvements-count-green').innerText()).trim(),'3');
    assert.equal((await page.locator('#improvements-count-active').innerText()).trim(),'1');
    await page.locator('#improvements-orders [data-initiative-action="start"]').click();
    assert.equal((await page.locator('#improvements-count-red').innerText()).trim(),'1');
    assert.equal((await page.locator('#improvements-count-green').innerText()).trim(),'2');
    await page.locator('#improvements-orders [data-initiative-action="pause"]').click();
    assert.equal((await page.locator('#improvements-count-red').innerText()).trim(),'0');
    assert.equal((await page.locator('#improvements-count-amber').innerText()).trim(),'1');
    assert.equal((await page.locator('#improvements-count-green').innerText()).trim(),'2');
    await page.locator('#improvements-orders [data-initiative-action="start"]').click();
    assert.match(await page.locator('#improvements-orders').innerText(),/QA Queued Improvement/);
    assert.equal((await page.locator('#improvements-count-red').innerText()).trim(),'1');
    assert.equal((await page.locator('#improvements-count-amber').innerText()).trim(),'1');
    assert(await page.locator('#improvements-paused [data-initiative-action="resume"]').first().isDisabled());
    // Only source completion frees WIP; the dashboard cannot complete a ClickUp task.
    await page.evaluate(()=>{
      const stream=window.__qaBoard.workstreams.improvements;
      stream.orders=stream.orders.filter(o=>o.task_id!=='qa-improve-2');
      stream.counts.complete=2;stream.counts.active=2;
    });
    await page.locator('#sync-btn').click();
    await page.waitForFunction(()=>document.getElementById('improvements-count-active')?.textContent==='2');
    assert.equal((await page.locator('#improvements-count-red').innerText()).trim(),'0');
    assert.equal((await page.locator('#improvements-count-amber').innerText()).trim(),'1');
    await page.locator('#improvements-paused [data-initiative-action="resume"]').click();
    assert.match(await page.locator('#improvements-orders').innerText(),/QA Improvement Alert/);
    assert.equal((await page.locator('#improvements-count-amber').innerText()).trim(),'0');
    const calls=await page.evaluate(()=>window.__qaCalls);
    const saves=calls.filter(x=>x[0]==='savePreferences'&&
      Object.prototype.hasOwnProperty.call(x[1],'initiativeFocusId'));
    assert.equal(saves.length,4);
    assert(!calls.some(x=>['writeClickUp','send','completeClickUp'].includes(x[0])));
    assert.deepEqual(errors,[]);
  });
  await check('Dark mode keeps roadmap links, progress, labels and review buttons readable',async()=>{
    await chooseTheme('dark');
    await page.locator('[data-workspace="roadmap"]').first().click();
    await page.locator('[data-roadmap-tab="products"]').click();
    await page.locator('#roadmap-products-list summary').first().click();
    await page.locator('[data-roadmap-tab="parking"]').click();
    await page.locator('[data-workspace="overview"]').first().click();
    await page.locator('#overview-trends-details summary').click();
    const results=await page.evaluate(()=>{
      const colors=(s)=>{
        const parts=String(s).match(/[\d.]+/g)||[];
        const nums=parts.map(Number);
        return [nums[0]||0,nums[1]||0,nums[2]||0,nums[3]===undefined?1:nums[3]];
      };
      const flatten=(lower,upper)=>{
        const alpha=upper[3];
        return [0,1,2].map(i=>lower[i]*(1-alpha)+upper[i]*alpha);
      };
      const luminance=c=>{
        const v=c.slice(0,3).map(n=>n/255).map(n=>n<=.04045?n/12.92:Math.pow((n+.055)/1.055,2.4));
        return .2126*v[0]+.7152*v[1]+.0722*v[2];
      };
      const selectors=[
        '#roadmap-products-list .roadmap-product-head a',
        '#roadmap-products-list .roadmap-product-meta',
        '#roadmap-products-list .roadmap-period',
        '#roadmap-parking-list a',
        '#roadmap-parking-list small',
        '#roadmap-copy-review',
        '#trends-coverage',
        '#trends-metrics .trends-metric strong',
        '#trends-sources .trends-source strong',
        '#overview-trends-details summary'
      ];
      return selectors.map(selector=>{
        const el=document.querySelector(selector);
        if(!el)return {selector,missing:true};
        const foreground=colors(getComputedStyle(el).color);
        let background=[255,255,255];
        const ancestors=[];
        for(let n=el;n;n=n.parentElement)ancestors.unshift(n);
        for(const n of ancestors)background=flatten(background,colors(getComputedStyle(n).backgroundColor));
        const a=luminance(foreground),b=luminance(background);
        return {selector,ratio:Math.round((Math.max(a,b)+.05)/(Math.min(a,b)+.05)*100)/100,
          fg:foreground.slice(0,3),bg:background};
      });
    });
    for(const item of results){
      assert(!item.missing,'Missing element: '+item.selector);
      assert(item.ratio>=4.5,item.selector+' has insufficient contrast: '+item.ratio+':1');
    }
    await chooseTheme('light');
  });
  await check('Theme selector applies dark and light modes',async()=>{
    await chooseTheme('dark');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await chooseTheme('light');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  });
  await check('Focus Companion opens, cloud start/pause/resume/end commands work',async()=>{
    await page.locator('#pomo-launcher').click();
    assert.equal(await page.locator('#pomo-widget').isVisible(),true);
    await page.locator('#pomo-start').click();
    await page.locator('#pomo-launcher').click();
    await page.waitForTimeout(150);
    assert.match(await page.locator('#pomo-phase').innerText(),/Focus/);
    await page.locator('#pomo-pause').click();
    assert.match(await page.locator('#pomo-phase').innerText(),/Paused/);
    await page.locator('#pomo-resume').click();
    await page.locator('#pomo-launcher').click();
    await page.locator('#pomo-end').click();
    const calls=await page.evaluate(()=>window.__qaCalls.filter(c=>c[0]==='commandFocus').map(c=>c[1]));
    for(const x of ['start','pause','resume','stop'])assert(calls.includes(x),x);
  });
  await check('Focus statistics dialog opens and closes',async()=>{
    if(!await page.locator('#pomo-widget').isVisible())await page.locator('#pomo-launcher').click();
    await page.locator('#pomo-open-stats').click();
    assert.equal(await page.locator('#pomo-stats-panel').isVisible(),true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#pomo-stats-panel').isVisible(),false);
  });
  await check('Refresh re-reads snapshot and stale data creates an explicit warning',async()=>{
    await page.evaluate(()=>{window.__qaBoard.meta.last_sync=new Date(Date.now()-3*3600000).toISOString()});
    await page.locator('#sync-btn').click();
    await page.waitForFunction(()=>document.querySelector('#notice')?.textContent.includes('ClickUp data is'));
    assert.match(await page.locator('#notice').innerText(),/Scheduled updates are expected about every 30 minutes/);
    assert.equal(await page.locator('#sync-state').innerText(),'Sync overdue');
    assert(await page.evaluate(()=>window.__qaCalls.filter(c=>c[0]==='getBoard').length)>=2);
  });
  await check('Synthetic browser has no uncaught JavaScript exceptions',async()=>{
    assert.deepEqual(errors,[]);
  });
  await authed.close();
  await check('Mobile 390px viewport can navigate and expand roadmap',async()=>{
    const {ctx:mobile,p:m,errors:mobileErrors}=await syntheticContext({width:390,height:844});
    await m.locator('[data-workspace="roadmap"]').first().click();
    assert.equal(await m.locator('#roadmap-workspace').isVisible(),true);
    assert.equal(await m.locator('#roadmap-products-list .roadmap-product').count(),2);
    await m.locator('#roadmap-products-list summary').first().click();
    assert.match(await m.locator('#roadmap-products-list').innerText(),/QA Name Approval/);
    assert.deepEqual(mobileErrors,[]);
    await mobile.close();
  });

  // Layout regression checks use only fixture data; no live Firestore/ClickUp reads.
  await check('Fold7 folded/unfolded and 2021 G14 portrait/landscape preserve all features',async()=>{
    const {ctx:layoutCtx,p:layout,errors:layoutErrors}=await syntheticContext({width:411,height:814});
    const profiles=[
      ['Fold7 cover portrait',411,814],
      ['Fold7 cover landscape',870,325],
      ['Fold7 unfolded portrait',749,654],
      ['Fold7 unfolded landscape',832,575],
      ['Fold7 unfolded expanded browser',984,1092],
      ['Compact cover',360,740],
      ['G14 FHD landscape scaled',1366,768],
      ['G14 FHD full landscape',1920,1080],
      ['G14 QHD scaled landscape',1536,864],
      ['G14 portrait scaled',768,1366],
      ['G14 portrait larger',1080,1920],
      ['G14 browser at 125%',1024,768]
    ];
    const routes={
      overview:[null],
      guild:['today','ontrack','timeline'],
      custom:['today','ontrack','history'],
      roadmap:['products','alerts','dependencies','parking'],
      improvements:['today','ontrack'],
      adhoc:['today','ontrack']
    };
    const issues=[];
    const screen=()=>layout.evaluate(()=>{
      const w=window.innerWidth,h=window.innerHeight;
      const docWidth=Math.max(document.documentElement.scrollWidth,document.body.scrollWidth);
      const limit=2;
      const visible=el=>{
        const r=el.getBoundingClientRect();
        return r.width>0&&r.height>0&&getComputedStyle(el).visibility!=='hidden';
      };
      const withinScrollable=el=>{
        for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement){
          const s=getComputedStyle(p);
          if((s.overflowX==='auto'||s.overflowX==='scroll')&&p.scrollWidth>p.clientWidth+3)
            return true;
        }
        return false;
      };
      const offenders=[];
      const inspect=[
        '.topbar','.brand-lockup','.header-right','.intro','.date-tile',
        '#db-storage-strip','.workspace-tabs','.workspace-panel:not([hidden])',
        '.focus-section','.focus-toolbar','.focus-task','.focus-pagination',
        '.action-identity','.overview-stats','.trends-controls','.filters',
        '.roadmap-product','.roadmap-product-head','.guild-timeline-kpis'
      ];
      for(const selector of inspect)
        for(const el of document.querySelectorAll(selector)){
          if(!visible(el)||withinScrollable(el))continue;
          const r=el.getBoundingClientRect();
          if(r.right>w+limit||r.left<-limit)
            offenders.push(selector+':'+Math.round(r.left)+'..'+Math.round(r.right));
        }
      const clippedControls=[];
      for(const el of document.querySelectorAll('.workspace-panel:not([hidden]) button,.workspace-panel:not([hidden]) input,.workspace-panel:not([hidden]) select')){
        if(!visible(el)||withinScrollable(el))continue;
        const r=el.getBoundingClientRect();
        if(r.left<-limit||r.right>w+limit){
          const label=(el.id||el.getAttribute('aria-label')||el.className||el.tagName);
          clippedControls.push(String(label).slice(0,40)+':'+Math.round(r.left)+'..'+Math.round(r.right));
        }
      }
      const r=el=>{const x=el.getBoundingClientRect();return {x:Math.round(x.left),y:Math.round(x.top),
        right:Math.round(x.right),bottom:Math.round(x.bottom),width:Math.round(x.width)}};
      const overlay=selector=>{
        const el=document.querySelector(selector);
        return el&&visible(el)?r(el):null;
      };
      return {w,h,excess:Math.max(0,docWidth-w),
        offenders:[...new Set(offenders)].slice(0,5),
        clippedControls:[...new Set(clippedControls)].slice(0,5),
        header:overlay('.topbar'),workspace:overlay('.workspace-tabs'),
        pomo:overlay('#pomo-widget'),stats:overlay('.pomo-stats-card'),
        followup:overlay('#followup-panel'),composer:overlay('#followup-composer-dialog'),
        tracker:overlay('#followup-tracker-dialog'),
        tools:overlay('.header-tools-panel')};
    });
    const checkLayout=(profile,where,layoutResult)=>{
      const x=layoutResult;
      if(x.excess>2||x.offenders.length||x.clippedControls.length)
        issues.push(profile+' / '+where+' overflow '+x.excess+'px; boxes '+
          x.offenders.join(',')+'; controls '+x.clippedControls.join(','));
    };
    const checkOverlay=(profile,name,rect,w,h)=>{
      if(!rect)return issues.push(profile+' / '+name+' missing');
      if(rect.x<-2||rect.right>w+2||rect.y<-2||rect.bottom>h+2)
        issues.push(profile+' / '+name+' outside screen '+JSON.stringify(rect));
    };
    try{
      for(const [label,width,height] of profiles){
        await layout.setViewportSize({width,height});
        let maxExcess=0;
        for(const [workspace,tabs] of Object.entries(routes)){
          await layout.locator('[data-workspace="'+workspace+'"]').first().evaluate(button=>button.click());
          for(const tab of tabs){
            if(tab){
              const sel=workspace==='guild'?'[data-guild-tab="'+tab+'"]':
                workspace==='custom'?'[data-custom-tab="'+tab+'"]':
                workspace==='roadmap'?'[data-roadmap-tab="'+tab+'"]':
                '[data-'+workspace+'-tab="'+tab+'"]';
              await layout.locator(sel).first().evaluate(button=>button.click());
            }
            const result=await screen();
            maxExcess=Math.max(maxExcess,result.excess);
            checkLayout(label,workspace+(tab?' / '+tab:''),result);
            if(workspace==='roadmap'&&tab==='products'){
              const buttons=await layout.evaluate(()=>{
                const bars=[...document.querySelectorAll('#roadmap-products-list .roadmap-product-actions')];
                return bars.map(bar=>{
                  const box=bar.getBoundingClientRect(),nodes=[...bar.querySelectorAll('button')];
                  const rects=nodes.map(n=>n.getBoundingClientRect());
                  return{count:nodes.length,
                    inside:rects.every(r=>r.left>=box.left-2&&r.right<=box.right+2),
                    zeroIndent:nodes.every(n=>getComputedStyle(n).textIndent==='0px'),
                    spaced:rects.every((r,i)=>rects.every((b,j)=>
                      i===j||r.right<=b.left+1||b.right<=r.left+1||
                      r.bottom<=b.top+1||b.bottom<=r.top+1)),
                    tapTargets:rects.every(r=>r.height>=35)};
                });
              });
              if(buttons.length!==2||buttons.some(b=>b.count!==4||!b.inside||
                !b.zeroIndent||!b.spaced||!b.tapTargets))
                issues.push(label+' / Product actions misaligned: '+JSON.stringify(buttons));
            }
          }
        }
        await layout.evaluate(()=>document.getElementById('pomo-launcher').click());
        await layout.evaluate(()=>{document.getElementById('pomo-settings').open=true});
        let geometry=await screen();
        checkOverlay(label,'Focus Companion',geometry.pomo,width,height);
        await layout.evaluate(()=>document.getElementById('pomo-open-stats').click());
        geometry=await screen();
        checkOverlay(label,'Focus statistics',geometry.stats,width,height);
        await layout.evaluate(()=>document.getElementById('pomo-close-stats').click());
        await layout.evaluate(()=>document.getElementById('pomo-minimize').click());
        await layout.evaluate(()=>{
          const panel=document.getElementById('followup-panel');
          if(panel?.showPopover)panel.showPopover();
        });
        geometry=await screen();
        checkOverlay(label,'Team follow-ups',geometry.followup,width,height);
        await layout.evaluate(()=>document.getElementById('followup-copy').click());
        geometry=await screen();
        checkOverlay(label,'Follow-up draft composer',geometry.composer,width,height);
        await layout.evaluate(()=>document.getElementById('followup-composer-close').click());
        await layout.evaluate(()=>document.getElementById('followup-history-open').click());
        geometry=await screen();
        checkOverlay(label,'Follow-up history tracker',geometry.tracker,width,height);
        await layout.evaluate(()=>document.getElementById('followup-tracker-close').click());
        await layout.evaluate(()=>{
          const panel=document.getElementById('followup-panel');
          if(panel?.matches(':popover-open'))panel.hidePopover();
        });
        await layout.evaluate(()=>{document.querySelector('.header-tools').open=true;});
        geometry=await screen();
        checkOverlay(label,'Display settings',geometry.tools,width,height);
        await layout.evaluate(()=>{document.querySelector('.header-tools').open=false;});
        console.log('RESPONSIVE '+label+' '+width+'x'+height+'; max document overflow '+maxExcess+'px');
      }
      for(const problem of issues.slice(0,45))console.log('RESPONSIVE ISSUE '+problem);
      assert.deepEqual(layoutErrors,[],'No page errors while changing orientation');
      assert.deepEqual(issues,[],'No blocked workspaces, horizontal page overflow or clipped overlay on device matrix');
    } finally { await layoutCtx.close(); }
  });
  const pass=report.filter(r=>r.ok).length,failed=report.length-pass;
  console.log('BROWSER QA: '+pass+'/'+report.length+' passed; '+failed+' failed');
  if(failed)process.exitCode=1;
}
main().catch(e=>{console.error('FATAL BROWSER QA: '+e.stack);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close()});
