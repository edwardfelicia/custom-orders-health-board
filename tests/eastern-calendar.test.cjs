const test=require('node:test'),assert=require('node:assert/strict');
const a=require('../public/action-state.js'),r=require('../public/review-state.js');
const d=s=>Date.parse(s);
test('Eastern check-back dates align with Reviewed calendar, not Manila midnight',()=>{
 const now=d('2026-12-14T16:30:00Z'); // Dec 15 00:30 PHT, Dec 14 ET
 assert.equal(a.easternWorkdayDate(now),'2026-12-14');
 assert.equal(r.workdayKey(now),'2026-12-14');
 assert.equal(a.reviewChoiceDate('tomorrow',now),'2026-12-15');
 assert.equal(a.reviewChoiceDate('days2',now),'2026-12-16');
 assert.equal(a.reviewChoiceDate('days3',now),'2026-12-17');
 assert.equal(a.reviewChoiceDate('week1',now),'2026-12-21');
 assert.equal(a.reviewChoiceDate('week2',now),'2026-12-28');
 assert.equal(a.reviewChoiceDate('month1',now),'2027-01-14');
});
test('Review dates use calendar additions through DST, not 24-hour UTC offsets',()=>{
 const before=d('2026-03-08T06:59:00Z'),after=d('2026-03-08T07:01:00Z');
 assert.equal(a.easternWorkdayDate(before),'2026-03-08');
 assert.equal(a.easternWorkdayDate(after),'2026-03-08');
 assert.equal(a.reviewChoiceDate('tomorrow',before),'2026-03-09');
 assert.equal(a.reviewChoiceDate('week1',after),'2026-03-15');
 const fall=d('2026-11-01T06:30:00Z');
 assert.equal(a.reviewChoiceDate('tomorrow',fall),'2026-11-02');
});
test('Month presets clamp to calendar month end even across leap year',()=>{
 assert.equal(a.monthAfter('2028-01-31'),'2028-02-29');
 assert.equal(a.monthAfter('2026-01-31'),'2026-02-28');
 assert.equal(a.monthAfter('2026-12-31'),'2027-01-31');
});
test('Changed review plans remain draft-only until the explicit save operation',()=>{
 const plan=a.initial();
 assert.deepEqual(a.get(plan,'custom','x'),{review:'',owner:''});
 const saved=a.change(plan,'custom','x',{review:'2026-12-15',owner:'other'});
 assert.equal(saved.entries['custom:x'].review,'2026-12-15');
 assert.equal(plan.entries['custom:x'],undefined);
 assert.equal(a.validDay('2026-02-31'),false);
});
