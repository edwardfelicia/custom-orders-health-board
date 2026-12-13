const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
// The browser helper is a classic UMD script in an ESM-scoped project.
const sandbox = {module:{exports:{}},window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/review-state.js'),'utf8'),sandbox,
  {filename:'public/review-state.js'});
const review = sandbox.module.exports;
const A='2026-12-13T12:00:00.000Z';
const B='2026-12-13T12:30:00.000Z';
const C='2026-12-13T13:00:00.000Z';
const custom=review.key('custom','86ajgjtq4');
const guild=review.key('mold','86ajgjtq4');

test('reviewed alert stays hidden for repeated reads of the same sync',()=>{
  const marked=review.mark({},'custom','86ajgjtq4',A);
  assert.ok(review.isHidden(marked,'custom','86ajgjtq4',A));
  const refreshed=review.reconcile(marked,A,[custom]);
  assert.ok(review.isHidden(refreshed,'custom','86ajgjtq4',A));
  assert.equal(review.countHidden(refreshed,'custom',A),1);
});

test('unresolved alert returns after the next successful sync',()=>{
  const marked=review.mark({},'custom','86ajgjtq4',A);
  const next=review.reconcile(marked,B,[custom]);
  assert.equal(review.isHidden(next,'custom','86ajgjtq4',B),false);
  assert.equal(review.isReturned(next,'custom','86ajgjtq4',B),true);
  assert.equal(review.isReturned(review.reconcile(next,C,[custom]),'custom','86ajgjtq4',C),false);
});

test('resolved or removed alert is forgotten',()=>{
  const marked=review.mark({},'custom','86ajgjtq4',A);
  assert.equal(Object.keys(review.reconcile(marked,B,[])).length,0);
});

test('different workspaces are isolated',()=>{
  let marked=review.mark({},'custom','86ajgjtq4',A);
  marked=review.mark(marked,'mold','86ajgjtq4',A);
  assert.deepEqual(Object.keys(marked).sort(),[custom,guild].sort());
  const restored=review.restore(marked,'custom',A);
  assert.equal(review.isHidden(restored,'custom','86ajgjtq4',A),false);
  assert.equal(review.isHidden(restored,'mold','86ajgjtq4',A),true);
});

test('review can be re-applied after a returned alert',()=>{
  const next=review.reconcile(review.mark({},'custom','86ajgjtq4',A),B,[custom]);
  const markedAgain=review.mark(next,'custom','86ajgjtq4',B);
  assert.ok(review.isHidden(markedAgain,'custom','86ajgjtq4',B));
  assert.ok(review.isReturned(review.reconcile(markedAgain,C,[custom]),'custom','86ajgjtq4',C));
});

test('browser storage preserves review through a reload and rejects invalid data',()=>{
  const storage={
    data:{},getItem(k){return this.data[k]||null;},
    setItem(k,v){this.data[k]=v;}
  };
  const marked=review.mark({},'custom','86ajgjtq4',A);
  assert.equal(review.save(storage,marked),true);
  assert.deepEqual(review.load(storage),marked);
  storage.data[review.STORAGE_KEY]='not json';
  assert.equal(Object.keys(review.load(storage)).length,0);
});

test('older cached snapshot does not prematurely discard a newer review',()=>{
  const marked=review.mark({},'custom','86ajgjtq4',B);
  assert.ok(review.isHidden(review.reconcile(marked,A,[custom]),'custom','86ajgjtq4',B));
});
test('new workstream reviewed states are separate and survive a reload',()=>{
  const storage={cache:{},getItem(k){return this.cache[k]||null;},setItem(k,v){this.cache[k]=v;}};
  let marked=review.mark({},'adhoc','a1',A);
  marked=review.mark(marked,'improvements','i1',A);
  assert.equal(review.isHidden(marked,'adhoc','a1',A),true);
  assert.equal(review.isHidden(marked,'improvements','i1',A),true);
  assert.equal(review.isHidden(marked,'custom','a1',A),false);
  assert.equal(review.save(storage,marked),true);
  const loaded=review.load(storage);
  assert.equal(review.countHidden(loaded,'adhoc',A),1);
  assert.equal(review.countHidden(loaded,'improvements',A),1);
  const restored=review.restore(loaded,'adhoc',A);
  assert.equal(review.isHidden(restored,'adhoc','a1',A),false);
  assert.equal(review.isHidden(restored,'improvements','i1',A),true);
});
