/* Gmail links are verified by the user. The API reads only linked thread
 * metadata after explicit in-app OAuth consent; no mailbox search or send.
 * This pure helper never handles access tokens or stores message contents.
 */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.NFGmailCore=api;
}(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const CATEGORIES=['client','billing','artwork','shipping','other'];
 const ACTIONS=['review','reply','waiting','reference'];
 const ID=/^[A-Za-z0-9_-]{8,100}$/;
 const TASK_ID=/^[A-Za-z0-9_-]{1,90}$/;
 const ACCOUNT=/^questmaster@norsefoundry\.com$/i;
 const VALID_USER_URL=/^https:\/\/mail\.google\.com\/mail\/u\/[^/]+\/#all\/[A-Za-z0-9_-]{8,100}$/;
 function canonical(id,account){
   if(!ID.test(id))throw new Error('Enter a valid Gmail thread reference (8–100 letters, digits, - or _).');
   const email=String(account||'').trim().toLowerCase();
   if(!ACCOUNT.test(email))throw new Error('Sign in with the authorized Norse Foundry Gmail account.');
   // Store an account-neutral Gmail pointer. The approved account binding is
   // verified separately and used only for the ephemeral Open Gmail link.
   return 'https://mail.google.com/mail/u/0/#all/'+id;
 }
 function parse(value,account){
   const input=String(value||'').trim();
   let id=input;
   if(/^https?:\/\//i.test(input)){
     let url;
     try{url=new URL(input)}catch(e){throw new Error('Enter a valid Gmail thread URL.');}
     if(url.protocol!=='https:'||url.hostname!=='mail.google.com'||url.port||
       !/^\/mail\/u\/[^/]+\/?$/.test(url.pathname))
       throw new Error('Only direct Gmail thread URLs are permitted.');
     const fragments=decodeURIComponent(url.hash||'').slice(1).split('/').filter(Boolean);
     id=fragments.at(-1)||'';
     if(['inbox','all','sent','search','starred','label','important'].includes(id))
       id='';
   }
   return{threadId:id,url:canonical(id,account)};
 }
 function validRecord(x){
   return !!(x&&TASK_ID.test(x.taskId||'')&&ID.test(x.threadId||'')&&
     VALID_USER_URL.test(x.url||'')&&CATEGORIES.includes(x.category)&&
     ACTIONS.includes(x.action));
 }
 function normalize(raw,account){
   const item=parse(raw.value,account);
   const record={taskId:String(raw.taskId||''),threadId:item.threadId,url:item.url,
     category:String(raw.category||'client'),action:String(raw.action||'review')};
   if(!validRecord(record))throw new Error('Select a valid ClickUp task, category and action classification.');
   return record;
 }
 function threadKey(record){return String(record.taskId)+':'+String(record.threadId);}
 function summarizeThread(thread,account){
   const messages=Array.isArray(thread?.messages)?thread.messages:[];
   const last=messages.at(-1)||{};
   const headers=Array.isArray(last.payload?.headers)?last.payload.headers:[];
   const header=name=>String(headers.find(h=>String(h.name||'').toLowerCase()===name)?.value||'');
   let direction='unknown';
   if(Array.isArray(last.labelIds)&&last.labelIds.includes('SENT'))direction='sent';
   else if(String(header('from')).toLowerCase().includes(String(account||'').toLowerCase()))
     direction='sent';
   else if(header('from'))direction='received';
   const date=Number(last.internalDate);
   return{
     subject:header('subject').slice(0,140)||'Subject unavailable',
     messageCount:messages.length,
     direction,
     lastActivity:Number.isFinite(date)&&date>0?new Date(date).toISOString():'',
     threadId:String(thread?.id||last.threadId||'')
   };
 }
 return{CATEGORIES,ACTIONS,parse,canonical,normalize,validRecord,threadKey,summarizeThread};
}));
