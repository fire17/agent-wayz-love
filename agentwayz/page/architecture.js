// Optional architecture projection. No transcript or model is bundled with the map.
// Love owns the layout, counts and simulation. This adapter uses the Streets camera.
(()=>{
'use strict'
let loading
function engine(){
 if(window.WayzIntentEngine)return Promise.resolve(window.WayzIntentEngine())
 if(!loading)loading=new Promise((resolve,reject)=>{
  const s=document.createElement('script')
  s.src='architecture-engine.js'
  s.onload=()=>resolve()
  s.onerror=()=>{loading=null;reject(Error('Love engine unavailable'))}
  document.head.append(s)
 })
 return loading.then(()=>window.WayzIntentEngine())
}
const paths={
 fork:'M5 4v12q0 4 4 4h3M5 14h7q6 0 6-6V4m-4 4 4-4 4 4M2 7l3-3 3 3',
 link:'M9 15l6-6M8 9l-3 3a5 5 0 007 7l3-3M16 15l3-3a5 5 0 00-7-7l-3 3',
 map:'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15',
 play:'M7 4l13 8-13 8z',pulse:'M2 12h5l3-9 4 18 3-9h5',
 flow:'M12 9v4m-8 3v-3h16v3M9 3h6v6H9zM2 16h5v5H2zm15 0h5v5h-5z',
 close:'M5 5l14 14M19 5 5 19', bars:'M4 20v-5M10 20v-9M16 20V7M22 20V3',
 check:'M4 12l6 6L21 6', send:'M21 12H3m8-8-8 8 8 8',retry:'M4 5v6h6M4 11a8 8 0 118 9',
 hold:'M7 5v14M17 5v14',guard:'M12 2l8 4v7q0 5-8 9-8-4-8-9V6zM8 12l3 3 5-6',
 source:'M4 4h16v13H9l-5 4zM8 9h8m-8 4h5',eye:'M2 12Q12-4 22 12 12 28 2 12zM9 12a3 3 0 106 0 3 3 0 10-6 0',
 block:'M4 4h16v16H4zM8 12h8'
}
const icon=k=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+(Object.hasOwn(paths,k)?paths[k]:paths.flow)+'"/></svg>'
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const make=(tag,cls)=>{const e=document.createElement(tag);e.className=cls;return e}
const degrees=['השערה','מרומז','משתמע מההקשר','ברור בחלקו','מפורש']
const stage={now:'בשלב הזה',later:'להמשך',gated:'מותנה באישור'}
const blue='#246ee9',jade='#01976f',rose='#d04b42',gold='#c77910'
const percent=(a,b)=>b?Math.round(a*1000/b)/10+'%':'—'
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
const place=(e,x,y)=>{e.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px) translate(-50%,-50%)'}
const link=(cmd,title,cls='')=>'<button type="button" class="'+cls+'" data-act="'+esc(cmd)+'">'+title+'</button>'
const road=(pts,ink)=>({line:new Road(rounded(pts,14)),birth:1,drive:ink?1:0,ink,way:false})
function create({root,open,view,buttonEl,enter}){
 const world=make('div','aw-places'),panel=make('aside','aw-panel'),jump=make('button','rainbow-enter')
 world.dir=panel.dir='rtl';world.role='group';world.ariaLabel='מטרות ודרכי מימוש'
 panel.id='aw-detail';panel.hidden=true;panel.ariaLabel='פרטי המודל'
 jump.id='aw-open';jump.innerHTML=icon('flow')+'<span>מה ואיך</span>';jump.ariaLabel='מטרות ודרכי מימוש במפה'
 jump.onclick=()=>{enter(null);requestAnimationFrame(()=>home())}
 let board,key='',model,love,pick,all,by,floor=0,covered=false,landing=''
 try{landing=new URLSearchParams(window.parent.location.search).get('intent')}catch{}
 const refresh=(fit=false)=>window.geography?.rainbowChange(fit)
 const home=()=>window.geography?.visitRainbow(0,0,1,reduced())
 const branch=i=>model.branches[i]
 const row=id=>by.get(id)
 const active=()=>model&&board===app.story&&!view.sample
 const events=()=>model.claims.filter(c=>c.role==='user')
 function receive(story){
  const asset=!story?.routes&&story?.assets?.findLast?.(a=>a.asset?.name==='Architecture.wayz.json')
  const token=asset?story.id+'/'+asset.n:''
  board=story
  if(token===key)return
  key=token;hide();jump.remove();model=null;cache='';selected='';anchor=''
  if(!asset||asset.asset.size>1500000)return
  const url='landmark?'+new URLSearchParams({key:window.LIVE,map:story.id,n:asset.n,download:0})
  Promise.all([fetch(url).then(r=>{if(!r.ok)throw Error('Missing architecture');return r.json()}),engine()]).then(([m,e])=>{
   if(key!==token)return
   if(m.schema!=='love-ways/intent/1'||!m.branches?.length||m.branches.length>6||!m.claims?.length||m.claims.length>4096||!m.topics?.length)throw Error('Invalid architecture')
   const rows=new Map(m.claims.map(c=>[c.id,c]))
   for(const c of m.claims)if(!/^[\w.-]+$/.test(c.id)||!Array.isArray(c.refs)||!Array.isArray(c.links)||!m.topics.includes(c.topic)||!Object.hasOwn(stage,c.phase)||!Number.isInteger(c.level)||c.level<0||c.level>4)throw Error('Invalid claim')
   for(const b of m.branches)if(!rows.has(b.lead)||b.options?.length!==2||b.options.some(x=>!rows.has(x[1])))throw Error('Invalid route')
   const read=e.pick(m.claims,m.topics),counts=read()
   if(!m.graph?.nodes?.length||!Array.isArray(m.graph.edges)||m.graph.nodes.length>100||m.graph.edges.length>300)throw Error('Invalid diagram')
   const ids=new Set(m.graph.nodes.map(n=>n.id))
   for(const n of m.graph.nodes)if(!/^[a-z0-9_.-]+$/i.test(n.id)||!Array.isArray(n.refs)||!Number.isInteger(n.col)||!Number.isInteger(n.row))throw Error('Invalid component')
   if(m.graph.edges.some(x=>!ids.has(x.from)||!ids.has(x.to)))throw Error('Unknown dependency')
   by=rows;love=e;pick=read;all=counts;model=m
   buttonEl.before(jump);refresh(true)
  }).catch(err=>console.warn('Architecture layer unavailable',err.message))
 }
 const names={goals:'מה ביקשת',model:'מבנה המערכת',flow:'הרצת המודל'}
 const ids=Object.keys(names)
 let cfg,priorCfg,drag,selection='',lastFrame,cache='',selected='',sim=null,prior,drawer='',anchor='',inspected='',mode='normal'
 let historyKey='',panelHeight=0,focusAfter=false
 const cuts=w=>w<730?'phone':w<1180?'medium':'large'
 const initial=()=>({order:ids.slice(),arrange:'auto',free:{}})
 const save=()=>{try{localStorage.setItem(historyKey,JSON.stringify(cfg))}catch{}}
 function restore(w){
  const k='wayz.intent.v3.'+board.id+'.'+cuts(w)
  if(k===historyKey)return
  historyKey=k;cfg=initial();priorCfg=null;drag=null;selection=''
  try{
   const c=JSON.parse(localStorage.getItem(k))
   if(c&&Array.isArray(c.order)&&c.order.length===3&&ids.every(id=>c.order.includes(id))&&['auto','row','stack'].includes(c.arrange)&&c.free)cfg=c
  }catch{}
 }
 function space(v,w,h,bar){
  if(!active()||!love.board)return v
  restore(w)
  const columns=cfg.arrange==='stack'?1:cfg.arrange==='row'?3:w>=1180?3:w>=730?2:1
  const wide=columns===3
  const width=Math.max(wide?1110:282,Math.min(w-(w>920?64:24),wide?1440:columns===1?650:1140))
  const top=bar-h/2+7,extra=Math.max(0,(width-w+24)/2)
  const units={}
  for(const [i,id] of cfg.order.entries()){
   const [x,y,b,d]=[0,1,2,3].map(a=>love.board(i,width,columns,a))
   const u=cfg.free[id],manual=u&&Number.isFinite(u.x)&&Number.isFinite(u.y)
   units[id]={id,w:b,h:id==="flow"?d:298,x:manual?Math.min(width-b,Math.max(0,u.x*width)):x,y:manual?Math.max(0,Math.min(1350,u.y)):y}
  }
  if(drag)Object.assign(units[drag.id],{x:drag.x,y:drag.y})
  const content=Math.max(...ids.map(id=>units[id].y+units[id].h))
  const pad=extra?83:49,panelTop=content+pad+12,depth=panelTop+panelHeight+8
  const stack=w<680,band=stack?208:172
  const y=top+depth+(stack?154:108)
  const center=Math.max(v.center,y+(stack?314:245))
  return {...v,center,y,band,arch:{width,top,pad,units,columns,depth,extra,panelTop,left:v.x-width/2}}
 }
 function base(id){return world.querySelector('[data-unit="'+id+'"]')}
 function remember(){priorCfg=structuredClone(cfg)}
 function fitViews(){
  const {w,h,v}=lastFrame
  const narrow=cfg.arrange==='row'&&w<1134
  if(narrow&&w>=720){
   const z=(w-24)/1110
   geography.visitRainbow(0,v.arch.top*(1-1/z),z,true)
  }else geography.visitRainbow(narrow?(1134-w)/2:0,0,1,true)
 }
 function arrange(next){
  if(next==='undo'&&priorCfg){const before=cfg;cfg=priorCfg;priorCfg=before}
  else{remember();cfg=next==='auto'?initial():{order:cfg.order.slice(),free:{},arrange:next}}
  drag=null;selection='';cache='';save();refresh(true)
  fitViews()
 }
 const collision=(a,b)=>a.x<b.x+b.w+6&&b.x<a.x+a.w+6&&a.y<b.y+b.h+6&&b.y<a.y+a.h+6
 function finishDrag(cancel=false){
  if(!drag)return
  const {id,x,y,dx,dy,origin,span}=drag
  drag=null
  if(cancel||Math.hypot(dx,dy)<4){refresh();return}
  remember()
  const moving={...origin[id],x,y}
  const target=ids.find(k=>k!==id&&collision(moving,origin[k])&&Math.abs(moving.y-origin[k].y)<94&&Math.abs(moving.x+moving.w-origin[k].x-origin[k].w)<Math.min(moving.w,origin[k].w)*.68)
  if(target){
   cfg.order=cfg.order.map(k=>k===target?id:k===id?target:k)
   const old=cfg.free[id];cfg.free[id]=cfg.free[target];cfg.free[target]=old
  }else{
   const rest=ids.filter(k=>k!==id).sort((a,b)=>origin[a].y-origin[b].y)
   const placed=[moving]
   for(const k of rest){
    const u={...origin[k]}
    for(const blocker of placed.slice().sort((a,b)=>a.y-b.y)){
     if(collision(u,blocker))u.y=blocker.y+blocker.h+16
    }
    placed.push(u)
   }
   if(placed.some(u=>u.y>1350)){cfg=priorCfg;priorCfg=null}
   else for(const u of placed)cfg.free[u.id]={x:u.x/span,y:u.y}
  }
  save();refresh(true)
 }
 function startDrag(id){
  const a=lastFrame.v.arch,u=a.units[id]
  selection=id
  drag={id,span:a.width,origin:structuredClone(a.units),x:u.x,y:u.y,dx:0,dy:0}
 }
 function move(dx,dy){
  if(!drag)return
  const u=drag.origin[drag.id]
  drag.dx=dx;drag.dy=dy
  drag.x=Math.max(0,Math.min(drag.span-u.w,u.x+dx))
  drag.y=Math.max(0,Math.min(1350,u.y+dy))
  refresh()
 }
 world.onpointerdown=e=>{
  const grip=e.target.closest('.aw-grip')
  if(!grip||drag||e.button!==0)return
  startDrag(grip.dataset.id);Object.assign(drag,{sx:e.clientX,sy:e.clientY,p:e.pointerId,z:lastFrame.z})
  grip.setPointerCapture(e.pointerId);refresh()
 }
 world.onpointermove=e=>{if(drag?.p===e.pointerId)move((e.clientX-drag.sx)/drag.z,(e.clientY-drag.sy)/drag.z)}
 world.onpointerup=e=>{if(drag?.p===e.pointerId)finishDrag()}
 world.onpointercancel=world.onlostpointercapture=e=>{if(drag?.p===e.pointerId)finishDrag(true)}
 world.onkeydown=e=>{
  if(e.key==='Escape'&&escape()){e.stopPropagation();e.preventDefault();return}
  const grip=e.target.closest('.aw-grip')
  if(!grip)return
  const vec={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[e.key]
  if(!vec)return
  e.preventDefault();e.stopPropagation()
  const id=grip.dataset.id
  if(e.shiftKey){
   const i=cfg.order.indexOf(id),j=i+vec[1]-vec[0]
   if(j>=0&&j<3){remember();cfg.order[i]=cfg.order[j];cfg.order[j]=id;cfg.free={};save();refresh(true)}
  }else if(!drag){startDrag(id);move(vec[0]*24,vec[1]*24);finishDrag()}
 }
 function locate(id,force=false){
  const {v,w,h,ox,oy,z}=lastFrame,a=v.arch,u=id==='detail'?{x:0,y:a.panelTop-a.pad,w:a.width,h:panelHeight}:a.units[id]
  const x=a.left+u.x+u.w/2,y=a.top+a.pad+u.y
  if(!force&&ox+(x-u.w/2)*z>=0&&ox+(x+u.w/2)*z<=w&&oy+y*z>v.bar&&oy+(y+u.h)*z<h-70)return
  geography.visitRainbow(a.extra?x:v.x,u.y===0?0:y+h/2-v.bar-18,1,reduced())
 }
 function show(heading,body,action){
  if(panel.hidden)prior=document.activeElement
  drawer=action;panel.hidden=false
  panel.innerHTML='<header>'+link('close',icon('close')+' סגירה','aw-x')+'<strong>'+heading+'</strong>'+link('stats',icon('bars')+' נתונים')+'</header><section tabindex="0">'+body+'</section>'
  panelHeight=Math.min(350,Math.max(208,lastFrame.h*.38))
  panel.style.height=panelHeight+'px'
  panel.querySelector('section').scrollTop=0
  panel.querySelector('.aw-x').focus({preventScroll:true})
  focusAfter=true;refresh(true)
 }
 function close(restoreFocus=true){
  if(panel.hidden)return
  panel.hidden=true;panelHeight=0;drawer='';inspected='';focusAfter=false
  if(restoreFocus&&prior?.isConnected)prior.focus({preventScroll:true})
  prior=null;refresh(true)
  if(restoreFocus&&lastFrame)fitViews()
 }
 function hide(){
  floor=0;covered=false;world.remove();panel.hidden=true;panelHeight=0;prior=null;drawer='';drag=null;sim=null;cache='';lastFrame=null;selection=''
 }
 function escape(){
  if(drag){finishDrag(true);return true}
  if(!panel.hidden){close();return true}
  if(selection){selection='';refresh();return true}
  return false
 }
 function quotes(c){
  if(c.role==='agent')return '<p>תובנת הסוכן נשמרת בנפרד מהספירה.</p>'
  let groups=[]
  for(const id of c.refs){
   const f=board.phrases.find(p=>'P'+p.n===id)
   if(!f)continue
   const last=groups.at(-1)
   if(last&&last.msg===f.msg&&last.end+1===f.n){last.end=f.n;last.b=f.b}
   else groups.push({...f,end:f.n})
  }
  return groups.map(g=>'<blockquote><small>הודעה '+(g.msg+1)+' · <bdi>P'+g.n+(g.end===g.n?'':'–'+g.end)+'</bdi></small>'+esc(board.messages[g.msg].text.slice(g.a,g.b))+'</blockquote>').join('')
 }
 const title=x=>x.side==='what'?'מה':'איך'
 const tone=x=>x.side==='what'?'goal':'method'
 const badge=n=>'<i class="aw-degree d'+n+'" title="'+degrees[n]+'">'+n+'</i>'
 const entry=c=>link('row/'+c.id,badge(c.level)+'<span><small class="'+tone(c)+'">'+(c.role==='user'?title(c):c.role==='agent'?'תובנת הסוכן':'השערה')+' · '+esc(c.kind)+'</small>'+esc(c.title)+'</span>','aw-entry')
 function detail(id){
  const c=row(id);if(!c)return
  const idx=model.topics.indexOf(c.topic),b=branch(idx)
  const children=model.claims.filter(x=>x.links.includes(id)||c.links.includes(x.id))
  const topic=model.claims.filter(x=>x.topic===c.topic&&x.id!==id&&!children.includes(x))
  if(c.role==='user'){selected=id;anchor=c.pin||b.pin}
  panel.classList.toggle('aw-left',idx<model.branches.length/2)
  const call=()=>link('rain/'+(c.pin||b.pin),icon('map')+' לבקשה ב־Rainbow <bdi>'+esc(c.pin||b.pin)+'</bdi>','aw-action')
  show(esc(c.topic),'<div class="aw-meta"><b class="'+tone(c)+'">'+(c.role==='user'?title(c):c.role==='agent'?'הסוכן':'השערה')+' · '+esc(c.kind)+'</b> '+stage[c.phase]+'</div><h2>'+esc(c.title)+'</h2>'+
   (c.role==='user'?'<div class="aw-score">'+badge(c.level)+' '+degrees[c.level]+' מתוך 4 דרגות</div>':'')+
   '<p>'+esc(b.explanation||'')+'</p>'+quotes(c)+'<p>'+esc(c.why)+'</p>'+call()+
   (children.length?'<h3>'+(c.side==='what'?'איך זה יכול לעבוד':'לאילו מטרות זה עוזר')+'</h3>'+children.map(entry).join(''):'')+
   (topic.length?'<h3>עוד באותו ענף</h3>'+topic.map(entry).join(''):'')+link('graph',icon('flow')+' מבנה המערכת','aw-action'),'row')
 }
 function stats(side=-1,level=-1,phase=-1){
  panel.classList.add('aw-left')
  const r=pick(-1,-1,phase),d=pick(-1,4,phase),hits=pick(side,level,phase)
  const filters='<div class="aw-switch">'+['הכול','עכשיו','באישור','להמשך'].map((x,i)=>link('filter/-1/-1/'+(i-1),x,phase===i-1?'on':'')).join('')+'</div>'
  const table='<div class="aw-matrix"><b>מפורשות</b>'+['מה','איך'].map((t,i)=>link('filter/'+i+'/-1/'+phase,t+' · '+[r.what,r.how][i],i?'method':'goal')).join('')+
    [4,3,2,1].map(n=>'<span>'+badge(n)+' '+degrees[n]+'</span>'+['what','how'].map((k,i)=>link('filter/'+i+'/'+n+'/'+phase,r.histogram[k][n],level===n&&side===i?'on':'')).join('')).join('')+'</div>'
  show('מה מול איך',filters+'<h2>'+r.total+' רעיונות ייחודיים</h2><div class="aw-ratio"><b class="goal">מה '+percent(r.what,r.total)+'</b><b class="method">איך '+percent(r.how,r.total)+'</b></div><div class="aw-split"><i style="width:'+(r.total?r.what/r.total*100:0)+'%"></i></div>'+table+'<p>רק בדרגה 4 נשארים '+d.what+' יעדים ו־'+d.how+' דרכי מימוש. הצבע מסמן את מידת המפורשות. המספרים בטבלה הם כמויות. לחיצה על כמות פותחת את הרעיונות שלה.</p>'+
   '<details><summary>איך ספרנו</summary><p>הסוכן פירק את דבריך לרעיונות ובדק כל סיווג בהקשר. Love סופרת כל רעיון פעיל שלך פעם אחת. חזרות, הצעות סוכן, השערות וגרסאות שהוחלפו אינן נספרות.</p>'+model.claims.filter(x=>x.role!=='user').map(entry).join('')+'</details>'+
   '<h3>'+hits.total+' תוצאות '+(level>0?'· '+degrees[level]:'')+'</h3>'+hits.ids.map(x=>entry(row(x))).join(''),'stats')
 }
 function graph(id){
  const graph=model.graph
  if(!graph){stats();return}
  show('מבנה המערכת','<h2>מהודעה למודל שאפשר להריץ</h2><p>בחרו רכיב כדי לראות מה נכנס אליו ומה הוא מעביר הלאה.</p>'+graph.nodes.filter(n=>!id||n.id===id).map(n=>'<details '+(id?'open':'')+'><summary>'+esc(n.title)+' · '+esc(n.status)+'</summary><p>'+esc(n.note)+'</p>'+graph.edges.filter(e=>e.from===n.id||e.to===n.id).map(e=>'<p><b>'+esc(graph.nodes.find(v=>v.id===e.from)?.title)+' ← '+esc(graph.nodes.find(v=>v.id===e.to)?.title)+'</b><br>'+esc(e.note)+'</p>').join('')+n.refs.map(id=>row(id)?entry(row(id)):'').join('')+'</details>').join('')+(model.demo?link('run',icon('play')+' הרצת המודל','aw-action'):''),'graph')
 }
 const actions=[['normal','תקין'],['repair','תקלה זמנית'],['block','כשל מתמשך'],['swap','עדכון חי'],['rescue','שחזור'],['full','כל השיחה']]
 const command=(action,source='',generation=0,value=4)=>({action,source,generation,value,name:'sample',owner:'Recovery',incident:1})
 const val=(out,key)=>out.states.find(s=>s.name==='xo.'+key)?.value??0
 function experiment(mode){
  const {demo,flow}=model
  const send=(x,g=1)=>command('send','',g,x)
  const swap=command('swap',demo.base),first=events().find(x=>x.side==='what'&&x.level===4)||events()[0]
  const selected=row(sim.claim)||first
  const code=c=>(c.side==='how'?10:0)+c.level
  let batch=[swap],before
  if(mode==='full'||mode==='swap'){
   batch.push(...events().map(c=>send(code(c))))
   if(mode==='swap'){
    before=love.run('af_run',batch)
    batch.push(command('swap',demo.upgrade,1))
   }
  }else if(mode==='rescue'){
   batch.push(send(4),command('swap',demo.fault,1),send(14,2))
  }else if(mode==='normal')batch=[command('simulate',flow,0,code(selected))]
  else batch.push(send(code(selected)+(mode==='repair'?100:200)))
  const result=love.run('af_run',batch)
  if(!result.ok)throw Error(result.message)
  const trace=result.trace,steps=[]
  const step=(graph,key,label)=>steps.push({graph,key,label})
  step('source','input','הרעיון הנבחר נכנס לבדיקה')
  for(const t of trace){
   if(t.kind==='fault')step('care','watch','הגרסה החדשה נכשלה באמצע כתיבה')
   if(t.kind==='retry'){
    step('care','fix','הגרסה התקינה שוחזרה')
    step('source','input','רק האירוע שנכשל נשלח שוב')
   }
   if(t.kind!=='emit')continue
   if(t.topic==='candidate')step('filter','check','בדיקת הסיווג ודרגת המפורשות')
   if(t.topic==='goal')step('intent','check','מה · מטרה שתרצה להשיג')
   if(t.topic==='method')step('design','check','איך · דרך למימוש המטרה')
   if(t.topic==='checked')step('map','check','קישור הרעיון לענף שלו במפה')
   if(t.topic==='fault')step('care','watch','תקלה במשלוח לספירה')
   if(t.topic==='isolated')step('care','isolate','האירוע בודד ונשאר מחוץ למונה')
   if(t.topic==='accepted'){
    if(steps.at(-1).key==='watch')step('care','fix','האירוע תוקן ונשלח פעם אחת')
    step('flow','save','עדכון המונה המתאים')
   }
   if(t.topic==='visible')step('flow','screen','הספירה מוצגת')
  }
  if(mode==='swap'||mode==='full'){
   steps.splice(0,steps.length)
   step('source','input',events().length+' רעיונות מהשיחה')
   step('filter','check','בדיקת כל הסיווגים')
   step('intent','check',val(result,'what')+' מטרות')
   step('design','check',val(result,'how')+' דרכי מימוש')
   step('map','check','שילוב כל הרעיונות במפה')
   step('flow','save',mode==='swap'?'בדיקות העדכון עברו והמצב נשמר':'סיכום שני המונים')
   step('flow','screen',mode==='swap'?'תצוגת הגרסה החדשה':'הספירה מוצגת')
  }
  const total=val(result,'total'),count=val(result,'what')+' מה · '+val(result,'how')+' איך'
  let summary=mode==='normal'?(val(result,'how')?'נספרה דרך אחת למימוש':'נספרה מטרה אחת'):count
  if(mode==='repair')summary=val(result,'alerts')+' התראה · '+val(result,'repairs')+' תיקון · '+total+' נספר'
  if(mode==='block')summary='הקלט בודד · '+total+' נספרו · אפשר להמשיך'
  if(mode==='swap')summary='גרסה '+result.generation+' · נשמרו '+total+' מתוך '+val(before,'total')+' · '+result.frame.find(f=>f.name==='detail')?.value+'% מפורשים'
  if(mode==='rescue')summary=result.healed?'שוחזרה גרסה תקינה · '+count:'התקרית פתוחה'
  return {result,before,steps,mode,summary}
 }
 const explanations={
  normal:'רעיון שכבר סווג עובר לבדיקה, לספירה ולתצוגה.',
  repair:'נכשיל משלוח אחד ונבדוק שהרעיון נספר רק פעם אחת.',
  block:'נבודד אירוע שחוזר ונכשל כדי ששאר המערכת תמשיך.',
  swap:'נחליף את חוקי הליבה והתצוגה ונבדוק שהספירה נשמרה.',
  rescue:'נפעיל גרסה פגומה ונחזיר את הקוד התקין אחרי כשל.',
  full:'כל רעיון פעיל בשיחה נשלח פעם אחת. שני המסלולים מסוכמים יחד.'
 }
 const batchMode=()=>['full','swap','rescue'].includes(mode)
 function choose(id){
  const c=row(id)
  if(!c||c.role!=='user'){if(c)detail(id);return}
  selected=id;anchor=c.pin||branch(model.topics.indexOf(c.topic)).pin
  close(false);sim=null;inspected=''
  if(batchMode())mode='normal'
  refresh()
 }
 function run(next=mode){
  if(!model.demo)return graph()
  close(false)
  mode=next;inspected=''
  sim={claim:selected}
  try{Object.assign(sim,experiment(next),{start:performance.now()+100,pause:0})}
  catch(e){sim=null;show('ההרצה נעצרה','<p>'+esc(e.message)+'</p>','error');return}
  refresh()
 }
 function progress(){
  if(!sim)return null
  const t=sim.pause||performance.now(),last=sim.steps.length-1
  const raw=reduced()?last:Math.max(0,Math.min(last,(t-sim.start)/680))
  const i=Math.floor(raw)
  sim.done=i===last
  if(!sim.done&&!sim.pause&&!sim.pending){
   const job=sim;job.pending=true
   requestAnimationFrame(()=>{if(job===sim){job.pending=false;refresh()}})
  }
  return {i,ratio:raw-i,current:sim.steps[i],next:sim.steps[i+1],trail:sim.steps.slice(0,i+1)}
 }
 function pause(){
  if(!sim||sim.done)return run()
  if(sim.pause){sim.start+=performance.now()-sim.pause;sim.pause=0}
  else sim.pause=performance.now()
  refresh()
 }
 function act(e){
  const b=e.target.closest('button[data-act]');if(!b)return
  const [op,id,n,phase]=b.dataset.act.split('/')
  if(view.shown)view.close()
  if(op==='guide')guide()
  if(op==='example'){choose(id);locate('goals',true)}
  if(op==='demo'){run(id);locate('model',true)}
  if(op==='choose')choose(id)
  if(op==='row'){
   if(row(id)?.role==='user')choose(id)
   detail(id)
  }
  if(op==='pick')show('בחירת רעיון','<p>בחרו איזה רעיון מהשיחה יעבור בהרצה.</p>'+events().map(c=>link('input/'+c.id,badge(c.level)+'<span>'+esc(c.title)+'</span>','aw-entry')).join(''),'inputs')
  if(op==='input'){choose(id);locate('model')}
  if(op==='source')detail(selected)
  if(op==='graph')graph()
  if(op==='node'){inspected=id;graph(id)}
  if(op==='stage')stageInfo(id)
  if(op==='receipt')receipt()
  if(op==='close')close()
  if(op==='rain'){
   const item=lastFrame.pins.find(p=>p.row.id===id)?.row
   if(item){
    const routes=item.tactics.map(t=>'<li>'+esc(t.title)+'</li>').join('')
    const excerpt=item.sources.map(t=>esc(t.text)).join(' ')
    show('Rainbow · '+esc(id),'<h2>'+esc(item.ask)+'</h2><p>'+esc(item.via)+'</p><h3>תחנות עבודה מקושרות</h3><ul>'+routes+'</ul><h3>מהשיחה</h3><blockquote>'+excerpt+'</blockquote>'+link('locate/'+id,'מעבר לתחנה במפה','aw-action'),'pin')
   }
  }
  if(op==='locate'){
   const pin=lastFrame.pins.find(p=>p.row.id===id)
   if(pin){
    close(false)
    requestAnimationFrame(()=>{const live=lastFrame?.pins.find(p=>p.row.id===id);if(live)geography.visitRainbow(live.x,live.y,1.6,reduced())})
   }
  }
  if(op==='stats')stats()
  if(op==='filter')stats(+id,+n,+phase)
  if(op==='run'){run();if(panel.contains(b)||lastFrame.w<730&&lastFrame.h<1020)locate('model',true)}
  if(op==='pause')pause()
  if(op==='mode'){run(id);if(lastFrame.v.arch.extra)locate('flow');else if(lastFrame.w<730&&lastFrame.h<1020)locate('model',true)}
  if(op==='arrange')arrange(id)
  if(op==='look')locate(id,true)
  if(op==='reset'){close(false);sim=null;mode='normal';refresh()}
  if(op==='grip'){selection=id;refresh()}
 }
 world.onclick=act
 function land(){
  if(!landing||!active()||!world.isConnected)return
  const wanted=landing;landing=''
  queueMicrotask(()=>{
   if(!active()||!world.isConnected)return
   if(wanted==='guide')guide()
   else if(wanted==='model')locate('model')
   else if(wanted==='flow'){run();locate('flow')}
   else if(wanted==='metrics')stats()
   else if(by.has(wanted)){choose(wanted);detail(wanted)}
   else if(wanted==='overview')fitViews()
  })
 }
 const stages={
  input:['source','רעיון מהשיחה','הקלט הוא סיווג מוכן מראש. השירות המדומה מקבל את הצד ואת מידת המפורשות של הרעיון.','sample','candidate','source'],
  check:['fork','בדיקת קלט','רק בחירה תקינה בין מה לאיך ודרגה בין 1 ל־4 יכולות להתקדם.','candidate','checked','filter'],
  save:['bars','ספירה','אירוע שהתקבל משנה מונה אחד בלבד. תקלה בתוך פעולת העדכון מחזירה את המצב לקדמותו.','accepted','xo.total','design'],
  screen:['map','תצוגה','הממשק קורא את הספירה. בגרסה השנייה הוא מציג גם את אחוז הרעיונות המפורשים.','xo.total','visible','map'],
  watch:['eye','ניטור','הרכיב רושם תקלה, שומר את הקלט ומעביר אותו לתיקון או לבידוד.','checked','fault','care'],
  fix:['retry','תיקון','בכשל זמני יש ניסיון חוזר. כשל של גרסה חדשה מפעיל שחזור מקומי. זו הדגמה של תפקיד סוכן התיקון.','fault','accepted','care'],
  isolate:['block','בידוד','קלט שעדיין נכשל נשאר מחוץ למונים. אין לולאת ניסיונות שמונעת מהאירוע הבא להגיע.','fault','isolated','care']
 }
 function stageInfo(id){
  const [sym,name,note,input,output,g]=stages[id]
  const node=model.graph.nodes.find(n=>n.id===g)
  panel.classList.toggle('aw-left',['input','check','watch'].includes(id))
  show(name,'<h2>'+esc(node?.title)+'</h2><p>'+note+'</p><pre dir="ltr">'+input+' → '+output+'</pre>'+link('graph',icon('flow')+' כל הרכיבים והקשרים','aw-action')+
  (sim?.result?link('receipt',icon('pulse')+' אירועי ההרצה','aw-action'):'')+'<h3>מהשיחה</h3>'+(node?.refs||[]).map(id=>row(id)?entry(row(id)):'').join(''),'stage')
 }
 function receipt(){
  if(!sim?.result){graph();return}
  const {result:r,before,mode}=sim
  const claim=row(sim.claim)
  const out=r.trace.filter(t=>['emit','set','fault','retry','mock'].includes(t.kind)&&t.topic!=='rejected')
  const rows=out.map(t=>'<tr><td>'+esc(t.wave)+'</td><td>'+esc(t.kind)+'</td><td>'+esc(t.topic)+'</td><td>'+esc(t.value)+'</td></tr>').join('')
  show('יומן הרצה','<h2>'+esc(sim.summary)+'</h2><p>'+({normal:'ההרצה משתמשת במוק במקום סוכן שמסווג טקסט.',repair:'הוזרקה תקלה זמנית. התיקון פועל מקומית.',block:'הקלט הזה מבודד. אפשר להריץ שוב עם קלט תקין.',full:'כל הרעיונות הפעילים נשלחו פעם אחת לפי סדר הניתוח.',swap:'עדכון מקומי של הליבה והתצוגה. כללי הבדיקה התרחבו לדרגה 2. המונה נשמר.',rescue:'לאחר אירוע אחד הוחלפה הגרסה בגרסה שמחלקת באפס. בקר Love ביטל את הכתיבה, החזיר את הגרסה הקודמת ושלח שוב רק את האירוע השני.'})[mode]+'</p>'+
  (mode==='swap'?'<pre dir="ltr">v1 · '+val(before,'direct')+' / '+val(before,'total')+' → v2 · '+r.frame.find(t=>t.name==='detail')?.value+'%</pre>':'')+
  link('download',icon('send')+' שמירת אירועים כ־JSON','aw-action')+
  (!['swap','full','rescue'].includes(mode)?entry(claim):'')+
  '<details open><summary>אותות ושינויי מצב</summary><p>ספרת האחדות היא דרגת המפורשות. תוספת 10 מסמנת איך. 100 ו־200 הן תקלות יזומות. המנוע מחזיר את העקבות של הפקודה האחרונה.</p><table dir="ltr"><thead><tr><th>Wave</th><th>Type</th><th>Signal</th><th>Value</th></tr></thead><tbody>'+rows+'</tbody></table></details>'+
  '<details><summary>תוכנית Love</summary><pre dir="ltr">'+esc(({normal:model.flow,rescue:model.demo.fault,swap:model.demo.upgrade})[mode]||model.demo.base)+'</pre></details>','receipt')
  panel.querySelector('[data-act=download]').onclick=()=>{
   const a=make('a',''),url=URL.createObjectURL(new Blob([JSON.stringify({mode,input:['full','swap'].includes(mode)?all.ids:mode==='rescue'?[4,14]:sim.claim,before,result:r},null,2)],{type:'application/json'}))
   a.href=url;a.download='love-flow.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)
  }
 }
 function guide(){
  const first='<h2>איך רעיון מהשיחה הופך לאירוע?</h2><p>בחרו מטרה כחולה או דרך ירוקה ולחצו על ״הרצה על המבנה״. הגרף מראה באילו רכיבים הרעיון עובר. מסלול ההרצה מציג מה קרה לו בכל שלב. שתי התצוגות משתמשות באותה הרצה.</p>'
  const intro='<h3>כל קו מייצג מטרה אחת</h3><p>קיבצתי את הבקשות שלך לפי מטרות. הנקודות על כל קו הן שתי דוגמאות לאיך אפשר לממש את המטרה. הסימנים מסמנים תחנות לבחירה. את מצב הביצוע רואים ב־Rainbow שמתחתיהן.</p>'
  const lines=model.branches.map(b=>'<article>'+link('example/'+b.lead,icon(b.icon)+esc(b.name))+'<p>'+esc(b.explanation||row(b.lead).why)+'</p></article>').join('')
  const choices=actions.map(([op,label])=>'<article>'+link('demo/'+op,icon('play')+label)+'<p>'+explanations[op]+'</p></article>').join('')
  show('איך קוראים את המפה',first+intro+lines+'<h3>מה מדגימים בתרחיש?</h3>'+choices+'<p>הקלט להרצה הוא רעיון שהסוכן כבר סיווג. Love בודקת את הסיווג, מנתבת את האירוע ומעדכנת מונים. התקלות והעדכונים מתרחשים בניסוי המקומי בלבד.</p><h3>סידור המפה</h3><p>גררו את הידית עם שש הנקודות ליד הכותרת. שחרור מעל כותרת אחרת מחליף ביניהן. אפשר גם להשתמש בחצים או בשיפט וחץ. הסידור נשמר בדפדפן הזה. לחיצה על איפוס תחזיר את הפריסה המקורית.</p>','guide')
 }
 const shade={intent:blue,design:jade,care:gold,atlas:'#788aa6',watch:gold,fix:jade,isolate:rose}
 const namesById={source:'השיחה',filter:'בדיקת סיווג',intent:'מה',design:'איך',map:'חיבור למפה',flow:'ספירה',care:'התאוששות',atlas:'עוד שיחות באישור'}
 const iconById={source:'source',filter:'fork',intent:'eye',design:'flow',map:'map',flow:'bars',care:'retry',atlas:'link'}
 const grip='<svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor" aria-hidden="true">'+[3,8,13].map(y=>'<circle cx="3" cy="'+y+'" r="1.4"/><circle cx="9" cy="'+y+'" r="1.4"/>').join('')+'</svg>'
 function mount(a){
  const signature=[key,a.width,a.columns,cuts(lastFrame.w),cfg.order.join('.')].join(':')
  if(cache===signature)return
  cache=signature
  const compact=lastFrame.w<730
  const header='<div class="aw-menu"><div class="aw-controls">'+link('stats','<b class="goal">מה '+all.what+'</b> · <b class="method">איך '+all.how+'</b>'+icon('bars'),'aw-total')+'</div>'+
   '<div class="aw-tips">'+link('guide',compact?'?':'איך זה קשור לבקשה שלי?')+'</div><div class="aw-controls">'+link('arrange/row',compact?'לצד':'זה לצד זה')+link('arrange/stack',compact?'טור':'זה מעל זה')+link('arrange/undo','↶')+link('arrange/auto','איפוס')+'</div></div>'
  const tabs='<div class="aw-jumps">'+ids.map(id=>link('look/'+id,names[id])).join('')+'</div>'
  const head=id=>'<button class="aw-grip" data-act="grip/'+id+'" data-id="'+id+'" aria-label="גרירת '+names[id]+'">'+grip+'<b>'+names[id]+'</b></button>'
  const bars={
   goals:head('goals')+link('source','מקור והסבר','aw-context'),
   model:head('model')+link('run',icon('play')+'הרצה על המבנה','aw-run'),
   flow:head('flow')+'<div class="aw-trans">'+link('pause',icon('play'),'aw-pause')+link('receipt','יומן')+link('reset',icon('retry'))+'</div>'
  }
  const unit=id=>'<section class="aw-unit" data-unit="'+id+'"><header>'+bars[id]+'</header><div class="aw-area"></div></section>'
  world.innerHTML=header+tabs+cfg.order.map(unit).join('')
  world.append(panel)
  world.querySelector('[data-act="arrange/undo"]').ariaLabel='ביטול ההזזה האחרונה'
  world.querySelector('[data-act=reset]').ariaLabel='איפוס ההרצה'
  const goals=base('goals').querySelector('.aw-area')
  goals.innerHTML='<div class="aw-key"><span class="goal">מה רציתי</span><span class="method">איך אפשר לממש</span></div>'+
    model.branches.map((b,i)=>'<div class="aw-line" data-branch="'+i+'">'+link('choose/'+b.lead,'<i>'+icon(b.icon)+'</i><b>'+esc(b.name)+'</b>','aw-lead')+b.options.map(([label,id])=>link('choose/'+id,'<i></i><b>'+esc(label)+'</b>','aw-stop')).join('')+'</div>').join('')+'<div class="aw-caption"><b>במילים שלך</b> <span></span></div>'
  one(world,'[data-act=guide]').ariaLabel='איך זה קשור לבקשה שלי?'
  const area=base('model').querySelector('.aw-area')
  area.innerHTML='<div class="aw-focus">'+link('pick','','aw-selected')+'</div>'+
    model.graph.nodes.map(n=>link('node/'+n.id,'<i>'+icon(iconById[n.id]||n.icon)+'</i><b>'+esc(namesById[n.id]||n.label||n.title)+'</b>','aw-node')).join('')+
    '<div class="aw-output" aria-live="polite"></div>'
  base('flow').querySelector('.aw-area').innerHTML='<div class="aw-modes">'+actions.map(([k,label])=>link('mode/'+k,label)).join('')+'</div>'+
    '<div class="aw-explain"></div>'+Object.entries(stages).map(([id,[iconId,name]])=>link('stage/'+id,'<i>'+icon(iconId)+'</i><b>'+esc(name)+'</b>','aw-stage')).join('')+
    '<div class="aw-result" aria-live="polite"></div>'
  for(const b of world.querySelectorAll('.aw-grip'))b.setAttribute('aria-description','גררו להזזה. חצים מזיזים, שיפט וחץ מחליפים סדר.')
 }
 const one=(el,sel)=>el.querySelector(sel)
 const set=(el,text)=>{if(el.textContent!==text)el.textContent=text}
 const pressed=(el,on)=>el.setAttribute('aria-pressed',String(!!on))
 const tx=(e,x,y)=>{e.style.left=x+'px';e.style.top=y+'px'}
 function controls(a){
  const menu=one(world,'.aw-menu')
  const w=Math.min((lastFrame.w-20)/Math.min(lastFrame.z,1),a.width)
  menu.style.width=w+'px'
  const x=Math.max(0,Math.min(a.width-w,(lastFrame.w/2-lastFrame.ox)/lastFrame.z-a.left-w/2))
  tx(menu,x,0)
  const tabs=one(world,'.aw-jumps');tabs.hidden=!a.extra;tx(tabs,x+w/2,39)
  one(menu,'[data-act="arrange/undo"]').disabled=!priorCfg
  for(const el of menu.querySelectorAll('[data-act^="arrange/"]'))pressed(el,el.dataset.act==='arrange/'+cfg.arrange&&cfg.arrange!=='auto')
  const panW=Math.min(w,1000)
  panel.style.width=panW+'px'
  tx(panel,x+(w-panW)/2,a.panelTop)
  for(const unit of world.querySelectorAll('.aw-unit')){
   const id=unit.dataset.unit,u=a.units[id]
   tx(unit,u.x,u.y+a.pad)
   unit.style.width=u.w+'px';unit.style.height=u.h+'px'
   unit.classList.toggle('aw-drag',drag?.id===id)
   unit.classList.toggle('aw-slim',u.w<393)
   unit.classList.toggle('aw-long',u.h<230)
   unit.classList.toggle('aw-mark',selection===id)
   pressed(one(unit,'.aw-grip'),selection===id)
  }
 }
 function paintGoals(c,a,query){
  const unit=base('goals'),{w,h}=a.units.goals
  const gap=34,top=89,rows=model.branches,idx=model.topics.indexOf(row(selected).topic)
  const lines=[],active=[],x=w-19
  if(rows.length>1)lines.push(road([[x,top],[x,top+gap*(rows.length-1)]],blue))
  const left=w*.125,middle=w*.375
  for(const [i,b] of rows.entries()){
   const y=top+i*gap,r=one(unit,'[data-branch="'+i+'"]')
   r.classList.toggle('aw-picked',i===idx)
   r.style.opacity=!query||model.claims.some(t=>t.topic===b.name&&t.title.toLowerCase().includes(query.toLowerCase()))?'1':'.38'
   const [goal,first,second]=r.querySelectorAll('button')
   tx(goal,x,y);tx(first,middle,y);tx(second,left,y)
   for(const item of [goal,first,second])pressed(item,item.dataset.act==='choose/'+selected)
   ;(i===idx?active:lines).push(road([[x,y],[left,y]],jade))
  }
  c.globalAlpha=.64;Streets.paintRoads(c,lines,.22);c.globalAlpha=1
  Streets.paintRoads(c,active,.29)
  const chosen=row(selected),b=rows[idx],ref=chosen.example||(chosen.id===b.lead?b.samples?.[0]:chosen.refs[0])
  const f=board.phrases.find(p=>'P'+p.n===ref)
  const caption=one(unit,'.aw-caption')
  const txt=f?board.messages[f.msg].text.slice(f.a,f.b):chosen.title
  set(one(caption,'b'),chosen.level<=2?'רמז בשיחה':'במילים שלך');set(one(caption,'span'),'״'+txt+'״')
 }
 function drawRoutes(c,unit,coords,pairs,field,prog){
  const graph=field==='graph',keys=prog?.trail.map(s=>s[field])||[]
  const current=prog?.current[field],next=prog?.next?.[field],paths=[]
  for(const [from,to,via] of pairs){
   if(!coords[from]||!coords[to])continue
   const u=coords[from],t=coords[to],travelled=keys.some((k,i)=>k===to&&keys[i-1]===from)
   const lit=from===current&&to===next
   const color=shade[to]||shade[from]||blue
   const ink=travelled?color:!prog&&graph&&[from,to].includes(row(selected).side==='what'?'intent':'design')?color:null
   paths.push({...road([u,...(via||[]),t],ink),lit,color})
  }
  Streets.paintRoads(c,paths,.27)
  for(const r of paths){
   if(r.line.length<48)continue
   const p=r.line.point(.52);c.save();c.translate(p.x,p.y);c.rotate(p.angle)
   c.beginPath();c.moveTo(-2.5,-2.5);c.lineTo(0,0);c.lineTo(-2.5,2.5);c.strokeStyle=r.ink?'#fff':'#536f9b';c.lineWidth=1.8;c.stroke();c.restore()
  }
  const live=paths.find(r=>r.lit)
  if(live){
   const p=live.line.point(prog.ratio)
   if(prog.ratio>0){live.line.trace(c,0,prog.ratio);c.strokeStyle=live.color;c.lineWidth=4;c.stroke()}
   c.beginPath();c.arc(p.x,p.y,6,0,Math.PI*2);c.fillStyle=live.color;c.fill();c.strokeStyle='white';c.lineWidth=2;c.stroke()
  }
  for(const btn of unit.querySelectorAll(graph?'.aw-node':'.aw-stage')){
   const id=btn.dataset.act.split('/')[1],xy=coords[id];if(!xy)continue
   const path=keys.includes(id),chosen=graph&&!prog&&id===(row(selected).side==='what'?'intent':'design')
   tx(btn,...xy)
   const tone=id==='atlas'?'#70819b':(prog&&!path&&!chosen?'#778eae':shade[id]||blue)
   btn.style.setProperty('--aw-ink',tone)
   btn.classList.toggle('aw-now',id===current||chosen||graph&&inspected===id)
   btn.classList.toggle('aw-past',path)
  }
 }
 function paintModel(c,a,prog){
  const unit=base('model'),{w}=a.units.model
  const x=(col,n=3)=>w/2+love.grid(col,n,w-20)
  const y1=100,y2=164,y3=228
  const coords={source:[x(0),y1],filter:[x(1),y1],atlas:[x(2),y1],intent:[x(0),y2],design:[x(2),y2],map:[x(1),y2],flow:[x(1),y3],care:[x(2),y3]}
  const edges=model.graph.edges.filter(e=>!(e.from==='atlas'&&e.to==='map')).map(e=>[e.from,e.to])
  // The inactive cross-session fork ends at the consent boundary on this drive.
  if(prog&&prog.current.graph==='map'&&prog.next?.graph==='care'||prog?.trail.some((t,i)=>i&&t.graph==='care'&&prog.trail[i-1].graph==='map'))edges.push(['map','care'])
  if(mode==='rescue')edges.push(['care','source',[[x(0),y3]]])
  if(['full','swap'].includes(mode))edges.push(['intent','design',[[x(0),y2+30],[x(2),y2+30]]])
  drawRoutes(c,unit,coords,edges,'graph',prog)
  const picked=row(selected),input=one(unit,'.aw-selected')
  const which=batchMode()?(mode==='rescue'?'שני אירועי בדיקה · מטרה ודרך':'כל השיחה · '+all.total+' רעיונות'):title(picked)+' · '+picked.title
  set(input,which+'  ‹')
  set(one(unit,'.aw-output'),prog?(sim.done?sim.summary:prog.current.label):'הרצה תעקוב אחרי הסיווג שכבר ניתן לרעיון')
  const b=one(unit,'.aw-run'),key=!prog||sim.done?'run':sim.pause?'resume':'pause'
  if(key!==b.dataset.state||(!sim&&b.textContent.includes('חוזרת'))){
   b.dataset.state=key;b.dataset.act=key==='run'?'run':'pause'
   b.innerHTML=icon(key==='pause'?'hold':'play')+({pause:'השהיה',resume:'המשך',run:sim?.done?'הרצה חוזרת':'הרצה על המבנה'})[key]
  }
 }
 function paintFlow(c,a,prog){
  const unit=base('flow'),{w,h}=a.units.flow,wide=h<230
  for(const b of unit.querySelectorAll('[data-act^="mode/"]'))pressed(b,b.dataset.act==='mode/'+mode)
  const pause=one(unit,'.aw-pause'),state=!sim?'play':sim.done?'retry':sim.pause?'play':'hold'
  if(pause.dataset.state!==state){pause.dataset.state=state;pause.innerHTML=icon(state);pause.ariaLabel=state==='hold'?'השהיה':state==='retry'?'הרצה חוזרת':sim?.pause?'המשך':'הרצה'}
  one(unit,'[data-act=receipt]').disabled=!sim?.result
  set(one(unit,'.aw-explain'),explanations[mode])
  set(one(unit,'.aw-result'),!prog?'בחרו תרחיש כדי לראות מה קורה בדרך':sim.done?sim.summary:'צעד '+(prog.i+1)+' מתוך '+sim.steps.length+' · '+prog.current.label)
  const y=wide?82:166,lower=wide?137:229
  const x=col=>w/2+love.grid(col,4,w-12)
  const coords={input:[x(0),y],check:[x(1),y],save:[x(2),y],screen:[x(3),y],watch:[x(1),lower],fix:[x(2),lower],isolate:[x(0),lower]}
  const edges=[['input','check'],['check','save'],['save','screen'],['check','watch'],['watch','fix'],['watch','isolate'],['fix','save']]
  if(mode==='rescue')edges.push(['save','watch'],['fix','input'])
  drawRoutes(c,unit,coords,edges,'key',prog)
 }
 function paint(frame){
  const {c,v,z,ox,oy,w,h,scene,pins,space,query}=frame
  if(!v.arch||!active()){if(world.isConnected)hide();return}
  lastFrame=frame
  floor=oy+(Math.max(...pins.map(p=>p.y),v.y)+space*1.8)*z
  covered=!panel.hidden||floor>h-(w<=760?239:199)
  if(!world.isConnected)scene.append(world)
  if(view.shown&&!panel.hidden)close(false)
  const a=v.arch
  if(!row(selected))choose(model.branches.at(-1).lead)
  mount(a);controls(a);land()
  const prog=progress()
  world.style.width=a.width+'px';world.style.height=a.depth+'px'
  world.style.transform='translate('+Math.round(ox+a.left*z)+'px,'+Math.round(oy+a.top*z)+'px) scale('+z+')'
  world.classList.toggle('aw-far',z<.54)
  c.save();c.translate(ox,oy);c.scale(z,z);c.lineCap=c.lineJoin='round'
  const pin=pins.find(p=>p.row.id===anchor)
  if(pin&&w>=680&&panel.hidden){
   const start=a.top+a.depth-15,tx=a.left+a.units.model.x+a.units.model.w/2
   Streets.paintRoads(c,[road([[tx,start-11],[tx,start],[pin.x,start],[pin.x,pin.y-space]],null)],.16)
  }
  c.translate(a.left,a.top+a.pad)
  for(const [id,draw] of Object.entries({goals:paintGoals,model:paintModel,flow:paintFlow})){
   const u=a.units[id]
   c.save();c.translate(u.x,u.y)
   if(drag?.id===id)c.globalAlpha=.7
   draw(c,a,id==='goals'?query:prog)
   c.restore()
  }
  c.restore()
  if(focusAfter){focusAfter=false;queueMicrotask(()=>{if(!panel.hidden&&lastFrame)locate('detail')})}
 }
 return {space,receive,paint,hide,escape,
  get guideCovered(){return covered},
  // Never draw the working agent's floating speech on top of the three goal lanes.
  coversSpeech(S,y){return floor>0&&world.isConnected&&!root.hidden&&S.cam.screen(0,y,S.view)[1]<floor}
 }
}
window.WayzIntent={create}
})()
