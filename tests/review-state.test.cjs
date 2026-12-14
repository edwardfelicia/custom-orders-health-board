const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const env={module:{exports:{}},window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/review-state.js'),'utf8'),env);
const r=env.module.exports,custom=r.key('custom','x'),guild=r.key('mold','x');
const SYNC='2026-12-14T09:00:00.000Z'; // 4 AM ET / 5 PM PHT
const HALF='2026-12-14T09:30:00.000Z';
const BEFORE='2026-12-15T04:59:59.000Z'; // 11:59:59 PM ET
const RESET='2026-12-15T05:00:00.000Z'; // 12 AM ET / 1 PM PHT
const NEXT_DAY='2026-12-16T05:00:00.000Z';
const ms=s=>Date.parse(s);
test('Reviewed expires next midnight Eastern, not Manila midnight or 6 AM',()=>{
 assert.equal(r.nextMidnightET(ms(SYNC)),RESET);
 assert.equal(r.nextMidnightET(ms('2026-12-14T16:00:00Z')),RESET); // 12 AM PHT
 assert.equal(r.nextMidnightET(ms(BEFORE)),RESET);
 assert.equal(r.nextMidnightET(ms(RESET)),NEXT_DAY);
 assert.equal(r.workdayKey(ms(SYNC)),'2026-12-14');
 assert.equal(r.workdayKey(ms('2026-12-14T16:00:00Z')),'2026-12-14');
 assert.equal(r.workdayKey(ms(RESET)),'2026-12-15');
 assert.match(r.resetLabel(ms(SYNC)),/12:00 AM ET/);
 assert.match(r.resetManila(ms(SYNC)),/Dec 15, 1:00 PM PHT/);
});
test('Midnight Eastern moves between 12 PM and 1 PM PHT across DST',()=>{
 assert.equal(r.nextMidnightET(ms('2026-07-01T16:00:00Z')),
  '2026-07-02T04:00:00.000Z');
 assert.match(r.resetManila(ms('2026-07-01T16:00:00Z')),/Jul 2, 12:00 PM PHT/);
 assert.equal(r.nextMidnightET(ms('2026-12-14T16:00:00Z')),RESET);
 assert.match(r.resetManila(ms('2026-12-14T16:00:00Z')),/Dec 15, 1:00 PM PHT/);
});
test('Spring forward day is 23 hours, fall back day is 25 hours',()=>{
 assert.equal(r.nextMidnightET(ms('2026-03-08T06:00:00Z')),
  '2026-03-09T04:00:00.000Z');
 assert.equal(r.nextMidnightET(ms('2026-11-01T06:00:00Z')),
  '2026-11-02T05:00:00.000Z');
});
test('Reviewed stays hidden across syncs and PH midnight but expires on ET cutoff',()=>{
 const stamped=r.mark({},'custom','x',SYNC,ms(SYNC));
 assert.equal(stamped[custom].hiddenUntil,RESET);
 for(const sync of [SYNC,HALF,'2026-12-14T19:30:00Z']){
   const after=r.reconcile(stamped,sync,[custom],ms(BEFORE));
   assert(r.isHidden(after,'custom','x',sync,ms(BEFORE)));
 }
 assert(r.isHidden(stamped,'custom','x',HALF,ms('2026-12-14T16:00:00Z')));
 assert.equal(r.countHidden(stamped,'custom',HALF,ms(BEFORE)),1);
 assert.equal(r.isHidden(stamped,'custom','x',HALF,ms(RESET)),false);
 const returned=r.reconcile(stamped,HALF,[custom],ms(RESET));
 assert.equal(r.isReturned(returned,'custom','x',HALF,ms(RESET)),true);
 assert.equal(Object.keys(r.reconcile(returned,'2026-12-15T05:30:00Z',
  [custom],ms(RESET)+30*60000)).length,0);
});
test('Marking on either side of ET midnight uses next ET calendar date',()=>{
 const a=r.mark({},'mold','x',HALF,ms(BEFORE));
 assert.equal(a[guild].hiddenUntil,RESET);
 const b=r.mark({},'mold','x',HALF,ms(RESET));
 assert.equal(b[guild].hiddenUntil,NEXT_DAY);
 assert(r.isHidden(b,'mold','x',HALF,ms(RESET)));
});
test('Restore only its own hidden workstream and never a different reviewed task',()=>{
 let records=r.mark({},'custom','x',SYNC,ms(SYNC));
 records=r.mark(records,'mold','x',SYNC,ms(SYNC));
 assert.deepEqual(Object.keys(records).sort(),[custom,guild].sort());
 const out=r.restore(records,'custom',HALF,ms(BEFORE));
 assert.equal(r.isHidden(out,'custom','x',HALF,ms(BEFORE)),false);
 assert.equal(r.isHidden(out,'mold','x',HALF,ms(BEFORE)),true);
 assert.deepEqual(Object.keys(r.restore(records,'custom',HALF,ms(RESET))).sort(),
   [custom,guild].sort());
});
test('Resolved work is removed; storage and previous reviewed records remain compatible',()=>{
 const stamped=r.mark({},'custom','x',SYNC,ms(SYNC));
 assert.equal(Object.keys(r.reconcile(stamped,HALF,[],ms(BEFORE))).length,0);
 const storage={v:{},getItem(k){return this.v[k]||null},setItem(k,v){this.v[k]=v}};
 assert(r.save(storage,stamped));
 assert.deepEqual(r.load(storage),stamped);
 const legacy={[custom]:{hiddenSync:SYNC,returnedSync:''}};
 assert(r.isHidden(legacy,'custom','x',SYNC,ms(BEFORE)));
 const next=r.reconcile(legacy,HALF,[custom],ms(BEFORE));
 assert.equal(r.isReturned(next,'custom','x',HALF,ms(BEFORE)),true);
});
test('Previously saved Manila hiddenUntil remains intact until it expires',()=>{
 const oldHidden='2026-12-14T22:00:00.000Z'; // old 6 AM PH
 const old={[custom]:{hiddenSync:SYNC,returnedSync:'',hiddenUntil:oldHidden}};
 assert(r.isHidden(old,'custom','x',SYNC,ms('2026-12-14T21:00:00Z')));
 assert.equal(r.isHidden(old,'custom','x',SYNC,ms(oldHidden)),false);
 const migrated=r.mark({},'custom','y',SYNC,ms(SYNC));
 assert.equal(migrated['custom:y'].hiddenUntil,RESET);
});
