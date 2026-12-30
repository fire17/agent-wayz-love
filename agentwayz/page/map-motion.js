/* A gesture belongs to the map, even when its labels or scale change under the pointer. */
'use strict';
window.mapMotion=(()=>{
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let queued=0,dx=0,dy=0,x=0,y=0,travel=null,velocity=null,dragging=false;
  let lastMove=0,startX=0,startY=0,swallow=false,zooming=false;
  const fingersOnMap=new Map();
  const active=()=>!!window.geography?.active();
  const prefix=()=>active()?'places':'free';
  const ready=()=>!!app.last?.story.board;
  const stop=()=>{queued=dx=dy=0;velocity=travel=null;zooming=false;};
  const point=()=>({x,y});
  // Holding a contact keeps control of the camera, without consuming frames.
  // Actual pointer moves and release wake the clock via the capture listeners.
  const animating=()=>!!(travel||(velocity&&!dragging)||queued||dx||dy);
  const engaged=()=>!!fingersOnMap.size||animating();
  let full=false,panels=false;
  function setFull(value,keepPanels=false){
    panels=keepPanels;
    full=value;
    document.body.classList.toggle('map-first',full);
  }
  function manual(immersive=true){
    window.labelViews?.cancelPreview();
    if(app.story?.routes){app.last.cam.free=true;return;}
    app.goto='';director.explore(prefix());
    if(immersive&&!panels&&!full)setFull(true);
    if(window.wayzNav?.enabled()&&!$('#card').hidden)shut();
    if(!active())app.last.cam.free=true;
  }
  function apply(S,scale,px,py,mx,my){
    if(typeof levels!=='undefined')levels.at=scale>1?[px,py]:null;
    if(active()){geography.move(scale,px,py,mx,my);return;}
    const c=S.cam,proposed=c.k*scale;
    c.zoom(scale,px,py,S.view);
    c.x-=mx/c.k;c.y-=my/c.k;
    if(scale>1&&c.k>=3.2&&!S.story.routes)window.stationZoom?.approach(S,px,py,Math.log(proposed/3.2));
  }
  function push(log,px,py,mx=0,my=0,immersive=true){
    velocity=travel=null;manual(immersive);
    if(log&&queued*log<0)queued=0;
    x=px;y=py;queued=clamp(queued+log,-3,3);dx+=mx;dy+=my;zooming=log>0;
    app.touched=performance.now();
  }
  function tick(S){
    if(!animating())return;
    const dt=Math.min(.055,Math.max(.001,S.dt));
    if(travel){
      const t=reduced.matches?1:clamp((performance.now()-travel.at)/travel.ms);
      const fn=travel.fn;
      if(t>=1)travel=null;
      fn(t*t*(3-2*t),S);
    }else if(queued||dx||dy){
      const f=reduced.matches?1:1-Math.exp(-dt*21);
      const z=Math.abs(queued)<.0006?queued:queued*f;
      const mx=Math.abs(dx)<.15?dx:dx*f,my=Math.abs(dy)<.15?dy:dy*f;
      queued-=z;dx-=mx;dy-=my;
      apply(S,Math.exp(z),x,y,mx,my);
    }else if(velocity&&!dragging){
      const decay=Math.exp(-dt*8.3);
      apply(S,1,x,y,velocity.x*(1-decay)/8.3,velocity.y*(1-decay)/8.3);
      velocity.x*=decay;velocity.y*=decay;
      if(Math.hypot(velocity.x,velocity.y)<12)velocity=null;
    }
    S.gliding=true;
  }
  function fly(fn,ms=490){
    stop();travel={fn,ms,at:performance.now()};app.touched=travel.at;
  }
  function surface(e){
    if(e.target.closest?.(".aw-grip,#aw-detail"))return false;
    return e.target===canvas||e.target.closest?.('.geo-scene,#av-signposts,#region-names,.landmark-pin,#av-ring,#station-entry,.wl-pin');
  }
  addEventListener('wheel',e=>{
    if(!ready()||!surface(e)||window.geography?.editing())return;
    e.preventDefault();e.stopImmediatePropagation();
    const unit=e.deltaMode===1?18:e.deltaMode===2?460:1;
    const wheel=clamp(-e.deltaY*unit*(e.ctrlKey?.009:.0026),-1.25,1.25);
    const pin=wheel>0&&!e.ctrlKey&&e.target.closest?.('.geo-name')?geography.anchor(e.target):null;
    push(wheel,pin?.sx??e.clientX,pin?.sy??e.clientY,e.ctrlKey?0:-e.deltaX*unit);
  },{passive:false,capture:true});
  function down(e){
    if(!ready()||e.button!==0||!surface(e)||e.shiftKey||e.metaKey||!active()&&typeof picks!=='undefined'&&picks.on)return;
    if(!app.story.routes&&e.target===canvas&&typeof mineNow==='function'&&mineNow(e))return;
    stop();swallow=false;
    if(!fingersOnMap.size){
      dragging=false;startX=e.clientX;startY=e.clientY;
    }else dragging=true;
    lastMove=performance.now();
    fingersOnMap.set(e.pointerId,[e.clientX,e.clientY]);
  }
  function move(e){
    const p=fingersOnMap.get(e.pointerId);
    if(!p||!ready())return;
    const t=performance.now(),dt=Math.max(7,t-lastMove);
    if(!dragging&&Math.hypot(e.clientX-startX,e.clientY-startY)<4)return;
    e.stopImmediatePropagation();
    if(!dragging||fingersOnMap.size>1){
      try{(active()?document.querySelector('.geo-scene'):canvas).setPointerCapture(e.pointerId);}catch{}
    }
    dragging=swallow=true;manual();
    document.body.classList.add('map-dragging');
    const mx=e.clientX-p[0],my=e.clientY-p[1];
    if(fingersOnMap.size===2){
      const other=[...fingersOnMap].find(([k])=>k!==e.pointerId)[1];
      const old=Math.hypot(p[0]-other[0],p[1]-other[1]),dist=Math.hypot(e.clientX-other[0],e.clientY-other[1]);
      x=(p[0]+other[0])/2;y=(p[1]+other[1])/2;
      const factor=clamp(dist/Math.max(1,old),.5,2);
      apply(app.last,factor,x,y,mx/2,my/2);velocity=null;zooming=factor>1;
    }else{
      x=e.clientX;y=e.clientY;
      apply(app.last,1,x,y,mx,my);
      const speed=1000/dt;
      velocity={x:mix(velocity?.x||0,clamp(mx*speed,-1900,1900),.55),y:mix(velocity?.y||0,clamp(my*speed,-1900,1900),.55)};
    }
    lastMove=t;fingersOnMap.set(e.pointerId,[e.clientX,e.clientY]);
  }
  function up(e){
    if(!fingersOnMap.delete(e.pointerId))return;
    if(dragging){
      e.stopImmediatePropagation();fingers.delete(e.pointerId);held=null;
      if(!fingersOnMap.size){
        if(performance.now()-lastMove>72||reduced.matches||e.type!=='pointerup')velocity=null;
        dragging=false;document.body.classList.remove('map-dragging');canvas.classList.remove('drag');
      }
    }
  }
  addEventListener('pointerdown',down,true);
  addEventListener('pointermove',move,true);
  for(const name of ['pointerup','pointercancel'])addEventListener(name,up,true);
  addEventListener('blur',()=>{fingersOnMap.clear();dragging=false;velocity=null;document.body.classList.remove('map-dragging');});
  addEventListener('click',e=>{
    if(swallow&&e.detail&&surface(e)){e.preventDefault();e.stopImmediatePropagation();swallow=false;}
  },true);
  addEventListener('dblclick',e=>{
    if(!ready()||!surface(e)||e.target.closest?.('button'))return;
    if(!active()&&!app.story.routes&&within(app.last.g.places.get(under(e.clientX,e.clientY))))return;
    e.preventDefault();e.stopImmediatePropagation();
    push(Math.log(2)*(e.shiftKey?-1:1),e.clientX,e.clientY);
  },true);
  function key(e){
    if(e.ctrlKey||e.altKey||e.metaKey||!ready())return false;
    const k=e.key,d=115;
    const v=app.last.view,cx=active()||full?innerWidth/2:v.x+v.w/2,cy=active()||full?innerHeight/2:v.y+v.h/2;
    if(['+','=','-'].includes(k))push(Math.log(1.52)*(k==='-'?-1:1),cx,cy);
    else if(/^Arrow(Left|Right|Up|Down)$/.test(k))push(0,cx,cy,k==='ArrowLeft'?d:k==='ArrowRight'?-d:0,k==='ArrowUp'?d:k==='ArrowDown'?-d:0);
    else return false;
    e.preventDefault();e.stopImmediatePropagation();return true;
  }
  addEventListener('keydown',e=>{
    if(active()||e.defaultPrevented||e.isComposing||$('dialog[open]')||e.target.closest?.('input,select,textarea,[contenteditable=true]'))return;
    if(e.target===canvas||full)key(e);
  },true);
  return {push,tick,fly,active:engaged,animating,point,stop,key,approaching:()=>zooming,dragging:()=>dragging,
          full:()=>full,panels:()=>panels,setFull};
})();
