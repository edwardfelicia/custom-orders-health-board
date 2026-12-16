/* Reuse the verified Product Roadmap parent and child snapshot for reviews
 * opened outside the transient Focus queue. No ClickUp calls or writes.
 */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFProductReviewContext=api;
}(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const validId=id=>/^[A-Za-z0-9_-]{1,65}$/.test(String(id||''));
  function resolve(roadmap,productId){
    const id=String(productId||'');
    if(!validId(id)||!roadmap||!Array.isArray(roadmap.products))return null;
    const product=roadmap.products.find(p=>p&&String(p.task_id)===id);
    if(!product)return null;
    const fullList=Array.isArray(roadmap.review_tasks);
    const siblings=(fullList?roadmap.review_tasks:
      Array.isArray(roadmap.orders)?roadmap.orders:[])
      .filter(t=>t&&String(t.product_id)===id&&validId(t.task_id));
    const alerts=(Array.isArray(roadmap.orders)?roadmap.orders:[])
      .filter(t=>t&&String(t.product_id)===id&&validId(t.task_id)&&
        ['red','amber'].includes(t.health));
    return{product,siblings,alerts,
      coverageComplete:fullList&&roadmap.review_task_coverage?.complete===true,
      hasSiblingSnapshot:fullList};
  }
  return{resolve,validId};
}));
