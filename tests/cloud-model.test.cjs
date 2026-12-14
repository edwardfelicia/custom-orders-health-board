const test=require('node:test'),assert=require('node:assert/strict');
const m=require('../public/cloud-model.js');
test('Cloud maps action, owner, and reviewed without leaking other fields',()=>{
 const p=m.actionPlan({clickUpUserId:'123'},{
  'custom:abc':{owner:'other',review:'2027-01-03',clientAddress:'private'},
  'invalid:abc':{owner:'me',review:'2027-01-03'}});
 assert.deepEqual(p,{personId:'123',entries:{'custom:abc':{owner:'other',review:'2027-01-03'}}});
 const r=m.reviews({'mold:abc':{hiddenSync:'2026-12-13',returnedSync:'',secret:'x'}});
 assert.deepEqual(r,{'mold:abc':{hiddenSync:'2026-12-13',returnedSync:''}});
});
test('Migration preserves existing cloud values and does not overwrite them',()=>{
 const cloud={prefs:{theme:'dark'},actions:{'custom:abc':{owner:'other',review:''}},reviews:{}};
 const local={personId:'123',entries:{'custom:abc':{owner:'me',review:'2027-01-01'},
  'guild:abc':{owner:'me',review:''}}};
 const result=m.migration(cloud,local,{}, {theme:'light',workspace:'guild'});
 assert.deepEqual(result.actions.map(x=>x.kind),['guild']);
 assert.equal(result.prefs.theme,undefined);
 assert.equal(result.prefs.workspace,'guild');
});
test('Cloud migration marker stops a stale second browser from reimporting deletions',()=>{
 const r=m.migration({prefs:{legacyMigrated:true}}, {personId:'123',entries:{
  'custom:abc':{owner:'other',review:'2027-01-03'}}},{});
 assert.equal(r.prefs,null);assert.equal(r.actions.length,0);
});
test('Never invent migration when no browser data was present',()=>{
 const r=m.migration({prefs:{},actions:{},reviews:{}},{entries:{}},{});
 assert.equal(r.prefs,null);
});

test('Cloud review projection and one-time migration preserve 6 AM deadline',()=>{
 const value={hiddenSync:'2026-12-14T10:00:00Z',returnedSync:'',hiddenUntil:'2026-12-14T22:00:00.000Z',secret:'no'};
 const active=m.reviews({'custom:a1':value});
 assert.deepEqual(active,{'custom:a1':{hiddenSync:value.hiddenSync,returnedSync:'',hiddenUntil:value.hiddenUntil}});
 const mig=m.migration({prefs:{},actions:{},reviews:{}},{entries:{}},{'custom:a1':value});
 assert.deepEqual(mig.reviews[0].value,active['custom:a1']);
});
