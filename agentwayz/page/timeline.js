/* Linked time ruler, track editor and review of one drive. The page owns the
   playhead in seconds. Zoom, comparison and filters never alter recorded events. */
'use strict';
const driveTimeline = (() => {
  const dock=$('#time'), play=$('#play'), live=$('#speed'), told=$('#told');
  const paths={
    prev:'M5 5v14M19 5 8 12l11 7z', next:'M19 5v14M5 5l11 7-11 7z',
    linear:'M4 18 20 6', parabolic:'M4 18Q14 18 20 5',
    minus:'M5 12h14',plus:'M5 12h14M12 5v14', fit:'M3 5v14M21 5v14M9 9l-3 3 3 3M15 9l3 3-3 3',
    tracks:'M3 6h18M3 12h18M3 18h18M7 4v4m9 2v4M9 16v4',
    review:'M4 20V10m5 10V4m6 16v-6m5 6V7',search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6',
    more:'M5 9l7 7 7-7', expand:'M5 15l7-7 7 7',close:'M6 6l12 12M6 18 18 6',
    star:'m12 2 3 6.5 7 .9-5.1 5 1.2 7L12 18l-6.1 3.4 1.2-7L2 9.4l7-.9z',
    loop:'M3 11V9q0-3 3-3h14l-3-3m3 3-3 3M21 13v2q0 3-3 3H4l3 3m-3-3 3-3',
    skip:'m4 5 9 7-9 7zm10 0 7 7-7 7',help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3h.01',
    agent:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 8 0 0 1 16 0',
    layer:'M2 8 12 3 22 8 12 13Z M2 13 12 18 22 13 M2 17 12 22 22 17',
    arrive:'M5 21V4q4-3 8 0t7 0v11q-3 3-7 0t-8 0',
    request:'M4 4h16v12H9l-5 4zM8 8h8m-8 4h5',tool:'m7 6-5 6 5 6m10-12 5 6-5 6M14 4l-4 16',
    landmark:'m12 3 9 5v9l-9 5-9-5V8zM3 8l9 5 9-5m-9 5v9',clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2'
  };
  const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(paths[k]||paths.request)+'"/></svg>';
  const button=(k,hint,label='')=>'<button id="dt-'+k+'" title="'+hint+'" aria-label="'+hint+'">'+icon(k)+(label ? '<span>'+label+'</span>' : '')+'</button>';
  dock.innerHTML=`
    <div id="dt-grip" title="Drag to resize · Double-click to reset"></div>
    <div id="dt-tools">
      <div id="dt-move">${button('prev','Previous event (←)')}<i></i>${button('next','Next event (→)')}</div>
      <button id="dt-clock" title="Switch between local and elapsed time"><b></b><small></small></button>
      <div id="dt-ratebox"><select id="dt-rate" aria-label="Playback speed" title="Playback speed · Tour follows the visible scale">
      <option value="0">Tour</option><option value=".5">0.5×</option><option value="1">1×</option><option value="2">2×</option><option value="5">5×</option><option value="15">15×</option><option value="60">60×</option><option value="300">300×</option><option value="600">600×</option></select>
      ${button('skip','Skip gaps longer than two minutes')}${button('loop','Loop the visible range')}</div>
      <div id="dt-modes" class="dt-segment">${button('linear','Linear · equal width for equal time','Linear')}${button('parabolic','Parabolic · expand steps and compress quiet time','Parabolic')}</div>
      <label id="dt-weight" title="Spread short steps apart and compress long gaps">Spread<input type="range" min="0" max="100" aria-label="Spread steps"></label>
      <div id="dt-zoom">${button('minus','Zoom out (−)')}${button('fit','Fit entire drive (F)','Fit')}${button('plus','Zoom in (+)')}</div>
      ${button('tracks','Choose tracks','Tracks')}${button('search','Find an event (/)')}${button('review','Review this drive','Review')}
      ${button('help','Timeline controls')}${button('expand','Expand timeline')}${button('more','Minimize timeline')}
    </div>
    <div id="dt-body">
      <div id="dt-tape">
        <div id="dt-ruler"><button id="dt-window" title="Choose visible time range"></button><canvas aria-hidden="true"></canvas></div>
        <div id="dt-lanes"></div>
        <div id="dt-trend"><button id="dt-trend-key" title="Change chart"></button><canvas aria-label="Change over time"></canvas></div>
        <div id="dt-over"><button id="dt-all" title="Fit entire drive">Full drive</button><canvas aria-label="Drag to move or resize the visible range"></canvas></div>
        <div id="dt-glass"><div id="dt-cursor" role="slider" tabindex="0" aria-label="Drive time" aria-valuemin="0"></div><div id="dt-hover" hidden></div><div id="dt-brush" hidden></div></div>
      </div>
      <section id="dt-panel" hidden aria-label="Drive details">
        <div id="dt-tabs"><button data-panel="review">Drive review</button><button data-panel="events">Events</button><button data-panel="saved">${icon('star')} Saved</button>${button('close','Close drive details')}</div>
        <div id="dt-report"></div>
        <div id="dt-find" hidden><input type="search" placeholder="Find steps, agents, words…" aria-label="Search timeline"><select aria-label="Event type"></select></div>
        <div id="dt-results" hidden></div>
      </section>
    </div>
    <div id="dt-foot"><div id="dt-keys"></div></div>
    <div id="dt-menu" hidden></div><div id="dt-detail" hidden></div><div id="dt-tip" hidden></div>`;
  $('#dt-move i').replaceWith(play);
  $('#dt-clock').after(live);
  $('#dt-foot').prepend(told);
  const tape=$('#dt-tape'), lanes=$('#dt-lanes'), ruler=$('#dt-ruler canvas'), overview=$('#dt-over canvas'),
    cursor=$('#dt-cursor'), tip=$('#dt-tip'), detail=$('#dt-detail'), menu=$('#dt-menu'), panel=$('#dt-panel'),
    find=$('#dt-find input'), filter=$('#dt-find select'), results=$('#dt-results'), rate=$('#dt-rate');
  const light={drive:'#316fee',step:'#316fee',arrive:'#099665',wait:'#c48308',block:'#e04654',change:'#bd4c9b',landmark:'#bf7b02',
    tool:'#027fa0',request:'#7954d6',decision:'#b54ba5',reply:'#536ac8',state:'#7986a2',plan:'#8696b9',chapter:'#406fc9'};
  const dark={drive:'#77aaff',step:'#77aaff',arrive:'#53dba6',wait:'#ffc959',block:'#ff8792',change:'#ff90cd',landmark:'#f9bd55',
    tool:'#56d4e9',request:'#bba2ff',decision:'#f799ca',reply:'#98afff',state:'#a5accb',plan:'#91a4cb',chapter:'#85b7ff'};
  const agentColors=['#3776eb','#9552c2','#008d93','#db6843','#5379a8','#ab5277'];
  light.layer='#8039da';dark.layer='#d2a6ff';
  const keyLabels={drive:'Driving',arrive:'Reached',wait:'Waiting',block:'Blocked',change:'Revised',request:'Request',landmark:'File'};
  const pressed=(node,on)=>node.setAttribute('aria-pressed',String(!!on));
  const text=(node,value)=>{ if(node.textContent!==String(value)) node.textContent=value; };
  const read=(key,fallback)=>{ try {return JSON.parse(localStorage.getItem('wayz-drive-'+key))??fallback;} catch {return fallback;} };
  const store=(key,value)=>{ try {localStorage.setItem('wayz-drive-'+key, JSON.stringify(value));} catch {} };
  const makeButton=(str,fn,cls='')=>el('button',{type:'button',textContent:str,onclick:fn,className:cls});
  const pad=n=>String(n).padStart(2,'0');
  const duration=(t,precise=false)=>{
    if(t<1) return t<=0?'0s':Math.round(t*1000)+'ms';
    const n=Math.floor(t),h=Math.floor(n/3600),m=Math.floor(n/60)%60,s=n%60;
    return [h&&h+'h',m&&m+'m',(!h||precise)&&s&&s+'s'].filter(Boolean).join(' ') || '0s';
  };
  const elapsed=t=>[Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t)%60].map(pad).join(':');
  let story, data, axis, v, range=null, revision, shown=[], width=0, mode=read('scale','parabolic'), relative=read('relative',false),
    hidden=new Set(), solo='', bookmarks=new Set(), chosen=null, tabs='', popup='', dirty=true, rebuilt=true, shade=light, palette={},
    gesture=null, customHeight=0, size='normal', lastEnd=0, mapKey='', listItems=[], listCount=0, reportKey='';
  const weight=$('#dt-weight input'), trend=$('#dt-trend canvas');
  let skip=read('skip',false), loop=false, trendMode=read('trend','Progress');
  let reviewLink=startPanel==='review' || (startWorld==='review' && !startExample);
  weight.value=read('weight',45);
  weight.oninput=()=>{lastEnd=0;dirty=true;};
  weight.onchange=()=>store('weight',+weight.value);
  $('#dt-trend-key').onclick=()=>{
    trendMode=trendMode==='Progress'?'Drivers':'Progress';
    dirty=true;store('trend',trendMode);
  };
  const mobile=()=>innerWidth<=760;
  function clock(t,full=false,short=false) {
    if (!data.base || relative) return (data.base?'+':'')+elapsed(t);
    const d=new Date((data.base+t)*1000);
    return (full ? d.toLocaleDateString([], {month:'short',day:'numeric'})+' · ' : '')+
      [d.getHours(),d.getMinutes(),...(!short?[d.getSeconds()]:[])].map(pad).join(':');
  }
  function rangeText(){return duration(v.b-v.a);}
  function sizeDock(next) {
    size=next;
    dock.dataset.size=next;
    dock.style.setProperty('--dt-depth', (next==='custom' ? customHeight : next==='large' ? Math.min(414,innerHeight*.455) : next==='full' ? innerHeight*.83 :
      next==='small' ? 0 : mobile()?86:innerHeight<760?86:innerHeight<860?114:142)+'px');
    const isBig=['full','large','custom'].includes(size);
    $('#dt-expand').title=isBig?'Return to standard height':'Expand timeline';
    $('#dt-expand').ariaLabel=$('#dt-expand').title;
    $('#dt-expand').innerHTML=icon(isBig?'more':'expand');
    $('#dt-more').innerHTML=icon(size==='small'?'expand':'more');
    $('#dt-more').ariaLabel=$('#dt-more').title=size==='small'?'Restore timeline':'Minimize timeline';
    dirty=true;
  }
  function resize(){
    const h=innerHeight-dock.getBoundingClientRect().top;
    document.body.style.setProperty('--timeline-bottom',(h+(mobile()?9:16))+'px');
    dirty=true;
  }
  new ResizeObserver(resize).observe(dock);
  new ResizeObserver(()=>dirty=true).observe(tape);
  addEventListener('resize',()=>{sizeDock(size);dismiss();});
  const isHidden=r=>hidden.has(r.id) || !!solo && solo!==r.id;
  function color(r){return r.kind==='agent'?agentColors[data.agents.indexOf(r)%agentColors.length]:shade[r.kind];}
  function saveRows(){store(mapKey+'-rows',[...hidden]);}
  const visibleEvents=()=>data.events.filter(e=>e.rows.some(id=>solo?id===solo:!hidden.has(id)));
  function buildRows(){
    shown=data.rows.filter(r=>!isHidden(r));
    if (!shown.length && data.rows.length) {hidden.clear();solo='';shown=data.rows;}
    dock.style.setProperty('--dt-rows',Math.max(1,shown.length));
    const top=lanes.scrollTop;
    lanes.replaceChildren(...shown.map(r=>{
      const b=el('button',{className:'dt-label',title:r.label+' · Click to isolate this track',onclick:()=>isolate(r.id)});
      b.innerHTML=icon(r.kind);
      b.append(el('span',{textContent:r.label,dir:'auto'}),el('small',{textContent:r.points.length}));
      b.style.setProperty('--dt-color',color(r)); pressed(b,r.id===solo);
      r.canvas=el('canvas',{ariaLabel:r.label+' timeline'});
      r.canvas.lane=r;
      return el('div',{className:'dt-lane'},b,r.canvas);
    }));
    lanes.scrollTop=top;
    $('#dt-keys').replaceChildren(...Object.entries(keyLabels).filter(([k])=>data.events.some(e=>e.kind===k || k==='drive'&&e.kind==='step'))
      .map(([k,label])=>{const b=makeButton(label,()=>{openPanel('events');filter.value=k;updateList();});b.style.setProperty('--dt-color',shade[k]);return b;}));
    const opts=[['','All events'],['drive','Driving'],['arrive','Reached'],['request','Requests'],['change','Revisions'],['wait','Waiting'],['block','Blocked'],['tool','Tool calls'],['reply','Replies'],['decision','Decisions'],['landmark','Files'],['plan','Plan'],['state','Status'],['chapter','Chapters']];
    if(data.events.some(e=>e.kind==='layer'))opts.push(['layer','Layers']);
    const selected=filter.value;
    filter.replaceChildren(...opts.map(([value,textContent])=>el('option',{value,textContent})));
    filter.value=selected;
    pressed($('#dt-tracks'),!!(hidden.size||solo));
    if (tabs && tabs!=='review') updateList(false);
    rebuilt=false; dirty=true;
  }
  function isolate(id){solo=solo===id?'':id; if (solo) hidden.delete(id); rebuilt=true; dismiss();}
  function rebuild(s) {
    const changed=story!==s;
    story=s; revision=s.board?s.last:s.ops.length;
    data=DriveTime.model(s); rebuilt=true; reportKey='';
    if (changed) {
      const previous=kept?.timeline;
      sizeDock(s.board&&!s.routes?'small':'normal');
      mapKey=(story.board?'board-':'demo-')+s.id+(story.board?'':app.example);
      bookmarks=new Set(read(mapKey+'-stars',[])); hidden=new Set(read(mapKey+'-rows',[]));
      range=null; solo=''; chosen=null; loop=false; find.value=filter.value='';
      rate.value=story.board?'0':'1'; closeDetail(); dismiss(); openPanel('');
      if(previous?.key===mapKey){
        range=previous.range; rate.value=previous.rate; solo=previous.solo; loop=previous.loop;
        customHeight=previous.height; sizeDock(previous.size);
        if(previous.tabs) openPanel(previous.tabs);
      }
      if (kept) kept.timeline=null;
      live.hidden=!s.board;
      lanes.scrollTop=0;
    } else if(chosen) chosen=data.events.find(e=>e.n===chosen.n);
    lastEnd=0;
  }

  function surface(canvas){
    const w=canvas.clientWidth,h=canvas.clientHeight,scale=Math.min(2,devicePixelRatio||1);
    if(canvas.width!==Math.round(w*scale)) canvas.width=Math.round(w*scale);
    if(canvas.height!==Math.round(h*scale)) canvas.height=Math.round(h*scale);
    const c=canvas.getContext('2d'); c.setTransform(scale,0,0,scale,0,0); c.clearRect(0,0,w,h);
    c.textBaseline='middle'; c.font='500 11px Rubik, sans-serif';
    return [c,w,h];
  }
  function rect(c,x,y,w,h,r,fill){
    c.fillStyle=fill; c.beginPath(); c.roundRect(x,y,w,h,r); c.fill();
  }
  function line(c,x,y,X,Y,ink,w=1){
    c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.lineWidth=w;c.strokeStyle=ink;c.stroke();
  }
  const px=t=>v.x(t)*width;
  let ticks=[], breaks=[];
  function drawRuler(){
    const [c,w,h]=surface(ruler);
    width=w;
    if (!w) return;
    const base=relative?0:data.base;
    ticks=DriveTime.ticks(v,w,base,mobile()?65:86);
    breaks=axis.gaps.filter(g=>g.b>v.a && g.a<v.b && g.d>Math.max(120,(v.b-v.a)*.045))
      .map(g=>({...g,x:px(g.a),end:px(g.b),mid:(px(g.a)+px(g.b))/2})).filter(g=>g.end-g.x>12);
    const occupied=[];
    for (const g of breaks) {
      if(g.mid<10 || g.mid>w-10) continue;
      const caption=duration(g.d), compact=g.d>=3600?(g.d/3600).toFixed(1)+'h':Math.floor(g.d/60)+'m';
      const label=g.end-g.x>c.measureText(caption).width+26?'//  '+caption:g.end-g.x>c.measureText(compact).width+5 || g.d>1800?compact:'//';
      if(occupied.some(([a,b])=>g.mid+16>a && g.mid-16<b))continue;
      const len=c.measureText(label).width;
      c.fillStyle=palette.soft;c.textAlign='center';c.fillText(label,g.mid,10);
      occupied.push([g.mid-len/2-6,g.mid+len/2+6]);
    }
    const tight=v.b-v.a<10;
    for(const q of ticks) {
      const x=Math.round(q.x)+.5;
      line(c,x,h-6,x,h,palette.line);
      const day=data.base && !relative && v.b-v.a>86400;
      const val=clock(q.t,day,q.step>=60) + (tight?'.'+pad(Math.floor(((q.t+1e-6)%1)*100)):'');
      const len=c.measureText(val).width;
      const left=clamp(x-len/2,1,w-len-1);
      if (occupied.some(([a,b])=>left+len>a && left<b)) continue;
      c.fillStyle=palette.soft;c.textAlign='left';c.fillText(val,left,10);
      occupied.push([left-5,left+len+5]);
    }
    const small=DriveTime.ticks(v,w,base,16);
    for(const q of small) line(c,Math.round(q.x)+.5,h-3,Math.round(q.x)+.5,h,palette.line);
  }

  function drawLane(r){
    const [c,w,h]=surface(r.canvas);
    r.hits=[];
    for(const tick of ticks){const x=Math.round(tick.x)+.5;line(c,x,0,x,h,palette.grid);}
    line(c,0,h/2,w,h/2,palette.grid);
    for(const g of breaks){
      c.save(); c.beginPath(); c.rect(g.x+3,0,g.end-g.x-6,h); c.clip();
      for(let i=Math.max(-h,Math.floor(g.x));i<Math.min(w+h,g.end+h);i+=7) line(c,i,0,i-h,h,palette.grid);
      c.restore();
    }
    const spans=r.spans.filter(s=>s.a<=v.b && (s.b??axis.end)>=v.a);
    const tracks=[];
    for (const span of spans) {
      let lane=tracks.findIndex(end=>end<=span.a);
      if(lane<0) lane=tracks.length;
      tracks[lane]=span.b??axis.end;
      span.row=lane;
    }
    const bands=Math.max(1,Math.min(3,tracks.length)), bh=(h-6)/bands;
    const y=bands>1 && h>=40 ? 6 : h/2;
    for(const s of spans) {
      const a=Math.max(-2,px(s.a)), b=Math.min(w+2,px(s.b??axis.end)), len=Math.max(1,b-a);
      const yy=3+(s.row%bands)*bh, co=s.kind==='drive' && r.kind==='agent'?color(r):shade[s.kind];
      rect(c,a,yy,len,bh-1,Math.min(4,bh/2),co+(s.kind==='drive'?'36':'55'));
      rect(c,a,yy,Math.min(3,len),bh-1,1,co);
      if(len>63 && bh>13 && tracks.length<=bands && !(bands>1 && s.row===0)) {
        c.save();c.beginPath();c.rect(a+6,yy,len-12,bh);c.clip();
        let title=s.title;
        if(c.measureText(title).width>len-15){
          title=title.slice(0,Math.floor(len/4));
          while(title && c.measureText(title+'…').width>len-15)title=title.slice(0,-1);
          title+='…';
        }
        c.fillStyle=palette.ink; c.fillText(title,a+8,yy+bh/2);
        c.restore();
      }
      r.hits.push({a,b,y:yy,h:bh,e:s.e,span:s});
    }
    // Aggregate by projected pixel, never by rounded wall-clock timestamp.
    const clusters=[], traces=[], bar=['tool','reply','state','plan'].includes(r.kind);
    for (const e of r.points) {
      if(e.t<v.a-1e-6 || e.t>v.b+1e-6) continue;
      const x=clamp(px(e.t),3,w-3), last=clusters.at(-1);
      if(r.kind==='agent' && r.spans.length && (e.kind==='tool'||e.kind==='reply')){
        const tail=traces.at(-1);
        if(tail && x-tail.x<4)tail.points.push(e);
        else traces.push({x,e,points:[e]});
        continue;
      }
      if(last && x-last.x<(bar?4:9)){ last.points.push(e); continue; }
      clusters.push({x,points:[e]});
    }
    const importance=['layer','block','wait','arrive','landmark','request','decision','change','drive','step'];
    for(const {x,points} of clusters) {
      let e=points[0], best=100;
      for(const p of points){const i=importance.indexOf(p.kind); if(i>=0 && i<best){e=p;best=i;}}
      const count=points.length, ink=shade[e.kind] || color(r);
      if(e.kind==='layer'){
        c.save();c.translate(clamp(x,10,w-10),y);c.beginPath();c.arc(0,0,9,0,Math.PI*2);
        c.fillStyle=ink;c.fill();c.lineWidth=1.6;c.strokeStyle=palette.bg;c.lineJoin='round';
        c.stroke(new Path2D('M-5 -1 L0 -4 L5 -1 L0 2 Z M-5 2 L0 5 L5 2'));c.restore();
      }else if (bar){
        const high=Math.min(h-5,8+Math.log2(count)*5);
        rect(c,x-1.5,h-3-high,3,high,1.4,ink+(count===1?'9d':'ef'));
      } else if (e.kind==='arrive' || e.kind==='landmark' || e.kind==='request' || e.kind==='change' || e.kind==='decision'){
        c.save();c.translate(x,y);if(e.kind!=='arrive') c.rotate(Math.PI/4);
        const d=count>1?5:4;
        rect(c,-d,-d,d*2,d*2,e.kind==='arrive'?d:1.6,ink);
        c.strokeStyle=palette.bg;c.lineWidth=1.2;c.stroke();c.restore();
      } else {
        const high=e.kind==='state'?6:e.kind==='plan'?9:count>1?18:13;
        rect(c,x-1.5,y-high/2,3,high,1.5,ink);
      }
      if (points.some(e=>bookmarks.has(e.n))) {c.fillStyle=shade.landmark;c.font='bold 11px sans-serif';c.fillText('★',x-5,6);}
      if (points.includes(chosen)){c.beginPath();c.arc(x,y,7,0,Math.PI*2);c.strokeStyle=palette.ink;c.lineWidth=1.5;c.stroke();}
      const radius=e.kind==='layer'?14:5;
      r.hits.push({a:x-radius,b:x+radius,y:0,h,e,points});
    }
    for(const {x,e,points} of traces){
      rect(c,x-1,h-4,2,3,1,shade[e.kind]+(points.length>1?'cd':'89'));
      r.hits.push({a:x-2,b:x+2,y:h-6,h:6,e,points});
    }
  }
  function drawOverview() {
    const [c,w,h]=surface(overview);
    if(!w) return;
    const bins=new Array(Math.ceil(w/3)).fill(0);
    for (const t of data.times) bins[Math.min(bins.length-1,Math.floor(axis.project(t)/axis.total*w/3))]++;
    const max=Math.max(1,...bins);
    bins.forEach((n,i)=>{if(n) {const high=3+(h-7)*Math.sqrt(n/max); rect(c,i*3,h-2-high,2.2,high,1,palette.soft+'90');}});
    const a=v.left/axis.total*w,b=v.right/axis.total*w;
    c.fillStyle=palette.bg+'b5';c.fillRect(0,0,a,h);c.fillRect(b,0,w-b,h);
    rect(c,a,1,b-a,h-2,4,palette.key+'19');c.strokeStyle=palette.key;c.lineWidth=1;c.stroke();
    for(const x of [a,b-4]) rect(c,x,2,4,h-4,1.5,palette.key);
  }

  // Positions kept outside the renderer always use real time, even across a
  // mode switch or a growing stream. A zoom at the live edge follows the edge.
  function viewport(){
    if(range){
      const a=clamp(range[0],0,axis.end), b=clamp(range[1],a,axis.end);
      range=b-a>1e-6 && b-a<axis.end-1e-6?[a,b]:null;
    }
    v=DriveTime.view(axis,...(range||[0,axis.end]));
    reportKey='';dirty=true;
  }
  function windowAt(t,x,w){
    range=DriveTime.windowAt(axis,t,x,w);
    viewport(); hideTip();
  }
  function setRange(a,b){
    if (axis.project(b)-axis.project(a)<.035) windowAt((a+b)/2,.5,.035);
    else {range=[a,b];viewport();}
  }
  function pause(){if(story.board) app.pinned=false;setPlaying(false);speed();}
  function zoom(f,x){
    if(!axis) return;
    if (x===undefined) x=app.t>=v.a && app.t<=v.b ? v.x(app.t):.5;
    windowAt(v.t(x),x,v.span*f);
    if(pinned() && v.b<axis.end-.001) pause();
  }
  function fitAll(){range=null;viewport();dismiss();}
  function seek(t,e=null){
    if(!axis) return;
    jump(t);pause();
    closeDetail();dismiss();chosen=e;dirty=true;
    if(app.t<v.a || app.t>v.b) windowAt(app.t,.48,v.span);
    if(e?.layer&&!story.routes)waypointLayers.open(e.layer,true);
    else if(e) inspect(e);
  }
  function replayRange(a,b){
    if(story!==app.story||!story.routes||!axis)return;
    loop=false;rate.value='0';openPanel('');fitAll();
    seek(a);
    if(b>a)setRange(a,Math.min(axis.end,b));
    setPlaying(true);
  }
  // Looking at a marker is not consent to rewind a live, evolving map.
  function preview(e){
    if(!pinned()||story.ended||story.routes)return seek(e.t,e);
    dismiss();chosen=e;dirty=true;inspect(e);
  }
  const back=el('button',{id:'dt-return',hidden:true,type:'button',onclick:()=>{
    openPanel('');toEnd();if(!story.routes){sizeDock('small');director.go('overview');}
  }});
  document.body.append(back);
  function toEnd(){
    if(story.routes)fitAll();
    seek(axis.end);
    if(story.board && !story.ended){app.pinned=true;setPlaying(app.tracking!=='Paused');speed();}
    loop=false;
  }
  function step(dir){
    const list=tabs==='events'||tabs==='saved'?listItems:visibleEvents();
    const isHere=chosen && Math.abs(chosen.t-app.t)<1e-6;
    const ok=e=>isHere?(e.i-chosen.i)*dir>0:(e.t-app.t)*dir>1e-7;
    const e=dir>0?list.find(ok):list.findLast(ok);
    if(e) seek(e.t,e);
  }
  function advance(dt){
    if(!axis || story!==app.story || !app.playing || pinned()) return;
    const rateValue=+rate.value;
    let t=rateValue?app.t+rateValue*dt:axis.time(axis.project(app.t)+v.span*dt/55);
    if(skip){
      const gap=axis.gaps.find(g=>g.a+.75<t && t<g.b-.75);
      if(gap && (!loop || gap.a>=v.a || gap.b<=v.b)) t=gap.b-.75;
    }
    if(loop && (t>=v.b || t<v.a)) jump(v.a);
    else if(t>=axis.end-1e-7) toEnd();
    else {
      app.t=t;
      if(t>v.b) windowAt(t,.08,v.span);
    }
  }
  play.onclick=()=>{
    if(!axis) return;
    if(app.playing) return pause();
    if(app.t>=axis.end-1e-6 || app.t<v.a || app.t>=v.b) seek(v.a);
    chosen=null;closeDetail();dirty=true;setPlaying(true);
  };
  live.onclick=()=>{if(axis) toEnd();};
  rate.onchange=()=>{app.speed=+rate.value;};
  $('#dt-prev').onclick=()=>step(-1); $('#dt-next').onclick=()=>step(1);
  $('#dt-plus').onclick=()=>zoom(.5); $('#dt-minus').onclick=()=>zoom(2);
  $('#dt-all').onclick=$('#dt-fit').onclick=fitAll;
  $('#dt-skip').onclick=()=>{skip=!skip;store('skip',skip);dirty=true;};
  $('#dt-loop').onclick=()=>{loop=!loop;if(loop && (pinned() || app.t<v.a || app.t>=v.b))seek(v.a);dirty=true;};
  $('#dt-clock').onclick=()=>{relative=!relative;store('relative',relative);reportKey='';dirty=true;if(tabs && tabs!=='review')updateList();if(chosen)inspect(chosen);};
  for(const name of ['linear','parabolic']) $('#dt-'+name).onclick=()=>{
    mode=name;store('scale',mode);lastEnd=0;dirty=true;dismiss();
  };

  function closeDetail(){detail.hidden=true;}
  function hideTip(){tip.hidden=true;$('#dt-hover').hidden=true;}
  function dismiss(){popup='';menu.hidden=true;hideTip();}
  function place(box,x,y){
    const {width:w,height:h}=box.getBoundingClientRect();
    box.style.left=clamp(x-w/2,8,innerWidth-w-8)+'px';
    box.style.top=clamp(y-h-12,8,innerHeight-h-8)+'px';
  }
  function heading(e){
    const first=['tool','reply','landmark','request','step','wait','block','decision'].includes(e.kind);
    return [e.label,(first && e.text) || e.title || e.text || e.who].filter(Boolean).join(' · ');
  }
  function timing(e,s=e.span||e.before){
    const info=[clock(e.t,true),e.who];
    if(e.cycle) info.push('Start to finish '+duration(e.cycle.d,true));
    else if(s) info.push((keyLabels[s.kind]||e.label)+' '+duration((s.b??axis.end)-s.a,true)+(s.b==null?' so far':''));
    return info.filter(Boolean).join(' · ');
  }
  function inspect(e){
    const star=makeButton(bookmarks.has(e.n)?'★ Saved':'☆ Save',()=>{
      if(bookmarks.has(e.n)) bookmarks.delete(e.n); else bookmarks.add(e.n);
      store(mapKey+'-stars',[...bookmarks]);dirty=true;inspect(e);
      if(tabs==='saved'||tabs==='events')updateList();
    });
    const actions=el('div',{},star,makeButton('Zoom here',()=>{windowAt(e.t,.5,v.span/4);inspect(e);}));
    if(story.board&&!story.ended&&!story.routes){
      actions.prepend(makeButton('Replay from here',()=>{seek(e.t,e);closeDetail();}));
      if(e.layer&&app.pinned)actions.append(makeButton('Show layer',()=>{closeDetail();waypointLayers.open(e.layer,true);}));
    }
    if(story.routes && e.id)actions.append(makeButton('On map',()=>{
      closeDetail();openPanel('');sharedRoutes.locate(e.id);
    }));
    else if(e.id && story.graph(e.t).places.has(e.id)) actions.append(makeButton('On map',()=>{
      closeDetail();openPanel('');sizeDock('normal');pick(e.id);app.goto=e.id;app.last.cam.free=false;
    }));
    if(e.kind==='landmark' && story.assets?.some(a=>a.n===e.n) && able('landmarks')) actions.append(makeButton('Preview',()=>{
      closeDetail();landmarks.show(e.n);
    }));
    const exit=makeButton('×',closeDetail,'dt-dismiss');exit.ariaLabel='Close event';
    detail.replaceChildren(exit,el('small',{textContent:timing(e)}),el('strong',{dir:'auto',textContent:heading(e).slice(0,150)}));
    const body=heading(e).endsWith(' · '+e.text) && e.text.length<120 ? e.title:e.text;
    if(body) detail.append(el('p',{dir:'auto',textContent:body.slice(0,900)}));
    detail.append(actions);detail.hidden=false;
    place(detail,ruler.getBoundingClientRect().left+px(e.t),dock.getBoundingClientRect().top);
  }
  function pop(name,anchor,draw){
    const was=popup;
    dismiss();closeDetail();if(was===name)return;
    popup=name;menu.replaceChildren();draw();menu.hidden=false;
    const box=anchor.getBoundingClientRect();
    place(menu,box.left+box.width/2,dock.getBoundingClientRect().top);
  }
  $('#dt-window').onclick=ev=>pop('window',ev.currentTarget,()=>{
    menu.append(el('strong',{textContent:'Time in view'}),makeButton('Full drive · '+duration(axis.end),fitAll));
    for(const n of [1,5,15,60,300,900,3600,10800,21600,86400]) if(n<axis.end)menu.append(makeButton(duration(n),()=>{
      const a=clamp(app.t-n/2,0,axis.end-n);setRange(a,a+n);dismiss();
    }));
  });
  $('#dt-tracks').onclick=ev=>pop('tracks',ev.currentTarget,()=>{
    const all=()=>{solo='';hidden.clear();saveRows();rebuilt=true;dismiss();};
    menu.append(el('strong',{textContent:'Visible tracks'}),makeButton('Show all  ·  '+data.rows.length,all));
    for(const r of data.rows){
      const check=el('input',{type:'checkbox',checked:!isHidden(r)});
      check.onchange=()=>{
        if(solo){hidden=new Set(data.rows.filter(a=>a.id!==solo).map(a=>a.id));solo='';}
        if(check.checked) hidden.delete(r.id);else hidden.add(r.id);
        if(data.rows.every(a=>hidden.has(a.id))){hidden.delete(r.id);check.checked=true;}
        saveRows();rebuilt=true;
      };
      menu.append(el('div',{},el('label',{},check,el('span',{dir:'auto',textContent:r.label})),makeButton('Only',()=>{solo='';isolate(r.id);})));
    }
  });
  $('#dt-help').onclick=ev=>pop('help',ev.currentTarget,()=>{
    menu.append(el('strong',{textContent:'Explore the drive'}));
    for(const s of ['Scroll over the ruler to zoom. Drag to scrub or pinch to zoom. Shift-drag selects a range. Drag the blue overview edges to trim it.',
      'Click a track name to isolate it. Click a marker to inspect it. Repeat to cycle through grouped events.',
      'Linear keeps seconds equal. Parabolic spreads out close steps. Stripes mark long gaps between events. Bars show reported states.',
      'Tour follows the shape of the ruler. Numeric speeds follow real time. Click the clock to switch to elapsed time.',
      '←  →  Step through events    ·    Space  Play or pause','+  −  Zoom    ·    F  Fit    ·    /  Search    ·    Esc  Close']) menu.append(el('p',{textContent:s}));
  });
  addEventListener('pointerdown',ev=>{
    if(!menu.contains(ev.target) && !ev.target.closest('#dt-help,#dt-tracks,#dt-window')) dismiss();
    if(!detail.contains(ev.target)) closeDetail();
  },true);

  let priorSize='';
  function openPanel(name) {
    if(name && !tabs && ['normal','small'].includes(size)){priorSize=size;sizeDock('large');}
    if(!name && priorSize){sizeDock(priorSize);priorSize='';}
    tabs=name; panel.hidden=!tabs;dismiss();closeDetail();dirty=true;reportKey='';
    for(const b of $('#dt-tabs').querySelectorAll('[data-panel]'))pressed(b,b.dataset.panel===tabs);
    pressed($('#dt-review'),tabs==='review');pressed($('#dt-search'),tabs==='events'||tabs==='saved');
    $('#dt-report').hidden=name!=='review';
    $('#dt-find').hidden=results.hidden=name==='review';
    if(name && name!=='review'){updateList();if(name==='events')find.focus({preventScroll:true});}
  }
  for(const b of $('#dt-tabs').querySelectorAll('[data-panel]')) b.onclick=()=>openPanel(b.dataset.panel);
  $('#dt-review').onclick=()=>openPanel(tabs==='review'?'':'review');
  $('#dt-search').onclick=()=>openPanel(tabs==='events'?'':'events');
  $('#dt-close').onclick=()=>openPanel('');
  let resultKey='';
  function updateList(reset=true){
    const oldTop=reset?0:results.scrollTop, q=find.value.trim().toLocaleLowerCase(), kind=filter.value;
    listItems=visibleEvents().filter(e=>(tabs!=='saved'||bookmarks.has(e.n)) && (!kind||e.kind===kind||kind==='drive'&&e.kind==='step') &&
      (!q||[e.title,e.who,e.text,e.label,e.id].join(' ').toLocaleLowerCase().includes(q)));
    if(reset)listCount=60;
    // Do not replace a row underneath a pointer while updates stream in.
    const key=JSON.stringify([tabs,relative,listItems.length,listItems.slice(-listCount).map(e=>[e.n,e.title,e.t,e.text])]);
    if(!reset&&key===resultKey)return;
    resultKey=key;
    results.replaceChildren(el('small',{textContent:listItems.length+' matches · visible tracks · all time'}));
    for(const e of listItems.slice().reverse().slice(0,listCount)){
      const b=makeButton('',()=>preview(e));
      b.append(el('small',{textContent:(bookmarks.has(e.n)?'★  ':'')+clock(e.t,true)+(e.who?'  ·  '+e.who:'')}),
        el('span',{dir:'auto',textContent:heading(e).slice(0,250)}));
      b.style.setProperty('--dt-color',shade[e.kind]);results.append(b);
    }
    if(listItems.length>listCount)results.append(makeButton('Show more',()=>{listCount+=60;updateList(false);}));
    if(!listItems.length)results.append(el('p',{textContent:tabs==='saved' && !bookmarks.size?'Click an event and choose Save to return to it here.':'Try another search or show more tracks.'}));
    results.scrollTop=oldTop;
  }
  find.oninput=filter.onchange=()=>updateList();
  find.onkeydown=ev=>{if(ev.key==='Enter' && listItems.length){const e=listItems.at(-1);preview(e);}};
  function drawReport(){
    const box=$('#dt-report'),key=[v.a,Math.floor(v.b),revision,box.clientWidth,app.world.id].join('/');
    if(reportKey===key)return;
    reportKey=key;
    const r=DriveTime.report(data,v.a,v.b), top=box.scrollTop;
    const title=el('div',{className:'dt-score'},el('b',{textContent:r.end.done+' / '+r.end.scope}),
      el('span',{textContent:'reached by range end'}));
    const metric=(label,n,co)=>{const cell=el('div',{},el('b',{textContent:n}),el('span',{textContent:label}));cell.style.color=shade[co];return cell;};
    const grid=el('div',{className:'dt-metrics'},
      metric('arrivals',r.arrivals,'arrive'),metric('reopened',r.reopened,'change'),metric('blocks',r.blocks,'block'),
      metric('tool calls',r.calls,'tool'),metric('revisions',r.changes,'decision'),metric('landmarks',r.files,'landmark'));
    const meter=el('div',{className:'dt-meter',ariaLabel:'Waypoint completion'},el('i'));
    meter.firstChild.style.width=(100*r.end.done/Math.max(1,r.end.scope))+'%';
    box.replaceChildren(el('small',{textContent:'All tracks  /  '+rangeText()+'  /  '+r.points.length+' events'}),title,meter,grid);
    function stat(label,value,fn){
      const b=makeButton('',fn,'dt-stat');
      b.append(el('span',{textContent:label}),el('b',{textContent:value+(fn?'  ↗':'')}));b.disabled=!fn;box.append(b);
    }
    const longest=r.waits.slice().sort((a,b)=>(b.b-b.a)-(a.b-a.a))[0];
    const focus=(a,b)=>{const pad=(axis.project(b)-axis.project(a))*.1;seek(a);setRange(axis.time(axis.project(a)-pad),axis.time(axis.project(b)+pad));};
    stat('Waiting or blocked',duration(r.held,true),longest?()=>focus(longest.a,longest.b):null);
    stat('Peak drivers',r.peak,r.peak?()=>{
      const a=r.activity.find(p=>p.count===r.peak);
      trendMode='Drivers';focus(a.a,a.b);
    }:null);
    stat('Parallel driving',duration(r.parallel,true));
    stat('Longest gap',duration(r.longest.d,true),r.longest.d?()=>focus(r.longest.a,r.longest.b):null);
    if(r.contributors.length){
      box.append(el('small',{className:'dt-agents',textContent:'Drivers  /  reached  /  time marked driving'}));
      for(const person of r.contributors){
        const b=makeButton('',()=>{isolate(person.row.id);seek(person.first);},'dt-stat dt-agent');
        b.style.setProperty('--dt-color',color(person.row));
        b.title='Isolate '+person.row.label+' · '+person.events+' events';
        b.append(el('span',{textContent:person.row.label,dir:'auto'}),el('b',{textContent:person.arrivals+'  ·  '+duration(person.driving)}));
        box.append(b);
      }
    }
    if(r.timed.length){
      const slow=r.timed.at(-1);
      box.append(el('small',{className:'dt-agents',textContent:'Start to finish  /  '+r.timed.length+' timed arrivals'}));
      stat('Median duration',duration(r.median,true));
      stat('Longest · '+slow.title,duration(slow.cycle.d,true),()=>focus(slow.cycle.a,slow.cycle.b));
    }
    if(story.board && !story.routes && able('history') && window.openHistory)box.append(makeButton('Waypoint history ↗',()=>window.openHistory.map(story.id,mode,range),'dt-history'));
    box.append(el('p',{textContent:story.board?'Reported states can stay open between updates. Overlaps count once. Gaps mean no events were logged.':'Example drive with simulated timings and model tiers.'}));
    box.scrollTop=top;
  }
  function drawProgress(canvas){
    const [c,w,h]=surface(canvas), prior=data.progress.findLast(p=>p.t<=v.a)||{scope:0,done:0},
      points=data.progress.filter(p=>p.t>v.a && p.t<=v.b), peak=points.reduce((n,p)=>Math.max(n,p.scope,p.done),Math.max(1,prior.scope,prior.done));
    for(const k of ['scope','done']){
      const co=k==='done'?shade.arrive:shade.plan, y=p=>h-3-p[k]/peak*(h-7);
      c.beginPath();c.moveTo(0,y(prior));let prev=prior;
      for(const p of points){const x=v.x(p.t)*w;c.lineTo(x,y(prev));c.lineTo(x,y(p));prev=p;}
      c.lineTo(w,y(prev));c.strokeStyle=co;c.lineWidth=2;c.stroke();c.lineTo(w,h);c.lineTo(0,h);c.fillStyle=co+'1a';c.fill();
    }
  }

  function drawTrend(){
    if(!trend.clientHeight)return;
    const button=$('#dt-trend-key');
    text(button,trendMode+'  ⇅');
    if(trendMode==='Progress') button.append(el('small',{textContent:'Plan / Reached'}));
    if(trendMode==='Progress') {
      button.title='Planned and reached waypoints · switch to simultaneous drivers';
      drawProgress(trend);
    }else{
      button.title='Distinct agents driving at once · switch to progress';
      surface(trend);
    }
    const c=trend.getContext('2d'), h=trend.clientHeight;
    for(const tick of ticks) line(c,tick.x,0,tick.x,h,palette.grid);
    if(trendMode==='Drivers'){
      const r=DriveTime.report(data,v.a,v.b);
      for(const p of r.activity){
        const high=(h-6)*p.count/r.peak,x=px(p.a);
        rect(c,x,h-high,Math.max(.8,px(p.b)-x),high,0,(p.count>1?shade.request:shade.drive)+'92');
      }
    }
  }
  const fraction=(x,node=ruler)=>clamp((x-node.getBoundingClientRect().left)/Math.max(1,node.clientWidth));
  function hit(ev){
    const r=ev.target.lane;
    if(!r?.hits)return;
    const b=ev.target.getBoundingClientRect(), x=ev.clientX-b.left,y=ev.clientY-b.top;
    return r.hits.findLast(h=>x>=h.a && x<=h.b && y>=h.y && y<=h.y+h.h);
  }
  function hover(ev){
    if(!v || !ev.target.matches('canvas') || popup || !detail.hidden || ev.pointerType==='touch')return hideTip();
    const over=ev.target===overview, x=fraction(ev.clientX,ev.target), h=hit(ev), t=over?axis.time(x*axis.total):v.t(x);
    const bar=$('#dt-hover');bar.hidden=over;bar.style.left=x*100+'%';
    const lines=h?[heading(h.e).slice(0,85),timing(h.e,h.span),h.points?.length>1?h.points.length+' events · click to cycle':'']:
      [clock(t,true),duration(t,true)+' elapsed'];
    if(ev.target===trend){
      const progress=data.progress.findLast(p=>p.t<=t), drivers=new Set(data.intervals.filter(s=>s.who && s.kind==='drive' && s.a<=t && (s.b??Infinity)>t).map(s=>s.who));
      lines.push((progress?.done||0)+' / '+(progress?.scope||0)+' reached · '+drivers.size+' driving');
    }
    if(h?.span)lines.unshift(clock(t,true));
    const gap=breaks.find(g=>g.a<t && t<g.b);
    if(gap && !h?.points)lines.push(duration(gap.d,true)+' between events');
    tip.replaceChildren(...lines.filter(Boolean).map(textContent=>el('div',{textContent,dir:'auto'})));
    tip.hidden=false;place(tip,ev.clientX,ev.clientY-4);
  }
  const fingers=new Map();
  function pinch(){
    const [a,b]=[...fingers.values()];
    return {distance:Math.max(4,Math.abs(a-b)),x:fraction((a+b)/2)};
  }
  tape.onpointerdown=ev=>{
    if(!axis||ev.button!==0||!ev.target.matches('canvas'))return;
    hideTip();ev.preventDefault();
    fingers.set(ev.pointerId,ev.clientX);tape.setPointerCapture(ev.pointerId);
    if(fingers.size>1){
      const p=pinch();gesture={kind:'pinch',start:p.distance,t:v.t(p.x),span:v.span};pause();return;
    }
    const x=ev.clientX,y=ev.clientY;
    if(ev.target===overview){
      const u=fraction(x,overview)*axis.total, radius=9*axis.total/overview.clientWidth;
      const edge=Math.abs(u-v.left)<=radius && Math.abs(u-v.left)<=Math.abs(u-v.right)?'left':Math.abs(u-v.right)<=radius?'right':'pan';
      gesture={kind:'over',edge,v,x,y,u,offset:u>=v.left && u<=v.right?(u-v.left)/v.span:.5};
      pause();return;
    }
    gesture={kind:ev.shiftKey?'brush':'tap',hit:hit(ev),x,y,start:fraction(x),top:lanes.scrollTop,v};
  };
  tape.onpointermove=ev=>{
    if(!gesture || !fingers.has(ev.pointerId))return hover(ev);
    fingers.set(ev.pointerId,ev.clientX);
    const g=gesture,x=fraction(ev.clientX), dx=ev.clientX-g.x,dy=ev.clientY-g.y;
    if(g.kind==='pinch'){
      if(fingers.size>1){const p=pinch();windowAt(g.t,p.x,g.span*g.start/p.distance);}
    }else if(g.kind==='over'){
      const u=fraction(ev.clientX,overview)*axis.total, min=Math.max(.035,axis.total*4/overview.clientWidth);
      if(g.edge==='left') setRange(axis.time(Math.max(0,Math.min(u,g.v.right-min))),g.v.b);
      else if(g.edge==='right') setRange(g.v.a,axis.time(Math.min(axis.total,Math.max(u,g.v.left+min))));
      else windowAt(axis.time(u),g.offset,g.v.span);
    }else if(g.kind==='brush'){
      const b=$('#dt-brush'); b.hidden=false;b.style.left=Math.min(x,g.start)*100+'%';b.style.width=Math.abs(x-g.start)*100+'%';
      tip.textContent=duration(Math.abs(g.v.t(x)-g.v.t(g.start)),true);tip.hidden=false;place(tip,ev.clientX,ev.clientY);
    }else{
      if(g.kind==='tap' && Math.hypot(dx,dy)>4) g.kind=Math.abs(dy)>Math.abs(dx) && lanes.scrollHeight>lanes.clientHeight?'scroll':'scrub';
      if(g.kind==='scroll')lanes.scrollTop=g.top-dy;
      if(g.kind==='scrub')seek(g.v.t(x));
    }
  };
  tape.onpointerup=tape.onpointercancel=ev=>{
    if(!fingers.delete(ev.pointerId))return;
    const g=gesture;
    if(!fingers.size)gesture=null;
    $('#dt-brush').hidden=true;hideTip();
    if(!g || ev.type==='pointercancel')return;
    const x=fraction(ev.clientX);
    if(g.kind==='tap'){
      const h=g.hit;
      if(h?.points){
        const p=h.points,e=p.includes(chosen)?p[(p.indexOf(chosen)+1)%p.length]:h.e;
        preview(e);
      } else if(h?.span&&pinned())preview(h.e);
      else {
        seek(g.v.t(x));
        if(h?.span)inspect(h.e);
      }
    }else if(g.kind==='brush' && Math.abs(ev.clientX-g.x)>5){
      pause();setRange(g.v.t(Math.min(g.start,x)),g.v.t(Math.max(g.start,x)));
    }else if(g.kind==='over' && g.edge==='pan' && Math.abs(ev.clientX-g.x)<3){
      if(range)windowAt(axis.time(g.u),.5,g.v.span);else seek(axis.time(g.u));
    }
  };
  tape.onpointerleave=()=>{if(!gesture)hideTip();};
  tape.ondblclick=ev=>{if(ev.target.matches('canvas') && ev.target!==overview && !hit(ev)?.points){closeDetail();zoom(.35,fraction(ev.clientX));}};
  tape.addEventListener('wheel',ev=>{
    if(!v || !ev.target.matches('canvas'))return;
    if(ev.target.lane && lanes.scrollHeight>lanes.clientHeight && Math.abs(ev.deltaY)>Math.abs(ev.deltaX) && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey){hideTip();return;}
    ev.preventDefault();hideTip();
    if(Math.abs(ev.deltaX)>Math.abs(ev.deltaY) || ev.shiftKey){
      pause();windowAt(axis.time(v.left+v.span*(ev.deltaX||ev.deltaY)/Math.max(1,width)),0,v.span);
    }else zoom(Math.exp(clamp(ev.deltaY*(ev.ctrlKey?.012:.005),-1,1)),fraction(ev.clientX));
  },{passive:false});
  const grip=$('#dt-grip');
  grip.onpointerdown=ev=>{
    if(ev.button!==0)return;
    const y=ev.clientY,h=lanes.clientHeight;
    grip.setPointerCapture(ev.pointerId);
    grip.onpointermove=e=>{
      customHeight=clamp(h+y-e.clientY,30,Math.max(50,innerHeight-185));sizeDock('custom');priorSize='';
    };
  };
  grip.onlostpointercapture=()=>grip.onpointermove=null;
  grip.ondblclick=()=>{openPanel('');sizeDock('normal');};
  $('#dt-expand').onclick=()=>{const big=['large','full','custom'].includes(size);openPanel('');sizeDock(big?'normal':'large');};
  $('#dt-more').onclick=()=>{const small=size==='small';openPanel('');sizeDock(small?'normal':'small');};
  addEventListener('keydown',ev=>{
    if(app.story?.board&&!app.story.routes&&!dock.contains(ev.target)&&
       ['ArrowLeft','ArrowRight','Home',' ','+','=','-'].includes(ev.key))return;
    if(window.wayzHome?.active()||ev.target.closest?.('#label-options')||window.geography?.active()||window.mapMotion?.full()||
       (ev.target.id==='map'&&app.last?.story.board&&['ArrowLeft','ArrowRight','+','=','-'].includes(ev.key)))return;
    if(ev.defaultPrevented || !axis || ev.metaKey||ev.altKey||ev.ctrlKey||ev.isComposing||document.querySelector('dialog[open],#history:not([hidden]),#minds:not([hidden])'))return;
    const key=ev.key;
    if(ev.target.closest('input,textarea,select,[contenteditable=true]') && !(key==='Escape'&&dock.contains(ev.target)))return;
    if(key==='Escape'){
      if(popup)dismiss();else if(!detail.hidden)closeDetail();else if(tabs)openPanel('');else return;
    }else if(key==='ArrowLeft'||key==='ArrowRight')step(key==='ArrowLeft'?-1:1);
    else if(key==='Home')seek(0);
    else if(key==='End')toEnd();
    else if(key==='/' && !ev.shiftKey)openPanel('events');
    else if(key==='+'||key==='=')zoom(.5);
    else if(key==='-')zoom(2);
    else if(key.toLowerCase()==='f')fitAll();
    else if(key===' ' && !ev.target.closest('button'))play.click();
    else return;
    ev.preventDefault();ev.stopImmediatePropagation();
  },true);

  let replayStamp;
  function paint(S){
    const s=S.story;
    if(s!==story || revision!==(s.board?s.last:s.ops.length))rebuild(s);
    if(palette.world!==app.world.id){
      const css=getComputedStyle(document.body), prop=k=>css.getPropertyValue('--'+k).trim();
      palette={world:app.world.id,bg:prop('panel'),soft:prop('soft'),ink:prop('ink'),line:prop('line'),key:prop('key'),grid:prop('soft')+'23'};
      shade=app.dark?dark:light;rebuilt=true;
    }
    if(!lastEnd || s.end<lastEnd || Math.abs(s.end-lastEnd)>=1 || (s.end<15 && Math.abs(s.end-lastEnd)>.08)){
      const end=Math.max(.01,s.end);
      if(range && pinned())range=[Math.max(0,end-(range[1]-range[0])),end];
      axis=DriveTime.scale(data.times,end,mode,+weight.value/100);lastEnd=end;viewport();
    }
    if(rebuilt)buildRows();
    if(reviewLink && (s.board || !window.LIVE)){
      reviewLink=false;
      openPanel('review');
    }
    if(dirty){
      $('#dt-weight').hidden=mode!=='parabolic';
      pressed($('#dt-linear'),mode==='linear');pressed($('#dt-parabolic'),mode==='parabolic');
      pressed($('#dt-loop'),loop);pressed($('#dt-skip'),skip);
      text($('#dt-window'),rangeText()+'  ▾');
      $('#dt-window').title=clock(v.a,true)+' – '+clock(v.b,true);
      $('#dt-all').title='Full drive · '+duration(axis.end,true);
      drawRuler();
      if(size!=='small'){for(const r of shown)drawLane(r);drawOverview();drawTrend();}
      if(tabs==='review')drawReport();
      dirty=false;
    }
    const t=Math.min(s.end,S.t), x=v.x(t);
    cursor.style.left=clamp(x)*100+'%';cursor.classList.toggle('outside',x<0||x>1);
    cursor.setAttribute('aria-valuemax',String(Math.ceil(s.end)));
    cursor.setAttribute('aria-valuenow',String(Math.round(t*100)/100));
    cursor.setAttribute('aria-valuetext',clock(t));
    text($('#dt-clock b'),clock(t));
    text($('#dt-clock small'),data.base&&!relative?duration(t)+' in':'Elapsed');
    back.hidden=!(s.board&&!s.ended&&!app.pinned);
    if(!back.hidden){
      replayStamp ||= new Intl.DateTimeFormat([], {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
      const stamp=replayStamp.format((s.t0+t)*1000);
      text(back,'Replay · '+stamp+'  ↗  '+(app.tracking==='Paused'?'Latest':'Back to live'));
    }
    const atEnd=story.ended && pinned();
    if(atEnd){app.pinned=false;setPlaying(false);speed();}
    if(!app.playing && t>=axis.end-.001) play.ariaLabel='Replay';
    play.title=play.ariaLabel+' (Space)';
  }
  function snapshot(){return {key:mapKey,replay:!!story?.board&&!app.pinned,range,mode,rate:rate.value,solo,loop,height:customHeight,size,tabs};}
  sizeDock('small');
  return {paint,advance,snapshot,seek,toEnd,replayRange,agentColors};
})();
