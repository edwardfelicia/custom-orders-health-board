const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const core=require('../src/decision-register.cjs'),view=require('../public/decision-register-view.js');
const read=name=>fs.readFileSync(path.join(__dirname,'../'+name),'utf8');
const stamp='2026-12-19T00:00:00.000Z',now=Date.parse(stamp);
const dh=['Decision ID','Workstream','Entity key / exact task ID','Issue / decision needed',
 'Status','Priority','Risk','Confidence','Approval readiness','Recommendation',
 'Alternative / preference / conflict','Evidence links','Governing rule / evidence gap',
 'Last verified (ISO 8601)','Source event / revision IDs','Waiting on',
 'Next trigger / due (with zone)','Lead operation','User decision','Override scope',
 'Feedback type','Outcome / next step','Created at (ISO 8601)','Updated at (ISO 8601)'];
const ah=['Action ID','Decision ID','Proposal revision','Approval label','Action type',
 'Exact target / recipient','Proposed scope / exact delta','Evidence / rule link',
 'Action status','Approval reference / time','Verified result / proof link',
 'Last attempt / verify time','Prerequisite / next trigger','Deduplication key','Lead operation','Gap / note'];
function row(header,values){const r=Array(header.length).fill('');for(const [key,v] of Object.entries(values)){
 const i=header.indexOf(key);assert(i>=0);r[i]=v;}return r;}
