const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const rule=read('firestore.rules'),auth=read('public/auth.js'),gateway=read('public/cloud-gateway.js');
const html=read('public/index.html'),app=read('public/board-app.js');
test('Gmail is manual, only explicit metadata OAuth and linked-thread GET are supported',()=>{
 assert(auth.includes("https://www.googleapis.com/auth/gmail.metadata"));
 assert(auth.includes('reauthenticateWithPopup(signed,metadataProvider)'));
 assert(auth.includes("const response=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/threads/'"));
 assert(auth.includes("method:'GET'"));
 assert(!auth.includes('gmail.modify'));
 assert(!auth.includes('gmail.send'));
 assert(!auth.includes('gmail.readonly'));
 assert(!auth.includes('/messages/list'));
 assert(!auth.includes('users/me/threads?'));
 assert(!auth.includes('localStorage.setItem'));
 assert(!auth.includes('setDoc('));
});
test('Firestore only permits per-user bounded task/thread pointers',()=>{
 assert.match(rule,/match \/privateUsers\/\{userId\}\/gmailLinks\/\{linkId\}/);
 assert.match(rule,/allow get, list: if owns\(userId\);/);
 assert.match(rule,/request\.resource\.data\.taskId/);
 assert.match(rule,/linkId == request\.resource\.data\.taskId/);
 assert(!rule.includes("'gmailAccessToken'"));
 assert(!rule.includes("'subject','body'"));
 for(const x of ["'taskId'","'threadId'","'url'","'category'","'action'"])
  assert(rule.includes(x),x);
});
test('Client persists only pointer and classification, not retrieved Gmail metadata',()=>{
 assert.match(gateway,/function saveGmailLink\(value\)/);
 assert.match(gateway,/category:v\.category,action:v\.action,updatedAt:serverTimestamp\(\)/);
 assert(!gateway.includes('gmailAccessToken'));
 assert(!gateway.includes('messageSubject'));
 assert(html.includes('id="gmail-panel"'));
 assert(html.includes('data-custom-tab="gmail"'));
 assert(html.indexOf('gmail-core.js')<html.indexOf('gmail-map.js'));
 assert.match(app,/\['today','history','ontrack','gmail'\]/);
 assert.match(app,/window\.NFGmailMap\?\.setOrders/);
});
test('No Gmail API call occurs from ordinary snapshot rendering or sync',()=>{
 const js=read('public/gmail-map.js');
 assert(!js.includes('mailboxSearch'));
 assert(!js.includes('fetch('));
 assert(!read('scripts/sync.mjs').includes('Gmail'));
});
