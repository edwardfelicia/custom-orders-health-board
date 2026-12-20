const test=require('node:test'),assert=require('node:assert/strict');
const core=require('../src/decision-register.cjs');
const view=require('../public/decision-register-view.js');
const focus=require('../public/focus-queue.js');
const now=Date.parse('2026-12-20T06:00:00Z'),stamp=new Date(now).toISOString();
const verified='2026-12-20T05:00:00Z',updated='2026-12-20T04:00:00Z';
const dh=['Decision ID','Workstream','Entity key / exact task ID','Issue / decision needed','Status','Priority','Risk','Confidence','Approval readiness','Recommendation','Alternative / preference / conflict','Evidence links','Governing rule / evidence gap','Last verified (ISO 8601)','Source event / revision IDs','Waiting on','Next trigger / due (with zone)','Lead operation','User decision','Override scope','Feedback type','Outcome / next step','Created at (ISO 8601)','Updated at (ISO 8601)'];
const ah=['Action ID','Decision ID','Proposal revision','Approval label','Action type','Exact target / recipient','Proposed scope / exact delta','Evidence / rule link','Action status','Approval reference / time','Verified result / proof link','Last attempt / verify time','Prerequisite / next trigger','Deduplication key','Lead operation','Gap / note'];
function row(h,values){return h.map(k=>values[k]||'');}
function rawTask(overrides={}){return{id:'taskABC123',status:{status:'in progress'},date_updated:String(Date.parse(updated)),due_date:String(Date.parse('2026-12-18T20:00:00Z')),assignees:[{id:'123'}],...overrides};}
function item(overrides={}){return{key:'custom',label:'Custom Orders',health:'red',reviewed:false,order:{task_id:'taskABC123',name:'Synthetic case',url:'https://app.clickup.com/t/taskABC123',status:'in progress',date_updated:updated,due_date:'2026-12-18',waiting_on:'Synthetic owner',...overrides}};}
function fixture(d={},a={}){return[{values:[dh,row(dh,{'Decision ID':'D-20261220-TEST','Workstream':'Custom orders','Entity key / exact task ID':'taskABC123','Issue / decision needed':'PRIVATE ISSUE','Status':'Waiting','Priority':'Normal','Risk':'Low','Confidence':'High','Evidence links':'https://private.invalid/evidence','Last verified (ISO 8601)':verified,'Waiting on':'PRIVATE OWNER','Next trigger / due (with zone)':'On receipt of the requested reply','Lead operation':'Gmail review','Recommendation':'PRIVATE RECOMMENDATION','Outcome / next step':'PRIVATE OUTCOME',...d})]},{values:[ah,row(ah,{'Action ID':'D-20261220-TEST-A1','Decision ID':'D-20261220-TEST','Proposal revision':'r1','Action type':'Gmail reply','Action status':'Verified','Verified result / proof link':'https://private.invalid/proof','Last attempt / verify time':verified,'Deduplication key':'private-source-event','Exact target / recipient':'PRIVATE RECIPIENT',...a})]}];}
function project(data=fixture(),previous=null,task=rawTask()){return core.project(data,stamp,previous,now,core.verifiedTaskIndex({custom:[task]}));}
function assess(summary,subject=item(),extra={}){return view.assess(summary,subject,{nowMs:now,todayET:'2026-12-20',sourceFresh:true,...extra});}

