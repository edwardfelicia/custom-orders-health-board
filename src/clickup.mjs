const API='https://api.clickup.com/api/v2';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function fetchClickUp(listId, token) {
  if(!token) throw new Error('CLICKUP_TOKEN is missing in GitHub Actions secrets.');
  let calls=0;
  async function read(path) {
    if(!/^\/list\/[0-9]+\/(task|field)/.test(path)) throw new Error('Unexpected ClickUp GET path');
    for(let attempt=0; attempt<4; attempt++){
      const res=await fetch(API+path,{method:'GET',headers:{Authorization:token,Accept:'application/json'}});
      calls++;
      if(res.status===429 || res.status>=500){
        if(attempt===3) break;
        const reset=Number(res.headers.get('x-ratelimit-reset'));
        const delay=reset>1000000000?Math.max(1000,reset*1000-Date.now()):1000*Math.pow(2,attempt);
        await wait(Math.min(20000,delay));continue;
      }
      if(!res.ok) throw new Error('ClickUp GET failed with HTTP '+res.status);
      try{return await res.json();}catch(e){throw new Error('Invalid ClickUp JSON');}
    }
    throw new Error('ClickUp rate limited or unavailable');
  }
  const fieldsResponse=await read('/list/'+listId+'/field');
  if(!Array.isArray(fieldsResponse.fields)) throw new Error('Invalid ClickUp fields payload');
  const definitions=Object.fromEntries(fieldsResponse.fields.map(f=>[String(f.id),f]));
  const tasks=[],ids=new Set();
  for(let page=0;page<100;page++){
    const response=await read('/list/'+listId+'/task?include_closed=true&subtasks=true&page='+page);
    if(!Array.isArray(response.tasks)) throw new Error('Invalid ClickUp tasks payload');
    for(const task of response.tasks)if(!ids.has(String(task.id))){tasks.push(task);ids.add(String(task.id));}
    if(response.tasks.length<100) return {definitions,tasks,calls};
  }
  throw new Error('Stopped after 100 pages; verify ClickUp list size');
}
