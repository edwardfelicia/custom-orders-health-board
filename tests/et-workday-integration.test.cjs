const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const html=read('public/index.html'),app=read('public/board-app.js'),
  styles=read('public/styles.css'),sync=read('scripts/sync.mjs'),
  core=require('../src/board-core.cjs'),
  reviews=require('../public/review-state.js'),
  actions=require('../public/action-state.js'),
  trend=require('../src/trend-health.cjs');
test('Header shows both date zones; operations and sync times prefer ET',()=>{
 assert.match(html,/id="today-date"/);
 assert.match(html,/id="manila-date"/);
 assert.match(html,/ET · NEW YORK/);
 assert.match(html,/PH · MANILA/);
 assert.match(app,/calendarDate\('America\/New_York',now\)/);
 assert.match(app,/calendarDate\('Asia\/Manila',now\)/);
 assert.match(app,/function syncTime\(iso\)/);
 assert.match(app,/timeZone:'America\/New_York'/);
 assert.equal(core.CONFIG.timezone,'America/New_York');
});
test('Dual clocks show current time without seconds in both zones, including DST',()=>{
  assert.match(html,/id="today-clock"/);
  assert.match(html,/id="manila-clock"/);
  assert.match(app,/window\.setInterval\(updateDateTiles,15000\)/);
  assert.match(styles,/\.date-tile time\{/);
  const begin=app.indexOf('  function calendarClock(');
  const end=app.indexOf('\n  function updateDateTiles(',begin);
  assert(begin>=0&&end>begin,'clock formatter exists');
  const context={Intl,Date};
  vm.runInNewContext(app.slice(begin,end),context);
  const clock=(zone,iso)=>context.calendarClock(zone,new Date(iso));
  assert.equal(clock('America/New_York','2026-12-15T14:07:59Z'),'9:07 AM');
  assert.equal(clock('Asia/Manila','2026-12-15T14:07:59Z'),'10:07 PM');
  assert.equal(clock('America/New_York','2026-07-01T14:07:59Z'),'10:07 AM');
  assert.equal(clock('America/New_York','2026-03-08T07:05:00Z'),'3:05 AM');
  for(const zone of ['America/New_York','Asia/Manila'])
    assert.doesNotMatch(clock(zone,'2026-12-15T14:07:59Z'),/\d+:\d+:\d+/);
});
test('Every reviewed display uses the ET reset label and its PH equivalent',()=>{
 assert.match(html,/class="review-reset-caption"/);
 assert.match(app,/reviews\.nextMidnightET\(\)/);
 assert.match(app,/reviews\.resetLabel\(\)/);
 assert.match(app,/refreshReviewResetText\(\)/);
 assert.doesNotMatch(html,/6 AM PHT|6:00 AM Manila time/);
 assert.doesNotMatch(app,/6 AM PHT|6:00 AM Manila workday reset/);
 const now=Date.parse('2026-12-14T16:00:00Z');
 assert.equal(reviews.nextMidnightET(now),'2026-12-15T05:00:00.000Z');
 assert.match(reviews.resetLabel(now),/1:00 PM PHT/);
});
test('One-tap date presets replace old dropdown and only Confirm saves',()=>{
 assert.match(app,/class="followup-presets"/);
 for(const value of ['tomorrow','days2','days3','week1','week2','month1','custom'])
   assert(app.includes("'"+value+"'"));
 assert.match(app,/button\[data-focus-followup-choice\]/);
 assert.match(app,/data-focus-followup-confirm/);
 assert.doesNotMatch(app,/<select data-focus-followup-choice/);
 assert.match(styles,/\.followup-presets button\[aria-pressed="true"\]/);
 assert.match(app,/await window\.boardBridge\.saveAction\(kind,id,\{owner,review:date\}\)/);
 assert.match(app,/if\(previewDate!==date\)/);
});
test('ET also drives task scoring and new weekly health observations',()=>{
 assert.match(sync,/core\.easternToday_\(stamp\)/);
 assert.match(sync,/weeklyHealthHistory\/ET_/);
 assert.match(sync,/date_calendar_version:'ET-v3'/);
 assert.match(sync,/calendarCutover\?observedChanges\.filter/);
 assert.match(sync,/\['due_date','delivered_on'\]/);
 assert.match(read('public/index.html'),/Weekly trends · ET/);
 assert.equal(trend.evolve(null,{guild:[],custom:[],roadmap:[],improvements:[],adhoc:[]},
   '2026-12-15T02:00:00Z','2026-12-14').timezone,'America/New_York');
 assert.equal(actions.easternWorkdayDate(Date.parse('2026-12-15T02:00:00Z')),'2026-12-14');
});
test('Date-only ClickUp custom fields retain their literal dates',()=>{
 assert.equal(core.clickUpDateISO_('2027-01-05'),'2027-01-05');
 assert.equal(core.clickUpDateISO_(Date.parse('2027-01-05T00:00:00Z')),'2027-01-05');
 assert.equal(core.clickUpDateISO_(Date.parse('2026-12-12T18:00:00Z')),'2026-12-13');
 assert.equal(core.dayISO_(Date.parse('2027-01-05T00:00:00Z')),'2027-01-04');
});
