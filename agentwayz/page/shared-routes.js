/* Selected drives share the Streets canvas and DriveTime. A combined view exists
   in this tab only. It never becomes a writable board or a new subscription. */
'use strict';
window.sharedRoutes=(()=>{
  const make=(tag,cls,text='')=>el(tag,{className:cls,textContent:text});
  const button=(text,fn,cls='')=>el('button',{type:'button',className:cls,textContent:text,onclick:fn});
  const picker=$('#route-picker'), dialog=make('dialog','sr-picker');
  const bar=make('nav','sr-bar'), list=make('div','sr-list'), popup=make('aside','sr-pop');
  const off=()=>!app.story?.routes;
  bar.ariaLabel='Shared route controls';dialog.ariaLabel='Choose routes';
  document.body.append(bar,list,popup,dialog);
  const choose=button('Routes',()=>select(),'sr-primary'), replay=button('Replay together',playTogether);
  const follow=button('Follow agents',()=>camera('auto'));
  const notice=make('span','sr-note');
  bar.append(choose,button('Fit all',()=>camera('overview')),follow,replay,notice,button('Return to drive',close,'sr-close'));
  const geoButton=button('Routes',()=>select(),'sr-choose');
  $('.geo-top').append(geoButton);geoButton.hidden=true;
  picker.onclick=()=>select();
  const key='wayz-shared-selection';
  const palette=driveTimeline.agentColors;
  let opened=false,session=0,catalog={groups:{},labels:{}},routes=[],previous=null,timer;
  let focus='',auto=false,selected='',hits=[],tipKey='',revision=0,first=true,loaded=false,change=0;
  let cam=new Camera(),view,places=[],flyers=new Map(),dimension='';
  const active=()=>!off();
  const color=i=>palette[i%palette.length];
  const local=k=>k.startsWith('b-');
  const routeKey=r=>r.key;
  const clampMax=12;
  const localTitle=s=>s?.graph(1e12).title||s?.id||'';
  const label=k=>local(k)?localTitle(app.boards.get(k.slice(2))):catalog.labels[k];
  const choices=()=>[...Object.keys(catalog.labels),...[...app.boards.keys()].map(id=>'b-'+id)];
  function saved(){
    try{return JSON.parse(localStorage.getItem(key)||'[]');}catch{return [];}
  }
  async function query(path){
    const res=await fetch('/routes/'+path,{cache:'no-store',headers:{'X-Wayz-Key':window.LIVE},signal:AbortSignal.timeout(4500)});
    if(!res.ok)throw Object.assign(Error('Route unavailable'),{status:res.status});
    return res.json();
  }
  function available(S){
    const show=!!(S.story.board&&app.opened&&able('routes'));
    picker.hidden=geoButton.hidden=!show;
    if(!show)return;
    $('#which').hidden=false;
    if(!opened&&startPanel==='routes'){
      opened=true;
      select(startRoutes||'');
    }
  }
  async function select(link=null){
    if(!able('routes'))return;
    const turn=++change;
    let failed=false;
    try{catalog=await query('catalog');}catch{failed=true;}
    if(turn!==change||!able('routes'))return;
    const all=choices(),valid=ks=>Array.isArray(ks)?[...new Set(ks.filter(k=>all.includes(k)))].slice(0,clampMax):[];
    let def=valid(active()?routes.map(routeKey):saved());
    if(link){
      const asked=link[0]==='~'?link.slice(1).split(',').map(k=>{try{return decodeURIComponent(k);}catch{return '';}}):catalog.groups[link];
      if(Array.isArray(asked)&&asked.length&&valid(asked).length===asked.length)return start(asked);
      failed=true;
    }
    if(!def.length)def=valid(Object.values(catalog.groups)[0]||['b-'+app.board]);
    const picked=new Set(def);
    const head=make('div','sr-head'), filter=el('input',{type:'search',placeholder:'Find a route',ariaLabel:'Find a route'});
    const scroll=make('div','sr-options'), presets=make('div','sr-presets'),foot=make('div','sr-head');
    const count=make('small',''), apply=button('Show on map',()=>{dialog.close();start([...picked]);},'sr-primary');
    head.append(make('strong','','Choose routes'),button('Close',()=>dialog.close()));
    function paint(){
      count.textContent=picked.size+' of '+clampMax+' selected';apply.disabled=!picked.size||picked.size>clampMax;
      for(const input of scroll.querySelectorAll('input')){
        input.checked=picked.has(input.value);
        input.disabled=!input.checked&&picked.size>=clampMax;
        input.closest('label').hidden=!label(input.value).toLowerCase().includes(filter.value.toLowerCase());
      }
    }
    for(const [name,keys] of Object.entries(catalog.groups)){
      presets.append(button(name,()=>{picked.clear();valid(keys).forEach(k=>picked.add(k));paint();}));
    }
    presets.append(button('Clear',()=>{picked.clear();paint();}));
    for(const isLocal of [false,true]){
      const group=all.filter(k=>local(k)===isLocal);
      if(!group.length)continue;
      scroll.append(make('h3','',isLocal?'Drives on this map':'Selected conversations'));
      for(const k of group){
        const input=el('input',{type:'checkbox',value:k});
        input.onchange=()=>{if(input.checked)picked.add(k);else picked.delete(k);paint();};
        scroll.append(el('label',{},input,el('span',{textContent:label(k),dir:'auto'})));
      }
    }
    filter.oninput=paint;foot.append(count,apply);
    dialog.replaceChildren(head,filter,presets,scroll,foot);
    if(failed)scroll.prepend(make('p','','Some selected routes are unavailable. Choose the routes you can see.'));
    paint();if(!dialog.open)dialog.showModal();
  }
  function rememberGroup(){
    const keys=routes.map(routeKey);
    try{localStorage.setItem(key,JSON.stringify(keys));}catch{}
    const preset=Object.keys(catalog.groups).find(k=>catalog.groups[k].join()===keys.join());
    const slug=preset||'~'+keys.map(encodeURIComponent).join(',');
    const hash='#streets/live/'+encodeURIComponent(app.board)+'/routes/'+slug;
    history.replaceState(null,'',hash);
    if(parent!==window)parent.postMessage({hash},OURS);
  }
  function start(keys){
    if(!keys.length)return;
    const token=++session;
    clearTimeout(timer);mapMotion.stop();mapMotion.setFull(false);
    geography.close();zoomLens.close();
    if(off()){
      previous=Object.fromEntries(['story','last','t','playing','pinned','speed','goto','follow','flyers','pos','flown'].map(k=>[k,app[k]]));
      app.flyers=new Map();app.pos=new Map();app.flown=new Set();
    }
    document.body.classList.add('sr-on');
    window.wayzNav?.panel('');
    routes=keys.map((k,i)=>({key:k,index:i,label:label(k),status:'loading',rows:[],version:'',url:''}));
    const story=new Live('shared-'+keys.join('.'));
    story.routes=routes;story.t0=Date.now()/1000;story.last=0;story.ops=[];
    app.story=story;app.t=0;app.pinned=true;setPlaying(true);speed();
    app.goto='';cam=new Camera();first=true;loaded=false;flyers.clear();hits=[];places=[];selected=focus=dimension=tipKey='';
    auto=false;popup.hidden=true;app.touched=performance.now();
    $('#time').style.setProperty('--sr-height',(routes.length*28+2)+'px');
    choose.textContent='Routes · '+routes.length+' ▾';
    list.replaceChildren(...routes.map(r=>{
      const wrap=make('div','sr-row'), b=button('',()=>locate(r.key)), title=make('b','',r.label);
      title.dir='auto';b.title='Focus on '+r.label;
      r.detail=make('span','');r.detail.dir='auto';r.health=make('small','');
      b.append(title,r.detail,r.health);r.control=b;
      wrap.style.setProperty('--sr-color',color(r.index));
      const link=r.link=el('a',{textContent:'↗',ariaLabel:'Open source · '+r.label,target:'_blank',rel:'noopener noreferrer'});
      wrap.append(b,link);return wrap;
    }));
    rememberGroup();
    refresh(token);
  }
  function close(){
    if(off())return;
    ++session;clearTimeout(timer);mapMotion.stop();
    document.body.classList.remove('sr-on');
    Object.assign(app,previous);previous=null;routes=[];flyers.clear();hits=[];list.replaceChildren();
    canvas.classList.remove('over');
    begin(app.story,app.t,true);
    popup.hidden=true;app.touched=performance.now();app.head=app.said='';setPlaying(app.playing);speed();remember();
  }
  function localEvents(s){
    return s.events.map(({n,t,o,kind,by})=>{
      const op=kind||o.op, item={n,t,op};
      if(op==='layer'||op==='layer_move'){item.id=o.id;item.detail=o.key;}
      if(['place','change','drop','drive','step','back','wait','block','arrive'].includes(op)){
        item.id=o.id;item.title=o.title;
        if(!['place','change','drop'].includes(op)){item.actor=o.who||by;item.text=o.text;}
      }
      return item;
    });
  }
  async function refresh(token){
    if(token!==session||off())return;
    await Promise.all(routes.map(async r=>{
      try{
        let data;
        if(local(r.key)){
          const s=app.boards.get(r.key.slice(2));if(!s)throw Error();
          const version=String(s.last);
          data={version,status:'map',label:localTitle(s),url:location.origin+'/#streets/live/'+encodeURIComponent(s.id)};
          if(version!==r.version)data.rows=localEvents(s);
        }else data=await query(r.key+'?known='+encodeURIComponent(r.version));
        if(token!==session)return;
        if(data.rows){r.rows=data.rows;revision++;}
        Object.assign(r,{status:data.status,label:data.label||r.label,url:data.url||'',version:data.version||r.version,
                         caption:data.caption,until:data.until,gap:data.gap});
      }catch(error){
        if(token!==session)return;
        r.status='unavailable';r.url='';r.caption='';
        if([403,404].includes(error.status)&&r.rows.length){r.rows=[];r.version='';revision++;}
      }
      if(r.url)r.link.href=r.url;else r.link.removeAttribute('href');
      r.link.title=r.url?'Open source':'Source unavailable';
    }));
    if(token!==session||off())return;
    if(!loaded||app.story.last!==revision)rebuild();
    loaded=true;timer=setTimeout(()=>refresh(token),document.hidden?4800:1500);
  }
  function rebuild(){
    const s=app.story,was=s.t0;
    const events=[];
    for(const r of routes){
      for(const e of r.rows){
        const id=e.id?r.key+'/'+e.id:'';
        const o={op:e.op,id,title:e.title,text:e.text};
        if(e.detail)o.key=r.key+'/'+e.detail;
        events.push({n:r.key+':'+e.n,seq:e.n,t:e.t,by:e.actor||r.label,route:r.index,o});
      }
      r.ordered=r.rows.slice().sort((a,b)=>a.t-b.t||a.n-b.n);
    }
    s.events=events.sort((a,b)=>a.t-b.t||a.route-b.route||a.seq-b.seq);
    s.t0=s.events[0]?.t||Date.now()/1000;
    if(!app.pinned)app.t=Math.max(0,app.t+(was-s.t0));
    s.last=revision;
    app.news=performance.now();
  }
  function playTogether(){
    if(off()||!loaded||!app.story.events.length)return;
    const start=routes.map(r=>r.ordered.find(e=>e.op==='drive'||e.op==='step')?.t).filter(Number.isFinite);
    const ends=routes.map(r=>r.ordered.findLast(e=>e.op==='arrive'||e.op==='step'||e.op==='drive')?.t).filter(Number.isFinite);
    const overlap=start.length===routes.length&&Math.max(...start)<Math.min(...ends);
    const at=overlap?Math.max(...start):app.story.t0;
    const a=Math.max(0,at-app.story.t0-1);
    const end=Math.max(...ends,app.story.events.at(-1).t)-app.story.t0;
    driveTimeline.replayRange(a,Math.max(a+30,end+3));camera('overview');
  }
  function camera(action){
    mapMotion.stop();cam.free=false;
    if(action==='auto'||action==='center')auto=!auto;else auto=false;
    focus=selected='';popup.hidden=true;
  }
  function locate(id){
    mapMotion.stop();cam.free=false;auto=false;
    const key=id.split('/')[0];
    focus=focus===key&&!id.includes('/')?'':key;
    selected=id.includes('/')?id:'';
    if(!selected)popup.hidden=true;
    tipKey='';
  }
  // Reduce the source as of the shared clock. A dropped or reopened stop can
  // never remain finished just because it was once reached.
  function snapshot(r,at){
    const stops=new Map(),people=new Map(),details=new Map();
    for(const e of r.ordered||[]){
      if(e.t>at)break;
      const p=stops.get(e.id);
      if(e.detail){details.set(e.detail,p);continue;}
      if(e.op==='drop'){stops.delete(e.id);continue;}
      if(e.op==='place'||e.op==='change'){
        if(!p&&e.op==='change')continue;
        const stop=p||{id:r.key+'/'+e.id,born:e.t,op:'open',title:'Waypoint'};
        if(e.title)stop.title=e.title;
        stops.set(e.id,stop);
      }else if(p&&['drive','step','arrive','wait','block','back'].includes(e.op)){
        p.op=e.op;p.at=e.t;p.text=e.text||'';p.actor=e.actor||r.label;
        if(e.op==='back'){p.op='open';p.since=0;continue;}
        p.since||=e.t;
        p.visited??=e.t;
        people.set(p.actor,p);
      }
    }
    for(const p of details.values())if(p)p.layers=(p.layers||0)+1;
    const points=[...stops.values()].sort((a,b)=>(a.visited??Infinity)-(b.visited??Infinity)||a.born-b.born);
    const actors=[];
    for(const name of people.keys()){
      const tasks=points.filter(q=>q.actor===name&&['drive','step','block','wait'].includes(q.op));
      const target=tasks.sort((a,b)=>b.at-a.at)[0]||points.filter(q=>q.actor===name&&q.op==='arrive').sort((a,b)=>b.at-a.at)[0];
      if(target)actors.push({name,p:target});
    }
    return {points,actors,stops};
  }

  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const set=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  const state={arrive:'Reached',step:'Driving',drive:'Driving',block:'Blocked',wait:'Waiting',open:'Planned'};
  const health={map:'On map',online:'Online',loading:'Connecting',offline:'Offline',manual:'Manual',paused:'Paused',unavailable:'Disconnected'};
  const driving=p=>p.op==='drive'||p.op==='step';
  const visible=(r,p)=>cam.screen(p.x,p.y,view);
  const shade=(r,p)=>p.op==='block'?'#ca4354':p.op==='wait'?'#ad6803':color(r.index);
  function arrange(w,h){
    const compact=w<=880,left=compact?20:256;
    const top=(compact?list:bar).getBoundingClientRect().bottom+14;
    const bottom=$('#time').getBoundingClientRect().top-12;
    view={x:left,y:top,w:Math.max(140,w-left-(compact?38:68)),h:Math.max(100,bottom-top)};
    const size=[w,h,top,bottom,routes.length].join(',');
    if(dimension===size)return;
    dimension=size;
    const width=Math.max(315,view.w-76),pitch=clamp(view.h/routes.length,102,218);
    for(const r of routes){
      const i=r.index, y=22+(i+.5)*pitch, sign=i%2?-1:1;
      const a=Math.min(pitch*.18,width*.07)*sign, shift=(i%3)*.048;
      const corners=[[0,0],[.09+shift,0],[.185+shift,-a],[.33+shift,-a],[.41+shift,a*.8],
                     [.605-shift,a*.8],[.715-shift,-a*.55],[.82,-a*.55],[.9-shift*.3,0],[1-shift*.3,0]];
      r.road=new Road(rounded(corners.map(([x,dy])=>[x*width+24,y+dy]),48));
    }
    places={x:0,y:0,w:width+76,h:pitch*routes.length+34};
  }
  function sample(r,at){
    // Binary search keeps quiet routes cheap even during long replays.
    const rows=r.ordered||[];
    let a=0,b=rows.length;
    while(a<b){const m=(a+b)>>1;if(rows[m].t<=at)a=m+1;else b=m;}
    if(!r.sample||r.sample.count!==a||r.sample.version!==r.version){
      r.sample={...snapshot(r,at),count:a,version:r.version};
    }
    return r.sample;
  }
  function position(r,at,dt,S){
    const {points,actors}=sample(r,at);
    const n=points.length;
    let done=0,progress=0;
    points.forEach((p,i)=>{
      p.k=n===1?.88:.045+.935*i/Math.max(1,n-1);
      Object.assign(p,r.road.point(p.k));
      if(p.op==='arrive'){done++;progress=Math.max(progress,p.k);}
    });
    for(const actor of actors){
      const {name,p}=actor,key=r.key+'|'+name;
      const from=points[points.indexOf(p)-1]?.k||0;
      const moving=driving(p),age=Math.max(0,at-p.since);
      // Position between recorded stops is illustrative. No inferred arrivals.
      const goal=moving?mix(from,p.k,.15+.7*(1-Math.exp(-age/15))):p.k;
      const old=flyers.get(key),animate=old&&app.playing&&!reduced.matches&&Math.abs(at-old.t)<120;
      const k=animate?mix(old.k,goal,1-Math.exp(-dt*5)):goal;
      const spot=r.road.point(k);
      flyers.set(key,{k,t:at});progress=Math.max(progress,k);
      if(Math.abs(k-goal)>.0001)S.moving=true;
      S.people.push({...spot,name,p,r,is:moving?'works':'rest'});
    }
    r.progress=progress;
    const latest=actors.map(a=>a.p).sort((a,b)=>b.at-a.at)[0];
    const current=points.filter(driving).sort((a,b)=>b.at-a.at)[0]||latest;
    const line=app.pinned&&r.caption&&r.until>at?r.caption:
      current?state[current.op]+' · '+current.title:n?'Planned · '+points[0].title:
      r.rows.length?'Before first stop':r.status==='loading'?'Loading…':'No data';
    set(r.detail,line);r.detail.title=line;
    set(r.control.firstChild,r.label);
    const status=health[r.status]+(r.gap?' · gap':'')+(n?'  ·  '+done+'/'+n+' reached':'');
    set(r.health,status);r.control.parentElement.dataset.state=r.status;
    r.control.setAttribute('aria-pressed',String(focus===r.key));
    S.done+=done;S.total+=n;
  }
  function aim(S){
    mapMotion.tick(S);
    if(cam.free)auto=false;
    const r=routes.find(r=>r.key===focus);
    const point=r?.sample.points.find(p=>p.id===selected);
    if(selected&&!point){popup.hidden=true;selected=tipKey='';}
    if(point)showStop(r,point);
    follow.setAttribute('aria-pressed',String(auto));
    if(cam.free)return;
    let bounds=places;
    if(r||auto){
      let group=S.people.filter(a=>r?a.r===r:driving(a.p));
      if(point)group=[point];
      else if(!group.length)group=r?r.sample.points:S.people;
      if(group.length){
        const xs=group.map(p=>p.x),ys=group.map(p=>p.y);
        const x=Math.min(...xs),y=Math.min(...ys),padX=Math.min(185,view.w*.28);
        bounds={x:x-padX,y:y-108,w:Math.max(...xs)-x+2*padX,h:Math.max(...ys)-y+172};
      }
    }
    S.gliding=cam.toward(bounds,view,S.dt,first||reduced.matches)>.3||S.gliding;
    first=false;
  }
  function showStop(r,p){
    const id=[p.id,p.op,p.title,p.at,p.layers,r.url].join('|');
    if(tipKey===id)return;
    tipKey=id;popup.hidden=false;
    const head=make('div','sr-head');
    head.append(make('strong','',r.label),button('×',()=>{popup.hidden=true;selected=tipKey='';},'sr-x'));
    const time=new Date((p.at||p.born)*1000).toLocaleString();
    const title=make('b','',p.title);title.dir='auto';
    popup.replaceChildren(head,title,make('small','',[p.actor,state[p.op],time].filter(Boolean).join(' · ')));
    if(p.layers)popup.append(make('p','sr-layers',p.layers+(p.layers===1?' clarification':' clarifications')+' · Details on source map'));
    if(p.text){const line=make('p','',p.text);line.dir='auto';popup.append(line);}
    if(r.url)popup.append(el('a',{href:r.url,textContent:'Open source ↗',target:'_blank',rel:'noopener noreferrer'}));
  }
  function ink(text,x,y,max,hue,pill=false){
    ctx.font='600 12px '+FACE;
    let name=text;
    if(ctx.measureText(name).width>max){
      let lo=0,hi=name.length;
      while(hi-lo>1){const m=(lo+hi)>>1;if(ctx.measureText(name.slice(0,m)+'…').width<max)lo=m;else hi=m;}
      name=name.slice(0,lo)+'…';
    }
    const w=ctx.measureText(name).width;
    ctx.textAlign='center';ctx.textBaseline='middle';
    if(pill){
      box(ctx,x-w/2-8,y-10,w+16,20,9);ctx.fillStyle=hue;ctx.fill();
      ctx.strokeStyle='#fff';ctx.lineWidth=1.6;ctx.stroke();
      ctx.fillStyle='#fff';
    }else{
      ctx.lineWidth=4;ctx.strokeStyle='#f8fbff';ctx.strokeText(name,x,y);
      ctx.fillStyle='#203253';
    }
    ctx.fillText(name,x,y);
  }
  function street(r,S){
    const hue=color(r.index),road=r.road;
    if(!r.sample.points.length)return;
    ctx.save();
    if(focus&&focus!==r.key)ctx.globalAlpha=.42;
    ctx.translate(view.x+view.w/2,view.y+view.h/2);ctx.scale(cam.k,cam.k);ctx.translate(-cam.x,-cam.y);
    const weight=clamp(cam.k,.68,1.4)/cam.k;
    ctx.lineCap=ctx.lineJoin='round';
    function stroke(shade,width,end=1){
      if(end<=0)return;
      road.trace(ctx,0,end);ctx.lineWidth=width*weight;ctx.strokeStyle=shade;ctx.stroke();
    }
    stroke('#34497644',16);stroke('#fff',13);stroke(hue+'25',9);
    ctx.setLineDash([6*weight,7*weight]);stroke(hue+'9e',3);ctx.setLineDash([]);
    stroke(hue,7,r.progress);
    ctx.restore();
    let last=-Infinity,number=0;
    const occupied=S.people.filter(a=>a.r===r).map(a=>visible(r,a)[0]);
    for(const p of r.sample.points){
      const [x,y]=visible(r,p);
      if(x<-70||x>S.w+70||y<0||y>S.h)continue;
      const chosen=selected===p.id,em=chosen||driving(p);
      const radius=em?9:clamp(road.length*cam.k/r.sample.points.length*.27,3.8,7);
      const paint=shade(r,p);
      ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fillStyle=p.op==='open'?'white':paint;ctx.fill();
      ctx.strokeStyle=p.op==='open'?paint:'#fff';ctx.lineWidth=2;ctx.stroke();
      if(p.op==='arrive'&&radius>5.3)tick(ctx,x,y,5,'white');
      if(em){
        ctx.beginPath();ctx.arc(x,y,12,0,Math.PI*2);ctx.lineWidth=2;ctx.strokeStyle=paint;ctx.stroke();
      }
      hits.push({x,y,p,r});
      if(p.layers){
        ink('▱ '+p.layers,x+23,y-15,56,'#7022bd',true);
        hits.push({x:x+23,y:y-15,p,r});
      }
      const max=innerWidth<=600?94:145;
      if(x-last>max+24&&occupied.every(u=>Math.abs(x-u)>max*.5+43)&&view.h/routes.length>91&&x>max/2+6){
        ink(p.title,x,y+(number++%2?-23:24),max,hue);last=x;
      }
    }
  }

  function draw(S){
    if(!Streets.town)Streets.build();
    ctx.fillStyle='#dfe6f1';ctx.fillRect(0,0,S.w,S.h);
    ctx.save();ctx.translate(view.x+view.w/2,view.y+view.h/2);
    ctx.scale(cam.k,cam.k);ctx.translate(-cam.x,-cam.y);
    Streets.backdrop(ctx,S);ctx.restore();
    ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
    for(const r of routes)street(r,S);
    const packed=[];
    for(const a of S.people){
      const [x,y]=visible(a.r,a);
      if(x<-80||x>S.w+80||y<-40||y>S.h+60)continue;
      const hue=color(a.r.index),k=Math.min(1,Math.max(.62,view.h/routes.length/100));
      let dx=0;
      while(packed.some(b=>Math.abs(b.y-y)<53*k&&Math.abs(b.x-x-dx)<54*k))dx+=58*k;
      packed.push({x:x+dx,y});
      if(dx){ctx.strokeStyle=hue;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+dx,y);ctx.stroke();}
      ctx.fillStyle='#fff';ctx.beginPath();ctx.ellipse(x+dx,y,17*k,8*k,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle=hue;ctx.lineWidth=2;ctx.stroke();
      const look=Streets.look;
      DRIVERS.genie(ctx,{x:x+dx,y,angle:0,scale:1.24*k,tier:a.r.index%3,seed:a.r.index+1,still:reduced.matches||!app.playing||a.is!=='works'},app.now,look);
      const name=a.name===a.r.label?a.r.label:a.name;
      ink(name,x+dx,y+18,innerWidth<700?75:130,hue,true);
      hits.push({x:x+dx,y:y-20*k,p:a.p,r:a.r,agent:true});
    }
    ctx.restore();
  }
  function frame(dt){
    const s=app.story,w=innerWidth,h=innerHeight;
    s.end=Math.max(.01,Date.now()/1000-s.t0,(s.events.at(-1)?.t||s.t0)-s.t0);
    app.t=app.pinned?s.end:Math.min(app.t,s.end);
    const at=s.t0+app.t;
    driveTimeline.paint({story:s,t:app.t});
    arrange(w,h);hits=[];
    const S=app.last={story:s,cam,view,w,h,dt,t:app.t,people:[],hits,done:0,total:0,marks:[],says:[]};
    for(const r of routes)position(r,at,dt,S);
    aim(S);draw(S);
    replay.disabled=!loaded||!s.events.length;
    const n=S.people.length;
    set(notice,n+' agent'+(n===1?'':'s')+' · '+S.done+'/'+S.total+' reached');
    set($('#caption b'),routes.length+' route'+(routes.length===1?'':'s')+' · '+notice.textContent);
    set($('#caption span'),app.pinned?'':'Replay');
    $('#tiers').hidden=true;
  }
  function hit(e){
    let best=Infinity,found=null;
    for(const h of hits){
      const d=Math.hypot(e.clientX-h.x,e.clientY-h.y)/(h.agent?28:14);
      if(d<1&&d<best){found=h;best=d;}
    }
    return found;
  }
  // mapMotion owns gestures on window capture. Do not let a click edit or
  // select a waypoint on the original drive concealed under the shared view.
  for(const name of ['pointerdown','pointermove','pointerup','pointercancel','dblclick','click']){
    canvas.addEventListener(name,e=>{
      if(off())return;
      if(name==='pointerdown')try{canvas.setPointerCapture(e.pointerId);}catch{}
      if(name==='pointermove')canvas.classList.toggle('over',!!hit(e));
      if(name==='click'){
        const h=hit(e);
        if(h)locate(h.p.id);else camera('overview');
      }
      e.stopImmediatePropagation();
    },true);
  }
  return {available,frame,camera,locate,active};
})();
