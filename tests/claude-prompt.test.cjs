const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const promptSource=fs.readFileSync(path.join(__dirname,'../public/claude-prompts.js'),'utf8');
// Browser assets are ESM-scoped by package.json; evaluate the classic script
// with a CommonJS-style module object, matching the browser's UMD path.
const sandbox={module:{exports:{}},window:{}};
vm.runInNewContext(promptSource,sandbox,{filename:'public/claude-prompts.js'});
const prompts=sandbox.module.exports;

const sample={
  task_id:'86ak-test',name:'Sample Customer Order',
  url:'https://app.clickup.com/t/86ak-test',status:'quote sent',
  waiting_on:'Vicky',payment_status:'Deposit Paid',due_date:'2026-12-15',
  flags:[{id:'H5',severity:'amber',reason:'Waiting on Vicky 5 days'}]
};

test('Copy Claude prompt contains exact task and verified snapshot context',()=>{
  const text=prompts.order(sample);
  assert.match(text,/Health board check: Sample Customer Order \(ClickUp 86ak-test\)/);
  assert.match(text,/https:\/\/app\.clickup\.com\/t\/86ak-test/);
  assert.match(text,/Waiting On Vicky, Payment Deposit Paid, due 2026-12-15/);
  assert.match(text,/H5.*Waiting on Vicky 5 days/);
  assert.match(text,/Status, Waiting On, Payment Status and due date/);
});
test('Order handoff requires sources and holds writes and messages',()=>{
  const text=prompts.order(sample);
  assert.match(text,/authorized ChatGPT or Claude project or conversation/);
  assert.match(text,/NF Custom Orders Playbook/);
  assert.match(text,/full email conversation\(s\)/);
  assert.match(text,/authorized Gmail connector\/search/);
  assert.match(text,/who, where, date/);
  assert.match(text,/Playbook stage/);
  assert.match(text,/Do not change ClickUp fields or send any message/);
});
test('Dashboard does not fabricate a Gmail subject',()=>{
  const text=prompts.order(sample);
  assert.match(text,/board stores no Gmail links/);
   assert.match(text,/Within THIS chat/);
   assert.match(text,/authorized Gmail connector\/search/);
  assert.doesNotMatch(text,/Email thread: ".*"/);
});
test('Delivered prompt asks for closeout, not a false overdue claim',()=>{
  const text=prompts.order({...sample,status:'delivered'});
  assert.match(text,/check actual receipt, final payment and closeout evidence/);
  assert.match(text,/Do not treat the original shipment due date as evidence of late delivery/);
});
test('Mold tracker prompt uses The Guild context, not custom order rules',()=>{
  const text=prompts.mold({task_id:'m1',name:'Metal dice mold',status:'in progress',
    due_date:'2026-12-21',days_since_update:3,priority:'high',flags:[]});
  assert.match(text,/The Guild Mold & Sample Tracker check/);
  assert.match(text,/NOT a New Custom Orders task/);
  assert.match(text,/Waiting On exists here, but Custom Orders payment and stage rules do not apply/);
  assert.match(text,/MANDATORY WAITING ON CHECK/);
  assert.match(text,/Do not send messages or change ClickUp automatically/);
});
test('Guard against missing task identifiers',()=>{
  assert.throws(()=>prompts.order({}),/Missing order ID/);
  assert.throws(()=>prompts.mold({}),/Missing tracker task ID/);
});
test('Prompt script also exposes its builders in the real browser global',()=>{
  const browser={window:{}};
  vm.runInNewContext(promptSource,browser,{filename:'public/claude-prompts.js'});
  assert.equal(typeof browser.window.claudePrompts.order,'function');
  assert.equal(typeof browser.window.claudePrompts.mold,'function');
});
test('UI wires Claude prompts into My Move, chase, closeout, table and mold tracker',()=>{
  const ui=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
  const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
  assert.match(html,/<script src="\.\/claude-prompts\.js"><\/script>/);
  assert.match(ui,/function claudeButton\(o, kind\)/);
  assert.match(ui,/closest\('\[data-claude-id\]'\)/);
  assert.match(ui,/function tinyOrder\(o\)/);
  assert.match(ui,/function closeoutCard\(o\)/);
  assert.match(ui,/function moldCell\(o\)/);
  assert.match(ui,/function moldMobile\(o\)/);
  assert.match(ui,/claudeButton\(o,'mold'\)/);
  assert.match(ui,/window\.claudePrompts\[kind\]\(item\)/);
});

