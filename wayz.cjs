#!/usr/bin/env node
'use strict'
// One invocation per command. No shell interpolation or changes to the parent PATH.
const fs = require('node:fs')
const path = require('node:path')
const {spawnSync} = require('node:child_process')
const win = process.platform === 'win32'
const embedded = path.join(__dirname, '.runtime', 'python', 'python.exe')
const runtime = path.join(__dirname, '.runtime')
const probe = 'import sys; print(sys.executable); sys.exit(0 if sys.version_info >= (3, 12) else 1)'

function candidates(env) {
  if (win && fs.existsSync(runtime)) return [[embedded]]
  const dirs = (env.PATH || '').split(path.delimiter)
    .map(s => win ? s.replace(/^"(.*)"$/, '$1') : s).filter(d => path.isAbsolute(d))
  const names = win ? ['py.exe', 'python.exe', 'python3.exe'] : ['python3', 'python']
  const entries = []
  for (const name of names) {
    for (const dir of dirs) {
      const binary = path.join(dir,name)
      if (fs.existsSync(binary)) entries.push(name === 'py.exe' ? [binary, '-3'] : [binary])
    }
  }
  return entries
}

function main(args) {
  if (Number(process.versions.node.split('.')[0]) < 22) {
    throw Error('Use Node.js 22 or newer, or run Wayz.cmd from the extracted Windows portable ZIP.')
  }
  const env = {...process.env}
  for (const key of Object.keys(env)) {
    if (win && key.toUpperCase() === 'PATH' && key !== 'PATH') {
      env.PATH = env[key]
      delete env[key]
    }
    if (['PYTHONHOME','PYTHONPATH','PYTHONSAFEPATH','PYLAUNCHER_ALLOW_INSTALL','PYLAUNCHER_ALWAYS_INSTALL'].includes(key.toUpperCase())) delete env[key]
  }
  env.PYTHON_MANAGER_AUTOMATIC_INSTALL = 'false'
  env.PYTHONUTF8 = '1'
  env.PYTHONDONTWRITEBYTECODE = '1'
  env.WAYZ_LAUNCHER = win && env.WAYZ_LAUNCHER === 'Wayz.cmd' ? 'Wayz.cmd' : 'node wayz.cjs'
  const opts = {env, windowsHide:true}
  let python
  for (const [binary,...prefix] of candidates(env)) {
    const check = spawnSync(binary,[...prefix,'-I','-X','utf8','-c',probe],
      {...opts, timeout:10000, stdio:['ignore','pipe','pipe'], encoding:'utf8'})
    const exe = check.stdout?.trim()
    if (check.status === 0 && exe && path.isAbsolute(exe) && fs.existsSync(exe)) {
      python = exe
      break
    }
  }
  if (!python) {
    if (win && fs.existsSync(runtime)) throw Error('Bundled Python unavailable. Extract a fresh copy of the full Windows x64 ZIP.')
    throw Error('Python 3.12+ is required. Install it on PATH or use the Windows x64 portable ZIP.')
  }
  env.PATH = [path.dirname(process.execPath), path.dirname(python), env.PATH].filter(Boolean).join(path.delimiter)
  const result = spawnSync(python,['-B','-X','utf8',path.join(__dirname,'wayz.py'),...args],
    {...opts, stdio:'inherit'})
  if (result.error) throw result.error
  process.exitCode = result.status ?? (result.signal === 'SIGINT' ? 130 : 1)
}
try { main(process.argv.slice(2)) }
catch (error) { console.error('Agent Wayz Love — '+error.message); process.exitCode = 1 }
