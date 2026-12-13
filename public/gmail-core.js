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
 function csvRows(text){
   if(typeof text!=='string'||text.length>65536)throw Error('Choose a UTF-8 CSV under 64 KB.');
   text=text.replace(/^\uFEFF/,'');
   const out=[],row=[];let value='',quote=false,ended=false;
   for(let i=0;i<text.length;i++){
     const c=text[i];
     if(quote){
       if(c==='"'&&text[i+1]==='"'){value+='"';i++;}
       else if(c==='"'){quote=false;ended=true;}
       else value+=c;
     }else if(ended){
       if(c===','){row.push(value);value='';ended=false;}
       else if(c==='\n'||c==='\r'){
         row.push(value);out.push(row.splice(0));value='';ended=false;
         if(c==='\r'&&text[i+1]==='\n')i++;
       }else if(c!==' '&&c!=='\t')throw Error('Malformed CSV quotation.');
     }else if(c==='"'){
       if(value)throw Error('Malformed CSV quotation.');
       quote=true;
     }else if(c===','){row.push(value);value='';}
     else if(c==='\n'||c==='\r'){
       row.push(value);out.push(row.splice(0));value='';
       if(c==='\r'&&text[i+1]==='\n')i++;
     }else value+=c;
   }
   if(quote)throw Error('Unterminated CSV quote.');
   if(ended||row.length||value)out.push([...row,value]);
   return out.filter(r=>r.some(x=>x.trim()));
 }
 function importCsv(text,account,taskIds,existingKeys){
   const rows=csvRows(text),headers=['taskId','threadId','url','category','action'];
   if(!rows.length||rows[0].length!==5||headers.some((h,i)=>rows[0][i].trim()!==h))
     throw Error('CSV headers must be taskId,threadId,url,category,action');
   if(rows.length>201)throw Error('Import is limited to 200 links.');
   const allowed=new Set(taskIds),existing=new Set(existingKeys),seen=new Set();
   const records=[],rejected=[];let duplicates=0;
   for(let i=1;i<rows.length;i++){
     const fields=rows[i];
     if(fields.length!==5){rejected.push('Row '+(i+1)+': invalid columns');continue;}
     const [taskId,threadId,url,category,action]=fields.map(x=>x.trim());
     if(!allowed.has(taskId)){rejected.push('Row '+(i+1)+': task not found in board');continue;}
     if(action!=='reference'){rejected.push('Row '+(i+1)+': action must be reference');continue;}
     try{
       const record=normalize({taskId,value:url,category,action},account);
       if(record.threadId!==threadId||record.url!==url){
         rejected.push('Row '+(i+1)+': mismatched Gmail thread');continue;
       }
       const key=threadKey(record);
       if(existing.has(key)||seen.has(key)){duplicates++;continue;}
       seen.add(key);records.push(record);
     }catch(e){rejected.push('Row '+(i+1)+': invalid Gmail link');}
   }
   return{records,rejected,duplicates,total:rows.length-1};
 }
 function describeApiFailure(status,payload){
   // Google HTTP 403 covers multiple causes. Report its structured reason,
   // never tokens or raw Gmail response content, so access can be repaired.
   const error=payload&&typeof payload==='object'?payload.error||{}:{};
   const reasons=[
     ...(Array.isArray(error.details)?error.details.map(item=>item?.reason):[]),
     ...(Array.isArray(error.errors)?error.errors.map(item=>item?.reason):[]),
     error.status
   ].filter(Boolean).map(String);
   const reason=String(reasons[0]||'unknown').replace(/[^A-Za-z0-9_]/g,'').slice(0,60);
   const lookup=(reasons.join(' ')+' '+String(error.message||'')).toLowerCase();
   if(status===403&&/service_disabled|api_disabled|accessnotconfigured|api has not been used|api is disabled|has not been enabled|it is disabled/.test(lookup))
     return 'Google error '+reason+': Gmail API is not enabled for the dashboard Google Cloud project. A project owner must enable Gmail API for the Firebase project custom-orders-mgmt-dashboard. Manual thread links still work.';
   if(status===403&&/insufficientpermissions|insufficient authentication scopes|access_token_scope_insufficient/.test(lookup))
     return 'Google error '+reason+': this session was not granted the Gmail metadata scope. Reconnect using the company account; Google Workspace may require administrator approval of gmail.metadata.';
   if(status===403&&/admin_policy_enforced|org_internal|blocked by.*(admin|organization)|organization.*blocked|access_denied/.test(lookup))
     return 'Google error '+reason+': your organization appears to block this Gmail scope or OAuth app. Ask the Google Workspace administrator to review Security > API controls > App access control.';
   if(status===403&&/quota|ratelimitexceeded|userratelimitexceeded|ratelimit/.test(lookup))
     return 'Google error '+reason+': Gmail API quota or rate limit was reached. Retry later or ask the Cloud project owner to check quotas.';
   if(status===403)
     return 'Gmail API refused the metadata request (HTTP 403; Google reason: '+reason+'). The app saved your manual thread links. The Cloud project owner should check Gmail API enablement and OAuth scope, and the Workspace admin should check Gmail app restrictions.';
   return 'Gmail metadata request failed (HTTP '+Number(status||0)+'; Google reason: '+reason+'). Manual thread links remain available.';
 }
 return{CATEGORIES,ACTIONS,parse,canonical,normalize,validRecord,threadKey,summarizeThread,csvRows,importCsv,describeApiFailure};
}));
