const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const rules=fs.readFileSync(path.join(__dirname,'../firestore.rules'),'utf8');
test('Firestore rules have balanced braces and no trailing injected fragments',()=>{
 const balance=[...rules].reduce((s,c)=>s+(c==='{')-(c==='}'),0);
 assert.equal(balance,0);
 assert(rules.trimEnd().endsWith('}'));
  assert(!rules.includes('gmailLinks'));
 assert.equal(rules.split('match /privateUsers/{userId}/focus/current {').length,2);
 assert.equal(rules.split('match /{document=**} {').length,2);
 const end=rules.lastIndexOf('match /{document=**}');
  assert(end>rules.indexOf('match /privateUsers/{userId}/focus/current'));
});

test('Daily review reset and weekly archive retain private read-only security',()=>{
 assert.match(rules,/hiddenUntil/);
 assert.match(rules,/match \/weeklyHealthHistory\/\{weekStart\} \{\s+allow get, list: if approved\(\);\s+allow create, update, delete: if false;/);
 const gateway=fs.readFileSync(path.join(__dirname,'../public/cloud-gateway.js'),'utf8');
 assert.match(gateway,/hiddenUntil:String\(entry\.hiddenUntil\|\|''\)/);
});
