// The view passes table columns to Love. Only the adapters know the page's object model.
const LoveDrive=(()=>{
 const binary=Uint8Array.from(atob('__MODULE__'),c=>c.charCodeAt(0))
 const core=new WebAssembly.Instance(new WebAssembly.Module(binary),{}).exports
 core.__wasm_call_ctors?.()
 const N=512, base=core.blood_alloc(N*8*4+N*N,16), matrix=base+N*8*4
 const buffer=core.blood_alloc(8*65536+65536,16), codes=buffer+8*65536
 const log={graphs:0,seeks:0,frames:0,waypoints:0,roads:0}
 function routes(g){
  const rows=Array.from(g.places.values()),n=rows.length
  if(n>N)throw Error('This Love pilot supports up to 512 waypoints.')
  const ids=new Map(rows.map((p,i)=>[p.id,i]))
  const maps=new Map(g.maps.map((m,i)=>[m.id,i]))
  const data=new Int32Array(core.memory.buffer,base,n*8),grid=new Uint8Array(core.memory.buffer,matrix,n*n)
  grid.fill(0)
  for(const [i,p] of rows.entries()){
   data.set([p.order,maps.get(p.map)??-1,(g.areas.has(p.in)?1:0)|(p.draft&&!p.in&&!p.after.length?2:0),ids.get(p.follows)??-1,0,0,0,0],i*8)
   for(const dep of p.after)if(ids.has(dep))grid[i*n+ids.get(dep)]=1
  }
  if(!core.wayz_roads(base,n*8,matrix,n*n))throw Error('Love refused a cyclic or malformed graph')
  // An allocation inside the kernel may have grown linear memory.
  const d=new Int32Array(core.memory.buffer,base,n*8),e=new Uint8Array(core.memory.buffer,matrix,n*n)
  log.roads=0
  for(const [i,p] of rows.entries()){
   p.incoming=!!d[8*i+4];p.depth=d[8*i+6]
   p.needs=p.after.filter(id=>ids.has(id)&&(e[i*n+ids.get(id)]&1))
   p.roads=p.needs.filter(id=>e[i*n+ids.get(id)]&2)
   if(d[8*i+5]){p.sequence=true;p.roads=[p.follows]}
   log.roads+=p.roads.length
  }
  for(const m of g.maps)m.end=rows.find((p,i)=>m.id===p.map&&d[8*i+7])?.id
  log.graphs++;log.waypoints=n
 }
 function seek(rows,t,kind=0){
  if(!rows?.length)return 0
  if(rows.length>65536)throw Error('One Love history column exceeds 65,536 rows')
  const data=new Float64Array(core.memory.buffer,buffer,rows.length)
  for(let i=0;i<rows.length;i++)data[i]=kind?rows[i]:rows[i].t
  log.seeks++
  return core.wayz_seek(buffer,rows.length,t)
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
  const bytes=new Uint8Array(core.memory.buffer,codes,n)
  for(let i=0;i<n;i++){
   const k=trip[i].op
   bytes[i]=k==='drop'||k==='back'?2:k==='arrive'||k==='block'?0:1
  }
  const start=core.wayz_attempt(codes,n),begin=start?trip[start-1].t:at.t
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
 const table=core.blood_alloc(N*4*8+N*N*4+(2*N+2)*4,16), deps=table+N*4*8, out=deps+N*N*4
 log.plans=0
 function schedule(g,minutes,{lanes=0,from=()=>0}={}){
  const ids=Array.from(g.places.keys()),n=ids.length,index=new Map(ids.map((id,i)=>[id,i+1]))
  if(n>N)throw Error('Too many waypoints')
  const times=new Float64Array(core.memory.buffer,table,n*4),needs=new Int32Array(core.memory.buffer,deps,n*n)
  needs.fill(0)
  for(let i=0;i<n;i++){
   const p=g.places.get(ids[i])
   times[i*4]=minutes(p);times[i*4+1]=from(ids[i])
   p.needs.forEach((dep,k)=>needs[i*n+k]=index.get(dep))
  }
  if(!core.wayz_schedule(table,n*4,deps,n*n,out,2*n+2,lanes))throw Error('Scheduling needs an acyclic graph')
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

 return {log,schedule,routes,camera,axis:core.wayz_axis,requestAxis:core.wayz_request_axis,place,latest,seek,halted}
})()
