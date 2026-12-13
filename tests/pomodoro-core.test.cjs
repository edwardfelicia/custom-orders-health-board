const test=require('node:test'),assert=require('node:assert/strict');
const p=require('../public/pomodoro-core.js');
const opts={settings:p.DEFAULTS,deviceId:'pc',nextId:'session-a'};
test('25 minute timestamp clock is independent of setInterval drift',()=>{
 const x=p.transition(null,'start',100000,opts).state;
 assert.equal(x.phase,'focus');assert.equal(x.endsAt,100000+25*60000);
 assert.equal(p.remaining(x,100000+10*60000),15*60000);
 assert.equal(p.transition(x,'advance',x.endsAt-1,opts),null);
});
test('Focus ends exactly once and creates a five-minute rest starting at scheduled end',()=>{
 const start=p.transition(null,'start',100000,opts).state;
 const result=p.transition(start,'advance',start.endsAt+30000,{...opts,nextId:'break-1'});
 assert.equal(result.record.kind,'focus');assert.equal(result.record.sessionId,'session-a');
 assert.equal(result.state.phase,'shortBreak');
 assert.equal(result.state.endsAt-start.endsAt,5*60000);
 assert.equal(p.transition(result.state,'advance',start.endsAt,opts),null);
});
test('Every fourth focus produces long break and resets cycle',()=>{
 const a=p.transition({...p.idle(),phase:'ready',cycle:3},'start',100000,opts).state;
 const b=p.transition(a,'advance',a.endsAt,{...opts,nextId:'break-long'});
 assert.equal(b.state.phase,'longBreak');assert.equal(b.state.cycle,0);
 assert.equal(b.state.endsAt-a.endsAt,15*60000);
 const c=p.transition(b.state,'advance',b.state.endsAt,{...opts,nextId:'other'});
 assert.equal(c.state.phase,'ready');assert.equal(c.record.kind,'longBreak');
});
test('Pause and resume are deterministic and not counted as completion',()=>{
 const s=p.transition(null,'start',0,opts).state;
 const paused=p.transition(s,'pause',300000,opts).state;
 assert.equal(paused.phase,'paused');assert.equal(p.remaining(paused,999999),20*60000);
 assert.equal(p.transition(paused,'advance',999999,opts),null);
 const again=p.transition(paused,'resume',999999,opts).state;
 assert.equal(again.endsAt,999999+20*60000);
});
test('Break alarm ownership can move to phone without changing times',()=>{
 const s={...p.idle(),phase:'shortBreak',sessionId:'b',endsAt:999999,alarmDeviceId:'desktop'};
 const x=p.transition(s,'claimBreak',100,{deviceId:'phone',nextId:'ignored'});
 assert.equal(x.state.alarmDeviceId,'phone');
 assert.equal(x.state.endsAt,s.endsAt);assert.equal(x.record,null);
});
test('Stop and skip do not create completed-session records',()=>{
 const s=p.transition(null,'start',1000,opts).state;
 const x=p.transition(s,'stop',2000,opts);
 assert.equal(x.state.phase,'idle');assert.equal(x.record,null);
 const b={...p.idle(),phase:'shortBreak',endsAt:2000};
 assert.equal(p.transition(b,'skipBreak',1500,opts).state.phase,'ready');
});
test('Settings sanitize minutes, long-break cadence, and playlist identifier',()=>{
 const cfg=p.settings({focusMinutes:999,longEvery:0,playlistUri:'spotify:playlist:evil',
 corner:'unknown'});
 assert.equal(cfg.focusMinutes,180);assert.equal(cfg.longEvery,1);
 assert.equal(cfg.corner,'bottom-right');assert.equal(cfg.playlistUri,p.PLAYLIST);
});
test('Manila reporting date handles UTC midnight boundaries',()=>{
 assert.equal(p.manilaDay(Date.parse('2026-12-13T23:00:00Z')),'2026-12-14');
});
