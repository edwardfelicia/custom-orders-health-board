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
   e=>e.message.includes('Monitoring denied (403;')&&
       e.message.includes('reason=SERVICE_DISABLED')&&
       e.message.includes('descriptor=SKIPPED')&&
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

test('403 classifies structured, legacy and text hints without leaking raw errors',()=>{
 const diagnostic=usage.monitoringDiagnosis;
 assert.deepEqual(diagnostic({error:{status:'PERMISSION_DENIED',details:[{
   '@type':'type.googleapis.com/google.rpc.ErrorInfo',reason:'IAM_PERMISSION_DENIED',
   metadata:{permission:'monitoring.timeSeries.list',consumer:'secret-project'}}]}}),{
   rpc:'PERMISSION_DENIED',reason:'IAM_PERMISSION_DENIED',hint:'NONE',
   errorInfo:true,requiredPermission:true});
 assert.equal(diagnostic({error:{errors:[{reason:'accessNotConfigured'}]}}).reason,'API_NOT_CONFIGURED');
 assert.equal(diagnostic({error:{errors:[{reason:'insufficientPermissions'}]}}).reason,'INSUFFICIENT_PERMISSIONS');
 assert.equal(diagnostic({error:{message:'Permission monitoring.timeSeries.list denied on resource project secret'}}).hint,'TIMESERIES_PERMISSION_TEXT');
 assert.equal(diagnostic({error:{message:'Cloud Monitoring API has not been used in project 999 before or it is disabled'}}).hint,'API_DISABLED_TEXT');
 assert.equal(diagnostic({error:{message:'Request had insufficient authentication scopes'}}).hint,'SCOPE_TEXT');
 assert.equal(diagnostic({error:{status:'surprising secret',details:[{reason:'SURPRISING_SECRET'}]}}).reason,'UNSPECIFIED');
 assert.equal(diagnostic({error:{status:'surprising secret',details:[{reason:'SURPRISING_SECRET'}]}}).rpc,'UNKNOWN');
});
test('ambiguous 403 probes only read-only metric descriptors, never logs response body',async()=>{
 const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
 const credentials={client_email:'testing@example.iam.gserviceaccount.com',
   private_key:privateKey.export({type:'pkcs8',format:'pem'})};
 const urls=[];
 const fetcher=async(url,init)=>{
   urls.push(url);
   if(url.includes('oauth2.googleapis.com'))return {ok:true,json:async()=>({access_token:'fake-secret-token'})};
   assert.equal(init.headers.Authorization,'Bearer fake-secret-token');
   if(url.includes('/timeSeries?')){
     const query=new URL(url);
     if(query.searchParams.get('view')==='HEADERS'){
       assert.equal(query.searchParams.get('pageSize'),'1');
       assert.equal(query.searchParams.get('filter'),'metric.type="'+usage.METRIC+'"');
     }
     return {ok:false,status:403,json:async()=>({
       error:{status:'PERMISSION_DENIED',message:'Forbidden to access secret internal project'}})};
   }
   assert(url.includes('/metricDescriptors?'));
   const query=new URL(url);
   assert.equal(query.searchParams.get('pageSize'),'1');
   return {ok:true,json:async()=>{throw Error('Do not read probe response data');}};
 };
 await assert.rejects(usage.requestStorage(project,credentials,now,fetcher),error=>
   error.message.includes('rpc=PERMISSION_DENIED')&&
   error.message.includes('reason=UNSPECIFIED')&&
   error.message.includes('descriptor=OK')&&
   error.message.includes('minimal=HTTP_403')&&
   !error.message.includes('secret'));
 assert.equal(urls.length,4);
});
test('ambiguous 403 probe failures are classified safely and remain optional',async()=>{
 const result=await usage.diagnosticProbe(project,'secret-token',async()=>({
   ok:false,status:403,json:async()=>({secret:'sensitive'})}));
 assert.equal(result,'HTTP_403');
 assert.equal(await usage.diagnosticProbe(project,'secret-token',async()=>{throw Error('private token');}),'ERROR');
});

