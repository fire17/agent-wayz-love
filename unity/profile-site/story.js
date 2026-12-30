'use strict';
// The view passes table columns to Love. Only the adapters know the page's object model.
const LoveDrive=(()=>{
// Per-instance API used by the browser host. Importing a program through this
// host makes its callable surface discoverable without editing the program.
function observeInstance(raw,opts={}){
 const names=Object.keys(raw).filter(k=>typeof raw[k]==='function'&&!/^(blood_|__)/.test(k)&&!opts.skip?.includes(k))
 const api={...raw},stats=new Float64Array(3*names.length)
 let enabled=true,timed=false
 const seen=new Set()
 let capture=null
 names.forEach((name,i)=>{
  const f=raw[name],p=3*i
  stats[p]=opts.group?.(name)??0
  api[name]=function(){
   if(!enabled)return f.apply(null,arguments)
   if(capture){if(capture.size<capture.ids.length)capture.ids[capture.size]=i;capture.size++}
   stats[p+1]++
   seen.add(name)
   if(!timed)return f.apply(null,arguments)
   const start=performance.now()
   try{return f.apply(null,arguments)}finally{stats[p+2]+=performance.now()-start}
  }
 })
 return {api,names,stats,seen,capture(run){capture=run},enable(v){enabled=v},precision(v){timed=v},
  reset(){for(let i=0;i<names.length;i++)stats[i*3+1]=stats[i*3+2]=0;seen.clear()}}
}
if(typeof module!=='undefined')module.exports={observeInstance}

// Only the instrumented comparison frame opts in. No event contents cross this boundary.
function observeLove(raw){
 if(typeof window==='undefined'||typeof top==='undefined'||parent===top)return raw
 const group=k=>{
  const file=source[k]?.file||''
  if(/^draw[0-9]*_/.test(file)||/balloon|event_paint/.test(file))return 5
  if(/event3_session|event_controls|event_motion|event2_stops|event2_navigation/.test(file)||/tape_drag|time_wheel/.test(k))return 1
  if(/event_journal|event_crew|event2_delivery/.test(file))return 0
  if(/roads|schedule/.test(file))return 2
  if(/camera.blood|event2_view|event2_camera_plan/.test(file))return 4
  return 3
 }
 const source=parent.loveSources
 const watch=observeInstance(raw,{group,skip:['wayz_sample','wayz_runs']})
 const {api:core,names:keys,stats:values,seen:emitted}=watch
 const n=keys.length
 const alloc=raw.blood_alloc((n*3+18)*8,16)
 let on=true,timed=false,last=performance.now(),input='Load',stamp=0,clock=last
 const recent=[]
 let armed=false,track=null,capture=null
 let path,pointer=0
 function begin(kind){
  armed=false;capture=null
  if(!path){path=new Uint32Array(8192);pointer=raw.blood_alloc(path.byteLength*3,16)}
  const run=track={kind,at:performance.now(),size:0,ids:path}
  watch.capture(run)
  // Bound the observation to the next two animation callbacks. We report
  // co-occurrence within that window, including any concurrent map updates.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   if(track!==run)return
   track=null;watch.capture(null)
   const seq=[]
   const len=Math.min(path.length,run.size)
   const data=new Uint32Array(raw.memory.buffer,pointer,3*len)
   data.set(path.subarray(0,len))
   const runs=raw.wayz_runs(pointer,len,pointer+4*len,2*len)
   for(let i=0;i<runs;i++)seq.push({id:data[len+2*i],count:data[len+2*i+1]})
   capture={seq,kind,total:run.size,dropped:Math.max(0,run.size-path.length),ms:performance.now()-run.at}
  }))
 }

 function tag(x){
  if(!on)return
  if(armed&&x!=="Resize")begin(x)
  input=x;stamp++;clock=performance.now()
  if(recent.length===9)recent.shift()
  recent.push(x)
 }
 for(const type of ['pointerdown','pointerup','wheel','keydown','resize'])window.addEventListener(type,()=>tag(({pointerdown:'Press',pointerup:'Release',wheel:'Zoom',keydown:'Key',resize:'Resize'})[type]),{passive:true,capture:true})
 window.loveTelemetry={
  names:keys,source,graph:parent.loveGraph,
  arm(on){armed=on;watch.capture(null);track=null;capture=null},
  take(){const x=capture;capture=null;return x},
  enable(b){watch.enable(b);watch.precision(false);this.arm(false);on=b;last=performance.now();timed=false;this.clear()},
  precision(b){watch.precision(b);timed=b;this.clear()},
  clear(){watch.reset();recent.length=0;last=performance.now()},
  sample(){
   if(!on||typeof app==='undefined'||!app.story?.last)return null
   const at=performance.now(),ms=at-last
   const data=new Float64Array(raw.memory.buffer,alloc,values.length+18)
   data.set(values)
   if(!raw.wayz_sample(alloc,values.length,alloc+values.byteLength,18))throw Error('Invalid profile sample')
   const r={ms,start:last,at,time:new Date().toLocaleTimeString('en-GB'),event:app.story.last,input:recent.at(-1)||(ms>=at-clock?input:''),stamp,
     operations:[...emitted],calls:Array.from(values),totals:Array.from(data.subarray(values.length)),timed,bytes:raw.memory.buffer.byteLength,
     view:Math.round(app.last?.cam?.k*100),stops:app.last?.g?.places?.size??app.last?.total??0,drivers:app.last?.people?.length||0,
     world:app.world?.id,position:Math.round(app.t),live:!!app.pinned}
   this.clear()
   return r
  }
 }
 return core
}

 const core=observeLove(new WebAssembly.Instance(parent.loveModule,{}).exports)
 core.__wasm_call_ctors?.()
 const N=4096
 // A table grows only when a new high water mark is observed. Keep offsets,
 // never stale typed arrays after a Wasm memory expansion.
 function storage(){
  let offset=0,capacity=0
  return bytes=>{
   if(!offset||bytes>capacity){
    if(offset)core.blood_free(offset,capacity)
    capacity=Math.max(128,bytes,2*capacity)
    offset=core.blood_alloc(capacity,16)
   }
   return offset
  }
 }
 const alertTable=storage(),meterTable=storage()
 function focusAlert(S){
  const place=S.places.filter(p=>S.life(p.id).state==='driving')
  const n=place.length*5,p=alertTable(8*(n+15)),out=p+8*n
  const values=new Float64Array(core.memory.buffer,p,n)
  for(let i=0;i<place.length;i++){
   const r=place[i],dest=S.at(r.id),start=S.at(mainRoad(S,r))||dest
   values.set([start.x,start.y,dest.x,dest.y,S.life(r.id).drive],i*5)
  }
  if(!core.wayz_alert_focus(p,n,out,2,S.cam.x,S.cam.y))throw Error('Invalid driver list')
  const [x,y]=new Float64Array(core.memory.buffer,out,2)
  return S.cam.screen(x,y,S.view)
 }
 function frameAlert(age,x,y,start,end,rows){
  const p=alertTable(13*8)
  if(!core.wayz_alert_frame(p,13,age,x,y,start,end,rows))return null
  return new Float64Array(core.memory.buffer,p,13)
 }
 function meters(story,t){
  const g=story.graph(t),cover=story.cover(t),states=[]
  for(const id of g.places.keys()){
   const state=story.place(id,t).state
   const code=state==='arrived'?1:state==='driving'?story.latest(id,t)?.op==='wait'?3:2:state==='blocked'?4:0
   states.push(code|(story.refused(id,t)?8:0))
  }
  const n=states.length,m=story.phrases.length,p=meterTable(32+n+m),start=p+32
  const data=new Uint8Array(core.memory.buffer,start,n+m)
  data.set(states)
  for(let i=0;i<m;i++){
   const phrase=story.phrases[i]
   data[n+i]=story.messages[phrase.msg].s>t?0:cover.has(phrase.n)?2:1
  }
  if(!core.wayz_meters(start,n,start+n,m,p,8))throw Error('Invalid playback columns')
  const [phrases,covered,places,reached,driving,waiting,blocked,refused]=new Uint32Array(core.memory.buffer,p,8)
  return {phrases,covered,places,reached,driving,waiting,blocked,refused}
 }
 const roadTable=storage(),clockTable=storage(),attemptTable=storage()
 const intervals=new WeakMap()
 const log={graphs:0,seeks:0,frames:0,waypoints:0,roads:0}
 function routes(g){
  const rows=Array.from(g.places.values()),n=rows.length
  if(n>N)throw Error('Map storage limit reached (4096 waypoints).')
  // Assign compact map ids even when a catalog has empty entries.
  const ids=new Map(),maps=new Map()
  let slots=0
  for(let i=0;i<n;i++){
   const p=rows[i];ids.set(p.id,i)
   if(!maps.has(p.map))maps.set(p.map,maps.size)
   slots+=p.after.length
  }
  if(slots>16777216)throw Error('Too many dependencies')
  const base=roadTable(n*32+(n+1+slots)*4),ranges=base+n*32,edges=ranges+(n+1)*4
  const data=new Int32Array(core.memory.buffer,base,n*8)
  const offsets=new Uint32Array(core.memory.buffer,ranges,n+1),parents=new Uint32Array(core.memory.buffer,edges,slots)
  let count=0
  for(let i=0;i<n;i++){
   const p=rows[i],k=i*8
   data[k]=p.order;data[k+1]=maps.get(p.map)??-1
   data[k+2]=(g.areas.has(p.in)?1:0)|(p.draft&&!p.in&&!p.after.length?2:0)
   data[k+3]=ids.get(p.follows)??-1
   offsets[i]=count
   for(const dep of p.after){
    const j=ids.get(dep)
    if(j!==undefined)parents[count++]=j
   }
  }
  offsets[n]=count
  if(!core.wayz_sparse_roads(base,n*8,ranges,n+1,edges,count))throw Error('Love refused a cyclic or malformed graph')
  // Core allocations can move linear memory. Never retain a view over a call.
  const d=new Int32Array(core.memory.buffer,base,n*8),e=new Uint32Array(core.memory.buffer,edges,count)
  const starts=new Uint32Array(core.memory.buffer,ranges,n+1),dest=new Map()
  log.roads=0
  for(let i=0;i<n;i++){
   const p=rows[i]
   p.incoming=!!d[8*i+4];p.depth=d[8*i+6]
   p.needs=[];p.roads=[]
   for(let j=starts[i];j<starts[i+1];j++){
    const word=e[j],id=rows[word&4095].id
    p.needs.push(id)
    if(word&4096)p.roads.push(id)
   }
   if(d[8*i+5]){p.sequence=true;p.roads=[p.follows]}
   if(d[8*i+7]&&!dest.has(p.map))dest.set(p.map,p.id)
   log.roads+=p.roads.length
  }
  for(const m of g.maps)m.end=dest.get(m.id)
  log.graphs++;log.waypoints=n
 }
 function seek(rows,t,kind=0){
  if(!rows?.length)return 0
  if(rows.length>65536)throw Error('One Love history column exceeds 65,536 rows')
  const len=rows.length
  // Rows are append-only. Backfills append and reorder before returning
  // to the page. A changed length always invalidates its cursor.
  let entry=intervals.get(rows)
  if(entry&&entry.len===len&&t>=entry.low&&t<entry.high)return entry.n
  const buffer=clockTable(len*8)
  const data=new Float64Array(core.memory.buffer,buffer,len)
  for(let i=0;i<len;i++)data[i]=kind?rows[i]:rows[i].t
  log.seeks++
  const n=core.wayz_seek(buffer,len,t)
  if(!entry){entry={};intervals.set(rows,entry)}
  entry.low=n?data[n-1]:-Infinity;entry.high=n===len?Infinity:data[n]
  entry.n=n;entry.len=len;entry.start=null
  return n
 }
 function latest(rows,t){
  const n=seek(rows,t)
  if(!n||rows[n-1].op==='drop')return
  return rows[n-1]
 }
 function place(story,id,t){
  const size=story.graph(t).places.get(id)?.size||2
  const result={state:'mapped',drive:0,dream:0,tier:0,tries:1}
  if(story.imagine&&t>=story.imagine.s){
   const d=story.imagine,r=d.plan.times.get(id),k=(d.e-d.s)/(d.plan.total||1)
   if(r)result.dream=clamp((t-d.s-r.s*k)/Math.max(.15,(r.e-r.s)*k))*clamp((d.e+2.5-t)/.8)
  }
  const trip=story.trips.get(id),n=seek(trip,t)
  log.frames++
  if(!n||trip[n-1].op==='drop')return result
  const at=trip[n-1];result.who=at.who;result.tier=story.tier(at.who)
  if(at.op==='back')return result
  const range=intervals.get(trip)
  if(range.start===null){
   const codes=attemptTable(n),bytes=new Uint8Array(core.memory.buffer,codes,n)
   for(let i=0;i<n;i++){
    const k=trip[i].op
    bytes[i]=k==='drop'||k==='back'?2:k==='arrive'||k==='block'?0:1
   }
   range.start=core.wayz_attempt(codes,n)
  }
  const start=range.start,begin=start?trip[start-1].t:at.t
  const kind=at.op==='arrive'?3:at.op==='block'?2:1
  const end=kind!==1||at.op==='wait'?at.t:t
  const active=end-begin-story.stood(at.who,begin,end)
  result.drive=core.wayz_progress(kind,active,t-at.t,size,Number(!!start))
  result.state=kind===3&&t-at.t>=1.1?'arrived':kind===2?'blocked':'driving'
  if(kind===1)result.waits=at.op==='wait'
  if(result.state==='arrived')result.since=t-at.t-1.1
  return result
 }
 function halted(times,t){
  const last=seek(times,t,1)
  return last?core.wayz_halt(t-times[last-1]):0
 }
 const view=core.blood_alloc(14*8,16)
 log.transforms=0
 function camera(c,v,b,operation,factor,jump){
  const data=new Float64Array(core.memory.buffer,view,14),old=c.k
  data.set([c.x,c.y,c.k,v.x,v.y,v.w,v.h,b.x,b.y,b.w,b.h])
  if(!core.wayz_camera(view,14,operation,factor,jump))throw Error('Invalid camera')
  c.x=data[0];c.y=data[1];c.k=data[2]
  log.transforms++
  if(!operation)return Math.hypot(data[11],data[12])*old+Math.abs(data[13])*900
 }
 let planPos=0,planCapacity=0
 log.plans=0
 function schedule(g,minutes,{lanes=0,from=()=>0}={}){
  const ids=Array.from(g.places.keys()),n=ids.length,index=new Map(ids.map((id,i)=>[id,i+1]))
  if(n>N)throw Error('Too many waypoints')
  let width=0
  for(const p of g.places.values())width=Math.max(width,p.needs.length)
  const size=n*4*8+n*width*4+(2*n+2)*4
  if(!planPos||planCapacity<size){
   if(planPos)core.blood_free(planPos,planCapacity)
   planCapacity=Math.max(size,2*planCapacity)
   planPos=core.blood_alloc(planCapacity,16)
  }
  const table=planPos,deps=table+n*4*8,out=deps+n*width*4
  const times=new Float64Array(core.memory.buffer,table,n*4),needs=new Int32Array(core.memory.buffer,deps,n*width)
  needs.fill(0)
  for(let i=0;i<n;i++){
   const p=g.places.get(ids[i])
   times[i*4]=minutes(p);times[i*4+1]=from(ids[i])
   p.needs.forEach((dep,k)=>needs[i*width+k]=index.get(dep))
  }
  if(!core.wayz_schedule(table,n*4,deps,n*width,out,2*n+2,lanes))throw Error('Scheduling needs an acyclic graph')
  const r=new Int32Array(core.memory.buffer,out,2*n+2),t=new Float64Array(core.memory.buffer,table,n*4)
  const order=[],chain=new Set()
  let total=0
  for(let i=0;i<n;i++){
   if(!r[i*2])continue
   order[r[i*2]-1]=[ids[i],{s:t[i*4+2],e:t[i*4+3]}]
   if(r[i*2+1])chain.add(ids[i])
   total=Math.max(total,t[i*4+3])
  }
  log.plans++
  return {times:new Map(order),total,chain:new Set(order.map(a=>a[0]).reverse().filter(id=>chain.has(id))),wide:r[2*n]}
 }


 // Host binding for Love scene commands. Only Canvas2D handles, source
 // identities, text measurement and presentation stay on this side.
 const draw=(()=>{
  const palette=[
   null,'#fff','#17a34a','#e5484d','#215ed1','#91a3ba',
   'rgba(30,42,86,.22)','#0d7a36','#a11f27','#3ecb80','#5b6aa0',
   '#26345f','#ffb703','#aaf4d7','#f3f6fc','#0b6b31','#1d2a55',
   '#152434','rgba(255,255,255,.94)','#182430','rgba(92,108,160,.5)',
   '#8794ba','#516274','#f3f6fd','#ffffff','#93a3b5','#c3cce2',
   'rgba(112,224,160,.45)','rgba(96,220,150,.8)','#39dffe','white','#c2e4c4','#d1d9e8','#a5d2f3','#eef2f9','#f8fafe',
   '#ff6f61','#ffc53d','#4cbcff','#b794ff','#ff8fcf','#ff9d4d','#8ea2ff','#e6e0c8',
   '#17153a','rgba(110,240,165,.75)','#ff5a5f','#ffd0d0','#5cf09b',
   '#2fce78','#c8f7da','#d5ffe5','#0c3a22','#ffe066','#a9f5c8','#eceeff',
   'rgba(23,21,58,.92)','rgba(160,168,255,.13)','#a5abe0','rgba(255,255,255,.75)',
   'rgba(24,8,16,.42)','#a98261','#eccf98','rgba(178,226,140,.55)','#c4e39b','#cf5541','#79b53b',
   '#8a5230','#743f2c','#5d312b','#47262c','#341d2b','#251627',
   'rgba(255,220,180,.13)','rgba(20,8,16,.13)','#7b4733',
   '#e39a83','#d3eab0','#f3dbab','#8fc749','#fff6cf','#fffaf0','#2c1520','#8a6100','#7d1156','#0f6a85','#232577','#47250f','#5b34a3',
   '#1b2247','#262350','#8f95d6','#454182','#dbe1f0',
   '#7683ad','#2f9be0','#4a63e8','#9340e0','#e62e8b','#3d7bff',
   '#f08c00','rgb(255,184,40)','rgb(252,175,32)','rgb(249,166,23)','rgb(246,157,15)','rgb(243,147,7)','rgb(240,138,2)','rgb(238,127,10)','rgb(237,116,18)','rgb(235,104,27)','rgb(234,93,35)','rgb(232,82,43)','rgb(231,71,52)','rgb(229,60,60)',
   'rgba(125,16,32,.55)','#ff2d2d','#fff0e0','#8a5a00','#e0a100','#ffd24a',
   'rgba(16,20,52,.2)','#b3202b','#f5b90f','rgba(255,255,255,.55)','#2456c9',
   '#ffe9b8','#c3cadf','#a8703a','#7a3ff0','#8b96bd',
   null,null,null,null,null,
   '#ffd166','#ff9fb2','#8ecaff','#c4a7ff','#ffb37a','#7fe0d2','#f3a6e8','#b9d66b',
   '#ffd9a0','rgba(40,120,255,.2)','#2a7bff',
   '#fff3c4','rgba(190,226,130,.17)','rgba(255,214,150,.13)','#fff3a0',
   '#3f9b2f','#9ac43c','#b9b48f','#e5533d'
  ]
  Object.assign(log,{geometry:0,strokes:0,markers:0,labels:0})
  let storage=0,capacity=0,words
  function scratch(count){
   // Grow only to a new high-water mark. Rebind after another module
   // grows linear memory. Offsets and counts below are in f64 units.
   if(count>capacity){
    const old=storage,previous=capacity
    capacity=Math.max(4096,Math.ceil(count/2048)*2048)
    storage=core.blood_alloc(capacity*8,16)
    if(!storage)throw Error('Drawing storage unavailable')
    if(old)core.blood_free(old,previous*8)
    words=null
   }
   if(!words||words.buffer!==core.memory.buffer)words=new Float64Array(core.memory.buffer,storage,capacity)
   return words
  }
  function execute(c,data,start,written,roads,places,signs,paths){
   if(!written)throw Error('Invalid Love paint batch')
   let i=start
   const end=start+written-1
   while(i<end){
    const op=data[i++]
    switch(op){
     case 1:c.globalAlpha=data[i++];break
     case 2:c.beginPath();break
     case 3:c.fillStyle=palette[data[i++]];c.fill();break
     case 4:c.strokeStyle=palette[data[i++]];c.lineWidth=data[i++];c.stroke();break
     case 5:c.arc(data[i++],data[i++],data[i++],data[i++],data[i++]);break
     case 6:c.moveTo(data[i++],data[i++]);break
     case 7:c.lineTo(data[i++],data[i++]);break
     case 8:c.ellipse(data[i++],data[i++],data[i++],data[i++],0,0,7);break
     case 9:c.fillRect(data[i++],data[i++],data[i++],data[i++]);break
     case 10:c.roundRect(data[i++],data[i++],data[i++],data[i++],data[i++]);break
     case 11:c.save();break
     case 12:c.restore();break
     case 13:c.translate(data[i++],data[i++]);break
     case 14:c.rotate(data[i++]);break
     case 15:roads[data[i++]].line.trace(c,0,data[i++]);break
     case 16:c.setLineDash(data[i++]?[9,11]:[]);break
     case 17:c.fillStyle=palette[data[i++]];break
     case 18:{
      const id=data[i++]
      signs.push({text:places[id].title,x:data[id*12],y:data[id*12+1],r:data[i++],size:data[i++],weight:data[i++],color:palette[data[i++]],width:data[i++],halo:palette[data[i++]],alpha:data[i++]})
      break
     }
     case 19:c.rect(data[i++],data[i++],data[i++],data[i++]);c.clip();break
     case 20:c.scale(data[i++],data[i++]);break
     case 21:{
      const path=paths[data[i++]]
      c.fillStyle=palette[data[i++]];c.fill(path)
      break
     }
     case 22:{
      const path=paths[data[i++]]
      c.strokeStyle=palette[data[i++]];c.lineWidth=data[i++];c.stroke(path)
      break
     }
     case 23:c.quadraticCurveTo(data[i++],data[i++],data[i++],data[i++]);break
     case 24:c.closePath();break
     case 25:c.ellipse(data[i++],data[i++],data[i++],data[i++],data[i++],0,7);break
     case 26:c.clip();break
     case 27:{
      const id=data[i++]
      say(c,places[id].title,data[i++],data[i++],{size:data[i++],weight:data[i++],color:palette[82],width:data[i++],most:3})
      break
     }
     case 28:signs[signs.length-1].up=Boolean(data[i++]);break
     case 29:c.strokeStyle='rgba(92,240,155,'+data[i++]+')';c.lineWidth=3;c.stroke();break
     case 30:c.setLineDash([3,11]);break
     case 31:{
      const minute=data[i++]
      say(c,minute?minute+' min':'leave',data[i++],data[i++],{size:data[i++],color:palette[58],weight:500})
      break
     }
     case 32:say(c,places,data[i++],data[i++],{size:data[i++],weight:data[i++],color:palette[1]});break
     case 33:c.lineCap='round';break
     case 34:{
      const text='P1234'[data[i++]],x=data[i++],y=data[i++],size=data[i++]
      c.font='700 '+size+'px '+FACE;c.textAlign='center';c.textBaseline='middle';c.direction='ltr'
      c.fillStyle=palette[1];c.fillText(text,x,y)
      break
     }
     case 35:roads.trace(c,data[i++],data[i++]);break
     case 36:c.lineCap='butt';break
     case 37:c.lineCap=c.lineJoin='round';break
     case 38:c.clip(paths[data[i++]]);break
     case 39:c.transform(data[i++],data[i++],data[i++],data[i++],data[i++],data[i++]);break
     case 40:{
      const text=badgeLetters[data[i++]],x=data[i++],y=data[i++],size=data[i++]
      c.font='700 '+size+'px '+FACE;c.textAlign='center';c.textBaseline='middle';c.direction='ltr'
      c.fillStyle=palette[data[i++]];c.fillText(text,x,y);break
     }
     case 41:c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';c.direction='ltr';break
     case 42:{
      const text=data[i++]?'?':'z',x=data[i++],y=data[i++],size=data[i++],width=data[i++],color=palette[data[i++]]
      c.font='800 '+size+'px '+FACE
      if(width){c.strokeStyle=palette[1];c.lineWidth=width;c.strokeText(text,x,y)}
      c.fillStyle=color;c.fillText(text,x,y);break
     }
     case 43:paths[data[i++]](c);break
     case 44:{
      const area=places.areas[data[i++]],l=data[i++],r=data[i++],t=data[i++],b=data[i++],alpha=data[i++]
      const at=globalThis.labelViews?labelViews.heading(places,l,r,t,b):
        (!places.story.board||places.cam.k>=.34?[(l+r)/2,t-2]:null)
      if(at)signs.push([area.title,...at,alpha,roads.has(area.id),l,r])
      break
     }
     case 45:{
      const title=places.areas[data[i++]].title
      say(c,title,data[i++],data[i++],{size:data[i++],weight:700,color:palette[44]});break
     }
     case 46:signs.push([places.areas[data[i++]].title,data[i++],data[i++],data[i++]]);break
     case 47:{
      const item=places[data[i++]]
      say(c,item.text,item.lx??item.x,item.ly,{size:item.size,weight:item.weight,color:item.color,width:item.width,halo:item.halo})
      break
     }
     case 48:c.strokeStyle=places[data[i++]].color;c.lineWidth=data[i++];c.stroke();break
     default:throw Error('Unknown Love paint command '+op)
    }
   }
  }
  // The trace arena remains valid while Canvas replays a paint batch.
  // Lines retain their own measured samples; repeat probes only change k.
  let arena=0,room=0,buffer,loaded=null
  function reserve(n){
   if(room<n){
    const old=arena,last=room,size=Math.max(4096,n)
    const ptr=core.blood_alloc(size*8,16)
    if(!ptr)throw Error('Route storage unavailable')
    room=size;arena=ptr;loaded=null
    if(old)core.blood_free(old,last*8)
    buffer=null
   }
   if(!buffer||buffer.buffer!==core.memory.buffer)buffer=new Float64Array(core.memory.buffer,arena,room)
  }
  function mapRoute(line,n,points){
   const data=buffer.slice(0,n*3)
   loaded=line
   line._samples=data
   line.length=data[n*3-1]||1
   line.at=new Array(n)
   line.p=points||new Array(n)
   for(let j=0;j<n;j++){
    if(!points)line.p[j]=[data[3*j],data[3*j+1]]
    line.at[j]=data[3*j+2]
   }
   return line
  }
  function measure(line,points){
   const n=Math.max(2,points.length)
   reserve(3*n+10)
   if(points.length<2)points=[points[0]||[0,0],points[0]||[0,0]]
   for(let i=0;i<n;i++){buffer[i*3]=points[i][0];buffer[i*3+1]=points[i][1]}
   if(!core.wayz_measure(arena,3*n))throw Error('Invalid route')
   return mapRoute(line,n,points)
  }
  function sample(line,k,end,single){
   const raw=line._samples,n=raw.length
   reserve(n+10)
   if(loaded!==line){buffer.set(raw);loaded=line}
   if(!core.wayz_path_sample(arena,n,arena+8*n,10,k,end,single))throw Error('Invalid route interval')
   return n
  }
  function point(line,k){
   const j=sample(line,k,0,1)
   return {x:buffer[j],y:buffer[j+1],angle:Math.atan2(buffer[j+3],buffer[j+2])}
  }
  function trace(line,c,start,end){
   if(end<=start)return
   const j=sample(line,start,end,0)
   c.beginPath();c.moveTo(buffer[j],buffer[j+1])
   for(let i=3*buffer[j+8],stop=3*buffer[j+9];i<stop;i+=3)c.lineTo(buffer[i],buffer[i+1])
   c.lineTo(buffer[j+4],buffer[j+5])
  }
  // Cache immutable routes across frames, retaining at most 4096 routes.
  // The world is part of the key: a tunnel and a rail can share endpoints.
  const linesByIndex=[]
  let cursor=0
  function begin(){cursor=0}
  function road(a,b,bulge,world=0){
   const slot=cursor++%4096
   const old=linesByIndex[slot]
   if(old&&old.world===world&&old.ax===a.x&&old.ay===a.y&&old.bx===b.x&&old.by===b.y&&old.bulge===bulge)return old.line
   reserve(115)
   const n=world===0?core.wayz_street(arena,105,a.x,a.y,b.x,b.y,bulge)
    :world===1?core.wayz_tunnel(arena,105,a.x,a.y,b.x,b.y,bulge,keyOf(Math.round(a.x)+'/'+Math.round(b.x)))
    :world===2?core.wayz_track(arena,105,a.x,a.y,b.x,b.y,bulge)
    :core.wayz_stem(arena,105,a.x,b.x,b.y)
   if(!n)throw Error('Invalid route geometry')
   const line=mapRoute(Object.create(Road.prototype),n)
   linesByIndex[slot]={world,ax:a.x,ay:a.y,bx:b.x,by:b.y,bulge,line}
   log.geometry++
   return line
  }
  function keyOf(value){
   let h=2166136261
   for(const c of String(value))h=Math.imul(h^c.charCodeAt(0),16777619)
   return h>>>0
  }
  function shade(S,p){return 36+((S.g.areas.get(p?.in)?.order??6)%8)}
  function strokes(c,S,roads,night,world=0,shadow=false){
   const count=roads.length,at=count*9
   const data=scratch(at+count*112+4)
   for(let i=0;i<count;i++){
    const k=i*9,r=roads[i]
    data[k]=Number(!!r.way);data[k+1]=r.birth;data[k+2]=r.dream||0;data[k+3]=r.drive||0
    data[k+4]=Number(!!r.bad);data[k+5]=Number(!!r.shut)
    if(world===2){data[k+6]=shade(S,r.to);continue}
    if(r.shut){
     const p=r.line.point(world===1?.64:.62)
     data[k+6]=p.x;data[k+7]=p.y;data[k+8]=world===1?keyOf('rock'+p.x):p.angle
    }
   }
   const n=world===2?core.wayz_paint_lines(storage,at,storage+at*8,capacity-at)
    :world===1?core.wayz_nest_roads(storage,at,storage+at*8,capacity-at,Number(shadow))
    :core.wayz_paint_roads(storage,at,storage+at*8,capacity-at,S.cam.k,Number(!!S.story.board),Number(!!night))
   execute(c,data,at,n,roads)
   log.strokes+=count
  }
  function markers(c,S,signs,night,world=0,shadow=false){
   const places=S.places, count=places.length,at=count*12
   if(!count)return
   const data=scratch(at+(world===1?256:96)*count)
   const opacity=world===0&&globalThis.labelViews?.native(S)?labelViews.streets(S.cam.k):1
   for(let i=0;i<count;i++){
    const k=i*12,id=places[i].id,pos=S.at(id),state=S.life(id)
    data[k]=pos.x;data[k+1]=pos.y;data[k+2]=S.birth(id);data[k+3]=S.fade(id)
    data[k+4]=state.state==='driving'?1:state.state==='blocked'?2:state.state==='arrived'?3:0
    data[k+5]=state.since;data[k+6]=state.drive;data[k+7]=state.dream
    data[k+8]=Number(S.ends.has(id));data[k+9]=Number(S.hover===id||S.pick===id)
    data[k+10]=world===2?Number(!pos.flip):opacity
    if(world===1)data[k+11]=keyOf(id)
    if(world===2)data[k+11]=shade(S,places[i])
   }
   const n=world===2?core.wayz_line_stops(storage,at,storage+at*8,capacity-at,S.cam.k)
    :world===1?core.wayz_nest_rooms(storage,at,storage+at*8,capacity-at,S.cam.k,S.now,Number(shadow))
    :core.wayz_markers(storage,at,storage+at*8,capacity-at,S.cam.k,Number(!!S.story.board),Number(!!night))
   execute(c,data,at,n,null,places,signs)
   log.markers+=count
  }
  function settle(c,items,others,paint=false){
   const n=items.length
   if(!n)return []
   const at=12*n,boxes=4*(2*n+others.length)
   const data=scratch(at+boxes+(paint?18*n:0))
   for(let j=0;j<n;j++){
    const i=items[j],k=j*12
    c.font=i.weight+' '+i.size+'px '+FACE
    const {rows,width}=typeof wayzLayout==='function'?wayzLayout(c,i.text,i.width,2,true):(()=>{
     const rows=lines(c,i.text,i.width,2)
     let width=-Infinity
     for(const t of rows)width=Math.max(width,c.measureText(t).width)
     return {rows,width}
    })()
    data[k]=i.x;data[k+1]=i.y;data[k+2]=i.r;data[k+3]=i.size
    data[k+4]=width/2+i.size*.3;data[k+5]=rows.length*i.size*1.18;data[k+6]=i.up?-1:1;data[k+11]=i.alpha
   }
   for(let j=0;j<others.length;j++){
    const k=at+4*(n+j),s=others[j]
    data[k]=s[0];data[k+1]=s[1];data[k+2]=s[2];data[k+3]=s[3]
   }
   if(!core.wayz_settle(storage,at,storage+at*8,boxes))throw Error('Invalid labels')
   log.labels+=n
   const result=items.map((i,j)=>{
    const k=j*12,b=at+4*(n+others.length+j)
    const box=[data[b],data[b+1],data[b+2],data[b+3]]
    return {...i,lx:data[k+7],ly:data[k+8],box,far:data[k+9],side:data[k+10]}
   })
   if(paint){
    const k=at+boxes
    execute(c,data,k,core.wayz_name_pass(storage,at,storage+8*(k-4*n),4*n,storage+8*k,capacity-k),null,result)
   }
   return result
  }
  function town(){
   const paths=Array.from({length:5},()=>new Path2D())
   const data=scratch(40960)
   const n=core.wayz_town(storage,capacity)
   if(!n)throw Error('Invalid Love town')
   let i=0
   while(i<n){
    const code=data[i++],path=paths[Math.trunc(code/10)]
    switch(code%10){
     case 1:path.moveTo(data[i++],data[i++]);break
     case 2:path.lineTo(data[i++],data[i++]);break
     case 3:path.closePath();break
     case 4:path.rect(data[i++],data[i++],data[i++],data[i++]);break
     case 5:path.bezierCurveTo(data[i++],data[i++],data[i++],data[i++],data[i++],data[i++]);break
     default:throw Error('Unknown town command '+code)
    }
   }
   const [streets,lanes,parks,houses,river]=paths
   log.towns=(log.towns||0)+1
   return {streets,lanes,parks,river,houses}
  }
  function tiles(c,T,l,t,r,b,k){
   const paths=[T.streets,T.lanes,T.parks,T.houses,T.river]
   const count=36*(Math.ceil((r-l)/4600)+2)*(Math.ceil((b-t)/3300)+2)
   const data=scratch(count)
   const n=core.wayz_town_tiles(storage,capacity,l,t,r,b,k)
   c.save();c.scale(1,1);c.lineCap='round';c.lineJoin='round'
   execute(c,data,0,n,null,null,null,paths)
   c.restore()
  }
  function ground(c,l,r,b){
   const data=scratch(2300+18*Math.ceil((r-l)/40))
   execute(c,data,0,core.wayz_nest_ground(storage,capacity,l,r,b))
  }
  function grid(c,S,px,l,r,t,b,clock){
   const data=scratch(1280)
   const y=S.cam.world(0,S.view.y+S.view.h-(S.story.board?40:6),S.view)[1]
   execute(c,data,0,core.wayz_time_grid(storage,capacity,S.cam.k,px,l,r,t,b,y,clock??0,Number(clock!=null)))
  }
  function boxes(data,at,items){
   for(let i=0;i<items.length;i++){
    const row=items[i]
    data[at++]=row[0];data[at++]=row[1];data[at++]=row[2];data[at++]=row[3]
   }
   return at
  }
  function carpet(taken,dear,roads,x,y,w,h,s,prev,l,t,r,b){
   const count=taken.length+dear.length+roads.length,at=4+4*count,data=scratch(at+2+3*count)
   data[0]=l;data[1]=t;data[2]=r;data[3]=b
   boxes(data,boxes(data,boxes(data,4,taken),dear),roads)
   if(!core.wayz_carpet(storage,at,storage+8*at,capacity-at,taken.length,dear.length,x,y,w,h,s,Number(!!prev),prev?.[0]||0,prev?.[1]||0))
    throw Error('Invalid carpet layout')
   return [data[at],data[at+1]]
  }
  function plate(c,rooms,x,y,name,own,s,size){
   const at=rooms.length*4,data=scratch(at+32)
   boxes(data,0,rooms)
   c.font='600 '+size+'px '+FACE
   const n=core.wayz_plate(storage,at,storage+8*at,32,x,y,c.measureText(name).width,size,s,own)
   execute(c,data,at+4,n,null,name)
   return [data[at],data[at+1],data[at+2],data[at+3]]
  }

  const gearId=new Map(['park','low','normal','high','full'].map((g,i)=>[g,i]))
  function dial(c,x,y,r,t,{speed=0,gear='normal',dark=false}={}){
   const data=scratch(96)
   execute(c,data,0,core.wayz_dial(storage,96,x,y,r,t,speed,gearId.get(gear)??2,Number(!!dark)))
  }
  function wind(c,x,y,s,t,angle,speed){
   const data=scratch(104)
   execute(c,data,0,core.wayz_speed_lines(storage,104,x,y,s,t,angle,speed))
  }
  function refusal(c,x,y,s){
   const data=scratch(32)
   execute(c,data,0,core.wayz_refusal(storage,32,x,y,s))
  }
  const stageCode=new Map(['','drive','step','block','arrive','wait','back'].map((op,i)=>[op,i]))
  const stageText=['Planned','Driving','Blocked','Reached','Waiting','Reopened']
  function current(S){
   const n=S.places.length
   if(!n)return
   const data=scratch(2*n)
   for(let i=0;i<n;i++){
    const hit=S.story.latest(S.places[i].id,S.t)
    data[i*2]=stageCode.get(hit?.op)||0;data[i*2+1]=hit?.t??0
   }
   const at=core.wayz_route_focus(storage,n*2)-1
   if(at>=0)return {id:S.places[at].id,t:data[2*at+1]}
  }
  function itinerary(S,focus){
   const list=Array.from(S.g.places.values()),n=list.length
   if(!n)return []
   const index=new Map(),keys=[],hits=new Array(n),data=scratch(n*18),at=n*6
   for(let i=0;i<n;i++){
    const p=list[i],key=p.incoming?'@incoming':p.in||'',k=6*i
    if(!index.has(key)){index.set(key,keys.length);keys.push(key)}
    const hit=hits[i]=S.story.latest(p.id,S.t)
    data[k]=p.depth||0;data[k+1]=p.order||0;data[k+2]=index.get(key)
    data[k+3]=Number(!!S.story.arrived(p.id,S.t));data[k+4]=stageCode.get(hit?.op)||0;data[k+5]=Number(p.id===focus)
   }
   if(!core.wayz_itinerary(storage,at,storage+at*8,capacity-at))throw Error('Invalid itinerary')
   const groups=[]
   for(let k=at;k<at+5*n;){
    const m=data[k+2],key=keys[data[6*data[k]+2]],rows=new Array(m)
    groups.push({area:key,count:data[k+3],here:!!data[k+4],rows})
    for(let j=0;j<m;j++,k+=5){
     const i=data[k],status=data[k+1]
     rows[j]={p:list[i],hit:hits[i],done:status===3,status:stageText[status]}
    }
   }
   return groups
  }

  function strip(c,line,start,end,scale,time,width,upgrade){
   if(end<=start||scale<=0)return
   const points=line._samples,at=points.length
   const limit=upgrade?6*at+128:160+66*Math.ceil((end-start)*line.length/(21*scale))
   const data=scratch(at+limit)
   data.set(points)
   const call=upgrade?core.wayz_upgrade:core.wayz_jam
   execute(c,data,at,call(storage,at,storage+at*8,capacity-at,start,end,scale,time,width),line)
  }
  function jam(c,line,start,end,s,t,w=14*s){strip(c,line,start,end,s,t,w,false)}
  function upgrade(c,line,start,end,s,t,w=18){strip(c,line,start,end,s,t,w,true)}
  const badgeLetters=[...'ABCD?0123456789','9+']
  function badgePainter(paths){
   function paint(c,call,x,y,s,t,a,b,d){
    const data=scratch(576)
    execute(c,data,0,call(storage,576,x,y,s,t,a,b,d),null,null,null,paths)
   }
   return {
    signOneWay(c,x,y,s,t,{held=false}={}){paint(c,core.wayz_gate,x,y,s,t,Number(!!held))},
    signQuestion(c,x,y,s,t,{answered=false,options=2,since=9}={}){
     const n=Array.isArray(options)?options.length:+options||2
     const chosen=answered===false||answered==null?-1:answered===true?0:Math.max(0,+answered||0)
     paint(c,core.wayz_question,x,y,s,t,n,chosen,since)
    },
    jamBadge(c,x,y,s,t){paint(c,core.wayz_jam_badge,x,y,s,t)},
    upgradeBadge(c,x,y,s,t,n=1){paint(c,core.wayz_upgrade_badge,x,y,s,t,n)}
   }
  }
  let surface
  function layoutGround(S,anchor,base){
   const k=S.cam.k
   if(surface&&surface.k===k&&surface.anchor===anchor&&surface.base===base)return surface
   const g={beside:true,foot:2,end:1.38,grow:1,...base,...anchor}
   const data=scratch(5)
   if(!core.wayz_ground_sizes(storage,5,k,Number(!!g.beside),g.grow,g.rx,g.ry,g.end,g.pace))throw Error('Invalid ground')
   return surface={k,base,anchor,g,normal:{rx:data[0],ry:data[1]},end:{rx:data[2],ry:data[3]},pace:data[4]}
  }
  function predecessor(data,k,S,d,b,visible){
   const a=S.at(d)
   data[k]=Number(!visible||!!(a&&S.birth(d)>0))
   data[k+1]=S.g.places.get(d)?.depth||0
   data[k+2]=a&&b?a.x-b.x:0
   data[k+3]=a&&b?a.y-b.y:0
  }
  function mainRoad(S,p,roads=p.roads){
   if(roads.length<2)return roads[0]
   const n=4*roads.length,data=scratch(n),b=S.at(p.id)
   for(let i=0;i<roads.length;i++)predecessor(data,i*4,S,roads[i],b,false)
   return roads[core.wayz_main_road(storage,n)-1]
  }
  const noWays=[]
  const definedFlag=x=>x===undefined?0:x?2:1
  let lastList,lastSigns
  function roads(S,make){
   const places=S.places,starts=new Map(S.starts),states=new Array(places.length)
   const learned=S.story.again&&S.t>=S.story.again.s
   let max=0,wordsNeeded=0
   for(const p of places){
    if(p.incoming)continue
    const n=p.roads.length,alt=Math.max(0,(S.g.ways.get(p.id)?.length||0)-1)
    max+=Math.max(1,n)+alt;wordsNeeded+=10+4*n+alt
   }
   const out=[],signs=[]
   lastList=out;lastSigns=signs
   if(!max)return out
   reserve(115)
   let data=scratch(wordsNeeded+10*max),j=0
   for(let i=0;i<places.length;i++){
    const p=places[i]
    if(p.incoming)continue
    const birth=S.birth(p.id)*S.fade(p.id)
    if(birth<=0)continue
    const b=S.at(p.id),links=p.roads,ways=S.g.ways.get(p.id)||noWays,life=states[i]=S.life(p.id)
    if(data.buffer!==core.memory.buffer)data=scratch(wordsNeeded+10*max)
    data[j]=i;data[j+1]=links.length;data[j+2]=ways.length;data[j+3]=birth;data[j+4]=life.drive
    data[j+5]=Number(S.story.trouble===p.id);data[j+6]=Number(life.state==='blocked')
    data[j+7]=definedFlag(life.second);data[j+8]=definedFlag(life.back);data[j+9]=Number(!!starts.get(p.map))
    j+=10
    for(let l=0;l<links.length;l++,j+=4)predecessor(data,j,S,links[l],b,true)
    for(let l=1;l<ways.length;l++)data[j++]=S.birth(ways[l].id)||0
   }
   const length=core.wayz_frame_roads(storage,j,storage+8*j,capacity-j,definedFlag(learned))
   if(!length)throw Error('Invalid route frame')
   for(let k=j;k<j+length-1;k+=10){
    const i=data[k],p=places[i],source=data[k+1],alt=data[k+2],lead=data[k+3]===2?learned:data[k+3]===1
    const life=states[i],from=source?p.roads[source-1]:'',a=from?S.at(from):starts.get(p.map)
    if(!a)continue
    const b=S.at(p.id),ways=S.g.ways.get(p.id)||noWays
    const line=make(a,b,data[k+8])
    if(data.buffer!==core.memory.buffer)data=scratch(wordsNeeded+10*max)
    const r={from,to:p,line,birth:data[k+7],dream:life.dream,drive:data[k+6],life,lead}
    if(alt){r.way=!lead;r.label=ways[alt].title}
    else {
     if(data[k+4])r.bad=data[k+4]===1?undefined:data[k+4]===3
     if(data[k+5])r.shut=data[k+5]===3
     if(data[k+9]&&ways.length)r.label=ways[0].title
    }
    out.push(r)
    if(data[k+9]&&r.birth>=.6)signs.push(r)
   }
   return out
  }
  function signRoads(S,list){
   if(lastList===list)return lastSigns
   return list.filter(r=>!r.way&&r.birth>=.6&&r.from===(mainRoad(S,r.to,r.to.roads.filter(d=>S.at(d)&&S.birth(d)>0))||''))
  }

  function packGround(data,sizes){
   data[0]=sizes.normal.rx;data[1]=sizes.normal.ry;data[2]=sizes.end.rx;data[3]=sizes.end.ry
  }
  function plant(S,list){
   const sizes=frameGround(S),g=sizes.g,scale=sizes.pace,items=S.signs=[],keep=names.keep=[]
   for(const f of app.flyers.values()){
    if(f.plate)keep.push(f.plate)
    if(f.x==null)continue
    const last=f.stood
    f.stood=[f.x,f.y]
    if(!last)continue
    const a=scratch(8)
    if(!core.wayz_marker_anchor(storage,8,f.x,f.y,last[0],last[1],scale,S.cam.k))continue
    keep.push([a[0],a[1],a[2],a[3]])
    if(S.base==='streets'&&globalThis.labelViews?.native(S)&&S.people.some(q=>q.text&&app.flyers.get(q.name)===f))
      (S.titleKeep||=[]).push([a[4],a[5],a[6],a[7]])
   }
   const routes=signRoads(S,list)
   if(!routes.length)return
   const refs=[],facts=[],max=4+32*routes.length
   let data=scratch(max)
   for(const r of routes){
    const id=r.to.id,info=S.sign(id)
    if(!r.to.oneway&&!info.question&&!info.answered&&!info.upgrades)continue
    const pos=S.at(id),state=S.life(id),j=4+12*refs.length
    if(data.buffer!==core.memory.buffer)data=scratch(max)
    data[j]=pos.x;data[j+1]=pos.y;data[j+2]=r.line.length;data[j+3]=Number(S.ends.has(id))
    data[j+4]=Number(!!r.to.oneway);data[j+5]=Number(state.state==='arrived')
    data[j+6]=Number(!!info.question);data[j+7]=Number(!!info.answered)
    data[j+8]=S.t-info.answered?.t;data[j+9]=Number(S.pick===id);data[j+10]=Number(!!info.upgrades)
    refs.push(r);facts.push(info)
   }
   if(!refs.length)return
   packGround(data,sizes)
   const at=4+12*refs.length
   const n=core.wayz_sign_layout(storage+32,at-4,storage+8*at,capacity-at,storage,4,scale,g.wide,g.foot,Number(!!g.beside),Number(S.base==='nest'))
   if(!n)throw Error('Invalid sign layout')
   for(let k=at;k<at+n-1;k+=10){
    const index=data[k],r=refs[index],id=r.to.id,info=facts[index],kind=data[k+1]
    let x=data[k+2],y=data[k+3]
    if(kind===0){
     const p=r.line.point(data[k+4]);x+=p.x;y+=p.y
     items.push({kind:'gate',id,x,y,held:!info.yes,no:!!info.no})
    }else if(kind===1)items.push({kind:'post',id,x,y,asked:info.question||info.answered.question,answer:info.answered})
    else items.push({kind:'star',id,x,y,times:info.upgrades})
    keep.push([x-data[k+5],y-data[k+6],x+data[k+5],y+data[k+7]])
    S.marks.push([x,y-data[k+8],id,data[k+9]])
   }
  }
  function lanes(S,c,list,s){
   const sizes=frameGround(S),stuck=new Set(),nest=Number(S.base==='nest')
   for(const p of S.people)if(p.is==='jams')for(const id of p.on)stuck.add(id)
   S.jams=new Map()
   for(const r of list){
    if(r.way||!r.lead)continue
    const end=r.to.id,reached=r.life.state==='arrived'
    if(reached?!S.sign(end).upgrades:!stuck.has(end))continue
    const data=scratch(11)
    packGround(data,sizes)
    const from=r.from?1+Number(S.ends.has(r.from)):0
    const to=reached&&!end?0:1+Number(S.ends.has(end))
    const op=core.wayz_lane_bounds(storage,4,storage+32,7,from,to,nest,Number(reached),r.line.length,s,sizes.g.wide)
    if(op===1)upgrade(c,r.line,data[4],data[5],data[6],S.now,data[7])
    else if(op===2){
     const at=data[5],p=r.line.point(at),b=r.line.point(data[8]),y=b.y-data[9],k=data[10]
     jam(c,r.line,data[4],at,data[6],S.now,data[7])
     jamBadge(c,b.x,y,k,S.now)
     S.jams.set(end,{...p,road:r.line,k:at})
    }
   }
  }
  function flight(S,f,to){
   const data=scratch(4)
   core.wayz_flight(storage,4,f.x,f.y,to.x,to.y,S.dt)
   f.x=data[0];f.y=data[1]
   if(data[3])S.moving=true
   return data[2]
  }

  function ant(c,d,t,look){
   const data=scratch(160)
   palette[130]=look.ant;palette[131]=look.tiers[d.tier][0];palette[132]=look.load
   execute(c,data,0,core.wayz_ant(storage,160,d.x,d.y,d.angle,d.scale,d.seed,t,Number(!!(d.asleep||d.still)),Number(!!d.load)))
  }
  function light(c,d,t,look){
   const samples=d.road._samples,at=samples.length,data=scratch(at+300)
   palette[130]=look.core;palette[131]=look.tiers[d.tier][0]
   data.set(samples)
   execute(c,data,at,core.wayz_light(storage,at,storage+8*at,300,d.scale,d.k,t,d.seed))
  }
  const moodCode=new Map([['sleeps',1],['waits',2],['needs',3]])
  function mood(c,x,y,s,how,t,look,tier){
   if(how==='jams')return jamBadge(c,x+17*s,y-37*s,.95*s,t)
   const code=moodCode.get(how)
   if(!code)return
   const data=scratch(80)
   palette[133]=look.tiers[tier]?.[1];palette[134]=look.tiers[tier]?.[2]
   execute(c,data,0,core.wayz_mood(storage,80,x,y,s,t,code))
  }
  function guidePainter(ids,body,layers){
   const types=new Map(ids.map((g,i)=>[g.id,i]))
   return (c,id,x,y,s,t,{busy=false,flying=false,angle=0}={})=>{
    const kind=types.get(id)
    if(kind===undefined)return
    const data=scratch(64)
    const n=core.wayz_guide(storage,64,kind,x,y,s,t,Number(!!busy),Number(!!flying),angle)
    body.t=data[0];body.busy=!!busy;body.up=!!flying;body.blink=!!data[2];body.beat=data[1]
    execute(c,data,3,n,null,null,null,layers)
   }
  }
  function districts(c,S,world,night,titles,active){
   const areas=S.areas
   if(!areas.length)return
   let n=0
   for(const area of areas)n+=area.places.length
   const size=world===2?labelSize(S.cam.k,14,23):0
   if(world===2)c.font='700 '+size+'px '+FACE
   const amount=5*n+35*areas.length
   let data=scratch(amount),j=0
   for(const area of areas){
    data[j++]=area.places.length;data[j++]=area.order
    data[j++]=world===2?c.measureText(area.title).width:0
    for(const id of area.places){
     const at=S.at(id),birth=S.birth(id)
     if(data.buffer!==core.memory.buffer)data=scratch(amount)
     data[j++]=at?1:0;data[j++]=at?.x??0;data[j++]=at?.y??0
     data[j++]=birth;data[j++]=at?.from??Infinity
    }
   }
   execute(c,data,j,core.wayz_districts(storage,j,storage+8*j,capacity-j,world,Number(!!night),size),active,S,titles)
  }
  function mapStarts(c,S){
   const data=scratch(29*S.starts.length+1)
   let j=0
   for(const [id,m] of S.starts){
    const end=S.g.maps.find(q=>q.id===id)?.end
    if(!end||S.birth(end)<=0&&S.live===false&&!S.g.places.size)continue
    data[j++]=m.x;data[j++]=m.y
   }
   if(j)execute(c,data,j,core.wayz_map_starts(storage,j,storage+8*j,capacity-j,S.now))
  }
  function anchor(S,l,r,t,b){
   const {cam,view}=S,v=mapMotion.full()?{x:0,y:0,w:S.w}:view
   const [vx,vy]=cam.world(v.x,v.y,view),[wx]=cam.world(v.x+v.w,v.y,view)
   const data=scratch(2)
   if(!core.wayz_district_anchor(storage,2,cam.k,v.w,vx,vy,wx,l,r,t,b))throw Error('Invalid camera anchor')
   return [data[0],data[1]]
  }
  function clearTitle(S,x,y,w,h,l,r,obstacles){
   if(!obstacles?.length)return x
   const {cam,view}=S,v=mapMotion.full()?{x:0,w:S.w}:view
   const vx=cam.world(v.x,0,view)[0],wx=cam.world(v.x+v.w,0,view)[0]
   const data=scratch(obstacles.length*4)
   return core.wayz_clear_title(storage,boxes(data,0,obstacles),x,y,w,h,l,r,vx,wx,cam.k)
  }

  const howCode=new Map(['said','meant','aside','open'].map((h,i)=>[h,i]))
  function wordRoots(c,S){
   const {story,cover}=S,items=story.phrases
   if(!items.length)return
   let branches=0
   for(const ph of items)branches+=cover.get(ph.n)?.places?.length||0
   const amount=25*items.length+59*branches
   let data=scratch(amount),k=0
   for(const ph of items){
    const msg=story.messages[ph.msg],region=cover.get(ph.n),targets=region?.places||noWays
    data[k++]=ph.n;data[k++]=ph.a;data[k++]=ph.b;data[k++]=msg.s
    data[k++]=msg.typed;data[k++]=msg.text.length;data[k++]=howCode.get(region?.how)??3
    data[k++]=Number(S.hot.has(ph.n));data[k++]=targets.length
    for(const id of targets){
     const at=S.at(id),amountBorn=at?S.birth(id):0
     if(data.buffer!==core.memory.buffer)data=scratch(amount)
     data[k++]=at?.x||0;data[k++]=at?.y||0;data[k++]=amountBorn
     data[k++]=Number(S.pick===id||S.hover===id)
    }
   }
   execute(c,data,k,core.wayz_word_roots(storage,k,storage+8*k,capacity-k,items.length,S.L.left,S.L.right,S.t,S.now))
  }
  function paintNames(c,items,others){
   names.done=[...others]
   names.items=settle(c,items,[...others,...names.keep],true)
   for(const i of names.items)names.done.push(i.box)
  }
  function restoreNames(c,spots){
   const labels=names.items,n=labels.length
   if(!n||!spots.length)return
   const at=5*n,end=at+3*spots.length,data=scratch(end+n*6)
   for(let j=0;j<n;j++){
    const k=j*5,label=labels[j],b=label.box
    data[k]=b[0];data[k+1]=b[1];data[k+2]=b[2];data[k+3]=b[3];data[k+4]=label.alpha
   }
   for(let j=0;j<spots.length;j++){
    const k=at+3*j,row=spots[j]
    data[k]=row[0];data[k+1]=row[1];data[k+2]=row[2]
   }
   execute(c,data,end,core.wayz_name_restore(storage,at,storage+8*at,end-at,storage+8*end,capacity-end),null,labels)
  }

  return {wordRoots,paintNames,restoreNames,districts,mapStarts,anchor,clearTitle,guidePainter,ant,light,mood,plant,lanes,flight,mainRoad,roads,signRoads,layoutGround,badgePainter,jam,upgrade,current,itinerary,dial,wind,refusal,carpet,plate,measure,point,trace,grid,ground,tiles,town,begin,road,strokes,markers,settle}
 })()

