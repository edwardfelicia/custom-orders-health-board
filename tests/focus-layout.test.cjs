const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const text=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const css=text('public/styles.css'),html=text('public/index.html'),js=text('public/board-app.js');
test('Check-back owner and seven preset buttons share compact desktop row',()=>{
 assert.match(css,/\.focus-followup-fields\{\s*grid-template-columns:minmax\(180px,260px\) minmax\(0,1fr\)/);
 assert.match(css,/\.focus-followup-fields>\[data-focus-followup-custom\]\{\s*grid-column:2/);
 assert.match(css,/\.followup-presets\{[^}]*max-width:520px/);
 assert.match(css,/@media\(max-width:860px\)\{\s*\.focus-followup-fields\{grid-template-columns:minmax\(0,1fr\)/);
 assert.match(css,/@media\(max-width:740px\)\{\s*\.followup-presets\{grid-template-columns:repeat\(3/);
 assert.match(css,/@media\(max-width:410px\)\{/);
 assert.match(css,/\.followup-presets\{grid-template-columns:repeat\(2/);
 assert.match(js,/class="focus-fields focus-followup-fields/);
 assert.match(js,/class="followup-presets"/);
 assert.match(js,/data-focus-followup-confirm/);
});
test('First is a separate accessible pagination action and wraps on mobile',()=>{
 assert.match(html,/class="focus-pagination-back"/);
 assert.match(html,/id="focus-first"[^>]*aria-label="Go to first alert"/);
 assert.match(html,/id="focus-prev"/);
 assert.match(html,/id="focus-position"/);
 assert.match(html,/id="focus-next"/);
 assert.match(css,/\.focus-pagination-back\{display:flex/);
 assert.match(css,/@media\(max-width:560px\)\{\s*\.focus-pagination\{flex-wrap:wrap/);
 assert.match(js,/byId\('focus-first'\)\.disabled=!rows\.length\|\|state\.focusIndex===0/);
 assert.match(js,/byId\('focus-first'\)\.addEventListener\('click',\(\)=>moveFocus\(-state\.focusIndex\)\)/);
});

test('Dashboard content remains centered and capped on wide desktops',()=>{
 const styles=text('public/styles.css'),responsive=text('public/responsive.css');
 assert.match(styles,/\.page\{max-width:1416px;margin:0 auto/);
 const stretch=responsive.match(/#app,[^{]+\{[\s\S]*?max-width:100%/);
 assert(stretch,'Expected component overflow protection');
 assert.doesNotMatch(stretch[0],/(?:^|,)\s*\.page(?:,|\s*\{)/,
   'The global 100% max-width reset must not override the centered page');
 assert.match(responsive,/@media\(max-width:1200px\)\{[\s\S]*?\.page\{padding-inline:/);
 assert.match(responsive,/@media\(max-width:679px\)\{[\s\S]*?\.page\{padding:/);
});
