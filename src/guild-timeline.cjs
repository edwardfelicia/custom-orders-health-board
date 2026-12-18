/* Independent read-only Ren Faire'd production timeline source.
 * Never joins Google Sheet products to ClickUp task IDs or writes to the Sheet.
 * GitHub Actions accesses the explicitly configured private Sheet through the
 * existing Firebase service-account identity with the Sheets readonly scope.
 * Only normalized fields enter the protected Firestore dashboard snapshot.
 */
'use strict';
const crypto=require('node:crypto');
const TITLE="Ren Faire'd production timeline";
// The dashboard uses the PRESENTATION tab, not the editable calculation tab.
const TAB='Client View';
const GID=1253493922;
const LEGACY_GID=1123785545;
const MONTHS={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
function date(value){
  const s=String(value??'').trim();
  // Client View's helper cells can be rendered as unformatted Sheets serials
  // even when the visible "Expected on the boat" column is a readable date.
  if(/^\d{5}$/.test(s)){
    const serial=Number(s);
    if(serial<20000||serial>70000)return '';
    return new Date(Date.UTC(1899,11,30)+serial*86400000).toISOString().slice(0,10);
  }
  const iso=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  const short=/^(\d{1,2})[- ]([A-Za-z]{3})[- ](\d{2}|\d{4})$/.exec(s);
  const slash=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  let y,m,d;
  if(iso){y=+iso[1];m=+iso[2];d=+iso[3];}
  else if(short){d=+short[1];m=MONTHS[short[2].toLowerCase()];y=+short[3];if(y<100)y+=2000;}
  else if(slash){m=+slash[1];d=+slash[2];y=+slash[3];}
  else return '';
  if(!m||y<1900||y>2100)return '';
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
// Legacy Timeline parser retained for regression tests only; production sync
// MUST NOT use it or silently fall back to its results.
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
    sheet_url:'https://docs.google.com/spreadsheets/d/'+sheetId+'/edit?gid='+LEGACY_GID+'#gid='+LEGACY_GID,
    read_at:stamp,parameters,items:rows,
    counts:{products:rows.length,at_risk:rows.filter(x=>x.health==='AT RISK'||x.health==='DELAYED'||x.health==='CRITICAL').length,
      on_track:rows.filter(x=>x.health==='ON TRACK').length,
      unscored:rows.filter(x=>x.health==='UNSCORED').length}
  };
}
// Client View is authoritative for the Guild production presentation.
// Read all six visible product columns, and only the hidden helper dates in
// that SAME tab to power the optional stage visualization. Never join it to
// Timeline-tab calculations or claim a plan is a confirmed factory milestone.
function parseClientView(values,stamp,sheetId){
  if(!Array.isArray(values))throw Error('Invalid Client View values');
  const required=['Product','Where it is now','Expected on the boat',
    'Days to spare','Status','Next step'];
  const headerAt=values.findIndex(row=>Array.isArray(row)&&
    required.every((v,i)=>String(row[i]??'').trim()===v));
  if(headerAt<0)throw Error('Client View headers not found');
  const header=values[headerAt].map(v=>String(v??'').trim());
  const idx=name=>header.indexOf(name);
  const value=(row,key)=>idx(key)<0?'':row[idx(key)]??'';
  const rows=[];
  const valid=new Set(['ON TRACK','WATCH','AT RISK','LATE','NOT ON THE BOAT']);
  for(let n=headerAt+1;n<Math.min(values.length,headerAt+121);n++){
    const row=Array.isArray(values[n])?values[n]:[];
    const name=text(row[0],120);
    if(!name||name.toLowerCase().startsWith('total '))continue;
    const current=text(row[1],100);
    const boat=text(row[2],45);
    const statusLabel=text(row[4],55);
    const notes=text(row[5],650);
    // Omit legends/footnotes, which have text only in the Product column.
    if(!current&&!boat&&!statusLabel&&!notes)continue;
    const rawHealth=statusLabel.toUpperCase();
    const scope=text(value(row,'type'),20).toLowerCase();
    const factory=scope==='factory';
    rows.push({
      source_row:n+1,product:name,scope:scope||'unknown',
      status:current||'Not provided',
      sheet_status:statusLabel||'Not provided',
      health:valid.has(rawHealth)?rawHealth:'UNSCORED',
      on_boat:date(boat),buffer_to_boat_days:integer(row[3]),
      notes,
      // No production quantity appears in the Client View presentation.
      // These are all from the Client View's own helper columns, never Timeline.
      start:factory?date(value(row,'live start')):'',
      mold_end:factory?date(value(row,'mold end')):'',
      sample_end:factory?date(value(row,'sample end')):'',
      production_end:factory?date(value(row,'prod end')):'',
      arrival:factory?date(value(row,'arrival')):'',
      done_from:factory?date(value(row,'done from')):''
    });
  }
  if(!rows.length)throw Error('No Client View product rows found');
  // Client View AY1:AY3 supplies CNY dates and boat deadline; don't reuse
  // differently calculated dates from the internal Timeline tab.
  const meta=row=>Array.isArray(values[row])?values[row][50]:undefined;
  const deadline=date(meta(2));
  if(!deadline)throw Error('Client View boat deadline unavailable');
  const dates=(keys)=>rows.flatMap(row=>keys.map(key=>row[key]).filter(Boolean));
  const starts=dates(['done_from','start']).sort();
  const arrivals=dates(['arrival']).sort();
  const ends=dates(['arrival','on_boat']).sort();
  const chartEnd=ends.length?
    new Date(Date.parse(ends[ends.length-1]+'T00:00:00Z')+14*86400000).toISOString().slice(0,10):
    '';
  const parameters={
    project_start:starts[0]||'',chart_end:chartEnd,
    latest_arrival:arrivals.at(-1)||'',
    boat_deadline:deadline,
    cny_start:date(meta(0)),cny_end:date(meta(1))
  };
  const counts={
    products:rows.length,
    on_track:rows.filter(x=>x.health==='ON TRACK').length,
    watch:rows.filter(x=>x.health==='WATCH').length,
    at_risk:rows.filter(x=>x.health==='AT RISK').length,
    late:rows.filter(x=>x.health==='LATE').length,
    not_on_boat:rows.filter(x=>x.health==='NOT ON THE BOAT').length,
    unscored:rows.filter(x=>x.health==='UNSCORED').length
  };
  return {
    status:'ok',source:'google-sheet',source_tab:TAB,label:TITLE+' · Client View',
    sheet_url:'https://docs.google.com/spreadsheets/d/'+sheetId+'/edit?gid='+GID+'#gid='+GID,
    read_at:stamp,source_updated:text(values[1]?.[0],180),
    parameters,items:rows,counts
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
  // Only Client View is queried. A1:AY120 includes the visible A:F
  // product columns and the optional helpers used for its own Gantt bars.
  // Formatted values preserve the presentation tab's formulas and labels.
  const range=encodeURIComponent("'"+TAB+"'!A1:AY120");
  const response=await fetcher('https://sheets.googleapis.com/v4/spreadsheets/'+
    sheetId+'/values/'+range+'?valueRenderOption=FORMATTED_VALUE',{
    headers:{Authorization:'Bearer '+token.access_token},
    signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Sheet read failed ('+response.status+')');
  const body=await response.json();
  return parseClientView(body.values,stamp,sheetId);
}
function unavailable(previous,reason){
  // Preserve last good data, but never present it as a fresh source.
  if(previous?.source_tab===TAB&&Array.isArray(previous.items)&&
     previous.items.length&&previous.read_at)
    return {...previous,status:'stale',warning:reason};
  return {status:'unavailable',label:TITLE,items:[],warning:reason};
}
module.exports={TITLE,TAB,GID,date,parseTimeline,parseClientView,requestTimeline,unavailable};