// These adapters translate DOM input to Love and project decisions onto the
// existing accessible UI. No history or pointer state leaves this instance.
const interaction=(()=>{
 const wire=Object.create(null), keys=Object.assign(Object.create(null),{'+':1,'=':1,'-':2,ArrowLeft:3,ArrowRight:4,ArrowUp:5,ArrowDown:6})
 'unknown layer layer_move said drive step wait arrive block back crew state wake told gear ask answer yes no upgrade calm note drop place change area way map void tool reply landmark chapter take message page delegated'.split(' ').forEach((s,i)=>wire[s]=i)
 const memory=core.blood_alloc(192,16), motion=memory, temp=motion+144, answer=temp+16
 let u, columns=0, width=0, activeScale=null
 const operators=new WeakMap()
 Object.assign(log,{gestures:0,records:0,timelines:0})
 function row(){
  if(!u||u.buffer!==core.memory.buffer)u=new Float64Array(core.memory.buffer,motion,20)
  return u
 }
 function gesture(op,flags=0,x=0,y=0,a=0,b=0,c=0,d=0,t=0){
  log.gestures++
  return core.wayz_gesture(motion,18,op,flags,x,y,a,b,c,d,t)
 }
 function tick(dt,flight,reduced,fingers){
  const flags=Number(reduced)|(flight?2:0)|(fingers?4:0)
  return core.wayz_motion(motion,18,flags,dt,flight?(performance.now()-flight.at)/flight.ms:0)
 }
 function record(story,e){
  log.records++
  const o=e.o
  const flags=(e.restored||e.continuation?1:0)|(o.yes===0?2:0)|(e.kind==='landmark'&&e.asset?4:0)|
   (o.part?.[0]>1?8:0)|(story.messages.length?16:0)|(e.by==='you'&&!o.direct?32:0)|
   (o.no?64:0)|(o.who!=null?128:0)|(o.replay?256:0)
  return core.wayz_event(wire[o.op]||0,flags,e.n,story.last,e.t,story.events.at(-1)?.t??NaN)
 }
 function assignments(story){
  let index=operators.get(story)
  if(!index){index=new Map();operators.set(story,index)}
  return index
 }
 function assigned(story,item){
  const index=assignments(story)
  let list=index.get(item.o.id)
  if(!list)index.set(item.o.id,list=[])
  list.push(item)
 }
 function reordered(story){
  if(operators.has(story))for(const list of operators.get(story).values())list.sort((a,b)=>a.t-b.t)
 }
 function driver(story,id,t){
  const item=operators.get(story)?.get(id)?.findLast(r=>r.t<=t)
  const at=story.latest(id,t)
  if(!item)return at?.who||''
  const owner=core.wayz_assignee(at?.n??-Infinity,item.n,wire[item.o.op])
  return (owner===1?at?.who:owner===2?item.o.who:'')||''
 }
 let decisionArea=0,decisionLength=0
 function signs(list,t){
  if(!list?.length||list[0].t>t)return {question:null,answered:null,yes:0,no:'',upgrades:0,upgraded:null}
  const n=list.length
  if(n>decisionLength){
   if(decisionArea)core.blood_free(decisionArea,decisionLength)
   decisionLength=Math.max(n,decisionLength*2,128)
   decisionArea=core.blood_alloc(decisionLength,16)
  }
  const bytes=new Uint8Array(core.memory.buffer,decisionArea,n)
  let count=0
  while(count<n&&list[count].t<=t){bytes[count]=wire[list[count].op]||0;count++}
  core.wayz_decisions(decisionArea,count,answer,7)
  const r=new Uint32Array(core.memory.buffer,answer,7)
  return {question:list[r[0]-1]||null,answered:r[1]?{...list[r[1]-1],question:list[r[2]-1]||null}:null,
   yes:r[3]?list[r[3]-1].t||.01:0,no:r[4]?list[r[4]-1].text||'no':'',upgrades:r[5],upgraded:list[r[6]-1]||null}
 }
 // A scale is immutable once projected. Keep one growable Wasm work area
 // and restore older axes from JS if the user opens another history.
 function scale(times,finish,mode,spread=.45){
  const n=times.length+2,curved=mode==='parabolic'?2:0
  if(n>width){
   if(columns)core.blood_free(columns,width*24)
   width=Math.max(n,2*width,256)
   columns=core.blood_alloc(width*24,16)
  }
  log.timelines++
  const table=new Float64Array(core.memory.buffer,columns,n*3)
  table.set(times,1)
  const count=core.wayz_timescale(columns,n*3,finish,curved,spread)
  const end=table[count-1],total=table[n+count-1],gaps=[]
  for(let i=1;i<=table[2*n];i++){
   const j=table[2*n+i],a=table[j-1],b=table[j]
   gaps.push({a,b,d:b-a})
  }
  const saved=activeScale=table.slice(0,n*2)
  function restore(){
   if(saved!==activeScale){new Float64Array(core.memory.buffer,columns,n*2).set(saved);activeScale=saved}
  }
  function convert(t,flag){
   restore()
   return core.wayz_project_time(columns,n*3,count,curved|flag,t)
  }
  const axis={end,total,gaps,project:t=>convert(t,0),time:x=>convert(x,1)}
  axes.set(axis,{size:n*3,count,curved,restore})
  return axis
 }
 function windowAt(axis,anchor,fraction,width){
  core.wayz_time_window(temp,2,axis.project(anchor),fraction,width,axis.total)
  const s=row()
  return [axis.time(s[18]),axis.time(s[19])]
 }
 function advance(t,axis,v,loop,skip){
  const gap=skip&&axis.gaps.find(g=>g.a+.75<t&&t<g.b-.75)
  return core.wayz_replay(temp,1,(loop?1:0)|(skip?2:0),t,v.a,v.b,axis.end,gap?.a||0,gap?.b||0)
 }
 function wheel(ev,scrollable,width,v){
  const flags=(ev.target.lane&&scrollable?1:0)|(ev.shiftKey?2:0)|(ev.ctrlKey?4:0)|(ev.metaKey?8:0)
  return core.wayz_time_wheel(temp,1,flags,ev.deltaX,ev.deltaY,width,v.left,v.span)
 }
 // Build a single numeric index per live drive. We invalidate when new rows
 // arrive. Remaining strings and DOM-facing objects stay in the journal.
 const cue=core.blood_alloc(24,16),codesByName=new WeakMap()
 const labels={caption:'Codex · Live',status:'Live status',task:'Active task',title:'Live tool',action:'Recent activity',desktop:'Codex · On screen',codex:'Codex CLI · Live',claude:'Claude Code · Live',stream:'Harness · Live'}
 let block=0,capacity=0,current=null
 function reset(story){
  removedByStory.delete(story)
  codesByName.delete(story)
  if(current?.story===story)current=null
 }
 function index(story){
  if(current?.story===story)return current
  let data=codesByName.get(story)
  if(!data){
   const ids=[...story.trips.keys()],trips=[...story.trips.values()],rows=[],by=new Map()
   function lookup(name){
    let agent=by.get(name)
    if(!agent){agent={id:by.size,notes:[],name};by.set(name,agent)}
    return agent
   }
   for(const name of story.crew)lookup(name)
   for(const name of story.states.keys())lookup(name)
   for(const name of story.gears.keys())lookup(name)
   for(const r of story.notes)lookup(r.who).notes.push(r)
   for(const trip of trips){
    rows.push(trip.length)
    for(const r of trip)rows.push(r.t,lookup(r.who).id,wire[r.op]||0,r.text?1:0)
   }
   const end=rows.length,start=end+7*by.size
   rows.length=start
   for(const t of story.halts)rows.push(t)
   const statuses=rows.length
   for(const agent of by.values()){
    agent.pos=end+agent.id*7;agent.state=rows.length
    for(const r of story.states.get(agent.name)||[])rows.push(r.t,r.is==='works'?1:r.is==='gone'?2:0)
    agent.gear=rows.length
    for(const r of story.gears.get(agent.name)||[])rows.push(r.t,0)
    agent.note=rows.length
    for(const r of agent.notes)rows.push(r.t,(r.kind?1:0)|(r.text?2:0))
    agent.end=rows.length
   }
   data={story,ids,trips,by,end,start,statuses,array:new Float64Array(rows)}
   codesByName.set(story,data)
  }
  if(!block||capacity<data.array.length){
   if(block)core.blood_free(block,capacity*8)
   capacity=Math.max(capacity*2,256,data.array.length)
   block=core.blood_alloc(capacity*8,16)
  }
  new Float64Array(core.memory.buffer,block,data.array.length).set(data.array)
  data.t=NaN
  return current=data
 }
 function positions(data,t){
  if(data.t===t)return
  if(!core.wayz_crew(block,data.end,t,block+data.end*8,data.start-data.end))throw Error('Invalid crew history')
  data.t=t
 }
 function stateAt(story,name,t,closed=0){
  const a=index(story).by.get(name)
  if(!a||a.state===a.gear)return null
  const i=core.wayz_presence(block+a.state*8,a.gear-a.state,t,closed)
  return i?story.states.get(name)[i-1]:null
 }
 function gear(story,name,t){
  const a=index(story).by.get(name)
  if(!a||a.gear===a.note)return 'high'
  const i=core.wayz_presence(block+a.gear*8,a.note-a.gear,t,0)
  return i&&story.gears.get(name)[i-1].gear||'high'
 }
 function paused(story,name,start,end){
  const data=index(story),a=data.by.get(name)
  return core.wayz_paused(block+(a?a.state*8:0),a?a.gear-a.state:0,block+data.start*8,data.statuses-data.start,start,end)
 }
 function rests(story,name,t){
  const data=index(story),a=data.by.get(name)
  if(!a)return ''
  positions(data,t)
  const id=new Float64Array(core.memory.buffer,block+(a.pos+2)*8,1)[0]
  return id?data.ids[id-1]:''
 }
 function people(story,t,pulse){
  const data=index(story)
  positions(data,t)
  const now=Date.now()/1000
  return story.crew.map((name,i)=>{
   const a=data.by.get(name),live=pulse?.[name],m=stateAt(story,name,t)
   const flags=(pulse?1:0)|(story.ended==null?2:0)|(m&&m.is!=='works'?4:0)|(live?.text?8:0)|
     (live?.work?16:0)|(live?.source==='work'?32:0)|(live?.source==='action'?64:0)|(live?.source==='caption'?128:0)
   core.wayz_caption(block+a.note*8,a.end-a.note,block+a.pos*8,7,now,t,story.t0,live?.t,live?.until??(live?.t+120),live?.work?.since,flags,cue,6)
   const result=new Uint32Array(core.memory.buffer,cue,6),pos=new Float64Array(core.memory.buffer,block+a.pos*8,7)
   let place=data.ids[pos[0]-1]||'',rest=data.ids[pos[2]-1]||''
   const note=a.notes[result[0]-1],action=a.notes[result[1]-1]
   let text=pos[0]?data.trips[pos[0]-1][pos[1]-1].text:'',at=pos[3]
   if(note){text=note.text;at=note.t}
   if(result[3]){text=m.text||text;at=m.t}
   const fresh=!!result[2],kind=result[4],source=live&&fresh&&!result[3]&&kind?live.source||'activity':'',work=result[5]?live.work:null
   let label=''
   if(kind===1)label='Current step'
   else if(kind===2)label='Step · '+live.text
   else if(kind>=3){
    text=live.text;at=live.t-story.t0
    label=kind===4?'Codex · '+Math.floor((now-live.t)/60)+'m ago':labels[source]||'Activity'
   }
   // Access the graph only on note redirects. It may grow the Wasm memory.
   if(action?.target&&story.graph(t).places.has(action.target)&&!story.over(action.target,t))place=action.target
   return {name,place,text,at,fresh,source,label,work,tier:i%3,own:i%6,on:m?.on||[],gear:gear(story,name,t),is:m?.is||(source||story.about?.[name]?.session?'works':''),rests:rest}
  })
 }
 function agent(story,name,t,pulse){
  const g=story.graph(t),p=people(story,t,pulse).find(r=>r.name===name)
  const out={...p,about:story.about?.[name]?.does||'',since:story.mood(name,t)?.t,on:[],next:[],gates:[],held:[],refused:[],got:[],asks:[],stuck:[],
   calm:!!story.calm.get(name),wakes:story.wakes.get(name)?.length||0,notes:story.notes.filter(r=>r.who===name&&r.t<=t&&r.text).slice(-7).reverse()}
  for(const q of g.places.values()){
   const signs=story.signs(q.id,t),ask=signs.question
   if(ask&&(ask.by===name||q.who===name))out.asks.push(q)
   if((driver(story,q.id,t)||q.who)!==name)continue
   const op=wire[story.latest(q.id,t)?.op]||0
   const flags=(signs.no?1:0)|((op===0||op===9)&&q.needs.every(id=>story.over(id,t))?2:0)|(q.oneway&&!signs.yes?4:0)
   const bits=core.wayz_assignment(op,flags)
   if(bits&1)out.on.push(q)
   if(bits&2)out.next.push(q)
   if(bits&4)out.gates.push(q)
   if(bits&8)out.held.push(q)
   if(bits&16)out.got.push(q)
   if(bits&32)out.stuck.push(q)
   if(bits&64)out.refused.push(q)
  }
  return out
 }


 // Reuse a single Love allocation across dispatches. Views are transient and
 // rebuilt after memory growth. DOM objects never cross this boundary.
 let slab=0, words=0, stage, packedCells
 function workspace(size){
  packedCells=null
  if(words<size||!slab){
   if(slab)core.blood_free(slab,words*8)
   words=Math.max(size,2*words,256)
   slab=core.blood_alloc(words*8,16)
   stage=null
  }
  if(!stage||stage.buffer!==core.memory.buffer)stage=new Float64Array(core.memory.buffer,slab,words)
  return stage
 }
 function intern(map,value){
  const i=map.get(value)
  if(i!==undefined)return i
  const j=map.size
  map.set(value,j)
  return j
 }
 function tracks(data,base){
  const stops=new Map(), drivers=new Map(), n=data.length*8, out=workspace(13*data.length)
  for(let i=0;i<data.length;i++){
   const item=data[i],o=item.o,p=i*8
   out[p]=wire[item.kind||o.op]||0
   out[p+1]=item.t
   out[p+2]=intern(stops,o.id||'')
   out[p+3]=intern(drivers,item.commit?'':o.who||item.by||'')
   out[p+4]=(o.part?.[0]>1?1:0)|(item.commit?2:0)|(o.id?4:0)
  }
  if(!core.wayz_tracks(slab,n,slab+n*8,5*stops.size,base))throw Error('Invalid timeline buffer')
  return out
 }
 function under(S,x,y){
  if(!S)return ''
  const [wx,wy]=S.cam.world(x,y,S.view),list=S.marks,places=S.places
  const out=workspace(Math.max(list.length,places.length)*6)
  for(let i=0;i<list.length;i++){
   const m=list[i],k=i*6
   out[k]=m[0];out[k+1]=m[1];out[k+2]=m[3]
  }
  const mark=core.wayz_pick(slab,list.length*6,0,wx,wy,S.cam.k)
  if(mark)return list[mark-1][2]
  for(let i=0;i<places.length;i++){
   const a=S.at(places[i].id),k=i*6
   out[k]=a.x;out[k+1]=a.y;out[k+2]=S.birth(places[i].id)
  }
  const found=core.wayz_pick(slab,places.length*6,S.base==='nest'?2:1,wx,wy,S.cam.k)
  return found?places[found-1].id:''
 }
 function whoUnder(S,x,y){
  if(!S?.hits.length)return null
  const [wx,wy]=S.cam.world(x,y,S.view),list=S.hits,out=workspace(list.length*6)
  for(let i=0;i<list.length;i++){
   const h=list[i],box=h[4],k=i*6
   out[k]=h[0];out[k+1]=h[1];out[k+2]=h[3]
   out[k+5]=box?(box.small?2:1):0
   if(box){out[k+3]=box.w;out[k+4]=box.h}
  }
  const hit=core.wayz_pick(slab,list.length*6,3,wx,wy,S.cam.k)
  if(!hit)return null
  const h=list[hit-1]
  return {name:h[2],run:h[4]?.run||''}
 }
 // Each completed lane owns an immutable hit array until drawLane replaces
 // it. Preserve the last packed lane during pointer movement within a lane.
 function cell(list,x,y){
  if(packedCells!==list){
   const out=workspace(list.length*6)
   for(let i=0;i<list.length;i++){
    const h=list[i],k=i*6
    out[k]=h.a;out[k+1]=h.y;out[k+2]=h.b;out[k+3]=h.h
   }
   packedCells=list
  }
  return list[core.wayz_pick(slab,list.length*6,4,x,y,1)-1]
 }
 function moveCanvas(e,was,fingers,held,cam,app,canvas){
  const other=fingers.size===2?[...fingers].find(([id])=>id!==e.pointerId)[1]:null
  const out=workspace(4)
  const mode=core.wayz_canvas_move(slab,4,fingers.size,held.moved,e.clientX,e.clientY,was[0],was[1],other?.[0],other?.[1])
  held.moved=out[0]
  if(mode===2)cam.zoom(out[1],out[2],out[3],app.last.view)
  else if(mode===1){
   cam.x-=out[2]/cam.k;cam.y-=out[3]/cam.k;cam.free=true
   app.goto='';canvas.classList.add('drag')
  }
 }
 const keyCodes=Object.assign(Object.create(null),{' ':1,'1':2,'2':3,'3':4,i:5,Escape:6,'0':7,ArrowLeft:8,ArrowRight:9,Home:10,End:11,'/':12,'+':16,'=':16,'-':17,f:18,F:18})
 function shortcut(e,flags,timeline){
  return core.wayz_shortcut(keyCodes[e.key]||0,flags|(e.metaKey?4:0)|(e.ctrlKey?8:0)|(e.shiftKey?128:0),timeline)
 }
 function neighbor(list,t,chosen,dir){
  const out=workspace(list.length*2)
  for(let i=0;i<list.length;i++){
   out[i*2]=list[i].t;out[i*2+1]=list[i].i
  }
  return list[core.wayz_neighbor(slab,list.length*2,t,chosen?.t,chosen?.i,dir)-1]
 }

 const axes=new WeakMap()
 const laneIds=Object.create(null)
 'none layer drive step wait arrive block tool reply landmark chapter change request decision state plan agent'.split(' ').forEach((k,i)=>laneIds[k]=i)
 // Commands from drive/draw3_timeline.blood. Canvas, theme colors, glyph
 // paths, measured text and references to the actual event objects stay here.
 const tapeAlpha=['','36','55','9d','ef','cd','89','90','b5','19']
 let layerPath
 function paintTape(c,data,i,count,rect,palette,line,shade,r,clusters,traces,color,Path){
  if(!count)throw Error('Invalid Love timeline paint stream')
  const end=i+count-1,colors=[null,palette.grid,palette.ink,palette.bg,null,palette.soft,palette.key]
  const mark=id=>id<clusters.length?clusters[id]:traces[id-clusters.length]
  function ink(id){
   if(id===8)return color(r)
   if(id>=10)return shade[r.spans[id-10].kind]
   if(id<0){
    const idx=-1-id,s=shade[mark(idx).e.kind]
    return idx<clusters.length?s||color(r):s
   }
   return colors[id]
  }
  while(i<end)switch(data[i++]){
   case 1:line(c,data[i++],data[i++],data[i++],data[i++],palette.grid);break
   case 2:c.save();c.beginPath();c.rect(data[i++],data[i++],data[i++],data[i++]);c.clip();break
   case 3:c.restore();break
   case 4:{
    const x=data[i++],y=data[i++],w=data[i++],h=data[i++],radius=data[i++],style=ink(data[i++]),alpha=data[i++]
    rect(c,x,y,w,h,radius,alpha?style+tapeAlpha[alpha]:style);break
   }
   case 5:c.save();c.translate(data[i++],data[i++]);break
   case 6:c.rotate(data[i++]);break
   case 7:c.beginPath();c.arc(data[i++],data[i++],data[i++],0,Math.PI*2);break
   case 8:c.fillStyle=ink(data[i++]);c.fill();break
   case 9:c.strokeStyle=ink(data[i++]);c.lineWidth=data[i++];c.stroke();break
   case 10:{
    const style=ink(data[i++])
    c.lineWidth=data[i++];c.strokeStyle=style;c.lineJoin='round'
    c.stroke(layerPath||=new Path('M-5 -1 L0 -4 L5 -1 L0 2 Z M-5 2 L0 5 L5 2'));break
   }
   case 11:{
    let title=r.spans[data[i++]].title
    const x=data[i++],y=data[i++],width=data[i++],max=data[i++]
    if(c.measureText(title).width>width){
     title=title.slice(0,max)
     while(title&&c.measureText(title+'…').width>width)title=title.slice(0,-1)
     title+='…'
    }
    c.fillStyle=palette.ink;c.fillText(title,x,y);break
   }
   case 12:c.fillStyle=shade.landmark;c.font='bold 11px sans-serif';c.fillText('★',data[i++],data[i++]);break
   case 13:{
    const a=data[i++],b=data[i++],y=data[i++],h=data[i++],span=r.spans[data[i++]]
    span.row=data[i++];r.hits.push({a,b,y,h,e:span.e,span});break
   }
   case 14:{
    const a=data[i++],b=data[i++],y=data[i++],h=data[i++],{e,points}=mark(data[i++])
    r.hits.push({a,b,y,h,e,points});break
   }
   case 15:c.fillRect(data[i++],data[i++],data[i++],data[i++]);break
   case 16:c.fillStyle=ink(data[i++])+tapeAlpha[data[i++]];break
   case 17:line(c,data[i++],data[i++],data[i++],data[i++],palette.line);break
   case 18:{
    const label=r[data[i++]],x=data[i++],y=data[i++]
    c.fillStyle=palette.soft;c.textAlign=data[i++]?'center':'left';c.fillText(label,x,y);break
   }
   default:throw Error('Invalid timeline paint opcode '+data[i-1])
  }
 }
 function paintLane(c,r,axis,v,width,w,h,ticks,gaps,bookmarks,chosen,palette,shade,color,rect,line,Path){
  const {out,bar,clusters,traces}=lane(r,axis,v,width,w,h)
  const n=r.spans.length,m=clusters.length,k=traces.length,head=4+4*n,at=head+4*m+2*k+ticks.length+2*gaps.length
  // Reuse the lane projection in place. Only copy across high-water growth.
  let size=at+5*(ticks.length+1)+36*m+14*k
  for(let j=0;j<n;j++)if(out[6+4*j]>=0)size+=36
  for(const g of gaps)size+=6+5*(2+Math.ceil(Math.min(w+2*h,g.end-g.x+h)/7))
  let data=out
  if(size>words){
   const copy=out.slice(0,head)
   data=workspace(size);data.set(copy)
  }
  for(let j=0;j<n;j++)data[7+j*4]=laneIds[r.spans[j].kind]||0
  let i=head
  for(const g of clusters){
   data[i++]=g.x;data[i++]=laneIds[g.e.kind]||0;data[i++]=g.points.length
   data[i++]=(g.points.some(e=>bookmarks.has(e.n))?1:0)|(g.points.includes(chosen)?2:0)
  }
  for(const g of traces){data[i++]=g.x;data[i++]=g.points.length}
  for(const t of ticks)data[i++]=t.x
  for(const g of gaps){data[i++]=g.x;data[i++]=g.end}
  const flags=(bar?1:0)|(r.kind==='agent'?2:0)
  const count=core.wayz_timeline_paint(slab,at,slab+8*at,words-at,w,h,flags,n,m,k,ticks.length)
  paintTape(c,data,at,count,rect,palette,line,shade,r,clusters,traces,color,Path)
 }
 function paintOverview(c,times,axis,v,w,h,palette,rect){
  const n=times.length,bins=Math.ceil(w/3),at=n+bins
  const data=workspace(at+48+8*bins)
  tapeDensity(times,axis,w,h)
  const count=core.wayz_timeline_overview(slab+8*n,bins,slab+8*at,words-at,w,h,v.left,v.right,axis.total)
  paintTape(c,data,at,count,rect,palette)
 }

 function paintRuler(c,w,h,gaps,ticks,small,caption,stamp,palette,line){
  const n=gaps.length,m=ticks.length,k=small.length,at=n*7+m*2+k
  const data=workspace(at+n*5+m*10+k*5),labels=[]
  let i=0
  for(const g of gaps){
   const body=caption(g.d),short=g.d>=3600?(g.d/3600).toFixed(1)+'h':Math.floor(g.d/60)+'m'
   const full='//  '+body
   labels.push(full,short,'//')
   data[i++]=g.mid;data[i++]=g.end-g.x;data[i++]=g.d
   data[i++]=c.measureText(body).width;data[i++]=c.measureText(short).width
   data[i++]=c.measureText(full).width;data[i++]=c.measureText('//').width
  }
  for(const q of ticks){
   const val=stamp(q);labels.push(val)
   data[i++]=q.x;data[i++]=c.measureText(val).width
  }
  for(const q of small)data[i++]=q.x
  const count=core.wayz_timeline_ruler(slab,at,slab+8*at,words-at,n,m,w,h)
  paintTape(c,data,at,count,null,palette,line,null,labels)
 }

 function lane(r,axis,v,width,w,h){
  const table=axes.get(axis),spans=r.spans,points=r.points
  const off=4+spans.length*4,n=off+2*points.length,out=workspace(n)
  table.restore()
  for(let i=0;i<spans.length;i++){
   const p=4+i*4,s=spans[i]
   out[p]=s.a;out[p+1]=s.b??axis.end
  }
  for(let i=0;i<points.length;i++){
   const p=off+2*i,e=points[i]
   out[p]=e.t;out[p+1]=laneIds[e.kind]||0
  }
  const mode=core.wayz_lane(columns,table.size,table.count,table.curved,slab,n,spans.length,laneIds[r.kind]||0,v.a,v.b,v.left,v.span,width,w,h)
  if(!mode)throw Error('Invalid track viewport')
  const clusters=[],traces=[]
  let group,trace
  for(let i=0;i<points.length;i++){
   const p=off+2*i,e=points[i]
   switch(out[p+1]){
    case 1:clusters.push(group={x:out[p],e,points:[e]});break
    case 2:traces.push(trace={x:out[p],e,points:[e]});break
    case 3:group.points.push(e);break
    case 4:trace.points.push(e);break
    case 5:group.e=e;group.points.push(e);break
   }
  }
  return {out,bands:out[1],bh:out[2],y:out[3],bar:mode===2,clusters,traces}
 }
 function progress(data,axis,v,w,h){
  const table=axes.get(axis),n=(data.length+1)*3,out=workspace(n)
  table.restore()
  for(let i=0;i<data.length;i++){
   const p=3*(i+1),e=data[i]
   out[p]=e.t;out[p+1]=e.scope;out[p+2]=e.done
  }
  const used=core.wayz_track_progress(columns,table.size,table.count,table.curved,slab,n,v.a,v.b,v.left,v.span,w,h)
  return out.subarray(0,3*used)
 }
 function frameGate(app,at,before,home){
  const prev=app.last
  const flags=(prev?1:0)|(app.story.board&&app.pinned?2:0)|(prev?.moving||prev?.gliding?4:0)|
   (home&&prev&&app.story===prev.story?8:0)|(app.playing?16:0)|(app.live?.busy?32:0)|(prev?.hits?.length?64:0)
  const dt=at-before,idle=at-app.touched,news=at-(app.news||-1e9)
  const first=core.wayz_frame_gate(flags,dt,idle,news)
  return first!==3?first:core.wayz_frame_gate(flags|256|(prev?.people?.some(p=>p.is==='works')?128:0),dt,idle,news)
 }
 function frameClock(app,s){
  const paused=app.tracking==='Paused'
  const t=paused&&s.events.length?s.events.at(-1).t-s.t0:s.now()
  const flag=(app.pinned?1:0)|(paused?2:0)|(app.playing?4:0)
  const mode=core.wayz_frame_clock(temp,2,flag,app.t,t),r=row()
  s.end=r[18];app.t=r[19]
  return mode===2
 }
 function jumpTime(t,story){
  const ops=story.ops,out=workspace(ops.length)
  for(let i=0;i<ops.length;i++)out[i]=ops[i].t
  const at=core.wayz_jump(slab,ops.length,t,story.end)
  return {at,earlier:out}
 }
 function transport(cmd,app,story,axis,v,loop,e){
  const flags=(app.playing?1:0)|(app.story?.board&&app.pinned?2:0)|(story?.board?4:0)|
   (story?.ended?8:0)|(story?.routes?16:0)|(app.tracking==='Paused'?32:0)|
   (e?64:0)|(e?.layer?128:0)|(loop?256:0)|(axis?512:0)
  return core.wayz_transport(cmd,flags,app.t,v?.a,v?.b,axis?.end)
 }
 function viewport(a,b,end){
  if(!core.wayz_range(temp,2,1,a,b,end))return null
  const r=row()
  return [r[18],r[19]]
 }
 function narrow(a,b){return core.wayz_range(temp,2,2,a,b,0)}

 const tapeModes=['','tap','brush','pinch','over','scroll','scrub'],dockSizes=['normal','small','large','full','custom']
 function tapeInput(cmd,ev,g,fingers,axis,v,ruler,overview,lanes,x,overX,range,pinned,chosen){
  const multi=fingers.size>1,points=g?.hit?.points,view=g?.v||v
  const flags=(multi?1:0)|(ev.target===overview?2:0)|(ev.shiftKey?4:0)|
   (cmd===2&&g?.kind==='tap'&&lanes.scrollHeight>lanes.clientHeight?8:0)|
   (range?16:0)|(pinned?32:0)|(points?64:0)|(g?.hit?.span?128:0)|(ev.type==='pointercancel'?256:0)
  const out=workspace(21)
  out[0]=ev.clientX;out[1]=ev.clientY;out[2]=x;out[3]=overX;out[4]=axis.total
  if(ev.target===overview||g?.kind==='over')out[5]=overview.clientWidth
  if(multi){
   const [a,b]=fingers.values()
   out[6]=a;out[7]=b
   out[19]=ruler.getBoundingClientRect().left;out[20]=ruler.clientWidth
  }
  out[8]=g?.x;out[9]=g?.y;out[10]=g?.start;out[11]=g?.top;out[12]=g?.offset
  out[13]=view.left;out[14]=view.right;out[15]=g?.span??view.span
  out[16]=g?.u
  if(cmd===3&&points){out[17]=points.length;out[18]=points.indexOf(chosen)}
  const action=core.wayz_tape_input(slab,21,cmd,tapeModes.indexOf(g?.kind),g?.edge==='left'?1:g?.edge==='right'?2:0,flags)
  return [action,out[0],out[1],out[2]]
 }
 function tapeResize(size,mobile,h,value,grip=0){return core.wayz_dock(grip,dockSizes.indexOf(size),+mobile,h,value)}
 function tapeExpand(size,command){return dockSizes[core.wayz_dock(command,dockSizes.indexOf(size),0,0,0)]}
 function tapeDensity(times,axis,w,h){
  const axisInfo=axes.get(axis),m=times.length,bins=Math.ceil(w/3)
  const out=workspace(m+bins)
  out.set(times);axisInfo.restore()
  core.wayz_density(columns,axisInfo.size,axisInfo.count,axisInfo.curved,slab,m,slab+8*m,bins,axis.total,w,h)
  return out.subarray(m,m+bins)
 }

 const stopLabels=['open','driving','waiting','arrived','blocked']
 function stand(s){
  const ids=new Map(),events=s.events,n=events.length,off=3*n,out=workspace(8*n)
  for(let i=0;i<n;i++){
   const o=events[i].o,j=3*i
   out[j]=o.id?intern(ids,o.id):-1
   out[j+1]=wire[o.op]||0
   out[j+2]=(o.rest!=null?1:0)|(o.who?2:0)
  }
  if(!core.wayz_standing(slab,off,slab+off*8,5*ids.size))throw Error('Invalid stop history')
  const entries=new Map()
  for(const [id,i] of ids){
   const p=off+5*i,latest=events[out[p+1]-1],rest=out[p+2],who=out[p+3],on=out[p+4]
   const owner=events[Math.abs(who)-1]
   entries.set(id,{state:stopLabels[out[p]],at:latest.t,rest:rest?events[rest-1].o.rest:false,who:owner?owner.o.who||owner.by:'',on:on?events[on-1].o.on||[]:[]})
  }
  return entries
 }
 function eligible(p,q,sign,age=0,cutoff=0,source=0){
  const who=q?.who||p.who
  const flags=source|(sign.no?1:0)|(who==='you'||who==='user'?2:0)|(p.oneway?4:0)|(sign.yes?8:0)|(q?.rest?64:0)
  return core.wayz_stop_group(q?stopLabels.indexOf(q.state):0,flags,age,cutoff)
 }
 function groupStops(s,m,g,now,told,cutoff){
  const waits=[],quiet=[],lying=told&&new Set(told.flatMap(r=>r.ids))
  for(const p of g.places.values()){
   const q=m.get(p.id),sign=s.signs(p.id,1e12),source=lying?(lying.has(p.id)?48:16):0
   const decision=eligible(p,q,sign,now-(q?q.at:0),cutoff,source)
   if(decision&2)quiet.push(p.id)
   if((decision&1)||((decision&4)&&p.needs.some(d=>m.get(d)?.state!=='arrived'&&!s.signs(d,1e12).no)))waits.push(p.id)
  }
  return {waits,quiet}
 }
 function boxStops(S,b){
  const list=S.places,out=workspace(list.length*3)
  for(let i=0;i<list.length;i++){
   const p=list[i],a=S.at(p.id),k=i*3
   out[k]=a?.x;out[k+1]=a?.y;out[k+2]=+S.g.places.has(p.id)
  }
  const n=core.wayz_stop_box(slab,list.length*3,b.x0,b.y0,b.x1,b.y1),ids=[]
  for(let i=0;i<n;i++)ids.push(list[out[i]].id)
  return ids
 }
 function select(list,ids,toggle=false){
  if(toggle){
   const id=ids[0],idx=list.indexOf(id)
   if(core.wayz_stop_choice(idx,1)===2)list.splice(idx,1);else list.push(id)
  }else{
   const set=new Set(list)
   for(const id of ids)if(core.wayz_stop_choice(set.has(id)?0:-1,0)){list.push(id);set.add(id)}
  }
 }
 function stopFit(fit,cam,now){
  const pts=fit.at,n=4+pts.length*2,out=workspace(n)
  for(let i=0;i<pts.length;i++){out[4+2*i]=pts[i].x;out[5+2*i]=pts[i].y}
  if(!core.wayz_stop_fit(slab,n,cam.k,now,fit.until))return null
  return {x:out[0],y:out[1],w:out[2],h:out[3]}
 }
 function stopRing(x,y,room,k,n){
  const out=workspace(5)
  core.wayz_stop_ring(slab,5,x,y,room.rx,room.ry,k,n)
  return out
 }
 function stopGesture(command,picks,e,app,allow=false){
  const fingers=picks.touch,was=fingers.get(e.pointerId),d=picks.down
  const n=fingers.size,flags=command===1?
   (allow?1:0)|(picks.on?2:0)|(e.shiftKey||e.metaKey?4:0)|(e.pointerType==='mouse'&&e.button?8:0):
   (app.story?.routes?1:0)|(picks.on?2:0)|(was?4:0)|(d?8:0)|(picks.box?16:0)
  const count=command===1&&!was?n+1:n
  const other=command===2&&was&&n===2?[...fingers].find(([id])=>id!==e.pointerId)[1]:null
  const cam=app.last?.cam,out=workspace(5)
  const move=core.wayz_stop_input(slab,5,command,flags,count,cam?.k,e.clientX,e.clientY,was?.[0],was?.[1],other?.[0],other?.[1],d?.x,d?.y)
  if(command===2&&move)e.stopImmediatePropagation()
  if(move===5){
   cam.x-=out[0];cam.y-=out[1]
   cam.zoom(out[2],out[3],out[4],app.last.view)
  }else if(move===6){
   const [x,y]=cam.world(e.clientX,e.clientY,app.last.view)
   picks.box={x0:d.wx,y0:d.wy,x1:x,y1:y}
  }
  return move
 }
 function choice(open,active,selected){
  return core.wayz_stop_input(temp,0,5,(open?1:0)|(active?2:0)|(selected?4:0),0,1,0,0,0,0,0,0,0,0)
 }

 function review(m,a,b){
  const events=m.events,spans=m.intervals,agents=m.agents,n=events.length,k=spans.length,r=agents.length
  const routes=new Map(),names=new Map(),stops=new Map(),people=new Map()
  let actions=0
  for(let i=0;i<r;i++){
   const row=agents[i]
   names.set(row.label,i+1);routes.set(row.id,i+1)
   actions+=row.points.length
  }
  const intervals=17+5*n,items=intervals+5*k,summary=items+3*actions,cycles=summary+6*r+n
  const active=cycles+5*n+10*k,size=active+7*k+1,out=workspace(size)
  for(let i=0;i<n;i++){
   const e=events[i],p=17+5*i
   out[p]=e.t;out[p+1]=wire[e.op]||0;out[p+2]=intern(stops,e.id);out[p+3]=e.cycle?.d??-1
  }
  for(let i=0;i<k;i++){
   const s=spans[i],p=intervals+5*i
   out[p]=s.a;out[p+1]=s.b??b;out[p+2]=s.kind==='drive'?1:s.kind==='wait'||s.kind==='block'?2:3
   out[p+3]=s.who?1+intern(people,s.who):0
   out[p+4]=(s.route?routes.get(s.route):names.get(s.who))||0
  }
  let q=items
  for(let i=0;i<r;i++){
   for(const e of agents[i].points){
    out[q++]=e.t;out[q++]=+(e.kind==='arrive');out[q++]=i
   }
  }
  if(!core.wayz_review(slab,size,n,k,actions,r,a,b))throw Error('Invalid timeline review data')
  const points=[],waits=[],contributors=[],activity=[],timed=[]
  for(let i=0;i<n;i++)if(out[21+5*i])points.push(events[i])
  for(let i=0;i<k;i++){
   const p=intervals+i*5
   if(out[p+2]===2)waits.push({...spans[i],a:out[p],b:out[p+1]})
  }
  for(let i=0;i<r;i++){
   const p=summary+6*i
   if(out[p+5])contributors.push({row:agents[i],driving:out[p],arrivals:out[p+1],events:out[p+2],first:out[p+3]})
  }
  for(let i=0;i<out[14];i++){
   const p=active+3*i
   activity.push({a:out[p],b:out[p+1],count:out[p+2]})
  }
  for(let i=0;i<out[15];i++)timed.push(events[out[cycles+i]])
  return {points,end:m.progress.findLast(p=>p.t<=b)||{scope:0,done:0},longest:{a:out[7],b:out[8],d:out[9]},
    waits,held:out[10],peak:out[11],peakAt:out[12],parallel:out[13],contributors,activity,timed,median:timed.length?out[16]:null,
    arrivals:out[0],reopened:out[1],blocks:out[2],changes:out[3],calls:out[4],files:out[5],distinct:out[6]}
 }

 const removedByStory=new WeakMap()
 function waypointMotion(app,story,t,dt,spots){
  let drops=removedByStory.get(story)
  if(!drops||drops.ops!==story.ops||drops.n!==story.ops.length){
   drops={ops:story.ops,n:story.ops.length,rows:story.ops.filter(q=>q.o.op==='drop')}
   removedByStory.set(story,drops)
  }
  const removed=drops.rows,off=spots.size*8,n=off+removed.length,out=workspace(n)
  let p=0
  for(const [id,to] of spots){
   const at=app.pos.get(id)
   out[p]=at?.x;out[p+1]=at?.y;out[p+2]=at?.from??to.from
   out[p+3]=to.x;out[p+4]=to.y;out[p+5]=to.from
   out[p+6]=at?story.born(id):0;out[p+7]=at?1:0
   p+=8
  }
  for(let i=0;i<removed.length;i++)out[off+i]=removed[i].t
  core.wayz_waypoint_motion(slab,n,spots.size,dt,t)
  p=0
  for(const [id,to] of spots){
   if(!out[p+7])app.pos.set(id,{...to})
   else{
    const at=app.pos.get(id)
    at.x=out[p];at.y=out[p+1];at.flip=to.flip;at.from=to.from==null?undefined:out[p+2]
   }
   p+=8
  }
  const fading=new Map()
  for(let i=0;i<removed.length;i++)if(out[off+i]>0)fading.set(removed[i].o.id,out[off+i])
  return fading
 }
 function viewRect(r){return {x:r[0],y:r[1],w:r[2],h:r[3]}}
 function mapView(flags,width,words,sign,dock){
  const out=workspace(4)
  core.wayz_map_view(slab,4,flags,width,words.right,words.bottom,sign?.bottom,dock)
  return viewRect(out)
 }
 function writePairs(points){
  const out=workspace(4+2*points.length)
  for(let i=0;i<points.length;i++){
   out[4+2*i]=points[i].x;out[5+2*i]=points[i].y
  }
  return out
 }
 function mapBounds(S,pts,empty){
  const style=S.base==='streets'?1:S.base==='nest'?2:3
  const out=writePairs(pts)
  if(!core.wayz_map_bounds(slab,4+pts.length*2,style,(S.story.board?1:0)|(empty?2:0),S.L.left,S.L.right))return null
  return viewRect(out)
 }
 function focus(S,b,whole,pts,mode){
  if(!pts.length)return null
  const out=writePairs(pts)
  return core.wayz_focus(slab,4+pts.length*2,mode,whole,S.view.w,S.view.h,b.x,b.y,b.w,b.h)?viewRect(out):null
 }

 function playback(axis,v,t,rate,dt,loop,skip){
  const table=axes.get(axis)
  table.restore()
  return core.wayz_playback(columns,table.size,table.count,table.curved,temp,1,(loop?1:0)|(skip?2:0),t,rate||0,dt,v.span,v.a,v.b)
 }
 function tapeResizeClock(end,previous,range,pinned){
  return core.wayz_timeline_resize(temp,2,end,previous,range?.[0],range?.[1],range&&pinned?1:0)
 }
 function tapeCursor(axis,v,s,app,t){
  const table=axes.get(axis)
  table.restore()
  const mask=(s.board?1:0)|(s.ended?2:0)|(app.pinned?4:0)|(app.playing?8:0)
  return core.wayz_timeline_cursor(columns,table.size,table.count,table.curved,temp,2,mask,t,s.end,v.left,v.span)
 }
 function tapePanel(name,tabs,size,previous){
  const code=!name?0:name==='review'?1:name==='events'?2:name==='saved'?3:4
  return core.wayz_timeline_panel(code,(tabs?1:0)|(size==='normal'||size==='small'?2:0)|(previous?4:0))
 }
 function tapeEvents(events,solo,hidden,saved=false,bookmarks=null,kind='',query=''){
  const out=workspace(2*events.length)
  for(let i=0;i<events.length;i++){
   const e=events[i]
   out[2*i]=laneIds[e.kind]||0
   out[2*i+1]=(e.rows.some(id=>solo?id===solo:!hidden.has(id))?1:0)|(saved&&bookmarks.has(e.n)?2:0)
  }
  const n=core.wayz_timeline_filter(slab,events.length*2,kind?(laneIds[kind]||0xffffffff):0,+saved),matches=[]
  for(let i=0;i<n;i++){
   const e=events[out[i]]
   if(!query||[e.title,e.who,e.text,e.label,e.id].join(' ').toLocaleLowerCase().includes(query))matches.push(e)
  }
  return matches
 }

 const routeOps=['open','','','','drive','step','wait','arrive','block']
 function routeSnapshot(r,at,count){
  const rows=r.ordered||[],n=rows.length
  if(count===undefined){
   const stamps=workspace(n)
   for(let i=0;i<n;i++)stamps[i]=rows[i].t
   count=core.wayz_seek(slab,n,at)
  }
  if(!count)return {points:[],actors:[],stops:new Map()}
  const keys=new Map(),layers=new Map(),owners=new Map()
  for(let i=0;i<count;i++){
   const e=rows[i]
   intern(keys,e.id);intern(owners,e.actor||r.label)
   if(e.detail)intern(layers,e.detail)
  }
  const head=6*count,people=head+11*keys.size+2*layers.size,order=people+3*owners.size,size=order+5*keys.size
  const data=workspace(size)
  for(let i=0;i<count;i++){
   const e=rows[i],p=i*6
   data[p]=e.t;data[p+1]=wire[e.op]||0;data[p+2]=keys.get(e.id);data[p+3]=owners.get(e.actor||r.label)
   data[p+4]=e.detail?layers.get(e.detail)+1:0;data[p+5]=e.title?1:0
  }
  const used=core.wayz_route_snapshot(slab,size,count,keys.size,layers.size,owners.size)-1
  if(used<0)throw Error('Invalid route snapshot')
  const active=[],ordinal=[],stops=new Map(),points=[]
  for(const [id,i] of keys){
   const p=head+11*i,born=data[p],title=data[p+1],latest=data[p+2],visited=data[p+4]
   if(!born)continue
   const item={id:r.key+'/'+id,born:data[p+8],op:routeOps[data[p+5]],title:title?rows[title-1].title:'Waypoint'}
   if(latest){
    const e=rows[latest-1]
    item.at=e.t;item.text=e.text||'';item.actor=e.actor||r.label;item.since=data[p+3]
    if(visited)item.visited=rows[visited-1].t
   }
   if(data[p+7])item.layers=data[p+7]
   active[i]=item;ordinal[data[p+10]]=i
  }
  for(let i=0;i<used;i++){
   const key=rows[data[head+11*ordinal[i]]-1].id
   stops.set(key,active[ordinal[i]]);points.push(active[data[order+i]])
  }
  const actors=[]
  for(const [name,i] of owners){
   const p=people+3*i
   if(data[p+1])actors[data[p]-1]={name,p:active[data[p+1]-1]}
  }
  return {points,actors:actors.filter(Boolean),stops}
 }
 function routeSample(r,at){
  const rows=r.ordered||[],sample=r.sample
  if(sample&&sample.version===r.version&&(!sample.count||rows[sample.count-1]?.t<=at)&&
    (sample.count===rows.length||rows[sample.count]?.t>at))return sample
  const out=workspace(rows.length)
  for(let i=0;i<rows.length;i++)out[i]=rows[i].t
  const count=core.wayz_seek(slab,rows.length,at)
  return r.sample={...routeSnapshot(r,at,count),count,version:r.version}
 }
 function routeReplay(routes,story){
  const n=routes.length*2+2,out=workspace(n)
  routes.forEach((r,i)=>{
   out[2+2*i]=r.ordered.find(e=>e.op==='drive'||e.op==='step')?.t
   out[3+2*i]=r.ordered.findLast(e=>e.op==='drive'||e.op==='step'||e.op==='arrive')?.t
  })
  core.wayz_route_replay(slab,n,story.t0,story.events.at(-1).t)
  return [out[0],out[1]]
 }
 function routePosition(r,at,dt,S,flyers,playing,reduced,points,actors){
  const n=points.length,offset=4+3*n,size=offset+5*actors.length,out=workspace(size)
  const positions=new Map()
  for(let i=0;i<n;i++){
   const p=points[i]
   positions.set(p,i);out[4+3*i]=wire[p.op]||0;out[5+3*i]=p.at
  }
  for(let i=0;i<actors.length;i++){
   const {name,p}=actors[i],old=flyers.get(r.key+'|'+name),q=offset+5*i
   out[q]=positions.get(p);out[q+1]=p.since;out[q+2]=old?.k;out[q+3]=old?.t
  }
  core.wayz_route_position(slab,size,n,(playing?1:0)|(reduced?2:0),at,dt)
  const done=out[0],current=points[out[3]-1]
  r.progress=out[1];if(out[2])S.moving=true
  for(let i=0;i<n;i++){
   const p=points[i]
   p.k=out[6+i*3];Object.assign(p,r.road.point(p.k))
  }
  for(let i=0;i<actors.length;i++){
   const {name,p}=actors[i],key=r.key+'|'+name,k=out[offset+5*i+4],spot=r.road.point(k)
   flyers.set(key,{k,t:at})
   S.people.push({...spot,name,p,r,is:p.op==='drive'||p.op==='step'?'works':'rest'})
  }
  return {done,current}
 }
 function routeHit(hits,e){
  const out=workspace(6*hits.length)
  for(let i=0;i<hits.length;i++){
   const h=hits[i],p=6*i
   out[p]=h.x;out[p+1]=h.y;out[p+2]=h.agent?28:14;out[p+5]=0
  }
  return hits[core.wayz_pick(slab,hits.length*6,3,e.clientX,e.clientY,2)-1]||null
 }

 const shotReasons=['Planned','Needs you','Blocked','Waiting','Driving','Last active','New landmark','Reached','Ready','Earlier request','Session closed']
 function cameraRank(S,cfg,agent,requests,crew,recent,tiers){
  // Resolve graph lookups outside the Wasm work area. Life/approval queries
  // can allocate their own buffers and grow memory during a cold rebuild.
  const data=new Float64Array(S.places.length*10),rows=[],places=[]
  for(const p of S.places){
   if(!S.g.places.has(p.id))continue
   const id=p.id,life=S.life(id),hit=S.story.latest(id,S.t),who=hit?.who||p.who||'',person=crew.get(who),file=recent.get(id)
   const assigned=Object.hasOwn(cfg.ranks,id)?tiers.indexOf(cfg.ranks[id]):-1
   const j=rows.length*10
   data[j]=(person?.place===id&&person.is!=='gone'?1:0)|(hit?.op==='arrive'?2:0)|(requests.has(id)?4:0)|
     (life.state==='blocked'?8:0)|(life.waits?16:0)|(life.state==='driving'?32:0)|(file!=null?64:0)|
     (person?.is==='gone'?256:0)|(agent&&agent===who?512:0)|(hit?.t!=null?1024:0)|(p.incoming?0:2048)
   data[j+1]=hit?.t??-Infinity;data[j+2]=file??-1;data[j+3]=assigned
   places.push(p);rows.push({id,title:p.title,who,tier:0,reason:"",score:0,at:0,assigned,eligible:false})
  }
  const count=rows.length*10
  const run=()=>{
   const out=workspace(count)
   out.set(data.subarray(0,count))
   core.wayz_camera_rank(slab,count,S.t)
   data.set(out.subarray(0,count))
  }
  run()
  let ready=false
  for(let i=0;i<rows.length;i++){
   if(data[10*i+9]&&places[i].needs.every(id=>S.story.over(id,S.t))){data[10*i]|=128;ready=true}
  }
  if(ready)run()
  for(let i=0;i<rows.length;i++){
   const r=rows[i],j=i*10
   r.tier=data[j+4];r.reason=shotReasons[data[j+5]];r.score=data[j+6];r.at=data[j+7]
   r.eligible=data[j+8]?true:agent?false:agent
  }
  return rows.sort((a,b)=>b.score-a.score||b.at-a.at||a.id.localeCompare(b.id))
 }
 function cameraNext(rows,last,seen,now,pace=1){
  const n=rows.length,out=workspace(5*n)
  for(let i=0;i<n;i++){
   const r=rows[i],p=5*i
   out[p]=r.eligible?1:0;out[p+1]=r.tier;out[p+2]=seen.get(r.id)??(now-20);out[p+3]=r.score;out[p+4]=+(last?.id===r.id)
  }
  return rows[core.wayz_camera_next(slab,n*5,now,pace,last?.since,last?.top??-1)-1]||null
 }
 function cameraLens(view,points,mode){
  const out=writePairs(points)
  if(!core.wayz_camera_lens(slab,4+2*points.length,mode,view.w,view.h))return {x:Infinity,y:Infinity,w:-Infinity,h:-Infinity}
  return viewRect(out)
 }

 function historyScale(from,to,busy,fold){
  if(!fold||!busy.length)return [{t:from,u:0,k:1}]
  const n=busy.length,words=n*16+12,out=workspace(words)
  for(let i=0;i<n;i++){out[2*i]=busy[i][0];out[2*i+1]=busy[i][1]}
  const count=core.wayz_history_scale(slab,words,n,from,to),pieces=[]
  for(let i=0;i<count;i++){
   const k=n*6+i*4,p={t:out[k],u:out[k+1],k:out[k+2]}
   if(out[k+3])p.quiet=out[k+3]
   pieces.push(p)
  }
  return pieces
 }
 function historyRange(V,w,edge,from,end,x,value,zoom=false){
  const flags=(V.curve?1:0)|(zoom?2:0)|(V.pinned?4:0),out=workspace(4)
  core.wayz_history_range(slab,4,flags,w,edge,from,end,V.a,V.k,x,value)
  V.a=out[0];V.k=out[1];V.pinned=!!out[2];V.all=!!out[3];V.dirty=true
 }
 function historyGlide(way,at,w){
  const out=workspace(2)
  const action=core.wayz_history_glide(slab,2,at-way.t,way.a0,way.k0,way.a,way.k,w)
  return [action,out[0],out[1]]
 }
 function historyHit(V,x,y,top,scroll){
  const {spots,rows}=V,n=spots.length,words=n*5+rows.length*2,out=workspace(words)
  for(let i=0;i<n;i++){
   const s=spots[i],p=5*i;out[p]=s.x;out[p+1]=s.y;out[p+2]=s.w;out[p+3]=s.h;out[p+4]=s.low?1:0
  }
  for(let i=0;i<rows.length;i++){
   const p=n*5+2*i;out[p]=rows[i].y;out[p+1]=rows[i].h
  }
  const hit=core.wayz_history_hit(slab,words,n,x,y,top,scroll,+(V.mode==='project'))-1
  return hit<0?null:hit<n?spots[hit].what:{kind:'session',row:rows[hit-n].id}
 }
 function historyInput(V,cmd,flags,w,x,y,z,a,b){
  const out=workspace(8)
  out[0]=x;out[1]=y;out[2]=z;out[3]=a;out[4]=b
  const mode=core.wayz_history_input(slab,8,cmd,flags,V.a,V.k,w)
  return [mode,out[0],out[1],out[2]]
 }

 const extraKeys=Object.assign(Object.create(null),{ArrowUp:19,ArrowDown:20,a:21,A:21,o:22,O:22,n:23,N:23,z:24,Z:24,g:25,G:25,Enter:26})
 const cameraNames=['','auto','overview','north','detail','places','settings','hold','center']
 function navigate(area,e,flags=0,index=-1,count=0){
  const key=keyCodes[e.key]||extraKeys[e.key]||0
  const modifier=(e.ctrlKey||e.metaKey?2:0)|(e.altKey?4:0)|(e.shiftKey?8:0)|(e.repeat?16:0)
  return core.wayz_navigate(area,key,flags|modifier,index,count)
 }
 function cameraAction(app,action,hold,manual){
  const bits=(app.story?.routes?1:0)|(app.last?.story.board?2:0)|(app.pinned?4:0)|
   (app.last?.story.ended?8:0)|(hold?16:0)|(manual?32:0)
  return core.wayz_camera_action(Math.max(0,cameraNames.indexOf(action)),bits)
 }
 function cameraIdle(app,hold,prefs,manual,story,rows,cfg){
  const flags=(hold||prefs.mode==='manual'?1:0)|(app.pinned?0:2)|(story?.ended?4:0)|(!manual?8:0)|
   (prefs.adapt===false?16:0)|(rows[0]?.tier===0?32:0)|(manual?.type==='detail'||app.pick?64:0)
  const t=core.wayz_camera_idle(flags,Number(prefs.idle)||cfg.idle||35)
  return t===-1?Infinity:t
 }
 function crossing(cam,b,width,reduced){
  const out=workspace(4)
  out[0]=b.x;out[1]=b.y;out[2]=b.w;out[3]=b.h
  return core.wayz_camera_crossing(slab,4,(cam.ready?1:0)|(reduced?2:0),cam.x,cam.y,cam.k,width)?viewRect(out):null
 }

 const fields=['version','map','tracking','now','voice','blocks','with','pace','lying','launch','can','ready','waits']
 function delivery(app,d,embedded){
  const flags=(embedded?1:0)|(app.story?.board?2:0)|(app.pinned?4:0)|(app.tracking==='Paused'?8:0)|(d.tracking==='Following'?16:0)|(d.can?.includes('follow')?32:0)
  let bits=0
  for(let i=0;i<fields.length;i++)if((i===2||i===12)?fields[i] in d:d[fields[i]])bits|=1<<i
  workspace(3)
  const count=core.wayz_delivery(slab,20,bits,flags)
  return new Uint8Array(core.memory.buffer,slab,count).slice()
 }
 function ingest(app,d,s,words){
  const n=d.events.length
  workspace(Math.ceil(n/8))
  const ops=new Uint8Array(core.memory.buffer,slab,n)
  for(let i=0;i<n;i++)ops[i]=wire[d.events[i].o.op]||0
  return core.wayz_ingest(slab,n,(app.story===s?1:0)|(words?2:0)|(app.pinned?4:0)|(app.opened?8:0),s.graphs.size)
 }
 function planning(app,d,asked){
  const w=app.waiting,was=app.planning,next=d.planning
  const flags=(JSON.stringify(was)!==JSON.stringify(next)?1:0)|(w?2:0)|
   (was?.[w]===''?4:0)|(next?.[w]?8:0)|(next?.[w]==='done'?16:0)|(asked?32:0)
  return core.wayz_planning(flags)
 }
 function cardAction(app,S){
  return core.wayz_card(4,(app.pick?1:0)|(app.who?2:0)|(app.guide?4:0)|(S.story.board?8:0))
 }
 function cardMove(app,cmd,target,part){
  const flags=(target?1:0)|(app.last?2:0)|(part?4:0)
  const effects=core.wayz_card(cmd,flags)
  app.pick=cmd===1?target:''
  app.who=cmd===2?target:''
  app.guide=cmd===3?target:''
  if(effects&1)app.asked=app.goto=''
  return effects
 }
 function beside(plan,id,me){
  const keys=[],out=workspace(3*plan.size)
  for(const [k,r] of plan){
   const j=3*keys.length
   keys.push(k)
   out[j]=r.s;out[j+1]=r.e;out[j+2]=+(k!==id)
  }
  const n=core.wayz_beside(slab,3*keys.length,me.s,me.e),outKeys=[]
  for(let i=0;i<n;i++)outKeys.push(keys[out[i]])
  return outKeys
 }
 function questions(rows){
  const n=rows.length
  if(n<2)return rows
  const out=workspace(4*n)
  for(let i=0;i<n;i++){
   const q=rows[i]
   out[i*2]=q.kind==='needs'?0:q.kind==='gate'?1:2;out[i*2+1]=q.t
  }
  core.wayz_questions(slab,4*n)
  const ordered=[]
  for(let i=0;i<n;i++)ordered.push(rows[out[2*n+i]])
  return ordered
 }

 // Caller-supplied goal and browser facts enter these reducers. The returned
 // masks authorize writes, route changes, input capture and navigation.
 const stationMemory=core.blood_alloc(48,16)
 new Float64Array(core.memory.buffer,stationMemory,6).fill(0)
 function stationInput(op,flags=0,t=0,d=0){
  return core.wayz_station_input(stationMemory,6,op,flags,t,d)
 }
 function stationNearest(S,x,y){
  const distances=workspace(S.places.length)
  let i=0
  for(const p of S.places){
   const point=S.at(p.id)
   if(!point||!S.g.places.has(p.id))distances[i++]=Infinity
   else{
    const [a,b]=S.cam.screen(point.x,point.y,S.view)
    distances[i++]=Math.hypot(x-a,y-b)
   }
  }
  return S.places[core.wayz_station_nearest(slab,i)-1]
 }
 function stationCenter(S,state,point,reduced,elapsed){
  const v=S.view,out=workspace(6)
  const glide=core.wayz_station_center(slab,6,+reduced,elapsed,state.original.k,state.from[0],state.from[1],point.x,point.y,S.w,S.h,v.x,v.y,v.w,v.h)
  const c=S.cam
  c.k=out[0];c.x=out[1];c.y=out[2]
  const style=state.dialog.style
  style.left=out[3]+'px';style.top=out[4]+'px'
  style.transform='translate(-50%,-50%) scale('+out[5]+')'
  if(glide)S.gliding=true
 }
 function homeCamera(S,world,r){
  const f=S.full
  const facts=(Array.isArray(r)?1:0)|(r?.[0]===S.story.id?2:0)|(r?.[1]===S.story.t0?4:0)|
   (r?.[2]===world?8:0)|(Array.isArray(r)&&r.slice(3,6).every(Number.isFinite)?16:0)|(f?32:0)
  const mode=['free','street','detail'].indexOf(r?.[6])+1
  return core.wayz_home_camera(facts,mode,Number.isFinite(r?.[3])?r[3]:0,Number.isFinite(r?.[4])?r[4]:0,
    Number.isFinite(r?.[5])?r[5]:0,f?.x,f?.y,f?.w,f?.h)
 }
 function layerLayout(stack,S,p,x,y,left,right,top,bottom,viewport){
  const out=workspace(5)
  core.wayz_layer_layout(slab,5,0,0,x,y,left,right,top,bottom,0,viewport)
  stack.style.width=out[0]+'px'
  const driving=S.life(p.id).state==='driving'
  stack.style.maxHeight=out[1]+'px'
  const mask=core.wayz_layer_layout(slab,5,1,+driving,x,y,left,right,top,bottom,stack.offsetHeight,viewport)
  stack.classList.toggle('wl-below',!!(mask&1))
  stack.style.setProperty('--anchor',out[2]+'px')
  stack.style.left=Math.round(out[3])+'px';stack.style.top=Math.round(out[4])+'px'
  stack.classList.toggle('wl-floating',!!(mask&2))
 }


 return {paintLane,paintOverview,paintRuler,lane,progress,homeAction:core.wayz_home_action,homeCamera,stationInput,stationNearest,stationCenter,layerLayout,cardMove,cardAction,beside,questions,delivery,ingest,planning,reconnect:core.wayz_reconnect,navigate,cameraNames,cameraAction,cameraIdle,crossing,manual:core.wayz_manual,historyScale,historyRange,historyGlide,historyHit,historyInput,cameraRank,cameraNext,cameraLens,routeSnapshot,routeSample,routeReplay,routePosition,routeHit,playback,tapeResizeClock,tapeCursor,tapePanel,tapeEvents,waypointMotion,mapView,mapBounds,focus,review,stand,groupStops,boxStops,select,stopFit,stopRing,stopGesture,eligible,choice,tapeInput,tapeResize,tapeExpand,tapeDensity,frameGate,frameClock,frameDt:core.wayz_frame_dt,jumpTime,transport,viewport,narrow,tracks,under,whoUnder,moveCanvas,up:core.wayz_canvas_up,shortcut,neighbor,cell,reset,people,agent,gear,stateAt,paused,rests,row,keys,gesture,tick,record,assigned,reordered,driver,signs,scale,windowAt,advance,wheel,drag:core.wayz_tape_drag}
})()


 const captionSpace=storage()
 function caption(objects,labels,vx,vy,wx,wy,x,low,w,h,size,was){
  const length=(1+objects.length+labels.length)*4
  const offset=captionSpace(8*(length+2))
  const view=new Float64Array(core.memory.buffer,offset,length+2)
  view[0]=vx;view[1]=vy;view[2]=wx;view[3]=wy
  let p=4
  for(const rows of [objects,labels])for(const b of rows){
   view[p++]=b[0];view[p++]=b[1];view[p++]=b[2];view[p++]=b[3]
  }
  if(!core.wayz_balloon(offset,length,objects.length,x,low,w,h,size,was?.[0]??-1,was?.[1]??-1,offset+length*8,2))throw Error('Invalid caption layout')
  return [view[length],view[length+1]]
 }

 return {focusAlert,frameAlert,meters,caption,draw,interaction,log,schedule,routes,wasmBytes:()=>core.memory.buffer.byteLength,camera,axis:core.wayz_axis,place,latest,seek,halted}
})()

