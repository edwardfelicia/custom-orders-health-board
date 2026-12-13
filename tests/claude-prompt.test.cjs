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
  assert.match(text,/NF Custom Orders Claude project/);
  assert.match(text,/full relevant email thread/);
  assert.match(text,/who, where, date/);
  assert.match(text,/Playbook stage/);
  assert.match(text,/Do not change ClickUp fields or send any message/);
});
test('Dashboard does not fabricate a Gmail subject',()=>{
  const text=prompts.order(sample);
  assert.match(text,/Not linked in the board/);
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
  assert.match(text,/do not assume its payment or Waiting On fields exist/);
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
