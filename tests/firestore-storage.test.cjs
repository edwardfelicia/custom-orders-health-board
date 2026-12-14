const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto');
const usage=require('../src/firestore-storage.cjs');
const widget=require('../public/storage-usage.js');
const project='custom-orders-mgmt-dashboard',now='2026-12-14T10:00:00.000Z';
const series=(bytes,when=now,db='(default)')=>({
 metric:{type:usage.METRIC},resource:{type:usage.RESOURCE,labels:{database_id:db,project_id:project}},
 points:[{value:{int64Value:String(bytes)},interval:{endTime:when}}]});
test('Monitoring is scoped to the default database and selects latest valid gauge',()=>{
 const body={timeSeries:[series(10,'2026-12-14T09:00:00.000Z'),series(999,now,'another-db'),
   series(25,now),series(-1,now)]};
 const record=usage.latestSample(body,project);
 assert.deepEqual(record,{bytes:25,sampled_at:now});
 assert.equal(usage.latestSample({timeSeries:[]},project),null);
});
test('Read-only OAuth and Monitoring query never expose credentials to browser',async()=>{
 const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
 const credentials={client_email:'testing@example.iam.gserviceaccount.com',
   private_key:privateKey.export({type:'pkcs8',format:'pem'})};
 let called=0;
 const fake=async(url,init)=>{
   called++;
   if(called===1){
     assert.equal(url,'https://oauth2.googleapis.com/token');
     assert.match(init.body,/assertion=/);
     return{ok:true,json:async()=>({access_token:'test-access-token'})};
   }
   const target=new URL(url);
   assert.equal(target.host,'monitoring.googleapis.com');
   assert(target.pathname.includes('/projects/'+project+'/timeSeries'));
   assert(target.searchParams.get('filter').includes('storage/data_and_index_storage_bytes'));
   assert(target.searchParams.get('filter').includes('database_id="(default)"'));
   assert.equal(target.searchParams.get('view'),'FULL');
   assert.equal(init.headers.Authorization,'Bearer test-access-token');
   return{ok:true,json:async()=>({timeSeries:[series(8*1048576)]})};
 };
 const result=await usage.requestStorage(project,credentials,now,fake);
 assert.equal(result.status,'ok');assert.equal(result.bytes,8*1048576);
 assert.equal(result.free_allowance_bytes,1024**3);assert.equal(called,2);
});
test('Poll at most four times daily when fresh, retry hourly on a failure',()=>{
 const success=usage.checkedSample({bytes:1,sampled_at:now},now);
 assert.equal(usage.shouldPoll(success,Date.parse(now)+5*3600000),false);
 assert.equal(usage.shouldPoll(success,Date.parse(now)+6*3600000),true);
 const error=usage.failed(null,now,'403');
 assert.equal(error.status,'unavailable');
 assert.equal(usage.shouldPoll(error,Date.parse(now)+30*60000),false);
 assert.equal(usage.shouldPoll(error,Date.parse(now)+3600000),true);
 const stale=usage.failed(success,'2026-12-14T17:00:00Z','permission denied');
 assert.equal(stale.status,'stale');assert.equal(stale.bytes,1);
 assert.equal(stale.checked_at,now);
 assert.equal(usage.shouldPoll(stale,Date.parse(stale.attempted_at)+1800000),false);
});
test('403 monitoring API diagnostics distinguish disabled API from IAM problems safely',async()=>{
 assert.equal(usage.monitoringReason({error:{details:[{reason:'SERVICE_DISABLED'}]}}),'SERVICE_DISABLED');
 assert.equal(usage.monitoringReason({error:{details:[{reason:'IAM_PERMISSION_DENIED'}]}}),'IAM_PERMISSION_DENIED');
 assert.equal(usage.monitoringReason({error:{message:'secret account info should not appear'}}),'UNSPECIFIED');
 assert.equal(usage.monitoringReason({error:{details:[{reason:'unsafe text with spaces'}]}}),'UNSPECIFIED');
 assert.equal(usage.matchesExpectedFirebaseIdentity({client_email:'firebase-adminsdk-fbsvc@'+project+'.iam.gserviceaccount.com'},project),true);
 assert.equal(usage.matchesExpectedFirebaseIdentity({client_email:'different@'+project+'.iam.gserviceaccount.com'},project),false);
 const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
 const credentials={client_email:'testing@example.iam.gserviceaccount.com',
  private_key:privateKey.export({type:'pkcs8',format:'pem'})};
 let attempt=0;
 const fetcher=async()=>++attempt===1?
  {ok:true,json:async()=>({access_token:'secret-access-token'})}:
  {ok:false,status:403,json:async()=>({error:{details:[{reason:'SERVICE_DISABLED'}],
    message:'do not expose this project secret'}})};
 await assert.rejects(usage.requestStorage(project,credentials,now,fetcher),
   e=>e.message==='Monitoring access denied (403; reason=SERVICE_DISABLED)'&&
       !e.message.includes('secret'));
});
test('Manual workflow and release pushes bypass retry delay; cron does not',()=>{
 const failure=usage.failed(null,now,'403');
 assert.equal(usage.shouldPoll(failure,Date.parse(now)+9*60000),false);
 assert.equal(usage.forceCheck('workflow_dispatch','manual'),true);
 assert.equal(usage.forceCheck('push','native'),true);
 assert.equal(usage.forceCheck('workflow_dispatch','external-cron'),false);
 assert.equal(usage.forceCheck('schedule','native'),false);
 assert.equal(usage.forceCheck('workflow_call','native'),false);
});
test('Bar shows real data vs one GiB free allowance, no fake numbers while disconnected',()=>{
 const timestamp=Date.parse(now),sample=usage.checkedSample({bytes:512*1048576,sampled_at:now},now);
 let m=widget.model(sample,timestamp);
 assert.equal(m.status,'ok');assert.equal(m.pct,50);assert.equal(m.label,'512 MiB / 1 GiB');
 assert.equal(m.severity,'normal');
 m=widget.model({...sample,bytes:950*1048576},timestamp);
 assert.equal(m.severity,'critical');
 m=widget.model({...sample,bytes:750*1048576},timestamp);
 assert.equal(m.severity,'warning');
 m=widget.model({},timestamp);
 assert.equal(m.status,'unknown');assert.equal(m.hasValue,false);assert.equal(m.fill,0);
 assert.match(m.label,/Not connected/);
 m=widget.model({...sample,status:'stale'},timestamp);
 assert.equal(m.severity,'stale');
 m=widget.model(sample,timestamp+25*3600000);
 assert.equal(m.severity,'stale');
});
test('UI rendering keeps one readable, aria-labeled progress indicator',()=>{
 const elements={};
 for(const id of ['db-storage-strip','db-storage-label','db-storage-track',
   'db-storage-fill','db-storage-note'])elements[id]={dataset:{},style:{},
     textContent:'',setAttribute(name,value){this[name]=value},
     removeAttribute(name){delete this[name]}};
 const dom={getElementById:id=>elements[id]};
 widget.render(usage.checkedSample({bytes:0,sampled_at:now},now),dom,Date.parse(now));
 assert.equal(elements['db-storage-track']['aria-valuenow'],'0');
 assert.match(elements['db-storage-label'].textContent,/0 KiB \/ 1 GiB/);
 widget.render({},dom,Date.parse(now));
 assert.equal(elements['db-storage-track']['aria-valuenow'],undefined);
 assert.equal(elements['db-storage-fill'].style.width,'0%');
 assert.equal(elements['db-storage-strip'].dataset.level,'unknown');
});