;
// Open the local two-engine view using the same host and workspace.
if(typeof window.addEventListener==='function'){
 const key=e=>{
  if(e.code!=='KeyV'||e.altKey||e.metaKey||e.ctrlKey||e.repeat||e.target?.isContentEditable||/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName))return
  e.preventDefault();window.open('/compare','_blank','noopener')
 }
 window.addEventListener('keydown',key)
}

/* A recorded request becomes a story with a clock: words, map, check, a drive in the head, the real drive, and next time.
   Everything is a function of time, so it can be scrubbed. The mapping is real (record_maps.py); the drive is made up, and the page says so. */
'use strict';

const TIERS = [
  { id: 'small', name: 'Small model', cost: 1 },
  { id: 'middle', name: 'Middle model', cost: 12 },
  { id: 'large', name: 'Large model', cost: 40 },
];
const tierOf = size => size >= 4 ? 2 : size >= 3 ? 1 : 0;
const WORK = { 1: 2, 2: 4, 3: 7, 4: 11, 5: 16 };                 // imagined minutes, by size

function numbers(v) {
  const out = [];
  for (const x of Array.isArray(v) ? v : v == null ? [] : [v]) {
    if (typeof x === 'number') out.push(x);
    else for (const m of String(x).matchAll(/(\d+)(?:-(\d+))?/g)) for (let i = +m[1]; i <= +(m[2] || m[1]); i++) out.push(i);
  }
  return out;
}

