'use strict'
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const { spawn, spawnSync } = require('node:child_process')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { once } = require('node:events')
const { createInterface } = require('node:readline')
const root = path.resolve(__dirname, '..')
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'Wayz browser '))
const opts = {cwd: root, env: {...process.env, AGENTWAYZ_HOME:home}}
const cmd = (args, input) => {
  const job = spawnSync(python, ['-X','utf8','wayz.py',...args], {...opts,input,encoding:'utf8',timeout:60000})
  assert.equal(job.status,0,job.stderr)
  return job.stdout.trim()
}
async function start(args) {
  const child = spawn(python,['-X','utf8','wayz.py',...args,'--no-open'],{...opts,stdio:['ignore','pipe','inherit']})
  const lines = createInterface({input:child.stdout})
  const started = Date.now()
  let expired = false
  const timer = setTimeout(()=>{ expired = true; child.kill() },30000)
  try {
    const [url] = await Promise.race([once(lines,'line'),once(child,'exit').then(([code,signal])=>{
      const reason = expired ? 'startup timeout' : 'exit '+(signal||code)
      throw Error(args[0]+' '+reason+' before the local URL was ready')
    })])
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\//)
    console.log(args[0], 'listening after', Date.now()-started, 'ms')
    return {child,url}
  } finally {clearTimeout(timer)}
}
const wait = ms=>new Promise(done=>setTimeout(done,ms))
// CPU is process CPU time divided by elapsed wall time. Keep browser, GPU,
// renderer and network results separate. Synthetic hidden signals exercise
// the cancellation path even when the browser still dispatches callbacks.
async function main(){
 const mid = cmd(['init'],'Verify the route and prepare an offline export.')
 const {child,url}=await start(['open',mid])
 let browser,p
 try {
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME})
  const cdp=await browser.newBrowserCDPSession()
  const roles={}
  const cpu=async()=>new Map((await cdp.send('SystemInfo.getProcessInfo')).processInfo.map(p=>{roles[p.id]=p.type;return [p.id,p.cpuTime]}))
  p=await browser.newPage({viewport:{width:1100,height:780}})
  p.setDefaultTimeout(12000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(()=>{
    window.nFrames=0
    const raf=window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame=cb=>cb.name==='frame'?raf(t=>{window.nFrames++;cb(t)}):raf(cb)
  })
  // Use the same interception path in both arms of the comparison.
  const sources=process.env.BASELINE_DIR || path.join(root,'agentwayz','page')
  await p.route(/\/(app|map-motion|director|request-motion|timeline)\.js(\?|$)/,route=>{
    const file=path.basename(new URL(route.request().url()).pathname)
    return route.fulfill({path:path.join(sources,file),contentType:'text/javascript'})
  })
  await p.goto(url)
  const f=await(await p.waitForSelector('iframe')).contentFrame()
  await f.waitForFunction(()=>typeof app!=='undefined'&&app.last?.story?.board)
  async function read(){return f.evaluate(()=>({raf:nFrames,frames:LoveDrive.log.frames,now:app.now,hidden:document.hidden,moving:!!app.last?.moving,glide:!!app.last?.gliding,zoom:app.last.cam.k,x:app.last.cam.x,playing:app.playing,pinned:app.pinned,rev:app.story.last}))}
  async function phase(name,action){
   const a=await read(),t=performance.now(),begin=await cpu()
   await action()
   const end=await cpu(),elapsed=performance.now()-t,b=await read()
   const cost=[...end].reduce((v,[id,time])=>v+Math.max(0,time-(begin.get(id)??time)),0)
   const parts=[...end].map(([id,v])=>[roles[id],id,+((v-(begin.get(id)??v))*1e5/elapsed).toFixed(2)]).filter(t=>t[2]>.01)
   const info={name,parts,ms:Math.round(elapsed),cpu:+(100000*cost/elapsed).toFixed(2),raf:b.raf-a.raf,frames:b.frames-a.frames,zoom:b.zoom,x:b.x,now:b.now,moving:b.moving,glide:b.glide,rev:b.rev}
   console.log(JSON.stringify(info))
   return info
  }
  await wait(6200)
  console.log('initial',JSON.stringify(await read()))
  const initial=await read()
  const idle=await phase('visible',()=>wait(6500))
  await f.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))})
  const hidden=await phase('hidden-signal',()=>wait(3200))
  const wake=await f.evaluate(async()=>{
   const prev=app.last,t=performance.now();delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))
   return new Promise(resolve=>{function check(){if(app.last!==prev||performance.now()-t>1500)resolve(performance.now()-t);else requestAnimationFrame(check)}check()})
  })
  console.log('restore ms',wake)
  await p.mouse.move(530,400)
  const zoom=await phase('zoom',async()=>{for(let i=0;i<14;i++){await p.mouse.wheel(0,-32);await wait(60)}await wait(250)})
  const drag=await phase('drag',async()=>{await p.mouse.down();await p.mouse.move(760,520,{steps:44});await p.mouse.up();await wait(300)})
  await wait(2000)
  const live=await phase('data',async()=>{
   cmd(['update',mid,'-','--request-id','bench1'],'Add a map legend')
   await f.waitForFunction(()=>app.last?.g.places.size>=2)
   await wait(1900)
  })
  await f.evaluate(()=>{app.pinned=false;app.t=0;setPlaying(true)})
  const playback=await phase('playback',()=>wait(1350))
  console.log('final',JSON.stringify(await read()))
  if(!process.env.BASELINE_DIR){
    assert.ok(idle.raf<10, 'Idle map keeps requesting frames')
    assert.equal(hidden.raf,0)
    assert.equal(hidden.frames,0)
    assert.ok(wake<500,'View should resume on the next frame')
  }
  assert.notEqual(zoom.zoom,initial.zoom)
  assert.notEqual(drag.x,zoom.x)
  assert.ok(live.rev>initial.rev)
  assert.ok(playback.raf>10 && playback.now>live.now)
  if(!process.env.BASELINE_DIR){
    await f.evaluate(()=>{app.pinned=true;setPlaying(true)})
    await f.waitForFunction(()=>!app.last?.settling && !app.last?.moving && !app.last?.gliding)
    await p.mouse.move(460,370)
    await p.mouse.down()
    await wait(450)
    const held=await read()
    assert.ok(await f.evaluate(()=>mapMotion.active()),'Hold must capture the camera')
    await wait(400)
    assert.ok((await read()).raf-held.raf<=1,'A stationary contact should not animate')
    await p.mouse.move(510,390,{steps:5})
    await p.mouse.up()
    await f.waitForFunction(x=>app.last.cam.x!==x,held.x)
    const shell=p.locator('iframe').first()
    await shell.evaluate(el=>{el.inert=true})
    await wait(120)
    const frozen=await f.evaluate(()=>nFrames)
    await f.evaluate(()=>{app.pinned=true;setPlaying(true)})
    cmd(['update',mid,'-','--request-id','bench2'],'Add an export button')
    await f.waitForFunction(()=>app.story.graph(1e9).places.size>=3,null,{polling:100})
    assert.equal(await f.evaluate(()=>nFrames),frozen,'Inert embed painted')
    await shell.evaluate(el=>{el.inert=false})
    await f.waitForFunction(()=>app.last?.g.places.size>=3)
    await shell.evaluate(el=>{el.style.display='none'})
    await wait(250)
    const paused=await f.evaluate(()=>nFrames)
    await wait(450)
    assert.equal(await f.evaluate(()=>nFrames),paused,'Invisible iframe painted')
    await shell.evaluate(el=>{el.style.display=''})
    await f.waitForFunction(n=>nFrames>n,paused)
    console.log('Embedded sleep, live changes and catch-up passed')
    // Model the direct user interruption, which runs longer than an incoming
    // label flight. A frozen last frame would leave the banner on screen.
    await f.evaluate(()=>{
      app.story.halts.push(app.story.now())
      app.touched=performance.now()
    })
    await f.waitForFunction(()=>app.last.halted>0)
    await f.waitForFunction(()=>app.last.halted>0 && app.last.halted<.45,null,{timeout:3000})
    await f.waitForFunction(()=>!app.last.halted,null,{timeout:2200})
    console.log('Direct request banner completed')
  }
  assert.deepEqual(errors,[])
  assert.equal(await f.evaluate(()=>app.faults||0),0)
 } finally {
   try { await p?.close() }
   finally {
     child.kill()
     await browser?.close()
   }
 }
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:5}))
