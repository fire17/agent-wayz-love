#!/usr/bin/env node
'use strict'
// The compiler and its std-store must come from the same Love kit.
// Build in a disposable package database. Never import into a user's session.
const path=require('node:path'),fs=require('node:fs'),os=require('node:os')
const {spawnSync}=require('node:child_process')
const {parseArgs}=require('node:util')
const {nativePath}=require('./launch.cjs')
function build(){
 const {values}=parseArgs({options:{
  compiler:{type:'string'},out:{type:'string'},dev:{type:'boolean'},help:{type:'boolean'}
 }})
 if(values.help){
  console.log('node build-native.cjs [--compiler /path/to/lovec] [--out PATH] [--dev]')
  console.log('Set LOVE_KIT to the Love SDK root, or put lovec on PATH and set BLOOD_STD_STORE.')
  return
 }
 const windows=process.platform==='win32'
 const name=windows?'lovec.exe':'lovec'
 const kit=process.env.LOVE_KIT
 const compiler=values.compiler||process.env.LOVE_COMPILER||(kit?path.join(kit,'bin',name):name)
 const exe=/[\\/]/.test(compiler)?path.resolve(compiler):compiler
 const out=values.out?path.resolve(values.out):nativePath()
 if(windows&&!/\.exe$/i.test(out))throw Error('Windows needs an .exe output path')
 const env={...process.env}
 if(path.isAbsolute(exe)){
  const bin=path.dirname(exe)
  const root=path.basename(bin)==='bin'?path.dirname(bin):bin
  const store=path.join(root,'std-store')
  if(fs.existsSync(store))env.BLOOD_STD_STORE=store
 }
 if(windows)env.BLOOD_CPU||='x86-64'
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'wayz-build-'))
 env.BLOOD_DB=path.join(temp,'db')
 const run=(...args)=>{
  const result=spawnSync(exe,args,{cwd:path.join(__dirname,'native'),stdio:'inherit',env})
  if(result.error)throw result.error
  if(result.status!==0)throw Error('Love '+args[0]+' failed ('+(result.signal||result.status)+')')
 }
 try{
  fs.mkdirSync(path.dirname(out),{recursive:true})
  run('load','--stage-only','.')
  run('test','host')
  run('lint','host')
  run('build','host',values.dev?'--dev':'--release','-o',out)
  if(!fs.statSync(out).isFile())throw Error('Build did not produce '+out)
  console.log('Built '+out)
 }finally{
  fs.rmSync(temp,{recursive:true,force:true,maxRetries:5})
 }
}
if(require.main===module){
 try{build()}catch(error){console.error(error.message);process.exitCode=1}
}
