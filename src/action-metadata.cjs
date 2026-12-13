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
  return core.dayISO_(raw);
}
function decorate_(task,definitions){
 return {assignees:assignees_(task),next_review_on:reviewField_(task,definitions)};
}
module.exports={assignees_,reviewField_,decorate_};
