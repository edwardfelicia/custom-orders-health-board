const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dir=path.join(__dirname,'../public');
const css=fs.readFileSync(path.join(dir,'dark-mode.css'),'utf8');
const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
const sw=fs.readFileSync(path.join(dir,'sw.js'),'utf8');
function luminance(hex){
 const channels=hex.match(/[0-9a-f]{2}/gi).map(v=>parseInt(v,16)/255);
 const [r,g,b]=channels.map(v=>v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4));
 return .2126*r+.7152*g+.0722*b;
}
function contrast(a,b){
 const x=luminance(a),y=luminance(b);
 return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
test('Dark theme contrast tokens exceed WCAG AA for dark surface text',()=>{
 for(const [foreground,background] of [
  ['b9ddff','1a2739'], // links on cards
  ['edf4ff','1a2739'], // primary text
  ['bed0e8','1a2739'], // secondary text
  ['ffd18b','1a2739'], // warning text
  ['f1f7ff','2a4a6c'], // review action button
  ['bdcee4','1a2739'] // disclosure indicators
 ]) assert(contrast(foreground,background)>=4.5,
   foreground+' on '+background+': '+contrast(foreground,background).toFixed(2));
});
test('Explicit dark surface rules cover roadmap links and legacy labels',()=>{
 for(const required of [
  '.workspace-panel a:any-link','.roadmap-review-box .button',
  '.roadmap-product-meta','.due-box strong','.copy-claude-note strong',
  '.disclosure strong','#parked-caret','.trends-table tr.is-selected',
  '.parked-alert','.issue-type'
 ])assert(css.includes(required),'Missing dark mode coverage for '+required);
});
test('Dark mode is scoped and updated offline assets use new cache revision',()=>{
 assert(css.includes('html[data-theme="dark"] .workspace-panel a:any-link'));
 assert(!css.includes('body{background:black'));
 assert(html.indexOf('styles.css')<html.indexOf('dark-mode.css'));
 assert.match(sw,/const VERSION='nf-focus-shell-\d{8}-[a-z0-9-]+';/);
});
