const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../public/auth.js'),'utf8').replace(/^import[\s\S]*?;\n/gm,'');
function fixture(){
 const elements=new Map(),calls=[],events={};
 const node=()=>({hidden:false,style:{},textContent:'',removeAttribute(){},setAttribute(){},addEventListener(){}});
 const privateView={value:null,personal:null,resets:0,setSource(value){this.value=value;},setPersonal(...args){this.personal=args;},reset(){this.value=null;this.resets++;}};
 const user={uid:'synthetic-user',email:'qa@norsefoundry.com',emailVerified:true,providerData:[{providerId:'google.com'}]};
 const ctx={window:{NFDecisionRegisterView:privateView,dispatchEvent(){}},
  document:{getElementById(id){if(!elements.has(id))elements.set(id,node());return elements.get(id);}},
  firebaseConfig:{projectId:'synthetic',apiKey:'synthetic-key'},initializeApp:()=>({}),getAuth:()=>({}),getFirestore:()=>({}),
  GoogleAuthProvider:class{setCustomParameters(){}},signInWithPopup:async()=>{},signOut:async()=>{},
  onAuthStateChanged(a,callback){events.auth=callback;callback(user);},
  createCloudGateway:()=>({readPersonal:async()=>{calls.push('personal');return{actions:{'custom:synthetic123':{review:'2027-01-01',owner:'other'}}};},
   subscribePersonal(callback,onError){events.personal=callback;events.error=onError;return()=>{};}}),
  doc:(db,a,b)=>a+'/'+b,getDoc:async id=>{calls.push(id);if(events.fail)throw Error('synthetic read failure');
   return{exists:()=>true,data:()=>({payload:id==='board/current'?{meta:{}}:{status:'ready',schema:3,records:[]}})}},
  location:{reload(){}},Event:class{},Promise,String,Error,console};
 vm.runInNewContext(source,ctx);
 return{bridge:ctx.window.boardBridge,privateView,calls,events,user};
}
test('Catch-all reference and personal plans reuse the existing authenticated reads',async()=>{
 const f=fixture();await f.bridge.getBoard();assert.equal(f.privateView.value,null);
 const r=await f.bridge.getDecisionRegister();assert.equal(f.privateView.value,r);
 await f.bridge.readPersonal();assert.equal(f.privateView.personal[0],'all');
 let notified=false;f.bridge.subscribePersonal(()=>{notified=true;});
 f.events.personal('actions',{},false);assert.equal(notified,true);assert.equal(f.privateView.personal[0],'actions');
 assert.deepEqual(f.calls,['board/current','decisionRegisterSummary/current','personal']);
});
test('Failed private reads and account changes cannot leave a usable catch-all reference',async()=>{
 const f=fixture();await f.bridge.getDecisionRegister();f.events.fail=true;
 await assert.rejects(f.bridge.getDecisionRegister());assert.equal(f.privateView.value.status,'unavailable');
 assert.equal(f.privateView.value.reason,'access_or_read_failed');
 const before=f.privateView.resets;f.events.auth(null);assert.equal(f.privateView.value,null);assert(f.privateView.resets>before);
 await assert.rejects(f.bridge.getDecisionRegister(),/Not authorized/);
});