test('IAM self-check uses narrowly scoped OAuth and reads only two permissions',async()=>{
 const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
 const credentials={client_email:'testing@example.iam.gserviceaccount.com',
   private_key:privateKey.export({type:'pkcs8',format:'pem'})};
 let calls=0;
 const fetcher=async(url,init)=>{
   calls++;
   if(calls===1){
     assert.equal(url,'https://oauth2.googleapis.com/token');
     const assertion=new URLSearchParams(init.body).get('assertion');
     const scope=JSON.parse(Buffer.from(assertion.split('.')[1],'base64url').toString()).scope;
     assert.equal(scope,'https://www.googleapis.com/auth/iam.test');
     return {ok:true,json:async()=>({access_token:'private-token'})};
   }
   assert.equal(url,'https://cloudresourcemanager.googleapis.com/v1/projects/'+project+':testIamPermissions');
   assert.equal(init.method,'POST');
   assert.equal(init.headers.Authorization,'Bearer private-token');
   assert.deepEqual(JSON.parse(init.body).permissions,[
     'monitoring.timeSeries.list','monitoring.metricDescriptors.list']);
   return {ok:true,json:async()=>({permissions:['monitoring.metricDescriptors.list']})};
 };
 const result=await usage.testMonitoringPermission(project,credentials,fetcher);
 assert.deepEqual(result,{status:'OK',timeSeriesGranted:false,descriptorGranted:true});
 assert.equal(calls,2);
});
test('IAM self-check treats empty protobuf response as denied, errors as unknown',async()=>{
 const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
 const credentials={client_email:'testing@example.iam.gserviceaccount.com',
   private_key:privateKey.export({type:'pkcs8',format:'pem'})};
 const fake=body=>async(url)=>{
   if(url.includes('oauth2.googleapis.com'))
     return {ok:true,json:async()=>({access_token:'secret-token'})};
   return {ok:true,json:async()=>body};
 };
 assert.deepEqual(await usage.testMonitoringPermission(project,credentials,fake({})),
   {status:'OK',timeSeriesGranted:false,descriptorGranted:false});
 assert.deepEqual(await usage.testMonitoringPermission(project,credentials,
   fake({permissions:['monitoring.timeSeries.list','monitoring.metricDescriptors.list']})),
   {status:'OK',timeSeriesGranted:true,descriptorGranted:true});
 assert.equal((await usage.testMonitoringPermission(project,credentials,
   fake({permissions:'malformed sensitive data'}))).status,'BAD_RESPONSE');
 const failure=async(url)=>url.includes('oauth2.googleapis.com')?
   {ok:true,json:async()=>({access_token:'sensitive'})}:
   {ok:false,status:403,json:async()=>({message:'Never log this token'})};
 assert.deepEqual(await usage.testMonitoringPermission(project,credentials,failure),
   {status:'HTTP_403'});
 assert.deepEqual(await usage.testMonitoringPermission(project,credentials,
   async()=>{throw Error('secret network error')}),{status:'ERROR'});
});

test('minimal time-series diagnostic only lists headers and safely classifies access',async()=>{
 const start=new Date(Date.parse(now)-48*3600000),end=new Date(now);
 const accepted=await usage.minimalTimeSeriesProbe(project,'token',start,end,
   async(url,init)=>{
     const target=new URL(url);
     assert.equal(target.pathname,'/v3/projects/'+project+'/timeSeries');
     assert.equal(target.searchParams.get('view'),'HEADERS');
     assert.equal(target.searchParams.get('pageSize'),'1');
     assert.equal(target.searchParams.get('filter'),'metric.type="'+usage.METRIC+'"');
     assert.equal(init.headers.Authorization,'Bearer token');
     return {ok:true,json:async()=>{throw Error('Do not read diagnostics body');}};
   });
 assert.equal(accepted,'OK');
 assert.equal(await usage.minimalTimeSeriesProbe(project,'token',start,end,
   async()=>{throw Error('secret')}),'ERROR');
});

