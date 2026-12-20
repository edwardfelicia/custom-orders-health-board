const test=require('node:test'),assert=require('node:assert/strict');
const meta=require('../src/review-context.cjs'),work=require('../src/workstream-tracker.cjs');
const view=require('../public/decision-register-view.js'),focus=require('../public/focus-queue.js');
const now=Date.parse('2026-12-20T14:00:00Z'),stamp=new Date(now).toISOString();
const contact='2026-12-19',review='2026-12-22',updated='2026-12-19T13:22:17Z',proof='2026-12-19T13:25:00Z';
const note='## Quote Sent | Waiting on Owner\n* **Status Dec 19, 2026:** Prior quote differed. **OP asked Owner Dec 19 (assigned) for clarification.** **OP next review: Dec 22, 2026.**\n* Private sample.';
const normalized={waiting_on:'Owner',date_updated:updated,due_date:review};
const intake='Private work details.\n\nSource: Fathom, Monthly Inventory Review, December 10, 2026\n[PRIVATE URL]\n\nCreated as an Adhoc Tasks intake item for OP to review and address individually. Due date is an internal suggested review target unless stated otherwise in the meeting.';
const src={kind:'assigned-checkback',contact_on:contact,review_on:review};
const record=(over={})=>({id:'D-20261219-SYNTHETIC',key:'custom:synthetic123',status:'Waiting',priority:'High',risk:'Moderate',has_conflict:true,has_evidence:true,has_waiting_owner:true,waiting_owner_matches_source:true,trigger_waits_for_owner:true,has_substantive_outcome:true,proposals_wait_for_reply:true,actions:{verified:2,proposed:1},trigger:{kind:'unstructured',due_at:''},updated_at:proof,assigned_reply_verified_at:proof,review_context_verified_at:proof,binding:{anchor:'x',unchanged:true,verified_at:proof,task_updated_at:updated,task_due_at:'2026-12-22T00:00:00Z'},...over});
const reference=(records=[record()])=>({schema:3,status:'ready',read_at:stamp,records,counts:{linked:records.length,unlinked:0}});
const task=(over={})=>({key:'custom',health:'red',order:{task_id:'synthetic123',name:'Synthetic',...normalized,review_context:src,...over}});
const assess=(r=reference(),t=task(),opts={})=>view.assess(r,t,{nowMs:now,todayET:'2026-12-20',sourceFresh:true,...opts});
test('Current explicit assigned request and review date produce only typed context',()=>{
 assert.deepEqual(meta.sourceReview({description:note},'custom',normalized),src);
 for(const n of [note.replace('Owner Dec 19','Other Dec 19'),note.replace('Dec 22, 2026','Feb 30, 2026'),note.replace('(assigned)','(draft)'),note.replace('OP next review','Other next review')])
  assert.equal(meta.sourceReview({description:n},'custom',normalized),null);
 assert.equal(meta.sourceReview({description:note},'custom',{...normalized,date_updated:'2026-12-20T13:00:00Z'}),null);
 assert.equal(meta.sourceReview({description:note},'custom',{...normalized,due_date:'2026-12-21'}),null);
 assert.equal(meta.ownerMatches('Owner (question)','Owner'),true);
 assert.equal(meta.ownerMatches('Other Owner','Owner'),false);
 assert.equal(meta.ownerMatches('Nobody','Nobody'),false);
});
test('Inventory intake recognizes explicit review marker only, does not store source text',()=>{
 const raw={id:'synthetic123',name:'Synthetic task',status:{status:'to do'},date_updated:String(now-86400000),due_date:'2026-12-17',priority:{priority:'high'},description:intake,assignees:[{id:'12',username:'Synthetic'}]};
 const order=work.scoreTask_(work.normalizeTask_(raw,'adhoc',stamp),'2026-12-20');
 assert.deepEqual(order.review_context,{kind:'suggested-review',specialist:'inventory',review_on:'2026-12-17'});
 assert.equal(order.health,'red');
 assert(!JSON.stringify(order).includes('PRIVATE URL'));assert(!JSON.stringify(order).includes('Private work details'));
 const t={key:'adhoc',health:order.health,order};
 const a=assess(reference([]),t);assert.equal(a.code,'inventory-review');assert.equal(a.lane,'coverage');assert.equal(a.urgentCheck,false);
 assert.equal(view.immediate(assess(reference([]),{...t,order:{...order,priority:'urgent'}})),true);
 assert.equal(assess(reference([]),{...t,order:{...order,review_context:null}}).code,'uncovered-due');
 assert.equal(assess(reference([]),t,{event:{kind:'changed',exception:true}}).lane,'attention');
 assert.equal(meta.sourceReview({description:intake.replace('internal suggested review target','external deadline')},'adhoc',order),null);
 const p=view.plan({reference:reference([]),priorities:[t],nowMs:now,todayET:'2026-12-20'});
 assert.equal(p.counts.inventoryReviews,1);assert.equal(focus.build([t],{queue:'ready',assessment:p.byKey}).items.length,0);
 assert.equal(focus.build([t],{queue:'coverage',assessment:p.byKey}).items.length,1);
 assert.equal(focus.build([t],{queue:'all',assessment:p.byKey}).items.length,1);
});
test('Verified future assigned clarification keeps the conflict and gated proposal visible, not new work',()=>{
 const older=record({id:'D-20261218-OTHER',updated_at:'2026-12-18T16:00:00Z',assigned_reply_verified_at:'2026-12-18T16:00:00Z',review_context_verified_at:'',binding:{anchor:'older',unchanged:false,verified_at:'2026-12-18T16:00:00Z',task_updated_at:updated}});
 const a=assess(reference([older,record()]));assert.equal(a.code,'assigned-wait');assert.equal(a.lane,'tracked');
 assert.equal(a.decisionIds.length,2);assert.equal(a.pendingProposals,2);
 assert.equal(assess(reference([older,record()]),task(),{todayET:review}).lane,'attention');
 assert.equal(assess(reference([older,record()]),task(),{event:{kind:'reply',exception:true,reason:'New reply'}}).lane,'attention');
 for(const override of [{status:'Pending'},{risk:'Critical'},{waiting_owner_matches_source:false},{trigger_waits_for_owner:false},{proposals_wait_for_reply:false},{actions:{approved:1}},{actions:{unknown:1}},{duplicate_action_key:true},{trigger:{kind:'due',due_at:'2026-12-20T10:00:00Z'}},{updated_at:'2026-12-20T10:00:00Z'}]){
  assert.equal(assess(reference([older,record(override)])).lane,'attention',JSON.stringify(override));
 }
 assert.equal(assess(reference([older,record()]),task({date_updated:'2026-12-20T10:00:00Z'})).lane,'attention');
 assert.equal(assess(reference([older,record({review_context_verified_at:''})])).lane,'attention');
 assert.equal(assess(reference([older,record()]),task(),{sourceFresh:false}).lane,'coverage');
});
