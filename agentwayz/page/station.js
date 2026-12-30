/* One extra level of manual zoom, loaded only on an intentional entry.
   Auto View can inspect a stop without downloading the station or its files. */
'use strict';
window.stationZoom=(()=>{
  const marker=director.btn('Zoom into waypoint',()=>open(marker.stop),'detail');
  marker.id='station-entry';marker.hidden=true;
  document.body.append(marker);
  let session,loading,pressure=0,previous='',last=0,cooldown=0;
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
    if(session||cooldown>now||levels.busy||$('dialog[open]')||app.story!==S.story)return;
    // Measure distance after the cursor-anchored zoom, not from the lens centre.
    let target,best=55;
    for(const p of S.places){
      const pos=S.at(p.id);
      if(!pos||!S.g.places.has(p.id))continue;
      const [px,py]=S.cam.screen(pos.x,pos.y,S.view),d=Math.hypot(x-px,y-py);
      if(d<best){best=d;target=p;}
    }
    if(!target||within(target)){pressure=0;return;}
    if(target.id!==previous||now-last>450)pressure=0;
    previous=target.id;last=now;pressure+=amount;
    if(pressure>.13)open(target.id);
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
    session=null;cooldown=performance.now()+480;pressure=0;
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
    if(session||!S?.story.board||S.story.routes||!S.g.places.has(id)||$('dialog[open]')||geography.active()||levels.busy)return;
    mapMotion.stop();pressure=0;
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
      if((e.key==='-'||e.key==='Escape')&&!e.ctrlKey&&!e.metaKey&&!e.target.matches('input,textarea,select'))leave();
    };
    dialog.addEventListener('click',e=>{if(e.target===dialog)leave();});
    let pinch=0;
    const span=e=>Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
    dialog.addEventListener('touchstart',e=>{pinch=e.touches.length===2?span(e):0;},{passive:true});
    dialog.addEventListener('touchmove',e=>{
      if(!pinch||e.touches.length!==2)return;
      e.preventDefault();if(span(e)<pinch*.72)leave();
    },{passive:false});
    let out=0,at=0;
    dialog.addEventListener('wheel',e=>{
      if(!e.ctrlKey&&e.target!==dialog&&!e.target.closest('.st-bar'))return;
      e.preventDefault();
      const t=performance.now();
      out=(t-at>380?0:out)+e.deltaY*(e.deltaMode?16:1);at=t;
      if(e.deltaY<0)out=0;
      if(out>(e.ctrlKey?23:98))leave();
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
    const a=state.original,c=S.cam,v=S.view;
    const t=reduced.matches?1:clamp((performance.now()-state.start)/395),u=1-(1-t)**3;
    c.k=mix(a.k,Math.max(a.k,1.25),u);
    const cx=v.x+v.w/2,cy=v.y+v.h/2;
    const x=mix(state.from[0],S.w/2,u),y=mix(state.from[1],S.h/2,u);
    c.x=point.x-(x-cx)/c.k;c.y=point.y-(y-cy)/c.k;
    const ring=state.dialog;
    ring.style.left=x+'px';ring.style.top=y+'px';
    ring.style.transform='translate(-50%,-50%) scale('+(.04+.96*u)+')';
    if(t<1)S.gliding=true;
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
