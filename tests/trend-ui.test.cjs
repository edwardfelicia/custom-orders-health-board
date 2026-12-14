const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=read('public/index.html'),app=read('public/board-app.js'),sw=read('public/sw.js');
const roadmap=read('docs/NEXT_PHASES.md');
test('Phase 3 trend interface and cache assets precede board startup',()=>{
 for(const id of ['overview-trends-details','trends-coverage','trends-week',
  'trends-workstream','trends-metrics','trends-chart','trends-table','trends-sources'])
  assert(html.includes('id="'+id+'"'),id);
 assert(html.indexOf('trend-view.js')<html.indexOf('board-app.js'));
 assert(html.includes('trends.css'));
 assert(sw.includes("'./trends.css'")&&sw.includes("'./trend-view.js'"));
});
test('Trend rendering is loaded on snapshot changes and selector changes',()=>{
 assert.match(app,/const trendView=window.NFTrendView/);
 assert.match(app,/function drawTrends\(/);
 const start=app.indexOf('  function render() {');
 const end=app.indexOf('\n  function loadBoard()',start);
 assert(start>=0&&end>start,'Expected render to exist');
 assert.match(app.slice(start,end),/drawTrends\(\)/);
 assert.match(app,/meta\.source_sync/);
 assert.match(app,/addEventListener\('change',drawTrends\)/);
});
test('Drew view, digest and ledger remain planning-only',()=>{
 // Private planning notes were moved out of this public repository.
 assert.match(roadmap,/Internal documentation relocated/);
 assert(!app.includes('sendDrewDigest'));
 assert(!app.includes('sendMonthlyDigest'));
 assert(!app.includes('createDrewLedger'));
});
test('Phase 3 is read-only; no client historical writes or extra sign-in privileges',()=>{
 const rules=read('firestore.rules');
 assert.match(rules,/match \/board\/current/);
 assert.match(rules,/allow get: if approved\(\)/);
 assert.match(rules,/allow list, create, update, delete: if false/);
 assert(!app.includes('setDoc('));
 assert(!app.includes('getDoc('));
});
