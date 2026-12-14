/* Metadata-only action ownership and optional Next Review Date from ClickUp.
 * This module never extracts email addresses, comments, or task descriptions.
 * A due date is NOT automatically a next-review date.
 */
const core=require('./board-core.cjs');
function assignees_(task) {
  const found=new Set();
  return (Array.isArray(task&&task.assignees)?task.assignees:[]).reduce(function(out,a){
    const id=String(a&&a.id||'');
    if(!/^\d{1,30}$/.test(id)||found.has(id)||out.length>=12)return out;
    found.add(id);
    const raw=String(a.username||'').trim();
    const label=raw&&!raw.includes('@')?raw.slice(0,75):'ClickUp member '+id;
    out.push({id,name:label});
    return out;
  },[]);
}
function reviewField_(task,definitions) {
  const defs=Object.values(definitions||{});
  const name='Next Review Date';
  const def=defs.find(f=>String(f.name||'').trim().toLowerCase()===name.toLowerCase()&&f.type==='date');
  if(!def)return '';
  const field=(Array.isArray(task&&task.custom_fields)?task.custom_fields:[])
    .find(f=>String(f.id)===String(def.id));
  if(!field||field.value===null||field.value===undefined||field.value==='')return '';
  const raw=(field.value&&typeof field.value==='object')?field.value.value:field.value;
  return core.clickUpDateISO_(raw);
}
// Resolve the explicit per-list Waiting On dropdown. It is a different
// signal from ClickUp assignees and must never be inferred from assignment.
// Read the live options from each ClickUp list instead of naming team
// members in code. Nobody and generic roles are valid Waiting On values,
// but not teammates to show in the follow-up picker.
const NON_PERSON_CHOICES=new Set(['nobody','customer','none','n/a','unknown',
  'not set','unassigned','other','supplier','factory','vendor']);
function cleanWaitingOnName_(name){
  const text=String(name||'').trim().replace(/\s+/g,' ');
  return text.length>0&&text.length<=80&&!/[<>@\r\n]/.test(text)?text:'';
}
function isFollowupPerson_(name){
  const value=cleanWaitingOnName_(name);
  return Boolean(value)&&!NON_PERSON_CHOICES.has(value.toLowerCase());
}
function waitingOnDefinition_(definitions){
  return Object.values(definitions||{}).find(f=>
    String(f?.name||'').trim().toLowerCase()==='waiting on'&&
    (f.type==='drop_down'||f.type==='dropdown'));
}
function waitingOnOptions_(definitions){
  const def=waitingOnDefinition_(definitions);
  const list=def?.type_config?.options;
  const seen=new Set(),names=[];
  for(const option of Array.isArray(list)?list:[]){
    if(option?.deleted||option?.disabled)continue;
    const name=cleanWaitingOnName_(option?.name||option?.label);
    if(!isFollowupPerson_(name)||seen.has(name.toLowerCase()))continue;
    seen.add(name.toLowerCase());names.push(name);
    if(names.length>=100)break;
  }
  return names;
}
function waitingOn_(task,definitions){
  const def=waitingOnDefinition_(definitions);
  const fields=Array.isArray(task&&task.custom_fields)?task.custom_fields:[];
  const field=fields.find(f=>def?String(f.id)===String(def.id):
    String(f.name||'').trim().toLowerCase()==='waiting on');
  if(!field||field.value===null||field.value===undefined||field.value==='')return '';
  const options=def?.type_config?.options||field?.type_config?.options||[];
  // Never invent an actor from an assignee or an unrecognized field ID.
  const raw=field.value;
  const key=raw&&typeof raw==='object'?(raw.id??raw.orderindex??raw.value):raw;
  const label=raw&&typeof raw==='object'?raw.name||raw.label:raw;
  const labelName=cleanWaitingOnName_(label).toLowerCase();
  const match=(Array.isArray(options)?options:[]).find(option=>{
    if(option?.deleted||option?.disabled)return false;
    const idMatch=key!==undefined&&key!==null&&option?.id!==undefined&&
      String(option.id)===String(key);
    const indexMatch=key!==undefined&&key!==null&&option?.orderindex!==undefined&&
      String(option.orderindex)===String(key);
    const namedMatch=Boolean(labelName)&&
      cleanWaitingOnName_(option.name||option.label).toLowerCase()===labelName;
    return idMatch||indexMatch||namedMatch;
  });
  return cleanWaitingOnName_(match?.name||match?.label);
}
function decorate_(task,definitions){
 return {assignees:assignees_(task),next_review_on:reviewField_(task,definitions),
   waiting_on:waitingOn_(task,definitions)};
}
module.exports={assignees_,reviewField_,waitingOn_,waitingOnOptions_,isFollowupPerson_,decorate_};
