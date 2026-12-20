import admin from 'firebase-admin';
import {createRequire} from 'node:module';
import {fetchClickUp} from '../src/clickup.mjs';
const require=createRequire(import.meta.url);
const core=require('../src/board-core.cjs');
const mold=require('../src/mold-tracker.cjs');
const work=require('../src/workstream-tracker.cjs');
const roadmap=require('../src/product-roadmap.cjs');
const trends=require('../src/trend-health.cjs');
const etMigration=require('../src/trend-et-migration.cjs');
const guildTimeline=require('../src/guild-timeline.cjs');
const decisionRegister=require('../src/decision-register.cjs');
const crypto=require('node:crypto');
const firestoreStorage=require('../src/firestore-storage.cjs');
const syncGrowth=require('../src/sync-growth.cjs');
const followupIndex=require('../src/followup-index.cjs');
const changeBrief=require('../src/change-brief.cjs');

const project=process.env.FIREBASE_PROJECT_ID;
const secret=process.env.FIREBASE_SERVICE_ACCOUNT;
const token=process.env.CLICKUP_TOKEN;
if(!project || !secret || !token) throw new Error('Missing required GitHub Actions variables or secrets.');
let credentials;
try {credentials=JSON.parse(secret);} catch(e){throw new Error('FIREBASE_SERVICE_ACCOUNT must contain the JSON private key from Firebase.');}
if(credentials.project_id!==project) throw new Error('Firebase project ID does not match the service account.');
admin.initializeApp({credential:admin.credential.cert(credentials),projectId:project});
const db=admin.firestore();
const started=Date.now(),stamp=new Date(started).toISOString();
try {
  const stateRef=db.doc('internal/syncState');
  const snapshot=await stateRef.get();
  const old=snapshot.exists ? snapshot.data() : {};
  const previous=Array.isArray(old.orders)?old.orders:[];
  const previousMap=Object.fromEntries(previous.map(o=>[o.task_id,o]));
  const {definitions,tasks,calls}=await fetchClickUp(core.BOARD_LIST_ID,token);
  const moldFeed=await fetchClickUp(mold.LIST_ID,token);
  const adhocFeed=await fetchClickUp(work.TRACKERS.adhoc.list_id,token);
  const improvementFeed=await fetchClickUp(work.TRACKERS.improvements.list_id,token);
  const roadmapSource=await fetchClickUp(roadmap.LIST_ID,token);
  // Guild production planning comes exclusively from the configured Sheet's
  // Client View tab, never its internal Timeline calculation tab.
  // This remains separate from ClickUp health and cannot fail the five-list sync.
  const timelineSheetId=String(process.env.GUILD_TIMELINE_SHEET_ID||'').trim();
  let guildSchedule=guildTimeline.unavailable(null,'Not connected');
  if(timelineSheetId){
    try{
      guildSchedule=await guildTimeline.requestTimeline(timelineSheetId,credentials,stamp);
      // Public repository workflow logs must not expose private project counts.
      console.log('Guild Client View read succeeded; private details withheld.');
    }catch(error){
      // Keep the last successful timeline visibly stale, never falsely green.
      guildSchedule=guildTimeline.unavailable(old.guild_timeline,
        'The latest Client View read failed; check Viewer sharing and Sheets API.');
      console.warn('Guild production timeline not refreshed:',String(error.message||'Read failed').slice(0,140));
    }
  }
  // Optional Shared Decision Register: one bounded read every 60 minutes.
  // Summary is private, contains NO names, links, raw text or message bodies.
  // Permission/configuration failures do not block the five ClickUp feeds.
  // Verify any cross-channel ClickUp references against the five feeds already
  // retrieved above. No Gmail/Inventory fetches and NO additional ClickUp calls.
  const registerTaskIndex=decisionRegister.verifiedTaskIndex({
    custom:tasks,guild:moldFeed.tasks,roadmap:roadmapSource.tasks,
    improvements:improvementFeed.tasks,adhoc:adhocFeed.tasks
  },{custom:definitions,guild:moldFeed.definitions,roadmap:roadmapSource.definitions,
    improvements:improvementFeed.definitions,adhoc:adhocFeed.definitions});
  const registerSheetId=String(process.env.DECISION_REGISTER_SHEET_ID||'').trim();
  const registerTag=registerSheetId?
    crypto.createHash('sha256').update(registerSheetId).digest('hex').slice(0,24):'';
  let registerSummary=decisionRegister.empty(stamp,'not_configured');
  const registerRef=db.doc('decisionRegisterSummary/current');
  if(registerSheetId){
    // Cache separately so private register growth cannot inflate syncState.
    // If this optional Firestore get fails, still run ClickUp normally.
    let previous=null;
    try{
      const cache=await registerRef.get();
      previous=cache.exists?cache.data()?.payload:null;
    }catch(_){console.warn('Decision reference cache unavailable; read will be retried.');}
    const previousFresh=previous?.status==='ready'&&
      previous.schema===decisionRegister.SCHEMA&&
      previous.review_context_version===decisionRegister.REVIEW_CONTEXT_VERSION&&
      previous.source_id_hash===registerTag&&
      Number.isFinite(Date.parse(previous.read_at||''))&&
      started-Date.parse(previous.read_at)>=0&&
      started-Date.parse(previous.read_at)<60*60000;
    if(previousFresh){
      registerSummary={...previous,attempted_at:stamp};
    }else try{
      registerSummary=await decisionRegister.request(registerSheetId,credentials,stamp,
        previous?.source_id_hash===registerTag?previous:null,
        globalThis.fetch,registerTaskIndex);
      console.log('Shared Decision Register read succeeded (private results withheld).');
    }catch(error){
      registerSummary=decisionRegister.empty(stamp,decisionRegister.reason(error));
      console.warn('Shared Decision Register unavailable:',registerSummary.reason);
    }
  }
  registerSummary.source_id_hash=registerTag;
  // Keep the protected projection bounded even if the sheet grows unexpectedly.
  // A large register MUST NOT prevent an otherwise-valid ClickUp sync.
  if(Buffer.byteLength(JSON.stringify(registerSummary))>110000)
    registerSummary={...decisionRegister.empty(stamp,'coverage'),source_id_hash:registerTag};
  // Optional read-only Cloud Monitoring gauge for the exact Firebase project's
  // default Firestore database. Never scan documents or interrupt ClickUp sync
  // if Monitoring API is disabled or IAM has not been granted yet.
  let storageUsage=old.firestore_storage||null;
  // Explicit "Run workflow" and code pushes verify changed IAM/API settings
  // immediately; the unattended half-hourly cron still respects its six-hour
  // success / one-hour failure throttle.
  const forceStorageCheck=firestoreStorage.forceCheck(
    process.env.GITHUB_EVENT_NAME,String(process.env.TRIGGER_ORIGIN||''));
  if(forceStorageCheck||firestoreStorage.shouldPoll(storageUsage,started)){
    console.log('Firestore Monitoring IAM principal matches displayed Firebase account:',
      firestoreStorage.matchesExpectedFirebaseIdentity(credentials,project));
    try{
      storageUsage=await firestoreStorage.requestStorage(project,credentials,stamp,
        globalThis.fetch,forceStorageCheck);
      console.log('Firestore storage gauge read:',storageUsage.bytes,
        'bytes, sample:',storageUsage.sampled_at);
    }catch(error){
      storageUsage=firestoreStorage.failed(storageUsage,stamp,
        'Verified Firestore storage bytes unavailable from Cloud Monitoring.');
      // The Monitoring-403 message is assembled entirely from fixed enums.
      // Other errors stay length-limited to avoid leaking provider details.
      const safe403=String(error.message||'').startsWith('Monitoring denied (403;');
      console.warn('Firestore storage gauge unavailable:',
        String(error.message||'Read failed').slice(0,safe403?235:150));
      // For intentional verification runs only, test the sync identity's own
      // effective permissions with a narrow read-only IAM scope. Avoid doing
      // this on every unattended 30-minute cron, and log only fixed enums
      // and booleans. No IAM, Firebase, or ClickUp writes are performed.
      if(forceStorageCheck && safe403){
        const check=await firestoreStorage.testMonitoringPermission(project,credentials);
        console.log('Firestore Monitoring IAM self-check:',
          'status='+check.status,
          check.status==='OK'?
            'timeSeries.list='+(check.timeSeriesGranted?'granted':'not-granted'):
            'timeSeries.list=unknown',
          check.status==='OK'?
            'metricDescriptors.list='+(check.descriptorGranted?'granted':'not-granted'):
            'metricDescriptors.list=unknown');
      }
    }
  }
  const today=core.easternToday_(stamp);
  const orders=tasks.map(task=>core.scoreOrder_(core.normalizeTask_(task,definitions,previousMap[String(task.id)],stamp),core.CONFIG,today));
  orders.sort(core.prioritySort_);
  const moldOrders=moldFeed.tasks.map(task=>mold.scoreTask_(
    mold.normalizeTask_(task,stamp,moldFeed.definitions),today));
  moldOrders.sort(mold.rank_);
  const roadmapBoard=roadmap.assemble(roadmapSource.tasks,stamp,today,roadmapSource.definitions);
  const adhocTasks=adhocFeed.tasks.map(task=>work.scoreTask_(
    work.normalizeTask_(task,'adhoc',stamp,adhocFeed.definitions),today));
  const improvementTasks=improvementFeed.tasks.map(task=>work.scoreTask_(
    work.normalizeTask_(task,'improvements',stamp,improvementFeed.definitions),today));
  const workstreams={
    adhoc:work.assemble_(adhocTasks,'adhoc'),
    improvements:work.assemble_(improvementTasks,'improvements')
  };
  // This compact task-level evidence is never published or sent to the browser.
  // It is needed to distinguish an actual completion, active warning, and
  // waiting for a ClickUp dependency, without ever storing task descriptions.
  const trace=roadmapBoard.trend_items;
  delete roadmapBoard.trend_items;
  let currentTrends=trends.evolve(old.trend_state,{
    custom:orders,guild:moldOrders,roadmap:trace,
    adhoc:adhocTasks,improvements:improvementTasks
  },stamp,today);
  // One-time, audited migration of the sole legacy Manila weekly archive.
  // Only observed event counters are added; stocks remain from latest ET
  // sync. Preserve original archive and atomically create a rollback record.
  let historyMigration=null;
  if(!old.legacy_et_migration){
    const legacyRef=db.doc('weeklyHealthHistory/'+etMigration.SOURCE_WEEK);
    const legacySnap=await legacyRef.get();
    historyMigration=etMigration.convert(currentTrends,
      legacySnap.exists?legacySnap.data():null,old,stamp);
    if(historyMigration.changed){
      currentTrends=historyMigration.state;
      console.log('Legacy weekly trend migrated to ET:',
        etMigration.SOURCE_WEEK,'historical weekly event counters merged once;',
        'individual event times not invented; source archive retained.');
    }else{
      console.log('Legacy weekly trend migration not applied:',
        historyMigration.reason);
    }
  }
  const sourceSync=[
    {key:'guild',label:'The Guild',tasks_read:moldFeed.tasks.length,
      api_calls:moldFeed.calls,last_success:stamp,notes:[]},
    {key:'custom',label:'Custom Orders',tasks_read:tasks.length,
      api_calls:calls,last_success:stamp,notes:[]},
    {key:'roadmap',label:'Product Roadmap',tasks_read:roadmapSource.tasks.length,
      api_calls:roadmapSource.calls,last_success:stamp,
      notes:roadmapBoard.source_warnings.slice(0,8)},
    {key:'improvements',label:'Improvement Initiatives',
      tasks_read:improvementFeed.tasks.length,api_calls:improvementFeed.calls,
      last_success:stamp,notes:[]},
    {key:'adhoc',label:'Ad Hoc Tasks',tasks_read:adhocFeed.tasks.length,
      api_calls:adhocFeed.calls,last_success:stamp,notes:[]}
  ];
  console.log('Roadmap source diagnostics:',JSON.stringify(roadmapBoard.source_diagnostics),
    'groups:',JSON.stringify(roadmapBoard.counts),
    'warnings:',roadmapBoard.source_warnings.length);
  console.log('Read-only product Focus sibling coverage:',
    roadmapBoard.review_task_coverage?.included||0,'of',
    roadmapBoard.review_task_coverage?.total||0,
    'verified scheduled-product leaf tasks; complete:',
    roadmapBoard.review_task_coverage?.complete===true);
  // Previous snapshots used Manila-based date normalization. An apparent
  // date-only field change during this one-time ET cutover is not evidence
  // that ClickUp was edited. Keep all non-date changes and resume normal
  // date change detection from the next ET-normalized snapshot.
  const calendarCutover=old.date_calendar_version!=='ET-v3';
  const observedChanges=core.makeChanges_(previous,orders,stamp);
  const changes=calendarCutover?observedChanges.filter(x=>
    !['due_date','delivered_on'].includes(x.field)):observedChanges;
  if(calendarCutover)console.log('ET date normalization cutover:',
    observedChanges.length-changes.length,
    'date-only apparent differences excluded from task change log.');
  const changeLog=[...(old.changes||[]),...changes].slice(-1200);
  const syncLog=[...(old.sync_log||[]),{started_at:stamp,duration_ms:Date.now()-started,tasks_read:tasks.length+moldFeed.tasks.length+adhocFeed.tasks.length+improvementFeed.tasks.length+roadmapSource.tasks.length,api_calls:calls+moldFeed.calls+adhocFeed.calls+improvementFeed.calls+roadmapSource.calls,result:'ok',error_text:''}].slice(-500);
  const board=core.assembleBoard_(orders,changeLog,syncLog,core.CONFIG,stamp,moldOrders);
  // Report actual ClickUp setup gaps without introducing additional API calls.
  const fieldDefs=Object.values(definitions);
  const getField=name=>fieldDefs.find(f=>String(f.name||'').trim().toLowerCase()===name.toLowerCase());
  const pending=[];
  if(!getField('Delivered On')) pending.push('Delivered On date field');
  if(!getField('Issue Type')) pending.push('Issue Type dropdown');
  const paymentField=getField('Payment Status');
  const paymentOptions=((paymentField&&paymentField.type_config||{}).options||[]);
  if(!paymentOptions.some(o=>String(o.name||o.label||'').trim().toLowerCase()==='sample paid')) {
    pending.push('Sample Paid option under Payment Status');
  }
  const legacyStatuses=new Set(['sample invoiced','sample shipped',
    'artwork: in progress','artwork: for approval','pre-production confirm','in production']);
  if(tasks.some(t=>legacyStatuses.has(String(t.status&&t.status.status||'').toLowerCase()))) {
    pending.push('legacy status names still in use (mapped to new Playbook stages)');
  }
  board.meta.setup_pending=pending;
  board.workstreams={...workstreams,roadmap:roadmapBoard};
  // Separate read-only index of explicit Waiting On from ALL five full feeds.
  // Unlike health priorities, includes green tasks and blocked roadmap leaves.
  // No additional API requests and no inferred ownership from assignees.
  board.followup_index=followupIndex.collect({
    guild:moldFeed,custom:{tasks,definitions},roadmap:roadmapSource,
    improvements:improvementFeed,adhoc:adhocFeed
  },{
    guild:moldOrders,custom:orders,roadmap:roadmapBoard.orders,
    improvements:improvementTasks,adhoc:adhocTasks
  },stamp);
  console.log('Explicit Waiting On index:',board.followup_index.items.length,
    'active tasks,',board.followup_index.people.length,'teammates from dropdowns,',
    board.followup_index.review_candidates.length,'review candidates across',
    board.followup_index.scanned_sources,'sources.');
  board.guild_timeline=guildSchedule;
  board.storage_usage=storageUsage||firestoreStorage.failed(null,stamp);
  board.trends=trends.publish(currentTrends);
  board.meta.source_sync=sourceSync;
  // Compare two complete read-only ClickUp snapshots on the sync worker,
  // not via browser-local data or user-maintained tracking fields.
  const compared=changeBrief.build(old.change_brief_baseline,board,stamp);
  board.change_brief=compared.brief;
  console.log('Change brief:',compared.brief.status,
    compared.brief.counts?JSON.stringify(compared.brief.counts):compared.brief.note);
  // The dashboard is a rolling 12-week window; weekly summaries are also
  // archived in independent protected docs and are never deleted by pruning.
  // On first archive-aware sync, seed the existing available weeks once.
  const archiveWeeks=trends.archiveRecords(currentTrends,old.trend_archive_version!==1);
  const privateData={orders,mold_orders:moldOrders,adhoc_orders:workstreams.adhoc.orders,improvement_orders:workstreams.improvements.orders,roadmap_counts:roadmapBoard.counts,changes:changeLog,sync_log:syncLog,
    trend_state:currentTrends,trend_archive_version:1,guild_timeline:guildSchedule,
    firestore_storage:storageUsage,date_calendar_version:'ET-v3',
    change_brief_baseline:compared.baseline,
    legacy_et_migration:historyMigration?.changed?historyMigration.marker:
      (old.legacy_et_migration||null),version:4};
  const publishedData={payload:board,synced_at:stamp};
  // No register records in the broad board/current payload.
  const privateDecisionData={payload:decisionRegister.publicSafe(registerSummary),
    synced_at:stamp};
  // Size ONLY the two UTF-8 JSON document payloads already being written by
  // this sync, before inserting the measurement and daily history themselves.
  // This is a PARTIAL growth indicator, never total Firestore/index storage.
  const growth=syncGrowth.observe(old.sync_json_history,today,stamp,
    Buffer.byteLength(JSON.stringify(publishedData)),
    Buffer.byteLength(JSON.stringify(privateData)));
  board.sync_json_growth=growth.summary;
  privateData.sync_json_history=growth.history;
  console.log('Sync JSON growth sample:',growth.summary.current_bytes,
    'bytes, growth level:',growth.summary.level,
    'comparison:',growth.summary.baseline_day||'collecting baseline');
  for(const data of [privateData,publishedData,privateDecisionData]) {
    if(Buffer.byteLength(JSON.stringify(data))>900000) throw new Error('Snapshot too large for one Firestore document; stop without overwriting.');
  }
  const batch=db.batch();
  if(historyMigration?.changed){
    batch.create(db.doc('internal/etTrendMigrationBackup_20261214'),
      historyMigration.backup);
  }
  batch.set(stateRef,privateData);
  batch.set(db.doc('board/current'),publishedData);
  batch.set(registerRef,privateDecisionData);
  for(const week of archiveWeeks){
    if(!/^\d{4}-\d\d-\d\d$/.test(week.week_start))
      throw new Error('Invalid weekly history key');
    // Historical Manila weekly archives retain their original calendar.
    // ET weeks use distinct document IDs so the same Monday never silently
    // overwrites a legacy Manila record with differently grouped events.
    batch.set(db.doc('weeklyHealthHistory/ET_'+week.week_start),week);
  }
  await batch.commit();
  console.log('Weekly health history archived:',archiveWeeks.length,
    'week(s). Overview still shows only the latest 12 weeks.');
  console.log('ClickUp read-only sync complete:',tasks.length,'custom orders,',
    moldOrders.length,'mold/sample tasks,',workstreams.adhoc.orders.length,'active adhoc,',
    workstreams.improvements.orders.length,'active improvements,',
    roadmapBoard.orders.length,'unblocked roadmap tasks,',roadmapBoard.counts.parking,'parked products,',
    calls+moldFeed.calls+adhocFeed.calls+improvementFeed.calls+roadmapSource.calls,'GET calls,',
    changes.length,'custom-order field changes.');
} catch(e){
  console.error('Sync failed:',e.message); // No token, emails, or response body in logs.
  process.exitCode=1;
}
