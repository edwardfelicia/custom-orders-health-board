const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function moduleOf(name){
 const text=fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
 const scope={module:{exports:{}},window:{}};vm.runInNewContext(text,scope);return scope.module.exports;
}
const f=moduleOf('team-followups.js');
const row=(key,id,who,health='green',extra={})=>({
 key,task_id:id,name:'Task '+id,health,waiting_on:who,
 url:'https://app.clickup.com/t/'+id,...extra
});
function board(rows,scanned_sources=5,people=['Drew','Vicky','Emily','Arra','Tim']){return{
 followup_index:{source:'explicit-waiting-on',scanned_sources,people,items:rows}
};}
test('Teammates are taken from the synced ClickUp option catalog',()=>{
 assert.deepEqual(Array.from(f.people(board([]))),['Drew','Vicky','Emily','Arra','Tim']);
 assert.equal(f.personName(' vicky '),'vicky');
 assert.equal(f.personName('Tina'),'Tina');
 assert.equal(f.personName('Nobody'),null);
 assert.equal(f.personName('Customer'),null);
 assert.equal(f.verified({waiting_on:'Vicky'},'Vicky'),true);
 assert.equal(f.verified({waiting_on:'Vickyson'},'Vicky'),false);
 assert.equal(f.verified({assignees:[{name:'Emily'}]},'Emily'),false);
 assert.equal(f.select(board([]),null,null,'Tina').ready,false);
});
test('All five sources include green, amber, red and unscored waiting tasks',()=>{
 const b=board([
 row('guild','g','Drew','green'),
 row('custom','c','Drew','amber'),
 row('roadmap','r','Drew','unscored',{status:'blocked'}),
 row('improvements','i','Drew','red'),
 row('adhoc','a','Drew','green'),
 row('guild','other','Vicky','red')]);
 const results=f.select(b,null,null,'Drew');
 assert.equal(results.ready,true);
 assert.equal(results.eligible,5);
 assert.deepEqual(Array.from(results.items,x=>x.key),
   ['guild','custom','roadmap','improvements','adhoc']);
 const draft=f.message(results);
 for(const id of ['g','c','r','i','a'])assert(draft.includes('/'+id));
 assert.match(draft,/Hi Drew!/);
 assert.match(draft,/Waiting On: Drew/);
 assert(!draft.includes('/other'));
});
test('More than ten real Waiting On tasks are all included and draft is not truncated',()=>{
 const b=board(Array.from({length:16},(_,i)=>row('custom','t'+i,'Arra')));
 const selected=f.select(b,null,null,'Arra');
 assert.equal(selected.items.length,16);
 assert.equal(selected.eligible,16);
 const message=f.message(selected);
 assert(message.includes('• Task t15'));
 assert.equal((message.match(/Custom Orders/g)||[]).length,1);
 assert.equal((message.match(/https:\/\/app\.clickup\.com\/t\//g)||[]).length,16);
});
test('Hidden reviewed tasks, bad links, duplicates, unknown lists are omitted',()=>{
 const b=board([row('custom','one','Emily','red'),
 row('guild','hidden','Emily','amber'),
 row('custom','one','Emily','red'),
 row('unrecognized','unknown','Emily'),
 row('adhoc','bad','Emily','red',{url:'https://other.invalid'}),
 row('roadmap','green','Emily','green')],3);
 const result=f.select(b,null,(kind,id)=>kind==='mold'&&id==='hidden','Emily');
 assert.equal(result.eligible,2);
 assert.equal(result.unavailable,2);
 assert.deepEqual(Array.from(result.items,x=>x.order.task_id),['one','green']);
 assert(!f.message(result).includes('/hidden'));
});
test('No index is not reported as an empty live queue',()=>{
 assert.equal(f.select(null,null,null,'Vicky').ready,false);
 assert.equal(f.select({},null,null,'Vicky').ready,false);
 assert.equal(f.message(f.select({},null,null,'Vicky')),'');
 assert.equal(f.select(board([]),null,null,'Vicky').ready,true);
 assert.equal(f.message(f.select(board([]),null,null,'Vicky')),'');
});
test('The floating native popover creates teammate buttons from the live option list',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
 const app=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
 assert.match(html,/id="followup-fab"[^>]*popovertarget="followup-panel"/);
 assert.match(html,/id="followup-panel"[^>]*popover="auto"/);
 assert.match(html,/id="followup-people" class="followup-people"/);
 assert(!html.includes('data-followup-person="Drew"'));
 assert(!html.includes('data-followup-person="Vicky"'));
 assert.match(app,/teamFollowups\.pendingPeople\(state\.board,portfolio,reviewedHere\)/);
 assert.match(app,/data-followup-person/);
 assert.match(html,/id="followup-copy"/);
 assert(!html.includes('id="vicky-digest-count"'));
 assert(html.indexOf('src="./team-followups.js"')<html.indexOf('src="./board-app.js"'));
 assert.match(app,/drawTeamFollowups\(\)/);
 assert.match(app,/copyTeam\(state\.followupPerson,this\)/);
 assert.match(html,/id="followup-composer-dialog"/);
 assert.match(app,/teamFollowups\.select\(state\.board,portfolio/);
 assert.match(app,/followupComposer\?\.open\(/);
 assert.match(app,/reviews\.isHidden\(reviewed,kind,id,syncId\(\)\)/);
 assert.match(app,/Nothing was sent automatically/);
 assert(!app.includes('sendMessage('));
});
test('Responsive minimal header, Pomodoro collision handling and favicon',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
 const css=fs.readFileSync(path.join(__dirname,'../public/styles.css'),'utf8');
 const dark=fs.readFileSync(path.join(__dirname,'../public/dark-mode.css'),'utf8');
 const sw=fs.readFileSync(path.join(__dirname,'../public/sw.js'),'utf8');
 const icon=fs.readFileSync(path.join(__dirname,'../public/favicon.svg'),'utf8');
 assert.match(html,/rel="icon" type="image\/svg\+xml" href="\.\/favicon\.svg"/);
 assert.match(icon,/<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
 assert.match(css,/\.followup-fab\{position:fixed/);
 assert.match(css,/\.followup-panel\{position:fixed/);
 assert.match(css,/:has\(#pomo-launcher\[data-corner="bottom-left"\]\)/);
 assert.match(css,/\.workspace-tabs\{display:flex;flex-wrap:nowrap/);
 const selects=fs.readFileSync(path.join(__dirname,'../public/select-controls.css'),'utf8');
 assert.match(selects,/\.followup-people\{/);
 assert.match(selects,/flex-wrap:wrap/);
 assert.match(selects,/max-height:104px/);
 assert.match(selects,/select:not\(\[multiple\]\)/);
 assert.match(selects,/padding:8px 12px/);
 assert.doesNotMatch(selects,/appearance:none|linear-gradient\(/);
 assert.match(sw,/select-controls\.css/);
 assert.match(dark,/\.followup-panel/);
 assert.match(sw,/\.\/team-followups\.js/);
 assert.match(sw,/\.\/favicon\.svg/);
 assert(!sw.includes('./vicky-followups.js'));
});

test('Review candidates are read-only, distinct from follow-up people and hide reviewed items',()=>{
 const b=board([],5);
 b.followup_index.review_candidates=[
  row('guild','needA','','unscored',{status:'blocked'}),
  row('custom','needB','','unscored',{status:'client approval'}),
  row('roadmap','needC','','unscored',{status:'awaiting signoff'}),
  row('improvements','needD','','unscored',{status:'waiting'}),
  row('adhoc','needE','','unscored',{status:'pending approval'}),
  row('guild','needA','','unscored',{status:'blocked'}),
  row('custom','invalid','','unscored',{url:'https://malicious.invalid'}),
  row('unrecognized','other','','unscored',{status:'blocked'})
 ];
 const result=f.verifyCandidates(b,(kind,id)=>kind==='custom'&&id==='needB');
 assert.equal(result.ready,true);
 assert.deepEqual(Array.from(result.items,x=>x.order.task_id),
   ['needA','needC','needD','needE']);
 assert.equal(f.select(b,null,null,'Drew').eligible,0);
 assert.equal(f.verifyCandidates(board([])).ready,false);
 assert.equal(f.verifyCandidates(null).ready,false);
});
test('Missing Waiting On reminders stay behind a collapsed panel and subtle indicator',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
 const app=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
 assert.match(html,/id="waiting-on-review" class="followup-review" hidden/);
 assert.match(html,/id="waiting-on-review-list"/);
 assert.match(html,/id="waiting-on-review-count"/);
 assert.match(html,/id="followup-review-indicator"[^>]*class="followup-review-indicator"/);
 assert.match(app,/teamFollowups\.verifyCandidates\(state\.board,reviewedHere\)/);
 assert.match(app,/reviewBox\.hidden=!needsReview/);
 assert.match(app,/indicator\.hidden=!needsReview/);
 assert(!html.includes('Please update all Waiting On fields'));
});

test('Future team member is selectable and included in the copy draft',()=>{
 const team=board([row('roadmap','j1','Jordan Lee','amber')],5,
   ['Drew','Vicky','Emily','Arra','Tim','Jordan Lee']);
 const names=f.people(team);
 assert(names.includes('Jordan Lee'));
 const result=f.select(team,null,null,'jordan lee');
 assert.equal(result.ready,true);
 assert.equal(result.person,'Jordan Lee');
 assert.equal(result.eligible,1);
 assert.match(f.message(result),/Hi Jordan Lee!/);
 assert.match(f.message(result),/https:\/\/app\.clickup\.com\/t\/j1/);
 const legacy=board([row('adhoc','legacy','Sam Taylor','green')]);
 delete legacy.followup_index.people;
 assert.deepEqual(Array.from(f.people(legacy)),['Sam Taylor']);
 assert.equal(f.select(legacy,null,null,'Sam Taylor').eligible,1);
});
test('Generic options remain excluded even if an older snapshot advertises them',()=>{
 const old=board([row('custom','one','Customer','red')],5,
   ['Nobody','Customer','Drew','Drew','Factory','Tim']);
 assert.deepEqual(Array.from(f.people(old)),['Drew','Tim']);
 assert.equal(f.select(old,null,null,'Customer').ready,false);
 assert.equal(f.select(old,null,null,'Drew').ready,true);
});

test('Roadmap product context is shown in copied drafts, other workstreams remain unchanged',()=>{
 const b=board([
  row('roadmap','r1','Emily','amber',{name:'Email Blast',product_id:'parent-1',product_name:'Cat/Dog Mystery Dice Set'}),
  row('roadmap','r2','Emily','amber',{name:'Retailer Mailer / Sale Sheet Sent'}),
  row('custom','c1','Emily','green',{name:'Customer order'})]);
 const chosen=f.select(b,null,null,'Emily');
 const draft=f.message(chosen);
 assert.match(draft,/Product Roadmap — Cat\/Dog Mystery Dice Set\n• Email Blast/);
 assert.match(draft,/Product Roadmap — Product not identified\n• Retailer Mailer/);
 assert.match(draft,/Custom Orders\n• Customer order/);
 assert(!draft.includes('Custom Orders — Product:'));
 assert.equal(f.productName(chosen.items[0]),'Cat/Dog Mystery Dice Set');
 assert.equal(f.productName(chosen.items[2]),'');
});
test('Team button choices omit zero-count teammates and preserve active ones',()=>{
 const b=board([
  row('roadmap','e1','Emily'),row('custom','v1','Vicky'),
  row('guild','d1','Drew')]);
 const visible=f.pendingPeople(b,null,null);
 assert.deepEqual(Array.from(visible,x=>x.person),['Drew','Vicky','Emily']);
 assert.deepEqual(Array.from(visible,x=>x.result.eligible),[1,1,1]);
 assert(!visible.some(x=>x.person==='Arra'||x.person==='Tim'));
 // The underlying ClickUp option list stays intact; zero names can return later.
 assert(f.people(b).includes('Arra'));
 const next=board([...b.followup_index.items,row('adhoc','a1','Arra')]);
 assert.deepEqual(Array.from(f.pendingPeople(next,null,null),x=>x.person),
   ['Drew','Vicky','Emily','Arra']);
});
test('Reviewed suppression hides a teammate when their last follow-up disappears',()=>{
 const b=board([row('roadmap','e1','Emily'),row('custom','v1','Vicky')]);
 const visible=f.pendingPeople(b,null,(kind,id)=>kind==='roadmap'&&id==='e1');
 assert.deepEqual(Array.from(visible,x=>x.person),['Vicky']);
 // Once review expires, the teammate is automatically shown again.
 assert.deepEqual(Array.from(f.pendingPeople(b,null,null),x=>x.person),
   ['Vicky','Emily']);
});
test('All-zero or unavailable data renders no buttons; app handles empty state',()=>{
 assert.equal(f.pendingPeople(board([]),null,null).length,0);
 assert.equal(f.pendingPeople(null,null,null).length,0);
 const app=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
 const css=fs.readFileSync(path.join(__dirname,'../public/select-controls.css'),'utf8');
 assert.match(app,/people\.hidden=byPerson\.length===0/);
 assert.match(app,/state\.followupPerson=quickPlan\?\.people\?\.find\(p=>p\.urgent>0\)\?\.person\|\|/);
 assert.match(app,/if\(!byPerson\.length\)/);
 assert.match(app,/No one to follow up with right now/);
 assert.match(app,/No verified follow-ups in available sources/);
 assert.match(app,/copy\.disabled=true;copy\.textContent='Preview & copy';return;/);
 assert.match(css,/#followup-people\[hidden\]\{display:none\}/);
});

test('Google Chat draft includes all visible teammate tasks in clean parent-product groups',()=>{
 const b=board([
  row('roadmap','video','Emily','amber',{name:'Marketing Videos (As Needed)',
   product_id:'catdog',product_name:'Cat/Dog Mystery Dice Set'}),
  row('roadmap','mailer','Emily','green',{name:'Retailer Mailer / Sale Sheet Sent',
   product_id:'catdog',product_name:'Cat/Dog Mystery Dice Set'}),
  row('adhoc','plush','Emily','green',{name:'Plushie Boulders | Archive old listings'}),
  row('roadmap','name','Emily','amber',{name:'Final Product & Variant/s Name',
   product_id:'silicone',product_name:'Silicone +1/+1 and -1/-1 Counter Dice (16mm, 10-pack)'}),
  row('roadmap','blast','Emily','amber',{name:'Email Blast',
   product_id:'catdog',product_name:'Cat/Dog Mystery Dice Set'})
 ]);
 const selected=f.select(b,null,null,'Emily');
 const message=f.message(selected);
 assert.equal(selected.items.length,5);
 assert.equal((message.match(/https:\/\/app\.clickup\.com\/t\//g)||[]).length,5);
 assert.equal((message.match(/Product Roadmap — Cat\/Dog Mystery Dice Set/g)||[]).length,1);
 assert.match(message,/Product Roadmap — Cat\/Dog Mystery Dice Set\n• Marketing Videos \(As Needed\)\n  https:\/\/app\.clickup\.com\/t\/video/);
 assert.match(message,/• Retailer Mailer \/ Sale Sheet Sent\n  https:\/\/app\.clickup\.com\/t\/mailer/);
 assert.match(message,/• Email Blast\n  https:\/\/app\.clickup\.com\/t\/blast/);
 assert.match(message,/Ad Hoc Tasks\n• Plushie Boulders \| Archive old listings/);
 assert.match(message,/Silicone \+1\/\+1 and -1\/-1 Counter Dice/);
 assert(!message.includes('[Product Roadmap]'));
 assert(!/\n\d+\.\s/.test(message),'Avoid Google Chat auto-numbering on paste');
 assert(!message.includes(']('),'Avoid Markdown link syntax in pasted Chat messages');
});
test('Chat text sanitizes inline source line breaks and does not infer missing product parents',()=>{
 const selected=f.select(board([
  row('roadmap','orphan-a','Emily','amber',{name:'Email\nBlast',
   product_name:'Cat/Dog Mystery Dice Set'}),
  row('roadmap','orphan-b','Emily','amber',{name:'Retailer\tMailer',
   product_name:'Cat/Dog Mystery Dice Set'})
 ]),null,null,'Emily');
 const message=f.message(selected);
 assert.equal((message.match(/Product Roadmap — Cat\/Dog Mystery Dice Set/g)||[]).length,2);
 assert.match(message,/• Email Blast\n  https:/);
 assert.match(message,/• Retailer Mailer\n  https:/);
 assert(!message.includes('Email\nBlast'));
});
