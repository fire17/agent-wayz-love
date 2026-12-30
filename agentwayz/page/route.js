/* The main project and its session detail share the same controls. */
const projectRoute=(()=>{
  const nav=$('#route-switch'), list=$('#route-steps'), home=$('#project-home');
  const route=$('#show-route'), requests=$('#show-requests'), whole=$('#show-whole');
  new ResizeObserver(()=>{if(!list.hidden)list.querySelector('.current')?.scrollIntoView({block:'center'});}).observe(list);
  let previous='', shown=true, lastFocus='', story=null, expanded=new Map();
  function toggle(on){
    shown=on;
    list.hidden=!on;
    $('#talk').hidden=on;
    route.setAttribute('aria-pressed',String(on));
    requests.setAttribute('aria-pressed',String(!on));
    if(on){previous='';lastFocus='';}
  }
  route.onclick=()=>toggle(true);
  requests.onclick=()=>toggle(false);
  $('#show-pending').onclick=()=>{toggle(false);$('#asks').scrollTop=0;};
  whole.onclick=()=>{
    if(window.director)return director.go(app.follow?'overview':'auto');
    app.goto='';app.follow=!app.follow;
    app.last.cam.free=false;pick('');
  };
  function current(S){
    let active, recent;
    for(const p of S.places){
      const hit=S.story.latest(p.id,S.t);
      if(!hit)continue;
      if(['drive','step','block'].includes(hit.op)&&(!active||hit.t>active.t))active={id:p.id,t:hit.t};
      if(hit.op==='arrive'&&(!recent||hit.t>recent.t))recent={id:p.id,t:hit.t};
    }
    return active||recent;
  }
  function paint(S){
    const enabled=S.story.board&&!S.story.routes&&(S.story.connected||app.projectUrl||(S.g.areas.size>1&&S.places.length>=12));
    if(!enabled){
      if(!nav.hidden){nav.hidden=true;toggle(false);story=null;}
      return;
    }
    if(story!==S.story){
      story=S.story;expanded=new Map();nav.hidden=false;toggle(true);
    }
    home.hidden=!app.projectUrl;
    if(app.projectUrl&&home.href!==app.projectUrl)home.href=app.projectUrl;
    const action=app.follow?'Whole map':'Follow work';
    if(whole.textContent!==action)whole.textContent=action;
    const pending=$('#show-pending'), n=$('#asks').hidden?0:$('#asks').querySelectorAll('.ask').length;
    pending.hidden=!n;
    if(n&&pending.textContent!==n+' pending')pending.textContent=n+' pending';
    if(!shown)return;
    const signature=story.last+'-'+(app.pinned?'now':Math.floor(S.t*10));
    if(signature===previous)return;
    previous=signature;
    const focus=current(S)?.id, groups=new Map(), old=list.scrollTop;
    const files=new Map();
    for(const e of story.assets||[]){
      if(e.t>story.t0+S.t)continue;
      if(!files.has(e.o.id))files.set(e.o.id,[]);
      files.get(e.o.id).push(e);
    }
    for(const p of [...S.g.places.values()].sort((a,b)=>a.depth-b.depth||a.order-b.order)){
      const area=p.incoming?'@incoming':p.in||'';
      if(!groups.has(area))groups.set(area,[]);
      groups.get(area).push(p);
    }
    const parts=[];
    let active;
    for(const [area,places] of groups){
      const count=places.filter(p=>story.arrived(p.id,S.t)).length;
      const here=places.some(p=>p.id===focus);
      const title=area==='@incoming'?'Incoming requests':S.g.areas.get(area)?.title||'Project work';
      const section=el('details',{},el('summary',{},title,el('small',{textContent:area==='@incoming'?places.length+' to place':count+' / '+places.length})));
      section.open=here&&focus!==lastFocus|| (expanded.get(area)??here);
      section.ontoggle=()=>{if(section.isConnected)expanded.set(area,section.open);};
      for(const p of places){
        const hit=story.latest(p.id,S.t), done=hit?.op==='arrive';
        const status=done?'Reached':({wait:'Waiting',block:'Blocked',drive:'Driving',step:'Driving',back:'Reopened'}[hit?.op]||'Planned');
        const when=hit?new Date((story.t0+hit.t)*1000).toLocaleString('en-US',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false}):'';
        const stop=el('button',{title:hit?.text||p.do||p.title,onclick:()=>{pick(p.id);app.goto=p.id;app.last.cam.free=false;}},
          el('b',{dir:'auto',textContent:p.title}),el('small',{textContent:[status,when,hit?.commit?'Git '+hit.commit:hit?.who||p.who].filter(Boolean).join(' · ')}));
        const row=el('div',{className:'itinerary-stop'+(done?' done':'')+(p.id===focus?' current':'')},stop);
        const assets=files.get(p.id);
        if(assets)row.append(el('button',{className:'asset-jump',ariaLabel:'Landmarks for '+p.title,
          textContent:'⚑ '+assets.length,onclick:()=>landmarks.show(assets.at(-1).n)}));
        if(p.id===focus)active=row;
        section.append(row);
      }
      parts.push(section);
    }
    list.replaceChildren(...parts);
    if(active&&lastFocus!==focus)requestAnimationFrame(()=>active.scrollIntoView({block:'center'}));
    else list.scrollTop=old;
    lastFocus=focus;
  }
  return {paint,current};
})();
