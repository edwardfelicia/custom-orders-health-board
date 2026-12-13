const test=require('node:test'),assert=require('node:assert/strict');
const api=require('../public/gmail-core.js');
const account='questmaster@norsefoundry.com';
test('Gmail normalizer accepts IDs and canonical authorized account URLs',()=>{
 const id='19a8b7c6d5e4f3aa';
 const a=api.parse(id,account);
 const b=api.parse('https://mail.google.com/mail/u/0/#inbox/'+id,account);
 assert.deepEqual(a,b);
 assert.equal(a.url,'https://mail.google.com/mail/u/0/#all/'+id);
 assert(!a.url.includes('@')&&!a.url.includes('%40'));
 assert.equal(api.parse('https://mail.google.com/mail/u/0/#search/abc/'+id,account).threadId,id);
});
test('Reject external links, host lookalikes and nonproject account',()=>{
 for(const v of ['https://mail.google.com.evil.com/mail/u/0/#all/12345678',
  'http://mail.google.com/mail/u/0/#all/12345678','javascript:alert(1)',
  'https://evil.com/path','#inbox/12345678','short','https://mail.google.com/mail/u/0/#all/inbox']){
   assert.throws(()=>api.parse(v,account),undefined,v);
 }
 assert.throws(()=>api.parse('123456789','private@gmail.com'),/authorized/);
});
test('Valid many-to-many matching stores only stable task IDs and thread IDs',()=>{
 const x=api.normalize({taskId:'86akp034x',value:'19a8b7c6d5e4f3aa',
  category:'client',action:'reply'},account);
 assert.equal(api.threadKey(x),'86akp034x:19a8b7c6d5e4f3aa');
 assert.equal(api.validRecord(x),true);
 assert.deepEqual(Object.keys(x).sort(),['action','category','taskId','threadId','url']);
 const y=api.normalize({...x,taskId:'86akp034y',value:x.url},account);
 assert.notEqual(api.threadKey(x),api.threadKey(y));
});
test('API metadata extraction never treats last incoming email as reply obligation',()=>{
 const m=api.summarizeThread({id:'19a8b7c6d5e4f3aa',messages:[
  {payload:{headers:[]},internalDate:'1700000000000'},
  {internalDate:'1800000000000',labelIds:['INBOX'],payload:{headers:[
    {name:'From',value:'Customer <customer@somewhere.com>'},
    {name:'Subject',value:'Revision request'}
  ]}}
 ]},account);
 assert.equal(m.direction,'received');
 assert.equal(m.subject,'Revision request');
 assert.equal(m.messageCount,2);
 assert(!('replyNeeded' in m));
 assert(!('email' in m));
});
test('Blank and invalid fields never produce persistent records',()=>{
 assert.throws(()=>api.normalize({taskId:'',value:'123456789',category:'client'},account));
 assert.throws(()=>api.normalize({taskId:'x',value:'123456789',category:'none'},account));
});

test('Bulk import accepts only canonical company Gmail pointers to known ClickUp tasks',()=>{
 const head='taskId,threadId,url,category,action',id='1a0cfb8a40976663',task='86akp642p';
 const line=task+','+id+',https://mail.google.com/mail/u/0/#all/'+id+',client,reference';
 const csv='\ufeff'+head+'\r\n'+line+'\r\n';
 const good=api.importCsv(csv,account,[task],[]);
 assert.equal(good.records.length,1);assert.equal(good.rejected.length,0);
 assert.equal(good.records[0].taskId,task);
 assert.equal(api.importCsv(csv,account,[task],[task+':'+id]).duplicates,1);
 assert.equal(api.importCsv(csv,account,[],[]).rejected.length,1);
 assert.equal(api.importCsv(csv.replace(',reference',',reply'),account,[task],[]).rejected.length,1);
 const mismatch=csv.replace(task+','+id+',',task+',1a0cfb8a40976664,');
 assert.equal(api.importCsv(mismatch,account,[task],[]).rejected.length,1);
});
test('Safe CSV parser handles embedded commas and escaped quotes; refuses malformed files',()=>{
 assert.equal(api.csvRows('A,B\n"hello, world","say ""yes"""\n')[1][0],'hello, world');
 assert.throws(()=>api.importCsv('taskId,threadId,url,category,action,body\n',account,[],[]));
 assert.throws(()=>api.csvRows('"unterminated'));
 assert.throws(()=>api.csvRows('x'.repeat(65537)));
});

test('Gmail API diagnostics distinguish cloud API disabled and missing OAuth scopes',()=>{
 const disabled={error:{status:'PERMISSION_DENIED',
   message:'Gmail API has not been used in project 123 before or it is disabled',
   details:[{reason:'SERVICE_DISABLED'}]}};
 assert.match(api.describeApiFailure(403,disabled),/SERVICE_DISABLED.*not enabled/);
 assert.match(api.describeApiFailure(403,disabled),/custom-orders-mgmt-dashboard/);
 const scope={error:{errors:[{reason:'insufficientPermissions'}],
   message:'Request had insufficient authentication scopes'}};
 assert.match(api.describeApiFailure(403,scope),/metadata scope/);
});
test('Gmail API diagnostics identify admin-blocked access and never expose raw errors or secrets',()=>{
 const policy={error:{status:'PERMISSION_DENIED',
   message:'admin_policy_enforced token=SECRET_DO_NOT_LEAK',
   errors:[{reason:'admin_policy_enforced'}]}};
 const msg=api.describeApiFailure(403,policy);
 assert.match(msg,/Workspace administrator/);
 assert(!msg.includes('SECRET_DO_NOT_LEAK'));
 const generic=api.describeApiFailure(403,{error:{status:'PERMISSION_DENIED',
   message:'sensitive user address person@example.com'}});
 assert.match(generic,/HTTP 403/);
 assert(!generic.includes('person@example.com'));
});
test('Gmail API diagnostics produce explicit fallback for unclassified failures',()=>{
 assert.match(api.describeApiFailure(403,{error:{status:'PERMISSION_DENIED'}}),/Google reason: PERMISSION_DENIED/);
 assert.match(api.describeApiFailure(429,{error:{status:'RESOURCE_EXHAUSTED'}}),/HTTP 429/);
 assert.match(api.describeApiFailure(500,null),/HTTP 500/);
});
