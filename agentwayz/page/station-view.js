/* Loaded on first entry. Work only with public events of the chosen waypoint.
   A tool has a fixed display verb. Arguments, raw replies and unknown payloads
   never enter the projection. Durations describe recorded states, not effort. */
'use strict';
globalThis.StationView=(()=>{
  const names={place:'Planned',change:'Revised',drive:'Started',step:'Progress',back:'Reopened',
    wait:'Waiting',block:'Blocked',arrive:'Reached',ask:'Question',answer:'Answer',
    yes:'Approved',no:'Declined',take:'Route chosen',upgrade:'Improved',landmark:'Landmark',
    layer:'Clarification',layer_move:'Reassigned',layer_ack:'Acknowledged',tool:'Tool call'};
  const verbs=/^(Running a command|Reading|Editing|Writing|Searching|Looking for files|Searching the web|Reading a page|Handing over|Sending many out at once|Asking you something|Running code|Checking a running command|Editing files|Updating the plan|Waiting for a result|Starting a helper|Editing a notebook|Updating the task list|Using a tool)(?: \([\w]{1,30}\))?$/;
  const phase={drive:'working',step:'working',wait:'waiting',block:'blocked',arrive:'done',back:'planned'};
  const type=op=>op==='tool'?'Tools':op==='landmark'?'Files':op.startsWith('layer')?'Layers':
    ['ask','answer','yes','no','take'].includes(op)?'Decisions':'Route';
  function publicRow(e){
    const o=e.o,op=e.kind||o.op;
    if(!Object.hasOwn(names,op))return null;
    let detail='';
    if(op==='tool')detail=verbs.exec(o.text)?.[1]||'Using a tool';
    else if(op==='landmark')detail=e.asset?.name||'Saved file';
    else if(op==='layer')detail=o.title;
    else if(op==='layer_ack')detail=e.by;
    else if(op==='change'||op==='place')detail=o.title||o.do||o.done;
    else if(op!=='layer_move')detail=o.text;
    return {op,title:names[op],group:type(op),time:e.t,n:e.n,detail:String(detail||'')};
  }
  function index(story,id){
    let updates=0,tools=0,omitted=0,cursor=0,anchor,cut=-Infinity,rows=[],files,parts,latest,stamp=0;
    function clear(){
      updates=tools=omitted=0;rows=[];files=new Map();parts=[];latest=null;stamp++;
    }
    clear();
    return function at(end){
      const events=story.events;
      // A project backfill can insert earlier events ahead of the cursor.
      if(end<cut||cursor&&anchor!==events[cursor-1]){cursor=0;clear();}
      while(cursor<events.length&&events[cursor].t<=end){
        const e=events[cursor++];anchor=e;
        if(e.o.id!==id)continue;
        if(e.o.op==='drop'){clear();continue;}
        const row=publicRow(e);
        if(!row){omitted++;stamp++;continue;}
        rows.push(row);stamp++;
        if(row.op==='tool')tools++;
        if(row.op==='step')updates++;
        if(row.op==='landmark'&&e.asset?.name)files.set(e.asset.name,e);
        const state=phase[row.op];
        if(state){
          latest={...row,on:e.o.on||[]};
          if(parts.at(-1)?.state!==state)parts.push({state,start:e.t});
        }
      }
      cut=end;
      return {rows,files,parts,latest,stamp,updates,tools,omitted};
    };
  }
  function totals(parts,end){
    const sum={working:0,waiting:0,blocked:0};
    for(let i=0;i<parts.length;i++){
      const {state,start}=parts[i];
      if(Object.hasOwn(sum,state))sum[state]+=Math.max(0,(parts[i+1]?.start??end)-start);
    }
    return sum;
  }
  function status(s,g,p,t,hit){
    const sign=s.signs(p.id,t),unmet=p.needs.filter(d=>!s.over(d,t));
    if(hit?.op==='arrive'){
      if(p.layers?.some(r=>r.active&&r.rework&&(r.movedAt||r.n)>hit.n))
        return ['Review needed','waiting','A new instruction arrived after completion. Earlier evidence is preserved.'];
      return ['Reached','done',hit.detail||'Arrival recorded.'];
    }
    if(sign.no)return ['Declined','blocked',sign.no==='no'?'Approval was declined.':sign.no];
    if(p.oneway&&!sign.yes)return ['Needs approval','waiting',p.oneway_why||'This step requires approval before work can continue.'];
    if(sign.question)return ['Needs an answer','waiting',sign.question.text];
    if(hit?.op==='block')return ['Blocked','blocked',hit.detail||'No reason recorded.'];
    if(hit?.op==='wait')return ['Waiting','waiting',hit.detail||'The agent has not reported a reason yet.'];
    if(hit?.op==='drive'||hit?.op==='step')return ['In progress','working',hit.detail||'The agent has started this step.'];
    if(unmet.length)return ['Queued','planned','Waiting for '+unmet.length+' prerequisite'+(unmet.length===1?'':'s')+'.'];
    if(hit?.op==='back')return ['Reopened','planned',hit.detail||'Ready to resume.'];
    return ['Ready','planned','No work recorded yet.'];
  }
  function timeSpan(seconds){
    const n=Math.floor(seconds);
    return n>=86400?Math.floor(n/86400)+'d '+Math.floor(n/3600%24)+'h':
      n>=3600?Math.floor(n/3600)+'h '+Math.floor(n/60%60)+'m':n>=60?Math.floor(n/60)+'m '+n%60+'s':n+'s';
  }
  const clock=t=>new Date(t*1000).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
  const dated=t=>new Date(t*1000).toLocaleDateString([],{month:'short',day:'numeric'})+' · '+clock(t);
  const node=(tag,cls='',text='')=>el(tag,{className:cls,textContent:text});
  const words=(tag,cls,text)=>el(tag,{className:cls,dir:'auto',textContent:text});
  const group=(cls,...kids)=>el('div',{className:cls},...kids);
  const action=(name,fn,cls='')=>el('button',{type:'button',className:cls,onclick:fn,textContent:name});
  const paths={
    arrow:'M20 12H4m7-7-7 7 7 7',next:'M9 5l7 7-7 7',close:'M6 6l12 12M6 18 18 6',
    files:'M3 6Q3 4 5 4H10L13 7H19Q21 7 21 9V18Q21 20 19 20H5Q3 20 3 18ZM3 10H21',
    clock:'M12 3a9 9 0 1 0 .01 0M12 7v5l3 2',agent:'M8 6a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4 21v-2a8 6 0 0 1 16 0v2',
    route:'M4 5h12a4 4 0 0 1 0 8H8a3 3 0 0 0 0 6h12M17 16l3 3-3 3',
    flag:'M5 21V4Q9 1 13 4T21 4V14Q17 17 13 14T5 14',
    replay:'M4 5v6h6M4 11a8.5 8.5 0 1 1 2 7M11 9l5 3-5 3z',
    layers:'M2 8 12 3 22 8 12 13Z M2 13 12 18 22 13 M2 17 12 22 22 17',
    paper:'M5 2H14L20 8V22H5ZM14 2V8H20M9 12H16M9 16H16',
    map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16'
  };
  function icon(name){
    const i=node('i','st-icon');
    i.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[name]+'"/></svg>';
    return i;
  }
  function heading(name,title,count){
    const h=node('h3');h.append(icon(name),title);
    if(count!=null)h.append(node('small','st-count',count));
    return h;
  }
  function illustration(){
    const art=node('div','st-art');
    // A small street grid around the same white waypoint. The highlight
    // locates the stop, it never claims a percentage complete.
    art.innerHTML=`<svg aria-hidden="true" viewBox="0 0 480 220" preserveAspectRatio="xMidYMid slice">
      <defs><pattern id="st-grid" width="116" height="90" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)">
        <rect width="116" height="90" fill="#dbe6f2"/><path d="M0 0H116V90H0Z M0 42H116M67 42V90" fill="none" stroke="#f7fbff" stroke-width="6"/>
        <rect x="4" y="45" width="60" height="41" rx="6" fill="#c5dfd6"/>
      </pattern></defs>
      <rect width="480" height="220" fill="url(#st-grid)"/>
      <path d="M218 -35 C199 43 362 69 397 132 S348 203 360 268" stroke="#99d9f4" stroke-width="36" fill="none"/>
      <g fill="none" stroke-linecap="round">
      <defs><path id="st-track" d="M-20 165H136 Q168 165 191 141L209 122 Q229 102 257 102H365 Q412 102 438 62L499 -18" /></defs>
      <use href="#st-track" stroke="#fff" stroke-width="23"/>
      <use href="#st-track" stroke="#8799bb" stroke-width="15"/>
      <use href="#st-track" stroke="#fff" stroke-width="2" stroke-dasharray="7 6"/>
      <path d="M-20 165H136 Q168 165 191 141L209 122 Q229 102 257 102H304" stroke="#307aeb" stroke-width="14"/>
      </g>
      <circle cx="183" cy="148" r="11" fill="#fff" stroke="#307aeb" stroke-width="5"/>
      <circle cx="304" cy="102" r="47" fill="currentColor" opacity=".18"/>
      <circle cx="304" cy="102" r="32" fill="white" stroke="currentColor" stroke-width="8"/>
      <circle cx="304" cy="102" r="17" fill="currentColor"/>
      <path class="st-pause" stroke="white" stroke-width="4.5" d="M299 95V109M309 95V109"/>
      <path class="st-check" stroke="white" stroke-width="4" fill="none" d="M294 101l7 7 13-14"/>
      <path class="st-play" fill="white" d="M299 94L312 102L299 110Z"/>
      <path class="st-stop" stroke="white" stroke-width="4" d="M295 102H313"/>
    </svg>`;
    return art;
  }
  function mount(dialog,initial,first,leave){
    let id=first,read=index(initial.story,id),S=initial,filter='All',limit=12,fileLimit=4;
    let previous='',lastSecond=-1,items=[],previewKey='',stamp=-1,lastPulse=null,tabKey='';
    const stack=[];
    const shell=node('div','st-shell');
    const back=action('Back to map',()=>leave(),'st-back');back.prepend(icon('arrow'));
    const crumb=words('span','st-crumb','Waypoint');
    const mode=node('span','st-mode'),close=action('',()=>leave(),'st-close');
    close.ariaLabel='Close station';close.append(icon('close'));
    const bar=group('st-bar',back,crumb,mode,close);
    const surface=node('div','st-body');
    const statusLabel=node('span','st-state'),agent=words('span','st-agent',''),updated=node('span','st-updated');
    const title=words('h2','','');title.id='st-name';
    const detail=words('p','st-line','');detail.setAttribute('aria-live','polite');
    const live=words('div','st-live','');
    const hero=group('st-hero',illustration(),group('st-intro',group('st-meta',statusLabel,agent,updated),title,detail,live));
    const metrics=group('st-metrics');
    const feed=group('st-feed'),tabs=group('st-tabs'),feedHead=group('st-feed-head');
    const notes=group('st-info'),connections=group('st-card st-related'),gallery=group('st-card st-gallery');
    const omitted=node('p','st-hint');
    const activity=group('st-card st-activity',feedHead,tabs,feed,omitted);
    const sidebar=group('st-sidebar',gallery,connections);
    surface.append(hero,metrics,group('st-grid',group('st-main',notes,activity),sidebar));
    shell.append(bar,surface);
    dialog.classList.add('st-ready');dialog.setAttribute('aria-labelledby','st-name');
    dialog.replaceChildren(shell);back.focus({preventScroll:true});
    function visit(other,returning=false){
      if(!S.g.places.has(other))return;
      if(!returning)stack.push(id);
      id=other;read=index(S.story,id);previous=previewKey=tabKey='';filter='All';limit=12;fileLimit=4;
      stamp=lastSecond=-1;
      back.lastChild.textContent=stack.length?'Previous':'Back to map';
      update(S);surface.scrollTop=0;back.focus({preventScroll:true});
    }
    back.onclick=()=>stack.length?visit(stack.pop(),true):leave();
    const present=()=>app.pinned&&!S.story.ended;
    function stream(end){
      if(!present())return 'Replay · '+clock(end);
      if(app.streamOffline)return 'Reconnecting';
      if(app.tracking==='Paused')return 'Paused';
      if(app.tracking&&!['Following','Manual'].includes(app.tracking))return 'Sync unavailable';
      return 'Live';
    }
    function jump(time){
      leave(()=>{driveTimeline.seek(Math.max(0,time-S.story.t0+.0001));director.focus(id,'detail');});
    }
    function actionOnMap(){
      leave(()=>{director.focus(id);pick(id);});
    }
    function metricsAt(data,end){
      const tm=totals(data.parts,end),count=data.updates;
      const delayed=tm.waiting+tm.blocked;
      const metric=(name,value,cls)=>group('st-metric '+cls,node('b','',value),node('span','',name));
      metrics.replaceChildren(metric('In progress',timeSpan(tm.working),'work'),
        metric('Waiting / blocked',timeSpan(delayed),'delay'),metric('Updates',count,''),
        metric('Tool calls',data.tools,''));
      metrics.title='Time in each reported state. Includes time between reports and excludes time before work started.';
    }
    function renderActivity(){
      const active=items.filter(r=>filter==='All'||r.group===filter);
      const list=[];
      for(const row of active){
        const prev=list.at(-1);
        if(row.op==='tool'&&prev?.op==='tool'&&prev.detail===row.detail){prev.times++;continue;}
        if(list.length>=limit)break;
        list.push({...row,times:1});
      }
      const nodes=list.map(r=>{
        const b=node('div','st-event');
        b.title=dated(r.time);
        b.dataset.kind=r.group;b.dataset.event=r.n;
        const label=r.times>1?r.times+' tool calls':r.title;
        const info=group('st-event-text',node('b','',label));
        if(r.detail)info.append(words('span','',r.detail));
        const time=node('time','',clock(r.time));
        time.title=dated(r.time);
        const replay=action('Replay',()=>jump(r.time),'st-replay');
        replay.ariaLabel='Replay from '+dated(r.time);
        b.append(time,group('st-dot'),info,replay);return b;
      });
      const shown=list.reduce((n,r)=>n+r.times,0);
      if(shown<active.length)nodes.push(action('Show more · '+(active.length-shown)+' remaining',()=>{limit+=20;renderActivity();},'st-more'));
      if(!nodes.length)nodes.push(node('p','st-hint','No recorded updates yet.'));
      const focus=document.activeElement?.closest('.st-event')?.dataset.event;
      feed.replaceChildren(...nodes);
      if(focus)nodes.find(b=>b.dataset.event===focus)?.querySelector("button")?.focus({preventScroll:true});
      for(const button of tabs.children)button.setAttribute('aria-pressed',String(button.textContent===filter));
    }
    function updateActivity(data){
      items=data.rows.slice().reverse();
      const types=new Set(items.map(r=>r.group));
      const groups=['All',...['Route','Tools','Decisions','Layers','Files'].filter(k=>types.has(k))];
      if(!groups.includes(filter))filter='All';
      const key=groups.join('/');
      if(tabKey!==key){
        tabKey=key;tabs.replaceChildren(...groups.map(name=>action(name,()=>{
          filter=name;limit=12;renderActivity();
        })));
      }
      feedHead.replaceChildren(heading('clock','Activity',items.length),node('small','','Replay opens history'));
      omitted.hidden=!data.omitted;
      omitted.textContent=data.omitted+' other '+(data.omitted===1?'record is':'records are')+' omitted. Only supported public events appear here.';
      renderActivity();
    }
    function info(p,data,reason){
      const sections=[];
      const bindings=p.layers?.filter(r=>r.active)||[];
      const label=p.do&&p.do!==p.title?p.do:'';
      if(label||p.done||bindings.length||data.latest?.detail&&data.latest.detail!==reason){
        const box=group('st-card st-brief',heading('layers','Instructions'));
        if(data.latest?.detail&&data.latest.detail!==reason)box.append(node('small','','Last report'),words('p','',data.latest.detail));
        if(label)box.append(words('p','',label));
        if(p.done)box.append(node('small','','Done when'),words('p','',p.done));
        for(const r of bindings){
          const row=group('st-detail',node('small','',r.category+' · Message '+r.message),words('b','',r.text));
          box.append(row);
        }
        sections.push(box);
      }
      notes.replaceChildren(...sections);notes.hidden=!sections.length;
    }
    function links(p,data){
      const nodes=[heading('route','Connections')];
      const needs=new Set([...(data.latest?.on||[]),...p.needs]);
      const following=Array.from(S.g.places.values()).filter(q=>q.needs.includes(id));
      function add(title,ids){
        const valid=ids.map(d=>S.g.places.get(d)).filter(Boolean);
        if(!valid.length)return;
        const container=group('st-links',node('small','',title));
        function page(start){
          for(const q of valid.slice(start,start+6)){
            const b=action('',()=>visit(q.id),'st-link');
            const state=status(S.story,S.g,q,S.t,S.story.latest(q.id,S.t))[0];
            b.append(words('span','',q.title),node('small','',state),icon('next'));container.append(b);
          }
          if(start+6<valid.length){
            const more=action('Show more',()=>{more.remove();page(start+6);},'st-more');container.append(more);
          }
        }
        page(0);nodes.push(container);
      }
      add('Depends on',[...needs]);
      add('Leads to',following.map(q=>q.id));
      if(nodes.length===1)nodes.push(node('p','st-hint','No linked dependencies.'));
      const locate=action('Show on map',actionOnMap,'st-locate');
      locate.prepend(icon('map'));nodes.push(locate);
      connections.replaceChildren(...nodes);
    }
    function files(data){
      const entries=[...data.files.values()].sort((a,b)=>b.n-a.n);
      const key=id+'|'+fileLimit+'|'+able('landmarks')+'|'+entries.map(e=>e.n).join(',');
      if(key===previewKey)return;
      previewKey=key;
      const nodes=[heading('files','Landmarks',entries.length)];
      if(!entries.length)nodes.push(node('p','st-hint','No files attached to this waypoint yet.'));
      for(const e of entries.slice(0,fileLimit)){
        const a=e.asset,preview=a.preview||a;
        const format=a.name.split('.').pop().toUpperCase();
        const row=action('',()=>landmarks.show(e.n,file=>file.o.id===id&&data.files.get(file.asset.name)?.n===file.n),'st-file');
        row.disabled=!able('landmarks');
        row.title=row.disabled?'Preview unavailable':'Preview '+a.name;
        const art=group('st-thumb',icon('paper'));
        if(!row.disabled&&/^image\/(png|jpeg|webp|gif)$/.test(preview.mime)&&preview.size<=1024*1024){
          const img=el('img',{alt:'',loading:'lazy',decoding:'async'});
          img.onerror=()=>img.remove();img.src=landmarks.url(e);art.append(img);
        }
        const size=a.size<1024?a.size+' B':a.size<1048576?Math.ceil(a.size/1024)+' KB':(a.size/1048576).toFixed(1)+' MB';
        row.append(art,group('st-name',words('b','',e.o.text||a.name),node('small','',format+' · '+size+' · '+clock(e.t))),icon('next'));
        nodes.push(row);
      }
      if(entries.length>fileLimit)nodes.push(action('Show more files',()=>{fileLimit+=6;files(data);},'st-more'));
      gallery.replaceChildren(...nodes);
    }
    function update(scene){
      S=scene;
      const p=S.g.places.get(id);
      if(!p){leave();return;}
      const end=S.story.t0+S.t,data=read(end);
      const statusText=stream(end);
      const key=[S.story.last,data.stamp,statusText,able('landmarks')].join('/');
      if(previous!==key){
        const first=previous==='';previous=key;
        const [state,kind,reason]=status(S.story,S.g,p,S.t,data.latest);
        dialog.dataset.state=hero.dataset.state=kind;statusLabel.textContent=state;
        agent.textContent=S.story.driver(id,S.t)||'Unassigned';
        updated.textContent=data.rows.length?dated(data.rows.at(-1).time):'';
        title.textContent=p.title;detail.textContent=reason;
        mode.textContent=statusText;
        mode.classList.toggle('is-live',mode.textContent==='Live');
        if(stamp!==data.stamp||first){
          updateActivity(data);stamp=data.stamp;lastSecond=-1;
        }
        info(p,data,reason);links(p,data);files(data);
      }
      if(lastSecond!==Math.floor(end)){lastSecond=Math.floor(end);metricsAt(data,end);}
      const person=S.people.find(q=>q.name===agent.textContent&&q.place===id&&q.source);
      const pulse=statusText==='Live'&&person&&hero.dataset.state==='working'&&person.text!==detail.textContent?person.text:'';
      if(lastPulse!==pulse){live.hidden=!pulse;live.textContent=lastPulse=pulse;}
    }
    update(initial);
    return {update,current:()=>id,destroy(){if($('#landmarks').open)$('#landmarks').close();gallery.replaceChildren();items=[];}};
  }
  return {index,totals,status,mount};
})();