test('unrelated Monitoring control probe uses HEADERS and never reads response bodies',async()=>{
 const start=new Date(Date.parse(now)-48*3600000),end=new Date(now);
 const result=await usage.controlTimeSeriesProbe(project,'secret-control-token',start,end,
  async(url,init)=>{
   const target=new URL(url);
   assert.equal(target.pathname,'/v3/projects/'+project+'/timeSeries');
   assert.equal(target.searchParams.get('filter'),
     'metric.type="compute.googleapis.com/instance/cpu/utilization"');
   assert.equal(target.searchParams.get('view'),'HEADERS');
   assert.equal(target.searchParams.get('pageSize'),'1');
   assert.equal(init.headers.Authorization,'Bearer secret-control-token');
   return {ok:true,json:async()=>{throw Error('No response body needed');}};
  });
 assert.equal(result,'OK');
 assert.equal(await usage.controlTimeSeriesProbe(project,'token',start,end,
  async()=>({ok:false,status:403,json:async()=>{throw Error('No parse');}})),'HTTP_403');
});

test('control probe is opt-in, only after an ambiguous Monitoring 403',async()=>{
 const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
 const credentials={client_email:'testing@example.iam.gserviceaccount.com',
  private_key:privateKey.export({type:'pkcs8',format:'pem'})};
 const calls=[];
 const fake=async(url)=>{
  calls.push(url);
  if(url.includes('oauth2.googleapis.com'))
   return {ok:true,json:async()=>({access_token:'secret-test-token'})};
  if(url.includes('/metricDescriptors?'))return {ok:true};
  if(url.includes('/timeSeries?'))return {ok:false,status:403,json:async()=>({
   error:{status:'PERMISSION_DENIED',message:'Private project'}})};
  throw Error('Unexpected URL');
 };
 await assert.rejects(usage.requestStorage(project,credentials,now,fake,true),
  e=>e.message.includes('control=HTTP_403')&&!e.message.includes('secret'));
 assert.equal(calls.filter(u=>u.includes('/timeSeries?')).length,3);
 assert(calls.at(-1).includes('compute.googleapis.com'));
 calls.length=0;
 await assert.rejects(usage.requestStorage(project,credentials,now,fake),
  e=>e.message.includes('control=SKIPPED'));
 assert.equal(calls.filter(u=>u.includes('/timeSeries?')).length,2);
});

test('alternative OAuth scope probe sends a GET only, never exposes the token',async()=>{
 const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
 const credentials={client_email:'testing@example.iam.gserviceaccount.com',
  private_key:privateKey.export({type:'pkcs8',format:'pem'})};
 for(const scopeName of ['monitoring','cloud-platform']){
  let calls=0;
  const fake=async(url,init)=>{
   calls++;
   if(calls===1){
    assert.equal(url,'https://oauth2.googleapis.com/token');
    const assertion=new URLSearchParams(init.body).get('assertion');
    const claim=JSON.parse(Buffer.from(assertion.split('.')[1],'base64url').toString());
    assert.equal(claim.scope,'https://www.googleapis.com/auth/'+scopeName);
    return {ok:true,json:async()=>({access_token:'private-access-token'})};
   }
   const target=new URL(url);
   assert.equal(target.pathname,'/v3/projects/'+project+'/timeSeries');
   assert.equal(target.searchParams.get('filter'),
    'metric.type="compute.googleapis.com/instance/cpu/utilization"');
   assert.equal(init.method,undefined);
   assert.equal(init.headers.Authorization,'Bearer private-access-token');
   return {ok:false,status:403,json:async()=>({sensitive:'never log'})};
  };
  const result=await usage.compareMonitoringScope(project,credentials,now,scopeName,fake);
  assert.equal(result,'HTTP_403');
  assert.equal(calls,2);
 }
});
test('alternative scope helper fails closed on invalid scope and OAuth errors',async()=>{
 assert.equal(await usage.compareMonitoringScope(project,{},now,'cloud-platform'),'INVALID_CONFIG');
 const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
 const credentials={client_email:'testing@example.iam.gserviceaccount.com',
  private_key:privateKey.export({type:'pkcs8',format:'pem'})};
 assert.equal(await usage.compareMonitoringScope(project,credentials,now,'unexpected-scope'),'INVALID_CONFIG');
 assert.equal(await usage.compareMonitoringScope(project,credentials,now,'monitoring',
  async()=>({ok:false,status:403,json:async()=>({secret:'never return'})})),'OAUTH_ERROR');
 assert.equal(await usage.compareMonitoringScope(project,credentials,now,'monitoring',
  async()=>{throw Error('private runtime failure')}),'ERROR');
});
