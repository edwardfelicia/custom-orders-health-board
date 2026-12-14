/* Pure, timestamp-based Pomodoro state machine. No audio, Firebase, or DOM.
 * Cloud transactions use this module so simultaneous tabs cannot double-count.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFPomodoroCore=api;
}(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const PLAYLIST='spotify:playlist:0YRfcl7sUF4jac029S677K';
  const DEFAULTS=Object.freeze({focusMinutes:25,shortBreakMinutes:5,longBreakMinutes:15,
    longEvery:4,spotifyEnabled:true,alarmEnabled:true,autoBreak:true,
    playlistUri:PLAYLIST,corner:'bottom-right',screenAwake:true});
  const phases=['idle','focus','shortBreak','longBreak','paused','ready','breakReady'];
  function number(value,def,min,max){const n=Number(value);return Number.isFinite(n)?
    Math.max(min,Math.min(max,Math.round(n))):def;}
  function settings(input){
    const s={...DEFAULTS,...(input||{})};
    return{
      focusMinutes:number(s.focusMinutes,25,1,180),
      shortBreakMinutes:number(s.shortBreakMinutes,5,1,60),
      longBreakMinutes:number(s.longBreakMinutes,15,1,120),
      longEvery:number(s.longEvery,4,1,12),
      spotifyEnabled:!!s.spotifyEnabled,alarmEnabled:!!s.alarmEnabled,
      autoBreak:!!s.autoBreak,
      playlistUri:PLAYLIST,
      corner:['bottom-right','bottom-left','top-right','top-left'].includes(s.corner)?s.corner:'bottom-right',
      screenAwake:!!s.screenAwake
    };
  }
  function idle(){return{phase:'idle',sessionId:'',startedAt:0,endsAt:0,durationMs:0,
    remainingMs:0,pausedFrom:'',cycle:0,focusOwnerId:'',alarmDeviceId:'',
    eventId:'',eventType:'',eventAt:0};}
  function validState(s){return s&&phases.includes(s.phase)?{...idle(),...s}:idle();}
  function manilaDay(ms){
    const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Manila',year:'numeric',
      month:'2-digit',day:'2-digit'}).formatToParts(new Date(ms));
    const get=k=>parts.find(p=>p.type===k).value;
    return get('year')+'-'+get('month')+'-'+get('day');
  }
  // Reporting uses the user's workday in US Eastern Time, not device time
  // or the legacy dateManila session tag. Historical records keep their
  // original data; each completed timestamp is interpreted in New York time.
  const ET_ZONE='America/New_York';
  const etFormat=new Intl.DateTimeFormat('en-US',{timeZone:ET_ZONE,
    year:'numeric',month:'2-digit',day:'2-digit'});
  function easternDay(ms){
    if(!Number.isFinite(ms)||ms<0)return '';
    const parts=etFormat.formatToParts(new Date(ms));
    const get=part=>parts.find(x=>x.type===part)?.value||'';
    return get('year')+'-'+get('month')+'-'+get('day');
  }
  // Move through calendar dates, not 24-hour wall-clock offsets. Spring and
  // fall DST changes can produce a 23- or 25-hour Eastern day.
  function priorCalendarDay(day,offset){
    const at=Date.parse(day+'T12:00:00Z');
    return new Date(at-offset*86400000).toISOString().slice(0,10);
  }
  function dailyStatistics(records,now=Date.now()){
    const today=easternDay(now),days=[],counts=new Map(),seen=new Set();
    for(let offset=6;offset>=0;offset--){
      const day=priorCalendarDay(today,offset);
      const slot={day,count:0};days.push(slot);counts.set(day,slot);
    }
    const summary={day:today,focusCount:0,focusMinutes:0,shortBreaks:0,
      longBreaks:0,days};
    let seconds=0;
    for(const record of Array.isArray(records)?records:[]){
      if(!record||!['focus','shortBreak','longBreak'].includes(record.kind))continue;
      // sessionId is required for a verifiable completion and cross-device
      // deduplication. The existing cloud transaction guarantees this field.
      const sessionId=String(record.sessionId||'');
      const endedAt=Number(record.endedAt);
      if(!sessionId||!Number.isFinite(endedAt)||endedAt<=0||endedAt>now||
          seen.has(sessionId))continue;
      const day=easternDay(endedAt),slot=counts.get(day);
      if(!slot)continue;
      seen.add(sessionId);
      if(record.kind==='focus'){
        slot.count++;
        if(day===today){
          summary.focusCount++;
          const duration=Number(record.durationSec);
          if(Number.isFinite(duration)&&duration>0)
            seconds+=Math.min(duration,180*60);
        }
      }else if(day===today&&record.kind==='shortBreak')summary.shortBreaks++;
      else if(day===today&&record.kind==='longBreak')summary.longBreaks++;
    }
    summary.focusMinutes=Math.round(seconds/60);
    return summary;
  }
  function remaining(state,now=Date.now()){
    const s=validState(state);
    if(s.phase==='paused')return Math.max(0,Number(s.remainingMs)||0);
    if(['focus','shortBreak','longBreak'].includes(s.phase))
      return Math.max(0,(Number(s.endsAt)||0)-now);
    return 0;
  }
  function transition(current,command,now,opts={}){
    const s=validState(current),cfg=settings(opts.settings),device=String(opts.deviceId||'').slice(0,100),
      id=String(opts.nextId||'').slice(0,100);
    if(!Number.isFinite(now)||now<0)return null;
    let next=null,record=null;
    const modify=changes=>({...s,...changes});
    if(command==='start'&&['idle','ready'].includes(s.phase)&&id){
      const durationMs=cfg.focusMinutes*60000;
      next=modify({phase:'focus',sessionId:id,startedAt:now,endsAt:now+durationMs,
        durationMs,remainingMs:0,pausedFrom:'',focusOwnerId:device,alarmDeviceId:device,
        eventId:'',eventType:'',eventAt:0});
    }else if(command==='pause'&&['focus','shortBreak','longBreak'].includes(s.phase)){
      next=modify({phase:'paused',pausedFrom:s.phase,remainingMs:remaining(s,now),endsAt:0});
    }else if(command==='resume'&&s.phase==='paused'){
      next=modify({phase:s.pausedFrom||'focus',startedAt:now-(s.durationMs-s.remainingMs),
        endsAt:now+s.remainingMs,remainingMs:0,pausedFrom:''});
    }else if(command==='stop'&&s.phase!=='idle'){
      next=modify({...idle(),phase:'idle',eventId:'',eventType:'',eventAt:0});
    }else if(command==='skipBreak'&&['shortBreak','longBreak','breakReady'].includes(s.phase)){
      next=modify({phase:'ready',sessionId:'',startedAt:0,endsAt:0,durationMs:0,
        remainingMs:0,pausedFrom:'',eventId:'',eventType:'',eventAt:0});
    }else if(command==='startBreak'&&s.phase==='breakReady'&&id){
      const long=Number(s.cycle)===0&&Number(s.lastBreakWasLong)===1;
      const durationMs=(long?cfg.longBreakMinutes:cfg.shortBreakMinutes)*60000;
      next=modify({phase:long?'longBreak':'shortBreak',sessionId:id,startedAt:now,
        endsAt:now+durationMs,durationMs,remainingMs:0,pausedFrom:''});
    }else if(command==='claimBreak'&&['shortBreak','longBreak','breakReady','paused'].includes(s.phase)&&device){
      next=modify({alarmDeviceId:device});
    }else if(command==='advance'&&['focus','shortBreak','longBreak'].includes(s.phase)
      &&s.endsAt>0&&now>=s.endsAt){
      const end=s.endsAt;
      record={sessionId:s.sessionId,kind:s.phase==='focus'?'focus':s.phase,
        durationSec:Math.max(1,Math.round(s.durationMs/1000)),
        startedAt:Number(s.startedAt)||end-s.durationMs,
        endedAt:end,dateManila:manilaDay(end)};
      if(s.phase==='focus'){
        const cycle=Number(s.cycle||0)+1,long=cycle>=cfg.longEvery;
        if(cfg.autoBreak){
          const durationMs=(long?cfg.longBreakMinutes:cfg.shortBreakMinutes)*60000;
          next=modify({phase:long?'longBreak':'shortBreak',sessionId:id,
            startedAt:end,endsAt:end+durationMs,durationMs,remainingMs:0,pausedFrom:'',
            cycle:long?0:cycle,lastBreakWasLong:long?1:0,
            eventId:s.sessionId+':focus',eventType:'focusDone',eventAt:end});
        }else{
          next=modify({phase:'breakReady',sessionId:'',startedAt:0,endsAt:0,
            durationMs:0,remainingMs:0,pausedFrom:'',cycle:long?0:cycle,
            lastBreakWasLong:long?1:0,eventId:s.sessionId+':focus',eventType:'focusDone',eventAt:end});
        }
      }else{
        next=modify({phase:'ready',sessionId:'',startedAt:0,endsAt:0,durationMs:0,
          remainingMs:0,pausedFrom:'',eventId:s.sessionId+':break',
          eventType:'breakDone',eventAt:end});
      }
    }
    return next?{state:next,record}:null;
  }
  return{PLAYLIST,DEFAULTS,settings,idle,remaining,manilaDay,easternDay,
    dailyStatistics,transition,validState};
}));
