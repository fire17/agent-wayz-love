'use strict'
const {fixture}=require('./test-unity.cjs')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core')
const reference=process.argv[2],integrated=process.argv.includes('--integrated')
if(!reference)throw Error('Pass the directory holding the trusted Rainbow reference sources.')
const models=['rev4','rev5'].map(r=>require('./roads/distribution-'+r+'.json'))
const sizes=[[681,733],[679,620],[320,660],[390,844],[1024,768],[1440,900]]
async function test({url}){
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true})
 try{
  const p=await browser.newPage()
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto(url)
  if(integrated)await p.addScriptTag({path:path.join(reference,'love-lanes.js')})
  await p.addStyleTag({path:path.join(reference,'rainbow.css')})
  await p.addScriptTag({path:path.join(reference,'rainbow-roads.js')})
  const data=[];let mouseCount=0,mouseFailed=[]
  for(const [w,h] of sizes){
   await p.setViewportSize({width:w,height:h})
   const result=await p.evaluate(async ({models,integrated})=>{
    const engine=integrated?window.LoveRoads.get():await window.LoveRoads.load()
    const count={w:innerWidth,h:innerHeight,hits:0,offscreen:0,mismatch:[],raw:[],dispatch:[],targets:0}
    const w=innerWidth,h=innerHeight
    // Use the actual reference's buttons and styles over an isolated, empty scene.
    // Only road painting is inert. Playwright requests the real loopback Wasm module.
    window.app={last:null}
    window.geography={rainbowChange(){},visitRainbow(){}}
    window.Road=class{}
    window.rounded=x=>x
    window.Streets={paintRoads(){}}
    const bar=72,ox=w/2,oy=h/2
    const v=engine.space({w,h,bar,dx:w-64,singleton:true,anchorX:0,workHeight:460,scale:.8})
    for(const model of models)for(const sample of [false,true])for(const z of [1,.57]){
     document.querySelector('#av-geo')?.remove()
     const root=document.createElement('div')
     root.id='av-geo';root.style='position:fixed;inset:0;display:block;background:#fff;z-index:100000'
     root.innerHTML='<div id="rainbow-ways" hidden></div>'
     document.body.append(root)
     const el=()=>document.createElement('div')
     const scene=el();root.append(scene)
     let chosen='';const view={inspect(what,id){chosen=id;window.chosen=id},current:{...model,guide:{},coverage:{}},sample,chosen:'',receive(){}}
     const roads=window.RainbowRoads.create({create:()=>view,buttonEl:el(),rainbow:''})
     roads.receive({events:[],last:0})
     const params={v,w,h,z,ox,oy,sample}
     roads.paint({...params,query:'',ctx:document.createElement('canvas').getContext('2d'),scene,top:el(),info:el(),search:el(),work:{anchor:{x:0,y:0},at:{points:[]}}})
     if(integrated){if(roads.targets()!==27)throw Error('Missing native projection');count.targets+=roads.targets()}
     const got=engine.project(model,params)
     window.expected=got.pins.map(({id,sx,sy})=>({id,sx,sy}))
     for(const pin of got.pins){
      const x=pin.sx,y=pin.sy,b=root.querySelector('[data-goal="'+pin.id+'"]'),rect=b.getBoundingClientRect()
      if(x<0||x>=innerWidth||y<0||y>=innerHeight){count.offscreen++;continue}
      const hit=document.elementFromPoint(x,y)?.closest?.('[data-goal]')?.dataset.goal
      if(integrated){
       chosen=''
       const node=document.elementFromPoint(x,y)?.closest?.('[data-goal]')
       const ev=new PointerEvent('click',{detail:1,clientX:x,clientY:y,bubbles:true})
       node?.dispatchEvent(ev)
       if(chosen!==pin.id)count.dispatch.push({w,sample,z,chosen,x,eventX:ev.clientX,wanted:pin.id})
      }
      const geometric=got.hit(x,y)?.id
      if(hit!==pin.id)count.raw.push({w,sample,z,x,y,width:pin.width,domWidth:rect.width,hit,wanted:pin.id,geometric})
      if(geometric!==pin.id||Math.abs(rect.x+rect.width/2-x)>.03||Math.abs(rect.height-pin.height)>.03||Math.abs(rect.width-pin.width)>.03)count.mismatch.push({w,sample,z,x,y,width:pin.width,domWidth:rect.width,hit,wanted:pin.id})
      count.hits++
     }
    }
    return count
   },{models,integrated})
   if(integrated&&w===681){
    const expected=await p.evaluate(()=>window.expected)
    for(const pin of expected){
     await p.evaluate(()=>{window.chosen=null})
     await p.mouse.click(pin.sx,pin.sy)
     const actual=await p.evaluate(()=>window.chosen)
     if(actual!==pin.id)mouseFailed.push({id:pin.id,actual})
     mouseCount++
    }
   }
   data.push(result)
  }
  const mismatch=data.flatMap(r=>r.mismatch),raw=data.flatMap(r=>r.raw),dispatch=data.flatMap(r=>r.dispatch)
  console.log(JSON.stringify({integrated,mouseCount,mouseFailed,dispatchDifferences:dispatch.length,dispatchExamples:dispatch.slice(0,2),sizes:data.map(({mismatch,raw,dispatch,...rest})=>({...rest,mismatch:mismatch.length,rawBrowserTargetDifferences:raw.length})),total:data.reduce((s,r)=>s+r.hits,0),geometricMismatch:mismatch.length,rawBrowserTargetDifferences:raw.length,affected:[...new Set(raw.map(r=>[r.w,r.sample?'demo':'real',r.z,r.width.toFixed(3)].join('/')))],sample:raw.slice(0,2),errors}))
  assert.equal(mismatch.length,0)
  assert.equal(dispatch.length,0)
  assert.equal(mouseFailed.length,0)
  assert.ok(raw.every(r=>r.sample&&r.width<2))
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
}
fixture(test).catch(e=>{console.error(e.message.slice(0,300));process.exitCode=1})
