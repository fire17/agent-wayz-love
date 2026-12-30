/* Passive counterpart of the sync check. Consume the already visible follow
   stream incrementally. No requests, map changes, notifications or auto-focus. */
'use strict';
globalThis.RoadGuide=(()=>{
  const fresh=180, gap=360, stale=720, long=1200, cooldown=1800;
  const drive=new Set(['drive','step','wait','arrive','block','back']);
  const revisions=new Set(['drop','change','layer_move','place','layer']);
  const decisions=new Set(['ask','answer','yes','no']);
  function observer(owner){
    const active=new Map(),held=new Set();
    let run={};
    function take(e,now){
      const {o,by}=e,{op,id}=o;
      if(e.restored||e.continuation||e.commit)return;
      if(op==='state'&&o.name===owner&&o.is!=='works'){run={};return;}
      if(typeof id!=='string'||!id)return;
      if(revisions.has(op)||o.rerouted){
        if(active.has(id)||active.has(o.from_id)||by===owner&&!o.draft)run={};
        if(op==='drop'||(['place','change'].includes(op)&&'who' in o&&o.who!==owner))active.delete(id);
        if(op==='drop')held.delete(id);
        return;
      }
      if(decisions.has(op)){
        if(active.has(id))run={};
        if(op==='ask'||op==='no')held.add(id);else held.delete(id);
        return;
      }
      const tool=op==='note'&&e.kind==='tool',file=op==='note'&&e.kind==='landmark';
      if(!drive.has(op)&&!tool&&!file)return;
      const worker=o.who||by;
      if(drive.has(op)&&(!['drive','step'].includes(op)||worker!==owner)){
        const had=active.delete(id);
        if(had&&op!=='arrive')run={};
        if(!had||op!=='arrive')return;
      }
      if(by!==owner||worker!==owner||held.has(id)||(tool||file)&&!active.has(id))return;
      const t=tool?(e.at??e.t):e.t;
      if(!Number.isFinite(t)||t>now+5){run={};return;}
      if(run.last==null||t<run.last||t-run.last>gap)run={start:t,episode:e.n,reports:0};
      run.last=t;
      if(tool){
        active.get(id).update=t;
        if(run.target!==id)Object.assign(run,{calls:0,target:id,firstCall:t,callEpisode:e.n});
        run.calls++;
        return;
      }
      run.calls=0;run.target=null;
      if(op!=='arrive')active.set(id,{start:active.get(id)?.start??t,update:t});
      if(op==='step'||file||op==='arrive'){
        run.reports++;run.first??=t;run.recent=t;run.focus=id;
      }
    }
    function read(now){
      const r=run;
      if(!owner||r.last==null||now-r.last>fresh)return null;
      if(r.last-r.start>=stale&&r.reports>=3&&r.recent-r.first>=480&&now-r.recent<=fresh){
        const rows=[...active].filter(([id])=>!held.has(id));
        const unchanged=rows.filter(([,v])=>r.last-v.update>=stale).map(([id])=>id);
        if(unchanged.length>=2&&rows.filter(([,v])=>r.last-v.start>=stale).length>=4)
          return {reason:'spread',episode:r.episode,current:r.focus,active:rows.length,stale:unchanged,
            count:r.reports,minutes:Math.floor((r.recent-r.first)/60)};
      }
      if(r.calls>=10&&active.has(r.target)&&!held.has(r.target)&&r.last-r.firstCall>=long)
        return {reason:'milestone',episode:r.callEpisode,current:r.target,active:[...active.keys()].filter(p=>!held.has(p)).length,stale:[],
          count:r.calls,minutes:Math.floor((r.last-r.firstCall)/60)};
      return null;
    }
    return {take,read};
  }

  let story,scan,cursor=0,anchor,box,button,caption,details,why,inspect,others,signature='',expires=0,key,mute;
  function showDetails(on){
    details.hidden=!on;
    button.setAttribute('aria-expanded',String(on));
  }
  function dismiss(){
    if(!box||box.hidden)return;
    mute={episode:box.dataset.episode,until:Date.now()/1000+cooldown};
    try{localStorage.setItem(key,JSON.stringify(mute));}catch{}
    hide();
  }
  function hide(){
    if(box&&!box.hidden){box.hidden=true;showDetails(false);expires=0;}
    signature='';
  }
  function init(){
    box=el('aside',{id:'road-guide',ariaLabel:'Road Guide',hidden:true});
    const sign=el('i',{ariaHidden:'true'});
    sign.innerHTML='<svg viewBox="0 0 24 24"><path d="M12 3v18m-7 0h14M3 5h15l3 3-3 3H3zm2 9h14l-3 3H5z"/></svg>';
    caption=el('span');
    button=el('button',{type:'button',className:'rg-toggle',onclick:()=>showDetails(details.hidden)},
      sign,el('b',{textContent:'Road Guide'}),caption);
    button.setAttribute('aria-controls','rg-details');
    const close=el('button',{type:'button',className:'rg-dismiss',ariaLabel:'Dismiss Road Guide on this map',
      title:'Dismiss on this browser',textContent:'×',onclick:dismiss});
    why=el('p');
    inspect=el('button',{className:'rg-inspect',type:'button',dir:'auto'});
    others=el('div',{className:'rg-others'});
    details=el('div',{id:'rg-details'},why,inspect,others);
    box.append(button,close,details);
    box.onkeydown=e=>{
      if(e.key==='Escape'&&!details.hidden){e.stopPropagation();showDetails(false);button.focus();}
    };
    $('#map-tools').after(box);
    showDetails(false);
    addEventListener('storage',e=>{
      if(e.key!==key)return;
      try{mute=JSON.parse(e.newValue);}catch{mute=null;}
      signature='';expires=0;
    });
  }
  // Only user-visible structure is inspected. Activity labels and message bodies
  // are never part of the vocabulary test. Keep in sync with road_guide/shape.py.
  function audit(events,owner=''){
    const nodes=new Map(),areas=new Set(),refs=new Map(),fan=new Map(),before=new Map();
    const list=k=>{if(!fan.has(k))fan.set(k,[]);return fan.get(k);};
    for(const e of events){
      const o=e.o,{op,id}=o;
      if(op==='said'){for(const p of o.phrases||[])refs.set(p.n,e.n);continue;}
      if(!id||typeof id!=='string')continue;
      if(op==='area'){areas.add(id);continue;}
      if(op==='drop'){nodes.delete(id);continue;}
      let p=nodes.get(id);
      if((op==='place'||op==='change')&&!areas.has(id)){
        if(!p&&op==='change')continue;
        p||={order:e.n,author:e.by,after:[]};
        if(op==='change'&&o.after!=null)delete p.follows;
        for(const k of ['in','after','follows','who','said','title'])if(o[k]!=null)p[k]=o[k];
        nodes.set(id,p);
      }else if(p&&drive.has(op)){
        p.who=o.who||e.by;
        if(op==='drive'||op==='step'){p.start??=e.n;delete p.end;}
        else if(op==='arrive')p.end=e.n;
        else {delete p.start;delete p.end;}
      }
    }
    let forks=0,joins=0,longest=0,issue=null;
    for(const [id,p] of nodes){
      const a=[...new Set(p.after.filter(x=>x!==id&&nodes.has(x)))];
      if(!a.length&&nodes.get(p.follows)?.order<p.order)a.push(p.follows);
      before.set(id,a);
      if(a.length>1)joins++;
      if(!a.length)list(null).push(id);
      for(const k of a)list(k).push(id);
    }
    const worker=p=>p.who||p.author;
    function inspect(stops,reason,sequential=0){
      const rows=stops.map(id=>nodes.get(id));
      if(owner&&rows.filter(p=>worker(p)===owner).length*3<stops.length*2)return;
      const groups=new Set(rows.map(p=>p.in).filter(Boolean)).size;
      const phrases=rows.flatMap(p=>typeof numbers==='function'?numbers(p.said??[]):p.said||[]);
      const briefs=new Set(phrases.map(n=>refs.get(n)).filter(Boolean)).size;
      if(reason==='chain'){
        if(groups<3&&(groups||stops.length<12)&&briefs<3)return;
        const words=new Map();
        for(const p of rows)for(const w of new Set(String(p.title||'').toLowerCase().match(/\p{L}{4,}/gu)||[]))
          words.set(w,(words.get(w)||0)+1);
        if(groups<3&&(words.size<6||[...words.values()].some(n=>n*3>=stops.length*2)))return;
      }else if(groups<2&&briefs<3)return;
      if(!issue||issue.stops.length<stops.length)
        issue={reason,episode:reason+'-'+rows[0].order,stops,groups,briefs,sequential};
    }
    for(const [id,parents] of before){
      if(list(id).length>1)forks++;
      if(parents.length===1&&list(parents[0]).length===1)continue;
      const ids=[id],seen=new Set(ids);
      while(list(ids.at(-1)).length===1){
        const child=list(ids.at(-1))[0];
        if(seen.has(child)||before.get(child).length!==1)break;
        ids.push(child);seen.add(child);
      }
      longest=Math.max(longest,ids.length);
      if(ids.length>=9)inspect(ids,'chain');
    }
    for(const ids of fan.values()){
      const leaves=ids.filter(k=>!list(k).length&&before.get(k).length<=1);
      if(leaves.length<6)continue;
      const rows=leaves.map(k=>nodes.get(k));
      if(new Set(rows.map(worker)).size!==1)continue;
      const intervals=rows.filter(p=>p.start&&p.end).sort((a,b)=>a.start-b.start);
      if(intervals.length<5||intervals.some((p,i)=>i>0&&intervals[i-1].end>=p.start))continue;
      inspect(leaves,'fan',intervals.length);
    }
    return {forks,joins,longest,issue,groups:new Set([...nodes.values()].map(p=>p.in).filter(Boolean)).size};
  }

  let snapshot=null,bird=null,report=null,dirty=true,scoped=false,worker='';
  // Read the same graph used to draw the tray. Work status is orthogonal.
  function placement(g){
    const sizes=new Map(),used=new Set(),grouped=new Set();
    for(const p of g.places.values()){
      sizes.set(p.map,1+(sizes.get(p.map)||0));
      if(g.areas.has(p.in))grouped.add(p.map);
      for(const id of p.after)used.add(id);
    }
    const stops=[],staged=[];
    for(const p of g.places.values()){
      if(p.incoming)stops.push(p.id);
      else if(!grouped.has(p.map)&&sizes.get(p.map)>1&&p.draft&&!used.has(p.id)&&!p.after.length)staged.push(p.id);
    }
    if(!stops.length&&!staged.length)return null;
    const ids=[...stops,...staged].reverse();
    return {reason:'placement',episode:'placement-'+ids[0],stops:ids,incoming:stops.length};
  }
  const structure=h=>h?.reason==='placement'||h?.reason==='chain'||h?.reason==='fan';
  const headline=h=>!h?'No current suggestion':h.reason==='placement'?h.stops.length+' to place':h.reason==='chain'?h.stops.length+' stops in one line':
    h.reason==='fan'?h.stops.length+' separate ends':h.reason==='spread'?h.active+' active · '+h.stale.length+' quiet':h.minutes+' min of tools';
  function explanation(h){
    if(!h)return 'No pattern needs a review right now. A clear route can still have work left.';
    if(h.reason==='placement')return (h.incoming?h.incoming+' in Incoming requests. ':'')+
      'These requests still need a home. Group them by outcome or link their actual prerequisites. Reaching a stop preserves its result.';
    if(h.reason==='chain')return h.stops.length+' stops run without a junction'+(h.groups>=3?' across '+h.groups+' groups':h.briefs>=3?' across '+h.briefs+' requests':'')+
      '. Which ones need the previous result? Group by outcome, branch at shared inputs and rejoin at tests. The timeline keeps the order.';
    if(h.reason==='fan')return h.sequential+' stops ran one at a time for one worker. Check where a result fed another stop. Keep independent paths separate.';
    if(h.reason==='spread')return h.stale.length+' of '+h.active+' active stops have had no update for at least 12 min while progress continued elsewhere.';
    return h.count+' tool calls over '+h.minutes+' min without a waypoint update. A tool call alone does not confirm a result.';
  }
  function jump(id){
    if(details)showDetails(false);
    shut();director.focus(id,'detail');
  }
  function perch(x,y,visible){
    if(!bird){
      bird=el('button',{id:'rg-bird',type:'button',onclick:()=>visit('roadguide')});
      document.body.append(bird);
    }
    bird.hidden=!visible;
    if(!visible)return;
    const left=Math.round(x-21)+'px',top=Math.round(y-43)+'px';
    if(bird.style.left!==left)bird.style.left=left;
    if(bird.style.top!==top)bird.style.top=top;
    const text='Road Guide · '+(report?headline(report):'Inspect the route');
    if(bird.title!==text){bird.title=text;bird.setAttribute('aria-label',text);}
    bird.classList.toggle('rg-ping',!!report&&!!box&&!box.hidden);
    const count=report?.reason==='placement'&&box&&!box.hidden?String(report.stops.length):'';
    if(count&&bird.dataset.pending!==count)bird.dataset.pending=count;
    if(!count&&bird.hasAttribute('data-pending'))delete bird.dataset.pending;
  }
  function destinations(S){
    const seen=new Set(),rows=[];
    const receipt=S.story.events.findLast(e=>e.kind==='bridge_intake'&&e.by==='roadguide'&&
      e.o.op==='note'&&Number.isInteger(e.o.turn)&&Number.isFinite(e.t));
    for(let i=S.story.events.length-1;i>=0&&rows.length<6;i--){
      const e=S.story.events[i],o=e.o;
      if(e.kind!=='placement'||e.by!=='roadguide'||o.op!=='change'||seen.has(o.id))continue;
      const p=S.g.places.get(o.id),area=S.g.areas.get(o.in);
      if(!p||p.in!==o.in||!area)continue;
      seen.add(o.id);
      const when=new Date(e.t*1000).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
      rows.push(el('button',{type:'button',onclick:()=>jump(o.id)},
        el('b',{dir:'auto',textContent:p.title}),el('small',{dir:'auto',textContent:area.title+' · '+when})));
    }
    const out=rows.length?[head('Filed by Road Guide'),el('div',{className:'rg-list rg-filed'},...rows)]:[];
    if(receipt){
      const at=new Date(receipt.t*1000).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
      out.push(para('Love Bridge received input #'+receipt.o.turn+' · '+at+' · delivery only','when'));
    }
    return out;
  }
  function card(S,g){
    const active=app.pinned&&!app.streamOffline&&app.tracking!=='Paused'&&!S.story.ended;
    const h=active?report:null,stats=active?snapshot:null;
    renew($('#card'),[
      ['who',[g.id],()=>[closing(),el('div',{className:'who'},picture(signFor(g.id),64),
        el('div',{},el('h2',{textContent:g.name}),para('Request routing · route checks','when')))]],
      ['quality',[active,stats,h],()=>{
        if(!active||!stats)return [para('Return to the live drive to check its structure. Replay keeps the original route.')];
        const grid=el('div',{className:'rg-score'});
        for(const [label,value] of [['Groups',stats.groups],['Forks',stats.forks],['Joins',stats.joins],['Longest line',stats.longest]])
          grid.append(el('div',{},el('b',{textContent:value}),el('span',{textContent:label})));
        const filing=h?.reason==='placement';
        const history=S.story.events?destinations(S):[];
        const items=h?[head(headline(h)),para(explanation(h))]:[];
        if(!h&&!history.length)items.push(head(headline(h)),para(explanation(h)));
        if(window.IncomingDemo)items.unshift(el('button',{type:'button',className:'rg-demo',
          textContent:'▶  Incoming requests  ·  20s demo',onclick:e=>IncomingDemo.open(e.currentTarget)}));
        if(h){
          const stops=h.stops||[h.current,...h.stale];
          const list=el('div',{className:'rg-list'});
          for(const id of stops){
            const p=S.g.places.get(id);
            if(p)list.append(el('button',{type:'button',dir:'auto',textContent:p.title,onclick:()=>jump(id)}));
          }
          items.push(list);

          if(filing&&stats.issue)items.push(head(headline(stats.issue)),para(explanation(stats.issue)));
        }
        items.push(...history,grid);
        items.push(el('button',{className:'rg-whole',type:'button',textContent:'See the whole route',onclick:()=>{shut();director.go('overview');}}));
        return items;
      }]
    ]);
  }

  function paint(S){
    if(!S.story.board||S.story.routes||S.story.ended||!app.pinned||app.streamOffline||
       app.tracking==='Paused'||(document.body.classList.contains('following')&&!['Following','Manual'].includes(app.tracking))){
      hide();report=null;expires=0;return;
    }
    const events=S.story.events,now=Date.now()/1000;
    if(!events?.length){hide();report=null;return;}
    const personal=document.body.classList.contains('following');
    if(story!==S.story||cursor&&anchor!==events[cursor-1]||personal!==scoped){
      hide();story=S.story;cursor=0;anchor=null;expires=0;snapshot=null;report=null;dirty=true;scoped=personal;
      const first=events[0];
      worker=personal&&first.o.op==='crew'&&first.by===first.o.name?first.by:'';
      scan=worker?observer(worker):null;
      key='wayz.roadGuide.'+story.id+'.'+first.t;
      try{mute=JSON.parse(localStorage.getItem(key));}catch{mute=null;}
    }
    if(cursor===events.length&&now<expires)return;
    while(cursor<events.length){
      anchor=events[cursor++];scan?.take(anchor,now);
      const op=anchor.o.op;
      if(anchor.kind==='bridge_intake'||['area','place','drop','change','drive','arrive','wait','block','back'].includes(op))dirty=true;
    }
    expires=now+5;
    if(dirty){
      // A restored project can contain backdated evidence. Append order
      // matches the owning worker even when the timeline is chronological.
      snapshot=audit(S.story.connected?[...events].sort((a,b)=>a.n-b.n):events,worker);
      snapshot.placement=personal?placement(S.g):null;
      dirty=false;
    }
    const h=report=snapshot.placement||scan?.read(now)||snapshot.issue;
    const id=h?.stops?.[Math.floor(h.stops.length/2)]||h?.current;
    if(!h||!S.g.places.has(id)||mute&&(mute.episode===String(h.episode)||(h.reason!=='placement'&&mute.until>now))){
      hide();return;
    }
    if(!box)init();
    const stamp=JSON.stringify([h,S.g.places.get(id).title]);
    if(stamp===signature)return;
    if(box.dataset.episode!==String(h.episode))showDetails(false);
    signature=stamp;box.hidden=false;box.dataset.episode=h.episode;
    caption.textContent=headline(h);
    why.textContent=explanation(h);
    inspect.textContent=structure(h)?'See affected stops →':
      (h.reason==='spread'?'Latest progress · ':'Activity · ')+S.g.places.get(id).title;
    inspect.onclick=()=>{showDetails(false);if(structure(h))visit('roadguide');else jump(id);};
    others.replaceChildren();
    if(h.reason==='spread'){
      const links=el('details',{},el('summary',{textContent:'Review quiet stops ('+h.stale.length+')'}));
      for(const stop of h.stale){
        const p=S.g.places.get(stop);
        if(p)links.append(el('button',{dir:'auto',type:'button',textContent:p.title,onclick:()=>jump(stop)}));
      }
      others.append(links);
    }
  }
  return {observer,audit,placement,paint,card,perch,alert:()=>!!report&&!!box&&!box.hidden};
})();
