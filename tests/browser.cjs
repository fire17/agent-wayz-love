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
async function main(){
 const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME})
 const errors = []
 try {
  for (const demo of [true,false]) {
    const mid = demo ? '' : cmd(['init'],'Check a single map')
    const {child,url} = await start(demo?['demo','--incoming']:['open',mid])
    const p=await browser.newPage({viewport:demo?{width:1220,height:790}:{width:780,height:720}})
    p.setDefaultTimeout(15000)
    p.on('pageerror',e=>errors.push(e.message))
    try {
      await p.goto(url)
      const f=await(await p.waitForSelector('iframe')).contentFrame()
      await f.waitForFunction(()=>typeof LoveDrive!=='undefined' && LoveDrive.log.graphs>0 && LoveDrive.log.frames>0)
      assert.equal(await f.evaluate(()=>LoveDrive.requestAxis(8,24,6,.5)),10)
      const count=await f.evaluate(()=>app.story.graph(1e9).places.size)
      assert.equal(count,demo?6:1)
      if(demo){
        await f.waitForSelector('#incoming-demo[open][data-ready=yes]')
        const nested=await(await f.waitForSelector('#incoming-demo iframe')).contentFrame()
        await nested.click('#replay')
        await f.click('.incoming-top button')
        await f.waitForSelector('#incoming-demo iframe',{state:'detached'})
        await f.waitForSelector('#rainbow-guide-bird:not([hidden])')
        if(process.env.WAYZ_PREVIEW) await p.screenshot({path:process.env.WAYZ_PREVIEW})
        await f.click('#menu-key')
        await f.getByRole('menuitem',{name:/Incoming requests/}).click()
        await f.waitForSelector('#incoming-demo[open][data-ready=yes]')
        await p.keyboard.press('Escape')
        await f.waitForSelector('#incoming-demo iframe',{state:'detached'})
      } else {
        cmd(['update',mid,'-','--request-id','client1'],'Test live updates')
        await f.waitForFunction(()=>app.story.graph(1e9).places.size===2)
        const http = new URL(url).origin
        assert.equal((await fetch(http+'/events?key=invalid')).status,403)
        assert.equal((await fetch(http+'/say',{method:'POST',headers:{Origin:'https://other.invalid'},body:'{}'})).status,403)
        const studio=await browser.newPage()
        studio.on('pageerror',e=>errors.push(e.message))
        await studio.goto(http+'/wayz#live')
        assert.equal(await studio.title(),'Love Atlas')
        await studio.close()
      }
      assert.equal(await f.evaluate(()=>app.faults||0),0)
      assert.deepEqual(errors,[])
      console.log(demo?'Rainbow, Love WASM and Incoming replay passed':'Live intake, authorization and Atlas passed')
    } finally {await p.close(); child.kill()}
  }
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:5}))
