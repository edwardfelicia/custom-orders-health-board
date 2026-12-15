const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const html=read('public/index.html');
const css=read('public/responsive.css');
const sw=read('public/sw.js');

test('Responsive styles load after all visual components and before native select guard',()=>{
  const a=html.indexOf('<link rel="stylesheet" href="./guild-timeline.css">');
  const b=html.indexOf('<link rel="stylesheet" href="./responsive.css">');
  const c=html.indexOf('<link rel="stylesheet" href="./select-controls.css">');
  assert(a>=0&&b>a&&c>b);
  assert.match(sw,/\.\/responsive\.css/);
  assert.match(sw,/nf-focus-shell-\d{8}-[a-z0-9-]+/);
  assert.match(sw,/\.\/initiative-focus\.css/);
  assert.match(sw,/\.\/initiative-focus\.js/);
});

test('All six workstreams stay accessible without page-level horizontal scrolling on Fold7',()=>{
  assert.match(css,/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css,/\.workspace-tab\[data-workspace="overview"\]\{grid-column:auto\}/);
  assert.match(css,/@media\(max-width:679px\)/);
  assert.match(css,/@media\(min-width:680px\) and \(max-width:1050px\)/);
  assert.doesNotMatch(css,/body\s*\{[^}]*overflow-x:\s*hidden/s);
});

test('G14 scaling and portrait modes keep forms, cards, and filters shrinkable',()=>{
  assert.match(css,/@media\(max-width:1200px\)/);
  assert.match(css,/\.page\{padding-inline:clamp\(/);
  assert.match(css,/\.filters>label:not\(\.search-box\)\{/);
  assert.match(css,/\.action-task-fields\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/);
});

test('Short Fold landscape protects Focus, statistics, tool and follow-up panels',()=>{
  assert.match(css,/@media\(max-height:560px\) and \(min-width:680px\)/);
  assert.match(css,/@media\(max-height:430px\)/);
  assert.match(css,/\.pomo-widget\{max-height:calc\(100dvh - 90px\)/);
  assert.match(css,/\.followup-panel\{max-height:calc\(100dvh - 87px\)/);
  assert.match(css,/\.header-tools-panel\{max-height:calc\(100dvh - 60px\)/);
});

test('Scrollable production timelines and grouped Product Roadmap tables remain readable',()=>{
  assert.match(css,/\.guild-timeline-table th:first-child,\.guild-timeline-table td:first-child/);
  assert.match(css,/\.product-task-table th:first-child,\.product-task-table td:first-child/);
  assert.match(css,/-webkit-overflow-scrolling:touch/);
  assert.match(css,/\.roadmap-task-actions\{flex-wrap:wrap\}/);
});

test('Adaptive navigation preserves dates, live minute-only clocks and touch controls',()=>{
  for(const id of ['today-date','today-clock','manila-date','manila-clock'])
    assert(html.includes('id="'+id+'"'));
  assert.match(css,/\.date-tile\{width:100%;display:grid/);
  assert.match(css,/\.followup-presets button\{min-height:44px\}/);
  assert.match(css,/\.header-tools>summary\{width:40px;height:40px\}/);
});
