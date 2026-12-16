/* Authenticated cloud gateway. The Firestore rules, not this JS, enforce access.
 * Writes only per-user plans, preferences and time tracking. ClickUp remains GET-only.
 */
import {collection,doc,getDoc,getDocFromServer,getDocs,setDoc,deleteDoc,onSnapshot,query,orderBy,limit,
  runTransaction,writeBatch,serverTimestamp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

export function createCloudGateway(db,viewer) {
  function uid(){
    const user=viewer();
    if(!user||!user.uid)throw new Error('Sign in with your approved company Google account.');
    return String(user.uid);
  }
  function prefDoc(){return doc(db,'privateUsers',uid(),'preferences','current');}
  function actionCol(){return collection(db,'privateUsers',uid(),'actions');}
  function reviewCol(){return collection(db,'privateUsers',uid(),'reviews');}
  function activityCol(){return collection(db,'privateUsers',uid(),'activityEvents');}
  function focusDoc(){return doc(db,'privateUsers',uid(),'focus','current');}
  function sessionCol(){return collection(db,'privateUsers',uid(),'sessions');}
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
  async function readPersonal(){
    const [prefs,actions,reviews,activity]=await Promise.all([
      getDoc(prefDoc()),getDocs(actionCol()),getDocs(reviewCol()),
      getDocs(query(activityCol(),orderBy('recordedAt','desc'),limit(500)))
    ]);
    return{prefs:prefs.exists()?prefs.data():{},actions:mapDocs(actions),
      reviews:mapDocs(reviews),activity:mapDocs(activity)};
  }
  function subscribePersonal(onData,onError){
    const error=err=>{if(onError)onError(err)};
    const off=[
      onSnapshot(prefDoc(),snap=>onData('prefs',snap.exists()?snap.data():{},snap.metadata.fromCache),error),
      onSnapshot(actionCol(),snap=>onData('actions',mapDocs(snap),snap.metadata.fromCache),error),
      onSnapshot(reviewCol(),snap=>onData('reviews',mapDocs(snap),snap.metadata.fromCache),error),
      onSnapshot(query(activityCol(),orderBy('recordedAt','desc'),limit(500)),
        snap=>onData('activity',mapDocs(snap),snap.metadata.fromCache),error)
    ];
    return()=>off.forEach(fn=>fn());
  }
  function savePreferences(values){
    const permitted=['clickUpUserId','theme','workspace','focusMinutes','shortBreakMinutes',
      'longBreakMinutes','longEvery','spotifyEnabled','alarmEnabled','autoBreak',
      'playlistUri','corner','screenAwake','focusQueue','focusHealth','focusWorkspace',
      'focusKey','legacyMigrated','initiativeFocusId','initiativePausedIds'];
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
      returnedSync:String(entry.returnedSync||''),
      hiddenUntil:String(entry.hiddenUntil||''),updatedAt:serverTimestamp()});
  }
  // A product-level Reviewed action saves the EXACT currently included
  // child alerts as independent review docs in one atomic private batch.
  // No product-wide hidden flag can accidentally suppress a new task.
  async function saveReviewsBatch(entries){
    if(!Array.isArray(entries)||!entries.length||entries.length>400)
      throw new Error('Invalid product review size');
    const batch=writeBatch(db),seen=new Set();
    for(const row of entries){
      if(row?.kind!=='roadmap')throw new Error('Only roadmap task reviews can be grouped');
      const key=id(row.kind,row.task);
      if(seen.has(key))throw new Error('Duplicate task review');seen.add(key);
      const e=row.entry||{};
      const sync=String(e.hiddenSync||''),returned=String(e.returnedSync||''),
        until=String(e.hiddenUntil||'');
      if(!sync||sync.length>80||returned.length>80||
          !/^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d\\.\\d{3}Z$/.test(until))
        throw new Error('Invalid reviewed cutoff');
      batch.set(doc(reviewCol(),key),{hiddenSync:sync,returnedSync:returned,
        hiddenUntil:until,updatedAt:serverTimestamp()});
    }
    return batch.commit();
  }
  async function clearReviews(kind,sync){
    const records=await getDocs(reviewCol()),all=[];
    records.forEach(s=>{
      const v=s.data(),deadline=Date.parse(String(v.hiddenUntil||''));
      if(s.id.startsWith(kind+':')&&
        (v.hiddenSync===sync||(Number.isFinite(deadline)&&deadline>Date.now())))
        all.push(deleteDoc(s.ref));
    });
    await Promise.all(all);
  }
  // The immutable private journal records the user's assertion, not a message
  // from Google Chat and never an automatic ClickUp action. No message body stored.
  function validReviewDate(value){
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
    const d=new Date(value+'T00:00:00Z');
    return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
  }
  function prepareActivity(event){
    if(!event||typeof event!=='object')throw new Error('Missing event');
    const {taskKey,eventType,sourceUrl,recipient='',reviewOn=''}=event;
    if(!/^(custom|guild|roadmap|improvements|adhoc):[A-Za-z0-9_-]{1,90}$/.test(String(taskKey||'')))
      throw new Error('Invalid task reference');
    if(!['investigated','recommended','approved','request-assigned','reply-observed',
      'completed','needs-verification','chat-sent','chat-reply-observed',
      'chat-checkback-scheduled'].includes(eventType))throw new Error('Invalid event type');
    if(!/^https:\/\/app\.clickup\.com\/t\/[A-Za-z0-9_-]{1,90}\/?$/.test(String(sourceUrl||'')))
      throw new Error('Link must be the exact ClickUp task URL with no query strings');
    if(sourceUrl.replace(/\/$/,'').split('/').pop()!==taskKey.split(':')[1])
      throw new Error('Task link does not match the exact task reference');
    if(typeof recipient!=='string'||recipient.length>80||/[\r\n<>]/.test(recipient))
      throw new Error('Invalid verified recipient');
    const who=recipient.trim();
    const chat=['chat-sent','chat-reply-observed','chat-checkback-scheduled'].includes(eventType);
    if((eventType==='request-assigned'||chat)&&!who)
      throw new Error('Verified recipient required');
    if(typeof reviewOn!=='string'||(reviewOn&&!validReviewDate(reviewOn)))
      throw new Error('Invalid check-back date');
    if(reviewOn&&!['chat-sent','chat-checkback-scheduled'].includes(eventType))
      throw new Error('Date is only allowed on a manually recorded chat send or check-back');
    if(eventType==='chat-checkback-scheduled'&&!reviewOn)
      throw new Error('A check-back date is required');
    return {taskKey,eventType,sourceUrl,recipient:who,reviewOn};
  }
  async function createActivityEvent(event){
    const payload=prepareActivity(event);
    const eventId=(typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function')?
      crypto.randomUUID():'e'+Date.now()+'_'+Math.random().toString(36).slice(2,14);
    const ref=doc(activityCol(),eventId);
    await setDoc(ref,{...payload,recordedAt:serverTimestamp()});
    const saved=await getDocFromServer(ref);
    if(!saved.exists())throw new Error('Private journal readback failed');
    return {id:eventId,data:saved.data()};
  }
  async function createActivityEvents(events){
    if(!Array.isArray(events)||!events.length||events.length>100)
      throw new Error('Select between 1 and 100 tasks to record');
    const records=events.map(prepareActivity);
    if(new Set(records.map(e=>e.taskKey)).size!==records.length)
      throw new Error('Duplicate task in one manual confirmation');
    if(new Set(records.map(e=>e.eventType)).size!==1||
      new Set(records.map(e=>e.recipient.toLowerCase())).size!==1)
      throw new Error('Batch must confirm one recipient and one type of action');
    const refs=records.map(()=>doc(activityCol()));
    const batch=writeBatch(db);
    records.forEach((record,i)=>batch.set(refs[i],{...record,recordedAt:serverTimestamp()}));
    await batch.commit(); // Atomic: no partially recorded task set.
    const saved=await Promise.all(refs.map(ref=>getDocFromServer(ref)));
    if(saved.some(doc=>!doc.exists()))
      throw new Error('Cloud write completed but readback is uncertain. Refresh history before retrying.');
    return saved.map((snap,i)=>({id:refs[i].id,data:snap.data()}));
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
    saveReviewsBatch,clearReviews,createActivityEvent,createActivityEvents,subscribeFocus,subscribeSessions,commandFocus};
}
