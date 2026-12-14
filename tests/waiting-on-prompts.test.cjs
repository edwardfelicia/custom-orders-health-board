const test=require('node:test'),assert=require('node:assert/strict');
const prompts=require('../public/claude-prompts.js');
const item={task_id:'t123',name:'Waiting On check',url:'https://app.clickup.com/t/t123',
  status:'in progress',stage:'Sample',health:'amber',flags:[],
  waiting_on:'Vicky',owner:'Drew',due_date:'2026-12-19',
  days_since_update:3,priority:'normal',product_name:'Demo',product_id:'p12'};
test('All five Copy prompt builders require an evidence-backed Waiting On review',()=>{
 for(const kind of ['order','mold','roadmap','adhoc','improvements']){
   const output=prompts[kind](item);
   assert.match(output,/MANDATORY WAITING ON CHECK/,kind);
   assert.match(output,/Current Waiting On = Vicky/,kind);
   assert.match(output,/At each task review, creation, status change/,kind);
   assert.match(output,/Field \| Current \| Proposed \| Evidence/,kind);
   assert.match(output,/Use Nobody only when verified/,kind);
   assert.match(output,/Needs Waiting On verification/,kind);
   assert.match(output,/Never guess from/,kind);
   assert.match(output,/explicit approval/,kind);
   assert.match(output,/re-read ClickUp/,kind);
   assert.match(output,/\nVerify the live Waiting On dropdown/,kind);
 }
});
test('Guild prompt knows Waiting On exists without inheriting Custom Orders payment rules',()=>{
 const output=prompts.mold(item);
 assert.match(output,/Waiting On Vicky/);
 assert.match(output,/Waiting On exists here/);
 assert.match(output,/Custom Orders payment and stage rules do not apply/);
 assert.doesNotMatch(output,/do not assume its payment or Waiting On fields exist/);
});
test('Roadmap and generic workstreams expose current Waiting On, including unset',()=>{
 for(const kind of ['roadmap','adhoc','improvements']){
   assert.match(prompts[kind](item),/Waiting On: Vicky/);
   assert.match(prompts[kind]({...item,waiting_on:''}),/Current Waiting On = Not set/);
 }
});
test('Prompts remain read-only and do not claim to have edited a task or Playbook',()=>{
 for(const kind of ['order','mold','roadmap','adhoc','improvements']){
   const output=prompts[kind](item);
   assert.match(output,/Hold messages and ClickUp edits for explicit approval/);
   assert.match(output,/After approval, update only verified fields/);
   assert(!output.includes('Waiting On updated successfully'));
 }
});
