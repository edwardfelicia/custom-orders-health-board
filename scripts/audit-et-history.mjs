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
const [privateDoc,publishedDoc,archive]=await Promise.all([
 db.doc('internal/syncState').get(),
 db.doc('board/current').get(),
 db.collection('weeklyHealthHistory').limit(80).get()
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
const metadata={
  private:{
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
    oldest:iso(changeList[0]?.at||changeList[0]?.timestamp||changeList[0]?.changed_at),
    newest:iso(changeList.at(-1)?.at||changeList.at(-1)?.timestamp||changeList.at(-1)?.changed_at),
    fields:Object.fromEntries([...new Set(changeList.map(x=>String(x.field||'')).filter(Boolean))].sort().map(field=>[
      field,changeList.filter(x=>x.field===field).length
    ]))
  },
  sync_log:{
    count:syncList.length,
    oldest:iso(syncList[0]?.started_at),
    newest:iso(syncList.at(-1)?.started_at),
    early:syncList.slice(0,6).map(x=>iso(x.started_at))
  }
};
console.log('ET_HISTORY_AUDIT_START');
console.log(JSON.stringify(metadata));
console.log('ET_HISTORY_AUDIT_END');
