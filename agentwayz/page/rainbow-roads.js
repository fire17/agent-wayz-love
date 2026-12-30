// The three evidence lanes share the geography projection and Streets' road
// passes. DOM stop labels are also the keyboard hit targets. No second camera.
(() => {
  'use strict';
  const colors=['#e24b52','#ef8234','#ebba1b','#11a576','#2d79e5','#8650d7'];
  const tint=s=>colors[s]||'#98a9be';
  const lanes=['Implementation','Discovery','UI / UX'];
  const short=['Build','Find','UX'];
  const order=r=>Math.min(...r.refs.map(p=>Number(String(p).replace(/^P/i,''))));
  function chapters(model){
    const out=[];
    for(const b of model?.batches||[]){
      const rows=b.items.filter(r=>r.state==='active').sort((a,b)=>order(a)-order(b));
      if(rows.length)out.push({...b,rows,first:order(rows[0])});
    }
    return out.sort((a,b)=>a.first-b.first);
  }
  function make(tag,cls,txt){
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(txt!=null){node.dir='auto';node.textContent=txt}
    return node;
  }
  function button(cls,label,fn){
    const b=make('button',cls);
    b.type='button';b.title=label;b.setAttribute('aria-label',label);
    b.onclick=e=>{e.stopPropagation();fn(e)};
    return b;
  }
  function place(b,x,y){
    b.style.transform='translate('+x.toFixed(2)+'px,'+y.toFixed(2)+'px) translate(-50%,-50%)';
  }
  function create({create:inspect,buttonEl,rainbow}){
    let board=null,last=null,initial=true,pending=null,failed=null;
    let breadcrumb=null,keepMap=false;
    let cache,groups=[],pins=[],focus='',frame,latest=new Map();
    let numbers=matchMedia('(prefers-contrast: more)').matches;
    const root=document.querySelector('#av-geo');
    const overlay=make('div','rw-places');
    overlay.role='group';overlay.setAttribute('aria-label','Rainbow Ways');
    const bar=make('div','rw-tools'),footer=make('div','rw-summary');
    const more=button('','Sources',()=>open('coverage'));
    const demo=button('','Simulate messages and work',()=>open('demo'));
    const status=button('','Open A goals',()=>open('guide'));
    const key=button('','Three axes',()=>open('key'));
    const index=button('','All requests · Plots A, B, C, Q',()=>open('index'));
    index.innerHTML=rainbow+'<b>Plots</b>';key.textContent='Key';
    const tryDemo=button('','Simulate messages and work',()=>open('demo'));
    tryDemo.className='rw-small-demo';tryDemo.textContent='Demo';
    status.setAttribute('aria-live','polite');
    bar.append(more,demo);footer.append(index,status,key,tryDemo);
    function open(what,id){
      last=document.activeElement;
      view.inspect(what,id);
      if(what==='demo')geography.visitRainbow(0,0,1,true);
    }
    function go(id){
      if(view.sample)return;
      const p=pins.find(p=>p.row.id===id);
      if(p&&frame)geography.visitRainbow(p.x+(frame.w>720?80:0),p.y+(frame.w>720?0:57),2);
    }
    const callbacks={
      updated:t=>latest.get(t.id)||0,
      prerequisites(tasks){
        if(!board?.graph)return [];
        const t=board.ended??board.now(),graph=board.graph(t);
        const result=[];
        for(const task of tasks){
          if(['block','gate','no','rest','answer'].includes(task.status)){
            result.push({task,reason:task.status});continue;
          }
          if(!['place','back','wait'].includes(task.status))continue;
          const p=graph.places.get(task.id);
          if(!p)continue;
          let refs=p.needs||[];
          if(task.status==='wait'){
            const wait=board.events.findLast(e=>e.o.op==='wait'&&e.o.id===task.id)?.o;
            if(!wait?.on){result.push({task,reason:'wait'});continue}
            refs=[...new Set([...refs,...[].concat(wait.on)])];
          }
          const needs=refs.filter(id=>!board.arrived(id,t)).map(id=>graph.places.get(id)?.title||id);
          if(needs.length)result.push({task,needs});
        }
        return result;
      },
      get numbers(){return numbers},
      toggleNumbers(){numbers=!numbers;geography.rainbowChange()},
      target:root,native:true,
      onChange(data){
        const n=data.coverage.pending.length;
        buttonEl.querySelector('i').hidden=!n;
        quick.hidden=!data.batches.length;buttonEl.title='Rainbow Ways · '+data.guide.open+' A · '+n+' pending';
        queueMicrotask(()=>window.geography?.rainbowChange(true));
      },
      refresh(){
        if(view.sample!==root.classList.contains('rw-rehearsal'))geography.visitRainbow(0,0,1,true);
        window.geography?.rainbowChange();
      },
      onClose(){
        director.resetIdle?.();
        window.geography?.rainbowChange();
        if(last?.isConnected)last.focus({preventScroll:true});
      },
      locate:go,
      select(id,path){
        if(!app.story?.board||app.story.routes)return;
        if(!app.story.graph(app.t).places.has(id))driveTimeline.toEnd();
        if(!app.story.graph(app.t).places.has(id))return;
        const current=app.story;
        function jump(){
          if(current!==app.story)return;
          breadcrumb={story:current,path};
          director.go('overview');pick(id);
          if(app.pick===id)document.querySelector('#card .rw-return')?.focus({preventScroll:true});
          if(app.pick===id&&app.last?.cam)director.focus(id);
        }
        if(app.last?.cam)jump();else requestAnimationFrame(jump);
      }
    };
    const view=inspect(callbacks);
    const architecture=window.WayzIntent?.create({root,open,view,buttonEl,enter});
    let guideTarget=null;
    function fromGuide(what,id){
      if(!board||board!==app.story||board.routes||view.sample)return;
      if(overlay.isConnected&&!root.hidden){open(what,id);return}
      guideTarget={what,id,story:board};
      enter(null);
    }
    function enter(id){
      pending=id;
      if(!app.last?.cam||app.story!==board||!window.geography)return;
      if(board?.routes||!board?.board)return;
      if(app.world.id!=='streets')setWorld('streets');
      keepMap=true;director.go('places');
    }
    let keyboardEntry=false;
    buttonEl.onclick=e=>{keyboardEntry=e.detail===0;enter(app.pick)};
    // A focus-only jump lets keyboard users skip the normal timeline controls.
    const quick=button('rw-jump','Jump to Rainbow Ways',()=>{
      if(overlay.isConnected)more.focus({preventScroll:true});
      else buttonEl.click();
    });
    quick.textContent='Rainbow Ways';
    document.body.prepend(quick);
    function receive(story){
      architecture?.receive(story);
      if(!story||story.routes||!story.events){window.RainbowGuide?.clear();return}
      if(failed&&failed.story===story&&failed.last===story.last)return;
      try{
        if(board!==story||story.last<latest.last){latest=new Map();latest.last=0}
        for(let i=story.events.length-1;i>=0;i--){
          const e=story.events[i],o=e.o;
          if(e.n<=(latest.last||0))break;
          if(o.id&&e.n>(latest.get(o.id)||0)&&['place','step','drive','block','wait','arrive','back','upgrade'].includes(o.op))latest.set(o.id,e.n);
        }
        latest.last=story.last;
        if(breadcrumb?.story!==story)breadcrumb=null;
        board=story;view.receive(story);
        window.RainbowGuide?.receive(story,view.snapshot,callbacks.prerequisites,fromGuide);
        if(failed){failed=null;buttonEl.disabled=false}
        if(initial&&story.last&&story.board){
          initial=false;
          let q=location.search;
          try{q=window.parent.location.search||q}catch{}
          const resume=typeof kept!=='undefined'&&kept?.board===story.id&&kept.world==='streets'?kept:null;
          if(resume?.streets||new URLSearchParams(q).get('vision')==='1'){
            let n=0;
            const boot=()=>{
              if(board!==story||n++>=120)return;
              if(!app.last?.cam)return requestAnimationFrame(boot);
              enter(null);
              // Older handovers contain the work camera only. Start them at
              // Fit once. Ordinary updates never reset an interactive pan.
              if(resume&&!geography.resumeRainbow(resume.streets)&&view.current?.batches?.length)
                requestAnimationFrame(boot);
            };
            requestAnimationFrame(boot);
          }
        }
      }catch(e){window.RainbowGuide?.clear();failed={story,last:story.last};buttonEl.disabled=true;console.error('Rainbow unavailable',e)}
    }
    function layout(v,w,query,plan){
      const model=view.current;
      const small=w<680,dx=small?37:98,room=v.span-dx;
      const stacked=small&&v.band>=175&&model.batches.length<=4&&!view.sample;
      const visible=view.sample&&w>680?Math.max(240,Math.min(v.span,w-472)):v.span;
      const offset=view.sample&&w>680?-Math.min(206,w*.235):0;
      const extra=view.sample&&small?-v.band*.28:0;

      const freshest=new Map();
      if(!view.sample){
        const owners=new Set(model.batches.map(g=>g.owner).filter(Boolean));
        for(let index=board.events.length-1;index>=0&&freshest.size<owners.size;index--){
          const {o,by}=board.events[index],person=o.who||by;
          if(!owners.has(person)||freshest.has(person)||!['step','wait','arrive','block','drive','back','upgrade'].includes(o.op))continue;
          freshest.set(person,o.id);
        }
      }
      const rows=chapters(model),total=rows.reduce((n,g)=>n+g.rows.length,0);
      const gap=Math.min(small?11:44,room/(rows.length*4));
      const width=visible-dx-(rows.length-1)*gap;
      const step=width/(total+rows.length*2);
      const y=v.y+Math.min(27,v.band*.12)+extra;
      const pitch=Math.min(87,(v.band+15)/rows.length);
      const space=stacked?Math.max(9,pitch*.186):view.sample&&small?15:Math.max(12,Math.min(32,v.band*.125));
      const first=v.x-visible/2+dx+offset;
      let x=first;groups=[];pins=[];
      for(const [i,g] of rows.entries()){
        const region=plan?.groups[i];
        const size=region?.width??(stacked?room-17:step*(g.rows.length+2));
        const cy=region?.y??(stacked?y+pitch*(i-(rows.length-1)*.5):y+([0,-.72,.52][i%3])*space);
        if(region)x=region.x-size*.5;else if(stacked)x=first;
        const stride=size/g.rows.length;
        const group={...g,x:x+size/2,y:cy,width:size,stride,pins:[]};
        const title=button('rw-region geo-name',g.name,()=>{
          const scale=region?.zoom??Math.min(3,Math.max(1.3,(w-70)/size));
          geography.visitRainbow(group.x,group.y,scale);
        });
        const a=g.rows.filter(r=>r.plot==='A'&&!r.ready).length;
        const owner=g.owner?' · '+g.owner:'';
        const q=g.rows.filter(r=>r.plot==='Q').length;
        const running=new Set(g.rows.flatMap(r=>r.tactics.filter(t=>['drive','step'].includes(t.status)).map(t=>t.id))).size;
        title.append(make('b','',g.name),make('small','',(q?q+' Q':a+' A')+owner));
        if(running){
          const n=make('i','rw-pulse');n.title=running+' driving';
          title.lastChild.prepend(n);
        }
        group.title=title;groups.push(group);
        const lastId=freshest.get(g.owner);
        const linked=lastId&&g.rows.find(r=>r.tactics.some(t=>t.id===lastId));
        if(linked&&!small&&w>=940){
          const task=linked.tactics.find(t=>t.id===lastId);
          const label=task.title+(task.text?' · '+task.text:'');
          const who=button('rw-worker geo-name',label,()=>open('item',linked.id));
          const S=app.last,agent=S?.people.find(p=>p.name===g.owner);
          if(agent&&S.story===board){
            const cv=make('canvas');cv.width=56;cv.height=64;
            const {i,list}=mindOf(S,g.owner);
            figureOf(cv.getContext('2d'),S,g.owner,beingFor(S,g.owner,list[i]?.model),agent,28,32);
            who.append(cv);
          }
          const text=make('span','');
          text.append(make('b','',g.owner+' · '+({step:'working',drive:'driving',arrive:'reached',wait:'waiting',block:'blocked',back:'reopened'}[task.status]||task.status)),make('span','',task.title));
          who.append(text);
          group.worker=who;
        }
        for(const [j,row] of g.rows.entries()){
          const name=row.id.startsWith('pending:')?row.sources[0]?.text:row.ask;
          const label=row.plot+' · '+name+'\n'+lanes.map((l,i)=>l+' '+(row.scores[i]??'?')).join(' · ');
          const b=button('rw-pin',label,e=>{
            // Coarse targets first magnify just this neighbourhood. The same
            // keyboard control can open a known request at every scale.
            if(!view.sample&&stride*frame.z<22&&b.matches(':hover')&&!b.matches(':focus-visible')){
              geography.visitRainbow(x0,cy,Math.min(10,Math.max(1.8,38/stride)));return;
            }
            const box=overlay.getBoundingClientRect();
            // Mouse click coordinates can be truncated to an integer by the
            // browser. Resolve their pixel center for very narrow demo lanes.
            const pixel=n=>Number.isInteger(n)?n+.5:n;
            const hit=e.detail&&cache?.plan?cache.plan.hit(pixel(e.clientX)-box.left,pixel(e.clientY)-box.top):null;
            open('item',hit?.id||row.id);
          });
          const x0=region?.pins[j].x??(x+stride*(j+.5));
          b.append(make('span','rw-stop-title',name));
          b.dataset.goal=row.id;
          const light=()=>{focus=row.id;geography.rainbowChange()};
          const dim=()=>{if(focus===row.id){focus='';geography.rainbowChange()}};
          b.onpointerenter=light;b.onpointerleave=dim;b.onfocus=light;b.onblur=dim;
          const match=!query||[row.ask,g.name,g.owner,row.id,...row.sources.map(t=>t.text),...row.tactics.map(t=>t.title)].join(' ').toLowerCase().includes(query.toLowerCase());
          const pin={row,b,x:x0,y:cy,match,baseMatch:match,group,name,index:pins.length};
          pins.push(pin);group.pins.push(pin);
        }
        x+=size+gap;
      }
      const head=button('rw-head geo-name','Rainbow Ways · All requests',()=>open('index'));
      head.innerHTML=rainbow;
      head.append(make('b','',view.sample?'Rainbow Ways · Demo':'Rainbow Ways'));
      const labels=Array.from({length:stacked?rows.length:1},()=>lanes).flat().map((l,i)=>{
        const b=button('rw-lane geo-name',l,()=>open('key'));
        b.textContent=small?short[i%3]:l;return b;
      });
      const hint=make('span','rw-hint geo-name');
      const nodes=[head,...labels,...groups.flatMap(g=>[g.title,...g.pins.map(p=>p.b),g.worker].filter(Boolean)),hint];
      const was=document.activeElement?.dataset.goal;focus=was||'';
      overlay.replaceChildren(...nodes);
      if(was)pins.find(p=>p.row.id===was)?.b.focus({preventScroll:true});
      const {guide,coverage:c}=model;
      const unverified=groups.reduce((a,g)=>a+g.rows.filter(r=>r.plot==='A').reduce((n,r)=>n+r.missing.length,0),0);
      status.title=guide.action+' · '+unverified+' open checks';
      status.setAttribute('aria-label',guide.open+' A open · '+guide.uncertain+' Q · '+unverified+' open checks');
      more.textContent=c.reviewed+'/'+c.total+(w>820?' sources':'');
      more.setAttribute('aria-label','Sources · '+c.reviewed+'/'+c.total);
      more.title='Sources · '+c.reviewed+'/'+c.total;
      tryDemo.textContent=view.sample?'Exit':'Demo';
      demo.textContent=view.sample?'End demo':'Demo';
      status.textContent=guide.open+' A open'+(guide.uncertain?' · '+guide.uncertain+' Q':'');
      cache={model,v,w,query,space,first,y,labels,head,hint,stacked,visible,offset,extra};
      overlay.classList.toggle('stacked',stacked);
    }
    function paint({ctx:c,v,z,ox,oy,work,scene,info,top,search,query,w,h}){
      frame={w,h,z};
      if(!overlay.isConnected){
        scene.append(overlay);top.append(bar);info.append(footer);
        if(keyboardEntry){keyboardEntry=false;more.focus({preventScroll:true})}
        root.classList.add('rw-integrated');
      }
      const engine=window.LoveRoads?.get();
      // The projection does not touch a board. JS handles DOM and the
      // shared Streets paint passes. Above the module limits, retain JS layout.
      const selected=focus||view.chosen;
      let plan=null;
      if(engine&&view.current.batches.length<=128){
        const key=[v.x,v.y,v.span,v.band,w,z,ox,oy,view.sample,selected,query,numbers];
        if(cache?.model===view.current&&cache.plan&&key.every((val,i)=>cache.last[i]===val)){
          plan=cache.plan;
        }else if(view.current.batches.reduce((n,b)=>n+b.items.length,0)<=4096){
          plan=engine.project(view.current,{v,w,z,ox,oy,sample:view.sample,selected,query,numbers});
          if(!plan.pins.length)plan=null;
        }
        frame.key=key;
      }
      overlay.dataset.geometry=plan?'love-wasm':'streets';
      if(cache?.model!==view.current||cache?.v.span!==v.span||cache?.v.y!==v.y||cache?.v.x!==v.x||cache?.v.band!==v.band||cache?.query!==query||cache?.w!==w)layout(v,w,query,plan);
      cache.plan=plan;cache.last=frame.key;
      const {labels,head,hint}=cache;
      const {space,first,y,stacked,visible,offset,extra}=plan||cache;
      const dock=root.querySelector('#rainbow-ways');
      const chosen=pins.find(p=>p.row.id===view.chosen);
      dock.classList.toggle('rw-dock-left',!view.sample&&!!chosen&&w>680&&ox+chosen.x*z>w/2+4);
      root.classList.toggle('rw-rehearsal',view.sample);
      for(const p of pins){
        p.match=p.baseMatch&&(!view.accepts||view.accepts(p.row));
        p.b.dataset.matched=String(!!p.match);
      }
      const queryText=query||view.filtering?pins.filter(p=>p.match).length+' / '+pins.length:'';
      const summary=index.querySelector('b');
      if(summary.textContent!==(queryText||'Plots'))summary.textContent=queryText||'Plots';
      if(view.sample){
        // Only this projection is replaced. The real feed continues to update
        // behind the demo, whose synthetic messages never enter a live board.
        c.save();c.fillStyle='#dfe6f1';c.fillRect(0,0,w,h);
        if(app.last&&Streets.town){app.last.enter(c);Streets.backdrop(c,{cam:app.last.cam,view:app.last.view,w,h});app.last.leave(c)}
        c.restore();
      }
      const screen=(b,x,y)=>place(b,ox+x*z,oy+y*z);
      const small=w<680;
      const sel=focus||view.chosen;
      const current=pins.find(p=>p.row.id===sel);
      const roads=[];
      const route=(corners,ink,way=false)=>roads.push({line:new Road(rounded(corners,16)),birth:1,drive:ink?1:0,ink,way});
      const point=(x,y,r,col)=>{
        c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
      };
      c.save();c.translate(ox,oy);c.scale(z,z);c.lineCap=c.lineJoin='round';
      const thick=plan?.thick??Math.min(.36,Math.max(.13,(small?.18:.29)/Math.sqrt(z)),(groups.length?Math.min(...groups.map(g=>g.stride)):15)/33);
      const {anchor,at}=work;
      const ground=p=>[anchor.x+(p.x-at.x)*at.k,anchor.y+(p.y-at.y)*at.k];
      const points=at.points||[];
      const linked=new Set(view.sample?[]:current?.row.tactics.map(t=>t.id));
      const hits=points.filter(p=>linked.has(p.id));
      const to=(hits.length?hits:points).reduce((a,p)=>!a||p.y<a.y?p:a,null);
      if(!view.sample&&to&&pins.length){
        const [x0,y0]=ground(to);
        const p=current||(stacked?groups.at(-1).pins:pins).reduce((a,p)=>Math.abs(p.x-x0)<Math.abs(a.x-x0)?p:a);
        const mid=(Math.max(...groups.map(g=>g.y))+space+y0)/2;
        if(!current||hits.length)route([[p.x,p.y+space],[p.x,mid],[x0,mid],[x0,y0]],hits.length?'#3179d5':null);
      }
      let prev;
      for(const [i,g] of groups.entries()){
        c.fillStyle=['#84c5f454','#62dbcd52','#bda4ec5c'][i%3];
        c.beginPath();c.roundRect(g.x-g.width/2,g.y-space*1.59,g.width,space*3.18,9);c.fill();
        if(prev&&stacked){
          const a=prev.pins.at(-1),b=g.pins.at(-1),x=g.x+g.width/2+9;
          route([[a.x,a.y+space],[x,a.y+space],[x,b.y-space],[b.x,b.y-space]]);
        }else if(prev){
          const a=prev.pins.at(-1),b=g.pins[0];
          for(let j=-1;j<=1;j++){
            const m=(a.x+b.x)*.5+j*(prev.y<g.y?-1:1)*Math.min(10,(b.x-a.x)/6);
            route([[a.x,a.y+j*space],[m,a.y+j*space],[m,b.y+j*space],[b.x,b.y+j*space]]);
          }
        }
        for(let k=0;k<g.pins.length;k++){
          const p=g.pins[k],l=g.stride*.5;
          for(let j=0;j<3;j++){
            const native=plan?.pins[p.index];
            const py=native?.lanes[j].y??(p.y+(j-1)*space);
            route([[native?.from??p.x-l,py],[native?.to??p.x+l,py]],p.match?(native?native.lanes[j].ink:tint(p.row.scores[j])):null);
          }
        }
        prev=g;
      }
      if(view.sample){
        const tasks=[...new Map(pins.flatMap(p=>p.row.tactics.map(t=>[t.id,t]))).values()];
        const mid=v.x+offset;
        const rowY=y+space*1.8+(small?53:Math.min(175,v.band*.62));
        const size=Math.min(small?67:151,(visible-5)/Math.max(tasks.length,1));
        const pos=i=>[mid+size*(i-(tasks.length-1)*.5),rowY];
        for(const [i,t] of tasks.entries()){
          const p=pins.find(p=>p.row.tactics.includes(t))||pins.find(p=>p.row.tactics.some(x=>x.id===t.id));
          const [x,yy]=pos(i),joint=yy-(small?17:57);
          const col=t.status==='arrive'?'#119958':['drive','step'].includes(t.status)?'#2367db':null;
          route([[p.x,p.y+space],[p.x,joint],[x,joint],[x,yy]],col);
          if(i)route([pos(i-1),pos(i)],col);
        }
        c.save();c.textAlign='center';c.font='600 '+(small?10:13)+'px Rubik,sans-serif';
        c.lineWidth=3;c.strokeStyle='#fff';c.fillStyle='#234a79';
        for(const [i,t] of tasks.entries()){
          const [x,yy]=pos(i);
          point(x,yy,9,'#fff');
          point(x,yy,7,t.status==='arrive'?'#119958':['drive','step'].includes(t.status)?'#2367db':'#94a8c4');
          c.strokeText(t.title,x,yy+24,size-4);c.fillText(t.title,x,yy+24,size-4);
        }
        const n=tasks.filter(t=>t.status==='arrive').length;
        const summary=tasks.length?n+' / '+tasks.length+' reached · Demo':'Waiting for agent · Demo';
        c.strokeText(summary,mid,rowY+(small?43:59));c.fillText(summary,mid,rowY+(small?43:59));c.restore();
      }
      Streets.paintRoads(c,roads,thick);
      for(const p of pins){
        const native=plan?.pins[p.index];
        const lit=p===current,r=native?.radius??thick*(lit?26:18);
        const caption=p.b.firstChild;
        caption.hidden=!p.match|| (native?!native.caption:(p.group.stride*z<84||space*z<18||z<1.18&&!view.sample||stacked||!p.match));
        if(!caption.hidden)caption.style.width=(native?.caption??Math.min(173,p.group.stride*z-5))+'px';
        if(lit){c.fillStyle='#174ebf30';c.beginPath();c.roundRect(p.x-r*1.35,p.y-space-r*1.4,r*2.7,space*2+r*2.8,r*1.35);c.fill()}
        for(let j=0;j<3;j++){
          const lane=native?.lanes[j],py=lane?.y??p.y+(j-1)*space;
          point(p.x,py,r+1.4/z,lit?'#184581':'white');
          point(p.x,py,r,p.match?(lane?lane.fill:tint(p.row.scores[j])):'#dce3ef');
          if(!p.match)continue;
          if(lane){
            const mark=lane.label;
            if(mark){
              if(mark.disc){
                point(p.x,py,mark.disc,'#fff');c.lineWidth=1.65/z;c.strokeStyle=lane.fill;c.stroke();
              }
              c.font='bold '+mark.font+'px Rubik, sans-serif';c.fillStyle=mark.disc?'#10244b':'#fff';
              c.textAlign='center';c.textBaseline='middle';c.fillText(mark.text,p.x,mark.y);
            }
            continue;
          }
          const score=p.row.scores[j];
          if(p.match&&typeof score==='number'&&!numbers&&r*z<8)continue;
          if(p.match&&(numbers||r*z>=8)&&p.group.stride*z>=12&&space*z>=13){
            const rr=Math.max(6.25/z,r);
            point(p.x,py,rr,'#fff');
            c.lineWidth=1.65/z;c.strokeStyle=tint(score);c.stroke();
            c.fillStyle='#10244b';c.textAlign='center';c.textBaseline='middle';
            c.font='bold '+Math.min(18/z,rr*1.56)+'px Rubik, sans-serif';
            c.fillText(score==null?'?':score==='na'?'–':String(score),p.x,py+.4/z);
            continue;
          }
          if(p.match&&typeof score!=='number'&&r*z>=4.5){
            c.font='bold '+Math.round(r*1.65)+'px Rubik, sans-serif';c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';c.fillText(p.row.scores[j]==null?'?':'–',p.x,py);
          }
        }
        if(native)place(p.b,native.sx,native.sy);else screen(p.b,p.x,p.y);
        p.b.style.width=(native?.width??Math.max(0,Math.min(62,p.group.stride*z)))+'px';
        p.b.style.height=(native?.height??(space*2+thick*48)*z)+'px';
        p.b.setAttribute('aria-pressed',String(view.chosen===p.row.id));
      }
      for(const p of hits){
        const [x,y0]=ground(p);
        c.strokeStyle='#1b60de';c.lineWidth=2/z;c.beginPath();c.arc(x,y0,6/z,0,7);c.stroke();
      }
      c.restore();
      architecture?.paint({c,v,z,ox,oy,w,h,scene,top,pins,space,query});
      const high=Math.min(...groups.map(g=>g.y));
      const titleTop=plan?.titleTop??(high-space*1.6-(stacked?53:70)/z);
      screen(head,v.x+offset,titleTop);
      head.hidden=z<.58||oy+titleTop*z<v.bar+12;
      labels.forEach((l,i)=>{l.hidden=z<.86;screen(l,first-(small?21:52)/z,(stacked?groups[Math.floor(i/3)].y:y)+(i%3-1)*space)});
      for(const [i,g] of groups.entries()){
        const b=g.title;
        b.hidden=z<.60;
        b.style.width=(g.width*z+(small?5:59))+'px';
        if(g.worker){
          g.worker.hidden=z<.9||z>1.26||v.band<176||!!focus;
          screen(g.worker,g.x,g.y+space*1.65+28/z);
        }
        screen(b,g.x,g.y-space*1.62-(stacked?10:23)/z);
      }
      hint.hidden=!current||!focus;
      if(current&&focus){
        hint.textContent=current.row.plot+' · '+current.name;
        hint.dir='auto';
        place(hint,Math.max(Math.min(ox+current.x*z,w-Math.min(163,w*.42)),Math.min(163,w*.42)),oy+(current.y+space*1.75)*z+24);
      }
      window.RainbowGuide?.vision(board,w,h,view.shown||view.sample||architecture?.guideCovered);
      if(guideTarget){
        const target=guideTarget;guideTarget=null;
        if(target.story===board)queueMicrotask(()=>{
          if(target.story===board&&overlay.isConnected&&!root.hidden)open(target.what,target.id);
        });
      }
      if(pending){
        const id=pending;pending=null;
        const p=pins.find(p=>p.row.tactics.some(t=>t.id===id));
        const path=breadcrumb?.story===board&&breadcrumb.path.id===id?breadcrumb.path:null;
        const context=board;
        if(p||path)queueMicrotask(()=>{
          if(context!==board||!overlay.isConnected)return;
          if(path){last=buttonEl;if(view.backTo(path))return}
          if(p)open('item',p.row.id);
        });
      }
    }
    function hide(){
      architecture?.hide();
      window.RainbowGuide?.leaveVision();
      keepMap=false;
      if(!overlay.isConnected)return;
      overlay.remove();bar.remove();footer.remove();root.classList.remove('rw-integrated','rw-rehearsal');
      if(view.shown)view.close();focus='';
    }
    return {receive,paint,hide,architecture,
      get reading(){return overlay.isConnected&&!root.hidden&&(keepMap||view.shown)},
      returnPart(id,story){
        if(!breadcrumb||breadcrumb.story!==story||breadcrumb.path.id!==id)return false;
        const {title,he}=breadcrumb.path;
        return ['rw-return',[id,title,he],()=>{
          const label=he?'חזרה למפה':'Back to map';
          const back=button('rw-return',label+' · '+title,()=>enter(id));
          back.dir=he?'rtl':'ltr';
          back.append(make('b','',label),make('span','',title));
          return [back];
        }];
      },
      searchResult(text){
        const q=text.trim().toLowerCase();
        if(!q)return;
        const match=pins.find(({row,group})=>[row.ask,group.name,group.owner,row.id,...row.sources.map(t=>t.text),...row.tactics.map(t=>t.title)].join(' ').toLowerCase().includes(q));
        if(match){open('item',match.row.id);go(match.row.id)}
      },
      targets(){return overlay.isConnected?cache?.plan?.pins.length||0:0},get sample(){return view.sample},get observing(){return view.observing},escape(){if(architecture?.escape())return true;if(!view.shown)return false;view.close();return true},
      ready:()=>!!(board===app.story&&view.current?.batches?.length&&!board.routes),
      count:()=>view.current?.batches.length||0,
      get snapshot(){return view.snapshot}};
  }
  window.RainbowRoads={create};
})();
