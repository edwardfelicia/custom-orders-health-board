const test=require('node:test'),assert=require('node:assert/strict');
const alerts=require('../public/exception-alerts.js');
function harness(permission='default',storageAllowed=true){
 const data=new Map(),shown=[];
 const store={getItem:key=>storageAllowed?data.get(key)||null:null,
  setItem:(key,value)=>{if(!storageAllowed)throw Error('no storage');data.set(key,value);}};
 let hidden=false,focused=0;
 class Notification{
  static permission=permission;
  static requestPermission=async()=>{Notification.permission='granted';return'granted'};
  constructor(title,options){shown.push({title,options});this.onclick=null;}
 }
 const instance=alerts.create({storage:store,Notification,getViewer:()=> '123456789',
  isHidden:()=>hidden,getWindow:()=>({focus:()=>focused++})});
 return{data,shown,instance,Notification,hidden(value){hidden=value;},focused:()=>focused};
}
const model=(day,ids)=>({status:'ready',day,
 canNotify:ids.length>0,notificationKeys:ids,
 exceptions:ids.map(id=>({kind:'new-waiting',key:id}))});
test('No notification or permission prompt without explicit enable action',async()=>{
 const test=harness(),daily=model('2026-12-17',['new-waiting:custom:a']);
 assert.equal(test.instance.status(),'off');
 test.hidden(true);
 assert.equal(test.instance.notify(daily),false);
 assert.equal(test.shown.length,0);
 assert.equal(test.Notification.permission,'default');
 assert.equal(test.data.size,0);
});
test('Enable explicitly seeds current exceptions, then notifies only newly encountered exceptions',async()=>{
 const qa=harness(),current=model('2026-12-17',['new-waiting:custom:a']);
 assert.equal(await qa.instance.request(current),'granted');
 assert.equal(qa.instance.status(),'on');
 qa.hidden(true);
 assert.equal(qa.instance.notify(current),false,'Already visible at consent time is not new');
 const next=model('2026-12-17',['new-waiting:custom:a','handoff:roadmap:b']);
 assert.equal(qa.instance.notify(next),true);
 assert.equal(qa.shown.length,1);
 assert.match(qa.shown[0].title,/needs your attention/i);
 assert.match(qa.shown[0].options.body,/1 new exception/);
 assert(!JSON.stringify([...qa.data.values()]).includes('custom:a'),
  'Stored record must contain no raw ClickUp task id or title');
 assert.equal(qa.instance.notify(next),false,'No duplicate after a rerender/refresh');
 assert.equal(qa.shown.length,1);
 assert.equal(qa.instance.disable(),true);
 assert.equal(qa.instance.status(),'off');
 assert.equal(qa.instance.notify(model('2026-12-17',['changed:custom:c'])),false);
});
test('Exception notifications are suppressed while visible, on quiet sync, and on source uncertainty',async()=>{
 const qa=harness();
 await qa.instance.request(model('2026-12-17',[]));
 assert.equal(qa.instance.notify(model('2026-12-17',['new-risk:custom:a'])),false);
 qa.hidden(true);
 assert.equal(qa.instance.notify(model('2026-12-17',[])),false);
 assert.equal(qa.instance.notify({...model('2026-12-17',['new-risk:custom:a']),
  status:'partial'}),false);
 assert.equal(qa.instance.notify({...model('2026-12-17',['new-risk:custom:a']),
  canNotify:false}),false);
 assert.equal(qa.shown.length,0);
});
test('Notification dedupe resets on next ET business day but never repeats same-day events',async()=>{
 const qa=harness();await qa.instance.request(model('2026-12-17',[]));
 qa.hidden(true);
 assert.equal(qa.instance.notify(model('2026-12-17',['checkback:custom:a'])),true);
 assert.equal(qa.instance.notify(model('2026-12-17',['checkback:custom:a'])),false);
 assert.equal(qa.instance.notify(model('2026-12-18',['checkback:custom:a'])),true);
 assert.equal(qa.shown.length,2);
});
test('Browser rejection, unsupported environment, and blocked storage never silently claim opt-in',async()=>{
 const qa=harness('denied');
 assert.equal(qa.instance.status(),'denied');
 assert.equal(await qa.instance.request(model('2026-12-17',[])),'denied');
 assert.equal(qa.instance.enabled(),false);
 const blocked=harness('granted',false);
 assert.equal(await blocked.instance.request(model('2026-12-17',[])),'unavailable');
 assert.equal(blocked.instance.enabled(),false);
 const noApi=alerts.create({storage:{getItem:()=>null,setItem:()=>{}},
  getViewer:()=> '123',Notification:undefined});
 assert.equal(noApi.status(),'unsupported');
 assert.equal(await noApi.request(model('2026-12-17',[])),'unsupported');
});
test('Only hashed user-scoped opt-in state is persisted and no network calls exist',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const source=fs.readFileSync(path.join(__dirname,'../public/exception-alerts.js'),'utf8');
 assert.match(source,/getViewer/);
 assert.match(source,/Notification/);
 assert.match(source,/requestPermission/);
 assert.match(source,/notify\(model\)/);
 assert.doesNotMatch(source,/fetch\s*\(|sendMessage\(|Email|Gmail|ClickUp.*writeBatch/);
 assert.notEqual(alerts.digest('id1'),alerts.digest('id2'));
 const a=harness('granted');
 assert.equal(a.instance.status(),'off');
 assert.equal(a.data.size,0);
});
