const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'../public');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const css=fs.readFileSync(path.join(root,'daily-brief.css'),'utf8');
const worker=fs.readFileSync(path.join(root,'sw.js'),'utf8');
const scope='https://example.test/custom-orders-health-board/public/';

function fixture(options={}){
  const listeners={};
  const entries=new Map();
  const cache={
    addAll:async()=>{},
    put:async(request,response)=>{entries.set(request.url,response);},
    match:async request=>entries.get(request.url)
  };
  const caches={
    open:async()=>cache,
    match:async request=>entries.get(request.url),
    keys:async()=>[],
    delete:async()=>true
  };
  const self={
    registration:{scope},location:{origin:new URL(scope).origin},
    addEventListener:(event,handler)=>{listeners[event]=handler;},
    skipWaiting:()=>{},clients:{claim:async()=>{}}
  };
  let calls=0;
  const fetch=async(request)=>{
    calls++;
    if(options.offline)throw Error('network unavailable');
    return new Response('shell',{status:200,headers:{
      'Cache-Control':options.cacheControl||'public,max-age=3600'
    }});
  };
  vm.runInNewContext(worker,{self,URL,caches,fetch,Promise,Set,String});
  async function request(name,requestOptions={}){
    const request=new Request(new URL(name,scope),requestOptions);
    const pending=[];
    let responsePromise;
    listeners.fetch({
      request,
      respondWith(value){responsePromise=Promise.resolve(value);},
      waitUntil(promise){pending.push(promise);}
    });
    const response=responsePromise?await responsePromise:null;
    await Promise.all(pending);
    return response;
  }
  return{request,entries,calls:()=>calls};
}
test('Phase 4 navigation has three reachable, accessible direct links without extra state',()=>{
  for(const id of ['daily-brief-section','followup-auto-section','focus-section']){
    assert.match(html,new RegExp('href="#'+id+'"'));
    assert.match(html,new RegExp('id="'+id+'"'));
  }
  assert.match(html,/class="overview-shortcuts" aria-label=/);
  assert.match(css,/@media\(max-width:500px\)/);
  assert.match(css,/focus-visible/);
  assert.match(css,/prefers-reduced-motion/);
});
test('Phase 5 version is visible in Settings and independent of ClickUp data freshness',()=>{
  assert.match(html,/id="release-notes"/);
  assert.match(html,/App build 2026\.12\.17/);
  assert.match(html,/ClickUp sync timestamp is separate/);
  assert.match(worker,/nf-focus-shell-20261219-decision-verified-ids/);
});
test('Service worker ignores unknown, query-string, POST and authenticated resources',async()=>{
  const app=fixture();
  assert.equal(await app.request('private/tasks.json'),null);
  assert.equal(await app.request('index.html?private=1'),null);
  assert.equal(await app.request('index.html',{method:'POST'}),null);
  assert.equal(await app.request('index.html',{headers:{Authorization:'Bearer test'}}),null);
  assert.equal(app.calls(),0);
  assert.equal(app.entries.size,0);
});
test('Service worker caches only public app assets and honors response no-store',async()=>{
  const app=fixture();
  const result=await app.request('daily-brief.css');
  assert.equal(await result.text(),'shell');
  assert.equal(app.entries.size,1);
  assert.equal(app.calls(),1);
  const privateResponse=fixture({cacheControl:'private, max-age=60'});
  assert.equal((await privateResponse.request('index.html')).status,200);
  assert.equal(privateResponse.entries.size,0);
});
test('Service worker can recover cached public shell offline, not dynamic data',async()=>{
  const offline=fixture({offline:true});
  offline.entries.set(new URL('index.html',scope).href,
    new Response('cached index',{status:200}));
  const cached=await offline.request('index.html');
  assert.equal(await cached.text(),'cached index');
  assert.equal(await offline.request('private/tasks.json'),null);
});

test('Manual operations guide is discoverable, closed by default and requires no state',()=>{
  assert.match(html,/<details class="manual-guide" id="manual-review-guide">/);
  assert.match(html,/Manual operations guide/);
  assert.match(html,/without AI/);
  assert.match(html,/all five workstreams/);
  assert.match(html,/Waiting On/);
  assert.match(html,/copied draft is not a sent message/);
  assert.match(html,/specific source playbooks and explicit authorization/);
  for(const id of ['daily-brief-section','focus-section','followup-auto-section']){
    assert.match(html,new RegExp('href="#'+id+'"'));
  }
  assert.match(css,/manual-guide>summary:focus-visible/);
  assert.match(worker,/nf-focus-shell-20261219-decision-verified-ids/);
});
