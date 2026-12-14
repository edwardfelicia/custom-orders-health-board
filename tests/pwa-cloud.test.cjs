const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'../public');
const core=require('../public/pomodoro-core.js');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest'),'utf8'));
const sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
const rules=fs.readFileSync(path.join(__dirname,'../firestore.rules'),'utf8');
const gatewaySource=fs.readFileSync(path.join(root,'cloud-gateway.js'),'utf8');
function mockGateway() {
 const db={},documents=new Map(),calls=[];
 const collection=(_db,...parts)=>({path:parts.join('/')});
 const doc=(one,...parts)=>one===db?{path:parts.join('/')}:{path:one.path+'/'+parts.join('/')};
 function snapshot(ref){const exists=documents.has(ref.path);const data=documents.get(ref.path);
   return{exists:()=>exists,data:()=>data,id:ref.path.split('/').at(-1),ref};}
 function snapshots(collectionRef) {
   const prefix=collectionRef.path+'/';
   const docs=[...documents.keys()].filter(x=>x.startsWith(prefix)&&x.slice(prefix.length).indexOf('/')<0)
     .map(x=>snapshot({path:x}));
   return{docs,forEach(fn){docs.forEach(fn)}};
 }
 const getDoc=async ref=>snapshot(ref);
 const getDocs=async ref=>snapshots(ref);
 const serverTimestamp=()=>({serverTime:true});
 const setDoc=async (ref,data,options)=>{
  const old=options&&options.merge?documents.get(ref.path)||{}:{};
  documents.set(ref.path,{...old,...data});calls.push(['set',ref.path]);
 };
 const deleteDoc=async ref=>{documents.delete(ref.path);calls.push(['delete',ref.path])};
 const onSnapshot=()=>()=>{};
 const query=(ref)=>ref,orderBy=()=>({}),limit=()=>({});
 const runTransaction=async (_db,handler)=>{
   const pending=[];
   const tx={
     get:getDoc,
     set(ref,data){pending.push(['set',ref,data]);},
     delete(ref){pending.push(['delete',ref]);}
   };
   const output=await handler(tx);
   for(const op of pending){
     if(op[0]==='set')await setDoc(op[1],op[2]);
     else await deleteDoc(op[1]);
   }
   return output;
 };
 const imports=[
  collection,doc,getDoc,getDocs,setDoc,deleteDoc,onSnapshot,query,orderBy,
  limit,runTransaction,serverTimestamp
 ];
 const names=['collection','doc','getDoc','getDocs','setDoc','deleteDoc','onSnapshot',
   'query','orderBy','limit','runTransaction','serverTimestamp'];
 const code=gatewaySource.replace(/import\s+\{[\s\S]+?\}\s+from\s+['"][^'"]+['"];\s*/,
   '').replace('export function createCloudGateway','function createCloudGateway');
 const factory=new Function(...names,'window','crypto',code+'\nreturn createCloudGateway;')
   (...imports,{NFPomodoroCore:core},{randomUUID:()=> 'session-'+(calls.length+1)});
 const gateway=factory(db,()=>({uid:'test-user'}));
 return{gateway,documents,calls};
}
test('Installable PWA has correct scoped manifest and offline-only shell',()=>{
 assert.equal(manifest.display,'standalone');assert.equal(manifest.start_url,'./');
 assert.equal(manifest.scope,'./');
 assert.deepEqual(manifest.icons.map(x=>x.sizes),['192x192','512x512']);
 for(const asset of ['icon-192.png','icon-512.png','pomodoro-app.js','pomodoro-core.js',
   'cloud-gateway.js','auth.js','index.html','focus-companion.css'])
   assert(sw.includes('./'+asset),'Missing from PWA shell '+asset);
 assert(!sw.includes('firestore.googleapis.com'));
 assert(html.includes('rel="manifest"'));
});
test('Cloud rules preserve read-only board and private per-UID storage',()=>{
 assert.match(rules,/allow list, create, update, delete: if false;/);
 assert.match(rules,/request\.auth\.uid == userId/);
 assert.match(rules,/request\.auth\.token\.email_verified == true/);
 assert.match(rules,/match \/privateUsers\/\{userId\}\/actions/);
 assert.match(rules,/match \/privateUsers\/\{userId\}\/sessions/);
 assert.match(rules,/allow update, delete: if false;/);
});
test('Phase 2 updates to owner and date merge without overwriting each other',async()=>{
 const {gateway,documents}=mockGateway();
 await gateway.saveAction('custom','c1',{owner:'me',review:''});
 await gateway.saveAction('custom','c1',{review:'2027-01-09'},'review');
 const doc=documents.get('privateUsers/test-user/actions/custom:c1');
 assert.equal(doc.owner,'me');assert.equal(doc.review,'2027-01-09');
 const snapshot=await gateway.readPersonal();
 assert.equal(snapshot.actions['custom:c1'].review,'2027-01-09');
});
test('Pomodoro completion saves one immutable cloud session record',async()=>{
 const {gateway,documents}=mockGateway();
 await gateway.commandFocus('start','desktop',core.DEFAULTS);
 const current=documents.get('privateUsers/test-user/focus/current');
 assert.equal(current.phase,'focus');
 current.endsAt=Date.now()-1;
 const done=await gateway.commandFocus('advance','desktop',core.DEFAULTS);
 assert.equal(done.changed,true);assert.equal(done.record.kind,'focus');
 const again=await gateway.commandFocus('advance','phone',core.DEFAULTS);
 assert.equal(again.changed,false);
 const recorded=[...documents.keys()].filter(x=>x.startsWith('privateUsers/test-user/sessions/'));
 assert.equal(recorded.length,1);
 assert.equal(documents.get('privateUsers/test-user/focus/current').phase,'shortBreak');
});
test('Phone can claim rest alarms without altering its shared deadline',async()=>{
 const {gateway,documents}=mockGateway();
 await gateway.commandFocus('start','desktop',core.DEFAULTS);
 const f=documents.get('privateUsers/test-user/focus/current');f.endsAt=Date.now()-1;
 await gateway.commandFocus('advance','desktop',core.DEFAULTS);
 const before=documents.get('privateUsers/test-user/focus/current').endsAt;
 await gateway.commandFocus('claimBreak','phone',core.DEFAULTS);
 const after=documents.get('privateUsers/test-user/focus/current');
 assert.equal(after.alarmDeviceId,'phone');assert.equal(after.endsAt,before);
});
test('Timer does not embed private task data or control external Spotify devices',()=>{
 const app=fs.readFileSync(path.join(root,'pomodoro-app.js'),'utf8');
 assert.match(app,/createController/);
 assert.match(app,/spotifyController\.pause\(\)/);
 assert.doesNotMatch(app,/me\/player\/devices|transferPlayback|SpotifyConnect|spotify\.com\/api\/v1\/me\/player/);
 assert.match(app,/navigator\.wakeLock/);
 assert.match(app,/showNotification/);
 assert.match(app,/screen awake|screen on/i);
});

test('New review deadline persists in private cloud and Undo deletes only active reviews',async()=>{
 const {gateway,documents}=mockGateway();
 const deadline='2099-01-01T22:00:00.000Z';
 await gateway.saveReview('custom','c1',{hiddenSync:'2026-12-14T12:00:00Z',returnedSync:'',hiddenUntil:deadline});
 const path='privateUsers/test-user/reviews/custom:c1';
 assert.equal(documents.get(path).hiddenUntil,deadline);
 assert.equal((await gateway.readPersonal()).reviews['custom:c1'].hiddenUntil,deadline);
 await gateway.clearReviews('custom','2026-12-14T12:30:00Z');
 assert.equal(documents.has(path),false);
});
