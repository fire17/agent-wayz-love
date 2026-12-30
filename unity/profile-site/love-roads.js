// Adapter for reviewed, read-only Rainbow projections. No board write or grade inference.
((root,factory)=>{
 const runtime=factory()
 if(typeof module==='object'&&module.exports)module.exports=runtime
 else root.LoveRoads=runtime
})(globalThis,()=>{
 'use strict'
 const order=row=>Math.min(...row.refs.map(s=>Number(String(s).replace(/^P/i,''))))
 function chapters(model){
  return model.batches.map(g=>({...g,rows:g.items.filter(r=>r.state==='active').sort((a,b)=>order(a)-order(b))})).filter(g=>g.rows.length).sort((a,b)=>order(a.rows[0])-order(b.rows[0]))
 }
 function create(module){
  const wasm=new WebAssembly.Instance(module,{}).exports
  wasm.__wasm_call_ctors?.()
  let groups=0,stops=0,size=0,n=0
  const scratch=wasm.blood_alloc(256,16)
  const table=wasm.blood_alloc(128*4,16)
  const finite=xs=>{if(!xs.every(Number.isFinite))throw Error('Use finite map coordinates.')}
  function space({w,h,bar,dx,singleton=true,anchorX,workHeight,scale}){
   finite([w,h,bar,dx,anchorX,workHeight,scale])
   if(!wasm.rw_space(scratch,6,w,h,bar,dx,+singleton,anchorX,workHeight,scale))throw RangeError('Invalid viewport.')
   const [x,center,y,band,span,half]=new Float64Array(wasm.memory.buffer,scratch,6)
   return {x,center,y,band,span,half,bar}
  }
  const tint=score=>'#'+wasm.rw_tint(Number.isInteger(score)&&score>=0&&score<=5?score:255).toString(16).padStart(6,'0')
  function project(model,{v,w,z=1,ox=0,oy=0,sample=false,selected='',query='',numbers=false}){
   const rows=chapters(model),all=rows.flatMap(b=>b.rows)
   if(!rows.length)return {groups:[],pins:[],hit:()=>null}
   if(rows.length>128||all.length>4096)throw RangeError('This projection supports up to 128 chapters and 4,096 visible requests.')
   const count=rows.length,bytes=8*(count*5+all.length*14)
   if(size<bytes){
    if(groups)wasm.blood_free(groups,size)
    size=bytes;groups=wasm.blood_alloc(size,16)
   }
   stops=groups+8*count*5
   const input=[v.x,v.y,v.band,v.span,w,z,ox,oy]
   finite(input)
   new Float64Array(wasm.memory.buffer,scratch,8).set(input)
   new Uint32Array(wasm.memory.buffer,table,count).set(rows.map(g=>g.rows.length))
   n=wasm.rw_layout(scratch,8,table,count,scratch+64,9,groups,count*5,stops,all.length*14,model.batches.length,+sample,1+all.findIndex(r=>r.id===selected))
   if(n!==all.length)throw RangeError('Invalid Rainbow scene dimensions.')
   const [space,first,y,stack,visible,offset,extra,thick,titleTop]=new Float64Array(wasm.memory.buffer,scratch+64,9)
   const bounds=new Float64Array(wasm.memory.buffer,groups,count*5)
   const scene=rows.map(({id,name,owner},i)=>{
    const [x,y,width,stride,zoom]=bounds.subarray(i*5,i*5+5)
    return {id,name,owner,x,y,width,stride,zoom,pins:[]}
   })
   const data=new Float64Array(wasm.memory.buffer,stops,n*14).slice()
   const pins=all.map((row,i)=>{
    const [x,y,from,to,top,bottom,sx,sy,width,height,radius,caption,zoom,group]=data.subarray(i*14,i*14+14)
    const g=scene[group]
    const match=!query||[row.ask,g.name,g.owner,row.id,...(row.sources||[]).map(t=>t.text),...(row.tactics||[]).map(t=>t.title)].join(' ').toLowerCase().includes(query.toLowerCase())
    const lanes=[top,y,bottom].map((y,j)=>{
     const score=row.scores[j],num=score==null?255:score==='na'?254:score
     const mode=wasm.rw_marker(scratch,3,num,+numbers,+match,radius,z,g.stride,space)
     const [disc,font,offset]=new Float64Array(wasm.memory.buffer,scratch,3)
     const label=mode?{text:score==null?'?':score==='na'?'–':String(score),disc,font,y:y+offset}:null
     return {y,label,ink:match?tint(score):null,fill:match?tint(score):'#dce3ef'}
    })
    const pin={id:row.id,x,y,from,to,sy,sx,width,height,radius,caption:match?caption:0,zoom,group,match,lanes}
    g.pins.push(pin)
    return pin
   })
   // Keep prior scene hit tests correct if the same engine lays out another zoom level.
   function hit(x,y){
    finite([x,y])
    const base=groups
    new Float64Array(wasm.memory.buffer,base,data.length).set(data)
    return pins[wasm.rw_hit(base,data.length,x,y)-1]||null
   }
   return {groups:scene,pins,hit,space,first,y,stacked:!!stack,visible,offset,extra,thick,titleTop}
  }
  return {space,tint,project}
 }
 let active
 async function load(){
  if(!active)active=WebAssembly.compileStreaming(fetch('/lanes.wasm',{cache:'no-store'})).then(create).catch(e=>{active=null;throw e})
  return active
 }
 return {load,create}
})
