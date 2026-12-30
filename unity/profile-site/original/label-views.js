/* Streets uses Districts from the overview through the close-up. Comparisons are temporary. */
'use strict';
window.labelViews=(()=>{
  const options=[
    ['base','A','Original','Original placement beside a waypoint'],
    ['district','B','Districts','Centered names rise to the edge as you zoom in'],
    ['roads','C','Roads','Names set along each route’s main direction'],
    ['focus','D','Focus','Prominent areas first, with progress as you move closer']
  ];
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const query=new URLSearchParams(location.search).get('labels');
  let pending=options.find(([id])=>id===query)?.[0],mode='',run,scope,previous,stage=null;
  const panel=el('nav',{id:'label-options',hidden:true,ariaLabel:'Compare region labels'});
  const group=el('div',{className:'lv-group'}),buttons=new Map();
  const layer=el('div',{id:'region-names',hidden:true});
  const control=(id,title,action,...children)=>el('button',{type:'button',id,title,ariaLabel:title,onclick:action},...children);
  for(const [id,key,label,desc] of options){
    const b=control('label-'+id,key+' · '+label,()=>select(id),el('b',{textContent:key}),el('span',{textContent:label}));
    b.dataset.mode=id;b.title=desc;buttons.set(id,b);group.append(b);
  }
  const fit=control('label-fit','Fit regions',()=>reset(app.last),director.icon('overview'));
  const play=control('label-run','Preview zoom',preview,el('i'),el('span',{textContent:'Zoom'}));
  const exit=control('label-exit','Close comparison',close,director.icon('close'));
  const scale=el('output',{ariaLabel:'Zoom scale'});
  panel.append(group,fit,play,scale,exit);document.body.append(panel,layer);
  const visible=()=>!!mode;
  const district=()=>!mode||mode==='district';
  const native=S=>S.base==='streets'&&!!S.story.board&&!S.story.routes&&!!S.areas?.length&&
    (!mode||mode!=='base'&&S.story===scope);
  const threshold=.34;
  // The overview and canvas heading share the same track. Only one draws the name per frame.
  function lift(k){return curve(.225,.36,k);}
  function anchor(S,left,right,top,bottom){
    const {cam,view}=S,amount=lift(cam.k);
    const v=mapMotion.full()?{x:0,y:0,w:S.w,h:S.h}:view;
    const [l,u]=cam.world(v.x,v.y,view),[r]=cam.world(v.x+v.w,v.y,view);
    let x=(left+right)/2,y=(top+bottom)/2;
    // A long district can fill several screens. Keep its name on the visible stretch.
    const start=Math.max(l,left),end=Math.min(r,right);
    if(end-start>Math.min(105,v.w*.34)/cam.k)x=mix(x,(start+end)/2,amount);
    const upper=top<u&&bottom>u+48/cam.k?Math.min(bottom, u+18/cam.k):top-2;
    return [x,mix(y,upper,amount)];
  }
  function heading(S,left,right,top,bottom){
    if(!native(S))return !S.story.board||S.cam.k>=threshold?[(left+right)/2,top-2]:null;
    return district()&&S.cam.k>=threshold?anchor(S,left,right,top,bottom):null;
  }
  // The road renderer reserves boxes for standing drivers and signs before painting names.
  // Slide along the same top edge to the nearest unobstructed point; never chase a passing driver.
  function clearTitle(S,x,y,w,h,left,right,obstacles){
    if(!obstacles?.length)return x;
    const {cam,view}=S,v=mapMotion.full()?{x:0,w:S.w}:view;
    const pad=4/cam.k;
    const blocked=obstacles.filter(([,t,,b])=>y+h+pad>t&&y-h-pad<b)
      .map(([l,,r])=>[l-w-pad,r+w+pad]);
    const clear=u=>!blocked.some(([l,r])=>l<u&&u<r);
    if(clear(x))return x;
    const lo=Math.max(left,cam.world(v.x,0,view)[0]+w+pad);
    const hi=Math.min(right,cam.world(v.x+v.w,0,view)[0]-w-pad);
    const candidates=blocked.flat().filter(u=>u>=lo&&u<=hi&&clear(u));
    return candidates.sort((a,b)=>Math.abs(a-x)-Math.abs(b-x))[0]??x;
  }
  function select(id){
    mode=id;
    for(const [value,b] of buttons)b.setAttribute('aria-pressed',String(value===mode));
    layer.dataset.mode=mode;layer.hidden=id==='base';
    if(id==='base')clear();
    if(query&&window===parent){
      const url=new URL(location.href);url.searchParams.set('labels',id);
      history.replaceState(history.state,'',url);
    }
  }
  function stop(){
    run=null;play.setAttribute('aria-pressed','false');
    play.title=play.ariaLabel='Preview zoom';play.lastChild.textContent='Zoom';
  }
  function close(){
    stop();panel.hidden=layer.hidden=true;mode='';pending=null;document.body.classList.remove('label-compare');
    clear();
    if(query&&window===parent){
      const u=new URL(location.href);u.searchParams.delete('labels');history.replaceState(history.state,'',u);
    }
    if(previous&&scope===app.story&&app.last?.cam===previous.cam&&!window.geography?.active()){
      const {cam,x,y,k,free,follow,goto,restore,full,panels}=previous;
      mapMotion.stop();mapMotion.setFull(full,panels);
      Object.assign(cam,{x,y,k,free});app.follow=follow;app.goto=goto;restore();
    }
    previous=scope=stage=null;
  }
  function reset(S){
    stop();mapMotion.stop();mapMotion.setFull(false,true);
    app.goto='';app.follow=false;director.explore();
    fitStage(S);
  }
  function fitStage(S){
    const b=S.full,v=S.view;
    // Leave a strip at the top for the switcher and room for a second line at the edges.
    const gap=Math.min(52,v.h*.1),k=Math.min(.245,(v.w-Math.min(74,v.w*.17))/b.w,(v.h-gap-Math.min(48,v.h*.12))/b.h);
    stage={x:b.x+b.w/2,y:b.y+b.h/2-(gap-18)/(2*k),k};
    Object.assign(S.cam,stage,{free:true,ready:true});
  }
  function open(id='district',S=app.last){
    if(mode||!S?.story.board||S.base!=='streets'||!S.full||!S.areas?.length||!S.places.length||S.story.routes)return;
    scope=S.story;
    previous={cam:S.cam,x:S.cam.x,y:S.cam.y,k:S.cam.k,free:S.cam.free,follow:app.follow,goto:app.goto,full:mapMotion.full(),panels:mapMotion.panels(),restore:director.saveView()};
    document.body.classList.add('label-compare');panel.hidden=false;
    select(id);reset(S);
  }
  function preview(){
    if(run){stop();return;}
    const S=app.last;
    const from={x:S.cam.x,y:S.cam.y,k:S.cam.k};
    reset(S);const start=stage;
    const nearest=[...S.places].sort((a,b)=>distance(a)-distance(b))[0];
    function distance(q){
      const p=S.at(q.id);
      return Math.hypot(p.x-start.x,p.y-start.y);
    }
    const dest=S.at(nearest.id);
    if(motion.matches){
      if(from.k<.32)Object.assign(S.cam,{x:dest.x,y:dest.y,k:.53});
      return;
    }
    run={start,at:performance.now(),dest:{x:dest.x,y:dest.y}};
    play.setAttribute('aria-pressed','true');play.title=play.ariaLabel='Stop zoom preview';play.lastChild.textContent='Stop';
  }
  function cancelPreview(){if(run)stop();}
  function interrupt(e){if(run&&!panel.contains(e.target))cancelPreview();}
  for(const name of ['pointerdown','wheel','keydown'])addEventListener(name,interrupt,true);
  panel.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return;}
    if(!['ArrowLeft','ArrowRight'].includes(e.key)||!panel.contains(e.target)||e.altKey||e.metaKey||e.ctrlKey)return;
    e.preventDefault();e.stopPropagation();
    const i=options.findIndex(o=>o[0]===mode),next=options[(i+(e.key==='ArrowRight'?1:3))%4][0];
    select(next);buttons.get(next).focus();
  });
  function frame(S){
    if(pending&&S.story.board&&S.places.length&&S.areas?.length&&S.full&&app.opened){
      const id=pending;pending=null;open(id,S);
    }
    if(!mode)return;
    if(S.story!==scope||S.base!=='streets'||S.story.routes){close();return;}
    director.resetIdle();
    const bar=$('#av-bar'),r=bar.getBoundingClientRect();
    const x=S.w<=760?8:Math.max(S.view.x+2,r.left),y=r.height?r.top:Math.max(10,S.view.y-18);
    panel.style.left=x+'px';panel.style.top=y+'px';panel.style.maxWidth=(S.w-x-9)+'px';
    panel.classList.toggle('tight',S.w-x<600);panel.classList.toggle('short',S.w-x<505);
    panel.classList.toggle('mini',S.w-x<435);
    panel.hidden=!!(window.geography?.active()||window.stationZoom?.active()||!$('#card').hidden||
      !$('#index').hidden||!$('#av-panel').hidden||S.w<=760&&document.body.classList.contains('av-unfold'));
    // During startup the route drawer and timeline settle after the first map frame.
    // Refit a parked overview only. The first pan or zoom releases it.
    if(!run&&S.cam.free&&stage&&S.cam.k===stage.k&&S.cam.x===stage.x&&S.cam.y===stage.y)fitStage(S);
    if(run){
      const {at,start,dest}=run,u=(performance.now()-at)/1000;
      const phase=clamp(Math.min((u-.6)/3.1,(7.9-u)/3.1),0,1),t=phase*phase*(3-2*phase);
      const k=start.k*(.64/start.k)**t;
      Object.assign(S.cam,{x:mix(start.x,dest.x,t),y:mix(start.y,dest.y,t),k,free:true});
      if(u>=7.9){stop();fitStage(S);}
    }
    const value=S.cam.k.toFixed(2)+'×';if(scale.textContent!==value)scale.textContent=value;
  }
  const tags=new Map(),canvas=document.createElement('canvas').getContext('2d');
  function clear(){if(tags.size){tags.clear();layer.replaceChildren();}layer.hidden=true;}
  function curve(lo,hi,x){const t=clamp((x-lo)/(hi-lo),0,1);return t*t*(3-2*t);}
  function streets(k){return curve(.315,.48,k);}
  function region(S,a){
    const points=a.places.map(id=>S.at(id)).filter(Boolean);
    if(!points.length)return;
    const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
    const left=Math.min(...xs)-74,right=Math.max(...xs)+74,top=Math.min(...ys)-52,bottom=Math.max(...ys)+64;
    const width=right-left,height=bottom-top;
    const cx=(left+right)/2,cy=(top+bottom)/2;
    let x=cx,y=cy,angle=0;
    if(mode==='roads'&&points.length>1){
      // Regression through the stops of the district. Keep type upright even on steep roads.
      let xx=0,xy=0;
      for(const p of points){xx+=(p.x-cx)**2;xy+=(p.x-cx)*(p.y-cy);}
      angle=clamp(Math.atan2(xy,Math.max(1,xx)),-.48,.48);
      y=clamp(points.reduce((sum,p)=>sum+p.y,0)/points.length,top+14,bottom-14);
    }
    if(mode==='focus'){
      // A fixed map-coordinate gap between stops rather than an offset from any one pin.
      let best=-Infinity;
      for(const u of [.5,.35,.65,.2,.8])for(const v of [.5,.3,.7]){
        const px=left+width*u,py=top+height*v;
        let room=Math.min(px-left,right-px,py-top,bottom-py);
        for(const p of points)room=Math.min(room,Math.hypot(p.x-px,p.y-py));
        const score=room-.16*Math.hypot(px-cx,py-cy);
        if(score>best){x=px;y=py;best=score;}
      }
    }
    return {x,y,left,right,angle,width,height,count:points.length};
  }

  function tag(a){
    const title=el('b',{dir:'auto'}),detail=el('small',{dir:'auto'});
    const t={title,detail,opacity:0};
    const b=t.button=control('','',()=>{stop();director.focus(t.dest);},title,detail);
    b.onpointerenter=e=>{if(e.pointerType==='mouse')t.hover=true;};
    b.onpointerleave=()=>{t.hover=false;};
    b.dataset.area=a.id;b.hidden=true;layer.append(b);tags.set(a.id,t);
    return t;
  }
  function overlaps(a,b,gap=3){
    return Math.abs(a.x-b.x)<a.w+b.w+gap&&Math.abs(a.y-b.y)<a.h+b.h+gap;
  }
  function label(S,a,files,target,stops){
    const g=region(S,a);
    if(!g)return;
    const t=tags.get(a.id)||tag(a);
    if(!stops.length)return;
    const active=stops.find(id=>['drive','step'].includes(S.story.latest(id,S.t)?.op));
    const reached=stops.filter(id=>S.story.arrived(id,S.t)).length;
    const n=stops.reduce((sum,id)=>sum+(files.get(id)?.size||0),0);
    const title=S.g.areas.get(a.id)?.title||a.title;
    const full=reached+'/'+stops.length+' reached'+(n?' · '+n+(n===1?' file':' files'):'');
    t.dest=active||stops.find(id=>!S.story.over(id,S.t))||stops.at(-1);
    const districtMode=district(),road=mode==='roads',focus=mode==='focus';
    const k=S.cam.k,compact=S.view.w<440;
    const amount=districtMode?lift(k):0,near=amount>.65;
    const [wx,wy]=districtMode?anchor(S,g.left,g.right,g.y-g.height/2,g.y+g.height/2):[g.x,g.y];
    const [sx,y]=S.cam.screen(wx,wy,S.view);
    const weight=active||near?700:road?550:600;
    const priority=!!active||stops.includes(target);
    const main=Math.min(1,Math.sqrt(g.count/8));
    const base=districtMode?9.8+2.1*main:road?10.8+1.7*main:12.5+3.4*main;
    const size=Math.round(4*mix(base+(active?1.4:0)+curve(.12,.32,k)*1.5,12,amount))/4;
    const spacing=districtMode?(1-amount)*clamp((g.width*k-title.length*size*.6)/Math.max(1,title.length),.85,2.4):road ? .08 : .04;
    const name=districtMode&&!near?title.toLocaleUpperCase():title;
    const detail=focus?full:reached+'/'+stops.length+(n?' · '+n+(n===1?' file':' files'):'');
    const key=[mode,compact,near,title,active,full,size,spacing.toFixed(1)].join('/');
    if(t.key!==key){
      t.key=key;
      const b=t.button;
      b.classList.toggle('now',!!active);
      b.setAttribute('aria-label',title+' · '+full+(active?' · Driving':''));
      t.title.textContent=name;t.detail.textContent=detail;
      t.title.style.fontSize=size+'px';t.title.style.fontWeight=weight;
      t.title.style.letterSpacing=spacing.toFixed(1)+'px';
      canvas.font=weight+' '+size+'px Rubik, sans-serif';
      let w=canvas.measureText(name).width+spacing*name.length;
      // Fold long district names into two balanced lines within their own area.
      let lines=1;
      if(!near&&(!road||compact)&&w>(active?155:105)&&name.includes(' ')){
        const words=name.split(' ');let best=w,pair=[];
        for(let i=1;i<words.length;i++){
          const parts=[words.slice(0,i).join(' '),words.slice(i).join(' ')];
          const width=Math.max(...parts.map(p=>canvas.measureText(p).width+spacing*p.length));
          if(width<best){best=width;pair=parts;}
        }
        if(best<w*.83){w=best;lines=2;t.title.textContent=pair.join('\n');}
      }
      canvas.font='500 11px Rubik, sans-serif';
      t.w=Math.ceil(w+10);t.h=Math.ceil(size*1.14)*lines+4;
      t.dw=Math.ceil(canvas.measureText(detail).width+11);
    }
    // Large districts read from farther away. Small ones earn their place as space opens.
    const ratio=Math.max(g.width*k/t.w,g.height*k/t.h*.66);
    const scale=active||g.count>=6?1:focus?curve(.68,.94,ratio):curve(.30,.52,ratio);
    const alpha=districtMode?mix(scale,1,amount):scale*(1-curve(road ? .28 : .245,road ? .40 : .37,k));
    t.detail.style.opacity=String(1-curve(.18,.68,amount));
    const show=!near&&(!!active||focus||t.button===document.activeElement||t.hover);
    const rank=(active?1e5:0)+(t.button===document.activeElement?1e4:0)+(priority?500:0)+g.count*12+
      Math.min(8,g.width/200)+(t.opacity>.2?3:0);
    const x=near&&typeof names!=='undefined'
      ?sx+(clearTitle(S,wx,wy,t.w/(2*k),t.h/(2*k),g.left,g.right,names.keep)-wx)*k:sx;
    return {t,x,y,angle:g.angle,alpha,rank,show,active,
      left:sx+(g.left-wx)*k,right:sx+(g.right-wx)*k};
  }
  function paint(S,target){
    if(!native(S)||mode&&panel.hidden){clear();return;}
    if(district()&&S.cam.k>=threshold){
      // Keep the nodes while zoomed in so the return journey starts at full opacity.
      layer.hidden=true;return;
    }
    if(S.cam.k>=.51&&layer.hidden)return;
    layer.dataset.mode=mode||'district';
    const v=mapMotion.full()?{x:0,y:0,w:S.w,h:S.h}:S.view;
    const files=new Map();
    for(const e of S.story.assets||[])if(e.t<=S.story.t0+S.t){
      if(!files.has(e.o.id))files.set(e.o.id,new Set());
      files.get(e.o.id).add(e.asset?.name??e.n);
    }
    const placed=[],protectedBoxes=[];
    for(const el of document.querySelectorAll('#label-options,#av-bar,#av-status,#av-inset,#card,#words,#av-panel,#wayz-nav,#av-wide:not([hidden]),.wl-pin:not([hidden]),#side,#dream:not([hidden]),#stops:not([hidden]),#av-dashboard')){
      const r=el.getBoundingClientRect();
      if(r.width&&r.height&&getComputedStyle(el).visibility!=='hidden')protectedBoxes.push({x:r.left+r.width/2,y:r.top+r.height/2,w:r.width/2,h:r.height/2});
    }
    for(const [wx,wy,,,box] of S.hits||[])if(box?.status){
      const [x,y]=S.cam.screen(wx,wy,S.view);protectedBoxes.push({x,y,w:box.w*S.cam.k,h:box.h*S.cam.k,caption:true});
    }
    // As individual street names come into focus, give their painted bounds priority.
    if(streets(S.cam.k)>.12&&typeof names!=='undefined'){
      for(const {box:[l,u,r,d]} of names.items){
        const [x,y]=S.cam.screen((l+r)/2,(u+d)/2,S.view);
        protectedBoxes.push({x,y,w:(r-l)*S.cam.k/2,h:(d-u)*S.cam.k/2});
      }
    }
    // A finish flag is drawn outside the colored block. Count it with its assigned region.
    const members=new Map();
    for(const p of S.g.places.values()){
      if(!p.in)continue;
      if(!members.has(p.in))members.set(p.in,[]);
      members.get(p.in).push(p.id);
    }
    const rows=S.areas.map(a=>label(S,a,files,target,a.incoming?a.places:members.get(a.id)||[]))
      .filter(Boolean).sort((a,b)=>b.rank-a.rank);
    const current=new Set(rows.map(r=>r.t));
    for(const [id,t] of tags)if(!current.has(t)){t.button.remove();tags.delete(id);}
    let visible=0;
    for(const r of rows){
      const {t,y,angle}=r,b=t.button;
      const sn=Math.abs(Math.sin(angle)),cs=Math.cos(angle);
      // Keep each name fixed to its ground. Drop the count before dropping an active name.
      let show=r.show,w,rect,room,x;
      for(;;){
        w=show?Math.max(t.w,t.dw):t.w;
        const h=t.h+(show?14:0);
        x=r.x;
        rect={x,y:y+(show?7:0),w:(cs*w+sn*h)/2,h:(sn*w+cs*h)/2};
        // In a long, thin active region, center on the stretch clear of the driver caption.
        // The anchor always remains inside the region, even if the caption moves.
        if(r.active&&Math.abs(angle)<.04){
          for(const q of protectedBoxes){
            if(!q.caption||!overlaps(rect,q,3))continue;
            const l=q.x-q.w-rect.w-4,h=q.x+q.w+rect.w+4;
            const lo=Math.max(r.left+Math.min(rect.w,(r.right-r.left)*.28),v.x+rect.w+2);
            const hi=Math.min(r.right-Math.min(rect.w,(r.right-r.left)*.28),v.x+v.w-rect.w-2);
            if(l>=lo&&l<=hi&&(h>hi||x-l<=h-x))x=l;
            else if(h<=hi&&h>=lo)x=h;
            rect.x=x;
          }
        }
        room=Math.min(x-v.x-rect.w,v.x+v.w-x-rect.w,rect.y-v.y-rect.h,v.y+v.h-rect.y-rect.h);
        for(const p of protectedBoxes){
          room=Math.min(room,Math.max(Math.abs(p.x-x)-p.w-rect.w,Math.abs(p.y-rect.y)-p.h-rect.h));
        }
        if(!show||room>=2)break;
        show=false;
      }
      // A little hysteresis prevents two neighbours trading places as the camera slows.
      const pad=t.opacity>.25?2:6;
      const free=room>=1&&!placed.some(q=>overlaps(rect,q,pad));
      const alpha=free&&r.alpha>=(t.opacity>.25 ? .18 : .44)?r.alpha:0;
      if(alpha>.12)placed.push(rect);
      const factor=motion.matches?1:1-Math.exp(-S.dt/(alpha>t.opacity ? .105 : .068));
      t.opacity=district()&&S.cam.k>.31&&free?alpha:mix(t.opacity,alpha,factor);
      if(t.opacity<.035&&alpha<.035){b.hidden=true;t.hover=false;continue;}
      visible++;b.hidden=false;
      const pos='translate('+x.toFixed(2)+'px,'+y.toFixed(2)+'px) rotate('+angle.toFixed(4)+'rad) translate(-50%,-50%)';
      b.style.transform=pos;b.style.opacity=t.opacity.toFixed(3);
      b.style.width=w+'px';b.style.height=t.h+'px';
      const enabled=free&&t.opacity>.35;
      b.style.pointerEvents=enabled?'auto':'none';b.tabIndex=enabled?0:-1;
      t.detail.hidden=!show;
    }
    layer.hidden=!visible;
  }
  return {open,close,visible,frame,native,heading,clearTitle,streets,paint,clear,cancelPreview};
})();
