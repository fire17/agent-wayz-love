/* Loaded only when requested. The example has its own clock, isolated origin,
   sample map and controls. It receives no live events, URLs or map key. */
'use strict';
window.IncomingDemo=(()=>{
  let dialog,frame,back,status,retry,deadline;
  const visible=()=>!!dialog?.open;
  function close(){
    if(visible())dialog.close();
  }
  function load(){
    clearTimeout(deadline);
    frame?.remove();
    delete dialog.dataset.ready;
    status.textContent='טוען הדגמה…';
    retry.hidden=true;
    frame=document.createElement('iframe');
    frame.title='תנועת בקשות במפה לדוגמה';
    frame.setAttribute('sandbox','allow-scripts');
    frame.referrerPolicy='no-referrer';
    frame.src='incoming-demo.html';
    dialog.append(frame);
    deadline=setTimeout(()=>{
      status.textContent='הטעינה מתעכבת';
      retry.hidden=false;
    },8000);
  }
  function open(from=document.activeElement){
    if(visible())return;
    back=from;
    if(!dialog){
      const button=el('button',{type:'button',textContent:'חזרה למפה',autofocus:true,onclick:close});
      status=el('span',{role:'status'});
      retry=el('button',{type:'button',textContent:'ניסיון נוסף',onclick:load,hidden:true});
      dialog=el('dialog',{id:'incoming-demo',dir:'rtl',lang:'he'},
        el('div',{className:'incoming-top'},button,
          status,retry));
      dialog.setAttribute('aria-label','הדגמה · מיון בקשות');
      dialog.addEventListener('close',()=>{
        if(visible())return;
        clearTimeout(deadline);
        frame?.remove();frame=null;
        (back?.isConnected?back:document.querySelector('#menu-key'))?.focus({preventScroll:true});
        back=null;
        app.touched=performance.now();
      });
      document.body.append(dialog);
      window.addEventListener('message',e=>{
        if(!frame||e.source!==frame.contentWindow||e.origin!=='null'||!visible())return;
        if(e.data==='wayz-motion-close')close();
        if(e.data==='wayz-motion-ready'){
          clearTimeout(deadline);
          retry.hidden=true;
          status.textContent='הדגמה  ·  20 שניות';
          dialog.dataset.ready='yes';
        }
      });
    }
    dialog.showModal();
    load();
  }
  if(new URLSearchParams(location.search).get('incoming')==='1'){
    const start=()=>{
      if(!app.opened||!app.last){if(performance.now()<30000)requestAnimationFrame(start);return;}
      if(app.story?.board&&!app.story.routes)open(document.getElementById('menu-key'));
    };
    requestAnimationFrame(start);
  }
  return {open,visible,close};
})();
