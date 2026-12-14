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
// Diagnostics are finite enums only. Never forward Google API error messages,
// response bodies, project metadata, IAM principals or OAuth tokens to logs.
const MONITORING_REASONS=new Set([
  'SERVICE_DISABLED','IAM_PERMISSION_DENIED','ACCESS_TOKEN_SCOPE_INSUFFICIENT',
  'USER_PROJECT_DENIED','CONSUMER_INVALID','BILLING_DISABLED',
  'SERVICE_CONFIG_NOT_FOUND','SECURITY_POLICY_VIOLATED','API_KEY_SERVICE_BLOCKED',
  'PROJECT_NOT_FOUND','PERMISSION_DENIED','SERVICE_USAGE_DENIED'
]);
const MONITORING_STATUSES=new Set([
  'PERMISSION_DENIED','UNAUTHENTICATED','FAILED_PRECONDITION','NOT_FOUND',
  'RESOURCE_EXHAUSTED','INVALID_ARGUMENT','UNAVAILABLE'
]);
const LEGACY_REASONS=Object.freeze({
  accessNotConfigured:'API_NOT_CONFIGURED',
  insufficientPermissions:'INSUFFICIENT_PERMISSIONS',
  forbidden:'LEGACY_FORBIDDEN',
  billingNotEnabled:'BILLING_NOT_ENABLED'
});
function monitoringDiagnosis(body){
  const error=body?.error&&typeof body.error==='object'?body.error:{};
  const details=Array.isArray(error.details)?error.details:[];
  const rpc=MONITORING_STATUSES.has(error.status)?error.status:'UNKNOWN';
  const detail=details.find(d=>d&&MONITORING_REASONS.has(d.reason));
  const legacy=Array.isArray(error.errors)?error.errors.find(d=>
    d&&Object.prototype.hasOwnProperty.call(LEGACY_REASONS,d.reason)):null;
  const reason=detail?.reason||LEGACY_REASONS[legacy?.reason]||'UNSPECIFIED';
  const message=typeof error.message==='string'?error.message.slice(0,2000):'';
  let hint='NONE';
  if(/insufficient (?:authentication |oauth )?scopes?/i.test(message))hint='SCOPE_TEXT';
  else if(/(?:api|service|monitoring\.googleapis\.com).{0,160}(?:disabled|not enabled|not been used)|(?:disabled|not enabled).{0,80}(?:api|service)/i.test(message))hint='API_DISABLED_TEXT';
  else if(/monitoring\.timeSeries\.list/i.test(message))hint='TIMESERIES_PERMISSION_TEXT';
  else if(/billing.{0,80}(?:disabled|not enabled|required)/i.test(message))hint='BILLING_TEXT';
  else if(/does not have permission|permission denied|not authorized|access denied|forbidden/i.test(message))hint='PERMISSION_TEXT';
  else if(/project.{0,60}(?:not found|does not exist)/i.test(message))hint='PROJECT_TEXT';
  return {rpc,reason,hint,
    errorInfo:details.some(d=>d?.['@type']==='type.googleapis.com/google.rpc.ErrorInfo'),
    requiredPermission:details.some(d=>d?.metadata?.permission==='monitoring.timeSeries.list')};
}
function monitoringReason(body){return monitoringDiagnosis(body).reason;}
// A read-only second endpoint can distinguish a time-series-specific 403 from
// broader Monitoring API access. Probe only when Google provided no known reason.
// Do not read, store or print any metric descriptor response body.
async function diagnosticProbe(project,accessToken,fetcher){
  const query=new URLSearchParams({filter:'metric.type="'+METRIC+'"',pageSize:'1'});
  try{
    const response=await fetcher('https://monitoring.googleapis.com/v3/projects/'+
      encodeURIComponent(project)+'/metricDescriptors?'+query,{
      headers:{Authorization:'Bearer '+accessToken},signal:AbortSignal.timeout(12000)});
    return response?.ok?'OK':
      [400,401,403,404,429,500,503].includes(response?.status)?
        'HTTP_'+response.status:'HTTP_OTHER';
  }catch(e){return 'ERROR';}
}

/** One bounded, read-only minimal query to distinguish query-specific failures.
 * Same project, metric and token as the failing request, but no resource
 * filter and HEADERS only. Status is a fixed enum; never log the API body.
 */
