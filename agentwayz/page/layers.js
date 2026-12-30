/* Waypoint Layers. Derive every surface from the graph at the playhead. */
'use strict';
window.waypointLayers=(()=>{
  const icon='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2 8 12 3 22 8 12 13Z M2 13 12 18 22 13 M2 17 12 22 22 17"/></svg>';
  const node=(tag,className,textContent='')=>el(tag,{className,textContent,dir:'auto'});
  const btn=(text,onclick,cls='')=>el('button',{type:'button',className:cls,textContent:text,onclick});
  const glyph=()=>el('i',{innerHTML:icon});
  const root=node('div','wl-map'), stack=node('aside','wl-stack'), summary=btn('',()=>browse(),'wl-summary');
  const history=node('dialog','wl-history'), pins=new Map();
  history.ariaLabel='Waypoint layers';
  stack.ariaLabel='Effective request';
  const pending=btn('',()=>browse(),'wl-pending');
  pending.hidden=true;pending.setAttribute('aria-live','polite');
  root.append(stack,pending);document.body.append(root,history);$('#mine').before(summary);
  summary.hidden=stack.hidden=true;
  let story,active='',manual=false,muted='',signature='',cardKey='',lastSeen=0,nudge='',listKey='',fired='';
  const current=()=>app.story.graph(app.t);
  const title=p=>p.title.replace(/^watch the video$/i,'Watch video');
  const status=(r,s=story)=>r.active?
    (r.ack&&(!s.driver(r.id,app.t)||s.driver(r.id,app.t)===r.ack)?'Acknowledged by '+r.ack:'Pending acknowledgment'):
    'Superseded';
  const kind=r=>r.category+' · Message '+r.message;
  const review=r=>r.rework&&!story.trips.get(r.id)?.some(t=>t.op==='arrive'&&t.n>(r.movedAt||r.n)&&t.t<=app.t);
  function source(r,phrase=r.refs[0]){
    if(history.open)history.close();
    if(window.wayzNav?.enabled()&&!document.body.classList.contains('nav-route'))wayzNav.panel('route');
    if(!$('#show-requests').closest('nav').hidden)$('#show-requests').click();
    if(innerWidth<=760&&!document.body.classList.contains('av-unfold'))$('#av-route').click();
    active=r.key;manual=true;signature='';
    const span=app.spans.get(phrase);
    if(span){
      if(!span.hasAttribute('data-wl'))span.tabIndex=-1;
      span.focus({preventScroll:true});span.scrollIntoView({block:'center',behavior:'instant'});
    }
  }
  function open(key,point=false){
    if(!app.story.board||app.story.routes)return;
    const g=current(),r=g.layers.get(key);
    if(!r)return;
    if(app.pick)pick('');
    active=key;muted='';manual=true;signature=cardKey='';
    if(!g.places.has(r.id)){browse(key);return;}
    if(point){
      const S=app.last,pt=S?.at?.(r.id);
      if(pt){
        const [x,y]=S.cam.screen(pt.x,pt.y,S.view);
        if(x<S.view.x||x>S.view.x+S.view.w||y<S.view.y||y>S.view.y+S.view.h)
          director.focus(r.id,'detail');
      }
    }
    app.touched=performance.now();
  }
  function dismiss(){
    muted=current().layers.get(active)?.id||'';
    active='';manual=false;stack.hidden=true;signature='';
  }
  function browse(key=''){
    const g=current();
    const head=node('div','wl-heading');
    head.append(glyph(),node('h2','','Waypoint layers'),btn('Close',()=>history.close()));
    const content=node('div','wl-scroll');
    history.replaceChildren(head,content);
    const group=g.layers.get(key)?.id;
    for(const r of [...g.layers.values()].reverse()){
      if(group&&r.id!==group)continue;
      const p=g.places.get(r.id),row=node('article','wl-record');
      row.classList.toggle('wl-old',!r.active);
      const label=node('small','',kind(r)+' · '+new Date((story.t0+r.t)*1000).toLocaleTimeString());
      const line=node('b','',p?title(p):'Choose a waypoint');
      row.append(label,line,node('p','',r.text),node('small','',p?status(r)+(review(r)?' · Review rework':''):'Unassigned · waiting for your choice'));
      if(p)row.append(btn('On map',()=>{history.close();open(r.key,true);}));
      if(r.refs.length)row.append(btn('Original words',()=>source(r)));
      if(!r.projected&&app.pinned&&window.LIVE&&!story.ended){
        const select=el('select',{ariaLabel:'Assign '+r.title+' to a waypoint'});
        select.append(el('option',{value:'',textContent:'Choose a waypoint…'}));
        for(const [id,place] of g.places)select.append(el('option',{value:id,textContent:place.title+' · '+id}));
        select.value=p?r.id:'';
        const note=node('small','');
        const save=btn(p?'Move':'Assign',async()=>{
          if(!select.value||select.value===r.id||!app.pinned)return;
          save.disabled=true;
          try{
            await post('layers',{map:story.id,key:r.key,id:select.value});
            active=r.key;manual=true;muted='';signature='';history.close();
          }catch(e){note.textContent=e.message;save.disabled=false;}
        });
        save.disabled=true;
        select.onchange=()=>{save.disabled=!select.value||select.value===r.id;};
        row.append(el('div',{className:'wl-assign'},select,save),note);
      }
      if(!app.pinned&&!r.projected&&!story.ended)row.append(node('small','','Go live to change the assignment.'));
      content.append(row);
    }
    if(group)head.insertBefore(btn('All',()=>browse()),head.lastChild);
    if(!history.open)history.showModal();
    else content.scrollTop=0;
  }
  function conversation(S,rows){
    const sig=[S.story.last,S.story.count(S.t),active,app.pinned].join('/');
    if(signature===sig&&listKey===$('#talk').firstChild)return;
    signature=sig;listKey=$('#talk').firstChild;
    for(const b of $('#talk').querySelectorAll('.wl-added'))b.remove();
    const refs=new Set(rows.flatMap(r=>r.refs.map(n=>app.spans.get(n))));
    for(const span of $('#talk').querySelectorAll('[data-wl]')){
      if(refs.has(span))continue;
      span.removeAttribute('data-wl');span.removeAttribute('tabindex');span.removeAttribute('role');span.onkeydown=null;
    }
    for(const r of rows){
      const p=S.g.places.get(r.id);
      for(const n of r.refs){
        const span=app.spans.get(n);
        if(!span)continue;
        span.dataset.wl=r.key===active?'selected':r.active?'detail':'old';
        span.setAttribute('role','button');span.tabIndex=0;
        span.onkeydown=e=>{
          if(e.key==='Enter'||e.key===' '){e.preventDefault();open(r.key,true);}
        };
      }
      const m=story.messages[r.message-1];
      if(!r.refs.length||!m?.el)continue;
      if(m.head){
        m.head.classList.add('wl-label');
        m.head.textContent='Message '+r.message+' · '+m.by+' · '+new Date((story.t0+m.s)*1000).toLocaleTimeString();
      }
      const added=btn('',()=>open(r.key,true),'wl-added');
      added.append(glyph(),node('span','',p?(r.active?'Added to ':'Superseded on ')+title(p):'Choose a waypoint'));
      added.setAttribute('aria-pressed',String(r.key===active));m.el.after(added);
    }
    const unresolved=rows.filter(r=>!S.g.places.has(r.id)).length;
    pending.hidden=!unresolved;
    pending.textContent=unresolved+' clarification'+(unresolved===1?'':'s')+' to link ›';
    const selected=S.g.layers.get(active),p=S.g.places.get(selected?.id);
    const count=p?p.layers.length:rows.length;
    const total=p?1:S.g.places.size;
    summary.hidden=!rows.length;
    summary.replaceChildren(glyph(),node('span','',unresolved?unresolved+' awaiting assignment':
      total+' waypoint'+(total===1?'':'s')+' · '+count+' clarification'+(count===1?'':'s')));
    summary.title='Browse all layers and change assignments';
  }
  function card(S,r,p,x,y,left,right,top,bottom){
    const rows=p.layers,alive=rows.filter(l=>l.active);
    const first=p.said?.[0]||p.meant?.[0];
    const key=[r.n,r.key,r.active,review(r),status(r),p.title,first,rows.length,alive.map(l=>l.key),S.story.id].join('/');
    if(key!==cardKey){
      cardKey=key;
      const front=node('div','wl-front');
      const sheet=btn('',()=>r.refs.length?source(r):browse(r.key),'wl-sheet');
      sheet.title=r.refs.length?'Show original words':'View project detail';
      sheet.append(glyph(),el('span',{},node('small','',kind(r)),node('strong','',r.title)));
      const more=btn('•••',()=>browse(r.key),'wl-more');more.ariaLabel='View history and assignments';
      front.append(sheet,more);
      const base=node('div','wl-request'),symbol=node('i','wl-sign',/watch|video|סרטון/i.test(p.title)?'▶':'⚑');
      const info=node('div','');
      info.append(node('small','','Original request'),node('strong','',p.title));
      if(first&&!r.projected&&app.spans.has(first)){
        const link=btn('',()=>source(r,first),'wl-original');
        link.ariaLabel='Show the original request in the conversation';
        link.append(...info.childNodes);info.append(link);
      }
      const effective=alive.filter(l=>l.key!==r.key);
      if(effective.length)info.append(node('p','wl-also',(r.active?'Also active':'Now active')+' · '+effective.map(l=>l.title).join(' · ')));
      const meta=[review(r)?'Review rework':'',status(r),rows.length>1?rows.length+' layers':''].filter(Boolean).join(' · ');
      info.append(node('span','wl-state',meta));base.append(symbol,info);
      const close=btn('×',dismiss,'wl-close');close.ariaLabel='Collapse layers';
      stack.replaceChildren(front,base,close);
    }
    stack.hidden=false;
    const width=Math.min(420,right-left-12);
    stack.style.width=width+'px';
    const driving=S.life(p.id).state==='driving';
    const x0=clamp(x-(driving?36:width/2),left+6,right-width-6);
    const offset=innerWidth<=760&&driving?132:39;
    stack.style.maxHeight=(bottom-top)+'px';
    const h=stack.offsetHeight,above=y-top-offset,below=bottom-y-57;
    const down=above<h&&below>above&&innerWidth>760;
    const y0=clamp(down?y+55:y-h-offset,top,bottom-h);
    stack.classList.toggle('wl-below',down);
    stack.style.setProperty('--anchor',clamp(x-x0,25,width-25)+'px');
    stack.style.left=Math.round(x0)+'px';stack.style.top=Math.round(y0)+'px';
    stack.classList.toggle('wl-floating',down?y0<y+18:y0+h>y-18);
  }
  // The same collision pass that places speech bubbles avoids the lifted sheet.
  function obstacle(S){
    if(story!==S.story||root.hidden||stack.hidden)return [];
    const r=stack.getBoundingClientRect();
    return [[...S.cam.world(r.left-6,r.top-6,S.view),...S.cam.world(r.right+6,r.bottom+6,S.view)]];
  }
  function paint(S){
    const s=S.story;
    if(story!==s){
      story=s;active=muted=signature=cardKey=nudge=fired='';lastSeen=s.last||0;manual=false;
      root.replaceChildren(stack,pending);pins.clear();stack.hidden=summary.hidden=pending.hidden=true;
      if(history.open)history.close();
    }
    const rows=[...S.g.layers.values()];
    if(!rows.length&&summary.hidden)return;
    if(!S.g.layers.has(active)){active='';manual=false;}
    const on=s.board&&!geography.active()&&!document.body.classList.contains('av-away');
    root.hidden=!on;
    const latest=rows.at(-1);
    if(latest?.n>lastSeen&&app.pinned){
      nudge=latest.key;muted='';
      if(latest.id&&S.g.layers.get(active)?.id===latest.id)active=latest.key;
    }
    lastSeen=s.last||0;
    const mobile=innerWidth<=760,words=$('#words').getBoundingClientRect();
    const left=!mobile&&!mapMotion.full()?words.right+6:0,right=innerWidth;
    const bar=$('#av-bar').getBoundingClientRect().bottom;
    const top=mapMotion.full()?10:mobile?Math.max(bar+5,Math.min(words.bottom+4,innerHeight*.44)):Math.max(85,bar+5,$('#sign').getBoundingClientRect().bottom+6);
    const bottom=mapMotion.full()?innerHeight-8:$('#time').getBoundingClientRect().top-6;
    const choices=[],occupied=[],visible=new Set(),avoid=[];
    if(on&&S.cam.k<.34){
      for(const el of document.querySelectorAll('#av-wide:not([hidden]),#side,#av-status:not([hidden]),#av-inset:not([hidden]),#dream:not([hidden])')){
        const r=el.getBoundingClientRect();
        if(r.width&&r.height&&getComputedStyle(el).visibility!=='hidden')avoid.push(r);
      }
      for(const [wx,wy,,,box] of S.hits||[]){
        if(!box?.status)continue;
        const [cx,cy]=S.cam.screen(wx,wy,S.view),w=box.w*S.cam.k,h=box.h*S.cam.k;
        avoid.push({left:cx-w,right:cx+w,top:cy-h,bottom:cy+h});
      }
    }
    for(const [id,pin] of pins){
      if(!S.g.places.get(id)?.layers){pin.remove();pins.delete(id);}
    }
    pending.style.top=(on&&!mapMotion.full()&&document.body.classList.contains('wayz-nav')?Math.max(top,108):top)+'px';
    const zoomed=S.cam.k>=1.16;
    if(!zoomed&&!manual)active='';
    if(!zoomed)muted='';
    for(const p of S.places){
      if(!on||!p.layers?.length||!S.g.places.has(p.id))continue;
      const pos=S.at(p.id),[x,y]=S.cam.screen(pos.x,pos.y,S.view);
      if(x<left||x>right||y<top||y>bottom)continue;
      let pin=pins.get(p.id);
      if(!pin){
        pin=btn('',()=>open(pin.key),'wl-pin');pin.append(glyph(),node('span',''));
        pins.set(p.id,pin);root.append(pin);
      }
      const r=p.layers.findLast(l=>l.active)||p.layers.at(-1);
      pin.key=r.key;pin.lastChild.textContent=p.layers.length;
      pin.title=pin.ariaLabel='Show '+p.layers.length+(p.layers.length===1?' layer':' layers')+' · '+p.title;
      const spots=avoid.length?[[29,-16],[-83,-16],[29,18],[-83,18],[29,-60],[-83,-60]]:[[29,-16]];
      const posFree=spots.map(([dx,dy])=>[clamp(x+dx,left+2,right-58),clamp(y+dy,top,bottom-40)])
        .find(([px,py])=>!occupied.some(([a,b])=>Math.abs(a-px)<56&&Math.abs(b-py)<37)
          &&!avoid.some(r=>px+58>r.left&&px<r.right+4&&py+44>r.top&&py<r.bottom+4));
      if(!posFree)continue;
      const [px,py]=posFree;
      occupied.push([px,py]);visible.add(pin);pin.hidden=false;pin.style.left=Math.round(px)+'px';pin.style.top=Math.round(py)+'px';
      if(nudge===r.key&&fired!==r.key){
        pin.classList.remove('wl-pop');void pin.offsetWidth;pin.classList.add('wl-pop');fired=r.key;
      }
      choices.push({r,p,x,y,pin,d:Math.hypot(x-(left+right)/2,y-(top+bottom)/2)});
    }
    for(const pin of pins.values())if(!visible.has(pin))pin.hidden=true;
    const focused=S.g.layers.get(active);
    const target=choices.find(c=>c.p.id===focused?.id)||
      (!manual&&zoomed&&choices.filter(c=>c.p.id!==muted).sort((a,b)=>a.d-b.d)[0]);
    if(target&&bottom-top>=155&&right-left>226&&!app.pick){
      const {p,x,y,pin}=target,r=focused?.id===p.id?focused:target.r;
      active=r.key;card(S,r,p,x,y,left,right,top,bottom);
      if(nudge===r.key){
        stack.classList.remove('wl-pop');void stack.offsetWidth;stack.classList.add('wl-pop');nudge='';
      }
    }else stack.hidden=true;
    conversation(S,rows);
  }
  addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!stack.hidden&&!$('dialog[open]'))dismiss();
  });
  return {paint,open,browse,obstacle};
})();
