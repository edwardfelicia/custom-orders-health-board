// One-time read-only diagnostic for ET history reconstruction.
// This script never writes to Firestore and prints aggregate metadata only.
// Invoked by the scoped GitHub Actions workflow. Reports aggregate metadata
// only: no task IDs, people, customer names, credentials or full documents.
import admin from 'firebase-admin';

const project=process.env.FIREBASE_PROJECT_ID;
const raw=process.env.FIREBASE_SERVICE_ACCOUNT;
if(!project||!raw)throw Error('Firebase credentials unavailable');
const credentials=JSON.parse(raw);
if(credentials.project_id!==project)throw Error('Project mismatch');
if(!admin.apps.length)admin.initializeApp({credential:admin.credential.cert(credentials),projectId:project});
const db=admin.firestore();

const metricKeys=['new_alerts','cleared_warnings','cleared_same_status',
  'completed','persistent_warnings','dependency_blocked',
  'persistent_dependency_blocked','red','amber','green','active'];
const keys=['guild','custom','roadmap','improvements','adhoc'];
function totals(streams){
 const ret={};
 for(const k of metricKeys){
   ret[k]=keys.reduce((sum,source)=>sum+Number(streams?.[source]?.[k]||0),0);
 }
 return ret;
}
function iso(s){return /^\d{4}-\d\d-\d\dT/.test(String(s||''))?String(s).slice(0,25):''}
const [privateDoc,publishedDoc,archive,migrationBackup]=await Promise.all([
 db.doc('internal/syncState').get(),
 db.doc('board/current').get(),
 db.collection('weeklyHealthHistory').limit(80).get(),
 db.doc('internal/etTrendMigrationBackup_20261214').get()
]);
if(!privateDoc.exists)throw Error('No private sync history');
const state=privateDoc.data();
const current=publishedDoc.data()?.payload?.trends||null;
const history=archive.docs.map(doc=>{
 const d=doc.data();
 return {
   id:doc.id, timezone:String(d.timezone||'unspecified'),
   week_start:String(d.week_start||''), days_observed:Number(d.days_observed||0),
   last_sync:iso(d.last_sync),
   events:totals(d.streams),
   sources:Object.fromEntries(keys.map(k=>[k,{
     new_alerts:Number(d.streams?.[k]?.new_alerts||0),
     cleared_warnings:Number(d.streams?.[k]?.cleared_warnings||0),
     completed:Number(d.streams?.[k]?.completed||0),
     dependency_blocked:Number(d.streams?.[k]?.dependency_blocked||0)
   }]))
 };
}).sort((a,b)=>a.id.localeCompare(b.id));
const changeList=Array.isArray(state.changes)?state.changes:[];
const syncList=Array.isArray(state.sync_log)?state.sync_log:[];
const nyDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',
 year:'numeric',month:'2-digit',day:'2-digit'});
function localDay(t){
 const ms=Date.parse(t);if(!Number.isFinite(ms))return '';
 const p=nyDate.formatToParts(new Date(ms));
 const v=k=>p.find(x=>x.type===k)?.value||'';
 return v('year')+'-'+v('month')+'-'+v('day');
}
const changesByEtDay={};
const meaningfulStatus={};
for(const c of changeList){
 const timestamp=String(c.detected_at||''),day=localDay(timestamp);
 if(!day)continue;
 const field=String(c.field||''),key=day+'|'+field;
 changesByEtDay[key]=(changesByEtDay[key]||0)+1;
 if(field==='status'&&String(c.old_value||'')!=='(baseline)'){
   const from=String(c.old_value||'').toLowerCase(),
     to=String(c.new_value||'').toLowerCase();
   if(to==='complete'&&from!=='complete')
     meaningfulStatus[day]=(meaningfulStatus[day]||0)+1;
 }
}
const syncByEtDay={};
for(const row of syncList){
 const day=localDay(String(row.started_at||''));
 if(day)syncByEtDay[day]=(syncByEtDay[day]||0)+1;
}
const metadata={
  private:{
    legacy_et_migration_id:state.legacy_et_migration?.id||'',
    legacy_et_migration_precision:state.legacy_et_migration?.precision||'',
    backup_exists:migrationBackup.exists,
    backup_source_timezone:migrationBackup.exists?migrationBackup.data()?.legacy_week?.timezone:'',
    backup_target_timezone:migrationBackup.exists?migrationBackup.data()?.migration?.target_timezone:'',
    trend_time_zone:state.trend_state?.timezone||'missing',
    trend_first_observed:state.trend_state?.first_observed||'missing',
    trend_weeks:(state.trend_state?.weeks||[]).map(x=>({
      week_start:x.week_start,dates:Array.isArray(x.days)?x.days:[],
      last_sync:iso(x.last_sync)})),
    trend_archive_version:state.trend_archive_version,
    date_calendar_version:state.date_calendar_version
  },
  published:{
    trend_time_zone:current?.timezone||'missing',
    trend_first_observed:current?.first_observed||'missing',
    weeks:(current?.weeks||[]).map(x=>({
      week_start:x.week_start,days_observed:x.days_observed,last_sync:iso(x.last_sync)}))
  },
  archive:history,
  changes:{
    count:changeList.length,
    oldest:iso(changeList[0]?.detected_at),
    newest:iso(changeList.at(-1)?.detected_at),
    field_counts_by_et_day:changesByEtDay,
    explicit_custom_completions_by_et_day:meaningfulStatus,
    fields:Object.fromEntries([...new Set(changeList.map(x=>String(x.field||'')).filter(Boolean))].sort().map(field=>[
      field,changeList.filter(x=>x.field===field).length
    ]))
  },
  sync_log:{
    count:syncList.length,
    oldest:iso(syncList[0]?.started_at),
    newest:iso(syncList.at(-1)?.started_at),
    early:syncList.slice(0,6).map(x=>iso(x.started_at)),
    count_by_et_day:syncByEtDay
  }
};
console.log('ET_HISTORY_AUDIT_START');
console.log(JSON.stringify(metadata));
console.log('ET_HISTORY_AUDIT_END');
