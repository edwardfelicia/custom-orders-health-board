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
function board(rows,scanned_sources=5){return{
 followup_index:{source:'explicit-waiting-on',scanned_sources,items:rows}
};}
test('Only four supported colleagues and exact Waiting On field names',()=>{
 assert.deepEqual(Array.from(f.PEOPLE),['Drew','Vicky','Emily','Arra']);
 assert.equal(f.personName(' vicky '),'Vicky');
 assert.equal(f.personName('Tina'),null);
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
 assert(message.includes('16. [Custom Orders] Task t15'));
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
test('The floating native popover is copy-only and exposes all four names',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
 const app=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
 assert.match(html,/id="followup-fab"[^>]*popovertarget="followup-panel"/);
 assert.match(html,/id="followup-panel"[^>]*popover="auto"/);
 for(const person of f.PEOPLE)assert(html.includes('data-followup-person="'+person+'"'));
 assert.match(html,/id="followup-copy"/);
 assert(!html.includes('id="vicky-digest-count"'));
 assert(html.indexOf('src="./team-followups.js"')<html.indexOf('src="./board-app.js"'));
 assert.match(app,/drawTeamFollowups\(\)/);
 assert.match(app,/copyTeam\(state\.followupPerson,this\)/);
 assert.match(app,/teamFollowups\.select\(state\.board,portfolio/);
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
 assert.match(dark,/\.followup-panel/);
 assert.match(sw,/\.\/team-followups\.js/);
 assert.match(sw,/\.\/favicon\.svg/);
 assert(!sw.includes('./vicky-followups.js'));
});