async function minimalTimeSeriesProbe(project,accessToken,start,end,fetcher){
  const query=new URLSearchParams({filter:'metric.type="'+METRIC+'"',
    'interval.startTime':start.toISOString(),
    'interval.endTime':end.toISOString(),view:'HEADERS',pageSize:'1'});
  try{
    const response=await fetcher('https://monitoring.googleapis.com/v3/projects/'+
      encodeURIComponent(project)+'/timeSeries?'+query,{
      headers:{Authorization:'Bearer '+accessToken},signal:AbortSignal.timeout(12000)});
    return response?.ok?'OK':
      [400,401,403,404,429,500,503].includes(response?.status)?
        'HTTP_'+response.status:'HTTP_OTHER';
  }catch(e){return 'ERROR';}
}
/** One extra read-only comparator query, only on explicit diagnostic runs.
 * This asks for an unrelated Monitoring metric with the same bearer token.
 * The response body is never read or logged. A 200 only proves this other
 * time-series endpoint is accessible, not that Firestore bytes are available.
 */
async function controlTimeSeriesProbe(project,accessToken,start,end,fetcher){
  const query=new URLSearchParams({
    filter:'metric.type="compute.googleapis.com/instance/cpu/utilization"',
    'interval.startTime':start.toISOString(),
    'interval.endTime':end.toISOString(),view:'HEADERS',pageSize:'1'});
  try{
    const response=await fetcher('https://monitoring.googleapis.com/v3/projects/'+
      encodeURIComponent(project)+'/timeSeries?'+query,{
      headers:{Authorization:'Bearer '+accessToken},signal:AbortSignal.timeout(12000)});
    return response?.ok?'OK':
      [400,401,403,404,429,500,503].includes(response?.status)?
        'HTTP_'+response.status:'HTTP_OTHER';
  }catch(e){return 'ERROR';}
}
function b64(obj){return Buffer.from(JSON.stringify(obj)).toString('base64url');}
/**
 * One-shot, read-only effective-IAM check as the SAME sync service account.
 * The Resource Manager testIamPermissions API requires no extra IAM role,
 * but its OAuth token needs the narrow iam.test scope. Never print a token
 * or an unfiltered Google error response. Not a policy explanation.
 */
async function testMonitoringPermission(project,credentials,fetcher=globalThis.fetch){
  if(!/^[a-z][a-z0-9-]{4,70}$/.test(project||'')||
      !credentials?.client_email||!credentials?.private_key||
      typeof fetcher!=='function')return {status:'INVALID_CONFIG'};
  try{
    const current=Math.floor(Date.now()/1000);
    const header=b64({alg:'RS256',typ:'JWT'});
    const claims=b64({iss:credentials.client_email,
      scope:'https://www.googleapis.com/auth/iam.test',
      aud:'https://oauth2.googleapis.com/token',iat:current,exp:current+300});
    const payload=header+'.'+claims;
    const sign=crypto.sign('RSA-SHA256',Buffer.from(payload),
      credentials.private_key).toString('base64url');
    const auth=await fetcher('https://oauth2.googleapis.com/token',{
      method:'POST',signal:AbortSignal.timeout(12000),
      headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion:payload+'.'+sign}).toString()});
    if(!auth.ok)return {status:'OAUTH_ERROR'};
    const token=await auth.json();
    if(typeof token?.access_token!=='string'||!token.access_token)
      return {status:'OAUTH_ERROR'};
    const response=await fetcher('https://cloudresourcemanager.googleapis.com/v1/projects/'+
      encodeURIComponent(project)+':testIamPermissions',{
      method:'POST',signal:AbortSignal.timeout(12000),
      headers:{Authorization:'Bearer '+token.access_token,
        'Content-Type':'application/json'},
      body:JSON.stringify({permissions:[
        'monitoring.timeSeries.list','monitoring.metricDescriptors.list']})});
    if(!response.ok){
      return {status:[400,401,403,404,429,500,503].includes(response.status)?
        'HTTP_'+response.status:'HTTP_OTHER'};
    }
    const body=await response.json();
    // Google protobuf JSON omits an empty repeated permissions array: {} means
    // no requested permissions. Any other malformed body stays unclassified.
    if(!body||typeof body!=='object'||Array.isArray(body)||
        (body.permissions!==undefined&&!Array.isArray(body.permissions)))
      return {status:'BAD_RESPONSE'};
    const allowed=new Set(body.permissions||[]);
    return {status:'OK',
      timeSeriesGranted:allowed.has('monitoring.timeSeries.list'),
      descriptorGranted:allowed.has('monitoring.metricDescriptors.list')};
  }catch(e){return {status:'ERROR'};}
}