/* ── the graph after a number of operations ─────────────────────────────── */

function graphAt(ops, count) {
  const g = { title: '', goal: '', maps: [{ id: 'm1', title: '', goal: '' }], areas: new Map(), places: new Map(), ways: new Map(), asides: new Map() };
  for (let i = 0; i < count; i++) {
    const o = ops[i].o;
    if (o.op === 'map') { g.title = g.maps[0].title = o.title; g.goal = g.maps[0].goal = o.goal; }
    else if (o.op === 'newmap') g.maps.push({ id: o.id, title: o.title, goal: o.goal });
    else if (o.op === 'area') g.areas.set(o.id, { id: o.id, title: o.title, order: g.areas.get(o.id)?.order ?? g.areas.size });
    else if (o.op === 'place' || o.op === 'change') {
      if (g.areas.has(o.id) && !g.places.has(o.id)) { Object.assign(g.areas.get(o.id), { title: o.title || g.areas.get(o.id).title }); continue; }
      const old = g.places.get(o.id);
      if (!old && o.op === 'change') continue;
      const p = Object.assign({ id: o.id, title: o.id, do: '', done: '', kind: 'think', size: 2, after: [], said: [], meant: [], map: 'm1', in: '', order: g.places.size }, old);
      for (const k of ['title', 'do', 'done', 'kind', 'size', 'map', 'in', 'who', 'oneway', 'oneway_why', 'opens', 'draft']) if (o[k] != null) p[k] = o[k];
      for (const k of ['said', 'meant']) if (o[k] != null) p[k] = numbers(o[k]);
      if (o.after != null) p.after = [...new Set([].concat(o.after))].filter(d => d !== o.id);
      if (o.op === 'change' && o.after != null) p.follows = '';
      if (typeof o.follows === 'string') p.follows = o.follows;
      p.size = Math.min(5, Math.max(1, +p.size || 2));
      g.places.set(p.id, p);
    } else if (o.op === 'way') {
      if (!g.ways.has(o.for)) g.ways.set(o.for, []);
      g.ways.set(o.for, [...g.ways.get(o.for).filter(w => w.id !== o.id), { id: o.id, title: o.title, why: o.why }]);
    } else if (o.op === 'take') {                                         // the person took another road: it is the first one now
      const w = g.ways.get(o.id)?.find(w => w.id === o.way); if (w) g.ways.set(o.id, [w, ...g.ways.get(o.id).filter(x => x !== w)]);
    } else if (o.op === 'drop') { g.places.delete(o.id); g.ways.delete(o.id); }
    else if (o.op === 'aside') for (const n of numbers(o.at)) g.asides.set(n, o.why || 'asks for nothing');
  }
  g.layers=new Map();
  for(let i=0;i<count;i++){
    const {o,by,n,t}=ops[i];
    if(o.op==='layer')g.layers.set(o.key,{...o,by,n,t,active:true});
    else if(o.op==='layer_move'||o.op==='layer_ack'){
      const r=g.layers.get(o.key);
      if(!r)continue;
      if(o.op==='layer_move')Object.assign(r,{id:o.id,rework:o.rework,ack:'',moved:t,movedAt:n});
      else if(r.id===o.id)r.ack=by;
    }
  }
  const effective=new Map();
  for(const r of g.layers.values()){
    const p=g.places.get(r.id);
    if(!p)continue;
    (p.layers ||= []).push(r);
    if(!r.slot)continue;
    const k=r.id+'/'+r.slot,prev=effective.get(k);
    if(prev&&(r.corrects||['language','format','color','time'].includes(r.slot)))prev.active=false;
    effective.set(k,r);
  }
  LoveDrive.routes(g)
  return g;
}

