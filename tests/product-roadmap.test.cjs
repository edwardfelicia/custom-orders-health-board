const test=require('node:test');
const assert=require('node:assert/strict');
const road=require('../src/product-roadmap.cjs');
const stamp='2026-12-14T00:00:00.000Z',day='2026-12-14';
const s=(status)=>({status,type:['done','complete','cancelled'].includes(status)?'closed':'open'});
const field=(name,value)=>({name,value});
function p(id,name,target,completed=0,stat='not started',parent=null){
  return{id,name,status:s(stat),parent,assignees:[],dependencies:[],date_updated:Date.parse(stamp).toString(),
    custom_fields:[field('Target Launch',{name:target}),field('Project Progress',{percent_complete:completed})]};
}
function t(id,name,parent,deps=[],stat='not started'){
  return{id,name,parent,status:s(stat),assignees:[{id:118090514,username:'Edward'}],
    dependencies:deps.map(depends_on=>({task_id:id,depends_on,type:1})),date_updated:Date.parse(stamp).toString(),
    custom_fields:[]};
}
test('Known template and all descendants excluded, including unblocked template leaf',()=>{
  const root=p(road.TEMPLATE_ID,'Product Name','Q1 2027');
  const snap=road.assemble([root,t('t1','Initiation',root.id),t('t2','Specs','t1')],stamp,day);
  assert.equal(snap.orders.length,0);assert.equal(snap.counts.products,0);
});
test('Only eligible leaves with all finished prerequisites become actionable',()=>{
  const root=p('r1','Mini Mana Wheel','Q1 2027',0);
  const a=t('a','Specs','phase'), b=t('b','Name','phase',['a']),c=t('c','SKU','phase',['b']);
  const phase=t('phase','Initiation','r1',['a','b','c']);
  const snap=road.assemble([root,phase,a,b,c],stamp,day);
  assert.deepEqual(snap.orders.map(x=>x.task_id),['a']);
  assert.equal(snap.counts.blocked,2);assert.equal(snap.counts.active,1);
});
test('Completion releases dependent leaf; dependencies are directional',()=>{
  const root=p('r1','Test','Q1 2027'),a=t('a','Specs','r1',[],'done');
  const b=t('b','Name','r1',['a']);
  const out=road.assemble([root,a,b],stamp,day);
  assert.deepEqual(out.orders.map(x=>x.task_id),['b']);
});
test('Unknown dependencies never count as unblocked or healthy',()=>{
  const root=p('r1','Test','Q1 2027'),missing=t('unknown','Unknown','r1',['ghost']);
  const absent=t('no-field','No array','r1');delete absent.dependencies;
  const out=road.assemble([root,missing,absent],stamp,day);
  assert.equal(out.orders.length,0);assert.equal(out.counts.missing_dependencies,1);
  assert.equal(out.source_warnings.length,2);
});
test('Parking, hold and missing launch have no task alerts',()=>{
  const roots=[p('a','Parked','Parking Lot'),p('b','Held','On Hold'),p('c','Unset','')];
  const out=road.assemble([...roots,...roots.map(r=>t('child'+r.id,'Task',r.id))],stamp,day);
  assert.equal(out.orders.length,0);assert.equal(out.parking.length,1);
  assert.equal(out.held.length,1);assert.equal(out.unscheduled.length,1);
});
test('Q1 beats Q2 independent of health, original ClickUp progress stays intact',()=>{
  const q1=p('a','First','Q1 2027',12.5);
  const q2=p('b','Second','Q2 2027',84);
  const tasks=[t('t1','First task','a'),t('t2','Second task','b')];
  tasks[0].due_date=Date.parse('2027-01-20T00:00:00Z').toString();
  tasks[1].due_date=Date.parse('2026-12-10T00:00:00Z').toString();
  const snap=road.assemble([q2,q1,...tasks],stamp,day);
  assert.deepEqual(snap.orders.map(x=>x.task_id),['t1','t2']);
  assert.equal(snap.products[0].project_progress,12.5);
  assert.equal(snap.orders[1].health,'red');
});
test('Live products retain unfinished post-launch work, closed product is omitted',()=>{
  const root=p('live','Live launch','Q3 2026',90.909,'live');
  const done=p('done','Closed','Q1 2027',100,'done');
  const out=road.assemble([root,done,t('follow','Email Blast','live'),t('closedChild','Old','done')],stamp,day);
  assert.equal(out.orders.length,1);assert.equal(out.orders[0].product_name,'Live launch');
});
test('Status cancel and hold cannot become actionable; milestones with children skipped',()=>{
  const root=p('a','Real','Q1 2027');
  const phase=t('phase','Initiation','a'),a=t('a1','Hold','phase',[],'blocked');
  const b=t('a2','Cancelled','phase',[],'cancelled');
  const c=t('a3','Active','phase');
  const out=road.assemble([root,phase,a,b,c],stamp,day);
  assert.deepEqual(out.orders.map(x=>x.task_id),['a3']);
});

test('Dropdown value IDs and numeric option indices resolve from live ClickUp definitions',()=>{
  const defs={
    launch:{id:'field-launch',name:'Target Launch',type_config:{options:[
      {id:'park-id',name:'Parking Lot',orderindex:0},
      {id:'q1-id',name:'Q1 2027',orderindex:7},
      {id:'q2-id',name:'Q2 2027',orderindex:8}
    ]}}
  };
  const one=p('root1','Scheduled by ID','',10);
  const two=p('root2','Scheduled by index','',20);
  const three=p('root3','Parked','',0);
  for(const [t,value] of [[one,'q1-id'],[two,8],[three,'park-id']]){
    t.custom_fields=t.custom_fields.filter(f=>f.name!=='Target Launch');
    t.custom_fields.push({id:'field-launch',name:'Target Launch',value});
  }
  const a=road.assemble([one,t('a','Task','root1'),two,t('b','Task','root2'),
    three,t('c','Task','root3')],stamp,day,defs);
  assert.deepEqual(a.products.map(x=>x.name),['Scheduled by ID','Scheduled by index']);
  assert.deepEqual(a.orders.map(x=>x.task_id),['a','b']);
  assert.equal(a.parking.length,1);
  assert.equal(a.source_diagnostics.roots,3);
});
