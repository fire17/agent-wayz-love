// A synthetic drive in a temporary private home. A browser receipt is never
// evidence of human attention, agent inspection or a completed waypoint.
'use strict'
const assert = require('node:assert/strict')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const { spawn, spawnSync } = require('node:child_process')
const { createInterface } = require('node:readline')
const { once } = require('node:events')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { setTimeout: sleep } = require('node:timers/promises')

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'Wayz receipt '))
const opts = { cwd:path.resolve(__dirname,'..'), env:{...process.env, AGENTWAYZ_HOME:home} }
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
function cli(args, input) {
  const r = spawnSync(python, ['-X','utf8','wayz.py',...args], {...opts,encoding:'utf8',input,timeout:60000})
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
async function until(predicate, description) {
  const end = Date.now() + 20000
  while (Date.now() < end) {
    if (predicate()) return
    await sleep(40)
  }
  assert.fail(description)
}
async function main() {
  const mid = cli(['init'],'Show requests on a live map.')
  const r = []
  const run = spawn(python, ['-X','utf8','-c',`
import json, sys
from agentwayz.live import display
def seen(d):
    d.pop('httpd', None)
    print(json.dumps(d), flush=True)
display(sys.argv[1], False, False, observer=seen)
`,mid], {...opts,stdio:['ignore','pipe','inherit']})
  createInterface({input:run.stdout}).on('line',line=>r.push(JSON.parse(line)))
  let browser
  try {
    await until(()=>r.length, 'No readiness event')
    const {url,kind} = r[0]
    assert.equal(kind,'ready')
    assert.ok(url.endsWith('/#streets/live/'+mid))
    const origin = new URL(url).origin
    const target = origin+'/view-receipt'
    const reports = []
    browser = await chromium.launch({headless:true,executablePath:process.env.CHROME})
    const writes = []
    async function open(snapshot=false, headless=false, context=null) {
      context ||= await browser.newContext({userAgent:headless?'HeadlessChrome/145':'WayzBrowserTest/1.0'})
      const page = await context.newPage()
      if (snapshot) {
        page.on('console',m=>{if(m.text().startsWith('storage-write:')) writes.push(m.text())})
        await page.addInitScript(()=>{
          for (const k of ['setItem','removeItem','clear']) {
            const original = Storage.prototype[k]
            Storage.prototype[k] = function(...args) {
              console.info('storage-write:'+k)
              return original.apply(this,args)
            }
          }
        })
      }
      page.on('request',req=>{
        if (snapshot && req.method() !== 'GET') writes.push(req.method())
        if (req.url()===target) reports.push(JSON.parse(req.postData()))
      })
      await page.goto(snapshot ? url.replace('/#','/?wayz_snapshot=1#') : url)
      const view = await (await page.waitForSelector('iframe')).contentFrame()
      await view.waitForFunction(()=>app.last && app.story.board && LoveDrive.log.frames > 0)
      return {page,view}
    }
    const a = await open(true)
    const b = await open(false,true)
    await sleep(500)
    assert.equal(r.length,1)
    assert.equal(reports.length,0)
    await a.page.close()
    await b.page.close()

    const {page,view} = await open()
    const revision = await view.evaluate(()=>app.story.last)
    await until(()=>r.at(-1).visible, 'No visible frame confirmed')
    assert.deepEqual(Object.keys(r.at(-1)).sort(),['at','kind','revision','visible'])
    assert.equal(r.at(-1).revision,revision)
    assert.equal(r.at(-1).kind,'view')
    const key = await view.evaluate(()=>window.LIVE)
    // A simultaneous snapshot in the same browser must not change this camera,
    // register a second live view or persist a single session preference.
    await view.evaluate(()=>{
      window.snapshotChanges = 0
      addEventListener('storage',()=>window.snapshotChanges++)
      if (!director.hold) document.querySelector('#av-bar [data-action="hold"]').click()
    })
    const before = await view.evaluate(()=>[app.board, app.pinned, director.mode()])
    const snapshot = await open(true,false,page.context())
    await sleep(1700)
    await snapshot.page.close()
    await sleep(200)
    assert.deepEqual(writes,[])
    assert.equal(await view.evaluate(()=>window.snapshotChanges),0)
    assert.deepEqual(await view.evaluate(()=>[app.board, app.pinned, director.mode()]),before)
    assert.equal(r.at(-1).visible,true)
    const first = reports[0]
    assert.deepEqual(Object.keys(first).sort(),['map','revision','seq','stream','visible'])
    async function post(change,from=origin,auth=key) {
      return (await fetch(target,{method:'POST',headers:{Origin:from,'X-Wayz-Key':auth},
        body:JSON.stringify({...first,...change})})).status
    }
    assert.equal(await post({},'https://example.invalid'),403)
    assert.equal(await post({},origin,'wrong'),403)
    assert.equal(await post({}),409)
    assert.equal(await post({seq:12345,revision:revision+1}),409)
    assert.equal(await post({seq:12345,stream:'invalid'}),409)
    assert.equal(await post({seq:12345,map:'unrelated'}),409)
    assert.equal(await post({seq:12345,visible:'true'}),409)
    assert.equal(await post({seq:12345,text:'x'.repeat(600)}),413)
    cli(['update',mid,'-','--request-id','next'],'Handle updates in Hebrew and English.')
    await until(()=>r.at(-1).revision>revision, 'New events did not reach a live frame')
    assert.equal(r.at(-1).revision,await view.evaluate(()=>app.story.last))
    // Leaving the live playhead invalidates the receipt even in a visible tab.
    await view.evaluate(()=>{ setPlaying(false); jump(0) })
    await until(()=>r.at(-1).visible===false,'Timeline replay counted as live')
    await view.evaluate(()=>show(app.board))
    await until(()=>r.at(-1).visible,'The live playhead did not renew the receipt')
    const n = r.length
    const second = await open()
    await until(()=>r.length>n,'Second view unavailable')
    await page.close()
    await sleep(300)
    assert.equal(r.at(-1).visible,true)
    await second.page.close()
    await until(()=>r.at(-1).visible===false,'Last view did not expire')
    console.log('View receipts passed: snapshots excluded, current Love frames, authorization, new events, tab close')
  } finally {
    if (browser) await browser.close()
    if (run.exitCode === null && run.signalCode === null) {
      const stopped = once(run,'exit')
      run.kill()
      await stopped
    }
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
  .finally(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:5}))