function reaches(g, from, to, seen = new Set()) {                         // is `from` needed, somewhere down the line, by `to`?
  if (seen.has(to)) return false;
  seen.add(to);
  const p = g.places.get(to);
  return !!p && p.after.some(d => g.places.has(d) && (d === from || reaches(g, from, d, seen)));
}

/* ── driving in the head ────────────────────────────────────────────────── */

function schedule(g, minutes, opts){return LoveDrive.schedule(g,minutes,opts)}
/* ── the story ──────────────────────────────────────────────────────────── */

class Story {
  constructor(rec, { live = false } = {}) {
    this.rec = rec; this.live = live;
    this.ops = []; this.chapters = []; this.messages = []; this.phrases = [];
    this.graphs = new Map();
    const during = rec.name === 'cart';                                    // the chat goes on while the agents are already driving
    let t = .4;
    const chapter = (name, from, to) => this.chapters.push({ name, s: from, e: to });

    rec.messages.forEach((m, i) => {
      if (i && during) return;
      t = this.message(m, i, t, chapter);
    });
    this.mapped = t;
    if (live) { this.end = t; return; }

    if (!during) { chapter('Check', t, t + 2); t += 2; }
    // in the head
    const head = schedule(this.graph(t), p => WORK[p.size]);
    const span = Math.min(6, 2.5 + this.graph(t).places.size * .16);
    this.imagine = { s: t, e: t + span, plan: head };
    chapter('Imagine', t, t + span + 1); t += span + 1;

    // for real (made up)
    const start = this.driveStart = t;
    const pace = this.pace = during ? .56 : rec.name === 'wayz' ? .3 : .42;            // seconds on screen for a minute of work
    const minutes = p => WORK[p.size];
    let late = start;
    if (during) {
      late = start + 2;
      rec.messages.slice(1).forEach((m, i) => { late = this.message(m, i + 1, late, null) + .9; });
    }
    const last = this.graph(1e9), born = new Map(), changed = new Map();
    for (const o of this.ops) if (o.o.op === 'place') born.set(o.o.id, o.t); else if (o.o.op === 'change' && (o.o.after || o.o.title)) changed.set(o.o.id, o.t);
    const from = id => Math.max(0, (Math.max(born.get(id) || 0, changed.get(id) || 0) - start) / pace + .5);
    const trouble = this.trouble = this.pickTrouble(last);
    const plan = schedule(last, p => minutes(p) + (p.id === trouble ? minutes(p) * .9 : 0), { lanes: 6, from });
    this.drives = new Map([...plan.times].map(([id, r]) => {
      const p = last.places.get(id), d = { s: start + r.s * pace, e: start + r.e * pace, tier: tierOf(p.size), tries: 1 };
      if (id === trouble) { d.fail = d.s + (d.e - d.s) * .5; d.tries = 2; }
      return [id, d];
    }));
    this.plan = plan;
    t = Math.max(start + plan.total * pace, late) + 1.6;
    chapter('Drive', start, t);
    this.first = this.bill(last, plan, p => tierOf(p.size));

    // the race that finds a cheaper driver, then the same map again
    this.race = { s: t + .3, e: t + 5.6, place: this.pickRace(last) };
    chapter('Find cheaper', t, t + 6); t += 6;
    const cheap = p => p.id === this.race.place ? 1 : Math.max(0, tierOf(p.size) - 1);
    const quick = p => WORK[p.size] * .62;
    const again = schedule(last, quick, { lanes: 6 });
    this.again = { s: t, plan: again, drives: new Map([...again.times].map(([id, r]) => [id, { s: t + .8 + r.s * pace * .8, e: t + .8 + r.e * pace * .8, tier: cheap(last.places.get(id)), tries: 1 }])) };
    this.second = this.bill(last, again, cheap);
    const over = t + .8 + again.total * pace * .8 + 2.5;
    chapter('Next time', t, over);
    this.end = over;
  }

