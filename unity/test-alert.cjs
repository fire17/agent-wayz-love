// Deterministic parity oracle for the new Wasm drawing and timeline operations.
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path')
const m=new WebAssembly.Module(fs.readFileSync(path.join(__dirname,'profile-site/drive.wasm'))), c=new WebAssembly.Instance(m,{}).exports
c.__wasm_call_ctors?.()
const p=c.blood_alloc(8192,16),o=c.blood_alloc(1024,16)
const data=new Float64Array(c.memory.buffer,p,1024),out=new Float64Array(c.memory.buffer,o,13)
let seed=81881
const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
function near(a,b){assert.ok(Math.abs(a-b)<1e-8)}
const clamp=(v,l=0,r=1)=>Math.max(l,Math.min(r,v))
let trials=0
for(let n=0;n<1024;n++){
 const size=Math.floor(rng()*70)
 for(let i=0;i<size*5;i++)data[i]=rng()*(i%5===4?1:800)
 assert.equal(c.wayz_alert_focus(p,size*5,o,2,100,300),1)
 const positions=Array.from({length:size},(_,j)=>{
  const [x,y,dx,dy,k]=data.slice(j*5,j*5+5)
  return [x+(dx-x)*k,y+(dy-y)*k]
 })
 near(out[0],size?positions.reduce((sum,v)=>sum+v[0],0)/size:100)
 near(out[1],size?Math.min(...positions.map(v=>v[1])):300)
 const x=200+rng()*420, y=rng()*720,age=rng()*3.2,rows=Math.floor(rng()*4)
 assert.equal(c.wayz_alert_frame(o,13,age,x,y,0,980,rows),1)
 const fall=1-Math.pow(1-clamp(age/.45),4)
 near(out[0],Math.min(fall,clamp((3.2-age)/.35)))
 near(out[1],clamp(x-160,8,648))
 near(out[2],Math.max(118,y-190+94*fall-54-rows*20))
 near(out[3],320);near(out[4],54+rows*20);near(out[5],x);near(out[6],+!!(age>=1.7))
 for(let i=0;i<3;i++){
  const u=(age*.8+i/3)%1
  near(out[7+2*i],18+u*64);near(out[8+2*i],.5*(1-u))
 }
 const states=new Uint8Array(c.memory.buffer,p,2*size),result=[0,0,size,0,0,0,0,0]
 for(let i=0;i<size;i++){
  const st=Math.floor(rng()*5),ref=+(rng()>.3),phrase=Math.floor(rng()*3)
  states[i]=st+8*ref;states[size+i]=phrase
  if(st)result[2+st]++
  result[7]+=ref;result[0]+=+(phrase>0);result[1]+=+(phrase===2)
 }
 assert.equal(c.wayz_meters(p,size,p+size,size,o,8),1)
 assert.deepEqual([...new Uint32Array(c.memory.buffer,o,8)],result)
 trials++
}
assert.equal(c.wayz_alert_focus(p,7,o,2,0,0),0)
assert.equal(c.wayz_meters(p,4097,p,0,o,8),0)
assert.equal(c.wayz_alert_frame(o,13,1,12,80,0,60,1),0)
for(const width of [240,280,320,375,414]){
 for(const x of [-400,35,600]){
  assert.equal(c.wayz_alert_frame(o,13,1,x,200,0,width,3),1)
  assert.ok(out[1]>=8&&out[1]+out[3]<=width-12)
  assert.ok(out[5]>=out[1]+21&&out[5]<=out[1]+out[3]-21)
 }
}
const graph=JSON.parse(fs.readFileSync(path.join(__dirname,'profile-site/source.json')))
for(const [name,row] of Object.entries(graph.table)){
 assert.ok(typeof c[name]==='function'&&graph.units[row.unit]?.name?.startsWith('drive.'))
}
console.log(JSON.stringify({pass:true,trials,viewportChecks:15,invalidInput:3,compilerUnits:graph.units.length,sourceLinks:Object.keys(graph.table).length}))
