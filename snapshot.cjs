'use strict'
// A separate, read-only render of the current journal. No screen or account access.
const fs = require('node:fs')
const path = require('node:path')
// Stable exit codes let the launcher report a failed stage without raw browser errors.
let stage = 30
async function main(){
  const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
  stage = 31
  const target = new URL(process.argv[2])
  const map = target.hash.match(/^#streets\/live\/(own-[a-f0-9]{20})$/)?.[1]
  if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1' || !target.port ||
      target.username || target.password || !map || target.pathname !== '/') throw Error('Expected a local map.')
  target.searchParams.set('wayz_snapshot','1')
  const roots=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
  const options=[process.env.CHROME, ...roots.flatMap(d=>[
    path.join(d,'Microsoft','Edge','Application','msedge.exe'),
    path.join(d,'Google','Chrome','Application','chrome.exe')]),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/chromium','/usr/bin/google-chrome']
  stage = 32
  const executablePath=options.find(p=>p&&path.isAbsolute(p)&&fs.existsSync(p)) || chromium.executablePath()
  if (!fs.existsSync(executablePath)) throw Error('No local browser.')
  stage = 33
  const browser=await chromium.launch({headless:true,executablePath,timeout:12500})
  try{
    stage = 34
    const page=await browser.newPage({viewport:{width:1400,height:920}, serviceWorkers:'block'})
    await page.route('**/*',r=>r.request().method()==='GET' && new URL(r.request().url()).origin===target.origin ?
      r.continue() : r.abort())
    page.setDefaultTimeout(12500)
    stage = 35
    await page.goto(target.href,{waitUntil:'domcontentloaded'})
    const frame=await (await page.waitForSelector('iframe')).contentFrame()
    stage = 36
    await frame.waitForFunction(mid=>window.LIVE && typeof app !== 'undefined' && typeof LoveDrive !== 'undefined' && app.board===mid && app.story?.last>0 &&
      app.pinned && !app.streamOffline && !app.faults && LoveDrive.log.frames>=2 && LoveDrive.log.graphs>0,map)
    await frame.evaluate(async()=>{await document.fonts.ready; await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
    stage = 37
    const png=await page.screenshot({type:'png'})
    // Publish a complete file before browser shutdown. The caller waits for the atomic rename.
    stage = 38
    fs.writeFileSync(process.argv[3]+'.tmp',png,{flag:'wx',mode:0o600})
    fs.renameSync(process.argv[3]+'.tmp',process.argv[3])
  }finally{await browser.close()}
}
main().catch(()=>{console.error("Preview failed at stage "+stage);process.exitCode=stage})