  message(m, i, t, chapter) {
    const words = m.text.split(/\s+/).length;
    const quick = i && !chapter && !this.live, typed = this.live ? 0 : Math.min(3.2, (quick ? .5 : .9) + words * .035);
    const row = { i, text: m.text, s: t, typed: t + typed, phrases: m.phrases };
    this.messages.push(row);
    for (const p of m.phrases) this.phrases.push({ n: p.n, a: p.a, b: p.b, msg: i });
    if (chapter) chapter(i ? 'More words' : 'Words', t, t + typed);
    t += typed + (this.live ? 0 : .35);
    const real = m.ops.length ? m.ops[m.ops.length - 1][0] : 0;
    const speed = this.live ? 1 : Math.max(1, real / Math.min(quick ? 2.2 : 13, 2.6 + m.ops.length * .34));
    const first = !this.live && m.ops.length ? m.ops[0][0] - .4 : 0;
    row.from = t;
    for (const [at, o] of m.ops) this.ops.push({ t: t + Math.max(0, at - first) / speed, o, msg: i });
    const end = this.ops.length && m.ops.length ? this.ops[this.ops.length - 1].t + (this.live ? 0 : .7) : t;
    row.to = end; row.real = real; row.speed = speed;
    if (chapter) chapter(i ? 'Map again' : 'Map', t, end);
    return end;
  }

