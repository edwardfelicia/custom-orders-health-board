const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const model=require('../src/guild-timeline.cjs');
const viewSource=fs.readFileSync(path.join(__dirname,'../public/guild-timeline-view.js'),'utf8');
const env={module:{exports:{}},window:{}};
vm.runInNewContext(viewSource,env,{filename:'guild-timeline-view.js'});
const view=env.module.exports;
const row=(product,health='ON TRACK',note='Notes')=>[product,'Y','10000','400','20','10','45','30','37','1-Nov-26','21-Nov-26','1-Dec-26','15-Jan-27','6-Mar-27','12-Apr-27','162','27-Dec-26','56','20','In Progress',health,note];
const values=[
 ['Project Start (default)','1-Nov-26'],
 ['Boat Deadline (on boat by)','1-May-27'],
 ['Fulfillment Target','31-Jul-27'],
 ['CNY Start (factory closed)','3-Feb-27'],
 ['CNY End','23-Feb-27'],
 ['Default Ship Days (sea)','37'],
 ['Product','Mold?','Quantity','Units/Day','Mold days','Sample days','Prod days','Pack days','Ship days','Start','Mold end','Sample end','Prod end','On boat','Arrival','Total days','Must start by','Buffer to boat (d)','CNY delay (d)','Status','Health','Notes'],
 row('Metal dice set'),
 row('Popcorn bucket','AT RISK','Needs testing <script>alert(1)</script>')
];
test('Parse exact source columns, use displayed Sheet health and dates, retain separate source',()=>{
 const p=model.parseTimeline(values,'2026-12-14T08:00:00Z','1CA50uH7F3tvtQt25T_gAnZrNfEiSx8wBoF_Vo3j4DW4');
 assert.equal(p.status,'ok');assert.equal(p.counts.products,2);assert.equal(p.counts.at_risk,1);
 assert.equal(p.items[1].health,'AT RISK');assert.equal(p.items[0].quantity,10000);
 assert.equal(p.items[0].production_end,'2027-01-15');assert.equal(p.parameters.cny_start,'2027-02-03');
 assert.equal(p.items[0].source_row,8);assert.equal(p.items[0].buffer_to_boat_days,56);
 assert(!p.items[0].task_id,'Sheet rows must not be invented as ClickUp tasks');
});
test('Reject invalid dates and missing or empty source instead of false green',()=>{
 assert.equal(model.date('31-Feb-27'),'');assert.equal(model.date('1-May-27'),'2027-05-01');
 assert.throws(()=>model.parseTimeline([['a']],'now','sheet'),/header/);
 const empty=values.slice(0,7);
 assert.throws(()=>model.parseTimeline(empty,'now','sheet'),/No timeline/);
});
test('Source read error does not discard last valid data, but marks it stale',()=>{
 const good=model.parseTimeline(values,'2026-12-14T08:00:00Z','1CA50uH7F3tvtQt25T_gAnZrNfEiSx8wBoF_Vo3j4DW4');
 const stale=model.unavailable(good,'Unable to read sheet');
 assert.equal(stale.status,'stale');assert.equal(stale.read_at,good.read_at);assert.equal(stale.items.length,2);
 assert.equal(model.unavailable(null,'Not configured').status,'unavailable');
});
test('Render accessible separate Gantt, CNY/boat deadline, safely escape Sheet values',()=>{
 const p=model.parseTimeline(values,'2026-12-14T08:00:00Z','1CA50uH7F3tvtQt25T_gAnZrNfEiSx8wBoF_Vo3j4DW4');
 const result=view.render(p);
 assert.match(result.chart,/guild-gantt-cny/);assert.match(result.chart,/guild-gantt-deadline/);
 assert.match(result.table,/Popcorn bucket/);assert.match(result.table,/AT RISK/);
 assert.match(result.table,/&lt;script&gt;/);assert.doesNotMatch(result.table,/<script>/);
 assert.match(result.status,/Last successful sheet read/);
 const unavailable=view.render(null);
 assert.match(unavailable.status,/not connected/);assert.equal(unavailable.chart,'');
});
test('Sheet access is opt-in and failure is isolated from existing ClickUp sync',()=>{
 const sync=fs.readFileSync(path.join(__dirname,'../scripts/sync.mjs'),'utf8');
 const workflow=fs.readFileSync(path.join(__dirname,'../.github/workflows/sync.yml'),'utf8');
 assert.match(sync,/process\.env\.GUILD_TIMELINE_SHEET_ID/);
 assert.match(sync,/catch\(error\)/);
 assert.match(sync,/board\.guild_timeline=guildSchedule/);
 assert.match(workflow,/GUILD_TIMELINE_SHEET_ID:/);
});
test('Guild view is distinct from ClickUp health and script is loaded before board app',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
 const app=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
 assert.match(html,/data-guild-tab="timeline"/);
 assert(html.indexOf('src="./guild-timeline-view.js"')<html.indexOf('src="./board-app.js"'));
 assert(app.includes('board.guild_timeline'));
 assert(app.includes("['today','ontrack','timeline']"));
});