test('Done and Cancelled are recognized without turning cancellation into verified execution',()=>{
 const r=project(fixture({Status:'Done'},{'Action status':'Cancelled'}));
 assert.equal(r.records[0].status,'Completed');assert.equal(r.records[0].actions.cancelled,1);
 assert.equal(r.records[0].actions.verified,0);assert.equal(r.records[0].has_substantive_outcome,false);
 assert.equal(assess(r).lane,'attention');
});
test('Fractional timestamps retain valid evidence and invalid dates never become deadlines',()=>{
 assert.equal(core.iso('2026-12-20T13:00:00.1945744+08:00'),'2026-12-20T05:00:00.194Z');
 assert.equal(core.iso('2026-02-30T00:00:00Z'),'');assert.equal(core.iso('2026-12-20T24:00:00Z'),'');
 assert.equal(core.maybeDue('on Dec 22 ET or a reply',now).kind,'ambiguous-time');
 assert.equal(core.maybeDue('On receipt of a reply',now).kind,'unstructured');
});
test('Verified unchanged waiting work stays tracked without changing source health',()=>{
 const r=project(),t=item(),before=JSON.stringify(t),result=assess(r,t);
 assert.equal(result.lane,'tracked');assert.equal(result.code,'handled');
 assert.deepEqual(result.leads,['Gmail']);assert.equal(result.eventWait,true);
 assert.equal(JSON.stringify(t),before);assert.equal(t.health,'red');
 assert.equal(view.plan({reference:r,priorities:[t],nowMs:now,todayET:'2026-12-20'}).coverageComplete,false);
});
test('Existing proposals and acknowledgments stay with their original lead and action IDs',()=>{
 const f=fixture();f[1].values.push(row(ah,{'Action ID':'D-20261220-TEST-A2','Decision ID':'D-20261220-TEST','Action status':'Proposed','Action type':'Acknowledgment','Deduplication key':'another-event'}));
 const r=project(f),a=assess(r);assert.equal(a.lane,'approval');assert.equal(r.records[0].has_pending_acknowledgment,true);
 assert.deepEqual(r.records[0].action_ids,['D-20261220-TEST-A1','D-20261220-TEST-A2']);
});
test('Unknown execution, failure and unresolved conflict always remain visible',()=>{
 for(const status of ['Executing','Unknown outcome','Failed'])assert.equal(assess(project(fixture({}, {'Action status':status}))).lane,'attention');
 assert.equal(assess(project(fixture({'Alternative / preference / conflict':'Conflicting evidence'}))).code,'conflict');
});
test('Durable source anchors retain a missed change across later unchanged syncs',()=>{
 const first=project(),changedTask=rawTask({date_updated:String(Date.parse('2026-12-20T05:30:00Z'))});
 const second=project(fixture(),first,changedTask),third=project(fixture(),second,changedTask);
 assert.equal(second.records[0].binding.unchanged,false);assert.equal(third.records[0].binding.unchanged,false);
 assert.equal(assess(third,item({date_updated:'2026-12-20T05:30:00Z'})).code,'changed');
 const rereview=fixture({'Last verified (ISO 8601)':'2026-12-20T05:45:00Z'});
 const handled=project(rereview,third,changedTask);assert.equal(handled.records[0].binding.unchanged,true);
 assert.equal(assess(handled,item({date_updated:'2026-12-20T05:30:00Z'})).lane,'tracked');
});
test('Newer ClickUp snapshot cannot be hidden by a cached register or by Reviewed',()=>{
 const r=project();assert.equal(assess(r,item({date_updated:'2026-12-20T05:30:00Z'})).code,'changed');
 const t=item({date_updated:''});assert.equal(assess(r,t).lane,'coverage');
 const reviewed={...item(),reviewed:true};
 const a=assess(r,reviewed,{event:{kind:'changed',exception:true,reason:'New source change'},eventObservedAt:'2026-12-20T06:30:00Z'});
 assert.equal(a.lane,'attention');
});
test('Newly crossed deadlines and due commitments override waiting and future personal reviews',()=>{
 const r=project(fixture(),null,rawTask({due_date:String(Date.parse('2026-12-20T05:30:00Z'))}));
 assert.equal(assess(r,item({due_date:'2026-12-20'}),{manual:{review:'2026-12-27'},personalReady:true}).code,'deadline');
 const due=project(fixture({'Next trigger / due (with zone)':'2026-12-20T05:50:00Z'}));
 assert.equal(assess(due).code,'due');
});
test('Notification clearing alone and ambiguous timed triggers cannot suppress business obligations',()=>{
 assert.equal(assess(project(fixture({}, {'Action type':'Clear notification'}))).lane,'coverage');
 assert.equal(assess(project(fixture({'Next trigger / due (with zone)':'Dec 22 ET internal check'}))).lane,'coverage');
 const r=project(fixture({'Last verified (ISO 8601)':'bad-date'},{'Last attempt / verify time':'bad-date'}));
 assert.equal(assess(r).lane,'coverage');
});
test('Incomplete register or legacy reference fails safely, not as an all-clear',()=>{
 assert.equal(assess(core.empty(stamp,'decision_status')).lane,'coverage');
 const r=project();r.schema=2;assert.equal(assess(r).lane,'coverage');
 assert.equal(view.state(r,now+4*3600000).status,'stale');
 assert.equal(assess(project(),item(),{sourceFresh:false}).lane,'coverage');
});
test('Daily shortlist and default Focus share eligibility, with valid zero and All risks retained',()=>{
 const r=project(),t=item(),base={status:'ready',priorities:[],exceptions:[],counts:{new:0,updated:0,due:0,replies:0,critical:0}};
 const input={reference:r,portfolioPriorities:[t],nowMs:now,todayET:'2026-12-20'};
 const daily=view.coordinateBrief(input,base);assert.equal(daily.priorities.length,0);
 const p=view.plan({reference:r,priorities:[t],nowMs:now,todayET:'2026-12-20'});
 const filtered=focus.build([t],{queue:'ready',health:'all',workspace:'all',assessment:p.byKey},()=>({group:'waiting'}));
 assert.equal(filtered.items.length,0);assert.equal(filtered.counts.ready,0);
 assert.equal(focus.build([t],{queue:'all',assessment:p.byKey},()=>({group:'waiting'})).items.length,1);
 const uncovered=Array.from({length:5},(_,i)=>({...item({task_id:'unknown'+i}),key:'custom'}));
 assert.equal(view.coordinateBrief({...input,portfolioPriorities:uncovered},base).priorities.length,3);
});
test('Different obligations on the same task are never merged or hidden as one completed issue',()=>{
 const f=fixture();const d=f[0].values[1].slice();d[0]='D-20261220-SECOND';d[4]='Pending';f[0].values.push(d);
 f[1].values.push(row(ah,{'Action ID':'D-20261220-SECOND-A1','Decision ID':'D-20261220-SECOND','Action status':'Proposed','Action type':'Approval request'}));
 const r=project(f);assert.equal(r.records.length,2);assert.equal(assess(r).lane,'approval');
});
test('Duplicate action keys block quieting for both implicated records',()=>{
 const f=fixture();const a=f[1].values[1].slice();a[0]='D-20261220-TEST-A2';f[1].values.push(a);
 const r=project(f);assert.equal(r.records[0].duplicate_action_key,true);assert.equal(assess(r).lane,'coverage');
});
test('Snapshot projection never contains raw prose, people, evidence links or source event keys',()=>{
 const serialized=JSON.stringify(project());
 for(const text of ['PRIVATE ISSUE','PRIVATE OWNER','PRIVATE RECOMMENDATION','PRIVATE OUTCOME','PRIVATE RECIPIENT','private.invalid','private-source-event'])assert.equal(serialized.includes(text),false,text);
});

