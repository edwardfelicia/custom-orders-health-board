const test=require('node:test'),assert=require('node:assert/strict');
const monitor=require('../src/sync-growth.cjs');
const ui=require('../public/storage-usage.js');
const stamp='2026-12-14T11:30:00.000Z';
const kib=1024;
test('One bounded daily record, first baseline not invented, subsequent same-day replaced',()=>{
 const first=monitor.observe([], '2026-12-14',stamp,20*kib,120*kib);
 assert.equal(first.summary.source,'sync-json-only');
 assert.equal(first.summary.current_bytes,140*kib);
 assert.equal(first.summary.level,'baseline');
 assert.equal(first.summary.change_pct,null);
 assert.deepEqual(first.history.map(x=>x.day),['2026-12-14']);
 const second=monitor.observe(first.history,'2026-12-14',stamp,25*kib,130*kib);
 assert.equal(second.summary.current_bytes,155*kib);
 assert.equal(second.history.length,1);
 assert.equal(second.history[0].total_bytes,155*kib);
});
test('Real seven-day increases warn only after both absolute and percent limits',()=>{
 const baseline=monitor.observe([], '2026-12-07',stamp,100*kib,100*kib);
 const warning=monitor.observe(baseline.history,'2026-12-14',stamp,125*kib,150*kib);
 assert.equal(warning.summary.level,'warning');
 assert.equal(warning.summary.baseline_day,'2026-12-07');
 assert.equal(warning.summary.change_bytes,75*kib);
 assert.equal(warning.summary.change_pct,37.5);
 const critical=monitor.observe(baseline.history,'2026-12-14',stamp,180*kib,190*kib);
 assert.equal(critical.summary.level,'critical');
 assert.equal(critical.summary.change_bytes,170*kib);
 const tiny=monitor.observe([
   {day:'2026-12-07',board_bytes:1*kib,state_bytes:1*kib}
 ],'2026-12-14',stamp,4*kib,4*kib);
 assert.equal(tiny.summary.level,'normal');
 const drop=monitor.observe(baseline.history,'2026-12-14',stamp,85*kib,80*kib);
 assert.equal(drop.summary.level,'normal');
 assert.equal(drop.summary.change_pct,-17.5);
});
test('Missing week-old record does not fake a comparison and bounded fallback is explicit',()=>{
 const recent=[{day:'2026-12-12',board_bytes:30*kib,state_bytes:40*kib}];
 const none=monitor.observe(recent,'2026-12-14',stamp,40*kib,50*kib);
 assert.equal(none.summary.level,'baseline');
 assert.equal(none.summary.baseline_day,null);
 const older=monitor.observe([{day:'2026-12-05',board_bytes:30*kib,state_bytes:40*kib}],
   '2026-12-14',stamp,40*kib,50*kib);
 assert.equal(older.summary.baseline_day,'2026-12-05');
 const obsolete=monitor.observe([{day:'2026-12-03',board_bytes:30*kib,state_bytes:40*kib}],
   '2026-12-14',stamp,40*kib,50*kib);
 assert.equal(obsolete.summary.baseline_day,null);
});
test('History sanitizes corrupt/future/out-of-scope records and retains at most 35 days',()=>{
 assert.equal(monitor.dayNumber('2026-02-30'),null);
 assert.equal(monitor.dayNumber('2026-12-14')!==null,true);
 const history=[];
 for(let i=45;i>=0;i--){
   const day=new Date(Date.parse('2026-12-14T00:00:00Z')-i*86400000).toISOString().slice(0,10);
   history.push({day,board_bytes:50*kib,state_bytes:60*kib});
 }
 history.push({day:'2027-01-01',board_bytes:100,state_bytes:100});
 history.push({day:'2026-12-08',board_bytes:'secret',state_bytes:1});
 history.push({day:'2026-12-01',board_bytes:950000,state_bytes:1});
 const result=monitor.observe(history,'2026-12-14',stamp,60*kib,70*kib);
 assert(result.history.length<=35);
 assert(result.history.every(x=>x.day<='2026-12-14'));
 assert(result.history.every(x=>Number.isSafeInteger(x.total_bytes)));
 assert.equal(result.history.at(-1).day,'2026-12-14');
 assert.equal(result.history.filter(x=>x.day==='2026-12-14').length,1);
});
test('Invalid sizes and timestamps fail without storing or showing fabricated totals',()=>{
 assert.throws(()=>monitor.observe([], '2026-12-14',stamp,900001,0),/Invalid/);
 assert.throws(()=>monitor.observe([], '2026-12-14','bad date',2,3),/Invalid/);
 assert.throws(()=>monitor.observe([], '2026-02-30',stamp,2,3),/Invalid/);
 assert.equal(ui.growthModel({}).level,'unknown');
 assert.equal(ui.growthModel({source:'sync-json-only',current_bytes:'50000',
   measured_at:stamp},Date.parse(stamp)).level,'unknown');
});
test('Client labels sampled JSON as partial, never as Firestore storage percentage',()=>{
 const stored=monitor.observe(
   [{day:'2026-12-07',board_bytes:100*kib,state_bytes:100*kib}],
   '2026-12-14',stamp,125*kib,150*kib);
 const m=ui.growthModel(stored.summary,Date.parse(stamp)+60000);
 assert.equal(m.level,'warning');
 assert.match(m.label,/KiB/);
 assert.equal(m.change,'+37.5% since 12-07');
 assert.match(m.details,/Not billed Firestore storage/);
 assert.match(m.details,/Excludes user documents/);
 assert(!m.label.includes('GiB'));
 const stale=ui.growthModel(stored.summary,Date.parse(stamp)+25*3600000);
 assert.equal(stale.level,'stale');
 assert.match(stale.change,/stale/);
});
test('Client rendering only writes text content and meaningful status',()=>{
 const elements={};
 for(const id of ['sync-json-growth','sync-json-value','sync-json-trend'])
   elements[id]={dataset:{},textContent:'',title:''};
 const root={getElementById:id=>elements[id]||null};
 const value=monitor.observe([], '2026-12-14',stamp,20*kib,40*kib).summary;
 const m=ui.renderGrowth(value,root,Date.parse(stamp)+60000);
 assert.equal(m.level,'baseline');
 assert.match(elements['sync-json-value'].textContent,/KiB/);
 assert.equal(elements['sync-json-trend'].textContent,'7-day baseline building');
 assert.match(elements['sync-json-growth'].title,/Not billed Firestore storage/);
 assert.equal(elements['sync-json-growth'].dataset.level,'baseline');
 ui.renderGrowth(null,root,Date.parse(stamp));
 assert.equal(elements['sync-json-value'].textContent,'Unavailable');
 assert.equal(elements['sync-json-growth'].dataset.level,'unknown');
});
