'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const {spawnSync} = require('node:child_process')

function launcher(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'Wayz & מפה '))
  t.after(() => fs.rmSync(tmp, {recursive:true, force:true, maxRetries:3}))
  fs.copyFileSync(path.join(__dirname,'..','wayz.cjs'), path.join(tmp,'wayz.cjs'))
  fs.writeFileSync(path.join(tmp,'wayz.py'),[
    'import json, os, subprocess, sys',
    'node = subprocess.check_output(["node", "-v"], text=True).strip()',
    'print(json.dumps([sys.argv[1:], sys.stdin.read(), os.getcwd(), os.environ["WAYZ_LAUNCHER"], node]))',
    'sys.exit(17)'
  ].join('\n'))
  const work = path.join(tmp, 'workspace')
  fs.mkdirSync(work)
  const run = (args,opts={})=>spawnSync(process.execPath,[path.join(tmp,'wayz.cjs'),...args],{
    cwd:work, encoding:'utf8',timeout:30000,input:'שלום 👋\nSecond line',...opts})
  return {tmp,work,run}
}
test('launcher preserves arguments, UTF-8 stdin, caller directory, Node and exit status',t=>{
  const {run,work}=launcher(t)
  const args=['start','--request','" & שלום ♥ $(echo hi) ^ | % :','--json']
  const result=run(args)
  assert.equal(result.status,17,result.stderr)
  const [received,input,dir,cmd,node]=JSON.parse(result.stdout)
  assert.deepEqual(received,args)
  assert.equal(input,'שלום 👋\nSecond line')
  assert.equal(fs.realpathSync(dir),fs.realpathSync(work))
  assert.equal(cmd,'node wayz.cjs')
  assert.equal(node,process.version)
})
test('launcher without Python returns one actionable error before touching data',t=>{
  const {run,work}=launcher(t)
  const result=run(['start'], {env:{SystemRoot:process.env.SystemRoot,PATH:work}})
  assert.equal(result.status,1)
  assert.match(result.stderr,/Python 3\.12\+/)
  assert.equal(result.stdout,'')
  assert.deepEqual(fs.readdirSync(work),[])
})
test('launcher skips missing and incompatible PATH entries', {skip:process.platform==='win32'}, t=>{
  const {tmp,run}=launcher(t)
  const bin=path.join(tmp,'python3')
  fs.writeFileSync(bin,'#!/bin/sh\nexit 1\n',{mode:0o755})
  const result=run(['check'],{env:{...process.env,PATH:[tmp,process.env.PATH].join(path.delimiter)}})
  assert.equal(result.status,17,result.stderr)
})
