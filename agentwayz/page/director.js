/* A camera controller for the actual road surface. It never changes drive state. */
'use strict';
window.director=(()=>{
  const plan=CameraPlan, motion=matchMedia('(prefers-reduced-motion: reduce)');
  const empty=()=>({stars:{},ranks:{},idle:35,rev:0});
  let cfg=empty(),prefs={},boardId='',story,rows=[],manual=null,shot=null,seen=new Map(),start=0;
  let target='',lastUpdate=-1,lastRead=-1,reading=false,hold=false,returning=0,lastKey='',lastPick='',priorWorld='';
  let previousPin,refresh=0,openedLink=false;
  const now=()=>performance.now()/1000;
  const paths={
    auto:'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z',
    center:'M12 2v4m0 12v4M2 12h4m12 0h4M12 5a7 7 0 1 0 .01 0M12 10a2 2 0 1 0 .01 0',
    overview:'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M8 14c1-6 6 0 8-5',
    north:'M12 2l3.1 6.5 7 .9-5.1 5 1.2 7L12 18l-6.2 3.4 1.2-7-5.1-5 7-.9z',
    places:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
    settings:'M3 7h4m4 0h10M3 17h10m4 0h4M9 5a2 2 0 1 0 .01 0M15 15a2 2 0 1 0 .01 0',
    detail:'M10 3a7 7 0 1 0 .01 0M15 15l6 6M7 10h6m-3-3v6',
    hold:'M8 5v14m8-14v14',close:'M6 6l12 12M18 6L6 18'
  };
  const icon=name=>{
    const i=el('i',{className:'av-icon'});
    i.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';return i;
  };
  const text=(str,tag='span',cls='')=>el(tag,{className:cls,textContent:str,dir:'auto'});
  function btn(title,fn,ico,label=''){
    const b=el('button',{type:'button',title,ariaLabel:title,onclick:fn});
    if(ico)b.append(icon(ico));
    if(label)b.append(text(label));return b;
  }
  const bar=el('nav',{id:'av-bar',hidden:true,ariaLabel:'Auto View'});
  const popup=el('section',{id:'av-panel',hidden:true,ariaLabel:'Camera settings'});
  const inset=el('button',{id:'av-inset',hidden:true,type:'button'});
  const status=el('button',{id:'av-status',hidden:true,type:'button',onclick:()=>panel()});
  const controls={};
  for(const [id,label] of [['auto','Auto View'],['center','Recenter on work'],['overview','Drive overview'],['north','North Star'],['places','Projects and regions'],['detail','Inspect close up'],['hold','Hold this view'],['settings','Camera settings']]){
    const b=btn(label,()=>go(id),id,id==='auto'?label:'');b.dataset.action=id;controls[id]=b;bar.append(b);
  }
  const drawer=btn('Toggle route and requests',()=>{
    const open=document.body.classList.toggle('av-unfold');
    drawer.setAttribute('aria-expanded',String(open));
    drawer.lastChild.textContent=open?'Map':'Route';
  },'','Route');
  drawer.id='av-route';
  const dashboard=btn('Show route and timeline',()=>mapMotion.setFull(false,true),'','Show panels');
  dashboard.id='av-dashboard';
  document.body.append(bar,status,popup,inset,drawer,dashboard);
  const prefsKey=()=> 'wayz-camera:'+boardId;
  const save=()=>{if(wayzSnapshot)return;try{localStorage.setItem(prefsKey(),JSON.stringify(prefs));}catch{}};
  function reset(S){
    story=S.story;boardId=story.id;cfg=empty();lastKey='';manual=shot=null;seen.clear();
    target=lastPick='';lastUpdate=lastRead=-10;returning=0;hold=false;start=now();previousPin=app.pinned;
    rows=[];popup.hidden=true;app.follow=true;window.geography?.close();window.zoomLens?.close();
    try{prefs=JSON.parse(localStorage.getItem(prefsKey()))||{};}catch{prefs={};}
    if(S.areas.length>=2&&!S.cam.ready&&!app.goto&&prefs.mode!=='manual')explore('overview');
    if(prefs.mode==='manual'||S.cam.free){manual={type:'free',at:now()};hold=prefs.mode==='manual';}
  }
  async function request(changes){
    if(!able('camera'))return;
    const id=boardId,previous=story;
    try{
      const data=await post('view',{map:id,...(changes?{rev:cfg.rev,...changes}:{})});
      if(story!==previous||data.rev<cfg.rev)return;
      if(data.rev!==cfg.rev){lastUpdate=-2;lastKey='';app.touched=performance.now();}
      cfg=data;if(changes)refresh++;
    }catch(e){if(changes)throw e;}
  }
  const picked=()=>app.goto||app.pick||app.last?.people?.find(p=>p.name===app.who)?.place||'';
  const star=(agent=prefs.agent||'')=>Object.hasOwn(cfg.stars,agent)?cfg.stars[agent]:cfg.stars['']||{};
  const label=id=>story?.graph(app.t).places.get(id)?.title||'';
  function focus(id,type='street'){
    if(!id)return;
    window.mapMotion?.stop();
    window.mapMotion?.setFull(false);
    manual={type,id,at:now()};app.goto='';app.last.cam.free=false;app.follow=true;
  }
  function explore(type='free',id=''){
    manual={type,id,at:now()};returning=0;lastKey='';
  }
  function go(action){
    if(app.story?.routes){sharedRoutes.camera(action);return;}
    const S=app.last;
    if(!S?.story.board)return;
    window.wayzNav?.panel('');
    if(action==='settings')return panel();
    if(action==='overview'&&S.story.board&&!app.pinned&&!S.story.ended)driveTimeline.toEnd();
    window.mapMotion?.stop();
    if(action==='hold'){
      hold=!hold;if(hold&&!manual)explore('free');
      if(!hold){prefs.mode=prefs.mode==='manual'?'smart':prefs.mode;save();go('auto');}
      return;
    }
    if(action==='places'){
      popup.hidden=true;explore('places');window.geography?.open('drives',S,true);return;
    }
    window.mapMotion?.setFull(false);
    const id=picked()||window.zoomLens?.selected()||target||rows[0]?.id;
    window.geography?.close();popup.hidden=true;
    shut();openIndex(false);app.goto='';lastPick='';S.cam.free=false;
    app.follow=action!=='overview';returning=0;
    if(action==='auto'){
      hold=false;manual=null;shot=null;seen.clear();
      if(prefs.mode==='manual'){prefs.mode='smart';save();}
    }else if(action==='detail')focus(id,'detail');
    else if(action==='center'){
      const work=rows.find(r=>r.reason==='Driving'&&(!prefs.agent||prefs.agent===r.who))||rows.find(r=>r.reason==='Driving')||rows[0];
      if(work)focus(work.id);else explore('overview');
    }else explore(action);
  }
  function resume(S){
    window.mapMotion?.setFull(false);
    window.geography?.close();shut();openIndex(false);lastPick='';manual=shot=null;app.goto='';
    app.follow=true;S.cam.free=false;returning=now()+5.5;
  }
  function timeout(){
    // Keep a deliberately opened Rainbow map or inspector until the reader
    // leaves it. A long proof should not turn into an automatic drive.
    if(window.wayzRainbow?.reading)return Infinity;
    if(hold||prefs.mode==='manual'||!app.pinned||story?.ended||!manual)return Infinity;
    const base=Number(prefs.idle)||cfg.idle||35;
    return prefs.adapt===false?base:Math.round(Math.max(5,base*(rows[0]?.tier===0?.6:manual.type==='detail'||app.pick?1.5:1)));
  }
  function north(S){
    const s=star(),a=rows.find(r=>r.id===s.id);
    const work=rows.find(r=>r.reason==='Driving'&&(!prefs.agent||prefs.agent===r.who))||rows[0];
    target=a?.id||work?.id||'';
    if(!a)return S.full;
    const points=[a,...(work?[work]:[])].map(r=>S.at(r.id));
    if(a===work||!work)return plan.bounds(S,a.id,'wide');
    return plan.frame(S,points);
  }
  function activeCue(){
    const c=cfg.cue;
    return app.pinned&&!story?.ended&&c?.until>Date.now()/1000?c:null;
  }
  function pollCamera(t){
    if(!reading&&t-lastRead>1.25&&!document.hidden&&able('camera')){
      lastRead=t;reading=true;request().finally(()=>reading=false);
    }
  }
  // Camera cues and automatic return have deadlines even on a stationary map.
  function due(){
    const t=now();
    pollCamera(t);
    return (manual && t-manual.at>=timeout()) || (returning>0 && t>=returning) ||
      (!manual && shot && plan.next(rows,shot,seen,t,prefs.pace||1)?.id!==shot.id);
  }
  function frame(S){
    if(window.stationZoom?.active()){stationZoom.center(S);return;}
    if(window.wayzHome?.active())return;
    const t=now();
    if(story!==S.story){
      reset(S);
      if(!window.geography?.adopt(S)){window.mapMotion?.stop();window.mapMotion?.setFull(false);}
    }
    window.mapMotion?.tick(S);
    pollCamera(t);
    if(t-lastUpdate>.32||S.story.last!==refresh||previousPin!==app.pinned){
      rows=plan.rank(S,cfg,prefs.agent);lastUpdate=t;refresh=S.story.last;
      if(previousPin!==app.pinned){shot=null;seen.clear();previousPin=app.pinned;lastPick='';returning=0;}
    }
    const id=app.goto;
    if(window.wayzNav?.inspecting()&&!id&&S.cam.ready&&!window.geography?.active()&&!window.mapMotion?.active())return;
    if(id&&id!==lastPick&&!S.cam.free)explore('street',id);
    lastPick=id;
    if(S.cam.free&&manual?.type!=='free'&&!window.geography?.active())explore();
    if(priorWorld&&priorWorld!==app.world.id&&manual?.type==='free'&&!hold)manual=null;
    priorWorld=app.world.id;
    if(manual&&t-manual.at>=timeout()&&!document.hidden&&!fingers.size&&!window.mapMotion?.active()&&popup.hidden&&
       !$('dialog[open]')&&!document.activeElement?.matches('input,textarea,select,[contenteditable=true]')&&
       !app.asked&&!$('#voice:not([hidden])')&&!window.geography?.editing())resume(S);
    if(window.geography?.active()){geography.frame(S);return;}
    const cue=prefs.mode==='agent'?activeCue():null;
    let bounds,why,approach=1;
    if(manual){
      if(manual.type==='free'){
        if(S.cam.free&&!window.labelViews?.visible()&&S.cam.k<Math.min(1.1,S.fit)*.66&&!upper()&&!levels.busy&&app.pinned&&app.boards.size){
          explore('places');window.geography?.open('drives',S);return;
        }
        target='';return;
      }
      if(manual.type==='overview'){bounds=S.full;target='';}
      else if(manual.type==='north')bounds=north(S);
      else if(S.g.places.has(manual.id)){target=manual.id;bounds=plan.bounds(S,target,manual.type);}
      else {manual=null;app.goto='';}
    }
    if(returning && t>=returning)returning=0;
    if(!bounds&&t<returning)bounds=north(S);
    if(!bounds&&cue){
      if(cue.id==='overview'){bounds=S.full;target='';}
      else if(cue.id==='north')bounds=north(S);
      else if(S.g.places.has(cue.id)){target=cue.id;bounds=plan.bounds(S,target,cue.lens);}
    }
    if(!bounds){
      const row=plan.next(rows,shot,seen,t,prefs.pace||1);
      if(row&&row.id!==shot?.id){shot={id:row.id,since:t,top:rows.find(a=>a.eligible)?.tier??row.tier};seen.set(row.id,t);}
      if(row&&(row.eligible||row.reason==='Ready'||row.at>=0&&S.t-row.at<60)){
        target=row.id;
        const nearby=rows.find(a=>a.id!==row.id&&a.eligible&&a.tier===row.tier&&S.at(a.id));
        if(nearby&&prefs.pair!==false){
          const both=plan.frame(S,[S.at(row.id),S.at(nearby.id)]);
          if(Math.min(S.view.w/both.w,S.view.h/both.h)>.63)bounds=both;
        }
        bounds=bounds||plan.bounds(S,row.id,row.reason==='Ready'?'wide':'street');
      }else bounds=north(S);
    }
    if(!bounds)return;
    const cam=S.cam;cam.free=false;
    // Smoothly pull back on long jumps rather than racing along every intervening street.
    const x=bounds.x+bounds.w/2,y=bounds.y+bounds.h/2;
    const far=Math.hypot(x-cam.x,y-cam.y)*cam.k/Math.max(1,S.view.w);
    if(cam.ready&&far>1.3&&!motion.matches){
      const ratio=Math.min(5,1+far*.35),w=bounds.w*ratio,h=bounds.h*ratio;
      bounds={x:x-w/2,y:y-h/2,w,h};approach=.85;
    }
    S.gliding=cam.toward(bounds,S.view,S.dt*approach,motion.matches)>2;
    S.inDetail=(manual?.type==='detail'||!manual&&t>=returning&&cue?.lens==='detail'&&cue.id===target)&&target;
  }
  function touch(e){
    if(!app.last?.story.board||app.story?.routes)return;
    if(manual)manual.at=now();
    if(!popup.hidden&&e.type==='pointerdown'&&!popup.contains(e.target)&&!bar.contains(e.target)&&!status.contains(e.target))popup.hidden=true;
    if(e.type==='wheel'&&e.target===canvas||e.type==='click'&&e.target.closest?.('[data-zoom]'))explore();
  }
  for(const e of ['pointerdown','wheel','keydown','click','input','touchmove'])addEventListener(e,touch,{passive:true,capture:true});
  addEventListener('pointermove',e=>{if(e.buttons&&manual)manual.at=now();},{passive:true});
  const original=$('#center').onclick;
  $('#center').onclick=()=>app.story.board?go('center'):original();
  addEventListener('keydown',e=>{
    if(window.wayzHome?.active()||!app.story.board||e.target.closest('input,textarea,select,[contenteditable=true]')||$('dialog[open]')||e.metaKey||e.ctrlKey||e.altKey)return;
    if(e.key==='Escape'&&!popup.hidden){popup.hidden=true;return;}
    const a={a:'auto',o:'overview',n:'north',z:'detail',g:'places'}[e.key.toLowerCase()];
    if(a&&!e.repeat)go(a);
  });

  function panel(tab='queue'){
    if(!popup.hidden&&tab===popup.dataset.tab){popup.hidden=true;return;}
    popup.hidden=false;popup.dataset.tab=tab;
    const title=el('div',{className:'av-head'},text('Auto View','h2'),btn('Close camera settings',()=>popup.hidden=true,'close'));
    const menu=el('div',{className:'av-tabs'});
    for(const [k,v] of [['queue','Priority'],['star','North Star'],['options','Controls']]){
      const b=btn(v,()=>panel(k),'',v);b.setAttribute('aria-pressed',tab===k);menu.append(b);
    }
    const body=el('div',{className:'av-body'}),error=text('','div','av-error');
    popup.replaceChildren(title,menu,body,error);
    function select(label,options,value,change){
      const s=el('select',{ariaLabel:label},...options.map(([value,name])=>el('option',{value,textContent:name})));
      s.value=value;s.onchange=()=>change?.(s.value);
      return s;
    }
    function field(name,...els){return el('label',{className:'av-field'},text(name),...els);}
    function hint(value){return text(value,'p','av-hint');}
    async function set(changes){
      try{await request(changes);error.textContent='';return true;}
      catch(e){error.textContent=e.message;return false;}
    }
    const live=app.pinned&&!story.ended;
    const actors=[...new Set([...story.crew,...rows.map(r=>r.who).filter(Boolean)])];
    const stops=[...rows].sort((a,b)=>a.title.localeCompare(b.title));
    const stopList=stops.map(r=>[r.id,r.title]);
    if(tab==='queue'){
      const mode=select('Camera mode',[['smart','Smart View'],['agent','Agent View'],['manual','Manual']],prefs.mode||'smart',v=>{
        prefs.mode=v;save();hold=v==='manual';
        if(hold)explore('free');else go('auto');
      });
      body.append(field('Mode',mode),hint(!live?'Replay follows recorded work. Live cues and idle return are off.':
        prefs.mode==='agent'?'Agent cues can direct this map until they expire. Your own controls always take priority.':
        'Smart View shares time between active branches. Select a tier or click a stop to focus.'));
      const cue=activeCue();
      if(cue)body.append(btn('Show suggested view',()=>{popup.hidden=true;cue.id==='overview'||cue.id==='north'?go(cue.id):focus(cue.id,cue.lens);},'auto',cue.by+' · '+(label(cue.id)||cue.id)));
      const find=el('input',{type:'search',ariaLabel:'Find a waypoint',placeholder:'Find a waypoint or agent'});
      const list=el('div',{className:'av-list'});
      function render(){
        list.replaceChildren();
        let last=-1;
        for(const r of rows){
          if(![r.title,r.who,r.reason].join(' ').toLowerCase().includes(find.value.toLowerCase()))continue;
          if(last!==r.tier){
            const header=text(plan.tiers[r.tier]+' · '+Math.round(plan.dwell[r.tier]*(prefs.pace||1))+'s','h3');
            header.dataset.tier=r.tier;list.append(header);last=r.tier;
          }
          const jump=btn('Focus '+r.title,()=>{popup.hidden=true;shut();focus(r.id);});
          jump.append(text(r.title,'b'),text([r.who,r.reason].filter(Boolean).join(' · '),'small'));
          const tier=select('Priority for '+r.title,[['auto','Auto'],...plan.tiers.map(t=>[t,t[0].toUpperCase()+t.slice(1)])],cfg.ranks[r.id]||'auto',async value=>{
            if(await set({action:'rank',id:r.id,tier:value})){rows=plan.rank(app.last,cfg,prefs.agent);render();}
          });
          tier.disabled=!live||!able('camera');
          list.append(el('div',{className:'av-row'+(r.id===target?' active':'')},jump,tier));
        }
        if(!list.children.length)list.append(hint('No matching stops.'));
      }
      find.oninput=render;render();body.append(find,list);
    }else if(tab==='star'){
      const scope=select('Direction for',[['','Whole crew'],...actors.map(a=>[a,a])],prefs.agent||'',fill);
      const goal=el('textarea',{rows:3,maxLength:180,dir:'auto',placeholder:app.last.g.goal||'What outcome matters most?',ariaLabel:'North Star goal'});
      const anchor=select('Anchor waypoint',[['','Whole drive'],...stopList],'');
      function fill(){
        const s=Object.hasOwn(cfg.stars,scope.value)?cfg.stars[scope.value]:{};
        goal.value=s.goal||'';anchor.value=s.id||'';
        goal.placeholder=scope.value?cfg.stars['']?.goal||app.last.g.goal||'Use the shared goal':app.last.g.goal||'What outcome matters most?';
      }
      fill();
      const saveStar=btn('Save North Star',async()=>{
        if(await set({action:'star',agent:scope.value,id:anchor.value,goal:goal.value})){
          prefs.agent=scope.value;save();go('north');
        }
      },'north','Save North Star');
      saveStar.className='av-primary';saveStar.disabled=!live||!able('camera');
      body.append(hint('Set a shared direction or one for an agent. An empty personal goal and anchor return that agent to the crew goal.'),
        field('Direction for',scope),field('North Star',goal),field('Anchor waypoint',anchor),saveStar,
        field('Look through',select('Follow perspective',[['','Whole crew'],...actors.map(a=>[a,a])],prefs.agent||'',a=>{prefs.agent=a;save();go('north');})),
        hint('The star frames the goal and current work together. The compass button returns here.'));
    }else{
      const idle=el('input',{type:'number',min:5,max:600,value:cfg.idle,ariaLabel:'Idle seconds'});
      const apply=btn('Save idle time',async()=>{if(await set({action:'idle',seconds:idle.value}))apply.lastChild.textContent='Saved';},'','Set');
      apply.disabled=!able('camera')||!live;
      body.append(field('Idle return · seconds',el('div',{className:'av-inline'},idle,apply)),
        hint('Idle time is shared on this drive. Hold keeps the camera still until you release it.'),
        field('Tour speed',select('Tour speed',[[.6,'Quick'],[1,'Balanced'],[1.7,'Leisurely']],prefs.pace||1,v=>{prefs.pace=Number(v);save();})));
      for(const [key,name] of [['adapt','Return sooner for urgent decisions'],['pair','Frame nearby branches together'],['pip','Picture in picture']]){
        const input=el('input',{type:'checkbox',checked:prefs[key]!==false,onchange:()=>{prefs[key]=input.checked;save();lastKey='';}});
        body.append(el('label',{className:'av-toggle'},input,text(name)));
      }
      body.append(hint('A · Auto View    0 · Recenter    O · Overview    N · North Star    G · Geography    Z · Inspect'));
    }
  }
  function mini(S,r){
    const c=el('canvas',{width:420,height:148}),g=c.getContext('2d');
    const night=globalThis.evolutionMode?.get()?.night();
    g.scale(2,2);g.lineCap='round';g.fillStyle=night?'#364754':'#dfebf5';g.fillRect(0,0,210,74);
    const a=S.at(r.id);
    const px=id=>{const u=S.at(id);return u?[105+(u.x-a.x)*.28,38+(u.y-a.y)*.28]:null;};
    for(const w of [7,4])for(const p of S.places){
      const end=px(p.id);
      for(const d of p.roads||[]){
        const from=px(d);if(!from||!S.g.places.has(d))continue;
        g.strokeStyle=w===7?(night?'#1a2633':'white'):S.life(p.id).state==='arrived'?(night?'#44dffb':'#3a9c6c'):'#879abd';
        g.lineWidth=w;g.beginPath();g.moveTo(...from);const x=(from[0]+end[0])/2;
        g.bezierCurveTo(x,from[1],x,end[1],...end);g.stroke();
      }
    }
    for(const p of S.places){
      const [x,y]=px(p.id);if(x<0||y<0||x>210||y>74)continue;
      g.beginPath();g.arc(x,y,4,0,7);g.fillStyle=S.life(p.id).state==='arrived'?'#198554':'#7283ac';g.fill();
      g.strokeStyle='#fff';g.lineWidth=1.7;g.stroke();
    }
    const color=['#ca4053','#1965d8','#088276','#8060ab'][r.tier];
    g.fillStyle=color+'33';g.beginPath();g.arc(105,38,15,0,7);g.fill();
    g.fillStyle=color;g.beginPath();g.arc(105,38,8,0,7);g.fill();g.stroke();
    inset.replaceChildren(c,text([r.reason,r.who].filter(Boolean).join(' · '),'small'),text(r.title,'b'));
    inset.title='Focus '+r.title;inset.onclick=()=>{shut();focus(r.id);};
  }
  function paint(S){
    window.sharedRoutes?.available(S);
    document.body.classList.toggle('av-live',!!S.story.board);
    if(!S.story.board){
      if(window.mapMotion?.full())mapMotion.setFull(false);
      bar.hidden=status.hidden=inset.hidden=popup.hidden=true;
      window.geography?.close();window.zoomLens?.close();story=null;return;
    }
    if(!openedLink&&app.opened){
      openedLink=true;
      if(['drives','regions','projects'].includes(startPanel)&&startBoard&&app.board===decodeURIComponent(startBoard)){
        explore('places');window.geography?.open(startPanel);
      }
    }
    const geo=window.geography?.active();
    if(!geo)window.geography?.neighbors(S);
    const mobile=S.w<=760;
    const full=window.mapMotion?.full();
    const left=mobile?8:full?14:S.view.x+2;
    const top=full?12:mobile?Math.min($('#words').getBoundingClientRect().bottom+8,S.h-82):Math.max(79,$('#sign').hidden?0:$('#sign').getBoundingClientRect().bottom+9);
    const shield=!$('#card').hidden||!$('#index').hidden||!$('#paces').hidden;
    const narrow=mobile||S.w-left<720;
    const hidden=geo||mobile&&(shield||!full&&document.body.classList.contains('av-unfold'));
    bar.hidden=!!hidden;
    $('#center').ariaLabel='Recenter on work';
    const cue=activeCue(),s=star();
    const leftTime=manual?Math.ceil(timeout()-(now()-manual.at)):Infinity;
    const r=rows.find(row=>row.id===target),alt=rows.find(row=>row.id!==target&&row.eligible&&row.reason!=='Reached');
    const auto=!manual&&!hold;
    const mode=manual?.type==='overview'?'Drive overview':hold?'Held':manual?'Exploring':
      !app.pinned?'Replay':now()<returning?'North Star':cue&&prefs.mode==='agent'?'Agent View':'Smart View';
    const reason=(manual?.type==='north'||now()<returning)?s.goal||label(s.id)||S.g.goal||'Whole drive':
        manual?Number.isFinite(leftTime)?'Return in '+Math.max(0,leftTime)+'s':'Manual':
        cue&&prefs.mode==='agent'?cue.by+' · '+(r?.title||cue.id):r?[r.reason,r.who].filter(Boolean).join(' · '):'Whole drive';
    const key=[S.w,S.h,top,left,mode,reason,auto,shield,geo,globalThis.evolutionMode?.get()?.night(),alt?.id,alt?.title,alt?.reason,hold,manual?.type,prefs.pip,S.story.last,app.pinned,able('atlas'),cfg.rev].join('|');
    if(key!==lastKey){
      lastKey=key;
      for(const n of [bar,status,popup,inset]){
        n.style.setProperty('--av-x',left+'px');n.style.setProperty('--av-y',top+'px');
      }
      for(const [id,b] of Object.entries(controls))b.setAttribute('aria-pressed',String(!!(id==='auto'?auto:id==='hold'?hold:id===manual?.type)));
      controls.auto.lastChild.textContent=hold?'Resume':Number.isFinite(leftTime)&&narrow?'Auto · '+Math.max(0,leftTime)+'s':'Auto View';
      controls.north.title='North Star · '+(s.goal||label(s.id)||S.g.goal||'Whole drive');
      controls.places.hidden=!app.pinned||(!able('atlas')&&app.boards.size<2);
      status.replaceChildren(text(mode,'b'),text(reason));status.title=mode+' · '+reason;
      status.hidden=!!(hidden||narrow||shield);
      inset.hidden=!!(!alt||prefs.pip===false||shield||hidden||S.w-left<735||S.view.h<320||!app.pinned||manual?.type==='detail'||manual?.type==='overview');
      if(!inset.hidden)mini(S,alt);
    }
    if(!geo)window.zoomLens?.paint(S,{target,rows,star:s,manual});
    else window.zoomLens?.close();
  }
  return {due,frame,paint,go,focus,panel,star,request,explore,icon,btn,text,
    // An opt-in lettering preview borrows the camera without changing its saved mode.
    saveView(){
      const saved=manual&&{...manual},owner=story;
      return ()=>{if(owner===story){manual=saved&&{...saved,at:now()};lastKey='';}};
    },
    resetIdle(){if(manual)manual.at=now();},
    rows:()=>rows,target:()=>target,mode:()=>manual?.type||'auto',prefs:()=>prefs,config:()=>cfg};
})();
