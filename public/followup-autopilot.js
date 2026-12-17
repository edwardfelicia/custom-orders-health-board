/* Zero-entry follow-up suggestions derived from the read-only ClickUp snapshot
 * and optional user-recorded evidence. No writes, Chat reads or message sends.
 * A lack of a recorded contact NEVER proves one was not sent.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFFollowupAutopilot=api;
}(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const idRx=/^[A-Za-z0-9_-]{1,90}$/;
  const makeUrl=id=>'https://app.clickup.com/t/'+id;
  const cleanName=name=>String(name||'').trim().replace(/\s+/g,' ').slice(0,80);
  const healthRank={red:0,amber:1,green:2,unscored:3};
  function safeItem(item){
    const id=String(item?.order?.task_id||'');
    const url=String(item?.order?.url||'');
    if(!idRx.test(id)||!/^https:\/\/app\.clickup\.com\/t\/[A-Za-z0-9_-]{1,90}\/?$/.test(url)||
       url.replace(/\/$/,'')!==makeUrl(id))return null;
    return {...item,order:{...item.order,url:makeUrl(id)}};
  }
  function classify(decision){
    // Only explicitly recognized, contact-unverified classifications may enter
    // a one-click draft. Unrecognized/partial evidence defaults to verify.
    if(decision?.draftEligible===true&&
      ['unverified','check-due'].includes(decision?.kind))return'ready';
    if(['awaiting-reply','scheduled'].includes(decision?.kind))return'waiting';
    return'review';
  }
  function urgency(entry){
    if(entry.bucket==='review'&&entry.decision?.kind==='check-due')return 0;
    if(entry.bucket==='review'&&entry.decision?.kind==='reply-review')return 1;
    if(entry.bucket==='ready')return 2;
    if(entry.bucket==='review')return 3;
    return 4;
  }
  function entryCompare(a,b){
    const priority=urgency(a)-urgency(b);
    if(priority)return priority;
    const health=(healthRank[a.item.health]??9)-(healthRank[b.item.health]??9);
    if(health)return health;
    const da=String(a.item.order?.due_date||'9999-12-31');
    const db=String(b.item.order?.due_date||'9999-12-31');
    return da.localeCompare(db)||String(a.item.order?.name||'').localeCompare(
      String(b.item.order?.name||''));
  }
  // Communicate the smallest evidence-supported follow-up decision. A private
  // journal alone cannot prove delivery, and an unrecorded contact is unknown.
  function guidance(group,complete){
    if(!complete)return{
      lane:'verify',label:'Verify sources first',
      next:'The full ClickUp snapshot or private contact history is unavailable. Review the live conversation; do not use one-click outreach.'};
    if(group.checkDue.length)return{
      lane:'due',label:'Check a due request',
      next:'Review the existing ClickUp or Google Chat request and any reply before another reminder.'};
    if(group.replyReview.length)return{
      lane:'reply',label:'Review a recorded reply',
      next:'Read the actual response and verify whether a decision or task update is still needed.'};
    if(group.review.length)return{
      lane:'verify',label:'Verify prior contact',
      next:'Some tasks have uncertain or previously recorded contact. Check the exact thread before drafting more outreach.'};
    if(group.ready.length)return{
      lane:'possible',label:'Possible check-in',
      next:'No contact was confirmed in the private journal. Check the live conversation first; copy a suggested draft only if still needed.'};
    return{
      lane:'waiting',label:'Waiting quietly',
      next:'A pending request or future check-back is recorded. No repeat outreach is suggested without new evidence.'};
  }
  function build(selectedPeople,decisionFor,options={}){
    const sourceReady=options.sourceReady===true;
    const unavailable=Number.isFinite(options.unavailable)?
      Math.max(0,Math.min(5,Math.floor(options.unavailable))):5;
    const evidenceReady=options.evidenceReady!==false;
    const complete=sourceReady&&unavailable===0&&evidenceReady&&options.sourceFresh!==false;
    const result={sourceReady,unavailable,evidenceReady,people:[],
      totals:{visible:0,ready:0,review:0,waiting:0,checkDue:0,replyReview:0,
        skipped:0,attentionPeople:0}};
    if(!sourceReady||typeof decisionFor!=='function')return result;
    const seenPeople=new Set();
    for(const value of Array.isArray(selectedPeople)?selectedPeople:[]){
      const who=cleanName(value?.person||value?.result?.person);
      const key=who.toLowerCase();
      if(!who||seenPeople.has(key)||!value?.result?.ready)continue;
      seenPeople.add(key);
      const group={person:who,items:[],ready:[],review:[],waiting:[],
        checkDue:[],replyReview:[],skipped:0,urgent:0,copyEnabled:complete};
      for(const raw of Array.isArray(value.result.items)?value.result.items:[]){
        const item=safeItem(raw);
        if(!item){group.skipped++;result.totals.skipped++;continue;}
        let decision;
        try{decision=evidenceReady?decisionFor(item):null;}catch(e){decision=null;}
        const bucket=classify(decision),entry={item,decision:decision||{
          kind:'needs-verification',draftEligible:false,
          text:'Evidence needs verification'},bucket};
        group.items.push(entry);
        group[bucket].push(entry);
        if(bucket==='review'&&decision?.kind==='check-due')group.checkDue.push(entry);
        if(bucket==='review'&&decision?.kind==='reply-review')group.replyReview.push(entry);
      }
      if(!group.items.length&&!group.skipped)continue;
      for(const bucket of ['items','ready','review','waiting','checkDue','replyReview'])
        group[bucket].sort(entryCompare);
      group.urgent=group.ready.length+group.review.length;
      group.guidance=guidance(group,complete);
      result.totals.visible+=group.items.length;
      result.totals.ready+=group.ready.length;
      result.totals.review+=group.review.length;
      result.totals.waiting+=group.waiting.length;
      result.totals.checkDue+=group.checkDue.length;
      result.totals.replyReview+=group.replyReview.length;
      if(group.urgent)result.totals.attentionPeople++;
      result.people.push(group);
    }
    // Due check-backs first, then recorded replies requiring review, then
    // possible new outreach; waiting-only teammates are deliberately quiet.
    result.people.sort((a,b)=>{
      const aRank=a.checkDue.length?0:a.replyReview.length?1:a.ready.length?2:
        a.review.length?3:4;
      const bRank=b.checkDue.length?0:b.replyReview.length?1:b.ready.length?2:
        b.review.length?3:4;
      return aRank-bRank||b.urgent-a.urgent||b.items.length-a.items.length||
        a.person.localeCompare(b.person);
    });
    return result;
  }
  function readyDraft(group,messageBuilder){
    if(!group||!group.copyEnabled||!group.ready?.length||
      typeof messageBuilder!=='function')return'';
    return messageBuilder({person:group.person,items:group.ready.map(entry=>entry.item)});
  }
  return{build,readyDraft,classify,safeItem,guidance};
}));
