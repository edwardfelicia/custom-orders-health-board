const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'../public',file),'utf8');
const html=read('index.html'),css=read('select-controls.css'),
  sw=read('sw.js'),app=read('board-app.js');
test('Every dashboard, header and Pomodoro select uses one consistent closed-control style',()=>{
 assert.match(css,/:is\(\.page,\.header-tools-panel,\.pomo-widget,\.pomo-stats-card\) select:not\(\[multiple\]\)/);
 assert.match(css,/min-height:40px/);
 assert.match(css,/padding:9px 38px 9px 13px/);
 assert.match(css,/background-position:calc\(100% - 18px\)/);
 assert.match(css,/background-repeat:no-repeat/);
 assert.match(css,/html\[data-theme="dark"\]/);
 assert.match(css,/\.focus-toolbar label\{min-width:0\}/);
 assert.match(css,/\.action-identity\{padding:12px 16px/);
});
test('Select CSS loads after all other styles and is available in the offline PWA',()=>{
 const pos=html.indexOf('href="./select-controls.css"');
 assert(pos>html.indexOf('href="./guild-timeline.css"'));
 assert(pos>html.indexOf('href="./focus-companion.css"'));
 assert.match(sw,/select-controls\.css/);
 assert.match(sw,/nf-focus-shell-20261214-dynamic-team-selects/);
});
test('Floating person rail can wrap and scroll for newly added members',()=>{
 assert.match(css,/\.followup-people\{[\s\S]*?display:flex/);
 assert.match(css,/flex-wrap:wrap/);
 assert.match(css,/max-height:104px/);
 assert.match(css,/overflow-y:auto/);
 assert.match(html,/id="followup-people"/);
 assert(!html.includes('data-followup-person="Drew"'));
 assert.match(app,/teamFollowups\.people\(state\.board\)/);
 assert.match(app,/focusedPerson/);
});
