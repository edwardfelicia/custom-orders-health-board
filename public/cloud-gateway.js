/* Authenticated cloud gateway. The Firestore rules, not this JS, enforce access.
 * Writes only per-user plans, preferences and time tracking. ClickUp remains GET-only.
 */
import {collection,doc,getDoc,getDocs,setDoc,deleteDoc,onSnapshot,query,orderBy,limit,
  runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

export function createCloudGateway(db,viewer) {
  function uid(){
    const user=viewer();
    if(!user||!user.uid)throw new Error('Sign in with your approved company Google account.');
    return String(user.uid);
  }
  function prefDoc(){return doc(db,'privateUsers',uid(),'preferences','current');}
  function actionCol(){return collection(db,'privateUsers',uid(),'actions');}
  function reviewCol(){return collection(db,'privateUsers',uid(),'reviews');}
  function focusDoc(){return doc(db,'privateUsers',uid(),'focus','current');}
  function sessionCol(){return collection(db,'privateUsers',uid(),'sessions');}
  function gmailCol(){return collection(db,'privateUsers',uid(),'gmailLinks');}
  function id(kind,task){const raw=String(kind)+':'+String(task);
    if(!/^(custom|guild|roadmap|improvements|adhoc|mold):[A-Za-z0-9_-]{1,90}$/.test(raw))
      throw new Error('Invalid task reference');
    return raw;
  }
  function mapDocs(snapshot){
    const out={};
    snapshot.forEach(x=>{if(x.exists())out[x.id]=x.data()});
    return out;
  }
  function subscribeGmailLinks(onData,onError){
    return onSnapshot(gmailCol(),snapshot=>onData(mapDocs(snapshot),snapshot.metadata.fromCache),
      onError);
  }
  function linkRecord(value){
    const core=window.NFGmailCore;
    if(!core||!core.validRecord(value))throw new Error('Invalid Gmail link or task reference');
    return value;
  }
  function saveGmailLink(value){
    const v=linkRecord(value);
    return setDoc(doc(gmailCol(),window.NFGmailCore.threadKey(v)),{
      taskId:v.taskId,threadId:v.threadId,url:v.url,
      category:v.category,action:v.action,updatedAt:serverTimestamp()
    });
  }
  function deleteGmailLink(taskId,threadId){
    const core=window.NFGmailCore;
    const record={taskId,threadId,
      url:core.canonical(threadId,'questmaster@norsefoundry.com'),
      category:'other',action:'reference'};
    if(!core.validRecord(record))throw new Error('Invalid Gmail link reference');
    return deleteDoc(doc(gmailCol(),core.threadKey(record)));
  }
  async function readPersonal(){
    const [prefs,actions,reviews]=await Promise.all([
      getDoc(prefDoc()),getDocs(actionCol()),getDocs(reviewCol())
    ]);
    return{prefs:prefs.exists()?prefs.data():{},actions:mapDocs(actions),reviews:mapDocs(reviews)};
  }
  function subscribePersonal(onData,onError){
    const error=err=>{if(onError)onError(err)};
    const off=[
      onSnapshot(prefDoc(),snap=>onData('prefs',snap.exists()?snap.data():{},snap.metadata.fromCache),error),
      onSnapshot(actionCol(),snap=>onData('actions',mapDocs(snap),snap.metadata.fromCache),error),
      onSnapshot(reviewCol(),snap=>onData('reviews',mapDocs(snap),snap.metadata.fromCache),error)
    ];
    return()=>off.forEach(fn=>fn());
  }
  function savePreferences(values){
    const permitted=['clickUpUserId','theme','workspace','focusMinutes','shortBreakMinutes',
      'longBreakMinutes','longEvery','spotifyEnabled','alarmEnabled','autoBreak',
      'playlistUri','corner','screenAwake','focusQueue','focusHealth','focusWorkspace',
      'focusKey','legacyMigrated'];
    const data={updatedAt:serverTimestamp()};
    for(const key of permitted)if(Object.prototype.hasOwnProperty.call(values,key))
      data[key]=values[key];
    return setDoc(prefDoc(),data,{merge:true});
  }
  function saveAction(kind,task,entry,changedField){
    const key=id(kind,task);
    if(kind==='mold')throw new Error('Mold health uses Guild action plan.');
    const ref=doc(actionCol(),key),value=entry||{};
    // Merging a single modified field inside a transaction prevents a stale
    // second device from wiping a different field on the same ClickUp task.
    if(['owner','review'].includes(changedField)){
      return runTransaction(db,async tx=>{
        const previous=await tx.get(ref);
        const old=previous.exists()?previous.data():{owner:'',review:''};
        const updated={owner:String(old.owner||''),review:String(old.review||'')};
        updated[changedField]=String(value[changedField]||'');
        if(!updated.owner&&!updated.review)tx.delete(ref);
        else tx.set(ref,{...updated,updatedAt:serverTimestamp()});
      });
    }
    if(!value.owner&&!value.review)return deleteDoc(ref);
    return setDoc(ref,{owner:String(value.owner||''),review:String(value.review||''),
      updatedAt:serverTimestamp()});
  }
  function saveReview(kind,task,entry){
    const key=id(kind,task),ref=doc(reviewCol(),key);
    if(!entry||(!entry.hiddenSync&&!entry.returnedSync))return deleteDoc(ref);
    return setDoc(ref,{hiddenSync:String(entry.hiddenSync||''),
      returnedSync:String(entry.returnedSync||''),updatedAt:serverTimestamp()});
  }
  async function clearReviews(kind,sync){
    const records=await getDocs(reviewCol()),all=[];
    records.forEach(s=>{if(s.id.startsWith(kind+':')&&s.data().hiddenSync===sync)
      all.push(deleteDoc(s.ref))});
    await Promise.all(all);
  }
  function subscribeFocus(onData,onError){
    return onSnapshot(focusDoc(),snap=>onData(snap.exists()?snap.data():null,
      snap.metadata.fromCache),onError);
  }
  function subscribeSessions(onData,onError){
    const recent=query(sessionCol(),orderBy('endedAt','desc'),limit(500));
    return onSnapshot(recent,snapshot=>onData(snapshot.docs.map(x=>x.data()),
      snapshot.metadata.fromCache),onError);
  }
  async function commandFocus(command,deviceId,settings){
    const core=window.NFPomodoroCore;
    if(!core)throw new Error('Pomodoro engine not loaded');
    const nextId=(typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function')?crypto.randomUUID():
      'f'+Date.now()+'-'+Math.random().toString(36).slice(2,13);
    return runTransaction(db,async tx=>{
      const ref=focusDoc(),current=await tx.get(ref),now=Date.now();
      const result=core.transition(current.exists()?current.data():null,
        command,now,{settings,deviceId,nextId});
      if(!result)return{changed:false,state:current.exists()?current.data():null};
      tx.set(ref,{...result.state,updatedAt:serverTimestamp()});
      if(result.record&&result.record.sessionId){
        const recordRef=doc(sessionCol(),result.record.sessionId);
        tx.set(recordRef,{...result.record,recordedAt:serverTimestamp()});
      }
      return{changed:true,state:result.state,record:result.record};
    });
  }
  return{readPersonal,subscribePersonal,savePreferences,saveAction,saveReview,
    subscribeGmailLinks,saveGmailLink,deleteGmailLink,
    clearReviews,subscribeFocus,subscribeSessions,commandFocus};
}
