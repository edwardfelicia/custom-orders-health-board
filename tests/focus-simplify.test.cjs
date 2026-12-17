const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const focus=require('../public/focus-queue.js');
const source=name=>fs.readFileSync(path.join(__dirname,'../public',name),'utf8');
const task=(kind,id)=>({key:kind,label:kind,order:{task_id:id,
  url:'https://app.clickup.com/t/'+id},health:'amber'});
test('default queue floats verified daily priorities without excluding any older alert',()=>{
 const rows=[task('guild','a'),task('custom','b'),task('adhoc','c')];
 const original=rows.map(focus.key);
 const ranked=focus.prioritize(rows,[{key:'adhoc:c'},{key:'custom:b'}],true);
 assert.deepEqual(ranked.map(focus.key),['adhoc:c','custom:b','guild:a']);
 assert.deepEqual(rows.map(focus.key),original,'pure sort must not mutate source');
 assert.deepEqual(focus.prioritize(rows,[{key:'adhoc:c'}],false),rows,
   'Advanced filters retain old queue ordering');
 assert.deepEqual(focus.prioritize(rows,[],true),rows);
});
test('a grouped Roadmap parent follows the exact prioritized child ID',()=>{
 const q1=task('roadmap','approved-child'),q2=task('roadmap','other-child');
 const group={isProductGroup:true,key:'roadmap',order:{task_id:'p_parent'},
   alertItems:[q1,q2]};
 const rows=[task('custom','a'),group,task('guild','b')];
 const result=focus.prioritize(rows,[{key:'roadmap:other-child'}],true);
 assert.equal(result[0],group);
 assert.equal(result[1],rows[0]);
 assert.equal(result[2],rows[2]);
});
test('neutral Improvement Initiative stays last even if it appears in daily recommendations',()=>{
 const initiative={isInitiative:true,key:'improvements',
   order:{task_id:'i1'},health:'initiative'};
 const rows=[task('custom','a'),task('guild','b'),initiative];
 const ranked=focus.prioritize(rows,[{key:'improvements:i1'},{key:'guild:b'}],true);
 assert.equal(ranked[0],rows[1]);
 assert.equal(ranked.at(-1),initiative);
});
test('unknown daily keys cannot reorder or inject arbitrary task identities',()=>{
 const rows=[task('guild','a'),task('custom','b')];
 const ranked=focus.prioritize(rows,[
   {key:'custom:../bad'},{key:'https://attacker.example'},{key:'custom:b'}],true);
 assert.deepEqual(ranked.map(focus.key),['custom:b','guild:a']);
 assert.equal(rows.length,2);
});
test('Board settings host the one-time account picker; the main Focus view has no manual queue',()=>{
 const html=source('index.html'),app=source('board-app.js'),css=source('focus-simplified.css'),
   sw=source('sw.js');
 const settings=html.indexOf('id="board-settings"');
 const assignee=html.indexOf('id="action-person"');
 const focusStart=html.indexOf('id="focus-section"');
 const focusEnd=html.indexOf('id="overview-actions-details"');
 const advanced=html.indexOf('id="focus-advanced-filters"');
 assert(settings>=0&&assignee>settings&&assignee<focusStart);
 assert(advanced>focusStart&&advanced<focusEnd);
 assert(html.includes('id="focus-filter-status"'));
 assert(html.includes('id="focus-priority-caption"'));
 assert.equal((html.match(/id="action-person"/g)||[]).length,1);
 assert(html.indexOf('id="focus-queue-filter"')>advanced);
 assert(!html.slice(focusStart,focusEnd).includes('My ClickUp assignee'));
 assert(/<details class="focus-advanced" id="focus-advanced-filters">/.test(html));
 assert(/<summary[^>]*>.*Advanced filters/.test(html));
 assert(!/<details class="focus-advanced" id="focus-advanced-filters"[^>]*open/.test(html));
 assert(/focusQueue\.prioritize\(/.test(app));
 assert(/!state\.focusUserSelected/.test(app));
 assert(/focusUserSelected=true/.test(app));
 assert(/if\(personalReady\)saveCloudPrefs\(\{clickUpUserId:value\}\)/.test(app));
 assert(!/updateClickUpTask|sendGoogleChatMessage/.test(css));
 assert(sw.includes('focus-simplified.css'));
});
