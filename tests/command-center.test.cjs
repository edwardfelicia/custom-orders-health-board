const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const center=require('../public/command-center.js');
const get=name=>fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
const sync='2026-12-17T08:00:00Z',now=Date.parse('2026-12-17T08:20:00Z');
const streams=['guild','custom','roadmap','improvements','adhoc'];
function fixture(){
 const board={meta:{last_sync:sync,source_sync:streams.map(key=>({key,last_success:sync,tasks_read:5}))}};
 const daily={status:'ready',priorities:[{key:'custom:a'}],changesVerified:false,counts:{new:0,updated:0}};
 const portfolio={totals:{red:2,unavailable:0},sources:streams.map(key=>({key,available:true,red:key==='custom'?2:0,amber:0}))};
 const followup={sourceReady:true,unavailable:0,totals:{waiting:3}};
 return{board,daily,portfolio,followup,nowMs:now};
}
test('Command center does not manufacture changes or personal decision counts',()=>{
 const model=center.build(fixture());
 assert.equal(model.trust.status,'ready');
 assert.deepEqual(model.cards.map(x=>x.value),['1','3','—','2']);
 assert.match(model.cards[0].detail,/not assumed personal approvals/);
 assert.match(model.cards[3].detail,/reviewed items/);
});
test('Source confidence fails closed when feeds are absent, failed or outdated',()=>{
 const base=fixture();
 assert.equal(center.confidence(null,base.daily,now).status,'unknown');
 assert.equal(center.confidence({...base.board,meta:{...base.board.meta,latest_result:'error'}},base.daily,now).status,'error');
 const partial=fixture();partial.board.meta.source_sync.pop();
 assert.equal(center.build(partial).trust.status,'partial');
 assert.match(center.build(partial).summary,/Do not treat an empty brief as an all-clear/);
 assert.equal(center.confidence(base.board,base.daily,Date.parse(sync)+50*60000).status,'delayed');
 assert.equal(center.confidence(base.board,base.daily,Date.parse(sync)+61*60000).status,'overdue');
 assert.equal(center.confidence(base.board,base.daily,Date.parse(sync)+181*60000).status,'stale');
});
test('Every workstream has its own safety-aware evidence check',()=>{
 for(const stream of streams){
  const ctx=center.taskContext({key:stream+':a'},{priorities:[{key:stream,health:'red',order:{
   task_id:'a',status:'Open',due_date:'2026-12-19',waiting_on:'Drew',assignees:[{name:'Emily'}]
  }}]});
  assert.equal(ctx.found,true);
  assert.equal(ctx.status,'Open');
  assert.match(ctx.playbook,/verify|Verify|Check|Confirm/);
 }
 const unknown=center.taskContext({key:'custom:b'},{priorities:[]});
 assert.equal(unknown.found,false);
 assert.match(unknown.playbook,/customer/i);
});
test('Command center and inline evidence preserve existing components and mobile access',()=>{
 const html=get('index.html'),app=get('board-app.js'),css=get('command-center.css'),sw=get('sw.js');
 for(const id of ['command-center-section','command-center-trust','command-center-cards',
   'manual-review-guide','daily-brief-section','followup-auto-section','focus-section'])
   assert.match(html,new RegExp('id="'+id+'"'));
 assert(html.indexOf('src="./command-center.js"')<html.indexOf('src="./board-app.js"'));
 assert.match(app,/function drawCommandCenter/);
 assert.match(app,/taskContext\(entry,prioritized\)/);
 assert.match(css,/@media\(max-width:480px\)/);
 assert.match(sw,/command-center\.js/);
 assert.match(sw,/command-center\.css/);
 assert(!/fetch\s*\(|sendMessage\s*\(|saveAction\s*\(/.test(get('command-center.js')));
});

test('Essentials mode changes only presentation and retains full-view recovery',()=>{
 const html=get('index.html'),app=get('board-app.js'),css=get('command-center.css');
 assert.match(html,/id="overview-density-toggle"/);
 assert.match(app,/function setOverviewDensity/);
 assert.match(app,/nf-overview-essentials/);
 assert.match(app,/drawDailyBrief\(overviewModel\)/);
 assert.match(css,/overview-essentials/);
 assert.match(css,/#overview-actions-details/);
 assert.match(html,/id="manual-review-guide"/);
});

test('Smart Catch-All overview separates all immediate checks, waiting, gaps and source health',()=>{
 const f=fixture();f.portfolio.totals.amber=38;
 f.daily.coordination={sourceReady:true,coverageComplete:false,counts:{attention:4,urgentCoverage:1,coverage:24,tracked:12,approval:0,handled:9,scheduled:2,reviewed:1}};
 const m=center.build(f);assert.deepEqual(m.cards.map(x=>x.value),['5','12','23','40']);
 assert.match(m.cards[0].detail,/up to 3/);assert.match(m.summary,/not an all-clear/);
 f.daily.status='stale';assert.equal(center.build(f).cards[0].value,'—');
});
