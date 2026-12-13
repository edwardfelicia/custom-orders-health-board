const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'public/index.html'),'utf8');
const script=fs.readFileSync(path.join(root,'public/board-app.js'),'utf8');
const backend=fs.readFileSync(path.join(root,'scripts/sync.mjs'),'utf8');
const rules=fs.readFileSync(path.join(root,'firestore.rules'),'utf8');
const prompt=require('../public/claude-prompts.js');
test('All five workspaces and roadmap tabs are implemented and accessible',()=>{
  assert.match(html,/data-workspace="roadmap"/);
  for(const id of ['roadmap-workspace','roadmap-count-products','roadmap-count-parking',
     'roadmap-products-list','roadmap-alert-list','roadmap-parking-list','roadmap-copy-review'])
    assert(html.includes('id="'+id+'"'),'Missing roadmap UI '+id);
  assert.match(script,/function drawRoadmap\(/);
  assert.match(script,/function selectRoadmapTab\(/);
});
test('Roadmap feeds from ClickUp list, not static or template data',()=>{
  assert.match(backend,/roadmap\.assemble\(roadmapSource\.tasks,stamp,today,roadmapSource\.definitions\)/);
  assert.match(backend,/board\.workstreams=\{\.\.\.workstreams,roadmap:roadmapBoard\}/);
  assert.match(backend,/fetchClickUp\(roadmap\.LIST_ID,token\)/);
});
test('Roadmap private actions and reviews are isolated by Firestore rules',()=>{
  assert.match(rules,/\(custom\|guild\|roadmap\|improvements\|adhoc\)/);
  assert.match(rules,/\(custom\|mold\|roadmap\|improvements\|adhoc\)/);
  assert.match(rules,/request\.auth\.uid == userId/);
});
test('Prompt preserves approvers and blocks autonomous communication',()=>{
  const result=prompt.roadmap({task_id:'abc',name:'Specifications',
    product_name:'Mini Mana Wheel',product_id:'root',target_launch:'Q1 2027',
    project_progress:0,flags:[],status:'not started'});
  assert.match(result,/Mini Mana Wheel/);
  assert.match(result,/Q1 2027/);
  assert.match(result,/Drew commercial decisions/);
  assert.match(result,/hold all posting and ClickUp changes/);
  assert(result.includes('\n'),'Prompt should contain line breaks');
});
