'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm')
const fixture=process.argv[3]||'rev5'
if(!/^rev[0-9]+$/.test(fixture))throw Error('Use an available revN file.')
const model=require('./roads/distribution-'+fixture+'.json')
const api=require('./profile-site/love-roads.js').create(new WebAssembly.Module(fs.readFileSync(path.join(__dirname,'profile-site/lanes.wasm'))))
const reference=process.argv[2]
let contrast=false,labels=0,geom,make,oracle,reads=0,points=0,tints=0,picks=0,diff=0
const sizes=[[1440,900],[1024,768],[820,980],[680,730],[430,932],[390,844],[375,812],[320,660],[679,620],[681,733]]
const colors=['#e24b52','#ef8234','#ebba1b','#11a576','#2d79e5','#8650d7','#98a9be','#98a9be']
assert.deepEqual([0,1,2,3,4,5,null,'na'].map(api.tint),colors)
class El {
 constructor(){this.style={};this.dataset={};this.classList={add(){},remove(){},toggle(){},contains(){return false}};this.kids=[]}
 get firstChild(){return this.kids[0]}
 setAttribute(k,v){this[k]=v}
 append(...s){this.kids.push(...s)}
 addEventListener(){}
 replaceChildren(...s){this.kids=s}
 querySelector(){return new El()}
}
const rows=model.batches.map(b=>b.items.length)
assert.deepEqual(rows,[13,4,10])
if(reference){
 // Run the shipping reference in memory with a recording Canvas and neutral DOM nodes.
 // Only the diagnostic getter is added. Neither formula nor source file is changed.
 const read=name=>fs.readFileSync(path.join(reference,name),'utf8')
 const text=read('rainbow-roads.js')
 const geography=read('geography.js')
 const formula=geography.substring(geography.indexOf('function rainbowSpace()'),geography.indexOf('function overRainbow('))
 assert.ok(formula.includes('const band='))
 geom=vm.runInNewContext('(measure,projected,layout)=>{'+formula+';return rainbowSpace()}',{window:{wayzRainbow:{count:()=>3}}})
 const window={},document={querySelector:()=>new El(),createElement:()=>new El()}
 const source=text.replace('return {receive,paint,hide,','return {read:()=>({pins,groups,cache}),receive,paint,hide,')
 assert.notEqual(source,text)
 const line=class{constructor(points){this.points=points}}
 const streets={paintRoads(ctx,roads,thick){ctx.roads=roads;ctx.thick=thick}}
 vm.runInNewContext(source,{window,document,matchMedia:()=>({matches:contrast}),Road:line,Streets:streets,rounded:p=>p,app:{last:null},location:{search:''},console})
 make=window.RainbowRoads.create
 oracle=(params,sample,selected,query)=>{
  const view={current:{...model,guide:{},coverage:{}},sample,chosen:selected,receive(){}}
  const scene=make({create:()=>view,buttonEl:new El(),rainbow:''})
  scene.receive({events:[],last:0})
  const calls=[],mark=[],words=[]
  const ctx=new Proxy({arc(x,y,r){const dest=this.fillStyle==='#fff'?mark:calls;dest.push([x,y,r,this.fillStyle])},fillText(text,x,y){if(this.textBaseline==='middle')words.push([text,x,y,parseFloat(this.font.split(' ')[1])])}},{get(o,k){return k in o?o[k]:()=>{}}})
  scene.paint({...params,query,ctx,scene:new El(),top:new El(),search:new El(),info:new El(),work:{anchor:{x:0,y:0},at:{points:[]}}})
  return {...scene.read(),calls,ctx,words,mark}
 }
}
function near(a,b,eps=1e-9){
 assert.ok(Math.abs(a-b)<=eps,'Different coordinates '+a+' vs '+b)
 diff=Math.max(diff,Math.abs(a-b));reads++
}
let prior,priorHit
const overlaps=[]
function at(pins,x,y){return pins.findLast(q=>x>=q.sx-q.width/2&&x<q.sx+q.width/2&&y>=q.sy-q.height/2&&y<q.sy+q.height/2)?.id}
for(const [w,h] of sizes)for(const sample of [false,true])for(const z of [.57,1,1.2,2,5])for(const numbers of [false,true]){
 contrast=numbers
 const bar=72,dx=w-64,singleton=z!==2,anchorX=17.5,workHeight=470,scale=.81,ox=w*.5+23,oy=h*.5-14
 const v=api.space({w,h,bar,dx,singleton,anchorX,workHeight,scale})
 const selected=z===2?'g1r4':'',query=z===5?'Example 3':''
 const params={w,h,z,v,ox,oy,sample,selected,query,numbers}
 const got=api.project(model,params)
 if(prior)assert.equal(prior.hit(prior.pins[0].sx,prior.pins[0].sy)?.id,priorHit)
 prior=got;priorHit=at(got.pins,got.pins[0].sx,got.pins[0].sy)
 assert.equal(got.pins.length,27)
 assert.equal(got.stacked,w<680&&v.band>=175&&!sample)
 assert.equal(got.hit(-1e6,-1e6),null)
 let js
 if(reference){
  const wanted=geom({w,h,bar,dx},{anchor:{x:anchorX},at:{h:workHeight,k:scale}},singleton?[1]:[1,2])
  Object.keys(v).forEach(k=>near(v[k],wanted[k]))
  js=oracle(params,sample,selected,query)
  for(const k of ['space','first','y','visible','offset','extra'])near(got[k],js.cache[k])
  assert.equal(got.stacked,js.cache.stacked)
  near(got.thick,js.ctx.thick)
  got.groups.forEach((g,i)=>['x','y','stride','width'].forEach(k=>near(g[k],js.groups[i][k])))
  assert.equal(js.calls.length,162)
  const expectedLabels=got.pins.flatMap(p=>p.lanes.map(l=>l.label&&{...l.label,x:p.x,center:l.y})).filter(Boolean)
  assert.equal(js.words.length,expectedLabels.length)
  for(const l of expectedLabels){
   const [text,x,y,font]=js.words.shift()
   assert.equal(text,l.text);near(x,l.x);near(y,l.y);near(font,l.font)
   if(l.disc){
    const [dx,dy,r]=js.mark.shift()
    near(dx,l.x);near(dy,l.center);near(r,l.disc)
   }
   labels++
  }
  assert.equal(js.mark.length,0)
 }
 const mouse=js?js.pins.map(q=>({id:q.row.id,sx:ox+q.x*z,sy:oy+q.y*z,width:parseFloat(q.b.style.width),height:parseFloat(q.b.style.height)})):got.pins
 for(const [i,p] of got.pins.entries()){
  const gotId=got.hit(p.sx,p.sy)?.id
  const target=at(mouse,p.sx,p.sy)
  assert.equal(gotId,target)
  if(target!==p.id)overlaps.push([w,h,z,sample])
  assert.equal(gotId,p.id)
  picks++
  if(!js)continue
  const q=js.pins[i]
  assert.equal(q.row.id,p.id)
  near(p.x,q.x);near(p.y,q.y);near(p.sx,ox+q.x*z);near(p.sy,oy+q.y*z)
  near(p.width,parseFloat(q.b.style.width));near(p.height,parseFloat(q.b.style.height))
  near(p.caption,q.b.firstChild.hidden?0:parseFloat(q.b.firstChild.style.width))
  assert.equal(p.match,q.match)
  for(const [j,lane] of p.lanes.entries()){
   const [x,y,r,col]=js.calls[i*6+j*2+1]
   near(p.x,x);near(lane.y,y);near(r,p.radius)
   assert.equal(lane.fill,col);tints++
   points++
  }
 }
}
assert.throws(()=>api.project(model,{v:{x:0,y:0,band:220,span:300},w:360,z:0}))
assert.deepEqual(api.project({batches:[]},{}).pins,[])
console.log(JSON.stringify({passed:true,fixture,referenceExecuted:!!reference,distribution:rows,sizes,scenes:sizes.length*20,labels,coordinates:reads,worstDifference:diff,gradeChecks:tints,hitComparisons:picks,overlapCount:overlaps.length,overlappingScenes:[...new Set(overlaps.map(JSON.stringify))],lanes:points}))
