const test=require('node:test'),assert=require('node:assert/strict');
const prompt=require('../public/claude-prompts.js');
const row={task_id:'86akexample',name:'Example task',url:'https://app.clickup.com/t/86akexample',
 status:'quote sent',waiting_on:'Vicky',payment_status:'Awaiting deposit',owner:'Drew',
 product_name:'Example',product_id:'sku-example',flags:[],due_date:'2026-12-20'};
for(const kind of ['order','mold','roadmap','improvements','adhoc']){
 test(kind+' requires deep source checks and exactly four visible review sections',()=>{
   const p=prompt[kind](row);
   const names=['1. Status Summary','2. Recommendation','3. Drafts','4. Action Summary'];
   for(const name of names)assert(p.includes(name),kind+' '+name);
   assert(names.every((n,i)=>i===0||p.indexOf(names[i-1])<p.indexOf(n)));
   assert.match(p,/OUTPUT CONTRACT: Your final user-facing response MUST have exactly these FOUR headings/);
   assert.match(p,/CLICKUP: Read the exact live task/);
   assert.match(p,/EMAIL WHEN RELEVANT/);
   assert.match(p,/SHOPIFY WHEN RELEVANT/);
   assert.match(p,/sender and recipients, dated replies/);
   assert.match(p,/draft, invoice link or sent email/);
   assert.match(p,/reconcile material contradictions/i);
   assert.match(p,/MANDATORY WAITING ON CHECK/);
   assert.match(p,/Field \| Current \| Proposed \| Evidence/);
   assert.match(p,/An explicit later approval of specific ClickUp changes means apply THOSE changes/);
   assert.match(p,/re-read the exact task to verify/);
   assert.match(p,/Approval of ClickUp changes never authorizes sending drafts/);
   assert.match(p,/normally 150-250 words/);
   assert.doesNotMatch(p,/End with: Next move; ClickUp/);
   assert(p.indexOf('RESEARCH CHECKLIST')<p.indexOf('OUTPUT CONTRACT'));
 });
}
test('Custom Orders preserves deposit and shipment safeguards for any concise result',()=>{
  const delivered=prompt.order({...row,status:'delivered'});
  const issue=prompt.order({...row,status:'issue'});
  assert.match(delivered,/Delivered On, not the original shipment due date, starts the 30-day watch/);
  assert.match(issue,/get Drew approval before any client offer/);
  assert.match(delivered,/SHOPIFY WHEN RELEVANT/);
});
test('Four headings are output instructions, not executable background automations',()=>{
 const p=prompt.order(row);
 assert.match(p,/Complete relevant research before answering in this current response/);
 assert.match(p,/Do not promise delayed or asynchronous checks/);
 assert.match(p,/If a needed ClickUp, Gmail, Shopify or Playbook source is inaccessible/);
 assert.match(p,/The four headings are mandatory even if a source is unavailable/);
});
