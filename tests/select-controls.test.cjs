const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'../public',file),'utf8');
const html=read('index.html'),css=read('select-controls.css'),
  sw=read('sw.js'),app=read('board-app.js');
test('All dashboard dropdowns retain native arrows with adequate text inset',()=>{
 assert.match(css,/:is\(\.page,\.header-tools-panel,\.pomo-widget,\.pomo-stats-card\) select:not\(\[multiple\]\)/);
 assert.match(css,/min-height:40px/);
 assert.match(css,/padding:8px 12px/);
 assert.match(css,/native, accessible select arrow/);
 assert.doesNotMatch(css,/appearance:none|gradient\(|background-position:calc/);
 assert.match(css,/\.focus-toolbar label\{min-width:0\}/);
 assert.match(css,/\.action-identity\{padding:12px 16px/);
});
test('Select CSS loads after all other styles and is available in the offline PWA',()=>{
 const pos=html.indexOf('href="./select-controls.css"');
 assert(pos>html.indexOf('href="./guild-timeline.css"'));
 assert(pos>html.indexOf('href="./focus-companion.css"'));
 assert.match(sw,/select-controls\.css/);
 assert.match(sw,/const VERSION='nf-focus-shell-\d{8}-[a-z0-9-]+';/);
});
test('Floating person rail can wrap and scroll for newly added members',()=>{
 assert.match(css,/\.followup-people\{[\s\S]*?display:flex/);
 assert.match(css,/flex-wrap:wrap/);
 assert.match(css,/max-height:104px/);
 assert.match(css,/overflow-y:auto/);
 assert.match(html,/id="followup-people"/);
 assert(!html.includes('data-followup-person="Drew"'));
 assert.match(app,/teamFollowups\.pendingPeople\(state\.board,portfolio,reviewedHere\)/);
 assert.match(css,/#followup-people\[hidden\]\{display:none\}/);
 assert.match(app,/focusedPerson/);
});
