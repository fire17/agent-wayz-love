'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const {workspace} = require('./launch.cjs')

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'Wayz test '))
try {
  const home = path.join(temp, 'Agent Wayz & נסיעה')
  const {journal,cfg} = workspace(home)
  const initial = fs.readFileSync(journal,'utf8')
  assert.deepEqual(workspace(home),{journal,cfg})
  assert.equal(fs.readFileSync(journal,'utf8'),initial)
  const saved = path.join(temp,'saved')
  fs.renameSync(path.dirname(journal), saved)
  fs.symlinkSync(saved, path.dirname(journal), process.platform==='win32'?'junction':'dir')
  assert.throws(() => workspace(home),/private/)
  assert.equal(fs.readFileSync(path.join(saved,path.basename(journal)),'utf8'),initial)
  fs.unlinkSync(path.dirname(journal))
  console.log('Private workspace creation, reuse and redirected folder rejection passed')
} finally {
  fs.rmSync(temp,{recursive:true,force:true,maxRetries:5})
}
