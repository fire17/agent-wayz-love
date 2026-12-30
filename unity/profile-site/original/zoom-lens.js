/* A scale-dependent, read-only projection. Unknown records have no payload renderer. */
'use strict';
window.zoomLens=(()=>{
  const {btn,text}=director;
  const wide=el('div',{id:'av-wide',hidden:true}),panel=el('aside',{id:'av-detail',hidden:true,ariaLabel:'Waypoint activity'});
  const halo=el('div',{id:'av-ring',hidden:true,ariaHidden:'true'});
  const posts=el('div',{id:'av-signposts',hidden:true});
  document.body.append(wide,panel,halo,posts);
  let anchors=[],lastScale=0,settledAt=0;
  const wrap=(className,...nodes)=>el('div',{className},...nodes);
  const labels={place:'Planned',change:'Revised',back:'Reopened',drive:'Started',step:'Progress',arrive:'Reached',wait:'Waiting',
    block:'Blocked',tool:'Tool call',landmark:'Landmark',ask:'Question',answer:'Answer',yes:'Approved',no:'Declined',take:'Route chosen',upgrade:'Upgrade',reply:'Agent reply'};
  const category=op=>['ask','answer','yes','no','take','upgrade'].includes(op)?'Decisions':op==='tool'?'Tools':op==='landmark'?'Files':'Route';
  let subject='',source=null,stamp='',summary='',events=[],group='All',limit=10,wideAt=0,oldStory,oldLast=0;
  function close(){window.labelViews?.clear();panel.hidden=wide.hidden=halo.hidden=posts.hidden=true;subject='';stamp=summary='';window.stationZoom?.pin();}
  function collect(S,id){
    const list=[];
    for(const e of S.story.events){
      if(e.t>S.t+S.story.t0||e.o.id!==id)continue;
      if(e.o.op==='drop'){list.length=0;continue;}
      const op=e.kind||e.o.op;
      const known=Object.hasOwn(labels,op);
      const name=known?labels[op]:'Other event';
      // Keep tool arguments, notes, replies and unrecognised payloads out of the lens.
      let body='';
      if(known&&op==='landmark')body=e.asset?.name||'Saved output';
      else if(known&&op==='tool')body=e.o.text?.slice(0,90)||'Tool call';
      else if(known&&op!=='reply')body=(e.o.title||e.o.text||'').slice(0,300);
      list.push({op,name,body,n:e.n,t:e.t,category:category(op)});
    }
    return list.sort((a,b)=>b.t-a.t||b.n-a.n);
  }
  function draw(S,p,row){
    const id=p.id;
    events=collect(S,id);
    const previous=panel.querySelector('.av-feed')?.scrollTop||0;
    const who=S.people.find(a=>a.place===id&&a.is!=='gone');
    const head=wrap('av-head',text([row?.reason,row?.who].filter(Boolean).join(' · ')||'Waypoint','small'),
      btn('Back to street',()=>director.focus(id),'close'));
    const title=text(p.title,'h2');
    const latest=S.story.latest(id,S.t);
    const subtitle=text((who?.at>=latest?.t?who.text:'')||latest?.text||p.done||p.do||'No progress recorded yet.','p','av-live-line');
    const bins=Array(27).fill(0),start=events.at(-1)?.t,span=Math.max(1,(events[0]?.t||0)-(start||0));
    for(const e of events)bins[Math.min(26,Math.floor((e.t-start)/span*27))]++;
    const trace=wrap('av-trace'),peak=Math.max(1,...bins);
    for(const n of bins){const tick=el('i');tick.style.height=(3+20*n/peak)+'px';tick.classList.toggle('signal',!!n);trace.append(tick);}
    const begun=events.findLast(e=>e.op==='drive')?.t;
    const end=row?.reason==='Reached'?events.find(e=>e.op==='arrive')?.t:null;
    const elapsed=begun?Math.max(0,Math.round((end||S.story.t0+S.t)-begun)):0;
    const duration=elapsed>3600?Math.floor(elapsed/3600)+'h '+Math.floor(elapsed/60%60)+'m':elapsed>=60?Math.floor(elapsed/60)+'m '+elapsed%60+'s':elapsed+'s';
    const metrics=wrap('av-metrics',text(events.length+' events'),text(begun?duration+(end?' elapsed':' since start'):'No start yet'));
    const feed=wrap('av-feed'),tabs=wrap('av-tabs');
    for(const k of ['All','Route','Tools','Decisions','Files']){
      const n=k==='All'?events.length:events.filter(e=>e.category===k).length;
      if(!n&&k!=='All'&&k!==group)continue;
      const tab=btn(k+' · '+n,()=>{group=k;limit=10;stamp='';feed.scrollTop=0;},'',k);
      tab.setAttribute('aria-pressed',String(k===group));tabs.append(tab);
    }
    const items=[];
    for(const e of events.filter(e=>group==='All'||e.category===group)){
      const previous=items.at(-1);
      if(group==='All'&&e.op==='tool'&&previous?.op==='tool'&&previous.body===e.body)previous.times++;
      else items.push({...e,times:1});
    }
    for(const e of items.slice(0,limit)){
      const t=new Date(e.t*1000);
      const when=t.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'});
      const file=e.op==='landmark'&&(S.story.assets||[]).findLast(a=>a.t<=S.story.t0+S.t&&a.o.id===id&&a.asset?.name===e.body)?.n===e.n;
      const b=btn((file?'Preview landmark':'Replay from')+' · '+when,()=>{
        if(file){landmarks.show(e.n);return;}
        driveTimeline.seek(Math.max(0,e.t-S.story.t0+.01));director.focus(id,'detail');
      });
      b.dataset.kind=e.category;
      b.append(wrap('av-head',text(e.times>1?e.times+' tool calls':e.name,'b'),text(when,'time')));
      if(!file)b.append(text('Replay from here','small'));
      if(e.body)b.append(text(e.body,'span'));b.title=t.toLocaleString()+(file?' · Preview':' · Replay');feed.append(b);
    }
    if(items.length>limit)feed.append(btn('Show more events',()=>{limit+=24;stamp='';},'','Show '+Math.min(24,items.length-limit)+' more'));
    if(!items.length)feed.append(text('No events in this view yet.','p','av-hint'));
    const actions=wrap('av-actions',btn('Open waypoint',()=>{director.focus(id);pick(id);},'','Waypoint ↗'));
    actions.prepend(stationZoom.button(id));
    if(!app.pinned)actions.append(btn('Back to live',()=>{driveTimeline.toEnd();director.go('auto');},'','Live'));
    else actions.append(btn('Camera priorities',()=>director.panel('queue'),'settings','Priority'));
    for(const [key,name] of [['needs','Previous stop'],['next','Next stop']]){
      const next=key==='needs'?S.g.places.get(p.needs[0]):S.places.find(q=>q.needs.includes(id));
      if(next)actions.append(btn(name+' · '+next.title,()=>director.focus(next.id,'detail'),'',key==='needs'?'‹':'›'));
    }
    panel.replaceChildren(head,title,subtitle,trace,metrics,tabs,feed,actions);feed.scrollTop=previous;
  }
  // Try the last successful placement first. A small amount of clearance
  // before admitting new names prevents flicker along a collision boundary.
  const measure=document.createElement('canvas').getContext('2d');
  function labelWidth(name,detail,active){
    measure.font=(active?'700 15px':'600 13.5px')+' Rubik, sans-serif';
    const heading=measure.measureText(name).width;
    measure.font='500 11.5px Rubik, sans-serif';
    return clamp(Math.ceil(Math.max(heading,measure.measureText(detail).width))+18,98,216);
  }
  function positionPosts(S){
    const v=window.mapMotion?.full()?{x:0,y:0,w:S.w,h:S.h}:S.view,placed=[];
    const now=performance.now();
    if(Math.abs(lastScale-S.cam.k)>.0002){
      lastScale=S.cam.k;settledAt=now+140;
    }
    const floor=v.y+v.h-7;
    const ceiling=Math.max(v.y,$('#av-bar').getBoundingClientRect().bottom+3);
    const captions=[];
    posts.classList.toggle('dark',!!S.dark);
    // The layer controls and driver captions must remain readable and clickable.
    for(const el of document.querySelectorAll('#av-wide:not([hidden]),.wl-pin:not([hidden]),#av-status:not([hidden]),#av-inset:not([hidden]),#side,#dream:not([hidden]),#stops:not([hidden])')){
      const rect=el.getBoundingClientRect();
      if(rect.width&&rect.height&&getComputedStyle(el).visibility!=='hidden')captions.push({x:rect.left+rect.width/2,y:rect.top+rect.height/2,w:rect.width/2,h:rect.height/2});
    }
    // Stop lettering is already painted onto the canvas as the user zooms
    // in. Respect the exact text bounds during the handover between scales.
    if(S.base==='streets'||S.base==='lines'){
      for(const {box:[x1,y1,x2,y2]} of names.items){
        const [x,y]=S.cam.screen((x1+x2)/2,(y1+y2)/2,S.view);
        captions.push({x,y,w:(x2-x1)*S.cam.k/2,h:(y2-y1)*S.cam.k/2});
      }
    }
    for(const [wx,wy,,,box] of S.hits||[]){
      if(!box?.status)continue;
      const [x,y]=S.cam.screen(wx,wy,S.view);
      captions.push({x,y,w:box.w*S.cam.k,h:box.h*S.cam.k});
    }
    for(const a of anchors){
      const {id,sign,active}=a,p=S.at(id),w=Math.min(a.width,v.w-12),h=45;
      let found=false;
      if(p&&w>=92){
        const [x,y]=S.cam.screen(p.x,p.y,S.view);
        const gap=sign.hidden?7:3;
        if(x>=v.x&&x<=v.x+v.w&&y>=v.y-20&&y<=v.y+v.h+20){
          const spots=[[0,active?24:14],[0,-h-14],[w/2+15,-h/2],[-w/2-15,-h/2],
            [-w*.33,34],[w*.33,34],[-w*.33,-h-34],[w*.33,-h-34]];
          const order=active?[0,1,2,3,4,5,6,7]:[1,0,3,2];
          if(active){
            // A caption can cover the usual side. Let the active name
            // slide beside it without displacing the map or its controls.
            spots.push([-w/2-24,-h-25],[w/2+24,-h-25],[-w/2-24,20],[w/2+24,20]);
            order.push(8,9,10,11);
          }
          if(a.slot!=null)order.unshift(...order.splice(order.indexOf(a.slot),1));
          for(const slot of order){
            const [dx,dy]=spots[slot],top=Math.round(y+dy);
            if(top<ceiling||top+h>floor)continue;
            const left=Math.round(clamp(x+dx-w/2,v.x+4,v.x+v.w-w-4));
            const cx=left+w/2,cy=top+h/2;
            if((slot===2||slot===3)&&Math.abs(cx-x)<w/2+6)continue;
            if(captions.some(b=>Math.abs(b.x-cx)<b.w+w/2+gap&&Math.abs(b.y-cy)<b.h+h/2+gap))continue;
            if(placed.some(b=>Math.abs(b.x-cx)<(w+b.w)/2+gap&&Math.abs(b.y-cy)<h+gap))continue;
            if(a.w!==w){sign.style.width=w+'px';a.w=w;}
            if(a.x!==left||a.y!==top){
              sign.style.transform='translate('+left+'px,'+top+'px)';a.x=left;a.y=top;
            }
            a.slot=slot;placed.push({x:cx,y:cy,w});found=true;break;
          }
        }
      }
      // While pinching or wheeling, an empty patch often lasts only one
      // frame. Keep visible names, but wait for a stable gap before adding
      // secondary ones. The active place always gets first choice.
      if(!found){a.clearSince=0;sign.hidden=true;}
      else if(sign.hidden){
        a.clearSince ||= now;
        if(active||now>=settledAt&&now-a.clearSince>=140)sign.hidden=false;
      }
    }
    if(posts.hidden===!!placed.length)posts.hidden=!placed.length;
  }

  function overview(S,state){
    const star=state.star;
    const caption=app.pinned&&(star.goal||S.g.places.get(star.id)?.title)||S.g.goal||S.g.title||'Whole drive';
    const m=S.story.meters(S.t);
    const progress=wrap('av-head',text('North Star','b'),text(m.reached+' / '+m.places+' reached','small'));
    const route=wrap('av-chapters');
    const areas=new Map();
    for(const p of S.places){
      const name=S.g.areas.get(p.in)?.title||'Route';
      if(!areas.has(name))areas.set(name,[]);
      areas.get(name).push(p);
    }
    const segments=areas.size>1?[...areas]:Array.from({length:Math.ceil(S.places.length/8)},(_,i)=>['Stops '+(8*i+1)+'–'+Math.min(8*i+8,S.places.length),S.places.slice(i*8,i*8+8)]);
    const previous=oldStory===S.story?new Map(anchors.map(a=>[a.name,a])):new Map();
    anchors=[];
    const active=new Set(state.rows.filter(r=>r.reason==='Driving').map(r=>r.id));
    const assets=new Map();
    for(const e of S.story.assets||[])if(e.t<=S.story.t0+S.t){
      if(!assets.has(e.o.id))assets.set(e.o.id,new Set());
      assets.get(e.o.id).add(e.asset?.name??e.n);
    }
    for(const [name,stops] of segments){
      const working=stops.find(p=>active.has(p.id))||stops.find(p=>['drive','step'].includes(S.story.latest(p.id,S.t)?.op));
      const dest=working||stops.find(p=>!S.story.over(p.id,S.t))||stops.at(-1);
      const done=stops.filter(p=>S.story.arrived(p.id,S.t)).length;
      const b=btn(name,()=>director.focus(dest.id),'',name);
      b.className=working?'active':done===stops.length?'done':'';
      route.append(b);
      const n=stops.reduce((a,p)=>a+(assets.get(p.id)?.size||0),0);
      const label=working&&name==='Route'?working.title:name;
      const detail=done+'/'+stops.length+' reached'+(n?' · '+n+(n===1?' file':' files'):'');
      b.title=name+' · '+detail;
      b.setAttribute('aria-label',b.title);
      const mark=previous.get(name)||{name,sign:btn('',()=>director.focus(mark.dest))};
      const {sign}=mark;
      if(!mark.description)sign.hidden=true;
      mark.dest=dest.id;
      mark.id=(working||stops[Math.floor(stops.length/2)]).id;
      mark.active=!!working;
      const description=label+' · '+detail+(working?' · Driving':'');
      if(mark.description!==description){
        sign.classList.toggle('now',mark.active);
        sign.title=mark.description=description;sign.setAttribute('aria-label',description);
        sign.replaceChildren(text(label,'b'),text(detail,'small'));
        mark.width=labelWidth(label,detail,mark.active);
      }
      anchors.push(mark);
    }
    anchors.sort((a,b)=>Number(b.active)-Number(a.active));
    if(posts.children.length!==anchors.length||anchors.some((a,i)=>a.sign!==posts.children[i]))
      posts.replaceChildren(...anchors.map(a=>a.sign));
    summary=caption;
    wide.replaceChildren(progress,text(caption,'p'),route);
    route.querySelector('.active')?.scrollIntoView({inline:'center',block:'nearest'});
  }
  function paint(S,state){
    if(!S.places.length){close();return;}
    if(!$('#card').hidden||!$('#index').hidden||!$('#paces').hidden||!$('#av-panel').hidden){
      // A card obscures only its own rectangle. Keep the street names (and
      // the landmark density at this zoom) identical on the rest of the map.
      if(!window.labelViews?.native(S)){close();return;}
      panel.hidden=halo.hidden=posts.hidden=true;subject='';stamp='';
      wide.hidden=S.cam.k>=.34;
      window.stationZoom?.pin();labelViews.paint(S,state.target);return;
    }
    const immersive=window.mapMotion?.full();
    const v=immersive?{x:0,y:0,w:S.w,h:S.h}:S.view,k=S.cam.k,phone=S.w<=760;
    const full=k<.34||state.manual?.type==='overview'||state.manual?.type==='north';
    wide.hidden=!full;
    if(full){
      const now=performance.now();
      if(!summary||oldStory!==S.story||oldLast!==S.story.last||now-wideAt>2000){
        const pos=wide.querySelector('.av-chapters')?.scrollLeft;
        overview(S,state);wideAt=now;oldStory=S.story;oldLast=S.story.last;
        if(pos!=null)wide.querySelector('.av-chapters').scrollLeft=pos;
      }
      wide.style.left=(v.x+10)+'px';
      wide.style.top=(v.y+v.h-(phone?74:78))+'px';
      // A narrow North Star panel must leave the zoom controls clickable.
      const limit=$('#side').getBoundingClientRect().left-v.x-20;
      wide.style.width=Math.max(100,Math.min(v.w-30,limit>0?limit:Infinity,670))+'px';
      if(k<.34&&!window.labelViews?.native(S))positionPosts(S);else posts.hidden=true;
    }else {summary='';posts.hidden=true;}
    window.labelViews?.paint(S,state.target);
    if(k<1.45&&!S.inDetail||full){window.stationZoom?.pin();panel.hidden=halo.hidden=true;subject='';stamp='';return;}
    const [cx,cy]=S.cam.world(v.x+v.w/2,v.y+v.h/2,S.view);
    const dist=p=>{const a=S.at(p.id);return Math.hypot(a.x-cx,a.y-cy);};
    const nearest=S.inDetail?S.g.places.get(S.inDetail):S.places.reduce((a,b)=>dist(b)<dist(a)?b:a);
    if(!nearest||!S.inDetail&&dist(nearest)*k>Math.max(v.w,v.h)*.68){window.stationZoom?.pin();panel.hidden=halo.hidden=true;subject='';return;}
    const a=S.at(nearest.id),[x,y]=S.cam.screen(a.x,a.y,S.view);
    window.stationZoom?.pin(S,nearest,x,y);
    if(!S.inDetail&&window.wayzNav?.enabled()){halo.hidden=panel.hidden=true;subject='';return;}
    halo.hidden=false;halo.style.left=x+'px';halo.style.top=y+'px';
    if(subject!==nearest.id||source!==S.story){subject=nearest.id;source=S.story;group='All';limit=10;stamp='';panel.replaceChildren();}
    const row=state.rows.find(r=>r.id===subject);
    const key=[subject,S.story.last,Math.floor(S.t),app.pinned,row?.reason,S.doing.get(subject),group,limit].join('|');
    panel.hidden=false;
    if(key!==stamp&&!panel.querySelector('button:active')){stamp=key;draw(S,nearest,row);}
    const thin=S.w-v.x<690;
    panel.classList.toggle('compact',thin);
    const width=thin?Math.min(385,S.w-24):338;
    panel.style.width=width+'px';
    panel.style.left=(thin?S.w-width-12:x>v.x+v.w*.56?v.x+10:S.w-width-20)+'px';
    const top=immersive?phone?S.h*.6:74:phone?Math.max(v.y+40,228):Math.max(v.y+12,140);
    const room=immersive?S.h-top-14:Math.max(225,Math.min(S.h-top-14,$('#time').getBoundingClientRect().top-top-8));
    panel.style.top=top+'px';panel.style.maxHeight=room+'px';
    panel.classList.toggle('tight',room<380);
  }
  return {paint,close,selected:()=>subject};
})();
