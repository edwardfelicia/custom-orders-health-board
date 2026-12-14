/* Cloud-first Focus Companion with timestamp-based break countdown.
 * Spotify is LOCAL EMBED ONLY, never controls TV or other Spotify devices.
 * Installed PWA alarms are best-effort while foreground; locked phones require
 * a native alarm or an independently scheduled push backend for reliability.
 */
(function(win,doc){
  'use strict';
  const core=win.NFPomodoroCore;
  if(!core)return;
  const $=id=>doc.getElementById(id);
  const isMobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent||'');
  let prefs=core.settings(),focus=core.idle(),sessions=[],connected=false,
    historyLoaded=false,historyCached=false,lastStatsDay='',
    connecting=false,viewer='',unsubs=[],running=false,open=false,statsOpen=false,
    currentStatus='Sign in to sync your timer',audio=null,wakeLock=null,
    spotifyController=null,spotifyLoaded=false,spotifyStarted=false,
    spotifyPendingPlay=false,claimedSessions=new Set(),lastEvent='',
    restoredSpotifySession='';
  let deferredInstallPrompt=null;
  let device='';
  try{
    device=win.sessionStorage.getItem('nf-focus-device-v1')||'';
    if(!device){
      device=(win.crypto&&win.crypto.randomUUID?win.crypto.randomUUID():
        'browser-'+Date.now()+'-'+Math.random().toString(36).slice(2));
      win.sessionStorage.setItem('nf-focus-device-v1',device);
    }
    lastEvent=win.sessionStorage.getItem('nf-focus-notified-v1')||'';
  }catch(e){device='browser-'+Math.random().toString(36).slice(2);}
  const bridge=()=>win.boardBridge||{};
  const restPhases=['shortBreak','longBreak'];
  const activePhases=['focus',...restPhases];
  function format(ms){
    const sec=Math.max(0,Math.ceil(ms/1000));
    return Math.floor(sec/60).toString().padStart(2,'0')+':'+(sec%60).toString().padStart(2,'0');
  }
  function status(message,error){
    currentStatus=message;
    $('pomo-sync').textContent=message;
    $('pomo-sync').dataset.status=error?'error':'ok';
  }
  function drawSettings(){
    for(const [key,value] of [
      ['pomo-focus-min',prefs.focusMinutes],['pomo-short-min',prefs.shortBreakMinutes],
      ['pomo-long-min',prefs.longBreakMinutes],['pomo-long-every',prefs.longEvery],
      ['pomo-corner',prefs.corner]
    ])$(key).value=String(value);
    $('pomo-music').checked=prefs.spotifyEnabled;
    $('pomo-auto-break').checked=prefs.autoBreak;
    $('pomo-alarm').checked=prefs.alarmEnabled;
    $('pomo-wakelock').checked=prefs.screenAwake;
    for(const key of ['pomo-widget','pomo-launcher'])$(key).dataset.corner=prefs.corner;
  }
  function readSettings(){
    return core.settings({
      focusMinutes:Number($('pomo-focus-min').value),
      shortBreakMinutes:Number($('pomo-short-min').value),
      longBreakMinutes:Number($('pomo-long-min').value),
      longEvery:Number($('pomo-long-every').value),
      corner:$('pomo-corner').value,
      spotifyEnabled:$('pomo-music').checked,
      autoBreak:$('pomo-auto-break').checked,
      alarmEnabled:$('pomo-alarm').checked,
      screenAwake:$('pomo-wakelock').checked
    });
  }
  async function saveSettings(){
    if(!connected){drawSettings();status('Cloud unavailable; settings not saved.',true);return;}
    const updated=readSettings();
    status('Saving settings to cloud…');
    try{
      await bridge().savePreferences(updated);
      prefs=updated;
      drawSettings();status('✓ Settings saved to cloud');
      if(prefs.spotifyEnabled)setupSpotify();
      else pauseSpotify();
      if(!prefs.screenAwake)releaseWakeLock();
      draw();
    }catch(e){status('Settings NOT saved: '+(e.code||e.message),true);drawSettings();}
  }
  function show(expanded){
    open=Boolean(expanded);
    $('pomo-widget').hidden=!open;
    $('pomo-launcher').setAttribute('aria-expanded',String(open));
    // Opted-in music is already prepared during sign-in, even while this
    // floating panel is closed. Manual playback remains available when off.
    if(open)setupSpotify();
  }
  function phaseName(){
    return {idle:'Ready to focus',focus:'Focus in progress',
      shortBreak:'☕ Short rest',longBreak:'🌴 Long rest',
      ready:'Break complete · ready for focus',paused:'Paused',breakReady:'Start your break'}[focus.phase]||'Focus';
  }
  function draw(){
    const phase=focus.phase,breakTime=restPhases.includes(phase);
    $('pomo-phase').textContent=phaseName();
    $('pomo-timer').textContent=phase==='idle'||phase==='ready'?
      format(prefs.focusMinutes*60000):phase==='breakReady'?
      format((focus.lastBreakWasLong?prefs.longBreakMinutes:prefs.shortBreakMinutes)*60000):
      format(core.remaining(focus,Date.now()));
    $('pomo-progress').textContent=focus.cycle+' / '+prefs.longEvery+' until long rest';
    $('pomo-launcher-label').textContent=phase==='focus'?'Focusing':
      breakTime?'Rest '+format(core.remaining(focus,Date.now())):
      phase==='paused'?'Paused':phase==='ready'?'Rest ended':'Focus';
    $('pomo-start').hidden=!['idle','ready','breakReady'].includes(phase);
    $('pomo-start').textContent=phase==='breakReady'?'▶ Start Rest':'▶ Start Focus';
    $('pomo-pause').hidden=!activePhases.includes(phase);
    $('pomo-resume').hidden=phase!=='paused';
    $('pomo-end').hidden=phase==='idle';
    $('pomo-skip').hidden=!restPhases.includes(phase)&&phase!=='breakReady';
    $('pomo-claim').hidden=!restPhases.includes(phase);
    $('pomo-claim').textContent=focus.alarmDeviceId===device?
      '📱 Break alarm assigned here':'📱 Ring on this device';
    $('pomo-claim').disabled=focus.alarmDeviceId===device;
    $('pomo-enable-alarms').textContent=audio&&audio.state==='running'?
      '🔔 Sound ready':'🔔 Enable sound';
    drawSettingsCorner();
    // Keep the ET day boundary current even while the stats dialog is closed.
    // This is display-only and adds no Firestore reads or writes.
    if(core.easternDay(Date.now())!==lastStatsDay)drawStats();
  }
  function drawSettingsCorner(){
    for(const id of ['pomo-widget','pomo-launcher'])$(id).dataset.corner=prefs.corner;
  }
  function spotifyNote(message){
    const el=$('pomo-spotify-status');
    if(!el)return;
    el.hidden=!message;
    el.textContent=message||'';
  }
  function setupSpotify(){
    // The compact player stays accessible for manual playback even when the
    // user disables automatic playback with Focus.
    if(spotifyLoaded)return;
    spotifyLoaded=true;
    const slot=$('pomo-spotify-slot');
    function fallback(){
      if(spotifyController)return;
      slot.replaceChildren();
      const frame=doc.createElement('iframe');
      frame.src='https://open.spotify.com/embed/playlist/0YRfcl7sUF4jac029S677K?utm_source=generator';
      frame.title='NF Focus Spotify playlist';
      // The fallback must not defer loading just because Pomodoro is hidden.
      frame.width='100%';frame.height='90';frame.loading='eager';
      frame.allow='autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
      slot.append(frame);
      spotifyNote('Tap Play in the Spotify player if your browser blocks autoplay.');
    }
    const saved=win.onSpotifyIframeApiReady;
    win.onSpotifyIframeApiReady=function(API){
      if(saved)try{saved(API)}catch(e){}
      try{
        slot.replaceChildren();
        API.createController(slot,{uri:core.PLAYLIST,width:'100%',height:90},function(controller){
          spotifyController=controller;
          spotifyNote('');
          if(spotifyPendingPlay){spotifyPendingPlay=false;playSpotify();}
        });
      }catch(e){fallback();}
    };
    const script=doc.createElement('script');
    script.src='https://open.spotify.com/embed/iframe-api/v1';script.async=true;
    script.onerror=fallback;
    doc.head.append(script);
    win.setTimeout(()=>{if(!spotifyController)fallback()},7000);
  }
  function playSpotify(){
    if(!prefs.spotifyEnabled)return;
    if(!spotifyLoaded)setupSpotify();
    if(spotifyController){
      try{spotifyController.play();spotifyStarted=true;}
      catch(e){spotifyNote('Spotify needs a tap: press Play in the embedded playlist.');}
    }else{
      spotifyPendingPlay=true;
      spotifyNote('Loading Spotify. You may need to tap Play in the playlist.');
    }
  }
  function pauseSpotify(){
    spotifyPendingPlay=false;
    if(spotifyController)try{spotifyController.pause();}catch(e){}
    spotifyStarted=false;
  }
  function notify(title,body){
    if(!prefs.alarmEnabled||!('Notification' in win)||win.Notification.permission!=='granted')return;
    const data={body,tag:'nf-focus-event',icon:'./icon-192.png',renotify:true};
    if(navigator.serviceWorker?.ready){
      navigator.serviceWorker.ready.then(reg=>reg.showNotification(title,data)).catch(()=>{});
    }else try{new win.Notification(title,data)}catch(e){}
  }
  async function unlockAlarms(){
    try{
      const Ctx=win.AudioContext||win.webkitAudioContext;
      if(Ctx&&!audio)audio=new Ctx();
      if(audio)await audio.resume();
      if('Notification' in win&&win.Notification.permission==='default')
        await win.Notification.requestPermission();
      $('pomo-alert-status').textContent=audio&&audio.state==='running'?
        'Alarm ready. For dependable phone sound, leave the installed app visible and screen awake.':
        'Notifications enabled where permitted. Sound may require browser interaction.';
      if(restPhases.includes(focus.phase))await acquireWakeLock();
    }catch(e){$('pomo-alert-status').textContent='Sound permission unavailable. Keep this app open for visible countdown.';}
    draw();
  }
  function alarm(eventType){
    if(!prefs.alarmEnabled)return;
    if(audio&&audio.state==='suspended')audio.resume().catch(()=>{});
    if(audio&&audio.state==='running'){
      const start=audio.currentTime;
      // Ten clear pulses, lasting just over 3 seconds (previously <0.5s).
      for(let n=0;n<10;n++){
        const osc=audio.createOscillator(),gain=audio.createGain();
        osc.type='sine';osc.frequency.value=eventType==='focusDone'?740:910;
        const time=start+.34*n;
        gain.gain.setValueAtTime(0.001,time);
        gain.gain.exponentialRampToValueAtTime(.18,time+.025);
        gain.gain.exponentialRampToValueAtTime(.001,time+.23);
        osc.connect(gain);gain.connect(audio.destination);
        osc.start(time);osc.stop(time+.24);
      }
    }
    if(navigator.vibrate)try{
      // Matches the longer audible alert where vibration is supported.
      navigator.vibrate(Array.from({length:19},(_,i)=>i%2===0?230:110));
    }catch(e){}
    notify(eventType==='focusDone'?'☕ Time to rest':'🍅 Rest finished',
      eventType==='focusDone'?'Music paused. Your break is running.':'Break complete. Start your next focus when ready.');
  }
  async function acquireWakeLock(){
    if(!prefs.screenAwake||!restPhases.includes(focus.phase)||doc.hidden)return;
    if(!navigator.wakeLock?.request)return;
    try{
      if(!wakeLock)wakeLock=await navigator.wakeLock.request('screen');
      $('pomo-alert-status').textContent='🔆 Keeping this screen awake for your break (while supported).';
    }catch(e){
      $('pomo-alert-status').textContent='Screen wake lock was denied. Keep your phone unlocked for reliable audible rest alarms.';
    }
  }
  async function releaseWakeLock(){
    if(wakeLock){try{await wakeLock.release()}catch(e){}wakeLock=null;}
  }
  async function command(action,explicitStart){
    if(!connected){status('Cloud not connected. Timer was not started.',true);return;}
    if(running)return;running=true;
    status('☁ Syncing '+action+'…');
    if(explicitStart&&(action==='start'||(action==='resume'&&focus.pausedFrom==='focus')))
      playSpotify();
    try{
      const result=await bridge().commandFocus(action,device,prefs);
      if(!result?.changed&&action!=='claimBreak')status('Timer state already changed on another device.');
      else status('✓ Timer saved to cloud');
      if(['stop','pause'].includes(action))pauseSpotify();
      if((action==='start'||action==='resume')&&explicitStart){
        // Keep the work countdown hidden while leaving a small focus chip.
        show(false);
      }
    }catch(e){
      if(action==='start')pauseSpotify();
      status('Cloud timer command failed: '+(e.code||e.message),true);
    }finally{running=false;}
  }
  function handleEvent(next,fromCache){
    if(!next.eventId||next.eventId===lastEvent||fromCache)return;
    const recent=Math.abs(Date.now()-(next.eventAt||0))<70000;
    const onThisDevice=next.eventType==='focusDone'?
      next.focusOwnerId===device:next.alarmDeviceId===device;
    if(!recent||!onThisDevice)return;
    lastEvent=next.eventId;
    try{win.sessionStorage.setItem('nf-focus-notified-v1',lastEvent)}catch(e){}
    if(next.eventType==='focusDone')pauseSpotify();
    // Pause command is sent before any alarm. Embed completion is not guaranteed by Spotify.
    win.setTimeout(()=>alarm(next.eventType),300);
    show(true);
  }
  function shouldResumeFocusMusicAfterRefresh(state,fromCache,now=Date.now()){
    // Never start music from an old/offline snapshot, for another device,
    // after the focus deadline, or during rest/paused/idle. A new browser
    // load has no prior Spotify controller even if the timer survived.
    return !fromCache&&prefs.spotifyEnabled&&state.phase==='focus'&&
      state.focusOwnerId===device&&Boolean(state.sessionId)&&
      Number(state.endsAt)>now&&!spotifyStarted&&!spotifyPendingPlay&&
      restoredSpotifySession!==state.sessionId;
  }
  function handleFocus(next,fromCache){
    const prev=focus;focus=core.validState(next);
    if(prev.phase==='focus'&&focus.phase!=='focus'&&prev.focusOwnerId===device)pauseSpotify();
    if(focus.phase!=='focus'&&spotifyStarted)pauseSpotify();
    if(restPhases.includes(focus.phase)){
      show(true);acquireWakeLock();
      if(isMobile&&focus.alarmDeviceId!==device&&!claimedSessions.has(focus.sessionId)){
        claimedSessions.add(focus.sessionId);
        command('claimBreak',false);
      }
    }else releaseWakeLock();
    if(focus.phase==='ready'&&prev.phase!==focus.phase)show(true);
    handleEvent(focus,fromCache);
    // The timer is persisted in Firestore; Spotify's iframe isn't. On a
    // refresh, try to restore local music for a verified ongoing focus
    // session WITHOUT requiring the user to open the Pomodoro panel.
    if(shouldResumeFocusMusicAfterRefresh(focus,fromCache)){
      restoredSpotifySession=focus.sessionId;
      playSpotify();
    }
    draw();
  }
  async function connect(){
    const id=bridge().getViewerId?.()||'';
    if(!id||!bridge().subscribeFocus||connecting||(connected&&viewer===id))return;
    viewer=id;connecting=true;
    try{
      const current=await bridge().readPersonal();
      prefs=core.settings(current.prefs);drawSettings();draw();
      // Fix refresh regression: eager preload after private preferences are
      // hydrated; do not make music depend on opening the floating panel.
      if(prefs.spotifyEnabled)setupSpotify();
      unsubs.forEach(fn=>fn());unsubs=[];
      unsubs.push(bridge().subscribePersonal((kind,data,fromCache)=>{
        if(kind==='prefs'){
          prefs=core.settings(data);drawSettings();draw();
          if(prefs.spotifyEnabled)setupSpotify();
          else pauseSpotify();
        }
        if(fromCache)status('☁ Showing cached preferences, awaiting server');
      },e=>status('Cloud settings unavailable: '+(e.code||e.message),true)));
      unsubs.push(bridge().subscribeFocus((value,fromCache)=>{
        handleFocus(value,fromCache);
        if(!fromCache)status('✓ Timer synced across devices');
      },e=>status('Cloud timer unavailable: '+(e.code||e.message),true)));
      unsubs.push(bridge().subscribeSessions((records,fromCache)=>{
        sessions=Array.isArray(records)?records:[];
        historyLoaded=true;historyCached=Boolean(fromCache);
        drawStats();
      },e=>status('Focus history unavailable: '+(e.code||e.message),true)));
      connected=true;status('✓ Connected to private cloud');
      // Spotify is preloaded for opted-in users. Actual sound on refresh
      // is best-effort because browser/Spotify autoplay policy may block it.
    }catch(e){status('Cloud not ready: '+(e.code||e.message),true);}
    finally{connecting=false;}
  }
  async function tick(){
    if(!connected)return;
    draw();
    if(!running&&activePhases.includes(focus.phase)&&focus.endsAt&&Date.now()>=focus.endsAt)
      await command('advance',false);
  }
  function drawStats(){
    // Completion timestamps are the source of truth. Legacy dateManila tags
    // remain in Firestore but are NOT used to group ET reporting days.
    const result=core.dailyStatistics(sessions,Date.now());
    lastStatsDay=result.day;
    const count=historyLoaded?String(result.focusCount):'—';
    const counter=$('pomo-today');
    counter.textContent=count+' today · ET';
    counter.title=historyLoaded?
      'Completed focus sessions on '+result.day+
        ' in US Eastern Time (America/New_York)'+
        (historyCached?' · cached, awaiting cloud sync':''):
      'Waiting for cloud focus history · Eastern Time (ET)';
    counter.setAttribute('aria-label',historyLoaded?
      count+' completed focus sessions today in Eastern Time':
      'Loading completed focus sessions for today in Eastern Time');
    $('pomo-stat-count').textContent=count;
    $('pomo-stat-minutes').textContent=historyLoaded?result.focusMinutes+'m':'—';
    $('pomo-stat-short').textContent=historyLoaded?String(result.shortBreaks):'—';
    $('pomo-stat-long').textContent=historyLoaded?String(result.longBreaks):'—';
    const max=Math.max(1,...result.days.map(x=>x.count));
    $('pomo-stat-bars').replaceChildren();
    for(const d of result.days){
      const item=doc.createElement('div'),bar=doc.createElement('div'),
        number=doc.createElement('strong'),label=doc.createElement('span');
      item.className='pomo-stat-day';bar.className='bar';
      bar.style.height=Math.max(3,Math.round((d.count/max)*95))+'px';
      number.textContent=String(historyLoaded?d.count:'–');
      label.textContent=d.day.slice(5);
      item.append(number,bar,label);$('pomo-stat-bars').append(item);
    }
    $('pomo-stat-detail').textContent=historyLoaded?
      'Last '+sessions.length+' completed cloud sessions · ET'+
        (historyCached?' · Cached, syncing…':''):
      'Waiting for cloud session history · ET';
  }
  function stats(showStats){
    statsOpen=!!showStats;$('pomo-stats-panel').hidden=!statsOpen;
    if(statsOpen){drawStats();$('pomo-close-stats').focus();}
    else $('pomo-open-stats').focus();
  }
  function boot(){
    drawSettings();draw();
    win.addEventListener('beforeinstallprompt',function(event){
      event.preventDefault();
      deferredInstallPrompt=event;
      $('pomo-install').hidden=false;
    });
    $('pomo-install').addEventListener('click',async()=>{
      if(!deferredInstallPrompt)return;
      deferredInstallPrompt.prompt();
      try{await deferredInstallPrompt.userChoice;}catch(e){}
      deferredInstallPrompt=null;
      $('pomo-install').hidden=true;
    });
    win.addEventListener('appinstalled',()=>{$('pomo-install').hidden=true;deferredInstallPrompt=null;});
    $('pomo-launcher').addEventListener('click',()=>show(!open));
    $('pomo-minimize').addEventListener('click',()=>show(false));
    $('pomo-start').addEventListener('click',async()=>{
      await unlockAlarms();
      await command(focus.phase==='breakReady'?'startBreak':'start',true);
    });
    $('pomo-pause').addEventListener('click',()=>command('pause',false));
    $('pomo-resume').addEventListener('click',()=>command('resume',true));
    $('pomo-end').addEventListener('click',()=>command('stop',false));
    $('pomo-skip').addEventListener('click',()=>command('skipBreak',false));
    $('pomo-claim').addEventListener('click',()=>command('claimBreak',false));
    $('pomo-enable-alarms').addEventListener('click',unlockAlarms);
    $('pomo-settings').addEventListener('change',saveSettings);
    // This toggle lives with the visible Spotify player, outside Settings.
    $('pomo-music').addEventListener('change',saveSettings);
    $('pomo-open-stats').addEventListener('click',()=>stats(true));
    $('pomo-close-stats').addEventListener('click',()=>stats(false));
    $('pomo-stats-panel').addEventListener('click',e=>{
      if(e.target===$('pomo-stats-panel'))stats(false);
    });
    doc.addEventListener('keydown',e=>{if(e.key==='Escape'&&statsOpen)stats(false)});
    doc.addEventListener('visibilitychange',()=>{if(!doc.hidden){tick();acquireWakeLock();}});
    win.addEventListener('board-auth-ready',connect);
    connect();
    win.setInterval(tick,1000);
    if('serviceWorker' in navigator&&win.location.protocol==='https:')
      navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',boot);
  else boot();
}(window,document));
