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