test('Ad Hoc prompt reviews evidence and holds all writes',()=>{
 const text=prompts.adhoc({task_id:'a1',name:'Update a listing',url:'https://app.clickup.com/t/a1',
   status:'for review',owner:'Vicky',due_date:'2026-12-11',flags:[{id:'W1',severity:'red',reason:'Checkpoint late'}]});
 assert.match(text,/Ad Hoc Tasks dashboard check/);
 assert.match(text,/responsible person and realistic due\/review date/);
 assert.match(text,/ClickUp task description, comments and threaded replies/);
 assert.match(text,/Hold all messages and task edits until I explicitly approve/);
});
test('Improvements prompt covers measurable outcomes without inventing facts',()=>{
 const text=prompts.improvements({task_id:'i1',name:'Automation ROI',status:'in progress',owner:'EJ',flags:[]});
 assert.match(text,/Improvement Initiatives dashboard check/);
 assert.match(text,/measurable outcome, next deliverable/);
 assert.match(text,/not a Custom Orders task/);
 assert.match(text,/Do not claim a result before syncing/i);
});

test('Copied prompts are provider neutral without changing safeguards',()=>{
  const custom=prompts.order(sample);
  const guild=prompts.mold({task_id:'g1',name:'Mold task',status:'in progress',flags:[]});
  const adhoc=prompts.adhoc({task_id:'a1',name:'Ad Hoc task',status:'to do',flags:[]});
  for(const text of [custom,guild,adhoc]) {
    assert.match(text,/ChatGPT or Claude/);
    assert.doesNotMatch(text,/approved Claude project/);
  }
  assert.match(custom,/Do not change ClickUp fields or send any message/);
  assert.match(guild,/Do not send messages or change ClickUp automatically/);
  assert.match(adhoc,/Hold all messages and task edits until I explicitly approve them/);
});
test('Manual copy buttons distinguish Full and Quick prompts without provider-specific labels',()=>{
  const ui=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
  const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
  assert.match(ui,/aria-label="Copy full investigation prompt for /);
  assert.match(ui,/>Copy Full Prompt<\/button>/);
  assert.match(ui,/aria-label="Copy quick investigation prompt for /);
  assert.match(ui,/data-quick-id/);
  assert.match(ui,/>Copy Quick Prompt<\/button>/);
  assert.doesNotMatch(ui,/>Copy prompt<\/button>/);
  assert.doesNotMatch(ui,/>Copy Claude prompt<\/button>/);
  assert.doesNotMatch(html,/Copy Claude prompt/);
});

test('Custom Orders Playbook is source-checked without exposing private document links',()=>{
  const text=prompts.order(sample);
  assert.match(text,/Process Map, Intake Checklist, Rules of Thumb, Account Exceptions/);
  assert.match(text,/Drew Rulings, Conflicts to Raise, and Project Coverage/);
  assert.match(text,/historical supplier figure or one-off decision/);
  assert.match(text,/Distinguish standing policies from dated examples and one-off rulings/);
  assert.doesNotMatch(promptSource,/docs\.google\.com\/(?:document|spreadsheets)\/d\//);
  const guild=prompts.mold({task_id:'g1',name:'Example Guild task',status:'in progress',flags:[]});
  assert.doesNotMatch(guild,/Read the relevant NF Custom Orders Playbook sections/);
});
