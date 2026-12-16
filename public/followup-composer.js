/* Copy-only, in-page Google Chat follow-up composer.
 * A preview of explicit Waiting On records, NOT proof of contact or task completion.
 * No network requests, background state, ClickUp mutations, or outbound messages. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFFollowupComposer=api;
}(typeof window!=='undefined'?window:globalThis,function(root){
  'use strict';
  const byId=id=>document.getElementById(id);
  let initialized=false,current=null,returnFocus=null,reopenPanel=false;
  const validId=/^[A-Za-z0-9_-]{1,90}$/;
  function selectedEntries(){
    return current?current.entries.filter((_,i)=>current.selected.has(i)):[];
  }
  function generatedText(){
    if(!current)return'';
    return root.NFTeamFollowups?.message({
      person:current.person,items:selectedEntries().map(x=>x.item)
    })||'';
  }
  function make(tag,cls,content){
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(content!==undefined)node.textContent=content;
    return node;
  }
  function renderItems(){
    const list=byId('followup-composer-items');
    list.replaceChildren();
    if(!current)return;
    const fragment=document.createDocumentFragment();
    current.entries.forEach((entry,i)=>{
      const item=entry.item,decision=entry.decision,order=item.order;
      const li=make('li','followup-composer-item');
      const head=make('div','followup-composer-item-head');
      const label=make('label','followup-composer-task-label');
      const checkbox=make('input');
      checkbox.type='checkbox';checkbox.checked=current.selected.has(i);
      checkbox.dataset.followupDraftIndex=String(i);
      checkbox.setAttribute('aria-label','Include '+String(order.name||'Untitled task'));
      label.appendChild(checkbox);
      label.appendChild(make('span','followup-composer-task-name',
        String(order.name||'Untitled task').replace(/\s+/g,' ').trim()));
      head.appendChild(label);
      const link=make('a','followup-composer-task-link','Open ↗');
      link.href=order.url;link.target='_blank';link.rel='noopener noreferrer';
      link.setAttribute('aria-label','Open '+String(order.name||'task')+' in ClickUp');
      head.appendChild(link);li.appendChild(head);
      const context=item.label+(item.key==='roadmap'?
        ' · '+root.NFTeamFollowups.productName(item):'');
      li.appendChild(make('div','followup-composer-context',context));
      const flag=make('div',decision.draftEligible?
        'followup-composer-flag followup-composer-flag-candidate':
        'followup-composer-flag followup-composer-flag-verify',
        (decision.draftEligible?'Check-in candidate':'Verify before sending')+
        ' · '+String(decision.text||'Unverified'));
      li.appendChild(flag);
      li.appendChild(make('p','followup-composer-reason',
        String(decision.reason||'Check the live ClickUp task and earlier messages first.')));
      fragment.appendChild(li);
    });
    list.appendChild(fragment);
  }
  function syncControls(){
    if(!current)return;
    const selected=selectedEntries(),count=selected.length,
      flagged=selected.filter(x=>!x.decision.draftEligible).length,
      draft=byId('followup-composer-text').value.trim();
    byId('followup-composer-selected-count').textContent=
      count+' of '+current.entries.length+' selected · '+flagged+' need verification';
    byId('followup-composer-risk').textContent=flagged?
      flagged+' selected item'+(flagged===1?'':'s')+
        ' may already have an assigned request, reply, completion, or future review. Inspect live ClickUp and prior messages before sending.':
      'No selected item has a recorded follow-up hold. Live ClickUp and prior messages still need checking.';
    byId('followup-composer-select-all').disabled=count===current.entries.length;
    byId('followup-composer-select-none').disabled=count===0;
    byId('followup-composer-copy').disabled=current.busy||current.stale||!count||!draft;
    byId('followup-composer-record').disabled=!current.onRecord||!current.lastCopied||current.busy||current.stale;
    byId('followup-composer-record').textContent=current.lastCopied?
      'Record sent ('+current.lastCopied.items.length+') after sending':'Record sent after sending';
    byId('followup-composer-copy').textContent=current.busy?'Copying…':
      'Copy '+count+' selected task'+(count===1?'':'s');
    const hint=byId('followup-composer-hint');
    hint.textContent=current.stale?
      'Your task selection changed after manual edits. Regenerate the preview before copying; this replaces those edits.':
      current.edited?'Custom edits active. Copy uses exactly the text shown, not a regenerated draft.':
      'Plain text for Google Chat. Changing selected tasks refreshes this preview.';
    hint.dataset.state=current.stale?'stale':current.edited?'edited':'ready';
  }
  function regenerate(){
    if(!current)return;
    const area=byId('followup-composer-text');
    area.value=generatedText();
    area.scrollTop=0;
    current.edited=false;current.stale=false;current.lastCopied=null;
    byId('followup-composer-feedback').textContent='';
    syncControls();
  }
  function choose(next){
    if(!current)return;
    if(next.size===current.selected.size&&
      [...next].every(i=>current.selected.has(i)))return;
    current.selected=next;current.lastCopied=null;
    for(const box of byId('followup-composer-items')
      .querySelectorAll('input[data-followup-draft-index]')){
      box.checked=next.has(Number(box.dataset.followupDraftIndex));
    }
    // Never silently overwrite hand-edited text. An explicit regeneration is
    // required before copying if the selection changes after manual edits.
    if(current.edited){
      current.stale=true;
      byId('followup-composer-feedback').textContent=
        'Selection changed; regenerate the preview before copying.';
      syncControls();
    }else regenerate();
  }
  async function copy(){
    if(!current||current.busy||current.stale||!selectedEntries().length)return;
    const area=byId('followup-composer-text'),value=area.value.trim();
    if(!value)return;
    const session=current;
    session.busy=true;syncControls();
    try{
      await session.copyText(area.value);
      if(current!==session)return;
      const count=selectedEntries().length;
      session.lastCopied={items:selectedEntries().map(e=>e.item),text:area.value};
      byId('followup-composer-feedback').textContent='Copied '+count+
        ' task'+(count===1?'':'s')+'. Nothing was sent or changed in ClickUp.';
      if(typeof session.onCopied==='function')session.onCopied(count,session.person);
    }catch(error){
      if(current!==session)return;
      area.focus();area.select();
      byId('followup-composer-feedback').textContent=
        'Clipboard unavailable. The complete preview is selected; copy it manually.';
    }finally{
      session.busy=false;
      if(current===session)syncControls();
    }
  }
  function init(){
    if(initialized)return true;
    const dialog=byId('followup-composer-dialog');
    if(!dialog)return false;
    initialized=true;
    byId('followup-composer-close').addEventListener('click',()=>dialog.close());
    byId('followup-composer-select-all').addEventListener('click',()=>{
      if(current)choose(new Set(current.entries.map((_,i)=>i)));
    });
    byId('followup-composer-select-candidates').addEventListener('click',()=>{
      if(current)choose(new Set(current.entries.flatMap((entry,i)=>
        entry.decision.draftEligible?[i]:[])));
    });
    byId('followup-composer-select-none').addEventListener('click',()=>{
      if(current)choose(new Set());
    });
    byId('followup-composer-items').addEventListener('change',event=>{
      const input=event.target.closest('input[data-followup-draft-index]');
      if(!current||!input)return;
      const i=Number(input.dataset.followupDraftIndex);
      if(!Number.isInteger(i)||i<0||i>=current.entries.length)return;
      const next=new Set(current.selected);
      if(input.checked)next.add(i);else next.delete(i);
      choose(next);
    });
    byId('followup-composer-regenerate').addEventListener('click',regenerate);
    byId('followup-composer-text').addEventListener('input',()=>{
      if(!current)return;
      current.edited=true;current.lastCopied=null;
      syncControls();
    });
    byId('followup-composer-copy').addEventListener('click',copy);
    byId('followup-composer-record').addEventListener('click',()=>{
      if(!current||!current.lastCopied||!current.onRecord||current.busy||current.stale)return;
      const callback=current.onRecord,record={person:current.person,items:current.lastCopied.items};
      // Close the preview before opening another modal. Copy alone never saves evidence.
      reopenPanel=false;
      byId('followup-composer-dialog').close();
      callback(record);
    });
    dialog.addEventListener('close',()=>{
      current=null;
      const panel=byId('followup-panel');
      if(reopenPanel&&panel&&!panel.matches(':popover-open')&&panel.showPopover)
        panel.showPopover();
      reopenPanel=false;
      if(returnFocus?.isConnected) returnFocus.focus({preventScroll:true});
      returnFocus=null;
    });
    return true;
  }
  function open(config,copyText,trigger,onCopied,onRecord){
    if(!init()||!config||typeof copyText!=='function')return false;
    const who=root.NFTeamFollowups?.personName(config.person);
    if(!who)return false;
    const entries=(Array.isArray(config.entries)?config.entries:[]).flatMap(entry=>{
      const item=entry?.item,order=item?.order||{};
      const id=String(order.task_id||'');
      if(!validId.test(id))return[];
      // Only use a canonical ClickUp task URL reconstructed from a verified ID.
      const safe={...item,order:{...order,url:'https://app.clickup.com/t/'+id}};
      return[{item:safe,decision:entry.decision||{
        draftEligible:false,text:'Unverified',reason:'Check the live source first.'
      }}];
    });
    if(!entries.length)return false;
    const dialog=byId('followup-composer-dialog');
    if(dialog.open)return false;
    current={person:who,entries,selected:new Set(entries.map((_,i)=>i)),
      edited:false,stale:false,busy:false,copyText,onCopied,onRecord,lastCopied:null};
    returnFocus=trigger||null;
    byId('followup-composer-title').textContent='Follow-up for '+who;
    byId('followup-composer-provenance').textContent=
      'Source sync: '+String(config.syncedAt||'not verified')+
      ' · '+entries.length+' visible Waiting On tasks'+
      (config.unavailable?' · '+config.unavailable+' workstreams unavailable':'')+
      '. This is a read-only draft, not proof that any message was sent.';
    renderItems();regenerate();
    const panel=byId('followup-panel');
    reopenPanel=Boolean(panel?.matches(':popover-open'));
    if(reopenPanel)panel.hidePopover();
    try{dialog.showModal();return true;}
    catch(error){
      current=null;
      if(reopenPanel&&panel?.showPopover)panel.showPopover();
      reopenPanel=false;
      return false;
    }
  }
  return{open};
}));
