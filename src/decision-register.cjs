/* Private read-only Shared Decision Register projection.
 * Never publish source rows, names, message bodies, evidence URLs or credentials.
 * Missing service-account access is fail-closed and cannot break ClickUp sync.
 */
'use strict';
const crypto=require('node:crypto');
const TAB_DECISIONS='Decisions',TAB_ACTIONS='Actions',SCHEMA=2;
const decHeaders=['Decision ID','Workstream','Entity key / exact task ID','Issue / decision needed','Status',
 'Priority','Risk','Confidence','Approval readiness','Recommendation','Alternative / preference / conflict',
 'Evidence links','Governing rule / evidence gap','Last verified (ISO 8601)',
 'Source event / revision IDs','Waiting on','Next trigger / due (with zone)',
 'Lead operation','User decision','Override scope','Feedback type','Outcome / next step',
 'Created at (ISO 8601)','Updated at (ISO 8601)'];
const actionHeaders=['Action ID','Decision ID','Proposal revision','Approval label',
 'Action type','Exact target / recipient','Proposed scope / exact delta','Evidence / rule link',
 'Action status','Approval reference / time','Verified result / proof link',
 'Last attempt / verify time','Prerequisite / next trigger','Deduplication key',
 'Lead operation','Gap / note'];
const keyRx=/^(custom|guild|roadmap|improvements|adhoc):[A-Za-z0-9_-]{1,90}$/;
const dIdRx=/^D-\d{8}-[A-Za-z0-9_-]{1,55}$/;
const aIdRx=/^[A-Za-z0-9_-]{8,90}$/;
const workstreams={
 'custom':'custom','custom orders':'custom','guild':'guild','the guild':'guild',
 'roadmap':'roadmap','product roadmap':'roadmap','improvements':'improvements',
 'improvement initiatives':'improvements','adhoc':'adhoc','ad hoc':'adhoc',
 'ad hoc tasks':'adhoc'
};
const decisionStates=new Set(['Pending','Approved','In progress','Waiting','Completed',
 'Blocked','Skipped','Superseded']);
const actionStates=new Set(['Proposed','Approved','Executing','Verified','Blocked','Failed',
 'Unknown outcome','Skipped','Superseded','Deferred']);
