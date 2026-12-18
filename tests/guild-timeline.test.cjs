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
// Synthetic Client View worksheet, including its own AO:AW chart helpers and
// AY1:AY3 planning dates. No real client names, products, or private sheet data.
function clientFixture(){
 const rows=Array.from({length:13},()=>[]);
 const cell=(r,c,v)=>{while(rows[r].length<=c)rows[r].push('');rows[r][c]=v;};
 cell(0,0,'Example Guild | Production timeline');cell(0,50,'3-Feb-27');
 cell(1,0,'Updated 18 Dec 2026 | On boat by 1 May 2027');cell(1,50,'23-Feb-27');
 cell(2,0,'On track: 1 Watch: 1 At risk: 1 Late: 0');cell(2,50,'1-May-27');
 const headers=['Product','Where it is now','Expected on the boat','Days to spare','Status','Next step'];
 headers.forEach((v,i)=>cell(4,i,v));
 ['type','stage idx','live start','mold end','sample end','prod end','on boat','arrival','done from']
   .forEach((v,i)=>cell(4,40+i,v));
 function product(index,values,helpers){
   values.forEach((v,i)=>cell(index,i,v));
   helpers.forEach((v,i)=>cell(index,40+i,v));
 }
 product(5,['Example Card','Sample','23 Mar 2027','39','On track','Confirm source artwork.'],
   ['factory','2','46374','46374','46389','46419','46469','46506','1-Nov-26']);
 product(6,['Example Book','Not started yet','12 Apr 2027','19','Watch','Review page count.'],
   ['factory','0','3/1/2027','3/1/2027','3/8/2027','4/7/2027','12-Apr-27','19-May-27']);
 product(7,['Example Bucket','Sample','24 Apr 2027','7','At risk','Check <script>alert(1)</script> sample.'],
   ['factory','2','12/18/2026','12/18/2026','1/14/2027','25-Mar-27','24-Apr-27','31-May-27','1-Nov-26']);
 product(8,['Example Shirt','Printed in the US',null,null,'Not on the boat','Produced separately.'],['us']);
 cell(10,0,'Legend: Gray bars are completed work.');
 return rows;
}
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
test('Source read error retains only prior Client View values and marks them stale',()=>{
 const good=model.parseClientView(clientFixture(),'2026-12-18T09:00:00Z','synthetic-test-sheet-id-00000000000000');
 const stale=model.unavailable(good,'Unable to read sheet');
 assert.equal(stale.status,'stale');assert.equal(stale.read_at,good.read_at);assert.equal(stale.items.length,4);
 assert.equal(model.unavailable(null,'Not configured').status,'unavailable');
});
test('Render Client View columns and its Gantt without showing legacy Timeline data',()=>{
 const p=model.parseClientView(clientFixture(),'2026-12-18T09:00:00Z','synthetic-test-sheet-id-00000000000000');
 const result=view.render(p);
 assert.match(result.chart,/guild-gantt-cny/);assert.match(result.chart,/guild-gantt-deadline/);
 assert.match(result.chart,/guild-gantt-done/);
 assert.doesNotMatch(result.chart,/Example Shirt/,'Non-boat items are not factory chart stages');
 assert.match(result.table,/Example Bucket/);assert.match(result.table,/At risk/);
 assert.match(result.table,/Expected on the boat/);
 assert.match(result.table,/Days to spare/);
 assert.match(result.table,/Where it is now/);
 assert.match(result.table,/Next step/);
 assert.match(result.table,/&lt;script&gt;/);assert.doesNotMatch(result.table,/<script>/);
 assert.match(result.summary,/Watch/);assert.match(result.summary,/Not on the boat/);
 assert.match(result.status,/Source: Client View tab/);
 assert.match(result.status,/Last successful Sheet read/);
 assert.match(result.status,/gid=1253493922/);
 assert.doesNotMatch(result.table,/>Quantity</);
 const legacy=model.parseTimeline(values,'2026-12-14T08:00:00Z','synthetic-test-sheet-id-00000000000000');
 const notReused=view.render(legacy);
 assert.match(notReused.status,/Client View has not been synchronized yet/);
 assert.equal(notReused.table,'');
 const unavailable=view.render(null);
 assert.match(unavailable.status,/Client View has not been synchronized yet/);
 assert.equal(unavailable.chart,'');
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

test('Client View parser reads its own visible statuses, dates, notes and rows',()=>{
 const result=model.parseClientView(clientFixture(),'2026-12-18T09:00:00Z','synthetic-test-sheet-id-00000000000000');
 assert.equal(model.TAB,'Client View');
 assert.equal(model.GID,1253493922);
 assert.equal(result.source_tab,'Client View');
 assert.equal(result.status,'ok');
 assert.equal(result.items.length,4);
 assert.deepEqual(result.counts,{products:4,on_track:1,watch:1,at_risk:1,late:0,not_on_boat:1,unscored:0});
 assert.equal(result.items[0].on_boat,'2027-03-23','Visible boat date, not Timeline plan');
 assert.equal(result.items[0].buffer_to_boat_days,39);
 assert.equal(result.items[0].status,'Sample');
 assert.equal(result.items[0].notes,'Confirm source artwork.');
 assert.equal(result.items[0].start,'2026-12-18','Google serial in helper');
 assert.equal(result.items[0].source_row,6);
 assert.equal(result.items[3].on_boat,'');
 assert.equal(result.items[3].health,'NOT ON THE BOAT');
 assert.equal(result.parameters.boat_deadline,'2027-05-01');
 assert.equal(result.parameters.cny_start,'2027-02-03');
 assert.equal(result.parameters.cny_end,'2027-02-23');
 assert.equal(result.parameters.latest_arrival,'2027-05-31');
 assert.match(result.sheet_url,/gid=1253493922/);
 assert.equal(model.date('23 Mar 2027'),'2027-03-23');
 assert.equal(model.date('12/18/2026'),'2026-12-18');
 assert.equal(model.date('46374'),'2026-12-18');
 assert.throws(()=>model.parseClientView(values,'now','synthetic'),/Client View headers/);
 assert.throws(()=>model.parseClientView(clientFixture().slice(0,5),'now','synthetic'),/No Client View/);
});
test('Old Timeline state is not re-labeled as fresh Client View on API failure',()=>{
 const current=model.parseClientView(clientFixture(),'2026-12-18T09:00:00Z','synthetic-test-sheet-id-00000000000000');
 const stale=model.unavailable(current,'Unable to read');
 assert.equal(stale.status,'stale');
 assert.equal(stale.source_tab,'Client View');
 assert.equal(stale.items.length,4);
 const legacy=model.parseTimeline(values,'2026-12-14T08:00:00Z','synthetic-test-sheet-id-00000000000000');
 assert.equal(model.unavailable(legacy,'Client View not read').status,'unavailable');
});
test('Service account fetch requests only the Client View tab; never Timeline',async()=>{
 const crypto=require('node:crypto');
 const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:1024});
 const credentials={client_email:'test@synthetic.invalid',private_key:privateKey.export({type:'pkcs8',format:'pem'})};
 const urls=[];
 const fetcher=async(url)=>{
   urls.push(url);
   if(url.includes('oauth2.googleapis.com/token'))
     return{ok:true,json:async()=>({access_token:'synthetic-token'})};
   return{ok:true,json:async()=>({values:clientFixture()})};
 };
 const out=await model.requestTimeline('synthetic-sheet-id-00000000000000',credentials,
   '2026-12-18T09:00:00Z',fetcher);
 assert.equal(out.source_tab,'Client View');
 const sheetUrl=urls.find(u=>u.includes('sheets.googleapis.com'));
 assert(sheetUrl);
 assert.match(decodeURIComponent(sheetUrl),/'Client View'!A1:AY120/);
 assert.doesNotMatch(decodeURIComponent(sheetUrl),/'Timeline'!/);
});
