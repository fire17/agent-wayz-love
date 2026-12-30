/* A Home view of the drives already on the dashboard. No background discovery,
   cross-origin reads, raw prompts in browser storage, or automatic subscriptions. */
'use strict';
window.wayzHome=(()=>{
  const {text,btn}=director;
  const root=el('section',{id:'wayz-library',ariaLabel:'Agent Wayz Home',hidden:true});
  const wrap=(cls,...children)=>el('div',{className:cls},...children);
  let leaving=false;
  const active=()=>!root.hidden&&!leaving;
  const query=el('input',{type:'search',placeholder:'Find drives or agents',ariaLabel:'Search Home',dir:'auto'});
  const back=btn('Return to map',resume,'','←  Back to map');
  const mast=wrap('wh-mast',wayzNav.logo.cloneNode(true),text('Agent Wayz','strong'),back);
  const top=wrap('wh-top'),border=wrap('wh-tabs'),list=wrap('wh-list'),note=text('','p','wh-note');
  note.role='status';
  const tabs=wrap('wh-sections');
  const more=btn('Show more projects',()=>catalog(true),'','More projects');
  more.hidden=true;
  const screen=wrap('wh-screen');
  border.append(tabs,query);
  root.append(wrap('wh-content',mast,top,border,note,list,more),screen);document.body.append(root);
  let launched=false,tab='drives',model=[],last='',chosen='',version=0,timer,filterAt,returning=false,previous,viewing='',lastWrite=0;
  const read=k=>{try{return JSON.parse(localStorage.getItem('wayz-home:'+k));}catch{return null;}};
  const store=(k,value)=>{try{localStorage.setItem('wayz-home:'+k,JSON.stringify(value));}catch{}};
  let style=read('layout')==='list'?'list':'maps';
  const modes=wrap('wh-layout');
  modes.role='group';modes.ariaLabel='Home layout';
  for(const [value,label] of [['maps','Overviews'],['list','List']]){
    const control=btn(label,()=>{
      if(style===value)return;
      style=value;store('layout',value);layout();
      if(tab==='drives'||tab==='drivers')render();
    },'',label);
    control.dataset.layout=value;modes.append(control);
  }
  const summary=wrap('wh-summary',note,modes);
  list.before(summary);
  function layout(){
    list.classList.toggle('wh-grid',style==='maps');
    for(const b of modes.children)b.setAttribute('aria-pressed',String(b.dataset.layout===style));
  }
  layout();
  const cameraKey=s=>s.id+'@'+s.t0;
  function save(S,force=false){
    const flags=(S?.cam?.ready?1:0)|(app.pinned?2:0)|(S?.story?.board?4:0)|(S?.story?.routes?8:0)|
      (geography.active()?16:0)|(labelViews.visible()?32:0)|(stationZoom.active()?64:0)|(active()?128:0)|(force?256:0);
    const decision=LoveDrive.interaction.homeAction(1,flags,performance.now()-lastWrite);
    if(!decision)return;
    lastWrite=performance.now();
    const {x,y,k}=S.cam;
    const record=[S.story.id,S.story.t0,app.world.id,x,y,k,director.mode()];
    const key=JSON.stringify(record);
    if(key===last&&decision===2)return;
    last=key;
    store('last',record.slice(0,3));store(cameraKey(S.story),record);
  }
  function restore(S){
    const flags=(S.story===previous?1:0)|(S.story.board?2:0)|(S.cam.ready?4:0)|(app.pinned?8:0)|
      (app.goto?16:0)|(startPanel&&startPanel!=='home'?32:0);
    const decision=LoveDrive.interaction.homeAction(2,flags,0);
    if(!decision)return;
    previous=S.story;
    if(decision!==2)return;
    const r=read(cameraKey(S.story));
    if(!LoveDrive.interaction.homeCamera(S,app.world.id,r))return;
    Object.assign(S.cam,{x:r[3],y:r[4],k:r[5],free:true,ready:true});
  }
  addEventListener('pagehide',()=>save(app.last,true));
  addEventListener('pageshow',event=>{
    if(event.persisted&&active()&&!able('atlas'))close();
  });
  function tick(S){
    // The new canvas, controls and camera have all painted behind Home.
    if(leaving){leaving=false;root.hidden=true;root.inert=false;}
    if(!launched&&app.opened){
      launched=true;
      if(startPanel==='home'||startWorld==='home'||(!startBoard&&!startExample&&able('atlas'))){
        const r=read('last'),s=Array.isArray(r)&&app.boards.get(r[0]);
        returning=startRoutes==='return'&&history.length>1;
        const source=startBoard&&app.boards.has(startBoard)?startBoard:'';
        open(true,source||(s?.t0===r?.[1]?s?.id:''));
      }
    }
    if(!active())save(S);
    else if(Date.now()-filterAt>2300)refresh();
  }
  function homeURL(){
    const url=app.projectUrl;
    if(!/^http:\/\/127\.0\.0\.1:\d+\/#streets\/live\/[\w.-]*$/.test(url||''))return '';
    return url.replace('/#','/app.html#')+'/home/return';
  }
  // A standalone local viewer may be offered explicitly. This is a link only:
  // no key, board identifier, or fetch crosses the conversation boundary.
  function localDirectory(){
    const port=new URLSearchParams(location.search).get('dashboard');
    if(!/^\d{4,5}$/.test(port)||+port<1024||+port>65535||port===location.port)return null;
    return el('a',{href:'http://127.0.0.1:'+port+'/app.html#streets/live//home/return',
      target:'_top',referrerPolicy:'no-referrer',textContent:'All projects · Local dashboard on '+port+' ↗'});
  }
  function open(start=false,id=''){
    if(active())return;
    if(!start)save(app.last,true);
    if(!start&&!able('atlas')&&homeURL()&&!$('#say').value.trim()){
      window.top.location.assign(homeURL());return;
    }
    chosen=id||app.board;wayzNav.panel('');MENU.open(false);mapMotion.stop();
    root.hidden=false;document.body.classList.add('wayz-home');
    for(const n of document.body.children)if(n!==root&&!n.inert&&n.tagName!=='SCRIPT'){n.inert=true;n.dataset.whInert='';}
    root.scrollTop=0;query.value='';last='';viewing='';
    back.lastChild.textContent='×';
    tabs.replaceChildren();
    for(const [key,label] of [['drives','Drives'],['drivers','Driving now'],['projects','Projects'],['regions','Regions']]){
      if(!able('atlas')&&['projects','regions'].includes(key))continue;
      const b=btn(label,()=>choose(key),'',label);b.dataset.section=key;tabs.append(b);
    }
    if(able('routes'))tabs.append(btn('Show routes together',()=>{close();$('#route-picker').click();},'','Combine routes'));
    choose('drives');root.tabIndex=-1;root.focus({preventScroll:true});
    const hash='#'+app.world.id+'/live/'+chosen+'/home'+(returning?'/return':'');
    const fromDrive=start?history.state?.fromDrive:app.board;
    rememberURL(hash,{wayzHome:true,source:chosen,fromDrive,returning},!start);
  }
  function close(defer=false){
    if(!active())return;
    version++;clearTimeout(timer);
    if(observer)observer.disconnect();
    leaving=defer===true;root.inert=leaving;root.hidden=!leaving;
    screen.replaceChildren();
    document.body.classList.remove('wayz-home');
    for(const n of document.querySelectorAll('[data-wh-inert]')){n.inert=false;delete n.dataset.whInert;}
    if(history.state?.wayzHome||location.hash.endsWith('/home'))remember();
    director.resetIdle();app.touched=performance.now();
    $('#wayz-home').focus({preventScroll:true});
  }
  function resume(){
    const decision=LoveDrive.interaction.homeAction(3,(viewing?1:0)|(returning?2:0)|(history.state?.fromDrive===chosen?4:0),0);
    if(decision===1){viewing='';screen.replaceChildren();query.focus();return;}
    if(decision===2){history.back();return;}
    visit(chosen);
  }
  function visit(id,place=''){
    const s=app.boards.get(id);
    const action=LoveDrive.interaction.homeAction(5,(s?1:0)|(active()?2:0)|(history.state?.wayzHome?4:0)|
      (id!==chosen?8:0)|(s===app.story?16:0)|(parent!==window?32:0),0);
    if(!action)return;
    if(action&2)
      rememberURL('#'+app.world.id+'/live/'+id,null,true);
    returning=false;close(true);
    if(action&4){
      const r=read(cameraKey(s));
      if(r?.[2]&&WORLDS.some(w=>w.id===r[2]))setWorld(r[2]);
      show(id,s.ended||undefined);
    }else if(action&8){
      // Back changes the inner frame's address, not the enclosing page's.
      remember();
    }
    if(place){app.goto=place;if(app.last?.story===s)director.focus(place);}
  }
  addEventListener('popstate',event=>{
    const [,mode,id]=location.hash.slice(1).split('/');
    const action=LoveDrive.interaction.homeAction(4,(event.state?.wayzHome?1:0)|(mode==='live'?2:0)|
      (app.boards.has(id)?4:0)|(active()?8:0)|(app.board!==id?16:0),0);
    if(action===1){
      returning=!!event.state.returning;
      open(true,event.state.source);
    }else if(action===2)visit(id);
    else if(action===3)close(true);
  });
  root.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape')resume();});
  function choose(key){
    tab=key;version++;clearTimeout(timer);more.hidden=true;query.value='';
    if(observer)observer.disconnect();
    list.replaceChildren();note.textContent='';
    for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.section===key));
    query.placeholder=key==='projects'?'Find a project or product':key==='regions'?'Find saved maps':'Find drives or agents';
    refresh(true);
    if(tab==='projects')catalog();else if(tab==='regions')regions();
  }
  query.oninput=()=>{
    version++;clearTimeout(timer);
    if(tab==='projects')timer=setTimeout(()=>catalog(),210);
    else if(tab==='regions')regions();else render();
  };
  const match=(...fields)=>fields.join(' ').toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase());
  function describe(s){
    const t=s.now(),g=s.graph(t),people=s.people(t,app.pulse[s.id]||{}),drivers=wayzNav.driving(s,t,people);
    const states=new Map();
    for(const id of g.places.keys())states.set(id,s.latest(id,t)?.op);
    const count=kind=>[...states.values()].filter(a=>a===kind).length;
    const reached=count('arrive'),total=g.places.size,blocked=count('block'),waiting=count('wait');
    const status=s.ended?'Recorded':app.streamOffline?'Reconnecting':drivers.length?drivers.map(d=>d.name).join(', ')+' driving':
      blocked?blocked+' blocked':waiting?waiting+' waiting':total&&total===reached?'Complete':count('drive')+count('step')?'Last reported active':'No active driver';
    const visual=JSON.stringify([drivers.map(p=>p.place),Array.from(g.places,([id,p])=>[id,p.in,p.roads,states.get(id)])]);
    return {s,g,title:wayzNav.label(s,g),drivers,states,reached,total,status,people,visual,at:s.events.at(-1)?.t||0};
  }
  function refresh(reset=false){
    filterAt=Date.now();
    const boards=[...app.boards.values()];
    const key=[app.projectUrl,app.streamOffline,app.tracking,Math.floor(Date.now()/10000),...boards.map(s=>s.id+s.last+Object.values(app.pulse[s.id]||{}).map(a=>a.t))].join('/');
    if(key===last&&!reset)return;
    last=key;
    // Hold the reading order while Home is open, even when another drive reports.
    const prior=new Map(model.map((d,i)=>[d.s.id,i]));
    model=boards.map(describe).sort((a,b)=>reset?b.at-a.at:
      (prior.get(a.s.id)??Infinity)-(prior.get(b.s.id)??Infinity));
    const recent=model.find(d=>d.s.id===chosen)||model[0];
    if(!recent)return;
    const source=recent.title.replace(/^(Agent Wayz) (?:itself|· The full conversation)$/i,'$1');
    const isCurrent=!!chosen&&(!returning||!!startBoard);
    const topKey=JSON.stringify([recent.s.id,source,recent.status,recent.visual,isCurrent]);
    if(top.dataset.key!==topKey){
      top.dataset.key=topKey;
      const title=text(isCurrent?'Back to '+source:source,'h1');
      const hint=recent.reached+' of '+recent.total+' reached  ·  '+recent.status;
      const cta=btn('Resume last drive',resume,'','Resume  →');
      const block=wrap('wh-intro',text(isCurrent?'CURRENT SESSION':'LAST DRIVE','small'),title,text(hint,'p'),cta);
      const focused=top.contains(document.activeElement);
      top.replaceChildren(block,thumbnail(recent,true));
      if(focused)cta.focus({preventScroll:true});
      const action='Back to '+source;
      back.title=action;back.setAttribute('aria-label',action);
      title.title=title.textContent;
    }
    if(tab==='drives'||tab==='drivers')render();
  }
  // Keep only the canvases close to the viewport. A preview borrows Streets'
  // geometry but has its own camera and map bounds, independent of the drive.
  const previews=new WeakMap();
  const observer=typeof IntersectionObserver==='function'&&new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!target.isConnected)continue;
      if(!isIntersecting){target.replaceChildren();continue;}
      if(!target.childElementCount)drawPreview(target,previews.get(target));
    }
  },{root,rootMargin:'250px'});
  function thumbnail(d,hero=false){
    const preview=wrap('wh-preview');
    preview.setAttribute('aria-hidden','true');
    if(!d.total){preview.append(text('No waypoints yet','small'));return preview;}
    if(!observer||hero)drawPreview(preview,d);
    else {previews.set(preview,d);observer.observe(preview);}
    return preview;
  }
  function drawPreview(preview,d){
    try{paintPreview(preview,d);}
    catch(error){
      console.warn('Drive preview unavailable',error);
      preview.replaceChildren(text('Preview unavailable','small'));
    }
  }
  function paintPreview(preview,d){
    const w=720,h=324,c=el('canvas',{width:w,height:h}),ctx=c.getContext('2d');
    const g={...d.g,maps:d.g.maps.map(m=>({...m}))};
    const {spots,blocks,starts}=Streets.layout({story:d.s},g);
    if(!spots.size)return;
    const all=[...spots.values(),...starts.values()],xs=all.map(a=>a.x),ys=all.map(a=>a.y);
    const left=Math.min(...xs),top=Math.min(...ys),right=Math.max(...xs),bottom=Math.max(...ys);
    const k=Math.min((w-100)/(right-left||1),(h-84)/(bottom-top||1),2.5);
    const cam=Object.assign(new Camera(),{x:(left+right)/2,y:(top+bottom)/2,k});
    const view={x:0,y:0,w,h};
    ctx.translate(w/2,h/2);ctx.scale(k,k);ctx.translate(-cam.x,-cam.y);
    if(!Streets.town)Streets.build();
    ctx.save();ctx.globalAlpha=.78;Streets.backdrop(ctx,{cam,view,w,h});ctx.restore();
    const tints=['#ffd166','#ff9fb2','#8ecaff','#c4a7ff','#ffb37a','#7fe0d2','#f3a6e8','#b9d66b'];
    for(const a of blocks){
      const points=a.places.map(id=>spots.get(id)).filter(Boolean);
      if(!points.length)continue;
      const x=points.map(p=>p.x),y=points.map(p=>p.y);
      const l=Math.min(...x),t=Math.min(...y),px=Math.min(74,34/k),py=Math.min(54,33/k);
      ctx.fillStyle=tints[(a.order||0)%tints.length];ctx.globalAlpha=.38;
      box(ctx,l-px,t-py,Math.max(...x)-l+2*px,Math.max(...y)-t+2*py,Math.min(px,py));
      ctx.fill();
    }
    ctx.globalAlpha=1;ctx.lineCap='round';ctx.lineJoin='round';
    const active=new Set(d.drivers.map(p=>p.place));
    const color=id=>({arrive:'#10945c',drive:'#2261cf',step:'#2261cf',block:'#c34c39',wait:'#bb7505'})[d.states.get(id)]||'#8b9cb3';
    const edges=[];
    for(const p of g.places.values()){
      if(!spots.has(p.id)||p.incoming)continue;
      for(const id of p.roads.length?p.roads:['']){
        const a=id?spots.get(id):starts.get(p.map);
        if(a)edges.push([p.id,Streets.road({g,cam,view},a,spots.get(p.id))]);
      }
    }
    const size=clamp(21/Math.sqrt(spots.size),2.6,7);
    for(const base of [true,false])for(const [id,line] of edges){
      line.trace(ctx);ctx.strokeStyle=base?'#fff':color(id);
      ctx.lineWidth=(base?size+4:size)/k;ctx.stroke();
    }
    function point(p,r,col,stroke){
      ctx.beginPath();ctx.arc(p.x,p.y,r/k,0,Math.PI*2);
      ctx.fillStyle=col;ctx.fill();ctx.lineWidth=stroke/k;ctx.strokeStyle='white';ctx.stroke();
    }
    for(const p of starts.values())point(p,size*1.4,'#475ea5',2);
    for(const [id,p] of spots)point(p,size*1.75,color(id),2);
    for(const id of active)if(spots.has(id))point(spots.get(id),15,'#1763ed',5);
    preview.replaceChildren(c);
  }
  function tile(title,subtitle,detail,fn,live=false,drive){
    const b=el('button',{type:'button',className:'wh-row',onclick:fn});
    const name=wrap('wh-name',text(title,'strong'),text(subtitle,'small'));
    b.title=title;
    if(drive&&style==='maps'){
      b.classList.add('wh-drive');
      b.append(thumbnail(drive));
      name.append(text(detail,'span',live?'wayz-driving':''));
      b.append(name,text('›','b'));
    }else b.append(name,text(detail,'span',live?'wayz-driving':''),text('›','b'));
    return b;
  }
  function render(){
    const rows=[],live=tab==='drivers';
    for(const d of model){
      if(live){
        for(const p of d.drivers)if(match(p.name,d.title,d.g.places.get(p.place)?.title))
          rows.push({key:[d.s.id,p.name,p.place],d,title:p.name+' · '+d.title,subtitle:d.g.places.get(p.place)?.title||'Driving',detail:'Follow',place:p.place});
      }else if((d.s.id!==chosen||query.value.trim())&&match(d.title,...d.people.map(p=>p.name))){
        const date=new Date(d.at*1000).toLocaleDateString([], {month:'short',day:'numeric'});
        rows.push({key:[d.s.id],d,title:d.title,subtitle:d.reached+' of '+d.total+' reached · '+date,detail:d.status});
      }
    }
    const type=query.value.trim()?' result':' other drive';
    note.textContent=rows.length?rows.length+(live?' driving':type+(rows.length===1?'':'s')):
      query.value?'No matches':live?'No fresh driving reports.':'No other drives yet.';
    if(wayzNav.readOnly())note.textContent+='  ·  Read-only dashboard';
    if(!able('atlas')&&!query.value&&!live)note.textContent='This page follows one conversation.';
    const keep=new Map(Array.from(list.children,n=>[n.dataset.key,n]));
    const next=[];
    if(!able('atlas')){
      const link=homeURL()?el('a',{href:homeURL(),target:'_top',textContent:'Open all projects in Agent Wayz ↗'}):localDirectory();
      if(link){
        link.onclick=e=>{
          if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button)return;
          e.preventDefault();
          // Update the history entry without showing the drive on the way out.
          remember();window.top.location.assign(link.href);
        };
        link.dataset.key=link.href;
        next.push(keep.get(link.href)||link);
      }
    }
    for(const {key,d,title,subtitle,detail,place} of rows){
      const id=JSON.stringify(key),stamp=JSON.stringify([style,title,subtitle,detail,d.visual]);
      let b=keep.get(id);
      if(!b||b.dataset.stamp!==stamp){
        b=tile(title,subtitle,detail,()=>visit(d.s.id,place),d.drivers.length>0,d);
        b.dataset.key=id;b.dataset.stamp=stamp;
      }
      next.push(b);
    }
    const wanted=new Set(next),focused=document.activeElement;
    for(const child of Array.from(list.children))if(!wanted.has(child)){
      const preview=child.querySelector('.wh-preview');
      if(observer&&preview)observer.unobserve(preview);
      child.remove();
    }
    next.forEach((b,i)=>{
      if(list.children[i]!==b)list.insertBefore(b,list.children[i]||null);
      if(focused!==b&&focused?.dataset.key===b.dataset.key)b.focus({preventScroll:true});
    });
  }
  let offset=0;
  async function catalog(append=false){
    const request=++version;
    more.hidden=true;
    if(!append){offset=0;list.replaceChildren();}
    note.textContent='Finding projects…';
    try{
      const response=await geography.library('catalog',{kind:'Ours',basis:'activity',q:query.value,offset,limit:40});
      if(version!==request)return;
      note.textContent=response.total?response.total+(response.total===1?' result':' projects and products'):query.value?'No matches.':'No projects indexed yet.';
      for(const c of response.rows)list.append(tile(c.name,[c.badge,c.stamp||c.ownership].filter(Boolean).join(' · '),c.kind,()=>embed(c)));
      if(response.scan?.scanning){
        note.textContent+=' · Finding projects…';
        if(!append)timer=setTimeout(()=>{if(request===version)catalog();},2200);
      }
      offset+=response.rows.length;
      more.hidden=!response.rows.length||offset>=response.total;
      if(!response.total)list.append(btn('Browse Atlas',()=>embed(),'','Browse Atlas'));
    }catch{if(version===request)retry(catalog);}
  }
  async function regions(){
    const request=++version;note.textContent='Reading saved maps…';
    try{
      const data=await geography.library('data');
      if(version!==request)return;
      const maps=data.maps.filter(m=>match(m.name,...m.nodes.map(n=>n.name)));
      note.textContent=maps.length?maps.length+' saved maps':'No matching maps';
      list.replaceChildren(...maps.map(m=>tile(m.name,m.nodes.length+' places','Open',()=>embed(null,m.id))),
        btn('Explore regions on the map',()=>{close();director.explore('places');geography.open('regions');},'','Explore regions on the map ↗'));
    }catch{if(version===request)retry(regions);}
  }
  function retry(fn){note.textContent='Atlas is unavailable.';list.replaceChildren(btn('Retry',()=>fn(),'','Retry'));}
  function embed(project,region){
    const u=new URL('/atlas',location.origin);
    if(project)u.searchParams.set('project',project.id);
    u.hash=region||'discover';
    viewing=project?.name||'Atlas';
    screen.replaceChildren(wrap('wh-mast',btn('Back to Home',resume,'','←  Home'),text(viewing,'strong')),el('iframe',{title:'Project history',src:u.href}));
  }
  return {open,close,active,tick,restore,save};
})();