function fixture(){
 const decision=row(dh,{'Decision ID':'D-20261219-A','Workstream':'Ad hoc',
  'Entity key / exact task ID':'taskABC123','Issue / decision needed':'PRIVATE ISSUE TEST',
  'Status':'Pending','Priority':'High','Risk':'Moderate','Confidence':'Medium',
  'Recommendation':'PRIVATE RECOMMENDATION',
  'Alternative / preference / conflict':'Prefer alternative; conflict with evidence.',
  'Evidence links':'https://internal.example.test/sensitive-link',
  'Last verified (ISO 8601)':'2026-12-18T21:00:00+00:00',
  'Source event / revision IDs':'evt-123',
  'Next trigger / due (with zone)':'2026-12-18T23:00:00Z',
  'Created at (ISO 8601)':'2026-12-17T10:00:00Z',
  'Updated at (ISO 8601)':'2026-12-18T22:00:00Z'});
 const action=row(ah,{'Action ID':'D-20261219-A-A1','Decision ID':'D-20261219-A',
  'Proposal revision':'r1','Action type':'Acknowledgment reply',
  'Exact target / recipient':'PRIVATE RECIPIENT',
  'Action status':'Proposed','Deduplication key':'private/key'});
 return[{values:[dh.slice(),decision]},{values:[ah.slice(),action]}];
}
test('Protected projection uses exact IDs, no names, bodies, links, recipients or raw recommendations',()=>{
 const raw=fixture(),r=core.project(raw,stamp,null,now);
 assert.equal(r.status,'ready');assert.equal(r.records.length,1);
 assert.equal(r.records[0].key,'adhoc:taskABC123');
 assert.equal(r.records[0].trigger.kind,'due');
 assert.equal(r.records[0].actions.proposed,1);
 assert.equal(r.records[0].has_alternative,true);
 assert.equal(r.records[0].has_conflict,true);
 assert.equal(r.records[0].material_change,false);
 const serialized=JSON.stringify(r);
 for(const secret of ['PRIVATE ISSUE','PRIVATE RECOMMENDATION','PRIVATE RECIPIENT','sensitive-link','private/key','evt-123'])
   assert.equal(serialized.includes(secret),false,secret+' leaked in projection');
});
test('Unstructured events are not dates and non-ClickUp records cannot be guessed into task matches',()=>{
 const x=fixture();x[0].values[1][1]='Gmail';
 x[0].values[1][2]='Supplier Acme / task taskABC123';x[0].values[1][16]='When reply arrives';
 const out=core.project(x,stamp,null,now);
 assert.equal(out.records[0].key,'');
 assert.equal(out.records[0].trigger.kind,'unstructured');
 assert.equal(view.issueContext(out,'adhoc:taskABC123',now),null);
 assert.equal(core.maybeDue('2027-01-01T00:00:00-05:00',now).kind,'future');
 assert.equal(core.maybeDue('Dec 18 2026',now).kind,'unstructured');
 assert.equal(core.exactTaskKey('Gmail','taskABC123'),'');
 assert.equal(core.exactTaskKey('Ad hoc','taskABC123'),'adhoc:taskABC123');
 assert.equal(core.exactTaskKey('Ad hoc','task 123 - supplier'),'');
});
test('Prior source event revision change is surfaced but never grants approval or hides issues',()=>{
 const x=fixture(),r=core.project(x,stamp,null,now);
 const next=fixture();next[0].values[1][14]='evt-456';
 const out=core.project(next,stamp,r,now);
 assert.equal(out.records[0].material_change,true);
 const ctx=view.issueContext(out,'adhoc:taskABC123',now);
 assert.match(ctx.summary,/Existing registered decision/);
 assert(ctx.points.some(p=>/revision changed/.test(p)));
 assert(ctx.points.some(p=>/alternative/i.test(p)));
 assert(ctx.points.some(p=>/proposed/.test(p)));
 assert(!ctx.points.some(p=>/approved for execution/.test(p)));
});
test('Deferred, verified without proof, unknown outcome and multiple distinct decisions fail safe',()=>{
 const x=fixture();
 x[1].values.push(row(ah,{'Action ID':'D-20261219-A-A2',
  'Decision ID':'D-20261219-A','Action status':'Deferred'}));
 x[1].values.push(row(ah,{'Action ID':'D-20261219-A-A3',
  'Decision ID':'D-20261219-A','Action status':'Verified'}));
 const r=core.project(x,stamp,null,now);
 assert.equal(r.records[0].actions.deferred,1);
 assert.equal(r.records[0].actions.unknown,1);
 assert.equal(r.records[0].actions.verified,0);
 const ctx=view.issueContext(r,'adhoc:taskABC123',now);
 assert(ctx.points.some(p=>/Unknown\/unproven/.test(p)));
 assert(ctx.points.some(p=>/Deferred/.test(p)));
});
test('Unrecognized layout, missing relations, duplicate IDs and unknown statuses are rejected',()=>{
 const x=fixture();x[0].values[0][1]='Broken';assert.throws(()=>core.project(x,stamp),/LAYOUT/);
 const y=fixture();y[1].values[1][1]='D-20261219-NONEXISTENT';
 assert.throws(()=>core.project(y,stamp),/ACTION_LINK/);
 const z=fixture();z[0].values[1][4]='Deferred';
 assert.throws(()=>core.project(z,stamp),/DECISION_STATUS/);
 const q=fixture();q[0].values.push(q[0].values[1]);
 assert.throws(()=>core.project(q,stamp),/DECISION_IDS/);
});
test('Absent, stale, oversized and unauthorized references never suppress normal ClickUp review',()=>{
 const r=core.project(fixture(),stamp,null,now);
 assert.equal(view.state(null,now).status,'unavailable');
 assert.equal(view.state(core.empty(stamp),now).status,'unavailable');
 assert.equal(view.state(r,now+4*3600000).status,'stale');
 assert.equal(view.byTask(r,'adhoc:taskABC123',now+4*3600000).length,0);
 assert.match(view.summaryLabel(core.empty(stamp),now).text,/unavailable/);
 const bad={...r,records:[{id:'evil',key:'adhoc:taskABC123',status:'Approved'}]};
 assert.equal(view.state(bad,now).status,'unavailable');
});
test('One read-only Sheets batchGet and OAuth request; no raw source data logged',async()=>{
 const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:1024});
 const cred={client_email:'synthetic@synthetic.invalid',
  private_key:privateKey.export({type:'pkcs8',format:'pem'})};
 const urls=[],fetcher=async(url,opts)=>{
  urls.push({url,method:opts.method||'GET'});
  return url.includes('oauth2.googleapis.com/token')?
   {ok:true,json:async()=>({access_token:'synthetic-token'})}:
   {ok:true,json:async()=>({valueRanges:fixture()})};
 };
 const out=await core.request('synthetic-register-id-00000000',cred,stamp,null,fetcher);
 assert.equal(out.status,'ready');assert.equal(urls.length,2);
 assert.match(decodeURIComponent(urls[1].url),/'Decisions'!A1:X501/);
 assert.match(decodeURIComponent(urls[1].url),/'Actions'!A1:P1001/);
 assert.equal(urls[1].method,'GET');
 assert.doesNotMatch(JSON.stringify(urls),/PRIVATE ISSUE|sensitive-link/);
});
test('Client and server architecture keeps raw register out of broad board, public HTML and logs',()=>{
 const sync=read('scripts/sync.mjs'),rules=read('firestore.rules'),
  html=read('public/index.html'),auth=read('public/auth.js'),worker=read('public/sw.js');
 assert.match(sync,/decisionRegister\.request/);
 assert.match(sync,/batch\.set\(registerRef,privateDecisionData\)/);
 assert.match(sync,/no register records in the broad board/i);
 assert.match(rules,/match \/decisionRegisterSummary\/current/);
 assert.match(rules,/allow get: if approved\(\);/);
 assert.match(rules,/allow list, create, update, delete: if false;/);
 assert.match(auth,/getDecisionRegister: async/);
 assert.match(worker,/decision-register-view\.js/);
 assert.match(worker,/decision-register\.css/);
 assert.doesNotMatch(html,/1IlCz9f_KQXLBeKWhTaJQC5U1XRJNt8KQ1aR0xvI2SW0/);
 assert.doesNotMatch(sync,/1IlCz9f_KQXLBeKWhTaJQC5U1XRJNt8KQ1aR0xvI2SW0/);
});

