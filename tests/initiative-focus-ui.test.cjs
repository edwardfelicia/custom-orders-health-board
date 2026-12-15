const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const html=read('public/index.html');
const app=read('public/board-app.js');
const rules=read('firestore.rules');
const gateway=read('public/cloud-gateway.js');
const core=read('public/overview-core.js');
const action=read('public/action-core.js');
const sw=read('public/sw.js');

test('The Improvement Initiatives workspace communicates fair one-at-a-time WIP',()=>{
 assert.match(html,/One improvement at a time/);
 assert.match(html,/Queue and external-input pauses do not count as personal overdue work/);
 assert.match(html,/List-wide source count, attribution unverified/);
 assert.match(html,/data-improvements-tab="today"[^>]*>Current \/ Waiting/);
 assert.match(html,/data-improvements-tab="ontrack">Queued initiatives/);
 for(const id of ['improvements-orders','improvements-paused','improvements-ontrack-orders'])
  assert(html.includes('id="'+id+'"'));
});

test('Only Start/Pause/Resume change private per-user preferences, not ClickUp',()=>{
 assert.match(app,/initiativeFocus\.transition\(state\.board,cloudData\.prefs,action,id\)/);
 assert.match(app,/window\.boardBridge\.savePreferences\(patch\)/);
 assert.match(app,/window\.confirm\([\s\S]*Pause this improvement/);
 assert.match(app,/function drawInitiativeFocus\(\)/);
 assert.match(app,/function drawInitiativeQueue\(\)/);
 assert.doesNotMatch(app,/window\.boardBridge\.saveClickUp/);
 assert.match(core,/const focused=src\.key==='improvements'&&initiative&&initiative\.available/);
 assert.match(action,/if\(key==='improvements'&&limitInitiatives/);
});

test('Firestore preferences allow only constrained initiative IDs while preserving hard deny',()=>{
 assert.match(rules,/request\.auth\.token\.email_verified == true/);
 assert.match(rules,/request\.auth\.uid == userId/);
 assert.match(rules,/allow list, create, update, delete: if false/);
 assert.match(rules,/allow read, write: if false/);
 assert.match(rules,/initiativeFocusId','initiativePausedIds/);
 assert.match(rules,/get\('initiativePausedIds',''\)\.size\(\) <= 3000/);
 assert.match(rules,/\{0,29\}/);
 assert.match(gateway,/const permitted=\[[\s\S]*'initiativeFocusId','initiativePausedIds'/);
 assert.match(gateway,/return setDoc\(prefDoc\(\),data,\{merge:true\}\)/);
});

test('The offline shell includes the initiative model and styles',()=>{
 assert.match(html,/src="\.\/initiative-focus\.js"/);
 assert.match(html,/href="\.\/initiative-focus\.css"/);
 assert.match(sw,/\.\/initiative-focus\.js/);
 assert.match(sw,/\.\/initiative-focus\.css/);
});
