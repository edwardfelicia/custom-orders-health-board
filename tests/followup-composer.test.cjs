const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const file=name=>fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
const html=file('index.html'),app=file('board-app.js'),sw=file('sw.js'),
  ui=file('followup-composer.js'),css=file('followup-composer.css');
const followups=require('../public/team-followups.js');
function row(id,name,who='Emily',more={}){
 return{key:'roadmap',task_id:id,name,waiting_on:who,
   url:'https://app.clickup.com/t/'+id,health:'amber',...more};
}
const board={followup_index:{source:'explicit-waiting-on',scanned_sources:5,
 people:['Emily'],items:[
  row('video','Marketing Videos',{toString:()=> 'Emily'},{product_id:'parent1',product_name:'Dice'}),
  row('mailer','Retailer Mailer','Emily',{product_id:'parent1',product_name:'Dice'}),
  row('name','Final Product Name','Emily',{product_id:'parent2',product_name:'Counter Dice'})
]}};
test('Composer is only activated by the existing follow-up launcher',()=>{
 assert.match(html,/id="followup-composer-dialog"/);
 assert.match(html,/id="followup-composer-items"/);
 assert.match(html,/id="followup-composer-text"[^>]*spellcheck="true"/);
 for(const id of ['followup-composer-select-all','followup-composer-select-candidates',
  'followup-composer-select-none','followup-composer-regenerate',
  'followup-composer-copy','followup-composer-close','followup-composer-selected-count'])
  assert(html.includes('id="'+id+'"'),id);
 assert(html.indexOf('src="./team-followups.js"')<
   html.indexOf('src="./followup-composer.js"'));
 assert(html.indexOf('src="./followup-composer.js"')<
   html.indexOf('src="./board-app.js"'));
 assert.match(app,/followupComposer\?\.open\(/);
 assert.match(app,/Preview & copy/);
 assert.match(html,/id="followup-copy"[^>]*>Preview &amp; copy/);
 assert.match(sw,/followup-composer\.js/);
 assert.match(sw,/followup-composer\.css/);
});
test('Subset and all-task plain-text copies remain grouped by verified parent IDs',()=>{
 const chosen=followups.select(board,null,null,'Emily');
 assert.equal(chosen.eligible,3);
 const all=followups.message(chosen);
 assert.equal((all.match(/https:\/\/app\.clickup\.com\/t\//g)||[]).length,3);
 assert.equal((all.match(/Product Roadmap — Dice\n/g)||[]).length,1);
 const subset=followups.message({...chosen,items:[chosen.items[1]]});
 assert.match(subset,/• Retailer Mailer/);
 assert(!subset.includes('Marketing Videos'));
 assert(!subset.includes('Final Product Name'));
 assert(!subset.includes(']('));
});
test('Evidence and copy safeguards are retained; no automatic sends or ClickUp writes',()=>{
 assert.match(ui,/new Set\(entries\.map\(\(_,i\)=>i\)\)/);
 assert.match(ui,/decision\.draftEligible/);
 assert.match(ui,/current\.stale/);
 assert.match(ui,/current\.edited/);
 assert.match(ui,/textarea/); // manual editing stays on screen
 assert.match(ui,/session\.copyText\(area\.value\)/);
 assert.match(ui,/https:\/\/app\.clickup\.com\/t\/'\+id/);
 assert.match(ui,/nothing was sent|Nothing was sent/i);
 assert.doesNotMatch(ui,/fetch\s*\(|sendMessage\s*\(|saveAction\s*\(|createActivityEvent\s*\(/);
 assert.match(css,/grid-template-columns/);
 assert.match(css,/@media\(max-width:700px\)/);
 assert.match(css,/focus-visible/);
});
