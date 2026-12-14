const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../public/pomodoro-app.js'),'utf8');
function isolate(name,nextName,deps){
 const start=source.indexOf('  function '+name+'(');
 const end=source.indexOf('\n  function '+nextName+'(',start+8);
 assert(start>=0&&end>start,'Functions not found: '+name+' > '+nextName);
 const script=source.slice(start,end);
 return new Function(...Object.keys(deps),script+'\nreturn '+name+';')(...Object.values(deps));
}
const t=Date.parse('2026-12-14T13:00:00.000Z');
function policy(overrides={}){
 const args={prefs:{spotifyEnabled:true},device:'same-browser',spotifyStarted:false,
  spotifyPendingPlay:false,restoredSpotifySession:'',...overrides};
 return isolate('shouldResumeFocusMusicAfterRefresh','handleFocus',args);
}
const active={phase:'focus',focusOwnerId:'same-browser',sessionId:'focus-session',
 endsAt:t+200000};
test('Refresh resumes only an ongoing session owned by this browser',()=>{
 const can=policy();
 assert.equal(can(active,false,t),true);
 assert.equal(can({...active,focusOwnerId:'different-phone'},false,t),false);
 assert.equal(can({...active,phase:'paused'},false,t),false);
 assert.equal(can({...active,phase:'shortBreak'},false,t),false);
 assert.equal(can({...active,phase:'idle'},false,t),false);
 assert.equal(can({...active,endsAt:t},false,t),false);
 assert.equal(can({...active,sessionId:''},false,t),false);
});
test('Spotify refresh is never triggered by cached snapshot, disabled music, or duplicate events',()=>{
 assert.equal(policy()(active,true,t),false);
 assert.equal(policy({prefs:{spotifyEnabled:false}})(active,false,t),false);
 assert.equal(policy({spotifyPendingPlay:true})(active,false,t),false);
 assert.equal(policy({spotifyStarted:true})(active,false,t),false);
 assert.equal(policy({restoredSpotifySession:'focus-session'})(active,false,t),false);
});
test('Focus handler restores verified music without opening widget or changing cloud timer',()=>{
 const start=source.indexOf('  function handleFocus('),
   end=source.indexOf('\n  async function connect()',start);
 const handler=source.slice(start,end);
 assert.match(handler,/shouldResumeFocusMusicAfterRefresh\(focus,fromCache\)/);
 assert.match(handler,/restoredSpotifySession=focus\.sessionId;\s+playSpotify\(\)/);
 assert.doesNotMatch(handler,/show\(true\).*playSpotify/);
 assert.doesNotMatch(handler,/commandFocus\(|savePreferences\(/);
});
test('Spotify startup remains behind the persisted opt-in, not unconditional sound',()=>{
 const start=source.indexOf('  async function connect()'),
   end=source.indexOf('\n  async function tick()',start);
 const connect=source.slice(start,end);
 assert.match(connect,/if\(prefs\.spotifyEnabled\)setupSpotify\(\)/);
 assert.match(connect,/if\(kind==='prefs'\)/);
 assert.doesNotMatch(connect,/playSpotify\(\)/);
 assert.match(source,/frame\.loading='eager'/);
 assert.match(source,/if\(!prefs\.spotifyEnabled\)return;/);
});