const clean=(x,max=160)=>String(x??'').trim().slice(0,max);
const sha=x=>crypto.createHash('sha256').update(String(x)).digest('hex');
const iso=x=>{const v=clean(x,45);return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:(?:\d{2})(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():'';};
function exactTaskKey(workstream,raw){
 const value=clean(raw,160);
 if(keyRx.test(value))return value;
 const stream=workstreams[clean(workstream,50).toLowerCase()];
 if(stream&&/^[A-Za-z0-9_-]{5,90}$/.test(value))return stream+':'+value;
 return ''; // Never infer from a name, email thread, free-text or supplier identifier.
}
const rawTaskIdRx=/^[A-Za-z0-9_-]{5,90}$/;
const approvedStreams=new Set(['custom','guild','roadmap','improvements','adhoc']);
// Use the five ALREADY-fetched ClickUp feeds for membership verification.
// Never make a sixth task API call or infer stream identity from names.
function verifiedTaskIndex(feeds={}){
 const map=new Map();
 for(const stream of approvedStreams){
   for(const task of Array.isArray(feeds[stream])?feeds[stream]:[]){
     const id=clean(task?.id??task?.task_id,100);
     if(!rawTaskIdRx.test(id))continue;
     if(!map.has(id))map.set(id,stream);
     else if(map.get(id)!==stream)map.set(id,'ambiguous');
   }
 }
 return map;
}
// An external entry may explicitly cite an exact ClickUp task ID alongside
// its Gmail thread. This is an ID link, NOT a claim that Gmail was re-read.
// Inventory tasks outside the five tracked feeds remain external only.
function parseReference(workstream,raw,taskIndex=null){
 const stream=workstreams[clean(workstream,50).toLowerCase()]||'';
 const source=clean(workstream,50).toLowerCase();
 const value=clean(raw,220);
 const hasGmailThread=source==='gmail'&&
   /(?:^|;)\s*Gmail\s+thread\s+[a-f0-9]{12,32}\s*(?=;|$)/i.test(value);
 const asKey=/^(custom|guild|roadmap|improvements|adhoc):([A-Za-z0-9_-]{5,90})$/.exec(value);
 const explicit=[...value.matchAll(/(?:^|;)\s*ClickUp(?:\s+task\b(?:\s+ID\b)?)?\s*[:#-]?\s*([A-Za-z0-9_-]{5,90})\s*(?=;|$)/gi)];
 const origin=source==='gmail'?'gmail':source==='inventory'?'inventory':'clickup';
 if(explicit.length>1)return{key:'',status:'ambiguous',origin,hasGmailThread};
 const candidate=asKey?asKey[2]:
   explicit.length===1?explicit[0][1]:
   (stream||source==='inventory')&&rawTaskIdRx.test(value)?value:'';
 const declared=asKey?asKey[1]:stream;
 if(!candidate)return{key:'',status:'unrecognized',origin,hasGmailThread};
 // Tests and offline fixtures can call this without a source index; production
 // always supplies the five-feed index so a raw source field is NOT trusted.
 if(!(taskIndex instanceof Map)){
   const key=asKey?value:stream&&rawTaskIdRx.test(value)?stream+':'+value:'';
   return{key,status:key?'unverified_fixture':'unrecognized',origin,hasGmailThread};
 }
 const verified=taskIndex.get(candidate);
 if(verified==='ambiguous'||(verified&&declared&&declared!==verified))
   return{key:'',status:'ambiguous',origin,hasGmailThread};
 if(!verified)return{key:'',status:'outside_five_feeds',origin,hasGmailThread};
 return{key:verified+':'+candidate,status:'verified',origin,hasGmailThread};
}
function checkHeaders(row,required){
 if(!Array.isArray(row)||required.some((h,i)=>clean(row[i],100)!==h))
   throw Error('REGISTER_LAYOUT_UNRECOGNIZED');
}
function empty(stamp,reason='not_configured'){
 return{status:'unavailable',reason,attempted_at:stamp,read_at:'',
   records:[],counts:{linked:0,unlinked:0,open:0,actions:0,cross_channel:0,external:0,ambiguous:0,gmail_threads:0},schema:SCHEMA};
}
function maybeDue(raw,nowMs){
 const t=iso(raw); if(!t)return {kind:clean(raw,500)?'unstructured':'none',due_at:''};
 // An explicit future trigger must never be called overdue.
 return{kind:Date.parse(t)<=nowMs?'due':'future',due_at:t};
}
function project(valueRanges,stamp,previous=null,nowMs=Date.now(),taskIndex=null){
 if(!Array.isArray(valueRanges)||valueRanges.length!==2)throw Error('REGISTER_TABS_MISSING');
 const dv=valueRanges[0]?.values||[],av=valueRanges[1]?.values||[];
 checkHeaders(dv[0],decHeaders);checkHeaders(av[0],actionHeaders);
 if(dv.length>=501||av.length>=1001)throw Error('REGISTER_TOO_MANY_ROWS');
 const decisionMap=new Map(),actionsByDecision=new Map(),actionIds=new Set();
 for(const [i,row] of dv.slice(1).entries()){
   if(!Array.isArray(row)||!row.some(x=>clean(x)))continue;
   const id=clean(row[0],90);
   if(!dIdRx.test(id)||decisionMap.has(id))throw Error('REGISTER_DECISION_IDS_INVALID');
   decisionMap.set(id,{row,index:i+2});
 }
 for(const row of av.slice(1)){
   if(!Array.isArray(row)||!row.some(x=>clean(x)))continue;
   const aid=clean(row[0],90),did=clean(row[1],90);
   if(!aIdRx.test(aid)||actionIds.has(aid)||!decisionMap.has(did))
     throw Error('REGISTER_ACTION_LINK_INVALID');
   actionIds.add(aid);
   const status=clean(row[8],40);
   if(!actionStates.has(status))throw Error('REGISTER_ACTION_STATUS_UNKNOWN');
   const entry={status,approvalRecorded:!!clean(row[9],200),
     verificationRecorded:status==='Verified'&&!!clean(row[10],200),
     isAcknowledgment:/acknowledg|reaction|reply/i.test(clean(row[4],70)),
     revision:clean(row[2],50),dedupe:clean(row[13],120)};
   const items=actionsByDecision.get(did)||[];items.push(entry);actionsByDecision.set(did,items);
 }
 const prev=previous?.status==='ready'?new Map((previous.records||[]).map(r=>[r.id,r])):new Map();
 const records=[],actionTotal=actionIds.size;
 for(const [id,{row}] of decisionMap){
   const status=clean(row[4],40);
   if(!decisionStates.has(status))throw Error('REGISTER_DECISION_STATUS_UNKNOWN');
   const reference=parseReference(row[1],row[2],taskIndex);
   const key=reference.key,acts=actionsByDecision.get(id)||[];
   const signature=sha([clean(row[14],1200),clean(row[9],1200),
     clean(row[10],1200),clean(row[18],300),clean(row[21],1000),status,
     ...acts.map(a=>a.status+'|'+a.revision+'|'+a.dedupe)].join('\n'));
   const previousRecord=prev.get(id);
   const due=maybeDue(row[16],nowMs);
   const tally={proposed:0,approved:0,executing:0,verified:0,blocked:0,
     failed:0,unknown:0,deferred:0};
   for(const a of acts){
     if(a.status==='Proposed')tally.proposed++;
     if(a.status==='Approved')tally.approved++;
     if(a.status==='Executing')tally.executing++;
     if(a.status==='Verified'&&a.verificationRecorded)tally.verified++;
     if(a.status==='Verified'&&!a.verificationRecorded)tally.unknown++;
     if(a.status==='Blocked')tally.blocked++;
     if(a.status==='Failed')tally.failed++;
     if(a.status==='Unknown outcome')tally.unknown++;
     if(a.status==='Deferred')tally.deferred++;
   }
   // Alternative details, evidence URLs, recipients and free text NEVER leave server memory.
   const alt=clean(row[10],2000);
   const decision={id,key,status,reference_status:reference.status,
     reference_origin:reference.origin,has_gmail_thread:reference.hasGmailThread,priority:['Critical','High','Normal','Low'].includes(clean(row[5],20))?
       clean(row[5],20):'Unspecified',
     confidence:['High','Medium','Low','Blocked'].includes(clean(row[7],20))?
       clean(row[7],20):'Unknown',
     risk:['Critical','High','Moderate','Low'].includes(clean(row[6],20))?
       clean(row[6],20):'Unknown',
     has_alternative:!!alt,has_preference:/prefer|override|option|alternative/i.test(alt),
     has_conflict:/conflict|contradic|disagree|mismatch/i.test(alt),
     has_evidence:!!clean(row[11],300),last_verified:iso(row[13]),
     updated_at:iso(row[23]),trigger:due,actions:tally,
     has_approved_reference:acts.some(a=>a.approvalRecorded),
     has_verified_acknowledgment:acts.some(a=>a.isAcknowledgment&&a.verificationRecorded),
     material_change:!!previousRecord&&previousRecord.signature!==signature,
     signature};
   records.push(decision);
 }
 if(records.length>300||actionTotal>600)throw Error('REGISTER_TOO_MANY_ROWS');
 return{status:'ready',reason:'',schema:SCHEMA,attempted_at:stamp,read_at:stamp,
   records,counts:{linked:records.filter(r=>r.key).length,
     unlinked:records.filter(r=>!r.key).length,
     cross_channel:records.filter(r=>r.key&&r.reference_origin==='gmail').length,
     external:records.filter(r=>r.reference_status==='outside_five_feeds').length,
     ambiguous:records.filter(r=>r.reference_status==='ambiguous').length,
     gmail_threads:records.filter(r=>r.has_gmail_thread).length,
     open:records.filter(r=>!['Completed','Skipped','Superseded'].includes(r.status)).length,
     actions:actionTotal}};
}
function publicSafe(summary){
 // Projection has no raw links, names, recommendations, message bodies or source URLs.
 // Signatures and IDs are only delivered in the owner-restricted Firestore document.
 return summary;
}
function token64(obj){return Buffer.from(JSON.stringify(obj)).toString('base64url');}
async function request(sheetId,credentials,stamp,previous=null,fetcher=globalThis.fetch,taskIndex=null){
 if(!/^[A-Za-z0-9_-]{20,90}$/.test(sheetId||''))throw Error('REGISTER_CONFIG_INVALID');
 if(!credentials?.client_email||!credentials?.private_key)throw Error('REGISTER_CREDENTIALS_MISSING');
 const now=Math.floor(Date.now()/1000);
 const assertion=token64({alg:'RS256',typ:'JWT'})+'.'+token64({
  iss:credentials.client_email,scope:'https://www.googleapis.com/auth/spreadsheets.readonly',
  aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+300});
 const signature=crypto.sign('RSA-SHA256',Buffer.from(assertion),credentials.private_key).toString('base64url');
 const a=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',
  signal:AbortSignal.timeout(12000),headers:{'Content-Type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:assertion+'.'+signature}).toString()});
 if(!a.ok)throw Error('REGISTER_AUTH_UNAVAILABLE');
 const bearer=(await a.json())?.access_token;
 if(!bearer)throw Error('REGISTER_AUTH_UNAVAILABLE');
 const path='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(sheetId)+'/values:batchGet';
 const params=new URLSearchParams({valueRenderOption:'FORMATTED_VALUE'});
 params.append('ranges',"'"+TAB_DECISIONS+"'!A1:X501");
 params.append('ranges',"'"+TAB_ACTIONS+"'!A1:P1001");
 const response=await fetcher(path+'?'+params.toString(),{headers:{Authorization:'Bearer '+bearer},
  signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('REGISTER_READ_UNAVAILABLE');
 const valueRanges=(await response.json())?.valueRanges;
 return project(valueRanges,stamp,previous,Date.now(),taskIndex);
}
function reason(error){
 const m=String(error?.message||'');
 if(m.includes('REGISTER_LAYOUT')||m.includes('REGISTER_TABS'))return'layout';
 if(m.includes('REGISTER_TOO_MANY'))return'coverage';
 if(m.includes('REGISTER_DECISION')||m.includes('REGISTER_ACTION'))return'invalid_records';
 return'read_failed'; // Never expose Google API errors, identities or URLs.
}
module.exports={TAB_DECISIONS,TAB_ACTIONS,SCHEMA,exactTaskKey,verifiedTaskIndex,
 parseReference,iso,maybeDue,project,empty,request,reason,publicSafe,decisionStates,actionStates};
