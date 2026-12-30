'use strict'
const {fixture}=require('./test-unity.cjs')
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core'),assert=require('node:assert/strict'),path=require('node:path')
const fixtureModel=require('./roads/distribution-rev5.json')
const samples=[]
async function test({url}){
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1440,height:900}})
  p.setDefaultTimeout(15000)
  const faults=[]
  p.on('pageerror',e=>faults.push(e.message))
  p.on('response',r=>{if(r.status()>=400)faults.push(r.status()+' '+new URL(r.url()).pathname)})
  await p.goto(url)
  await p.frameLocator('iframe').locator('#unity-open').waitFor()
  for(const [w,h] of [[1440,900],[390,844],[320,660]]){
   await p.setViewportSize({width:w,height:h})
   const result=await p.evaluate(async model=>{
    const a=await window.LoveRoads.load()
    const inside=await window.frames[0].LoveRoads.load()
    const w=innerWidth,h=innerHeight,ox=w/2,oy=h/2
    const v=a.space({w,h,bar:72,dx:w-64,singleton:true,anchorX:0,workHeight:460,scale:.8})
    const scene=a.project(model,{w,v,ox,oy}),other=inside.project(model,{w,v,ox,oy})
    const center=scene.pins.filter(p=>scene.hit(p.sx,p.sy)?.id===p.id).length
    return {center,w,h,stacked:scene.stacked,points:scene.pins.length,grades:scene.pins.flatMap(p=>p.lanes).length,inner:JSON.stringify(other.pins)===JSON.stringify(scene.pins)}
   },fixtureModel)
   assert.deepEqual(result,{center:27,w,h,stacked:w<680,points:27,grades:81,inner:true})
   samples.push(result)
  }
  await p.setViewportSize({width:1440,height:900})
  await p.goto(url+'/compare')
  await p.waitForFunction(()=>document.querySelector('#state')?.className==='ok')
  await p.locator('#host summary').click()
  const [report]=await Promise.all([p.waitForEvent('popup'),p.getByRole('link',{name:/Counter overhead/}).click()])
  report.on('pageerror',e=>faults.push(e.message))
  await report.waitForLoadState()
  assert.equal(report.url(),url+'/measurements.html')
  for(const [width,height] of [[1170,830],[375,810],[320,680]]){
    await report.setViewportSize({width,height})
    for(const [i,value] of ['1077.8','2.82','69.42'].entries()){
      await report.locator('nav button').nth(i).click()
      assert.equal(await report.locator('#figures b').first().innerText(),value)
      assert.equal(await report.locator('#pairs output').count(),8)
      assert.ok(await report.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    }
    if(process.env.NAV)await report.screenshot({path:path.join(process.env.NAV,'cost-'+width+'.png')})
  }
  await report.locator('summary').click()
  for(let i=0;i<4;i++){
   await report.locator('#pair').selectOption({index:i})
   assert.equal(await report.locator('tbody tr').count(),12)
  }
  assert.deepEqual(faults,[])
  console.log(JSON.stringify({passed:true,samples,report:'Three widths, three metrics, four pairs, twelve task samples per pair',faults}))
 }finally{await browser.close()}
}
fixture(test).catch(e=>{console.error(e.message.slice(0,500));process.exitCode=1})
