import admin from 'firebase-admin';
import {createRequire} from 'node:module';
import {fetchClickUp} from '../src/clickup.mjs';
const require=createRequire(import.meta.url);
const core=require('../src/board-core.cjs');
const mold=require('../src/mold-tracker.cjs');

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
  const today=core.manilaToday_(stamp);
  const orders=tasks.map(task=>core.scoreOrder_(core.normalizeTask_(task,definitions,previousMap[String(task.id)],stamp),core.CONFIG,today));
  orders.sort(core.prioritySort_);
  const moldOrders=moldFeed.tasks.map(task=>mold.scoreTask_(
    mold.normalizeTask_(task,stamp),today));
  moldOrders.sort(mold.rank_);
  const changes=core.makeChanges_(previous,orders,stamp);
  const changeLog=[...(old.changes||[]),...changes].slice(-1200);
  const syncLog=[...(old.sync_log||[]),{started_at:stamp,duration_ms:Date.now()-started,tasks_read:tasks.length+moldFeed.tasks.length,api_calls:calls+moldFeed.calls,result:'ok',error_text:''}].slice(-500);
  const board=core.assembleBoard_(orders,changeLog,syncLog,core.CONFIG,stamp,moldOrders);
  const privateData={orders,mold_orders:moldOrders,changes:changeLog,sync_log:syncLog,version:2};
  const publishedData={payload:board,synced_at:stamp};
  for(const data of [privateData,publishedData]) {
    if(Buffer.byteLength(JSON.stringify(data))>900000) throw new Error('Snapshot too large for one Firestore document; stop without overwriting.');
  }
  const batch=db.batch();
  batch.set(stateRef,privateData);
  batch.set(db.doc('board/current'),publishedData);
  await batch.commit();
  console.log('ClickUp read-only sync complete:',tasks.length,'custom orders,',
    moldOrders.length,'mold/sample tasks,',calls+moldFeed.calls,'GET calls,',
    changes.length,'custom-order field changes.');
} catch(e){
  console.error('Sync failed:',e.message); // No token, emails, or response body in logs.
  process.exitCode=1;
}
