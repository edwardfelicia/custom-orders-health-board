const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const env={module:{exports:{}},window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/review-state.js'),'utf8'),env);
const r=env.module.exports,custom=r.key('custom','x'),guild=r.key('mold','x');
const SYNC='2026-12-14T09:00:00.000Z'; // 5 PM Manila, Dec 14
const HALF='2026-12-14T09:30:00.000Z';
const MIDNIGHT='2026-12-14T16:00:00.000Z'; // midnight Manila, Dec 15
const BEFORE='2026-12-14T21:59:59.000Z'; // 5:59:59 AM Manila, Dec 15
const RESET='2026-12-14T22:00:00.000Z'; // exactly 6 AM Manila, Dec 15
const NEXT_DAY='2026-12-15T22:00:00.000Z';
const ms=s=>Date.parse(s);
test('Six AM PHT is the workday boundary, not midnight',()=>{
 assert.equal(r.nextSixAM(ms(SYNC)),RESET);
 assert.equal(r.nextSixAM(ms(MIDNIGHT)),RESET);
 assert.equal(r.nextSixAM(ms(BEFORE)),RESET);
 assert.equal(r.nextSixAM(ms(RESET)),NEXT_DAY);
 assert.equal(r.workdayKey(ms('2026-12-15T00:10:00.000Z')),'2026-12-15');
 assert.equal(r.workdayKey(ms(MIDNIGHT)),'2026-12-14');
 assert.equal(r.workdayKey(ms('2026-12-14T21:59:59.000Z')),'2026-12-14');
 assert.equal(r.workdayKey(ms(RESET)),'2026-12-15');
});
test('Reviewed remains hidden through several fresh 30-minute ClickUp syncs and midnight',()=>{
 const stamped=r.mark({},'custom','x',SYNC,ms(SYNC));
 assert.equal(stamped[custom].hiddenUntil,RESET);
 for(const current of [SYNC,HALF,'2026-12-14T19:30:00Z']){
   const after=r.reconcile(stamped,current,[custom],ms(BEFORE));
   assert(r.isHidden(after,'custom','x',current,ms(BEFORE)));
 }
 assert(r.isHidden(stamped,'custom','x',HALF,ms(MIDNIGHT)));
 assert.equal(r.countHidden(stamped,'custom',HALF,ms(BEFORE)),1);
});
test('Reviewed appears at exactly 6 AM, even if next network sync is delayed',()=>{
 const stamped=r.mark({},'custom','x',SYNC,ms(SYNC));
 assert(r.isHidden(stamped,'custom','x',HALF,ms(BEFORE)));
 assert.equal(r.isHidden(stamped,'custom','x',HALF,ms(RESET)),false);
 assert.equal(r.countHidden(stamped,'custom',HALF,ms(RESET)),0);
 const after=r.reconcile(stamped,HALF,[custom],ms(RESET));
 assert.equal(r.isReturned(after,'custom','x',HALF,ms(RESET)),true);
 assert.equal(r.isHidden(after,'custom','x',HALF,ms(RESET)),false);
 assert.equal(Object.keys(r.reconcile(after,'2026-12-14T22:30:00Z',[custom],ms(RESET)+30*60000)).length,0);
});
test('A mark after midnight but before 6 AM stays in the same prior workday',()=>{
 const marked=r.mark({},'mold','x',HALF,ms('2026-12-14T17:30:00Z'));
 assert.equal(marked[guild].hiddenUntil,RESET);
 assert(r.isHidden(marked,'mold','x',HALF,ms(BEFORE)));
});
test('Marking at or after 6 AM waits until the following 6 AM',()=>{
 const marked=r.mark({},'mold','x',HALF,ms(RESET));
 assert.equal(marked[guild].hiddenUntil,NEXT_DAY);
 assert(r.isHidden(marked,'mold','x',HALF,ms(RESET)));
});
test('Restoring one workstream does not affect another and only removes actively hidden',()=>{
 let records=r.mark({},'custom','x',SYNC,ms(SYNC));
 records=r.mark(records,'mold','x',SYNC,ms(SYNC));
 assert.deepEqual(Object.keys(records).sort(),[custom,guild].sort());
 const out=r.restore(records,'custom',HALF,ms(BEFORE));
 assert.equal(r.isHidden(out,'custom','x',HALF,ms(BEFORE)),false);
 assert.equal(r.isHidden(out,'mold','x',HALF,ms(BEFORE)),true);
 assert.deepEqual(Object.keys(r.restore(records,'custom',HALF,ms(RESET))).sort(),
   [custom,guild].sort());
});
test('Removed or resolved items are not retained as Reviewed',()=>{
 const records=r.mark({},'custom','x',SYNC,ms(SYNC));
 assert.equal(Object.keys(r.reconcile(records,HALF,[],ms(BEFORE))).length,0);
});
test('Storage survives page reload and corrupt records are rejected',()=>{
 const store={data:{},getItem(k){return this.data[k]||null},setItem(k,v){this.data[k]=v}};
 const records=r.mark({},'custom','x',SYNC,ms(SYNC));
 assert.equal(r.save(store,records),true);
 assert.deepEqual(r.load(store),records);
 store.data[r.STORAGE_KEY]='corrupted';
 assert.equal(Object.keys(r.load(store)).length,0);
});
test('A legacy reviewed record without hiddenUntil remains compatible until next sync',()=>{
 const legacy={[custom]:{hiddenSync:SYNC,returnedSync:''}};
 assert(r.isHidden(legacy,'custom','x',SYNC,ms(BEFORE)));
 const next=r.reconcile(legacy,HALF,[custom],ms(BEFORE));
 assert.equal(r.isHidden(next,'custom','x',HALF,ms(BEFORE)),false);
 assert.equal(r.isReturned(next,'custom','x',HALF,ms(BEFORE)),true);
});
test('Older cached snapshot never drops an active newer 6 AM review',()=>{
 const records=r.mark({},'custom','x',HALF,ms(SYNC));
 const old=r.reconcile(records,'2026-12-13T00:00:00.000Z',[custom],ms(BEFORE));
 assert(r.isHidden(old,'custom','x',SYNC,ms(BEFORE)));
});
