const test=require('node:test'),assert=require('node:assert/strict');
const core=require('../public/pomodoro-core.js');
const fs=require('node:fs'),path=require('node:path');
const file=name=>fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
const utc=text=>Date.parse(text);
const focus=(id,endedAt,durationSec=1500,other={})=>({
 sessionId:id,kind:'focus',endedAt:utc(endedAt),durationSec,...other
});
test('US Eastern reporting day does not roll over at Manila midnight',()=>{
 const before=utc('2026-12-13T16:10:00Z'); // Dec 14 00:10 PHT, Dec 13 ET
 assert.equal(core.manilaDay(before),'2026-12-14');
 assert.equal(core.easternDay(before),'2026-12-13');
 const after=utc('2026-12-14T04:59:00Z'); // Dec 13 23:59 ET
 assert.equal(core.easternDay(after),'2026-12-13');
 assert.equal(core.easternDay(utc('2026-12-14T05:00:00Z')),'2026-12-14');
});
test('ET date groups shift correctly for summer daylight saving',()=>{
 assert.equal(core.easternDay(utc('2026-07-01T03:59:00Z')),'2026-06-30');
 assert.equal(core.easternDay(utc('2026-07-01T04:00:00Z')),'2026-07-01');
 assert.equal(core.easternDay(utc('2026-12-01T04:59:00Z')),'2026-11-30');
 assert.equal(core.easternDay(utc('2026-12-01T05:00:00Z')),'2026-12-01');
});
test('Spring DST skip still produces seven distinct ET calendar days',()=>{
 const now=utc('2026-03-10T14:00:00Z');
 const stats=core.dailyStatistics([
  focus('late-sat','2026-03-08T04:59:00Z'), // Mar 7 EST
  focus('early-sun','2026-03-08T05:01:00Z'), // Mar 8 EST
  focus('after-skip','2026-03-08T07:01:00Z'), // Mar 8 EDT
  focus('mon','2026-03-09T04:05:00Z') // Mar 9 EDT
 ],now);
 assert.deepEqual(stats.days.map(x=>x.day),[
  '2026-03-04','2026-03-05','2026-03-06','2026-03-07',
  '2026-03-08','2026-03-09','2026-03-10']);
 assert.deepEqual(stats.days.map(x=>x.count),[0,0,0,1,2,1,0]);
});
test('Repeated fall DST hour belongs to same ET calendar day',()=>{
 const stats=core.dailyStatistics([
  focus('earlier','2026-11-01T05:30:00Z'), // 1:30 EDT
  focus('later','2026-11-01T06:30:00Z') // 1:30 EST
 ],utc('2026-11-01T18:00:00Z'));
 assert.equal(stats.day,'2026-11-01');
 assert.equal(stats.focusCount,2);
 assert.equal(stats.days.at(-1).count,2);
 assert.equal(stats.focusMinutes,50);
});
test('Today focus count and minutes use verified endedAt, not legacy Manila date',()=>{
 const now=utc('2026-12-14T03:50:00Z'); // Dec 13 22:50 ET
 const records=[
   focus('one','2026-12-13T17:30:00Z',1500,{dateManila:'2026-12-14'}),
   focus('two','2026-12-14T02:00:00Z',1500,{dateManila:'2026-12-14'}),
   focus('old','2026-12-13T04:59:00Z',1500,{dateManila:'2026-12-13'}),
   {sessionId:'short',kind:'shortBreak',endedAt:utc('2026-12-14T02:08:00Z'),durationSec:300},
   {sessionId:'long',kind:'longBreak',endedAt:utc('2026-12-13T22:00:00Z'),durationSec:900}
 ];
 const s=core.dailyStatistics(records,now);
 assert.equal(s.day,'2026-12-13');
 assert.equal(s.focusCount,2);
 assert.equal(s.focusMinutes,50);
 assert.equal(s.shortBreaks,1);
 assert.equal(s.longBreaks,1);
 assert.equal(s.days.at(-1).count,2);
 assert.equal(s.days.at(-2).count,1);
});
test('Incomplete, duplicate and implausible sessions do not inflate counts',()=>{
 const now=utc('2026-12-14T17:00:00Z');
 const records=[
   focus('one','2026-12-14T16:00:00Z'),
   focus('one','2026-12-14T16:00:00Z'), // another device duplicate
   {kind:'focus',sessionId:'',endedAt:utc('2026-12-14T16:01:00Z'),durationSec:1500},
   {kind:'focus',sessionId:'no-end',startedAt:utc('2026-12-14T16:02:00Z'),durationSec:1500},
   {kind:'focus',sessionId:'future',endedAt:utc('2026-12-14T18:00:00Z'),durationSec:1500},
   {kind:'paused',sessionId:'paused',endedAt:utc('2026-12-14T16:00:00Z')},
   {kind:'focus',sessionId:'zero',endedAt:0},
   {kind:'shortBreak',sessionId:'short',endedAt:utc('2026-12-14T16:01:00Z'),durationSec:300}
 ];
 const s=core.dailyStatistics(records,now);
 assert.equal(s.focusCount,1);
 assert.equal(s.focusMinutes,25);
 assert.equal(s.shortBreaks,1);
 assert.equal(s.longBreaks,0);
 assert.equal(s.days.at(-1).count,1);
});
test('Moving past midnight ET resets the header count without deleting history',()=>{
 const records=[
  focus('sunday','2026-12-14T04:45:00Z'), // Sunday 23:45 EST
  focus('monday','2026-12-14T05:15:00Z') // Monday 00:15 EST
 ];
 const justBefore=core.dailyStatistics(records,utc('2026-12-14T04:59:00Z'));
 const justAfter=core.dailyStatistics(records,utc('2026-12-14T05:25:00Z'));
 assert.equal(justBefore.focusCount,1);
 assert.equal(justAfter.focusCount,1);
 assert.equal(justAfter.days.at(-2).count,1);
 assert.equal(justAfter.days.at(-1).count,1);
 assert.notEqual(justBefore.day,justAfter.day);
});
test('Pomodoro UI binds small badge and stats to the same ET summary',()=>{
 const app=file('pomodoro-app.js'),html=file('index.html'),style=file('focus-companion.css');
 assert.match(app,/core\.dailyStatistics\(sessions,Date\.now\(\)\)/);
 assert.match(app,/core\.easternDay\(Date\.now\(\)\)!==lastStatsDay/);
 assert.match(app,/historyLoaded=true;historyCached=Boolean\(fromCache\)/);
 assert.match(app,/counter\.textContent=count\+' today · ET'/);
 assert.match(app,/result\.days\.map/);
 assert.doesNotMatch(app,/core\.manilaDay|x\.dateManila===today/);
 assert.match(html,/id="pomo-today"/);
 assert.match(html,/EASTERN TIME \(ET\)/);
 assert.match(html,/Last 7 days · ET/);
 assert.match(style,/\.pomo-today\{/);
 assert.match(style,/html\[data-theme="dark"\] \.pomo-today/);
});
test('Existing private cloud subscriptions and timestamp transactions are unchanged',()=>{
 const gateway=file('cloud-gateway.js');
 assert.match(gateway,/subscribeSessions\(onData,onError\)/);
 assert.match(gateway,/orderBy\('endedAt','desc'\)/);
 assert.match(gateway,/limit\(500\)/);
 assert.match(gateway,/tx\.set\(recordRef,\{\.\.\.result\.record,recordedAt:serverTimestamp\(\)\}\)/);
 const code=file('pomodoro-core.js');
 assert.match(code,/dateManila:manilaDay\(end\)/);
 assert.match(code,/timeZone:ET_ZONE/);
});