  pickTrouble(g) {                                                           // the detour is shown where the model really drew several ways
    const ways = [...g.ways.keys()].filter(id => g.places.has(id));
    if (ways.length) return ways[0];
    return [...g.places.values()].filter(p => p.size >= 2 && p.depth > 0).sort((a, b) => a.depth - b.depth)[0]?.id;
  }
  pickRace(g) { const list = [...g.places.values()].filter(p => p.map === 'm1' && p.id !== g.maps[0].end); return (list.find(p => p.size >= 4) || list.sort((a, b) => b.size - a.size)[0] || g.places.get(g.maps[0].end))?.id; }

  bill(g, plan, tier) {
    let cost = 0, work = 0;
    for (const p of g.places.values()) { cost += WORK[p.size] * TIERS[tier(p)].cost * .0011; work += WORK[p.size]; }
    return { minutes: plan.total, cost, work, wide: plan.wide };
  }

  count(t) { return LoveDrive.seek(this.ops,t); }
  graph(t) {
    const n = this.count(t);
    if (!this.graphs.has(n)) this.graphs.set(n, graphAt(this.ops, n));
    return this.graphs.get(n);
  }
  /* the graph whose layout to use: while a message is being mapped, places already stand where they will stay */
  settled(t) {
    if (this.live) return this.graph(t);
    let msg = -1;
    for (const o of this.ops) if (o.t <= t) msg = o.msg;
    let n = 0;
    for (const o of this.ops) if (o.msg <= msg) n++;
    if (!this.graphs.has(n)) this.graphs.set(n, graphAt(this.ops, n));
    return this.graphs.get(n);
  }
  born(id) {
    this.births ||= new Map();
    if (!this.births.has(id)) { const o = this.ops.find(o => (o.o.op === 'place' || o.o.op === 'area') && o.o.id === id); if (o) this.births.set(id, o.t); }
    return this.births.get(id) ?? Infinity;
  }
  chapter(t) { let c = this.chapters[0]; for (const k of this.chapters) if (t >= k.s) c = k; return c; }

