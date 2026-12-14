const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const read=path=>fs.readFileSync(require('node:path').join(root,path),'utf8');
const html=read('public/index.html'),app=read('public/pomodoro-app.js'),
  css=read('public/focus-companion.css'),sw=read('public/sw.js');
function pomodoroMarkup(){
 const start=html.indexOf('<aside id="pomo-widget"');
 const end=html.indexOf('<section id="pomo-stats-panel"',start);
 assert(start>=0&&end>start);
 return html.slice(start,end);
}
test('The compact Spotify player is visible in Pomodoro, not hidden inside Settings',()=>{
 const markup=pomodoroMarkup();
 const settings=markup.indexOf('<details id="pomo-settings"');
 const music=markup.indexOf('<section class="pomo-spotify-wrap"');
 assert(music>=0&&settings>music);
 assert(markup.indexOf('id="pomo-spotify-slot"')<settings);
 assert(markup.indexOf('id="pomo-music"')<settings);
 assert.equal((markup.match(/id="pomo-spotify-slot"/g)||[]).length,1);
 assert.equal((markup.match(/id="pomo-music"/g)||[]).length,1);
 assert.match(markup,/Start with focus/);
 assert.match(markup,/Spotify focus playlist/);
 assert.match(markup,/open\.spotify\.com\/playlist\/0YRfcl7sUF4jac029S677K/);
});
test('Timer actions, alarms, statistics are compact; long phone instructions remain under Settings',()=>{
 const markup=pomodoroMarkup(),settings=markup.indexOf('<details id="pomo-settings"');
 const quick=markup.indexOf('class="pomo-quick-actions"');
 assert(quick>=0&&quick<settings);
 for(const id of ['pomo-start','pomo-pause','pomo-resume','pomo-end','pomo-skip',
   'pomo-enable-alarms','pomo-open-stats','pomo-claim'])
   assert(markup.indexOf('id="'+id+'"')>=0,id);
 for(const id of ['pomo-focus-min','pomo-short-min','pomo-long-min','pomo-long-every',
   'pomo-corner','pomo-alarm','pomo-auto-break','pomo-wakelock','pomo-install'])
   assert(markup.indexOf('id="'+id+'"')>settings,id);
 assert(markup.indexOf('id="pomo-alert-status"')>settings);
 assert.match(markup,/details class="pomo-help-details"/);
 assert.match(markup,/Sound &amp; phone tips/);
 assert.equal((markup.match(/id="pomo-open-stats"/g)||[]).length,1);
 assert.equal((markup.match(/id="pomo-enable-alarms"/g)||[]).length,1);
});
test('Spotify is available in collapsed Focus, and refresh preloads opted-in music',()=>{
 const show=app.slice(app.indexOf('  function show(expanded){'),app.indexOf('  function phaseName(){'));
 const setup=app.slice(app.indexOf('  function setupSpotify(){'),app.indexOf('  function playSpotify(){'));
 assert.match(show,/if\(open\)setupSpotify\(\)/);
 const connect=app.slice(app.indexOf('  async function connect(){'),app.indexOf('  async function tick(){'));
 assert.match(connect,/prefs=core\.settings\(current\.prefs\);drawSettings\(\);draw\(\);\s+\/\/[^\n]*\n\s+\/\/[^\n]*\n\s+if\(prefs\.spotifyEnabled\)setupSpotify\(\)/);
 assert.match(connect,/if\(kind==='prefs'\)[\s\S]*if\(prefs\.spotifyEnabled\)setupSpotify\(\)/);
 assert.doesNotMatch(setup,/if\(!prefs\.spotifyEnabled/);
 assert.match(setup,/spotifyLoaded=true/);
 assert.match(setup,/spotify:|core\.PLAYLIST/);
 assert.match(setup,/open\.spotify\.com\/embed\/playlist/);
 assert.match(setup,/frame\.loading='eager'/);
 assert.doesNotMatch(setup,/pomo-alert-status/);
 assert.match(setup,/spotifyNote/);
});
test('Spotify auto-start switch is wired outside Settings to cloud settings',()=>{
 assert.match(app,/\$\('pomo-music'\)\.addEventListener\('change',saveSettings\)/);
 assert.match(app,/spotifyEnabled:\$\('pomo-music'\)\.checked/);
 assert.match(app,/await bridge\(\)\.savePreferences\(updated\)/);
 assert.match(app,/if\(!prefs\.spotifyEnabled\)return;/);
 assert.match(app,/spotifyController\.pause\(\)/);
 assert.doesNotMatch(app,/me\/player\/devices|transferPlayback|SpotifyConnect/);
});
test('Compact layout works on small screens and supports dark mode and PWA updates',()=>{
 assert.match(css,/\.pomo-meta\{/);
 assert.match(css,/\.pomo-quick-actions\{/);
 assert.match(css,/\.pomo-spotify-heading\{/);
 assert.match(css,/\.pomo-spotify-slot iframe\{/);
 assert.match(css,/html\[data-theme="dark"\] \.pomo-spotify-wrap/);
 assert.match(css,/@media\(max-width:365px\)/);
 assert.match(css,/\.pomo-install\[hidden\]\{display:none\}/);
 assert.match(sw,/nf-focus-shell-20261214-pomodoro-preload-resume/);
});
