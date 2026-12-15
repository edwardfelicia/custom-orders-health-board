const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../public/board-app.js'),'utf8');
const style=fs.readFileSync(path.join(__dirname,'../public/styles.css'),'utf8');
const roadmap=require('../src/product-roadmap.cjs');

function card(kind,product_name){
 const start=app.indexOf('  function focusTaskCard(item) {');
 const end=app.indexOf('\n  function drawFocus()',start+1);
 assert(start>=0&&end>start,'Focus card function is present');
 const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
 const context={state:{focusChoice:''},esc,
   link:o=>'<a>'+esc(o.name)+'</a>',
   claudeButton:()=>'',reviewControl:()=>'',focusChoicePanel:()=>'',activityButton:()=>'',journalBadge:()=>'',
   reviewResetCaption:()=> 'Resets 12:00 AM ET'};
 const f=new Function(...Object.keys(context),
   app.slice(start,end)+'\nreturn focusTaskCard;')(...Object.values(context));
 return f({key:kind,label:kind==='roadmap'?'Product Roadmap':'Custom Orders',
   reviewKind:kind,
   order:{task_id:'17twvjwzdf2',name:'Email Blast',
     product_name,health:'amber',flags:[],owner:'',url:'https://app.clickup.com/t/17twvjwzdf2'},
   action:{group:'verify',ownerType:'unknown',evidence:'Unassigned'}});
}
test('Generic Email Blast task identifies its verified parent product above the task',()=>{
 const output=card('roadmap','Cat/Dog Mystery Dice Set');
 assert.match(output,/class="focus-product-context"/);
 assert.match(output,/>PRODUCT<\/span>/);
 assert.match(output,/Cat\/Dog Mystery Dice Set<\/strong>/);
 assert(output.indexOf('Cat/Dog Mystery Dice Set')<output.indexOf('Email Blast'));
 assert.match(output,/Open in ClickUp/);
 assert.match(style,/\.focus-product-context\{/);
 assert.match(style,/\.focus-product-context strong\{/);
});
test('Other workstreams are unaffected by Product Roadmap breadcrumb',()=>{
 const output=card('custom','Cat/Dog Mystery Dice Set');
 assert.doesNotMatch(output,/focus-product-context|Cat\/Dog Mystery Dice Set/);
 assert.match(output,/Email Blast/);
});
test('Missing or untrusted product names stay safe and explicitly unverified',()=>{
 assert.match(card('roadmap',''),/Product not identified/);
 const output=card('roadmap','<script>alert(1)</script>');
 assert(!output.includes('<script>'));
 assert.match(output,/&lt;script&gt;/);
});
test('Roadmap normalization already preserves the actual parent name in snapshot',()=>{
 const src=fs.readFileSync(path.join(__dirname,'../src/product-roadmap.cjs'),'utf8');
 assert.match(src,/product_id:product\.task_id,product_name:product\.name/);
 assert.match(app,/item\.key==='roadmap'/);
 assert.match(app,/esc\(o\.product_name\|\|'Product not identified'\)/);
});
