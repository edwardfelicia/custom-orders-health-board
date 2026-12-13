/* Color preference is UI-only; no ClickUp or Firebase data is read or changed.
 * Loads before the stylesheet to avoid a flash of the wrong theme.
 */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.NFTheme=api;
  if(root&&root.document)api.init(root);
}(typeof window!=='undefined'?window:null,function(){
  'use strict';
  const KEY='nf-operations-color-theme-v1';
  function mode(value){return ['system','light','dark'].includes(value)?value:'system';}
  function effective(value,systemDark){return mode(value)==='system'?(systemDark?'dark':'light'):mode(value);}
  function read(storage) {
    try {return mode(storage&&storage.getItem(KEY));}catch(e){return 'system';}
  }
  function save(storage,value){
    try {if(!storage)return false;storage.setItem(KEY,mode(value));return true;}catch(e){return false;}
  }
  function init(win) {
    const doc=win.document;
    let storage=null,media=null;
    try{storage=win.localStorage;}catch(e){}
    try{media=win.matchMedia&&win.matchMedia('(prefers-color-scheme: dark)');}catch(e){}
    let selected=read(storage);
    function setFromCloud(value){
      const next=mode(value);
      selected=next;
      save(storage,selected);
      apply();
      const control=doc.getElementById('theme-select');
      if(control)control.value=selected;
    }
    win.NFTheme=win.NFTheme||{};
    win.NFTheme.setFromCloud=setFromCloud;
    win.NFTheme.current=()=>selected;
    function apply(){
      const resolved=effective(selected,Boolean(media&&media.matches));
      doc.documentElement.setAttribute('data-theme',resolved);
      doc.documentElement.setAttribute('data-theme-preference',selected);
      return resolved;
    }
    function attach(){
      const control=doc.getElementById('theme-select');
      if(!control)return;
      control.value=selected;
      control.addEventListener('change',function(){
        selected=mode(control.value);
        control.value=selected;
        save(storage,selected);
        apply();
        if(typeof win.dispatchEvent==='function'&&typeof win.CustomEvent==='function'){
          win.dispatchEvent(new win.CustomEvent('nf-theme-changed',{detail:{theme:selected}}));
        }
      });
    }
    // Follow OS changes only while the user's choice is System.
    function onSystemChange(){if(selected==='system')apply();}
    if(media) {
      if(typeof media.addEventListener==='function')media.addEventListener('change',onSystemChange);
      else if(typeof media.addListener==='function')media.addListener(onSystemChange);
    }
    if(typeof win.addEventListener==='function')
      win.addEventListener('storage',function(event){
        if(event&&event.key!==KEY&&event.key!==null)return;
        selected=read(storage);
        apply();
        const control=doc.getElementById('theme-select');if(control)control.value=selected;
      });
    apply();
    if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',attach);
    else attach();
  }
  return {KEY,mode,effective,read,save,init};
}));
