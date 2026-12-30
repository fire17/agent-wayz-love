'use strict'
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), os=require('node:os'), cp=require('node:child_process')
const {workspace,port,MID,manifest,nativePath}=require('./launch.cjs')
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
function ready(child,url){
 return new Promise((ok,no)=>{
   const timer=setTimeout(()=>finish(Error('Host timed out')),30000)
   const finish=err=>{
     clearTimeout(timer)
     child.stdout.off('data',onData)
     if(err)no(err);else ok()
   }
   child.once('error',finish)
   child.once('exit',(code,signal)=>finish(Error('Host stopped '+(signal||code))))
   let text=''
   const onData=chunk=>{
     text+=chunk
     if(text.split(/\r?\n/).includes(url))finish()
   }
   child.stdout.on('data',onData)
 })
}
async function fixture(run,opts={}){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'unity-'))
 let child
 try{
  const home=path.join(tmp,'Agent Wayz board'),{cfg,journal}=workspace(home)
  const p=await port(),url='http://127.0.0.1:'+p
  const binary=opts.binary?nativePath(opts.binary):process.env.WAYZ_HOST||nativePath()
  child=cp.spawn(binary,[path.join(__dirname,'profile-site'),home,MID,String(p),String(p)],{stdio:['ignore','pipe','inherit']})
  await ready(child,url)
  const html=await(await fetch(url)).text()
  const key=html.match(/window\.LIVE\s*=\s*["']([0-9a-f]{48})["']/)?.[1]
  assert.ok(key,'local token missing')
  const issue=async(data,status=200,options={})=>{
   const r=await fetch(url+'/view?key='+(options.key??key),{method:'POST',headers:{Origin:options.origin??url},body:JSON.stringify({map:MID,action:'work',rev:0,...data})})
   const d=await r.json()
   if(status)assert.equal(r.status,status,JSON.stringify({data,d}))
   return status?d:r.status
  }
  const read=()=>issue({type:'read'})
  return await run({key,url,home,cfg,journal,issue,read,child})
 }finally{
  if(child?.pid&&!child.signalCode&&child.exitCode===null){
   const closed=new Promise(resolve=>child.once('exit',resolve))
   child.kill()
   await closed
  }
  fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5})
 }
}
async function verify({key,url,home,cfg,journal,issue,read}){
 const metrics=await(await fetch(url+'/host-metrics')).json()
 assert.ok(Number.isFinite(metrics.cpu)&&metrics.cpu>=0,'nonnegative process CPU time')
 assert.ok(metrics.peakMiB>0,'peak resident memory')
 const start=await read()
 assert.equal(start.rev,12)
 assert.equal(Object.keys(start.items).length,3)
 const catalog=await fetch(url+'/routes/catalog',{headers:{'X-Wayz-Key':key}})
 assert.equal(catalog.status,200)
 assert.ok((await catalog.json()).groups)
 assert.equal((await issue({action:''})).rev,0)
 assert.equal((await issue({action:'idle',seconds:48})).rev,1)
 assert.equal((await issue({action:''})).idle,48)
 await issue({action:'idle',seconds:60},409)
 const before=fs.readFileSync(journal,'utf8')
 const ctl=new AbortController()
 const stream=await fetch(url+'/events?key='+key+'&map='+MID,{headers:{'Last-Event-ID':'12'},signal:ctl.signal})
 let batch=''
 const gather=(async()=>{for await(const data of stream.body){batch+=Buffer.from(data).toString();if(batch.includes('id: 14\n'))return}})()
 try{
  const draft={type:'task',rev:12,text:'לטייל יחד 🌈',who:'Ada',gate:true}
  await issue(draft,403,{origin:'http://localhost:9000'})
  await issue(draft,403,{key:'0'.repeat(48)})
  await issue({...draft,map:'own-00000000000000000003'},403)
  await issue({...draft,who:'other'},422)
  await issue({...draft,text:'api key'},422)
  await issue({...draft,gate:'yes'},422)
  const requests=await Promise.all(Array.from({length:8},()=>issue(draft,0)))
  assert.deepEqual(requests.sort(),[200,409,409,409,409,409,409,409])
  await Promise.race([gather,sleep(3000).then(()=>{throw Error('SSE timed out')})])
  assert.ok(batch.includes('id: 14\n'))
  const rows=JSON.parse(batch.split('\n').find(s=>s.startsWith('data: {"map":')).slice(6)).events
  assert.deepEqual(rows.map(e=>e.n),[13,14])
  assert.equal(rows[0].o.phrases[0].b,Array.from(draft.text).length)
  const current=await read()
  assert.equal(current.items.u14.title,draft.text)
  assert.equal(current.items.u14.permit,'pending')
  const move={rev:14,type:'drive',id:'u14',who:'Ada',text:'Start'}
  const yes={rev:14,type:'yes',id:'u14',who:'you',text:'Approved',read:draft.text}
  await issue(move,422)
  await issue({...yes,who:'Ada'},422)
  await issue({...yes,read:'Edited'},422)
  await issue({...yes,text:'token'},422)
  await issue({...yes,type:'no',text:'Hold'})
  await issue(yes,409)
  await issue({...move,rev:15},422)
  await issue({...yes,rev:15})
  await issue({...move,rev:16,who:'Ben'},422)
  let rev=16
  for(const type of ['drive','step','wait','drive','block','drive','arrive'])await issue({...move,rev:rev++,type})
  assert.equal((await read()).items.u14.state,'arrive')
  await issue({...move,rev},422)
  await issue({...yes,rev,type:'no'},422)
  assert.equal(fs.readFileSync(journal,'utf8').slice(0,before.length),before)
  workspace(home)
  for(const extra of [{paused:true},{runtime:'codex'}]){
    fs.writeFileSync(cfg,JSON.stringify({...manifest,...extra}))
    await issue({...draft,rev},403)
  }
  fs.writeFileSync(cfg,JSON.stringify(manifest))
  const good=fs.readFileSync(journal,'utf8')
  fs.appendFileSync(journal,'partial')
  await issue({...draft,rev},503)
  assert.equal(fs.readFileSync(journal,'utf8'),good+'partial')
  fs.writeFileSync(journal,good.replace('"unity":1','"unity":0'))
  await issue({...draft,rev},503)
  fs.writeFileSync(journal,good)
  // A junction exercises directory reparse-point rejection on Windows even
  // without Developer Mode or the privilege required for a file symlink.
  const windows=process.platform==='win32'
  const original=windows?path.dirname(journal):journal
  const copy=original+'.copy'
  fs.renameSync(original,copy)
  fs.symlinkSync(copy,original,windows?'junction':'file')
  assert.throws(()=>workspace(home),/private/)
  await issue({...draft,rev},503)
  assert.equal(fs.readFileSync(windows?path.join(copy,path.basename(journal)):copy,'utf8'),good)
  console.log(JSON.stringify({passed:true,initial:start.rev,final:rev,checks:['host metrics','routes','camera persistence','auth','origin','bound map','paused','foreign runtime','owner','consent','stale revision','transition graph','UTF-8','retry contention','SSE resume','bad line','bad root',windows?'junction':'symlink'],attempts:requests.length,committed:1}))
 }finally{ctl.abort()}
}
module.exports={fixture,verify}
if(require.main===module)fixture(verify).catch(e=>{console.error(e);process.exitCode=1})
