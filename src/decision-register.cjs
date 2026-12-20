/* Owner-restricted read-only decision coordination. Never publish source prose,
 * contacts, evidence URLs, credentials or original provider event IDs. */
'use strict';
const crypto=require('node:crypto');
const reviewContext=require('./review-context.cjs');
const actionMetadata=require('./action-metadata.cjs');
const REVIEW_CONTEXT_VERSION=1;
const TAB_DECISIONS='Decisions',TAB_ACTIONS='Actions',SCHEMA=3;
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
const rawTaskIdRx=/^[A-Za-z0-9_-]{5,90}$/;
const workstreams={custom:'custom','custom orders':'custom',guild:'guild','the guild':'guild',
 roadmap:'roadmap','product roadmap':'roadmap',improvements:'improvements',
 'improvement initiatives':'improvements',adhoc:'adhoc','ad hoc':'adhoc','ad hoc tasks':'adhoc'};
const decisionStates=new Set(['Pending','Approved','In progress','Waiting','Completed','Blocked','Skipped','Superseded']);
const actionStates=new Set(['Proposed','Approved','Executing','Verified','Blocked','Failed','Unknown outcome',
 'Skipped','Superseded','Deferred','Cancelled']);
const clean=(x,max=160)=>String(x??'').trim().slice(0,max);
const sha=x=>crypto.createHash('sha256').update(String(x)).digest('hex');
function iso(x){
 const v=clean(x,50),m=/^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.exec(v);
 if(!m||Number(v.slice(11,13))>23||Number(v.slice(14,16))>59||Number(v.slice(17,19))>59)return '';
 const d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));
 if(d.getUTCFullYear()!==+m[1]||d.getUTCMonth()!==+m[2]-1||d.getUTCDate()!==+m[3])return '';
 const ms=Date.parse(v);return Number.isFinite(ms)?new Date(ms).toISOString():'';
}
function timestamp(x){
 if(typeof x==='number'||/^\d{13}$/.test(String(x||''))){
  const n=Number(x);return n>0&&Number.isFinite(n)&&n<8640000000000000?new Date(n).toISOString():'';
 }
 return iso(x);
}
function normalizeStatus(value,allowed,aliases={}){
 const v=clean(value,45),alias=Object.prototype.hasOwnProperty.call(aliases,v.toLowerCase())?aliases[v.toLowerCase()]:'';
 return alias||[...allowed].find(x=>x.toLowerCase()===v.toLowerCase())||'';
}
function exactTaskKey(workstream,raw){
 const value=clean(raw,160);if(keyRx.test(value))return value;
 const stream=workstreams[clean(workstream,50).toLowerCase()];
 return stream&&rawTaskIdRx.test(value)?stream+':'+value:'';
}
function stable(value){
 if(Array.isArray(value))return value.map(stable);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])]));
 return value??null;
}
function taskEvidence(task,definitions){
 const updated=timestamp(task.date_updated||task.updated_at);
 const due=timestamp(task.due_date);
 const status=clean(task.status?.status??task.status,80).toLowerCase();
 const facts={status,updated,due,priority:task.priority?.id??task.priority??null,
  assignees:(task.assignees||[]).map(x=>String(x.id||'')).sort(),
  fields:(task.custom_fields||[]).map(x=>({id:String(x.id||''),value:stable(x.value)}))
    .sort((a,b)=>a.id.localeCompare(b.id)),
  dependencies:(task.dependencies||[]).map(x=>stable(x)).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))),
  parent:task.parent||null};
 return {fingerprint:sha(JSON.stringify(facts)),updated_at:updated,due_at:due,
  waiting_on:actionMetadata.waitingOn_(task,definitions),
  terminal:['done','complete','completed','closed','cancelled','canceled','archived'].includes(status)};
}
function verifiedTaskIndex(feeds={},definitions={}){
 const map=new Map();map.evidence=new Map();
 for(const stream of ['custom','guild','roadmap','improvements','adhoc']){
  for(const task of Array.isArray(feeds[stream])?feeds[stream]:[]){
   const id=clean(task?.id??task?.task_id,100);if(!rawTaskIdRx.test(id))continue;
   if(!map.has(id)){map.set(id,stream);map.evidence.set(id,taskEvidence(task,definitions[stream]));}
   else if(map.get(id)!==stream){map.set(id,'ambiguous');map.evidence.delete(id);}
  }
 }
 return map;
}
function parseReference(workstream,raw,taskIndex=null){
 const source=clean(workstream,50).toLowerCase(),stream=workstreams[source]||'',value=clean(raw,600);
 const origin=source==='gmail'?'gmail':source==='inventory'?'inventory':source==='slack'?'slack':'clickup';
 const hasGmailThread=source==='gmail'&&/(?:^|;)\s*Gmail\s+thread\s+[a-f0-9]{12,32}\s*(?=;|$)/i.test(value);
 const asKey=/^(custom|guild|roadmap|improvements|adhoc):([A-Za-z0-9_-]{5,90})$/.exec(value);
 const explicit=[...value.matchAll(/(?:^|;)\s*ClickUp(?:\s+task\b(?:\s+ID\b)?)?\s*[:#-]?\s*([A-Za-z0-9_-]{5,90})\s*(?=;|$)/gi)];
 // Supported existing form: exact task ID / exact thread or tracking ID.
 // A second task ID in a monitored feed makes this ambiguous, not a guessed join.
 const pair=/^([A-Za-z0-9_-]{5,90})\s*\/\s*([A-Za-z0-9_-]{5,90})$/.exec(value);
 const parent=/^([A-Za-z0-9_-]{5,90})\s*\(parent\s+[A-Za-z0-9_-]{5,90}\)$/i.exec(value);
 if(explicit.length>1||pair&&taskIndex instanceof Map&&taskIndex.has(pair[2]))
  return{key:'',status:'ambiguous',origin,hasGmailThread};
 const candidate=asKey?asKey[2]:explicit.length?explicit[0][1]:
  source==='gmail'&&pair?pair[1]:stream&&parent?parent[1]:
  (stream||source==='inventory')&&rawTaskIdRx.test(value)?value:'';
 if(!candidate)return{key:'',status:'unrecognized',origin,hasGmailThread};
 const declared=asKey?asKey[1]:stream;
 if(!(taskIndex instanceof Map)){
  const key=asKey?value:stream&&rawTaskIdRx.test(value)?stream+':'+value:'';
  return{key,status:key?'unverified_fixture':'unrecognized',origin,hasGmailThread};
 }
 const verified=taskIndex.get(candidate);
 if(verified==='ambiguous'||verified&&declared&&verified!==declared)
  return{key:'',status:'ambiguous',origin,hasGmailThread};
 if(!verified)return{key:'',status:'outside_five_feeds',origin,hasGmailThread};
 return{key:verified+':'+candidate,status:'verified',origin,hasGmailThread};
}
function checkHeaders(row,required){
 if(!Array.isArray(row)||required.some((h,i)=>clean(row[i],100)!==h))throw Error('REGISTER_LAYOUT_UNRECOGNIZED');
}
function empty(stamp,reason='not_configured'){
 return{status:'unavailable',reason,attempted_at:stamp,read_at:'',records:[],schema:SCHEMA,
  counts:{linked:0,unlinked:0,open:0,actions:0,cross_channel:0,external:0,ambiguous:0,gmail_threads:0}};
}
function maybeDue(raw,nowMs){
 const t=iso(raw),text=clean(raw,1200);
 const timeHint=/\b(today|tomorrow|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week|next month|in \d+ days?)\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*\d{1,2}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}\b/i.test(text);
 return !t?{kind:text?(timeHint?'ambiguous-time':'unstructured'):'none',due_at:''}:
  {kind:Date.parse(t)<=nowMs?'due':'future',due_at:t};
}
function leadOperation(raw){
 const s=clean(raw,100).toLowerCase();
 return /^gmail\b/.test(s)?'Gmail':/^slack\b/.test(s)?'Slack':/^clickup\b/.test(s)?'ClickUp':
  /^(inventory|reorder)\b/.test(s)?'Inventory':/^dashboard\b/.test(s)?'Dashboard':'Unspecified';
}
function bindEvidence(previous,current,verifiedAt,signature){
 // Anchors survive syncs and daily Reviewed resets. An unchanged read must not
 // acknowledge a previously observed change. Only a later verified outcome can.
 if(!current||!current.updated_at||!verifiedAt)return null;
 const verifiedMs=Date.parse(verifiedAt),sourceMs=Date.parse(current.updated_at);
 const reusable=previous?.anchor&&previous.verified_at===verifiedAt;
 const anchor=reusable?previous.anchor:sourceMs<=verifiedMs?current.fingerprint:'';
 const anchorSignature=reusable?previous.decision_signature:signature;
 return{anchor,current:current.fingerprint,verified_at:verifiedAt,
  task_updated_at:current.updated_at,task_due_at:current.due_at,
  decision_signature:anchorSignature,unchanged:!!anchor&&anchor===current.fingerprint&&anchorSignature===signature,
  terminal:current.terminal};
}
function project(valueRanges,stamp,previous=null,nowMs=Date.now(),taskIndex=null){
 if(!Array.isArray(valueRanges)||valueRanges.length!==2)throw Error('REGISTER_TABS_MISSING');
 const dv=valueRanges[0]?.values||[],av=valueRanges[1]?.values||[];
 checkHeaders(dv[0],decHeaders);checkHeaders(av[0],actionHeaders);
 if(dv.length>=501||av.length>=1001)throw Error('REGISTER_TOO_MANY_ROWS');
 const decisionMap=new Map(),actionsByDecision=new Map(),actionIds=new Set(),dedupes=new Set();
 for(const row of dv.slice(1)){
  if(!Array.isArray(row)||!row.some(x=>clean(x)))continue;
  const id=clean(row[0],90);if(!dIdRx.test(id)||decisionMap.has(id))throw Error('REGISTER_DECISION_IDS_INVALID');
  decisionMap.set(id,row);
 }
 for(const row of av.slice(1)){
  if(!Array.isArray(row)||!row.some(x=>clean(x)))continue;
  const id=clean(row[0],90),did=clean(row[1],90);
  if(!aIdRx.test(id)||actionIds.has(id)||!decisionMap.has(did))throw Error('REGISTER_ACTION_LINK_INVALID');
  actionIds.add(id);
  const status=normalizeStatus(row[8],actionStates,{canceled:'Cancelled'});
  if(!status)throw Error('REGISTER_ACTION_STATUS_UNKNOWN');
  const type=clean(row[4],100),proof=!!clean(row[10],200);
  const dedupe=clean(row[13],300),duplicate=!!dedupe&&dedupes.has(dedupe);
  if(dedupe)dedupes.add(dedupe);
  const entry={id,status,approvalRecorded:!!clean(row[9],200),verificationRecorded:status==='Verified'&&proof,
   isAcknowledgment:/acknowledg|reaction/i.test(type),
   substantive:!/clear|notification|mark.*read|read.state|reviewed|reaction|acknowledg/i.test(type),
   verifiedAt:status==='Verified'&&proof?iso(row[11]):'',revision:clean(row[2],50),dedupe,duplicate,
   assignedReply:/^(?:clickup )?threaded (?:comment|reply), assigned(?:\b|$)/i.test(type)&&/read back/i.test(clean(row[10],800)),
   confirmedReview:/^description \+ due$/i.test(type)&&/read back/i.test(clean(row[10],800)),
   result:clean(row[10],800),prerequisite:clean(row[12],500)};
  const items=actionsByDecision.get(did)||[];items.push(entry);actionsByDecision.set(did,items);
 }
 const dedupeCounts=new Map();
 for(const a of [...actionsByDecision.values()].flat())if(a.dedupe)dedupeCounts.set(a.dedupe,(dedupeCounts.get(a.dedupe)||0)+1);
 const prev=previous?.status==='ready'&&previous.schema===SCHEMA?new Map((previous.records||[]).map(r=>[r.id,r])):new Map();
 const records=[];
 for(const [id,row] of decisionMap){
  // These are source vocabulary aliases, not evidence of business completion.
  const status=normalizeStatus(row[4],decisionStates,{done:'Completed'});
  if(!status)throw Error('REGISTER_DECISION_STATUS_UNKNOWN');
  const reference=parseReference(row[1],row[2],taskIndex),key=reference.key,acts=actionsByDecision.get(id)||[];
  const signature=sha([clean(row[14],1600),clean(row[9],1600),clean(row[10],1600),clean(row[18],600),
   clean(row[21],1600),clean(row[15],200),clean(row[16],1200),status,...acts.map(a=>a.id+'|'+a.status+'|'+a.revision+'|'+a.dedupe)].join('\n'));
  const tally={proposed:0,approved:0,executing:0,verified:0,blocked:0,failed:0,unknown:0,deferred:0,cancelled:0};
  for(const a of acts){
   const t={Proposed:'proposed',Approved:'approved',Executing:'executing',Blocked:'blocked',Failed:'failed',
    'Unknown outcome':'unknown',Deferred:'deferred',Cancelled:'cancelled'}[a.status];
   if(t)tally[t]++;if(a.status==='Verified')tally[a.verificationRecorded?'verified':'unknown']++;
  }
  for(const action of acts)action.duplicate=!!action.dedupe&&dedupeCounts.get(action.dedupe)>1;
  const verifiedTimes=[iso(row[13]),...acts.filter(a=>a.substantive).map(a=>a.verifiedAt)].filter(t=>t&&Date.parse(t)<=nowMs+600000);
  const verifiedAt=verifiedTimes.sort().at(-1)||'';
  const fact=key&&taskIndex?.evidence?.get(key.split(':')[1]);
  const binding=bindEvidence(prev.get(id)?.binding,fact,verifiedAt,signature);
  const alt=clean(row[10],2000),owner=clean(row[15],100);
  // Persist only booleans and timestamps. A reply-gated proposal remains
  // proposed, not approved; an unmatched waiting owner is not inferred.
  const matchingOwner=reviewContext.ownerMatches(owner,fact?.waiting_on);
  const waitingName=String(fact?.waiting_on||'').trim().toLowerCase();
  const waitsForOwner=text=>['answer','reply','response'].some(word=>{
   const pre=String(text||'').toLowerCase();
   return pre.startsWith(waitingName+"'s "+word)||pre.startsWith(waitingName+'’s '+word);
  });
  const proposalGated=matchingOwner&&acts.filter(a=>a.status==='Proposed').every(a=>waitsForOwner(a.prerequisite));
  const latestProof=type=>acts.filter(a=>a[type]&&a.verifiedAt&&Date.parse(a.verifiedAt)<=nowMs&&
   (type!=='assignedReply'||a.result.toLowerCase().includes('assigned to '+waitingName))).map(a=>a.verifiedAt).sort().at(-1)||'';
  records.push({id,key,status,reference_status:reference.status,reference_origin:reference.origin,
   has_gmail_thread:reference.hasGmailThread,
   priority:['Critical','High','Normal','Low'].includes(clean(row[5],20))?clean(row[5],20):'Unspecified',
   confidence:['High','Medium','Low','Blocked'].includes(clean(row[7],20))?clean(row[7],20):'Unknown',
   risk:['Critical','High','Moderate','Low'].includes(clean(row[6],20))?clean(row[6],20):'Unknown',
   has_alternative:!!alt,has_preference:/prefer|override|option|alternative/i.test(alt),
   has_conflict:/conflict|contradic|disagree|mismatch/i.test(alt),has_evidence:!!clean(row[11],300),
   last_verified:iso(row[13]),updated_at:iso(row[23]),trigger:maybeDue(row[16],nowMs),actions:tally,
   lead_operation:leadOperation(row[17]),has_waiting_owner:!!owner&&!/^(none|nobody|unknown|unassigned|n\/a)$/i.test(owner),
   has_approved_reference:acts.some(a=>a.approvalRecorded),
   has_verified_acknowledgment:acts.some(a=>a.isAcknowledgment&&a.verificationRecorded),
   has_pending_acknowledgment:acts.some(a=>a.isAcknowledgment&&!['Verified','Skipped','Superseded','Cancelled'].includes(a.status)),
   has_substantive_outcome:acts.some(a=>a.substantive&&a.verificationRecorded),
   ...(matchingOwner?{waiting_owner_matches_source:true,proposals_wait_for_reply:proposalGated,
    trigger_waits_for_owner:waitsForOwner(row[16]),
    assigned_reply_verified_at:latestProof('assignedReply'),review_context_verified_at:latestProof('confirmedReview')}:{}),
   action_ids:acts.map(a=>a.id),duplicate_action_key:acts.some(a=>a.duplicate),
   binding,material_change:!!prev.get(id)&&prev.get(id).signature!==signature,signature});
 }
 if(records.length>300||actionIds.size>600)throw Error('REGISTER_TOO_MANY_ROWS');
 return{status:'ready',reason:'',schema:SCHEMA,review_context_version:REVIEW_CONTEXT_VERSION,attempted_at:stamp,read_at:stamp,records,
  counts:{linked:records.filter(r=>r.key).length,unlinked:records.filter(r=>!r.key).length,
   cross_channel:records.filter(r=>r.key&&r.reference_origin==='gmail').length,
   external:records.filter(r=>r.reference_status==='outside_five_feeds').length,
   ambiguous:records.filter(r=>r.reference_status==='ambiguous').length,
   gmail_threads:records.filter(r=>r.has_gmail_thread).length,
   open:records.filter(r=>!['Completed','Skipped','Superseded'].includes(r.status)).length,actions:actionIds.size}};
}
function publicSafe(summary){return summary;}
function token64(obj){return Buffer.from(JSON.stringify(obj)).toString('base64url');}
async function request(sheetId,credentials,stamp,previous=null,fetcher=globalThis.fetch,taskIndex=null){
 if(!/^[A-Za-z0-9_-]{20,90}$/.test(sheetId||''))throw Error('REGISTER_CONFIG_INVALID');
 if(!credentials?.client_email||!credentials?.private_key)throw Error('REGISTER_CREDENTIALS_MISSING');
 const now=Math.floor(Date.now()/1000);
 const assertion=token64({alg:'RS256',typ:'JWT'})+'.'+token64({iss:credentials.client_email,
  scope:'https://www.googleapis.com/auth/spreadsheets.readonly',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+300});
 const signature=crypto.sign('RSA-SHA256',Buffer.from(assertion),credentials.private_key).toString('base64url');
 const a=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(12000),
  headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({
   grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:assertion+'.'+signature}).toString()});
 if(!a.ok)throw Error('REGISTER_AUTH_UNAVAILABLE');const bearer=(await a.json())?.access_token;
 if(!bearer)throw Error('REGISTER_AUTH_UNAVAILABLE');
 const params=new URLSearchParams({valueRenderOption:'FORMATTED_VALUE'});
 params.append('ranges',"'"+TAB_DECISIONS+"'!A1:X501");params.append('ranges',"'"+TAB_ACTIONS+"'!A1:P1001");
 const response=await fetcher('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(sheetId)+
  '/values:batchGet?'+params.toString(),{headers:{Authorization:'Bearer '+bearer},signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('REGISTER_READ_UNAVAILABLE');
 return project((await response.json())?.valueRanges,stamp,previous,Date.now(),taskIndex);
}
function reason(error){
 const m=String(error?.message||'');
 if(m.includes('REGISTER_LAYOUT')||m.includes('REGISTER_TABS'))return'layout';
 if(m.includes('REGISTER_TOO_MANY'))return'coverage';
 if(m.includes('REGISTER_DECISION_STATUS'))return'decision_status';
 if(m.includes('REGISTER_ACTION_STATUS'))return'action_status';
 if(m.includes('REGISTER_DECISION')||m.includes('REGISTER_ACTION'))return'invalid_records';
 return'read_failed';
}
module.exports={TAB_DECISIONS,TAB_ACTIONS,SCHEMA,REVIEW_CONTEXT_VERSION,exactTaskKey,verifiedTaskIndex,parseReference,iso,maybeDue,
 project,empty,request,reason,publicSafe,decisionStates,actionStates,bindEvidence};
