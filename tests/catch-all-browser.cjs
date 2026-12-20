/* Synthetic browser-only integration. No production credentials, source rows,
 * live records or browser writes are accessed. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:1100,height:850}});
 const errors=[],requests=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>requests.push(request.url()));
 try{
  await page.setContent('<main class="command-center"><p id="decision-register-reference">Reference</p></main>');
  for(const file of ['styles.css','command-center.css','decision-register.css'])
   await page.addStyleTag({path:path.join(__dirname,'../public',file)});
  for(const file of ['daily-brief.js','focus-queue.js','decision-register-view.js'])
   await page.addScriptTag({path:path.join(__dirname,'../public',file)});
  const result=await page.evaluate(()=>{
   const now=Date.now(),stamp=new Date(now).toISOString();
   const checked=new Date(now-3600000).toISOString(),updated=new Date(now-7200000).toISOString();
   const task={task_id:'synthetic123',name:'Synthetic <img src=x onerror=alert(1)> case',status:'in progress',
    url:'https://app.clickup.com/t/synthetic123',due_date:'2020-01-01',date_updated:updated,
    waiting_on:'Synthetic owner',health:'red',flags:[{id:'SYNTHETIC',severity:'red',reason:'Test only'}]};
   const row={key:'custom',label:'Custom Orders',health:'red',reviewed:false,order:task};
   const source={schema:3,status:'ready',read_at:stamp,counts:{linked:1,unlinked:0},records:[{
    id:'D-20261220-SYNTHETIC',key:'custom:synthetic123',status:'Waiting',has_evidence:true,
    last_verified:checked,has_waiting_owner:true,has_substantive_outcome:true,
    lead_operation:'Gmail',trigger:{kind:'unstructured',due_at:''},actions:{verified:1},
    binding:{anchor:'synthetic-fingerprint',current:'synthetic-fingerprint',unchanged:true,
      verified_at:checked,task_updated_at:updated,task_due_at:'2020-01-01T00:00:00Z'}}]};
   const board={meta:{last_sync:stamp,latest_result:'ok',source_sync:
     ['guild','custom','roadmap','improvements','adhoc'].map(key=>({key,last_success:stamp,tasks_read:1}))},
     followup_index:{source:'explicit-waiting-on',scanned_sources:5,items:[]}};
   const input={board,portfolioPriorities:[row],nowMs:now,todayET:new Date(now).toISOString().slice(0,10),
     privateReady:true,changes:{status:'ready',after:stamp,counts:{new:0,updated:0,cleared:0},groups:{new:[],updated:[]}}};
   const view=window.NFDecisionRegisterView;
   view.setSource(source);view.setPersonal('all',{actions:{}},false);
   const quiet=window.NFDailyBrief.build(input);
   const filtered=window.NFFocusQueue.build([row],{queue:'ready',health:'all',workspace:'all'},()=>({group:'waiting'}));
   const all=window.NFFocusQueue.build([row],{queue:'all',health:'all',workspace:'all'},()=>({group:'waiting'}));
   const quietText=window.NFDailyBrief.summary(quiet);
   source.records[0].actions={verified:1,proposed:1};source.records[0].has_pending_acknowledgment=true;
   view.setSource(source);const pending=window.NFDailyBrief.build(input);
   const pendingText=document.getElementById('catch-all-summary').textContent;
   source.records[0].binding.unchanged=false;view.setSource(source);
   const changed=window.NFDailyBrief.build(input);
   const reopened=window.NFFocusQueue.build([row],{queue:'ready',health:'all',workspace:'all'},()=>({group:'waiting'}));
   view.setSource({status:'unavailable',reason:'action_status'});
   const gap=window.NFDailyBrief.build(input);
   const gapLabel=view.summaryLabel(view.getSource());
   const many=Array.from({length:40},(_,i)=>({...row,order:{...task,task_id:'gap'+i,due_date:'2099-01-01'}}));
   const manyBrief=window.NFDailyBrief.build({...input,portfolioPriorities:many});
   const gapQueue=window.NFFocusQueue.build(many,{queue:'coverage'},()=>({group:'waiting'}));
   const immediateQueue=window.NFFocusQueue.build(many,{queue:'ready'},()=>({group:'waiting'}));
   const gapText=document.getElementById('catch-all-summary').textContent;
   view.setSource(source);source.records[0].binding.unchanged=true;
   source.records[0].actions={verified:1};source.records[0].has_pending_acknowledgment=false;
   window.NFDailyBrief.build(input);
   return{quiet:quiet.priorities.length,filtered:filtered.items.length,all:all.items.length,
    quietText,pending:pending.priorities.length,pendingText,changed:changed.priorities.length,
    reopened:reopened.items.length,gap:gap.priorities.length,gapLabel:gapLabel.text,
    many:manyBrief.priorities.length,gaps:gapQueue.items.length,immediate:immediateQueue.items.length,gapText,
    images:document.querySelectorAll('#catch-all-summary img').length,
    duplicatePanels:document.querySelectorAll('#catch-all-summary').length,
    health:task.health,adapter:window.NFDailyBrief.coordinated};
  });
  assert.equal(result.adapter,true);assert.equal(result.quiet,0);assert.equal(result.filtered,0);
  assert.equal(result.all,1);assert.match(result.quietText,/No additional dashboard decisions/);
  assert.equal(result.pending,0);assert.match(result.pendingText,/1 existing approvals/);
  assert.match(result.pendingText,/Gmail/);assert.equal(result.changed,1);assert.equal(result.reopened,1);
  assert.equal(result.gap,1);assert.match(result.gapLabel,/Unsupported action status/);
  assert.equal(result.many,0);assert.equal(result.gaps,40);assert.equal(result.immediate,0);
  assert.match(result.gapText,/40 evidence gaps/);assert.match(result.gapText,/Verify the source once/);
  assert.equal(result.images,0);assert.equal(result.duplicatePanels,1);assert.equal(result.health,'red');
  await page.setViewportSize({width:390,height:844});
  await page.locator('#catch-all-summary > summary').click();
  assert.equal(await page.locator('#catch-all-summary').evaluate(el=>el.open),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log('CATCH-ALL BROWSER: shared zero-priority filtering, pending approvals, changed evidence, coverage failure, escaping and mobile disclosure passed.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
