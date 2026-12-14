const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../public/pomodoro-app.js'),'utf8');
function alarmFunction(){
  const begin=app.indexOf('  function alarm(eventType){');
  const end=app.indexOf('\n  async function acquireWakeLock()',begin);
  assert(begin>=0&&end>begin,'Cannot isolate alarm()');
  const source=app.slice(begin,end);
  const events=[],oscillators=[],patterns=[];
  const audio={state:'running',currentTime:100,destination:{},
    createOscillator(){
      const item={type:'',frequency:{value:0},start(t){this.started=t;},stop(t){this.stopped=t;},connect(){}};
      oscillators.push(item);return item;
    },
    createGain(){return{gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}};}
  };
  const ctx={prefs:{alarmEnabled:true},audio,navigator:{vibrate:p=>patterns.push(p)},notify:(...v)=>events.push(v)};
  return {...new Function(...Object.keys(ctx),source+'\nreturn {alarm,audio};')(...Object.values(ctx)),oscillators,patterns,events};
}
test('Pomodoro focus and rest alarms each last at least 3 seconds',()=>{
  for(const type of ['focusDone','breakDone']){
    const x=alarmFunction();x.alarm(type);
    assert.equal(x.oscillators.length,10);
    const starts=x.oscillators.map(o=>o.started);
    assert(starts.every((v,i)=>i===0||v>starts[i-1]));
    const last=Math.max(...x.oscillators.map(o=>o.stopped));
    assert(last-starts[0]>=3,'Audible span must be at least 3 seconds');
    assert.equal(x.patterns.length,1);
    assert(x.patterns[0].reduce((a,b)=>a+b,0)>=3000,'Vibration must span at least 3 seconds');
    assert.equal(x.events.length,1,'Original notification remains');
  }
});
