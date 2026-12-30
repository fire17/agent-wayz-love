/* One extra level of manual zoom, loaded only on an intentional entry.
   Auto View can inspect a stop without downloading the station or its files. */
'use strict';
window.stationZoom=(()=>{
  const marker=director.btn('Zoom into waypoint',()=>open(marker.stop),'detail');
  marker.id='station-entry';marker.hidden=true;
  document.body.append(marker);
  const io=LoveDrive.interaction;
  let session,loading,previous='';
  function button(id){
    const b=director.btn('Zoom into waypoint',()=>open(id),'detail','Inside');
    b.className='station-button';
    return b;
  }
  function pin(S,p,x,y){
    if(!S||S.cam.k<2.55||x<10||y<10||x>S.w-10||y>S.h-10||within(p)){
      marker.hidden=true;return;
    }
    if(marker.stop!==p.id||marker.subject!==p.title){
      marker.stop=p.id;marker.subject=p.title;
      marker.title=marker.ariaLabel='Zoom into '+p.title;
    }
    marker.hidden=false;
    marker.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px) translate(-50%,-50%)';
  }
  function approach(S,x,y,amount){
    const now=performance.now();
    if(!io.stationInput(1,(session?1:0)|(levels.busy?2:0)|($('dialog[open]')?4:0)|(app.story!==S.story?8:0),now))return;
    const target=io.stationNearest(S,x,y);
    const action=io.stationInput(2,(target&&!within(target)?1:0)|(target?.id===previous?2:0),now,amount);
    if(action&1)previous=target.id;
    if(action&2)open(target.id);
  }
  function load(){
    if(!loading){
      const css=new Promise((resolve,reject)=>{
        const link=el('link',{rel:'stylesheet',href:'station.css',onload:resolve,onerror:()=>{link.remove();reject();}});
        document.head.append(link);
      });
      loading=Promise.all([css,import('./station-view.js')]).catch(err=>{loading=null;throw err;});
    }
    return loading;
  }
  function leave(action){
    const old=session;
    if(!old)return;
    session=null;io.stationInput(4,0,performance.now());
    old.view?.destroy();
    old.dialog.close();old.dialog.remove();app.touched=performance.now();
    document.body.classList.remove('inside-stop');
    mapMotion.stop();
    if(old.camera)Object.assign(old.camera,old.original);
    if(app.story!==old.story)return;
    director.resetIdle();
    if(old.focus?.isConnected)old.focus.focus({preventScroll:true});
    if(action)action();
  }
  function open(id){
    const S=app.last;
    const flags=(session?1:0)|(!S?.story.board?2:0)|(S?.story.routes?4:0)|(!S?.g.places.has(id)?8:0)|
      ($('dialog[open]')?16:0)|(geography.active()?32:0)|(levels.busy?64:0);
    if(!io.stationInput(3,flags))return;
    mapMotion.stop();
    const point=S.at(id),[x,y]=point?S.cam.screen(point.x,point.y,S.view):[S.w/2,S.h/2];
    const dialog=el('dialog',{id:'station',ariaLabel:'Inside waypoint'});
    const {k,free,ready}=S.cam;
    const state=session={story:S.story,id,dialog,focus:document.activeElement,camera:S.cam,
      original:{x:S.cam.x,y:S.cam.y,k,free,ready},from:[x,y],start:performance.now()};
    window.wayzNav?.panel('');
    shut();
    document.body.classList.add('inside-stop');
    center(S);
    const message=el('span',{role:'status',textContent:'Opening waypoint…'});
    const back=el('button',{textContent:'Back to map',onclick:()=>leave()});
    dialog.append(back,message);
    dialog.oncancel=e=>{e.preventDefault();leave();};
    dialog.onkeydown=e=>{
      e.stopPropagation();
      if(io.stationInput(8,(e.key==='-'?1:0)|(e.key==='Escape'?2:0)|(e.ctrlKey?4:0)|(e.metaKey?8:0)|
        (e.target.matches('input,textarea,select')?16:0)))leave();
    };
    dialog.addEventListener('click',e=>{if(e.target===dialog)leave();});
    const span=e=>e.touches.length===2?Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY):0;
    dialog.addEventListener('touchstart',e=>{io.stationInput(6,e.touches.length,0,span(e));},{passive:true});
    dialog.addEventListener('touchmove',e=>{
      const action=io.stationInput(7,e.touches.length,0,span(e));
      if(action&1)e.preventDefault();
      if(action&2)leave();
    },{passive:false});
    dialog.addEventListener('wheel',e=>{
      const flags=(e.ctrlKey?1:0)|(e.target===dialog?2:0)|(e.target.closest('.st-bar')?4:0)|(e.deltaMode?8:0);
      const action=io.stationInput(5,flags,performance.now(),e.deltaY);
      if(action&1)e.preventDefault();
      if(action&2)leave();
    },{passive:false});
    document.body.append(dialog);dialog.show();back.focus({preventScroll:true});
    load().then(()=>{
      if(session!==state)return;
      if(app.story!==state.story||!app.last?.g.places.has(id)){leave();return;}
      state.view=window.StationView.mount(dialog,app.last,id,leave);
    }).catch(()=>{
      if(session!==state)return;
      dialog.classList.remove('st-ready');dialog.removeAttribute('aria-labelledby');
      message.textContent='Could not load this waypoint. Return to the map and try again.';
      dialog.replaceChildren(back,message);
    });
  }
  // Lens and underlying street share a world point. Keep the original camera
  // intact for exit, even after following connections or resizing the window.
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function center(S){
    const state=session;
    if(!state||state.story!==S.story)return;
    const id=state.view?.current()||state.id;
    const point=S.at(id);
    if(!point)return;
    io.stationCenter(S,state,point,reduced.matches,performance.now()-state.start);
  }
  function paint(S){
    if(S.story!==session.story||!S.g.places.has(session.view?.current()||session.id)){leave();return false;}
    session.view?.update(S);
    return !!session;
  }
  addEventListener('pointerdown',e=>{
    if(session&&!e.target.closest('dialog')){e.preventDefault();e.stopImmediatePropagation();leave();}
  },true);
  addEventListener('wheel',e=>{
    if(session&&!e.target.closest('dialog')){e.preventDefault();e.stopImmediatePropagation();if(e.deltaY>0)leave();}
  },{capture:true,passive:false});
  return {pin,button,approach,open,paint,center,active:()=>!!session};
})();
