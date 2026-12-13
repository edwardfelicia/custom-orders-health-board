const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const rules=fs.readFileSync(path.join(__dirname,'../firestore.rules'),'utf8');
test('Firestore rules have balanced braces and no trailing injected fragments',()=>{
 const balance=[...rules].reduce((s,c)=>s+(c==='{')-(c==='}'),0);
 assert.equal(balance,0);
 assert(rules.trimEnd().endsWith('}'));
 assert.equal(rules.split('match /privateUsers/{userId}/gmailLinks/{linkId}').length,2);
 assert.equal(rules.split('match /privateUsers/{userId}/focus/current {').length,2);
 assert.equal(rules.split('match /{document=**} {').length,2);
 const end=rules.lastIndexOf('match /{document=**}');
 assert(end>rules.indexOf('gmailLinks'));
});
test('Gmail link create requires exact signed-in owner and strictly bounded records',()=>{
 const start=rules.indexOf('match /privateUsers/{userId}/gmailLinks/{linkId}');
 const end=rules.indexOf('match /privateUsers/{userId}/focus/current',start);
 const section=rules.slice(start,end);
 assert.match(section,/allow create, update: if owns\(userId\)/);
 assert.match(section,/request\.resource\.data\.taskId\.matches\(/);
 assert.match(section,/linkId == request\.resource\.data\.taskId/);
 assert.match(section,/url\.matches\(/);
 assert.match(section,/request\.resource\.data\.updatedAt == request\.time;/);
 assert(section.includes("mail/u/0/#all/"));
 assert(!section.includes("request.resource.data.body"));
});
