/* Safe server-only Firestore storage meter.
 * Cloud Monitoring: firestore.googleapis.com/storage/data_and_index_storage_bytes
 * (default) database only. No per-document scans, no client credentials.
 * Storage reported by Cloud Monitoring is estimated and may lag billing.
 */
'use strict';
const crypto=require('node:crypto');
const BYTES_PER_GIB=1024**3;
const METRIC='firestore.googleapis.com/storage/data_and_index_storage_bytes';
const RESOURCE='firestore.googleapis.com/Database';
const POLL_OK_MS=6*3600000,POLL_RETRY_MS=3600000;
function validSample(record){
  return record&&record.status==='ok'&&Number.isSafeInteger(record.bytes)&&
    record.bytes>=0&&Number.isFinite(Date.parse(record.sampled_at||''))&&
    Number.isFinite(Date.parse(record.checked_at||''));
}
function shouldPoll(previous,nowMs=Date.now()){
  const previousAttempt=Date.parse(previous?.attempted_at||previous?.checked_at||'');
  if(!Number.isFinite(previousAttempt))return true;
  return nowMs-previousAttempt>=
    (validSample(previous)?POLL_OK_MS:POLL_RETRY_MS);
}
// A deliberate manual verification or a fresh code deployment should not
// remain blocked by a cached hourly retry delay after permissions were fixed.
// External cron dispatches retain the normal bounded sampling cadence.
function forceCheck(event,origin){
  return event==='push'||(event==='workflow_dispatch'&&origin==='manual');
}
function latestSample(body,project){
  const series=Array.isArray(body?.timeSeries)?body.timeSeries:[];
  let latest=null;
  for(const item of series){
    if(item?.metric?.type!==METRIC||item?.resource?.type!==RESOURCE)continue;
    if(item.resource.labels?.database_id!=='(default)')continue;
    if(item.resource.labels?.project_id&&item.resource.labels.project_id!==project)continue;
    for(const point of Array.isArray(item.points)?item.points:[]){
      const text=String(point?.value?.int64Value??'');
      if(!/^\d{1,18}$/.test(text))continue;
      const bytes=Number(text),at=String(point?.interval?.endTime||'');
      if(!Number.isSafeInteger(bytes)||!Number.isFinite(Date.parse(at)))continue;
      if(!latest||Date.parse(at)>Date.parse(latest.sampled_at))
        latest={bytes,sampled_at:new Date(at).toISOString()};
    }
  }
  return latest;
}
function checkedSample(sample,stamp){
  if(!sample)throw Error('Storage metric unavailable: no valid default-database sample');
  return {status:'ok',source:'cloud-monitoring',bytes:sample.bytes,
    sampled_at:sample.sampled_at,checked_at:stamp,attempted_at:stamp,
    free_allowance_bytes:BYTES_PER_GIB};
}
function failed(previous,stamp,cause='Monitoring data unavailable'){
  const last=validSample(previous)?previous:
    previous&&Number.isSafeInteger(previous.bytes)&&previous.bytes>=0&&
      Number.isFinite(Date.parse(previous.sampled_at||''))?previous:null;
  const reason=String(cause||'Unavailable').slice(0,115);
  return {status:last?'stale':'unavailable',source:'cloud-monitoring',
    ...(last?{bytes:last.bytes,sampled_at:last.sampled_at,checked_at:last.checked_at}:{}),
    attempted_at:stamp,free_allowance_bytes:BYTES_PER_GIB,
    reason};
}
// Only expose a boolean in GitHub logs; never log the service-account key,
// access token, sensitive Cloud Monitoring response body, or unrelated IAM users.
function matchesExpectedFirebaseIdentity(credentials,project){
  return String(credentials?.client_email||'')===
    'firebase-adminsdk-fbsvc@'+project+'.iam.gserviceaccount.com';
}
function monitoringReason(body){
  const details=Array.isArray(body?.error?.details)?body.error.details:[];
  const info=details.find(d=>d&&typeof d.reason==='string');
  const reason=String(info?.reason||'').trim();
  return /^[A-Z][A-Z0-9_]{2,63}$/.test(reason)?reason:'UNSPECIFIED';
}
function b64(obj){return Buffer.from(JSON.stringify(obj)).toString('base64url');}
async function requestStorage(project,credentials,stamp,fetcher=globalThis.fetch){
  if(!/^[a-z][a-z0-9-]{4,70}$/.test(project||''))throw Error('Invalid Firebase project');
  if(!credentials?.client_email||!credentials?.private_key)throw Error('Service account missing');
  if(typeof fetcher!=='function')throw Error('Fetch unavailable');
  const current=Math.floor(Date.now()/1000);
  const header=b64({alg:'RS256',typ:'JWT'});
  const claims=b64({iss:credentials.client_email,
    scope:'https://www.googleapis.com/auth/monitoring.read',
    aud:'https://oauth2.googleapis.com/token',iat:current,exp:current+300});
  const payload=header+'.'+claims;
  const sign=crypto.sign('RSA-SHA256',Buffer.from(payload),credentials.private_key).toString('base64url');
  const auth=await fetcher('https://oauth2.googleapis.com/token',{
    method:'POST',signal:AbortSignal.timeout(12000),
    headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion:payload+'.'+sign}).toString()});
  if(!auth.ok)throw Error('Monitoring authorization failed ('+auth.status+')');
  const token=await auth.json();
  if(typeof token?.access_token!=='string'||!token.access_token)throw Error('Monitoring token unavailable');
  const end=new Date(stamp),start=new Date(end.getTime()-48*3600000);
  if(!Number.isFinite(end.getTime()))throw Error('Invalid monitoring date');
  const params=new URLSearchParams({
    filter:'metric.type="'+METRIC+'" AND resource.type="'+RESOURCE+
      '" AND resource.labels.database_id="(default)"',
    'interval.startTime':start.toISOString(),
    'interval.endTime':end.toISOString(),view:'FULL',pageSize:'200'});
  const response=await fetcher('https://monitoring.googleapis.com/v3/projects/'+
    encodeURIComponent(project)+'/timeSeries?'+params,{
    headers:{Authorization:'Bearer '+token.access_token},signal:AbortSignal.timeout(12000)});
  if(!response.ok){
    if(response.status===403){
      // Cloud Monitoring distinguishes SERVICE_DISABLED from IAM_DENIED in
      // google.rpc.ErrorInfo, which is more actionable than HTTP 403 alone.
      // Log ONLY the enum-style reason, not the provider's error message.
      let reason='UNSPECIFIED';
      try{reason=monitoringReason(await response.json())}catch(e){}
      throw Error('Monitoring access denied (403; reason='+reason+')');
    }
    if(response.status===404)throw Error('Monitoring metric or API unavailable (404)');
    throw Error('Monitoring storage read failed ('+response.status+')');
  }
  const body=await response.json();
  return checkedSample(latestSample(body,project),stamp);
}
module.exports={BYTES_PER_GIB,METRIC,RESOURCE,POLL_OK_MS,POLL_RETRY_MS,
  validSample,shouldPoll,forceCheck,matchesExpectedFirebaseIdentity,monitoringReason,
  latestSample,checkedSample,failed,requestStorage};
