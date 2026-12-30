const {fixture}=require('./test-unity.cjs')
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core')
const assert=require('node:assert/strict'),fs=require('node:fs')
fixture(async({url,read,journal})=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true})
 try{
  const snapshot=fs.readFileSync(journal,'utf8')
  const errors=[]
  const p=await browser.newPage({viewport:{width:1024,height:742}})
  p.setDefaultTimeout(30000)
  p.on('pageerror',e=>{console.log(e.message.slice(0,180));errors.push(e.message)})
  p.on('console',m=>{if(m.type()==='error')console.log('error',m.text().slice(0,100))})
  p.on('response',r=>{if(r.status()>=400||r.url().endsWith('incoming-demo.html'))console.log(r.status(),new URL(r.url()).pathname)})
  await p.goto(url+'/?incoming=1')
  const map=await(await p.waitForSelector('iframe')).contentFrame()
  for(const mode of ['link','menu','menu','menu','menu','menu']){
   if(mode==='menu'){
     await map.click('#menu-key')
     await map.getByRole('menuitem',{name:/Incoming requests/}).click()
   }
   await map.waitForSelector('#incoming-demo[open]')
   try {
     await map.waitForSelector('#incoming-demo[data-ready=yes]', {timeout:10000})
   } catch (e) {
     console.log('frame readiness',await map.evaluate(()=>[app.faults,app.guide,document.querySelector('#incoming-demo').innerText,document.querySelector('#incoming-demo iframe')?.getBoundingClientRect().toJSON()]))
     for(const f of p.frames())console.log('frame',new URL(f.url()).pathname,await f.evaluate(()=>[innerWidth,innerHeight,document.readyState,document.body?.dataset.ready,document.querySelector('canvas')?.width]))
     throw e
   }
   const demo=map.frameLocator('#incoming-demo iframe')
   await demo.locator('body[data-ready=yes]').waitFor({state:'attached'})
   await demo.locator('#replay').waitFor()
   console.log('ready',mode)
   await demo.locator('#replay').click()
   if(process.env.NAV&&mode==='menu')await p.screenshot({path:process.env.NAV+'/unity-demo.png'})
   await map.click('.incoming-top button')
   await map.waitForSelector('#incoming-demo iframe',{state:'detached'})
   assert.equal(await map.evaluate(()=>!!LoveDrive.interaction&&!!app.last&&!app.faults),true)
   console.log(mode,'passed')
  }
  assert.equal((await read()).rev,12)
  assert.equal(fs.readFileSync(journal,'utf8'),snapshot)
  assert.deepEqual(errors,[])
  console.log('Unity · unchanged journal · zero page errors')
 }finally{await browser.close()}
}).catch(e=>{console.error(e);process.exitCode=1})
