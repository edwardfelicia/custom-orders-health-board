/* Narrow review metadata derived from already-fetched task records.
 * Never persist descriptions, names, links or verbatim source text.
 * Do not infer deadlines or ownership from arbitrary text or task titles. */
'use strict';
const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const datePattern='(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\s+(\\d{1,2})';
function day(month,d,y){
 const m=months.indexOf(month.slice(0,3));if(m<0)return '';
 const n=Number(d),yr=Number(y);
 if(!Number.isInteger(n)||!Number.isInteger(yr)||yr<2000||yr>2100)return '';
 const v=new Date(Date.UTC(yr,m,n));
 return v.getUTCFullYear()===yr&&v.getUTCMonth()===m&&v.getUTCDate()===n?v.toISOString().slice(0,10):'';
}
function description(task){
 return String(task?.markdown_description||task?.description||'').slice(0,12000)
  .replace(/\r\n/g,'\n').replace(/\*\*/g,'').replace(/__/g,'');
}
function ownerMatches(recorded,waiting){
 const a=String(recorded||'').trim().toLowerCase(),b=String(waiting||'').trim().toLowerCase();
 return !!b&&!/^(nobody|none|unknown|unassigned|n\/a|not set|customer|supplier|factory|vendor|other)$/.test(b)&&
  (a===b||(a.startsWith(b+' (')&&a.endsWith(')')));
}
function sourceReview(task,kind,normalized={}){
 const note=description(task);
 if(kind==='adhoc'){
  // Exact intake convention: suggested internal review target, not proof
  // of a missed supplier commitment or a completed PO.
  const target=/^Created as an Adhoc Tasks intake item for [A-Za-z0-9 ._-]{1,40} to review and address individually\. Due date is an internal suggested review target unless stated otherwise in the meeting\.\s*$/m;
  if(!target.test(note))return null;
  const specialist=/^Source:\s*Fathom,\s*Monthly Inventory Review,\s*[A-Za-z]+\s+\d{1,2},\s*\d{4}\s*$/m.test(note);
  return {kind:'suggested-review',specialist:specialist?'inventory':'',review_on:normalized.due_date||''};
 }
 if(kind!=='custom'||!ownerMatches(normalized.waiting_on,normalized.waiting_on))return null;
 // Only an explicit current status block, not old history or a date guess.
 const statuses=[...note.slice(0,3000).matchAll(new RegExp('^(?:[* -]+)?Status '+datePattern+',\\s*(\\d{4}):([^\\n]{1,2400})$','gm'))];
 if(statuses.length!==1)return null;
 const status=statuses[0],statusDay=day(status[1],status[2],status[3]),block=status[4];
 const owner=String(normalized.waiting_on).trim().replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,'\\$&');
 const requests=[...block.matchAll(new RegExp('\\b([A-Za-z][A-Za-z0-9]{0,15}) asked '+owner+' '+datePattern+' \\(assigned\\)','g'))];
 const reviews=[...block.matchAll(new RegExp('\\b([A-Za-z][A-Za-z0-9]{0,15}) next review:\\s*'+datePattern+',\\s*(\\d{4})\\b','g'))];
 if(requests.length!==1||reviews.length!==1||requests[0][1]!==reviews[0][1])return null;
 const contact=day(requests[0][2],requests[0][3],status[3]),review=day(reviews[0][2],reviews[0][3],reviews[0][4]);
 const updated=String(normalized.date_updated||normalized.updated_at||'').slice(0,10);
 if(!contact||contact!==statusDay||updated!==contact||!review||review<=contact||
    (normalized.next_review_on&&normalized.next_review_on!==review)||
    (normalized.due_date&&normalized.due_date!==review)||
    (normalized.next_review_on||normalized.due_date)!==review)return null;
 // The client also requires independent, current private register proof.
 return {kind:'assigned-checkback',contact_on:contact,review_on:review};
}
module.exports={sourceReview,ownerMatches};
