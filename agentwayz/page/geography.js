/* The outer scale uses the same Atlas IDs and saved maps. Browsing never pins a source. */
'use strict';
window.geography=(()=>{
  const {btn,text}=director;
  const node=(cls,...kids)=>el('div',{className:cls},...kids);
  const root=el('section',{id:'av-geo',ariaLabel:'Projects and regions',hidden:true});
  const scene=node('geo-scene'),labels=node('geo-labels'),layer=el('canvas',{ariaHidden:'true'});
  const title=text('','strong'),back=btn('Back one level',()=>up(),'','‹ Back');
  const tabs=node('av-tabs'),search=el('input',{type:'search',ariaLabel:'Search geography',placeholder:'Search this map'});
  const plus=btn('Add region',()=>editRegion(),'','+ Region');
  const links=btn('Explore connections',()=>connections(),'','Connections');
  const editor=btn('Manage Atlas',()=>embed('',currentMap()?.id),'settings','Edit Atlas');
  const top=node('geo-top',btn('Return to drive',()=>director.go('auto'),'center','Return to drive'),tabs,search,links,plus,editor);
  const base=btn('Turn off experimental Evolutions',()=>window.evolutionMode.toggle(),'','Use base map');
  base.hidden=true;
  const clock=btn('Switch time scale',()=>option('clock'),'','');
  const light=btn('Toggle night map',()=>option('night'),'','');
  function option(which){
    const evo=experiment();if(!evo)return;
    evo.setOption(which);decor(evo);
    if(which==='clock'){
      const current=layout.find(p=>p.s.id===evo.selected());
      if(current){panX+=current.x*zoomLevel;}
      viewKey='';paint(false);
      const target=current&&layout.find(p=>p.s.id===current.s.id);
      if(target)panX-=target.x*zoomLevel;
    }
    dirty=true;render();
  }
  function decor(evo){
    root.classList.toggle('geo-lab',!!evo);
    root.classList.toggle('geo-night',!!evo?.night());
    document.body.classList.toggle('night-wayz',!!window.evolutionMode?.get()?.night());
    if(!evo){clock.remove();light.remove();return;}
    if(!clock.isConnected)top.insertBefore(clock,base);
    if(!light.isConnected)top.insertBefore(light,base);
    clock.textContent=evo.linear()?'Linear':'Focus week';
    clock.title=evo.linear()?'Linear time · switch to expanded week':'// marks the change of scale · switch to linear time';
    light.textContent=evo.night()?'☀ Day':'☾ Night';
    light.setAttribute('aria-pressed',String(evo.night()));
    clock.setAttribute('aria-pressed',String(evo.linear()));
  }
  const experiment=()=>page==='drive'?window.evolutionMode?.get():null;
  const note=text('','span'),info=node('geo-info',back,title,note);
  let labShelf='';
  const directory=btn('Browse all dated projects',()=>shelf(labShelf==='all'?'':'all'),'','All projects');
  const review=btn('Review uncertain sessions',reviewSessions,'','Review');
  const shelves=node('geo-index',directory,review);
  function shelf(next){
    labShelf=next;query=search.value=focusId='';loaded=0;
    experiment()?.pauseSelection();zoomLevel=1;panX=panY=0;showLayer(true);
  }
  const nav=node('geo-nav',btn('Zoom in on region',()=>zoom(1.4),'','+'),btn('Zoom out one level',()=>zoom(.72),'','−'),
    btn('Fit visible places',()=>fitPlaces(),'overview'));
  const veil=node('geo-modal'),reader=node('geo-reader');
  veil.hidden=reader.hidden=true;
  root.append(scene,top,info,nav,veil,reader);scene.append(layer,labels);document.body.append(root);
  const colours={Drive:'#255bd0',State:'#3754b3',County:'#8056bc',District:'#008290',City:'#c0781d',Project:'#145f9d',Product:'#078555',Map:'#24795c',Location:'#277771',Agent:'#c46938'};
  let context=false,contextFrame='',opaque=false;
  const covered=()=>opaque&&active()&&!!experiment();
  const active=()=>!root.hidden&&!context;
  let data={maps:[],cards:{},scan:{}},page='drive',path=[],things=[],zoomLevel=1,panX=0,panY=0,layout=[];
  let query='',token=0,poll=0,wait=0,loaded=0,total=0;
  let sourceCam=null,projected=null,dirty=true,flyOut=false,transfer=null,viewKey='',layerKey='';
  let measure={},pinCache=new Map(),badgeCache=new Map(),usedBadges=new Set();
  const saved=new Map(),stable=new Map(),trails=new WeakMap();
  const ribbon=node('geo-scale');scene.append(ribbon);
  // Date probe overlays the existing canvas. Hovering does not redraw the map,
  // move the camera, trigger a history fetch or interfere with a drag.
  const moment=text('','span'),guide=node('geo-moment',moment);
  guide.hidden=true;guide.setAttribute('aria-hidden','true');scene.append(guide);
  let cursor=null;
  const dayFormat=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'});
  const minuteFormat=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
  function leaveProbe(){cursor=null;guide.hidden=true;}
  function probe(e){
    const v=measure.timeline,y=e.clientY;
    if(!v||!active()||editing()||e.buttons||mapMotion.active()||e.clientX<v.left-5||e.clientX>v.right+5||
       y<v.top-10||y>v.bottom||(e.pointerType==='touch'&&y>v.top+28))return leaveProbe();
    const x=clamp(e.clientX,v.left,v.right);
    cursor={clientX:x,clientY:y,pointerType:e.pointerType};
    const evidence=experiment()?.nearby(layout,x,y);
    const date=(v.fine(x)?minuteFormat:dayFormat).format((evidence?.time??v.time(x))*1000);
    const value=evidence?date+'   ·   '+evidence.label:date;
    if(moment.textContent!==value)moment.textContent=value;
    // The readout sits below the calendar so it never clips a day digit.
    const labelY=v.top+(v.top<=measure.bar+25&&measure.w>=710&&!focusId?27:0);
    guide.style.transform='translate3d('+x+'px,'+labelY+'px,0)';
    guide.style.height='0px';
    const margin=evidence?Math.min(measure.w/2,218):67;
    moment.style.left=(clamp(x,margin,measure.w-margin)-x)+'px';
    guide.hidden=false;
  }
  scene.addEventListener('pointermove',probe);
  scene.addEventListener('pointerup',e=>{if(e.pointerType==='touch')probe(e);});
  scene.addEventListener('pointerleave',e=>{if(e.pointerType!=='touch')leaveProbe();});
  const viewId=()=>JSON.stringify([!!experiment(),labShelf,page,...path.map(p=>p.id),focusId,query,loaded]);
  let graph=Relations.build([]),edits=[],focusId='',suggest=true;
  const linkKey='wayz-map-links-v1';
  function restore(){
    try{
      const state=JSON.parse(localStorage.getItem(linkKey)||'{}');
      edits=Array.isArray(state.edits)?state.edits:[];
      suggest=state.suggest!==false;
    }catch{edits=[];suggest=true;}
  }
  addEventListener('storage',e=>{if(e.key===linkKey&&active()&&!editing()){restore();showLayer(false);}});

  const currentMap=()=>data.maps.find(m=>m.id===path[0]?.id);
  const can=()=>able('atlas');
  const editing=()=>!reader.hidden||!veil.hidden;
  const api=async (route,args={})=>{
    const link=new URL('/atlas/'+route,location.origin);link.searchParams.set('key',window.LIVE);
    const edit=route==='edit';
    if(!edit)for(const [key,value] of Object.entries(args))link.searchParams.set(key,value);
    const res=await fetch(link,edit?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)}:{});
    const result=await res.json();if(!res.ok)throw Error(result.error||'Atlas unavailable');return result;
  };
  function close(){
    window.wayzRainbow?.hide();
    labShelf='';leaveProbe();opaque=false;window.wayzEvolutions?.pause();
    if(root.hidden)return;
    context=false;contextFrame='';root.classList.remove('geo-context');
    root.hidden=true;token++;clearInterval(poll);clearTimeout(wait);reader.replaceChildren();veil.replaceChildren();
    sourceCam=projected=null;flyOut=false;viewKey=layerKey='';saved.clear();
    reader.hidden=veil.hidden=true;document.body.classList.remove('av-away');
  }
  function open(section='drives',from=null,fly=false){
    if(active())return;
    if(context){
      if(from&&!fly&&section==='drives'){
        context=false;root.classList.remove('geo-context');document.body.classList.add('av-away');
        centerOn(from,from.cam.k);render();load();return;
      }
      close();
    }
    root.hidden=false;document.body.classList.add('av-away');
    sourceCam=from;flyOut=fly;
    data={maps:[],cards:{},scan:{}};restore();choose('drive');
    const current=token;
    load().then(()=>{if(active()&&token<=current+1&&page==='drive'&&!query&&['regions','projects'].includes(section))choose(section);});
    poll=setInterval(()=>{
      if(editing()||document.hidden)return;
      if(!context){load();return;}
      if(experiment())return;
      for(const p of layout){
        if(p.s.here)continue;
        const s=app.boards.get(p.s.id);
        if(!s||p.s.trail?.rev===s.last)continue;
        const t=s.ended||s.now();
        p.s.trail=preview(s,s.graph(t),t);contextFrame='';
      }
    },2200);
  }
  function change(kind,p=[]){
    if(!sourceCam)mapMotion.stop();
    if(layerKey){
      if(page!=='drive'&&(zoomLevel<.7||zoomLevel>=2.4))saved.delete(layerKey);
      else saved.set(layerKey,{zoomLevel,panX,panY});
    }
    labShelf='';path=p;page=kind;focusId=query=search.value='';loaded=0;showLayer(true);
  }
  function choose(kind){
    if(!can()&&kind!=='drive')return;
    change(kind);
    if(kind==='projects'&&can()&&!data.scan.scanned&&!data.scan.scanning){
      data.scan.scanning=true;
      api('edit',{action:'scan'}).then(()=>load()).catch(e=>note.textContent=e.message);
    }
  }
  async function load(){
    if(!active())return;
    if(!can()){if(page==='drive')showLayer(false);return;}
    try{
      const before=data,result=await api('data',{known:before.token||''});
      if(!active()||editing()||before!==data)return;
      data=result.unchanged?{...before,scan:result.scan}:result;
      if(experiment()&&result.unchanged&&experiment().unchanged(app.boards))return;
      if(path.length&&page==='regions'&&!currentMap()){change('regions');return;}
      if(page==='drive'||data.rev!==before.rev||data.serial!==before.serial||data.token!==before.token||
        (page==='projects'&&(data.scan.total!==before.scan.total||data.scan.scanning!==before.scan.scanning)))showLayer(false);
    }catch(e){note.textContent=e.message;}
  }
  function driveNodes(){
    const list=[];
    for(const s of app.boards.values()){
      const t=s.ended||s.now(),g=s.graph(t);let reached=0,working=0,blocked=0;
      for(const id of g.places.keys()){
        const state=s.latest(id,t)?.op;
        if(state==='arrive')reached++;
        if(state==='block')blocked++;
        if(state==='drive'||state==='step')working++;
      }
      const here=s===app.story,mentions=new Map();
      for(const p of g.places.values())for(const word of Relations.names(p.title||''))mentions.set(word.toLowerCase(),p.title);
      list.push({id:s.id,name:g.title||s.id,type:'Drive',here,trail:preview(s,g,t),stamp:s.events.at(-1)?.t||0,born:s.t0,
        opens:[...g.places.values()].filter(p=>p.opens).map(p=>({id:p.opens,title:p.title})),mentions,
        files:(s.assets||[]).filter(e=>e.t<=s.t0+t).map(e=>e.asset),
        detail:reached+'/'+g.places.size+' reached'+(blocked?' · '+blocked+' blocked':working?' · '+working+' driving':''),
        sub:here?'Current drive':s.ended?'Replay':'Drive',ratio:reached/Math.max(1,g.places.size),working});
    }
    return list.sort((a,b)=>Number(b.here)-Number(a.here)||b.stamp-a.stamp);
  }
  function regionNodes(){
    const map=currentMap();
    if(!map)return data.maps.map(m=>({id:m.id,type:'Map',name:m.name,detail:m.nodes.filter(n=>n.type!=='Pin').length+' regions · '+m.nodes.filter(n=>n.type==='Pin').length+' pins'}));
    const parent=path.length>1?path.at(-1).id:'';
    return map.nodes.filter(n=>n.parent===parent||query&&n.name.toLowerCase().includes(query)).map(n=>{
      const card=data.cards[n.source],children=map.nodes.filter(c=>c.parent===n.id);
      if(!card)return {...n,detail:children.length+' inside',sub:n.type};
      const agents=(card.agents||[]).filter(a=>n.agents==null||n.agents.includes(a.id));
      const count=card.kind==='Drive'?card.events:card.files;
      return {...n,type:card.kind,card,agents,detail:card.error||agents.length+(agents.length===1?' agent':' agents')+' · '+(count??'…')+
        (card.kind==='Drive'?' event':' file')+(count===1?'':'s')};
    });
  }
  async function showLayer(fit){
    const id=++token;
    let list=[],heading='',hint='';
    const map=currentMap(),evo=experiment();
    if(evo)evo.start(app.story,api,()=>{if(active()&&experiment()&&!editing())showLayer(false);});
    if(page==='drive'&&window.wayzEvolutions&&window.evolutionMode?.eligible()){
      if(!base.isConnected)top.append(base);
      base.hidden=false;base.textContent=evo?'Use base map':'Try Evolutions';
      base.ariaLabel=evo?'Use base map':'Try experimental Evolutions';
    }
    else base.remove();
    decor(evo);
    const options=[['drive','Drives'],...(can()?[['projects','Projects'],['regions','Regions']]:[])];
    tabs.replaceChildren(...options.map(([k,label])=>{
      const b=btn(label,()=>choose(k),'',label);b.setAttribute('aria-pressed',String(k===page));return b;
    }));
    editor.hidden=plus.hidden=!can();back.hidden=!path.length;
    plus.lastChild.textContent=map?'+ Region':'+ New map';
    plus.ariaLabel=map?'Add region':'New region map';
    search.placeholder=page==='projects'?'Search all projects':'Search this map';
    if(page==='drive'){
      list=evo?evo.drives(app.story,app.boards,preview,data):driveNodes();heading='Drive overview';hint='Open a drive to follow its route';
    }else if(page==='regions'){
      list=regionNodes();heading=path.map(p=>p.name).join('  ›  ')||'Your regions';
      hint=map?'State  ›  County  ›  District  ›  City':'Saved Atlas maps';
    }else{
      if(fit)note.textContent='Finding projects…';
      const group=path[0]?.name||'';
      try{
        const args={kind:'Ours',basis:'activity',group,q:query,offset:loaded};
        const c=await api('catalog',args);
        if(!active()||id!==token)return;
        total=c.total;
        if(!group&&!query){
          list=Object.entries(c.groups).sort((a,b)=>b[1]-a[1]).map(([name,count])=>({type:'Location',name,id:name,
            detail:count+' project'+(count===1?'':'s'),sub:'Location'}));
          heading='Our projects';hint=total+' candidates · Grouped by location';
        }else{
          list=c.rows.map(s=>({type:s.kind,name:s.name,id:s.id,detail:s.stamp||s.ownership,sub:s.members?'Defined project':s.badge,card:s}));
          heading=group||'Project search';hint=total+' matches · Open for phases';
        }
        if(data.scan.scanning)hint+=' · Scanning…';
      }catch(e){if(id===token)note.textContent=e.message;return;}
    }
    const parentKey=map&&path.length>1?'pin:'+map.id+'/'+path.at(-1).id:'';
    graph=evo?evo.related(list,data,edits,suggest,query):
      Relations.build(list,{...data,parentKey},page==='drive'?edits:[],page==='drive'&&suggest);
    links.hidden=page!=='drive'||list.length<2;
    if(page==='drive'){
      list=graph.order;
      const count=graph.links.filter(e=>e.kind!=='suggestion').length;
      const match=graph.links.length-count;
      hint=count+' linked'+(match?' · '+match+' suggested':'')+' · Tap a link for its source';
      if(evo){heading='Lab districts';hint=evo.summary(graph);search.placeholder='Search projects and drives';}
      if(focusId&&graph.nodes.has(focusId)){
        list=[focusId,...graph.peers(focusId)].map(id=>graph.nodes.get(id));
        heading='Near '+list[0].name;back.hidden=false;
      }
    }
    if(query&&page!=='projects')list=list.filter(s=>page==='drive'&&!evo&&s.here&&window.wayzRainbow?.ready()||[s.name,s.detail,...(evo?[s.sub,s.search]:[s.id])].join(' ').toLowerCase().includes(query));
    const collection=evo?.universe();
    if(collection){
      const all=graph.order.filter(evo.dated);
      const current=all.filter(n=>n.xy);
      const rest=evo.reviewRows();
      list=list.filter(n=>n.name!=='Unassigned');
      if(labShelf==='all'||query||focusId){
        const dated=list.filter(evo.dated);
        if(dated.length)list=dated.sort((a,b)=>a.observed-b.observed||a.name.localeCompare(b.name));
        if(dated.length)graph.timeMembers=list;
        if(labShelf==='all'&&!focusId)heading='All projects';
      }else if(current.length)list=current;
      directory.textContent=labShelf==='all'?'‹ Overview':'All projects · '+all.length;
      review.textContent='Review · '+rest.filter(r=>!r.assigned).length;
      review.hidden=!rest.length;
      if(!shelves.isConnected)info.append(shelves);
    }else shelves.remove();
    // Keep the project being compared on every page of a branch.
    const rootProject=collection&&focusId&&list.find(n=>n.id===focusId&&evo.dated(n));
    if(rootProject)list=list.filter(n=>n!==rootProject);
    if(page!=='projects')total=list.length;
    const limit=collection&&(labShelf==='all'||query||focusId)?(innerWidth<710?8:12):page==='projects'&&(path.length||query)?Math.max(1,list.length):Math.max(1,total,list.length);
    if(loaded>=total&&loaded){loaded=0;return showLayer(true);}
    const first=page==='projects'?0:loaded;
    things=list.slice(first,first+limit);
    if(rootProject)things.unshift(rootProject);
    const paged=page!=='projects'||path.length||query;
    title.textContent=heading;note.textContent=hint;
    for(const b of info.querySelectorAll('.geo-more'))b.remove();
    if(paged&&total>limit){
      for(const dir of [-1,1]){
        const b=btn(dir<0?'Previous places':'More places',()=>{loaded+=dir*limit;showLayer(true);},'',dir<0?'‹':'›');
        b.className='geo-more';b.disabled=dir<0?!loaded:loaded+limit>=total;info.append(b);
      }
      note.textContent=(loaded+1)+'–'+Math.min(total,loaded+limit)+' of '+total+(rootProject?' related':'');
    }
    if(!paged&&list.length>limit){
      // Location clusters also support paging.
      total=list.length;things=list.slice(loaded,loaded+limit);
      const b=btn('More locations',()=>{loaded=(loaded+limit>=total?0:loaded+limit);showLayer(true);},'','Next locations');
      b.className='geo-more';info.append(b);
    }
    plus.hidden=!can()||page==='drive'||map?.nodes.find(a=>a.id===path.at(-1)?.id)?.type==='Pin';
    paint(fit);
  }
  function drill(n){
    const evo=experiment();
    if(evo&&n.lab&&!n.here){
      const p=layout.find(q=>q.s.id===n.id);
      if(!p&&evo.universe()&&evo.dated(n)){
        query=search.value=n.name.toLowerCase();focusId='';loaded=0;showLayer(true);
        const target=layout.find(q=>q.s.id===n.id);
        if(target)drill(target.s);
        return;
      }
      if(!p){
        query=search.value=focusId='';showLayer(true);
        const target=layout.find(q=>q.s.id===n.id);if(target)drill(target.s);
        return;
      }
      if(evo.selected()===n.id&&zoomLevel>2.1){connections(n.id);return;}
      evo.select(n);const k=measure.w<710?3.85:3.35;
      travel(k,-p.x*k,-p.y*k+12,560);
      return;
    }
    if(n.type==='Drive'&&!n.card||evo&&n.here){
      const p=layout.find(item=>item.s.id===n.id);
      if(p)enter(p,true);
      else if(evo&&app.boards.has(n.id)){levels.up=[];close();show(n.id);}
    }else if(n.type==='Location'||['Map','State','County','District','City'].includes(n.type)){
      if(page==='regions'&&query&&currentMap()){
        let a=n,p=[];
        while(a){p.unshift({id:a.id,name:a.name});a=currentMap().nodes.find(x=>x.id===a.parent);}
        change(page,[path[0],...p]);
      }else change(page,[...path,{id:n.id,name:n.name}]);
    }else if(n.card)inspect(n);
  }
  function up(){
    if(window.wayzRainbow?.escape())return;
    if(editing()){dismiss();return;}
    if(experiment()&&zoomLevel>1.32){fitPlaces();return;}
    if(experiment()&&(labShelf||query)){shelf('');return;}
    if(focusId){change('drive');return;}
    if(path.length)change(page,path.slice(0,-1));else director.go('auto');
  }
  function dismiss(){
    reader.hidden=veil.hidden=true;reader.replaceChildren();veil.replaceChildren();load();
  }
  function embed(ref='',mid=''){
    const u=new URL('/atlas',location.origin);
    if(ref)u.searchParams.set('project',ref);u.hash=mid||'discover';
    veil.hidden=true;
    const frame=el('iframe',{title:'Atlas on the map',src:u.href});
    reader.replaceChildren(node('geo-inline',btn('Return to regions',dismiss,'','‹ Back to geography'),text(ref?'Project history':'Atlas editor','b')),frame);
    reader.hidden=false;
  }
  function dialog(name,...fields){
    const body=node('geo-form',node('av-head',text(name,'h2'),btn('Close',dismiss,'close')),...fields);
    veil.replaceChildren(body);veil.hidden=false;return body;
  }
  const select=(options,value)=>{const s=el('select',{},...options.map(([v,l])=>el('option',{value:v,textContent:l})));s.value=value;return s;};
  function reviewSessions(){
    const evo=experiment();if(!evo?.universe())return;
    const rows=evo.reviewRows();
    const choices=[['','Leave in review'],...graph.order.filter(evo.dated).map(g=>[g.name,g.name]).sort((a,b)=>a[0].localeCompare(b[0]))];
    const body=dialog('Review sessions',text('Codex · only previews with no confirmed project. Choices stay in this browser for this snapshot.','p','av-hint'));
    const dates=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
    const activity=text('','p','av-hint'),note=text('','p','av-hint');
    const info=select(rows.map(r=>[String(r.index),dates.format(r.since*1000)+' · '+r.sent+' sent · '+r.calls+' actions'+(r.assigned?' ✓':'')]),String(rows.find(r=>!r.assigned)?.index??rows[0].index));
    const project=select(choices,'');
    info.ariaLabel='Session to review';project.ariaLabel='Assign to project';
    const current=()=>rows.find(r=>r.index===Number(info.value));
    const pick=()=>{
      const r=current();project.value=r.assigned;
      activity.textContent=dates.format(r.since*1000)+' – '+dates.format(r.last*1000)+' · '+r.windows+' active windows';
      note.textContent=r.assigned?'Assigned to '+r.assigned:'No project selected';
    };
    info.onchange=pick;pick();
    const apply=btn('Save local assignment',()=>{
      const r=current();
      try{evo.decision(r.index,project.value);}catch{note.textContent='Could not store this assignment';return;}
      r.assigned=project.value;
      info.selectedOptions[0].textContent=info.selectedOptions[0].textContent.replace(/ ✓$/,'')+(r.assigned?' ✓':'');
      note.textContent=r.assigned?'Assigned to '+r.assigned+' · saved locally':'Returned to review';
      stable.clear();viewKey='';showLayer(true);
    },'','Save locally');
    body.append(info,activity,project,apply,note);
  }
  function connections(id='',chosen=null){
    const drives=page==='drive';
    const evo=experiment();
    const a=graph.nodes.get(id)||graph.nodes.get(evo&&evo.selected())||graph.nodes.get(focusId)||(evo&&layout.length===1&&layout[0].s)||graph.order.find(n=>n.here)||graph.order[0];
    if(!a)return;
    const opts=graph.order.filter(g=>!evo||g.name!=='Unassigned').map(g=>[g.id,g.name]);
    const who=select(opts,a.id);
    who.ariaLabel='Connections for';who.onchange=()=>connections(who.value);
    const err=text('','small','av-error');
    const body=dialog('Connections',who,err);
    const save=(next,on=suggest)=>{
      try{localStorage.setItem(linkKey,JSON.stringify({edits:next,suggest:on}));}
      catch{err.textContent='Cannot save preferences in this browser.';return;}
      edits=next;suggest=on;
      showLayer(true);connections(a.id);
    };
    function revise(b,label){
      const pair=Relations.key(a,b);
      const next=edits.filter(e=>e.pair!==pair);
      if(label)next.push({pair,from:a.id,to:b.id,label});
      save(next);
    }
    if(evo&&evo.trackList(a).length&&a.id!==evo.selected()){
      body.append(btn('Explore conversation tracks',()=>{
        dismiss();
        if(!a.here){drill(a);return;}
        const target=layout.find(p=>p.s.id===a.id);
        if(target){
          evo.select(target.s);
          const k=measure.w<710?3.85:3.35;
          travel(k,-target.x*k,-target.y*k+12,560);
        }
      },'overview','View conversation tracks'));
    }
    if(evo)evo.details(a,body,d=>{
      dismiss();if(d.card){inspect(d);return;}
      if(app.boards.has(d.id)){levels.up=[];close();show(d.id);}
    },c=>{dismiss();embed(c.id);},n=>{dismiss();drill(n);});
    const list=graph.lookup.get(a.id)||[];
    if(!list.length)body.append(text('No known connections. Being active at the same time does not link two drives.','p','av-hint'));
    for(const e of [...list].sort((x,y)=>Number(y===chosen)-Number(x===chosen))){
      const direct=!!(evo&&e.from&&e.kind!=='shared')||e.kind==='opens'||e.kind==='dependency'||e.kind==='sequence'||e.kind==='manual';
      const row=node('geo-evidence');row.dataset.kind=e.kind;
      const from=graph.nodes.get(e.from),to=graph.nodes.get(e.to);
      const label=direct?from.name+' → '+e.label.toLowerCase()+' → '+to.name:
        evo&&e.kind==='shared'&&from&&to?from.name+' + '+to.name+' · Shared edits':e.label;
      row.append(text(label,'b'),text(e.reason,'p'));
      for(const other of e.ids.filter(k=>k!==a.id)){
        const b=graph.nodes.get(other);
        const controls=node('geo-pair',btn('Open '+b.name,()=>{dismiss();drill(b);},'',b.name+' ↗'));
        if(!experiment()&&e.kind==='suggestion')controls.append(btn('Confirm connection',()=>revise(b,'Related'),'','Confirm'),btn('Hide match',()=>revise(b,'hidden'),'','Hide'));
        if(!experiment()&&e.kind==='manual')controls.append(btn('Remove link',()=>revise(b,''),'','Remove'));
        row.append(controls);
      }
      body.append(row);
    }
    if(!drives)return;
    if(list.length)body.append(btn('Show this branch',()=>{
      dismiss();loaded=0;query=labShelf=search.value='';focusId=a.id;showLayer(true);
    },'center','Show this branch'));
    if(experiment()){
      body.append(text('Districts show proximity. Only documented links connect projects. Workspace-only records may be incidental. Search for other projects or drives.','p','av-hint'));
      return;
    }
    body.append(text('Link two drives','b'));
    const kinds=select(Relations.kinds.map(k=>[k,k]),'Related');
    const other=select([['','Select another drive'],...opts.filter(([k])=>k!==a.id)],'');
    kinds.ariaLabel='Relationship';other.ariaLabel='Other drive';
    const link=btn('Save connection',()=>{
      const b=graph.nodes.get(other.value);if(!b){err.textContent='Choose another drive.';return;}
      revise(b,kinds.value);
    },'','Save connection');link.className='av-primary';
    const check=el('input',{type:'checkbox',checked:suggest,onchange:()=>save(edits,check.checked)});
    body.append(kinds,other,link,el('label',{className:'av-toggle'},check,text('Suggest matches from drive and stop titles')),
      text('Solid links have evidence. Dotted links are suggestions. Your edits stay in this browser and never change the order of work.','p','av-hint'));
    const hidden=edits.filter(e=>e.label==='hidden'&&(e.from===a.id||e.to===a.id));
    if(hidden.length)body.append(btn('Restore hidden matches',()=>save(edits.filter(e=>!hidden.includes(e))),'','Restore hidden matches'));
  }
  function editRegion(){
    const map=currentMap(),parent=path.length>1?map?.nodes.find(n=>n.id===path.at(-1).id):null;
    const levels=['State','County','District','City'];
    const name=el('input',{maxLength:120,placeholder:map?'Region name':'Map name',ariaLabel:map?'Region name':'Map name'});
    const next=levels.indexOf(parent?.type)+1;
    const type=select(levels.slice(next).map(t=>[t,t]),levels[next]);type.ariaLabel='Region level';
    const help=text(map?'Inside '+(parent?.name||map.name):'An empty map starts with no tracking. Add regions at any level.','p','av-hint');
    const error=text('','p','av-error');
    const submit=btn('Save region',async()=>{
      submit.disabled=true;
      try{
        const nodes=map?[...map.nodes,{id:crypto.randomUUID(),type:type.value,parent:parent?.id||'',name:name.value,x:parent?parent.x+285:0,y:Math.max(-114,...map.nodes.map(n=>n.y))+114}]:[];
        const result=await api('edit',{action:'save',id:map?.id,rev:data.rev,name:map?.name||name.value,nodes});
        data=await api('data');dismiss();change('regions',map?path:[{id:result.id,name:name.value}]);
      }catch(e){error.textContent=e.message;}finally{submit.disabled=false;}
    },'',map?'Add region':'Create map');
    submit.className='av-primary';
    if(next===4)return dialog(parent.name,text('Cities hold projects, products and drives. Choose a project to pin here.','p','av-hint'),btn('Find projects',()=>{dismiss();choose('projects');},'','Find projects'));
    dialog(map?'Add region':'New region map',help,...(map?[type]:[]),name,error,submit);
    name.focus();name.onkeydown=e=>{if(e.key==='Enter')submit.click();};
  }
  function inspect(n){
    const c=n.card;
    const body=dialog(n.name,text(c.path,'p','av-hint'));
    if(n.agents)for(const a of n.agents)body.append(text(a.name+' · '+a.state,'p','geo-agent'));
    const open=btn('Explore phases',()=>embed(c.id,currentMap()?.id),'','Explore phases');open.className='av-primary';body.append(open);
    if(c.url)body.append(el('a',{href:c.url,textContent:'Open drive ↗',target:'_blank',rel:'noopener'}));
    if(page==='regions'&&currentMap()?.nodes.some(a=>a.parent===n.id)){
      body.append(btn('Linked drives',()=>{dismiss();change(page,[...path,{id:n.id,name:n.name}]);},'','Linked drives'));
    }
    if(page!=='projects')return;
    if(!data.maps.length){
      body.append(btn('New region map',()=>{dismiss();editRegion();},'','Create an empty region map'));
      return;
    }
    const list=select(data.maps.map(m=>[m.id,m.name]),data.maps[0].id);
    list.ariaLabel='Destination map';
    const target=node('geo-target'),error=text('','p','av-error');
    function update(){
      const map=data.maps.find(m=>m.id===list.value);
      const parent=select([['','Map root'],...map.nodes.filter(r=>r.type!=='Pin').map(r=>[r.id,r.type+' · '+r.name])],'');
      parent.ariaLabel='Destination region';
      const pin=btn('Pin and track',async()=>{
        pin.disabled=true;
        try{
          const a=map.nodes.find(r=>r.id===parent.value);
          const nodes=[...map.nodes,{type:'Pin',parent:parent.value,id:crypto.randomUUID(),source:c.id,name:n.name.slice(0,120),agents:null,
              x:a?a.x+280:0,y:Math.max(-114,...map.nodes.map(s=>s.y))+114}];
          await api('edit',{action:'save',id:map.id,rev:data.rev,name:map.name,nodes});
          data=await api('data');dismiss();
          const trail=[{id:map.id,name:map.name}],stack=[];
          for(let x=a;x;x=map.nodes.find(z=>z.id===x.parent))stack.unshift({id:x.id,name:x.name});
          change('regions',[...trail,...stack]);
        }catch(e){error.textContent=e.message;}finally{pin.disabled=false;}
      },'','Pin and track');
      target.replaceChildren(...(map.nodes.some(r=>r.source===c.id)?[text('Already on this map')]:[parent,pin]));
    }
    list.onchange=update;update();body.append(text('Track on a saved map','b'),list,target,error);
  }
  function drawConnections(ctx,w,h,width){
    const placed=new Map(layout.map(p=>[p.s.id,p]));
    const badges=[],used=new Set();
    const paintLine=(a,b,colour,dashed,arrow)=>{
      // Pull vertical links away from the originating pin's caption.
      const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
      if(d<1)return;
      let bow=-22;
      if(Math.abs(dx)<Math.abs(dy)*.65)bow=Math.abs(dx)>40?Math.sign(dx*dy)*100:(a.x>0?-1:1)*Math.min(121,width*.76);
      else if(Math.abs(dy)>50)bow=Math.sign(dx*dy)*Math.min(132,Math.abs(dx)*.42);
      if(experiment())bow=Math.sign(bow)*Math.min(Math.abs(bow),d*.16,32);
      if(experiment()&&w<710){
        bow=Math.sign(bow)*Math.min(Math.abs(bow),d*.12,12);
        if(Math.abs(dy)>measure.dy*.74&&Math.abs(dx)<measure.dx*.4)bow=-Math.sign(dy)*measure.dx*.75;
      }
      const cx=(a.x+b.x)/2+bow*dy/d,cy=(a.y+b.y)/2-bow*dx/d;
      ctx.save();ctx.lineCap='round';
      for(const [stroke,line] of [[evo&&evo.night()?'#152532':'#ffffffed',evo?5:9],[evo&&evo.night()?'#8ddae9':colour,evo?2:3.8]]){
        ctx.strokeStyle=stroke;ctx.lineWidth=line/zoomLevel;
        ctx.setLineDash(dashed&&line<4?[3/zoomLevel,7/zoomLevel]:[]);
        ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.quadraticCurveTo(cx,cy,b.x,b.y);ctx.stroke();
      }
      if(arrow&&d*zoomLevel>105){
        const t=.76;
        ctx.translate(a.x*(1-t)**2+2*cx*t*(1-t)+b.x*t*t,a.y*(1-t)**2+2*cy*t*(1-t)+b.y*t*t);
        ctx.rotate(Math.atan2((cy-a.y)*(1-t)+(b.y-cy)*t,(cx-a.x)*(1-t)+(b.x-cx)*t));
        ctx.scale(1/zoomLevel,1/zoomLevel);
        ctx.fillStyle=colour;ctx.beginPath();ctx.moveTo(8,0);ctx.lineTo(-6,-7);ctx.lineTo(-6,7);ctx.closePath();ctx.fill();
      }
      ctx.restore();
      return {x:(a.x+b.x+2*cx)/4,y:(a.y+b.y+2*cy)/4};
    };
    const evo=experiment();
    for(const edge of graph.visible||graph.links){
      if(evo&&edge.kind==='shared')continue; // mark shared observations at their own date
      if(evo&&edge.kind==='side'&&(!focusId||!edge.ids.includes(focusId)))continue;
      if(evo&&labShelf&&!focusId)continue;
      const visible=edge.ids.map(id=>placed.get(id)).filter(Boolean);
      if(visible.length<2)continue;
      if(experiment()&&w<710&&visible.some(p=>p.s.xy)&&zoomLevel<1.25&&['engine','component'].includes(edge.kind))continue;
      const key=visible.map(p=>p.s.id).sort().join('/');
      if(used.has(key))continue;
      used.add(key);
      const dashed=edge.kind==='suggestion'||!!(evo&&['lesson','engine','adaptation','shared','component'].includes(edge.kind));
      const colour=evo?(edge.kind==='engine'?'#5866a7':dashed?'#397e88':edge.kind==='variant'?'#b77938':'#188565'):dashed?'#925cab':edge.kind==='opens'||edge.kind==='sequence'?'#235ce0':edge.kind==='manual'?'#006b7b':'#13816b';
      if(evo&&w<710&&visible.length===2&&zoomLevel<1.35&&visible.every(p=>p.s.xy)){
        // Omit a link instead of drawing across the name of a third project.
        const [a,b]=visible,dx=b.sx-a.sx,dy=b.sy-a.sy;
        if(layout.some(p=>{
          if(p===a||p===b||!p.s.xy)return false;
          const u=clamp(((p.sx-a.sx)*dx+(p.sy-a.sy)*dy)/(dx*dx+dy*dy||1),.2,.8);
          return Math.abs(p.sx-a.sx-u*dx)<43&&Math.abs(p.sy-a.sy-u*dy)<15;
        }))continue;
      }
      let at;
      if(visible.length===2)at=paintLine(...(evo?evo.ends(...visible):visible),colour,dashed,
        edge.kind==='opens'||edge.kind==='sequence'||edge.kind==='dependency'||edge.kind==='manual'&&['Part of','Feeds into','Tests'].includes(edge.label));
      else{
        const mean=axis=>visible.reduce((s,p)=>s+p[axis],0)/visible.length;
        at={x:mean('x'),y:mean('y')};
        if(visible.some(p=>Math.hypot(p.x-at.x,p.y-at.y)<65))at.y-=72;
        for(const p of visible)paintLine(at,p,colour,false,false);
      }
      if(!at||evo&&(zoomLevel>1.85||w<710&&zoomLevel<1.15)||zoomLevel<(evo?.54:.8)||evo&&w<620&&zoomLevel<1.17&&edge.kind==='dependency')continue;
      const y=h/2+panY+at.y*zoomLevel;
      const short=edge.kind==='suggestion'?(edge.reason.startsWith('Both')?'Title match':'Mention'):edge.label;
      const half=Math.min(60,10+short.length*3.1);
      const proposed=w/2+panX+at.x*zoomLevel;
      if(proposed<0||proposed>w||y<0||y>h)continue;
      const x=clamp(proposed,half+4,w-half-4);
      const overlaps=(x,y)=>measure.titles.some(r=>Math.abs(x-r.x)<r.half+half+6&&Math.abs(y-r.y)<24)||layout.some(p=>Math.abs(p.sx-x)<half+22&&Math.abs(p.sy-y)<35||
          Math.abs(p.sx-x)<width/2+half&&(evo?y>p.pinY-30&&y<p.pinY+30:y>p.sy+17&&y<p.sy+108))||
        badges.some(p=>Math.abs(p.x-x)<p.half+half+4&&Math.abs(p.y-y)<32);
      const best=(evo?[-15,15,-28,28,0,39,-39]:[0,-15,15,-28,28,39,-39]).map(delta=>y+delta).find(top=>!overlaps(x,top));
      if(best==null||x<half||x>w-half)continue;
      badges.push({x,y:best,half});
      const identity=JSON.stringify([key,edge.kind,edge.label,edge.reason]);
      let badge=badgeCache.get(identity);
      if(!badge){
        badge=btn('Why connected · '+edge.label+' · '+edge.reason,()=>connections(visible[0].s.id,edge),'',short);
        badgeCache.set(identity,badge);labels.append(badge);
      }
      badge.hidden=false;
      if(evo)Object.assign(badge.style,{opacity:ctx.globalAlpha,background:'transparent',boxShadow:'none',border:'0',
        fontWeight:'700',textShadow:'0 0 2px white, 0 0 4px white, 0 0 7px white'});
      usedBadges.add(identity);
      badge.className='geo-reason';badge.dataset.kind=edge.kind;
      badge.style.setProperty('--edge',colour);badge.style.left=x+'px';badge.style.top=best+'px';

    }
  }
  // The same waypoint coordinates appear in the distant outline and the street view.
  function preview(s,g,t){
    const last=trails.get(s);
    if(last?.rev===s.last&&(!experiment()||last.spots))return last;
    const {spots,blocks}=Streets.layout({}, {...g,maps:g.maps.map(m=>({...m}))});
    const xs=[],ys=[],lines=[],points=[];
    for(const p of g.places.values()){
      const at=spots.get(p.id);if(!at)continue;
      xs.push(at.x);ys.push(at.y);
      const op=s.latest(p.id,t)?.op;
      const colour=op==='arrive'?'#269266':op==='block'?'#c34354':op==='drive'||op==='step'?'#2761da':'#7686a1';
      points.push({...at,colour,title:p.title,id:p.id});
      for(const id of p.roads||p.needs){
        const start=spots.get(id);if(start)lines.push({a:start,b:at,colour,id:p.id});
      }
    }
    const minX=Math.min(0,...xs),maxX=Math.max(0,...xs),minY=Math.min(0,...ys),maxY=Math.max(0,...ys);
    const result={rev:s.last,lines,points,x:(minX+maxX)/2,y:(minY+maxY)/2,w:maxX-minX+180,h:maxY-minY+145};
    if(experiment())Object.assign(result,{spots,blocks});
    trails.set(s,result);return result;
  }
  function projection(S,p){
    const at=p.s.trail;
    if(!at)return null;
    const k=Math.min(measure.dx*.61/at.w,measure.dy*.43/at.h,.4);
    if(app.world.id==='streets')return {...at,k};
    return {x:S.full.x+S.full.w/2,y:S.full.y+S.full.h/2,k:Math.min(k,S.fit*.3)};
  }
  function locate(p,S,x,y,k){
    const v=S.view;
    Object.assign(S.cam,{x:p.x+(v.x+v.w/2-x)/k,y:p.y+(v.y+v.h/2-y)/k,k,free:true,ready:true});
  }
  function placeOnStreet(S){
    if(!projected||page!=='drive')return;
    const {anchor,at}=projected;
    locate(at,S,measure.w/2+panX+anchor.x*zoomLevel,measure.h/2+panY+anchor.y*zoomLevel,at.k*zoomLevel);
  }
  function adopt(S){
    if(!transfer||transfer.id!==S.story.id)return false;
    const {click,at,sx,sy,k}=transfer;transfer=null;
    locate(at,S,sx,sy,k);
    if(click){
      mapMotion.setFull(false);
      S.cam.free=false;app.goto='';app.follow=false;director.explore('overview');
    }else director.explore('free');
    return true;
  }
  function enter(p,click,arrived=false){
    const S=app.last;if(!S)return;
    const evo=experiment();
    if(evo&&p.s.lab&&!p.s.here){drill(p.s);return;}
    if(evo&&p.s.card&&!p.s.here){inspect(p.s);return;}
    if(evo&&click&&p.s.here&&projected){
      const k=Math.max(3.3,.88*S.fit/projected.at.k);
      const start=zoomLevel,x=panX,y=panY;
      mapMotion.fly(t=>{
        zoomLevel=start*Math.pow(k/start,t);
        const f=Math.abs(start-k)<1e-5?t:(zoomLevel-start)/(k-start);
        panX=mix(x,-p.x*k,f);panY=mix(y,-p.y*k,f);dirty=true;
        if(t===1)queueMicrotask(()=>{if(active()&&experiment()&&projected)enter(projected.anchor,false,true);});
      },630);return;
    }
    if(evo&&!p.s.trail){
      const story=app.boards.get(p.s.id);if(!story)return;
      const t=story.ended||story.now();p.s.trail=preview(story,story.graph(t),t);
    }
    const at=p===projected?.anchor?projected.at:projection(S,p);
    transfer={id:p.s.id,at,k:at.k*zoomLevel,sx:p.sx,sy:p.sy,click:click||arrived};
    if(click)mapMotion.stop();
    if(!evo&&!click&&p.s.here&&projected&&mapMotion.full()&&app.world.id==='streets'){
      // Street mode takes over the gestures. Keep drawing adjacent routes
      // in the same projection until they have actually left the viewport.
      context=true;contextFrame='';root.classList.add('geo-context');
      document.body.classList.remove('av-away');
    }else if(!evo||p.s.id===app.board)close();
    // For another live drive, keep this last painted frame until director
    // has the destination's camera and geometry. Its reset closes the layer.
    if(p.s.id!==app.board){levels.up=[];show(p.s.id);}
    else adopt(S);
  }
  function centerOn(S,k){
    const a=projected.anchor,b=projected.at;
    const [x,y]=S.cam.screen(b.x,b.y,S.view);
    zoomLevel=k/b.k;panX=x-measure.w/2-a.x*zoomLevel;panY=y-measure.h/2-a.y*zoomLevel;
  }
  function neighbors(S){
    if(!context)return;
    if(!mapMotion.full()||!S.cam.free||!app.pinned||app.world.id!=='streets'||measure.w!==S.w||measure.h!==S.h){
      close();return;
    }
    const key=[S.cam.k,S.cam.x,S.cam.y,S.view.x,S.view.y,S.view.w,S.view.h].join('/');
    if(key===contextFrame)return;
    contextFrame=key;
    centerOn(S,S.cam.k);render();
    if(!mapMotion.approaching())return;
    const {x,y}=mapMotion.point();
    const next=layout.find(p=>!p.s.origin&&!p.s.here&&Math.hypot((x-p.sx)/measure.dx,(y-p.sy)/measure.dy)<zoomLevel*.4);
    if(next&&zoomLevel>=2.85)queueMicrotask(()=>{if(context)enter(next,false);});
  }
  function travel(z,px,py,duration){
    const old=zoomLevel,x=panX,y=panY;
    mapMotion.fly(t=>{
      zoomLevel=old*Math.pow(z/old,t);
      const amount=Math.abs(old-z)<1e-6?t:(zoomLevel-old)/(z-old);
      panX=mix(x,px,amount);panY=mix(y,py,amount);dirty=true;
    },duration);
  }
  function fitPlaces(){
    if(unified()){travel(1,0,0,380);return;}
    if(experiment()){experiment().pauseSelection();travel(1,0,0,420);return;}
    const {minX,maxX,minY,maxY,w,h}=measure;
    const scale=Math.min(1,(w-20)/(maxX-minX+160),Math.max(130,h-180)/(maxY-minY+140));
    travel(scale,-(maxX+minX)*scale/2,-(maxY+minY)*scale/2-15,380);
  }
  // Everything is in drive coordinates before the one pan/zoom transform.
  function unified(){
    return !!(projected?.anchor&&page==='drive'&&!experiment()&&
      !context&&app.world.id==='streets'&&window.wayzRainbow?.ready());
  }
  function rainbowSpace(){
    const {w,h,bar,dx}=measure;
    const n=window.wayzRainbow.count();
    const compose=v=>window.wayzRainbow.architecture?.space(v,w,h,bar)??v;
    const engine=window.LoveRoads?.get();
    if(engine&&projected.at&&w>0&&h>0){
      const v=engine.space({w,h,bar,dx,singleton:layout.length===1,anchorX:projected.anchor.x,
        workHeight:projected.at.h,scale:projected.at.k});
      return compose({...v,n});
    }
    const small=w<680, room=Math.max(182,h-bar-68);
    const half=Math.min(room*.242,projected.at.h*projected.at.k/2);
    const band=Math.min(258,room*.40);
    const center=bar+room*.719-h/2;
    const y=bar+room*.239-h/2;
    const span=Math.max(268,Math.min(1180,(w-(small?30:125)),layout.length===1?w:dx*.93));
    return compose({x:projected.anchor.x,center,y,band,span,half,n,bar});
  }
  function overRainbow(y){
    const v=rainbowSpace();
    return y<measure.h/2+panY+(v.center-v.half-18)*zoomLevel;
  }
  function visitRainbow(x,y,z,instant=false){
    if(!unified())return;
    mapMotion.stop();
    if(instant){panX=-x*z;panY=-y*z;zoomLevel=z;dirty=true;render();}
    else travel(z,-x*z,-y*z,440);
  }
  function rainbowChange(relayout=false){
    if(!active()||page!=='drive'||experiment())return;
    if(relayout){showLayer(false);return;}
    dirty=true;
    app.touched=performance.now();
  }
  function paint(fit=false){
    if(!active())return;
    const w=scene.clientWidth,h=scene.clientHeight;
    if(!w||!h)return;
    const n=things.length,narrow=w<620,drives=page==='drive';
    const cols=Math.max(1,Math.min(n,narrow?2:Math.min(7,Math.ceil(Math.sqrt(n*w/(1.5*h))))));
    const lines=Math.ceil(n/cols);let dx=Math.max(narrow?184:225,(w-(narrow?10:84))/cols);
    let dy=Math.max(narrow?173:168,(h-170)/Math.max(1,lines));
    const evo=experiment();
    if(evo){dx=w<710?w*.465:w*.23;dy=Math.max(140,(h-(w<710?185:164))/3);}
    const size=Math.min(narrow?157:206,dx*.88);
    const span=graph.timeMembers;
    const bounds=span?[span.length,span[0]?.observed,span.at(-1)?.observed].join('/'):'';
    const key=viewId(),stamp=[key,w,h,bounds,evo?evo.linear():'',evo?.universe()?.first||'',...things.map(s=>s.id).sort()].join('|');
    const repeat=stamp===viewKey,extending=evo&&!fit&&key===layerKey;
    if(!repeat){
      viewKey=stamp;layerKey=key;
      const prior=saved.get(key);
      if(!extending){zoomLevel=prior?.zoomLevel??1;panX=prior?.panX??0;panY=prior?.panY??0;}
    }
    const single=page==='regions'&&n===1&&things[0].card&&h>465;
    let positions=drives?stable.get(stamp):null;
    if(drives&&!positions){
      positions=evo?evo.arrange(things,graph,cols,dx,dy,w,h,!!query||!!focusId||!!labShelf):Relations.arrange(things,graph,cols,dx,dy);
      if(stable.size>16)stable.clear();
      stable.set(stamp,positions);
    }
    if(page==='regions'&&n>1&&things.every(s=>Number.isFinite(s.x)&&Number.isFinite(s.y))){
      const xs=things.map(s=>s.x),ys=things.map(s=>s.y);
      const project=(v,values,span)=>(v-(Math.min(...values)+Math.max(...values))/2)*span/Math.max(1,Math.max(...values)-Math.min(...values));
      const pts=things.map(s=>({x:project(s.x,xs,w-size-56),y:project(s.y,ys,Math.max(0,h-295))-32}));
      if(pts.every((p,i)=>pts.slice(0,i).every(q=>Math.abs(p.x-q.x)>size+8||Math.abs(p.y-q.y)>122)))positions=new Map(things.map((s,i)=>[s.id,pts[i]]));
    }
    const prev=projected;
    layout=things.map((s,i)=>{
      const row=Math.floor(i/cols),used=Math.min(cols,n-row*cols),loc=positions?.get(s.id);
      return {s,branch:focusId&&graph.nodes.get(focusId)?.name,clock:loc?.clock,width:loc?.width,area:loc?.area,tone:loc?.tone,x:loc?.x??dx*(i%cols-(used-1)/2),y:loc?.y??(single?-84:dy*(row-(lines-1)/2)-28)};
    });
    const xs=layout.map(p=>p.x),ys=layout.map(p=>p.y);
    measure={w,h,dx,dy,size,single,bar:top.offsetTop+top.offsetHeight,minX:Math.min(0,...xs),maxX:Math.max(0,...xs),minY:Math.min(0,...ys),maxY:Math.max(0,...ys)};
    const anchor=drives&&layout.find(p=>p.s.here);
    const S=sourceCam||app.last;
    // begin() invalidates app.last on incoming speech. Streets uses the
    // immutable trail snapshot, so it doesn't need the transient camera.
    projected=anchor&&(S||app.world.id==='streets')?{anchor,at:repeat&&prev&&!evo&&prev.at?.rev===anchor.s.trail?.rev?prev.at:projection(S,anchor)}:null;
    root.classList.toggle('geo-world',!!projected&&app.world.id==='streets');
    if(evo&&(query||focusId)&&!repeat&&!extending&&layout.length){evo.pauseSelection();panX=panY=0;zoomLevel=1;}
    if(!evo&&!repeat&&!saved.has(viewId())&&layout.length){
      const home=anchor||layout[0];
      const vertical=(h-149)/(lines*dy);
      zoomLevel=Math.max(.65,Math.min(1,vertical,(w-10)/(dx*cols)));
      if(vertical<.65)panY=clamp(h*.25-50-home.y*zoomLevel-h/2,0,-measure.minY*zoomLevel);
      if(anchor&&anchor.y*zoomLevel+panY+h/2<136)panY=136-anchor.y*zoomLevel-h/2;
    }
    if(unified()){
      const u=rainbowSpace(),offset=u.center-anchor.y;
      // Keep the original geographic camera transform. Reserve real map
      // space above the current drive, including the fit and pan limits.
      for(const p of layout)p.y+=offset;
      measure.minY=Math.min(measure.minY,u.arch?.top??u.y-u.band*.66);
      measure.maxY=Math.max(measure.maxY,u.center+u.half);
      measure.minX=Math.min(measure.minX,anchor.x-u.span/2);
      measure.maxX=Math.max(measure.maxX,anchor.x+u.span/2);
      if(!repeat&&!saved.has(viewId())){zoomLevel=1;panX=panY=0;}
    }
    if(projected&&sourceCam){
      const dest=[zoomLevel,panX,panY];
      centerOn(sourceCam,sourceCam.cam.k);
      if(flyOut)travel(...dest,680);
    }
    sourceCam=null;flyOut=false;
    if(!repeat||fit){labels.replaceChildren();pinCache.clear();badgeCache.clear();}
    for(const item of layout){
      if(evo&&!pinCache.has(item.s.id))continue;
      const old=pinCache.get(item.s.id);
      const sig=JSON.stringify([item.s.name,item.s.recent?.last,item.s.detail,item.s.sub,item.s.here,item.s.ratio,item.s.card?.checked,item.s.type]);
      if(!old||sig!==old.sig){
        old?.b.remove();old?.summary?.remove();
        pinCache.set(item.s.id,{...pin(item.s,size,single),sig});
      }
    }
    if(!n){
      labels.replaceChildren();
      const empty=node('geo-empty',text(data.scan.scanning?'Finding projects…':query?'No matches':currentMap()?'This region is empty':'Create your first map','h2'));
      if(!query&&!data.scan.scanning){
        if(page==='regions')empty.append(btn('Create or add a region',editRegion,'places',currentMap()?'Add region':'New map'));
        empty.append(btn('Browse projects',()=>choose('projects'),'','Browse projects'));
      }
      labels.append(empty);
    }
    if(S)placeOnStreet(S);
    dirty=true;render();
    const target=evo&&evo.destination(layout);
    if(target)drill(target.s);
  }
  function pin(s,size,single){
    const b=btn('Open '+s.name,()=>drill(graph.nodes.get(s.id)||s));
    b.dataset.place=s.id;b.className='geo-stop'+(s.here?' here':'');
    b.style.setProperty('--pin',colours[s.type]||'#446');b.style.width=size+'px';
    const mark=node('geo-mark',director.icon(s.here?'center':s.type==='Drive'?'overview':'places'));
    const caption=node('geo-name',text(s.sub||s.type,'small'),text(s.name,'b'));
    const ties=graph.lookup.get(s.id)||[];
    if(page==='drive'&&ties.length){
      b.dataset.kind=(ties.find(e=>e.kind!=='suggestion')||ties[0]).kind;
      b.title=s.name+' · '+ties.map(e=>e.label+' · '+e.reason).join(' / ');
    }else if(page==='drive'&&!s.here)b.classList.add('standalone');
    if(!single)caption.append(text(s.detail,'span'));
    if(s.ratio!=null)mark.style.setProperty('--done',s.ratio*360+'deg');
    if(experiment()){
      mark.style.display='none';b.dataset.district=s.area||'';
      if(s.sub==='Project'||s.xy||s.recent)caption.firstChild.style.display='none';
      const branch=experiment().headline(s);
      if(branch){
        const h=text(branch,'span','geo-thread');
        Object.assign(h.style,{color:'#3d4e77',fontWeight:650,fontSize:'11.5px',marginTop:'2px'});
        caption.append(h);
      }
      if(s.recent)b.title=[b.title,s.recent.tracks.length+' recent Codex chats · '+s.recent.sent+' sent · '+s.recent.replies+' replies & updates'].filter(Boolean).join(' · ');
      if(s.lab)b.dataset.project=s.name;
      if(Number.isFinite(s.observed)){
        b.dataset.observed=s.observed;
        b.title+='· '+new Date(s.observed*1000).toLocaleDateString()+' · '+s.dating;
      }
    }
    b.append(mark,caption);labels.append(b);
    let summary=null;
    if(single){
      const c=s.card;
      const at=c.checked?new Date(c.checked*1000).toLocaleTimeString():'';
      summary=node('geo-summary',text(c.error?'Retrying':at?'Tracked · Checked '+at:'Checking source…','small'));
      const items=c.kind==='Drive'?[[c.events,'Events'],[c.calls,'Calls'],[c.landmarks,'Landmarks']]:
        [[c.files,'Files'],[c.dates?.length,'Active days'],[s.agents.length,'Agents']];
      summary.append(node('geo-stats',...items.map(([count,name])=>node('',text((count??'…').toLocaleString(),'b'),text(name,'span')))),
        btn('Inspect project',()=>inspect(graph.nodes.get(s.id)||s),'detail','Explore project'));
      labels.append(summary);
    }
    return {b,summary};
  }
  function outline(ctx,p){
    if(!p.s.trail||p===projected?.anchor&&root.classList.contains('geo-world'))return;
    const r=projection(app.last,p);
    if(!r)return;
    const k=r.k*zoomLevel;
    ctx.save();ctx.translate(p.sx,p.sy);ctx.scale(k,k);ctx.translate(-r.x,-r.y);
    ctx.lineCap='round';
    if(context)ctx.globalAlpha=.75;
    const weight=clamp(zoomLevel*1.25,1.5,context?2.6:3.6);
    for(const halo of [true,false]){
      ctx.lineWidth=(weight+(halo?2:0))/k;
      for(const {a,b,colour} of r.lines){
        const mid=(a.x+b.x)/2;
        ctx.strokeStyle=halo?'white':colour;ctx.beginPath();ctx.moveTo(a.x,a.y);
        ctx.bezierCurveTo(mid,a.y,mid,b.y,b.x,b.y);ctx.stroke();
      }
    }
    ctx.strokeStyle='#fff';ctx.lineWidth=1/k;
    for(const a of r.points){
      ctx.fillStyle=a.colour;ctx.beginPath();ctx.arc(a.x,a.y,clamp(zoomLevel*2,1,context?3.2:4)/k,0,7);ctx.fill();ctx.stroke();
    }
    ctx.restore();
  }
  let pagesKey='';
  function pages(evo){
    const pg=evo?.pager(measure,zoomLevel,layout);
    const key=pg?[pg.from,pg.to,pg.count].join('/'):'';
    if(key===pagesKey&&(!key||info.querySelector('.geo-session-page')))return;
    pagesKey=key;
    title.hidden=!!pg;
    note.hidden=!!pg;
    for(const b of info.querySelectorAll('.geo-session-page'))b.remove();
    if(!pg)return;
    for(const dir of [-1,1]){
      const b=btn(dir<0?'Previous session tracks':'More session tracks',()=>{
        evo.shift(pg,dir);dirty=true;render();
      },'',dir<0?'‹':'›');
      b.className='geo-session-page';b.disabled=dir<0?pg.from===1:pg.to===pg.count;
      info.append(b);
      if(dir<0)info.append(text('Chats '+pg.from+'–'+pg.to+' of '+pg.count,'span','geo-session-page'));
    }
  }
  function render(){
    const {w,h,size,dx,dy}=measure;if(!w||root.hidden)return;
    dirty=false;measure.timeline=null;measure.titles=[];
    const dpr=Math.min(devicePixelRatio,2),ctx=layer.getContext('2d');
    if(layer.width!==Math.round(w*dpr)||layer.height!==Math.round(h*dpr)){
      layer.width=Math.round(w*dpr);layer.height=Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const evo=experiment();
    const ox=w/2+panX,oy=h/2+panY;
    if(!root.classList.contains('geo-world')&&!evo?.night()){
      ctx.fillStyle='#dfe6f1';ctx.fillRect(0,0,w,h);
      ctx.save();ctx.translate(ox,oy);ctx.scale(zoomLevel*.44,zoomLevel*.44);
      if(!Streets.town)Streets.build();
      const cam=new Camera();cam.k=zoomLevel*.44;cam.x=-panX/cam.k;cam.y=-panY/cam.k;
      Streets.backdrop(ctx,{cam,view:{x:0,y:0,w,h},w,h});ctx.restore();
    }
    for(const p of layout){p.sx=ox+p.x*zoomLevel;p.sy=oy+p.y*zoomLevel;}
    if(evo?.night()&&!projected){
      const cam=new Camera();cam.k=zoomLevel*.44;cam.x=-panX/cam.k;cam.y=-panY/cam.k;
      evo.nightGround(ctx,{cam,view:{x:0,y:0,w,h},w,h});
    }
    const reveal=evo?evo.paint(ctx,layout,projected,measure,zoomLevel,app.last,context,
        ()=>{dirty=true;contextFrame='';}):1;
    if(cursor)probe(cursor);
    opaque=!!evo&&evo.covered();
    pages(evo||null);
    if(shelves.isConnected)shelves.hidden=zoomLevel>1.65&&!!evo?.selected();
    usedBadges.clear();
    ctx.save();ctx.translate(ox,oy);ctx.scale(zoomLevel,zoomLevel);
    ctx.globalAlpha=evo?reveal:clamp((2.65-zoomLevel)/1.15);
    if(evo)ctx.globalAlpha*=clamp((2.6-zoomLevel)/.9);
    if(projected?.anchor?.clock)ctx.globalAlpha*=.77;
    if(ctx.globalAlpha>0&&!context)drawConnections(ctx,w,h,size);
    ctx.restore();
    for(const [key,b] of badgeCache)b.hidden=!usedBadges.has(key);
    if(unified()){
      const v=rainbowSpace();
      window.wayzRainbow.paint({ctx,v,z:zoomLevel,ox,oy,work:projected,scene,info,top,search,query,w,h});
    }else window.wayzRainbow?.hide();
    const far=zoomLevel<.82,mini=zoomLevel<.54;
    const busy=[];
    for(const p of layout){
      const {s,sx,sy}=p;
      const visible=!(context&&s.here)&&sx>-dx*zoomLevel*.42-140&&sx<w+dx*zoomLevel*.42+140&&sy>-dy*zoomLevel*.4-120&&sy<h+dy*zoomLevel*.4+120;
      if(evo&&!pinCache.has(s.id)){
        if(!visible)continue;
        pinCache.set(s.id,pin(s,size,measure.single));
      }
      const {b,summary}=pinCache.get(s.id);
      b.hidden=!visible;if(!visible){if(summary)summary.hidden=true;continue;}
      if(!evo&&s.trail)outline(ctx,p);
      if(evo){b.hidden=reveal===0;evo.label(p,b,zoomLevel,measure,reveal,busy);continue;}
      const expansion=s.trail?clamp((zoomLevel-.98)/.9):0;
      const scale=clamp(zoomLevel,.37,1);
      let bx=sx,by=sy+expansion*Math.min(123,21+dy*.125*zoomLevel);
      let label=Math.min(size,dx*zoomLevel*.91);
      // Keep the current-drive shortcut outside its own working streets.
      // Only the label moves. Routes, source points and camera stay co-located.
      const beside=s.here&&layout.length===1&&unified()&&projected.at;
      const reach=beside?Math.max(projected.at.w*projected.at.k*zoomLevel/2,58):0;
      const edge=reach+label/2+32;
      const below=beside&&edge+label/2+18>w/2;
      b.classList.toggle('rw-drive-line',!!below);
      if(beside){
        if(!below){bx+=edge;by=sy-34}
        else {
          label=Math.min(320,w-28);
          by=sy+projected.at.h*projected.at.k*zoomLevel/2+42;
        }
      }
      const clash=busy.some(q=>Math.abs(q.x-bx)<label-2&&Math.abs(q.y-by)<(far?48:81));
      b.classList.toggle('far',far);b.classList.toggle('tiny',clash||mini&&!s.here);
      b.style.width=Math.max(58,label)+'px';
      if(!clash)busy.push({x:bx,y:by});
      b.style.setProperty('--mark',scale*(1-expansion*.78));
      b.style.setProperty('--raise',(-21-17*expansion)+'px');
      b.style.transform='translate3d('+bx+'px,'+by+'px,0) translate(-50%,var(--raise))';
      if(summary){
        summary.hidden=zoomLevel<.7;
        summary.style.left=sx+'px';summary.style.top=(sy+112)+'px';
      }
    }
    const hint=evo?(zoomLevel<.8?'Districts':zoomLevel>1.65&&evo.selected()?'Sessions':'Projects'):page==='drive'?(zoomLevel<.62?'Drives':zoomLevel<1.55?'Routes':'Waypoints'):page==='regions'?path.at(-1)?.name||'Maps':'Projects';
    ribbon.style.bottom=evo&&w<710?'88px':'';
    if(evo&&w<710)ribbon.style.right='60px';else ribbon.style.right='';
    ribbon.hidden=!!evo&&zoomLevel<=1.1;
    ribbon.textContent=hint+' · '+Math.round(zoomLevel*100)+'%';
  }
  function move(factor,x,y,mx,my){
    if(!measure.w)return;
    if(page!=='drive'&&path.length&&!editing()&&factor<1&&zoomLevel*factor<.5){
      up();return;
    }
    const {w,h,minX,maxX,minY,maxY,dx,dy}=measure;
    const old=zoomLevel;
    zoomLevel=clamp(old*factor,.28,page==='drive'?Math.max(12,old):4.6);
    panX=x-w/2-(x-w/2-panX)*zoomLevel/old+mx;
    panY=y-h/2-(y-h/2-panY)*zoomLevel/old+my;
    const evo=experiment();
    const bound=(p,min,max,span,gap)=>clamp(p,-span*.38-(max+gap*.45)*zoomLevel,span*.38-(min-gap*.45)*zoomLevel);
    if(evo&&zoomLevel<1.42&&factor<1)evo.pauseSelection();
    if(unified()&&layout.length===1&&zoomLevel<2.8){
      // A one-drive layout has a viewport-sized grid cell. Padding by a
      // fraction of that cell could leave both the drive and its goals off
      // screen. Keep at least part of the actual streets in reach instead.
      const v=rainbowSpace(),z=zoomLevel;
      const xAllowance=(v.arch?.extra||0)*z+w*.25+Math.min(v.span*.1,projected.at.w*projected.at.k*.12)*z;
      const yAllowance=Math.min(h*.16,Math.max(20,h/2-v.bar-46));
      panX=clamp(panX,-xAllowance-v.x*z,xAllowance-v.x*z);
      panY=clamp(panY,-yAllowance-v.center*z,yAllowance-(v.arch?.top??v.y)*z);
    }else if(zoomLevel<(evo?1.35:2.8)){panX=bound(panX,minX,maxX,w,dx);panY=bound(panY,minY,maxY,h,dy);}
    dirty=true;
  }
  function anchor(target){
    const id=target.closest?.('.geo-stop')?.dataset.place;
    return id&&layout.find(p=>p.s.id===id);
  }
  function zoom(factor){
    const cx=innerWidth/2,cy=innerHeight/2;
    const visible=layout.filter(p=>p.sx>0&&p.sx<innerWidth&&p.sy>0&&p.sy<innerHeight);
    const d=p=>Math.hypot(p.sx-cx,p.sy-cy);
    if(unified()&&window.wayzRainbow.observing){
      // A second zoom on the toolbar would otherwise dive into the drive
      // and discard the counters. Anchor these controls on the watched lanes.
      const v=rainbowSpace();
      mapMotion.push(Math.log(factor),cx+panX+v.x*zoomLevel,cy+panY+v.y*zoomLevel);
      return;
    }
    if(unified()&&overRainbow(cy)){mapMotion.push(Math.log(factor),cx,cy);return;}
    const at=factor>1&&(experiment()&&visible.find(p=>p.s.id===experiment().selected())||visible.find(p=>p.s.here)||visible.sort((a,b)=>d(a)-d(b))[0]);
    mapMotion.push(Math.log(factor),at?.sx??cx,at?.sy??cy);
  }
  function frame(S){
    if(!active())return;
    placeOnStreet(S);
    if(dirty)render();
    if(!layout.length||!mapMotion.approaching()||editing())return;
    if(unified()&&(window.wayzRainbow.sample||window.wayzRainbow.observing||overRainbow(mapMotion.point().y)))return;
    if(experiment()?.selected()&&zoomLevel>=2.82&&layout.some(p=>p.clock&&p.s.id===experiment().selected()))return;
    const {x,y}=mapMotion.point();
    const d=p=>Math.hypot((p.sx-x)/measure.dx,(p.sy-y)/measure.dy);
    const nearest=layout.reduce((a,b)=>d(a)<d(b)?a:b);
    if(d(nearest)>zoomLevel*.58&&!(experiment()&&projected&&(nearest.s.here||nearest.s.origin)))return;
    if(page==='drive'){
      if(experiment()&&nearest.s.lab&&!nearest.s.here){
        const evo=experiment();
        if(zoomLevel>=1.65&&evo.selected()!==nearest.s.id){
          evo.select(nearest.s,false);dirty=true;
        }
        // After the last wheel tick, keep the selected activity inside the viewport.
        // Never chase the pointer during the gesture or start a redraw loop at rest.
        if(nearest.s.recent&&zoomLevel>=2.55&&zoomLevel<=(measure.w<710?3.85:3.35)&&!mapMotion.active()){
          const w=measure.w,h=measure.h;
          if(Math.abs(nearest.sx-w/2)>w*.12||Math.abs(nearest.sy-h/2)>h*.10)
            travel(zoomLevel,-nearest.x*zoomLevel,-nearest.y*zoomLevel+12,320);
        }
        return;
      }
      if(experiment()&&nearest.s.card&&!nearest.s.here)return;
      const p=projection(S,nearest);
      const join=nearest===projected?.anchor?Math.max(experiment()?3:1.91,Math.min(S.fit,1.1)*.74/projected.at.k):
        experiment()&&p?Math.max(2.85,.8*Math.min(S.view.w/p.w,S.view.h/p.h,1.1)/p.k):2.85;
      if(zoomLevel>=join&&p){
        const selected=nearest;
        queueMicrotask(()=>{if(active()&&page==='drive')enter(selected,false);});
      }
    }else if(zoomLevel>=2.45&&!nearest.s.card){
      mapMotion.stop();drill(nearest.s);
    }
  }
  search.oninput=()=>{
    labShelf='';query=search.value.trim().toLowerCase();loaded=0;focusId='';
    if(query&&page==='projects')path=[];
    clearTimeout(wait);wait=setTimeout(()=>showLayer(true),135);
  };
  addEventListener('keydown',e=>{
    if(!active())return;
    // The native guide dialog owns its own Tab and Escape. In particular,
    // closing the bird must not also pop the shared map behind it.
    if(e.target.closest?.('#rainbow-ways, #rainbow-guide-details, #aw-detail, .aw-places'))return;
    if(unified()&&e.target===search&&e.key==='Enter'&&!e.isComposing){
      e.preventDefault();e.stopImmediatePropagation();
      window.wayzRainbow.searchResult(search.value);
      return;
    }
    e.stopImmediatePropagation();
    if(e.key==='Escape')up();
    if(e.target.matches('input,select,textarea'))return;
    if(unified()&&e.key==='Tab'&&!editing()){
      // Preserve the normal DOM reading order while making a full round trip
      // from the toolbar through the goals in either direction.
      const first=root.querySelector('.rw-places button:not([hidden])');
      const last=nav.lastElementChild;
      const bird=document.querySelector('#rainbow-guide-bird:not([hidden])');
      if(bird&&first&&last){
        const to=e.target===bird?(e.shiftKey?last:first):
          ((!e.shiftKey&&e.target===last)||(e.shiftKey&&e.target===first))?bird:null;
        if(to){e.preventDefault();to.focus({preventScroll:true});return}
      }
      if(first&&((!e.shiftKey&&e.target===last)||(e.shiftKey&&e.target===first))){
        e.preventDefault();(e.shiftKey?last:first).focus({preventScroll:true});return;
      }
    }
    if(unified()&&e.key==='Tab'&&(e.target===document.body||!root.contains(e.target))){
      const first=root.querySelector('.rw-tools button');
      if(first){e.preventDefault();first.focus({preventScroll:true});return}
    }
    if(!editing()&&mapMotion.key(e))return;
    if(e.key==='0'||e.key==='a')director.go('auto');
  },true);
  addEventListener('resize',()=>{if(active())showLayer(true);});
  // Hot replacement starts with a fresh layer. Preserve the shared viewport
  // separately from the work camera: its coordinates already include the
  // vertical shift to make room for goals. Applying that shift twice drifts.
  function rainbowView(){
    if(!active()||!unified()||window.wayzRainbow.sample)return null;
    return {w:measure.w,h:measure.h,x:panX,y:panY,z:zoomLevel};
  }
  function resumeRainbow(v){
    if(!active()||!unified())return false;
    const same=v&&v.w===measure.w&&v.h===measure.h&&
      [v.x,v.y,v.z].every(Number.isFinite)&&v.z>=.28&&v.z<=12;
    if(same)visitRainbow(-v.x/v.z,-v.y/v.z,v.z,true);
    else visitRainbow(0,0,1,true);
    return true;
  }
  return {active,open,close,covered,editing,move,frame,adopt,anchor,neighbors,library:api,rainbowChange,visitRainbow,rainbowView,resumeRainbow};
})();
