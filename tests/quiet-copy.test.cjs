const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const text=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const html=text('public/index.html'),app=text('public/board-app.js'),css=text('public/styles.css');
test('Familiar tab layout and functional controls remain after copy cleanup',()=>{
 for(const id of ['overview-workspace','guild-workspace','custom-workspace',
   'roadmap-workspace','improvements-workspace','adhoc-workspace',
   'focus-card','focus-prev','focus-next','action-person','followup-fab',
   'followup-panel','followup-copy','db-storage-strip','sync-json-growth',
   'pomo-launcher','pomo-widget','pomo-settings','roadmap-copy-review']){
   assert(html.includes('id="'+id+'"'),id);
 }
 assert.match(html,/aria-label="Operations workspaces"/);
 assert.match(html,/id="focus-feedback"[^>]*role="status"/);
 assert.match(html,/rel="icon" type="image\/svg\+xml"/);
});
test('Default Overview hides redundant status copy but reveals real problems',()=>{
 assert.match(html,/id="overview-review-note" hidden/);
 assert.match(html,/id="overview-reviewed-summary" hidden/);
 assert.match(html,/id="overview-parked-info" hidden/);
 assert.match(app,/source\.hidden=totals\.unavailable===0&&totals\.unscored===0/);
 assert.match(app,/reviewedSummary\.hidden=!totals\.reviewed/);
 assert.match(app,/parkedSummary\.hidden=!totals\.parked/);
 assert.match(app,/byId\('overview-review-note'\)\.hidden=!totals\.reviewed&&!totals\.parked/);
 assert.match(html,/id="overview-source-state"/);
 assert.match(html,/id="overview-count-reviewed"/);
});
test('Screen copy is shorter without hiding the verified states',()=>{
 assert(!html.includes('OPERATIONS / FIVE CONNECTED WORKSTREAMS'));
 assert(!html.includes('THE GUILD / MONITORING'));
 assert(!html.includes('STEP 05 / THE ATTENTION QUEUE'));
 assert(!html.includes('Full queues stay available without filling your screen'));
 assert(!html.includes('vicky-digest-count'));
 assert(!html.includes('copy-claude-note'));
 assert(!html.includes('Explore when needed'));
 assert.match(css,/\.stats \.stat-card\.stat-action \.stat-note\{display:none\}/);
 assert.match(css,/#overview-workspace \.overview-stat>span:last-child\{display:none\}/);
 assert.match(css,/\.focus-decision-panel:empty\{display:none\}/);
});
test('Critical meaning still visible: read-only, scheduled date confirmation, reviewed reset',()=>{
 assert.match(html,/Read-only ClickUp snapshot/);
 assert.match(html,/class="review-reset-caption"/);
 assert.match(html,/Review plans stay private/);
 assert.match(html,/title="Starts with the Daily Operations Brief/);
 assert.match(html,/Sheet dates are plans, not confirmed factory commitments/);
 assert.match(app,/Only Confirm saves/);
 assert.match(app,/ClickUp health and status stay unchanged/);
 assert.match(app,/Nothing was sent automatically/);
 assert.match(app,/Next check: /);
 assert.match(app,/Review due today or overdue/);
});