  /* where one place is in its life, at a moment */
  place(id, t) {
    const out = { state: 'mapped', drive: 0, dream: 0, tier: 0, tries: 1 };
    if (this.imagine) {
      const r = this.imagine.plan.times.get(id), k = (this.imagine.e - this.imagine.s) / (this.imagine.plan.total || 1);
      if (r && t >= this.imagine.s) out.dream = clamp((t - this.imagine.s - r.s * k) / Math.max(.15, (r.e - r.s) * k));
      if (t > this.driveStart) out.dream = Math.max(0, out.dream * (1 - (t - this.driveStart) / .8));
    }
    const second = this.again && t >= this.again.s, d = (second ? this.again.drives : this.drives)?.get(id);
    if (d && t >= (second ? this.again.s : this.driveStart)) {
      out.tier = d.tier; out.tries = d.tries;
      if (t >= d.e) { out.state = 'arrived'; out.drive = 1; out.since = t - d.e; }
      else if (t >= d.s) {
        out.state = 'driving';
        if (d.fail && t < d.fail) out.drive = .62 * clamp((t - d.s) / (d.fail - d.s) * 1.25);
        else if (d.fail) { const u = clamp((t - d.fail) / (d.e - d.fail)); out.second = true; out.drive = u < .22 ? .62 * (1 - u / .22) : (u - .22) / .78; out.back = u < .22; }
        else out.drive = clamp((t - d.s) / (d.e - d.s));
        if (d.fail && t >= d.fail - (d.fail - d.s) * .2 && t < d.fail) out.state = 'blocked';
      } else out.state = 'waiting';
    }
    return out;
  }

  /* every phrase of the request, and what became of it */
  cover(t) {
    const g = this.graph(t), out = new Map();
    for (const p of g.places.values()) {
      for (const n of p.meant) if (!out.has(n) || out.get(n).how !== 'said') out.set(n, { how: 'meant', places: [...(out.get(n)?.places || []), p.id] });
      for (const n of p.said) out.set(n, { how: 'said', places: [...(out.get(n)?.places || []), p.id] });
    }
    for(const r of g.layers.values())for(const n of r.refs)out.set(n,{how:'said',places:g.places.has(r.id)?[r.id]:[],layer:r.key});
    for (const n of g.asides.keys()) if (!out.has(n)) out.set(n, { how: 'aside', places: [] });
    return out;
  }

  meters(t) {
    const g = this.graph(t), cover = this.cover(t), here = this.phrases.filter(p => this.messages[p.msg].s <= t);
    let reached = 0, driving = 0;
    for (const id of g.places.keys()) { const s = this.place(id, t); if (s.state === 'arrived') reached++; if (s.state === 'driving' || s.state === 'blocked') driving++; }
    return { phrases: here.length, covered: here.filter(p => cover.has(p.n)).length, places: g.places.size, reached, driving };
  }
}

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = v => 1 - Math.pow(1 - clamp(v), 4);
const mix = (a, b, k) => a + (b - a) * k;