test('Gmail decision with an explicit ClickUp ID links only when that exact ID is in a fetched feed',()=>{
 const idx=core.verifiedTaskIndex({
  custom:[{id:'taskABC123'}],guild:[{id:'guildTask01'}],
  roadmap:[],improvements:[],adhoc:[]});
 const src=fixture();const row=src[0].values[1];
 row[1]='Gmail';
 row[2]='Gmail thread 12ab34cd56ef78ab; ClickUp taskABC123; reference #A25';
 const out=core.project(src,stamp,null,now,idx);
 assert.equal(out.schema,2);
 assert.equal(out.records[0].key,'custom:taskABC123');
 assert.equal(out.records[0].reference_status,'verified');
 assert.equal(out.records[0].reference_origin,'gmail');
 assert.equal(out.records[0].has_gmail_thread,true);
 assert.deepEqual([out.counts.linked,out.counts.cross_channel,out.counts.unlinked],
   [1,1,0]);
 const json=JSON.stringify(out);
 assert.doesNotMatch(json,/12ab34cd56ef78ab|reference #A25|PRIVATE ISSUE/);
 // Missing from the five feeds does NOT become a false ClickUp task match.
 const missing=core.project(src,stamp,null,now,new Map());
 assert.equal(missing.records[0].key,'');
 assert.equal(missing.counts.external,1);
 assert.equal(view.issueContext(missing,'custom:taskABC123',now),null);
});
test('Inventory remains independently tracked outside the five dashboard workstreams',()=>{
 const idx=core.verifiedTaskIndex({custom:[{id:'taskABC123'}]});
 const src=fixture(),row=src[0].values[1];
 row[1]='Inventory';row[2]='inventoryTask100';
 const r=core.project(src,stamp,null,now,idx);
 assert.equal(r.records[0].key,'');
 assert.equal(r.records[0].reference_status,'outside_five_feeds');
 assert.equal(r.records[0].reference_origin,'inventory');
 assert.equal(r.counts.external,1);
 assert.equal(r.counts.unlinked,1);
 // Even a named customer match cannot substitute for a verified task ID.
 assert.equal(core.parseReference('Gmail',
   'Supplier name similar to taskABC123',idx).key,'');
});
test('Cross-stream ambiguity, conflicting declared scope and multiple ClickUp IDs fail closed',()=>{
 const idx=core.verifiedTaskIndex({custom:[{id:'taskABC123'}],
   guild:[{id:'taskABC123'}]});
 const ambiguous=core.parseReference('Gmail',
   'Gmail thread 12ab34cd56ef78ab; ClickUp taskABC123',idx);
 assert.equal(ambiguous.key,'');
 assert.equal(ambiguous.status,'ambiguous');
 const one=core.verifiedTaskIndex({custom:[{id:'taskABC123'}]});
 assert.equal(core.parseReference('Guild','taskABC123',one).status,'ambiguous');
 const multi=core.parseReference('Gmail',
   'ClickUp taskABC123; ClickUp taskABC999',one);
 assert.equal(multi.status,'ambiguous');assert.equal(multi.key,'');
 const anonymous=core.parseReference('Gmail','Gmail thread 12ab34cd56ef78ab',one);
 assert.equal(anonymous.key,'');assert.equal(anonymous.hasGmailThread,true);
});
test('Completed decision remains explicitly separate from live nonterminal ClickUp task',()=>{
 const src=fixture();src[0].values[1][4]='Completed';
 const matched=core.project(src,stamp,null,now);
 const live=view.issueContext(matched,'adhoc:taskABC123',now,
   {verified:true,status:'in progress',health:'red'});
 assert.equal(live.openTaskConflict,true);
 assert.match(live.points[0],/decision was marked Completed, but ClickUp task is still/);
 assert.match(live.points[0],/in progress/);
 const closed=view.issueContext(matched,'adhoc:taskABC123',now,
   {verified:true,status:'closed',health:'green'});
 assert.equal(closed.openTaskConflict,false);
 const unknown=view.issueContext(matched,'adhoc:taskABC123',now);
 assert.equal(unknown.openTaskConflict,false);
 const stale=view.issueContext(matched,'adhoc:taskABC123',now+4*3600000,
   {verified:true,status:'in progress',health:'red'});
 assert.equal(stale,null);
});
