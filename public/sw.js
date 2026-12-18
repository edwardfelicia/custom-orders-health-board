/* Offline app shell only. Never caches authenticated Firestore or Spotify data. */
const VERSION='nf-focus-shell-20261219-decision-verified-ids';
const FILES=['./','./index.html','./styles.css','./responsive.css','./initiative-focus.css','./dark-mode.css',
  './focus-companion.css','./select-controls.css','./review-brief.css','./activity-ui.css','./followup-composer.css','./followup-tracker.css','./followup-autopilot.css','./change-brief.css','./daily-brief.css','./command-center.css','./decision-register.css','./focus-simplified.css','./button-alignment.css','./roadmap.css','./roadmap-decisions.css','./trends.css','./guild-timeline.css','./guild-timeline-view.js','./trend-view.js','./theme.js','./review-state.js','./action-core.js',
  './action-state.js','./cloud-model.js','./pomodoro-core.js',
  './focus-queue.js','./initiative-focus.js','./product-focus.js','./product-review-context.js','./roadmap-decisions.js','./roadmap-decision-ui.js','./overview-core.js','./team-followups.js','./followup-composer.js','./followup-tracker.js','./followup-autopilot.js','./change-brief-view.js','./daily-brief.js','./command-center.js','./decision-register-view.js','./exception-alerts.js','./storage-usage.js','./board-app.js','./claude-prompts.js','./review-brief.js','./review-brief-ui.js','./activity-log.js','./activity-ui.js','./auth.js',
  './cloud-gateway.js','./pomodoro-app.js','./manifest.webmanifest',
  './icon-192.png','./icon-512.png','./favicon.svg'];
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(VERSION).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('nf-focus-shell-')&&key!==VERSION)
   .map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
// Only explicit public shell assets are ever cached. In particular, do not
// intercept or retain arbitrary same-origin API/data URLs, query-string URLs
// or authenticated responses even if they share this GitHub Pages path.
const SHELL_PATHS=new Set(FILES.map(file=>new URL(file,self.registration.scope).pathname));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||
    url.search||!SHELL_PATHS.has(url.pathname)||
    req.headers.has('Authorization')||req.cache==='no-store')return;
 event.respondWith(fetch(req).then(response=>{
   const policy=String(response?.headers?.get('Cache-Control')||'').toLowerCase();
   if(response&&response.ok&&!/(?:no-store|private)/.test(policy)){
     const copy=response.clone();
     event.waitUntil(caches.open(VERSION).then(c=>c.put(req,copy)));
   }
   return response;
 }).catch(()=>caches.match(req)));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(clients=>{
   if(clients.length){clients[0].focus();return;}
   return self.clients.openWindow('./');
 }));
});