/**
 * One-shot diagnostic to compare known Monitoring OAuth scopes using the same
 * principal and a read-only HEADERS GET. No token is saved or returned. The
 * default production storage request remains monitoring.read only.
 * Only call this from deliberate verification runs after a 403.
 */
async function compareMonitoringScope(project,credentials,stamp,scopeName,fetcher=globalThis.fetch){
  if(!['monitoring','cloud-platform'].includes(scopeName)||
    !/^[a-z][a-z0-9-]{4,70}$/.test(project||'')||
    !credentials?.client_email||!credentials?.private_key||
    typeof fetcher!=='function')return 'INVALID_CONFIG';
  try{
    const now=Math.floor(Date.now()/1000),end=new Date(stamp);
    if(!Number.isFinite(end.getTime()))return 'INVALID_CONFIG';
    const start=new Date(end.getTime()-48*3600000);
    const hdr=b64({alg:'RS256',typ:'JWT'});
    const clm=b64({iss:credentials.client_email,
      scope:'https://www.googleapis.com/auth/'+scopeName,
      aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+300});
    const input=hdr+'.'+clm;
    const sig=crypto.sign('RSA-SHA256',Buffer.from(input),credentials.private_key).toString('base64url');
    const auth=await fetcher('https://oauth2.googleapis.com/token',{
      method:'POST',signal:AbortSignal.timeout(12000),
      headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion:input+'.'+sig}).toString()});
    if(!auth.ok)return 'OAUTH_ERROR';
    const token=await auth.json();
    if(typeof token?.access_token!=='string'||!token.access_token)
      return 'OAUTH_ERROR';
    // Control metric is intentionally unrelated to Firestore, as before.
    return await controlTimeSeriesProbe(project,token.access_token,start,end,fetcher);
  }catch(e){return 'ERROR';}
}
async function requestStorage(project,credentials,stamp,fetcher=globalThis.fetch,enableControlProbe=false){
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
      let body=null;
      try{body=await response.json()}catch(e){}
      const diagnostic=monitoringDiagnosis(body);
      const probe=diagnostic.reason==='UNSPECIFIED'?
        await diagnosticProbe(project,token.access_token,fetcher):'SKIPPED';
      const minimal=diagnostic.reason==='UNSPECIFIED'?
        await minimalTimeSeriesProbe(project,token.access_token,start,end,fetcher):'SKIPPED';
      // Run this last probe on explicit checks only, never each cron retry.
      const control=enableControlProbe&&diagnostic.reason==='UNSPECIFIED'?
        await controlTimeSeriesProbe(project,token.access_token,start,end,fetcher):'SKIPPED';
      throw Error('Monitoring denied (403; rpc='+diagnostic.rpc+
        '; reason='+diagnostic.reason+'; hint='+diagnostic.hint+
        '; info='+(diagnostic.errorInfo?'yes':'no')+
        '; permission='+(diagnostic.requiredPermission?'yes':'no')+
        '; descriptor='+probe+'; minimal='+minimal+'; control='+control+')');
    }
    if(response.status===404)throw Error('Monitoring metric or API unavailable (404)');
    throw Error('Monitoring storage read failed ('+response.status+')');
  }
  const body=await response.json();
  return checkedSample(latestSample(body,project),stamp);
}
module.exports={BYTES_PER_GIB,METRIC,RESOURCE,POLL_OK_MS,POLL_RETRY_MS,
  validSample,shouldPoll,forceCheck,matchesExpectedFirebaseIdentity,
  monitoringDiagnosis,monitoringReason,diagnosticProbe,minimalTimeSeriesProbe,
  controlTimeSeriesProbe,testMonitoringPermission,compareMonitoringScope,
  latestSample,checkedSample,failed,requestStorage};
