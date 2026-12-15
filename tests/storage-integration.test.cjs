const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const file=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
test('Top header contains one compact storage bar before the main board',()=>{
 const html=file('public/index.html');
 const h=html.indexOf('id="db-storage-strip"'),intro=html.indexOf('class="intro"');
 assert(h>=0&&intro>h);
 assert.equal((html.match(/id="db-storage-strip"/g)||[]).length,1);
 assert.match(html,/id="db-storage-track".*role="progressbar"/);
 assert.match(html,/src="\.\/storage-usage\.js"/);
 assert(html.indexOf('storage-usage.js')<html.indexOf('board-app.js'));
 assert.match(html,/firestore\/usage/);
 assert.match(html,/id="sync-json-growth"/);
 assert.match(html,/id="sync-json-value"/);
 assert.match(html,/id="sync-json-trend"/);
 assert.match(html,/Sync JSON/);
 assert.match(html,/partial/);
});
test('Only server-side Cloud Monitoring result is published through protected board',()=>{
 const src=file('scripts/sync.mjs');
 assert.match(src,/firestoreStorage\.requestStorage\(project,credentials,stamp,\s*globalThis\.fetch,forceStorageCheck\)/);
 assert.match(src,/board\.storage_usage=storageUsage/);
 assert.match(src,/firestore_storage:storageUsage/);
 assert.match(src,/firestoreStorage\.failed\(storageUsage,stamp/);
 assert.match(src,/firestoreStorage\.shouldPoll\(storageUsage,started\)/);
 const app=file('public/board-app.js');
 assert.match(app,/storageMeter\.render\(board\.storage_usage,document\)/);
 assert.match(app,/storageMeter\.renderGrowth\(board\.sync_json_growth,document\)/);
 assert(!file('public/storage-usage.js').includes('monitoring.googleapis.com'));
});
test('Offline PWA shell includes meter logic and refreshes cache version',()=>{
 const sw=file('public/sw.js');
 assert.match(sw,/\.\/storage-usage\.js/);
 assert.match(sw,/const VERSION='nf-focus-shell-\d{8}-[a-z0-9-]+';/);
});
test('No new public Firestore rule, unknown usage never shown as success',()=>{
 const rules=file('firestore.rules');
 assert.match(rules,/match \/board\/current \{\s+allow get: if approved\(\);/);
 assert.match(rules,/allow list, create, update, delete: if false;/);
 const ui=file('public/storage-usage.js');
 assert.match(ui,/m\.status==='unknown'/);
 assert.match(ui,/track\.removeAttribute\('aria-valuenow'\)/);
});

test('Sync JSON measurements use existing two-document write, no new reads or writes',()=>{
 const src=file('scripts/sync.mjs');
 assert.match(src,/syncGrowth\.observe\(old\.sync_json_history,today,stamp,/);
 assert.match(src,/Buffer\.byteLength\(JSON\.stringify\(publishedData\)\)/);
 assert.match(src,/Buffer\.byteLength\(JSON\.stringify\(privateData\)\)/);
 assert.match(src,/board\.sync_json_growth=growth\.summary/);
 assert.match(src,/privateData\.sync_json_history=growth\.history/);
 assert.match(src,/batch\.set\(stateRef,privateData\)/);
 assert.match(src,/batch\.set\(db\.doc\('board\/current'\),publishedData\)/);
 assert(!src.includes('syncJsonGrowthCollection'));
 const css=file('public/styles.css');
 assert.match(css,/\.sync-json-growth\{/);
 assert.match(css,/\.sync-json-growth\[data-level="warning"\]/);
 assert.match(css,/html\[data-theme="dark"\] \.sync-json-growth/);
 const meter=file('public/storage-usage.js');
 assert.match(meter,/function renderGrowth\(/);
 assert.match(meter,/Not billed Firestore storage/);
});