test('Forty ordinary evidence gaps are not forty immediate assignments',()=>{
 const subjects=Array.from({length:40},(_,i)=>item({task_id:'gap'+i,due_date:'2027-01-15'}));
 const reference={schema:3,status:'ready',read_at:stamp,records:[],counts:{linked:0,unlinked:0}};
 const args={reference,priorities:subjects,nowMs:now,todayET:'2026-12-20',sourceFresh:true};
 const p=view.plan(args);
 assert.equal(p.counts.attention,0);assert.equal(p.counts.coverage,40);assert.equal(p.counts.urgentCoverage,0);
 assert.equal(p.coverageComplete,false);
 const base={status:'ready',priorities:[],exceptions:[],counts:{}};
 const daily=view.coordinateBrief({...args,portfolioPriorities:subjects},base);
 assert.equal(daily.priorities.length,0);assert.match(view.coordinatedSummary(daily),/40 other evidence gaps/);
 assert.match(view.coordinatedSummary(daily),/not a cross-channel all-clear/);
 const options={assessment:p.byKey,health:'all',workspace:'all'};
 assert.equal(focus.build(subjects,{...options,queue:'ready'}).items.length,0);
 assert.equal(focus.build(subjects,{...options,queue:'coverage'}).items.length,40);
 assert.equal(focus.build(subjects,{...options,queue:'all'}).items.length,40);
 const missing=view.plan({...args,reference:null});
 assert.equal(missing.counts.coverage,40);assert.equal(missing.counts.urgentCoverage,0);
 assert(missing.rows.every(r=>r.code==='register'));
 const stale=view.coordinateBrief({...args,portfolioPriorities:subjects},{...base,status:'stale',note:'Stale source'});
 assert.equal(stale.priorities.length,0);assert.equal(stale.coordination.counts.coverage,40);
 assert.match(view.coordinatedSummary(stale),/Stale source/);
});
test('Due and independently urgent uncovered obligations remain visible even with a missing register',()=>{
 const base={status:'ready',priorities:[],exceptions:[],counts:{}};
 const due={...item({task_id:'due',due_date:'2026-12-20'}),health:'amber',reviewed:true};
 const urgent=item({task_id:'urgent',due_date:'2027-01-01',priority:'urgent'});
 const normal=item({task_id:'normal',due_date:'2027-01-01'});
 const subjects=[due,urgent,normal],input={reference:null,portfolioPriorities:subjects,nowMs:now,todayET:'2026-12-20'};
 const p=view.plan({...input,priorities:subjects,sourceFresh:true});
 assert.equal(p.counts.coverage,3);assert.equal(p.counts.urgentCoverage,2);
 assert.equal(view.coordinateBrief(input,base).priorities.length,2);
 assert.equal(focus.build(subjects,{queue:'ready',assessment:p.byKey}).items.length,2);
 assert.equal(assess(null,due,{manual:{review:'2027-01-02'},personalReady:true}).urgentCheck,true);
});
test('Due personal and product check-backs reopen a verified waiting obligation',()=>{
 const r=project();
 assert.equal(assess(r,item(),{manual:{review:'2026-12-20'},personalReady:true}).code,'checkback');
 assert.equal(assess(r,item(),{groupReview:'2026-12-20',personalReady:true}).code,'checkback');
 assert.equal(assess(r,item(),{groupReview:'2026-12-20',personalReady:false}).lane,'tracked');
});
test('Repeated task identity is counted once and missing classification never becomes a new task',()=>{
 const t=item();view.reset();
 assert.equal(view.assessmentFor(t).lane,'coverage');
 const p=view.plan({reference:project(),priorities:[t,t],nowMs:now,todayET:'2026-12-20',publish:true});
 assert.equal(p.rows.length,1);assert.equal(view.assessmentFor(t).lane,'tracked');
 assert.equal(view.needsRefresh([{...t,order:{...t.order,status:'changed'}}]),true);
 view.setPersonal('actions',{},true);assert.equal(view.assessmentFor(t).code,'assessment');
});
