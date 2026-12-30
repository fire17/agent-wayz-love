/* A gesture belongs to the map, even when its labels or scale change under the pointer. */
'use strict';
window.mapMotion=(()=>{
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const io=LoveDrive.interaction;
  let travel=null;
  const fingersOnMap=new Map();
  const active=()=>!!window.geography?.active();
  const prefix=()=>active()?'places':'free';
  const ready=()=>!!app.last?.story.board;
  const stop=()=>{io.gesture(0);travel=null};
  const point=()=>({x:io.row()[4],y:io.row()[5]});
  const engaged=()=>{const s=io.row();return !!(fingersOnMap.size||travel||s[8]||s[0]||s[1]||s[2])};
  let full=false,panels=false;
  function setFull(value,keepPanels=false){
    panels=keepPanels;
    full=value;
    document.body.classList.toggle('map-first',full);
  }
  function manual(immersive=true){
    window.labelViews?.cancelPreview();
    const flags=(app.story?.routes?1:0)|(immersive?2:0)|(panels?4:0)|(full?8:0)|
      (window.wayzNav?.enabled()&&!$('#card').hidden?16:0)|(active()?32:0);
    const effects=io.manual(1,flags,0,0);
    if(effects&1){app.last.cam.free=true;return}
    app.goto='';director.explore(prefix());
    if(effects&2)setFull(true);
    if(effects&4)shut();
    if(effects&8)app.last.cam.free=true;
  }
  function apply(S,scale,px,py,mx,my){
    if(typeof levels!=='undefined')levels.at=scale>1?[px,py]:null;
    if(active()){geography.move(scale,px,py,mx,my);return;}
    const c=S.cam,proposed=c.k*scale;
    c.zoom(scale,px,py,S.view);
    c.x-=mx/c.k;c.y-=my/c.k;
    if(io.manual(3,S.story.routes?1:0,scale,c.k))window.stationZoom?.approach(S,px,py,Math.log(proposed/3.2));
  }
  function input(op,flags,x,y,a,b,c,d,immersive=true){
    travel=null;manual(immersive);
    io.gesture(op,flags,x,y,a,b,c,d);
    app.touched=performance.now();
  }
  function push(log,px,py,mx=0,my=0,immersive=true){
    input(1,0,px,py,log,mx,my,0,immersive);
  }
  function applyMotion(S){
    const s=io.row();
    apply(S,s[14],s[4],s[5],s[15],s[16]);
  }
  function tick(S){
    if(!engaged())return;
    const mode=io.tick(S.dt,travel,reduced.matches,fingersOnMap.size);
    if(mode===3){
      const fn=travel.fn,s=io.row();
      if(s[17])travel=null;
      fn(s[14],S);
    }else if(mode===2)applyMotion(S);
    S.gliding=true;
  }
  function fly(fn,ms=490){
    stop();travel={fn,ms,at:performance.now()};app.touched=travel.at;
  }
  function surface(e){
    return e.target===canvas||e.target.closest?.('.geo-scene,#av-signposts,#region-names,.landmark-pin,#av-ring,#station-entry,.wl-pin');
  }
  addEventListener('wheel',e=>{
    if(!ready()||!surface(e)||window.geography?.editing())return;
    e.preventDefault();e.stopImmediatePropagation();
    const pin=e.deltaY<0&&!e.ctrlKey&&e.target.closest?.('.geo-name')?geography.anchor(e.target):null;
    const flags=(e.deltaMode&3)|(e.ctrlKey?4:0)|(pin?8:0);
    input(2,flags,e.clientX,e.clientY,e.deltaX,e.deltaY,pin?.sx??e.clientX,pin?.sy??e.clientY);
  },{passive:false,capture:true});
  function down(e){
    if(!ready()||e.button!==0||!surface(e)||e.shiftKey||e.metaKey||!active()&&typeof picks!=='undefined'&&picks.on)return;
    if(!app.story.routes&&e.target===canvas&&typeof mineNow==='function'&&mineNow(e))return;
    travel=null;
    io.gesture(5,fingersOnMap.size,e.clientX,e.clientY,0,0,0,0,performance.now());
    fingersOnMap.set(e.pointerId,[e.clientX,e.clientY]);
  }
  function move(e){
    const p=fingersOnMap.get(e.pointerId);
    if(!p||!ready())return;
    const t=performance.now(),count=fingersOnMap.size;
    const op=io.gesture(10,count,e.clientX,e.clientY);
    if(!op)return;
    e.stopImmediatePropagation();
    if(op===2){
      try{(active()?document.querySelector('.geo-scene'):canvas).setPointerCapture(e.pointerId);}catch{}
    }
    const other=count===2?[...fingersOnMap].find(([k])=>k!==e.pointerId)[1]:null;
    io.gesture(6,count,e.clientX,e.clientY,p[0],p[1],other?.[0],other?.[1],t);
    manual();document.body.classList.add('map-dragging');
    applyMotion(app.last);
    fingersOnMap.set(e.pointerId,[e.clientX,e.clientY]);
  }
  function up(e){
    if(!fingersOnMap.delete(e.pointerId))return;
    const flags=(fingersOnMap.size?1:0)|(reduced.matches?2:0)|(e.type==='pointerup'?0:4);
    if(io.gesture(7,flags,0,0,0,0,0,0,performance.now())){
      e.stopImmediatePropagation();fingers.delete(e.pointerId);held=null;
      if(!fingersOnMap.size){document.body.classList.remove('map-dragging');canvas.classList.remove('drag')}
    }
  }
  addEventListener('pointerdown',down,true);
  addEventListener('pointermove',move,true);
  for(const name of ['pointerup','pointercancel'])addEventListener(name,up,true);
  addEventListener('blur',()=>{fingersOnMap.clear();io.gesture(8);document.body.classList.remove('map-dragging');});
  addEventListener('click',e=>{
    if(e.detail&&surface(e)&&io.gesture(9,1)){e.preventDefault();e.stopImmediatePropagation();}
  },true);
  addEventListener('dblclick',e=>{
    if(!ready()||!surface(e)||e.target.closest?.('button'))return;
    if(!active()&&!app.story.routes&&within(app.last.g.places.get(under(e.clientX,e.clientY))))return;
    e.preventDefault();e.stopImmediatePropagation();
    input(4,Number(e.shiftKey),e.clientX,e.clientY);
  },true);
  function key(e){
    const command=io.navigate(5,e,ready()?0:1);
    if(!command)return false;
    const v=app.last.view,cx=active()||full?innerWidth/2:v.x+v.w/2,cy=active()||full?innerHeight/2:v.y+v.h/2;
    input(3,command,cx,cy);
    e.preventDefault();e.stopImmediatePropagation();return true;
  }
  addEventListener('keydown',e=>{
    if(active()||e.defaultPrevented||e.isComposing||$('dialog[open]')||e.target.closest?.('input,select,textarea,[contenteditable=true]'))return;
    if(e.target===canvas||full)key(e);
  },true);
  return {push,tick,fly,active:engaged,point,stop,key,approaching:()=>!!io.row()[3],dragging:()=>!!io.row()[9],
          full:()=>full,panels:()=>panels,setFull};
})();
