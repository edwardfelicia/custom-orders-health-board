/* Offline app shell only. Never caches authenticated Firestore or Spotify data. */
const VERSION='nf-focus-shell-20261217-simplified-focus';
const FILES=['./','./index.html','./styles.css','./responsive.css','./initiative-focus.css','./dark-mode.css',
  './focus-companion.css','./select-controls.css','./review-brief.css','./activity-ui.css','./followup-composer.css','./followup-tracker.css','./followup-autopilot.css','./change-brief.css','./daily-brief.css','./focus-simplified.css','./button-alignment.css','./roadmap.css','./roadmap-decisions.css','./trends.css','./guild-timeline.css','./guild-timeline-view.js','./trend-view.js','./theme.js','./review-state.js','./action-core.js',
  './action-state.js','./cloud-model.js','./pomodoro-core.js',
  './focus-queue.js','./initiative-focus.js','./product-focus.js','./product-review-context.js','./roadmap-decisions.js','./roadmap-decision-ui.js','./overview-core.js','./team-followups.js','./followup-composer.js','./followup-tracker.js','./followup-autopilot.js','./change-brief-view.js','./daily-brief.js','./exception-alerts.js','./storage-usage.js','./board-app.js','./claude-prompts.js','./review-brief.js','./review-brief-ui.js','./activity-log.js','./activity-ui.js','./auth.js',
  './cloud-gateway.js','./pomodoro-app.js','./manifest.webmanifest',
  './icon-192.png','./icon-512.png','./favicon.svg'];
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(VERSION).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('nf-focus-shell-')&&key!==VERSION)
   .map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin)return;
 const prefix=new URL('./',self.registration.scope).pathname;
 if(!url.pathname.startsWith(prefix))return;
 event.respondWith(fetch(req).then(response=>{
   if(response&&response.ok){const copy=response.clone();caches.open(VERSION).then(c=>c.put(req,copy));}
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
