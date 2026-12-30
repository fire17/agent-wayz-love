// Desktop integration test. Run from the project root with native/bin built,
// PLAYWRIGHT_CORE installed, and CHROME pointing to a test browser executable.
// Only the isolated test context opens a browser. The CLI must never open one.
'use strict'
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const { spawnSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { setTimeout: delay } = require('node:timers/promises')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'wayz close '))
const env = { ...process.env, AGENTWAYZ_HOME: home, BROWSER: 'browser-disabled',
  PLAYWRIGHT_CORE: 'web-snapshots-disabled' }

function cli(...args) {
  const result = spawnSync(process.execPath, ['wayz.cjs', ...args],
    { cwd: path.resolve(__dirname, '..'), env, encoding: 'utf8', timeout: 30000 })
  assert.equal(result.status, 0, result.stderr + result.stdout)
  return result
}
const asJSON = (...args) => JSON.parse(cli(...args, '--json').stdout)
// Read before every new capture. A successful update replaces the private file.
const digest = frame => createHash('sha256').update(fs.readFileSync(frame.snapshot)).digest('hex')

async function main() {
  let browser, mid, stopped = false
  try {
    const start = asJSON('start', '--headless', '--request', 'Check the train route.')
    mid = start.map
    const key = start.guide.stops[0].id
    assert.equal(start.browser_request, null)
    assert.equal(start.visible, false)
    const before = digest(start)
    browser = await chromium.launch({ headless: false, executablePath: process.env.CHROME })
    const page = await browser.newPage()
    await page.goto(start.url)
    const frame = await (await page.waitForSelector('iframe')).contentFrame()
    await frame.waitForFunction(() => typeof LoveDrive !== 'undefined' &&
      app.last && app.story.board && LoveDrive.log.frames > 0)
    assert.equal(asJSON('check', mid, '--require-view').visible, true)
    console.log('Web frame confirmed at revision', start.snapshot_revision)
    await page.close({ runBeforeUnload: true })
    await browser.close()
    assert.equal(browser.isConnected(), false)
    const closed = Date.now()
    while (asJSON('check', mid).visible) {
      assert.ok(Date.now() - closed < 32000, 'View did not expire')
      await delay(500)
    }
    console.log('Closed browser. Hidden receipt after', Date.now() - closed, 'ms')
    cli('plan', mid, key, '--area', 'Rail', '--title', 'Train route', '--done', 'Show arriving train')
    cli('drive', mid, key)
    const step = JSON.parse(cli('--image', 'step', mid, key, 'Arriving on track 4').stderr)
    assert.equal(step.engine, 'native')
    assert.equal(step.warning, null)
    const after = digest(step)
    assert.notEqual(after, before)
    assert.ok(start.snapshot_revision < step.revision)
    const live = asJSON('snapshot', mid, '--native')
    assert.equal(live.visible, false)
    assert.equal(live.guide.revision, step.revision)
    assert.equal(digest(live), after)
    cli('stop', mid)
    stopped = true
    const offline = asJSON('snapshot', mid, '--native')
    assert.equal(offline.server, false)
    assert.equal(offline.snapshot_revision, step.revision)
    assert.equal(digest(offline), after)
    console.log('CLI edit, closed browser and offline PNG identical. Revision', step.revision, 'SHA-256', after)
  } finally {
    if (browser?.isConnected()) await browser.close()
    if (mid && !stopped) cli('stop', mid)
    fs.rmSync(home, { recursive: true, force: true })
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
