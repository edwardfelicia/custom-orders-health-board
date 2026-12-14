/* Independent read-only Ren Faire'd production timeline source.
 * Never joins Google Sheet products to ClickUp task IDs or writes to the Sheet.
 * GitHub Actions accesses the explicitly configured private Sheet through the
 * existing Firebase service-account identity with the Sheets readonly scope.
 * Only normalized fields enter the protected Firestore dashboard snapshot.
 */
'use strict';
const crypto=require('node:crypto');
const TITLE="Ren Faire'd production timeline";
const TAB='Timeline';
const GID=1123785545;
const MONTHS={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
function date(value){
  const s=String(value??'').trim();
  const iso=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  const short=/^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/.exec(s);
  let y,m,d;
  if(iso){y=+iso[1];m=+iso[2];d=+iso[3];}
  else if(short){d=+short[1];m=MONTHS[short[2].toLowerCase()];y=+short[3];if(y<100)y+=2000;}
  else return '';
  const a=new Date(Date.UTC(y,m-1,d));
  return a.getUTCFullYear()===y&&a.getUTCMonth()===m-1&&a.getUTCDate()===d?
    y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0'):'';
}
function text(value,max=600){return String(value??'').replace(/[\u0000-\u001F]/g,' ').trim().slice(0,max);}
function integer(value){
  if(value===null||value===undefined||String(value).trim()==='')return null;
  const n=Number(String(value).replace(/,/g,''));
  return Number.isFinite(n)?Math.round(n):null;
}
function parseTimeline(values,stamp,sheetId){
  if(!Array.isArray(values))throw Error('Invalid sheet values');
  const headerAt=values.findIndex(r=>Array.isArray(r)&&
    String(r[0]||'').trim()==='Product'&&r.includes('On boat')&&r.includes('Health'));
  if(headerAt<0)throw Error('Timeline header not found');
  const header=values[headerAt].map(s=>String(s||'').trim());
  const idx=key=>header.indexOf(key);
  const value=(row,key)=>idx(key)<0?'':row[idx(key)]??'';
  const parameters={};
  const config={
    'Project Start (default)':'project_start',
    'Boat Deadline (on boat by)':'boat_deadline',
    'Fulfillment Target':'fulfillment_target',
    'CNY Start (factory closed)':'cny_start',
    'CNY End':'cny_end'
  };
  for(const row of values.slice(0,headerAt)){
    const key=config[String(row[0]||'').trim()];
    if(key)parameters[key]=date(row[1]);
    if(String(row[0]||'').trim()==='Default Ship Days (sea)')
      parameters.default_ship_days=integer(row[1]);
  }
  if(!parameters.boat_deadline||!parameters.fulfillment_target)
    throw Error('Required timeline deadlines missing');
  const rows=[];
  for(let n=headerAt+1;n<Math.min(values.length,headerAt+101);n++){
    const row=values[n]||[],name=text(value(row,'Product'),100);
    if(!name||name.toLowerCase().startsWith('total '))continue;
    const rawHealth=text(value(row,'Health'),24).toUpperCase();
    if(!['ON TRACK','AT RISK','DELAYED','CRITICAL',''].includes(rawHealth))continue;
    rows.push({
      source_row:n+1,product:name,
      needs_mold:text(value(row,'Mold?'),8),
      quantity:integer(value(row,'Quantity')),
      units_per_day:integer(value(row,'Units/Day')),
      mold_days:integer(value(row,'Mold days')),
      sample_days:integer(value(row,'Sample days')),
      production_days:integer(value(row,'Prod days')),
      pack_days:integer(value(row,'Pack days')),
      shipping_days:integer(value(row,'Ship days')),
      start:date(value(row,'Start')),
      mold_end:date(value(row,'Mold end')),
      sample_end:date(value(row,'Sample end')),
      production_end:date(value(row,'Prod end')),
      on_boat:date(value(row,'On boat')),
      arrival:date(value(row,'Arrival')),
      must_start_by:date(value(row,'Must start by')),
      buffer_to_boat_days:integer(value(row,'Buffer to boat (d)')),
      cny_delay_days:integer(value(row,'CNY delay (d)')),
      status:text(value(row,'Status'),60),
      health:rawHealth||'UNSCORED',
      notes:text(value(row,'Notes'),650)
    });
  }
  if(!rows.length)throw Error('No timeline product rows found');
  return {
    status:'ok',source:'google-sheet',label:TITLE,
    sheet_url:'https://docs.google.com/spreadsheets/d/'+sheetId+'/edit?gid='+GID+'#gid='+GID,
    read_at:stamp,parameters,items:rows,
    counts:{products:rows.length,at_risk:rows.filter(x=>x.health==='AT RISK'||x.health==='DELAYED'||x.health==='CRITICAL').length,
      on_track:rows.filter(x=>x.health==='ON TRACK').length,
      unscored:rows.filter(x=>x.health==='UNSCORED').length}
  };
}
function toBase64Url(x){return Buffer.from(JSON.stringify(x)).toString('base64url');}
async function requestTimeline(sheetId,credentials,stamp,fetcher=globalThis.fetch){
  if(!/^[A-Za-z0-9_-]{20,80}$/.test(sheetId||''))throw Error('Invalid Sheet ID');
  if(!credentials?.client_email||!credentials?.private_key)throw Error('Service account missing');
  if(typeof fetcher!=='function')throw Error('Fetch unavailable');
  const now=Math.floor(Date.now()/1000);
  const assertion=toBase64Url({alg:'RS256',typ:'JWT'})+'.'+toBase64Url({
    iss:credentials.client_email,scope:'https://www.googleapis.com/auth/spreadsheets.readonly',
    aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+300});
  const signature=crypto.sign('RSA-SHA256',Buffer.from(assertion),credentials.private_key).toString('base64url');
  const tokenResponse=await fetcher('https://oauth2.googleapis.com/token',{
    method:'POST',signal:AbortSignal.timeout(12000),
    headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion:assertion+'.'+signature}).toString()});
  if(!tokenResponse.ok)throw Error('Sheet auth failed ('+tokenResponse.status+')');
  const token=await tokenResponse.json();
  if(!token?.access_token)throw Error('Sheet auth unavailable');
  // A1:V120 includes the source parameters, header and planned products.
  // Use formatted values to preserve Sheets formulas and displayed dates.
  const range=encodeURIComponent("'"+TAB+"'!A1:V120");
  const response=await fetcher('https://sheets.googleapis.com/v4/spreadsheets/'+
    sheetId+'/values/'+range+'?valueRenderOption=FORMATTED_VALUE',{
    headers:{Authorization:'Bearer '+token.access_token},
    signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Sheet read failed ('+response.status+')');
  const body=await response.json();
  return parseTimeline(body.values,stamp,sheetId);
}
function unavailable(previous,reason){
  // Preserve last good data, but never present it as a fresh source.
  if(previous&&Array.isArray(previous.items)&&previous.items.length&&previous.read_at)
    return {...previous,status:'stale',warning:reason};
  return {status:'unavailable',label:TITLE,items:[],warning:reason};
}
module.exports={TITLE,TAB,GID,date,parseTimeline,requestTimeline,unavailable};
