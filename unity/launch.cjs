#!/usr/bin/env node
'use strict'
const fs=require('node:fs'), path=require('node:path'), net=require('node:net'), cp=require('node:child_process')
const file=(...parts)=>path.resolve(__dirname,...parts)
const windows=process.platform==='win32'
const nativePath=(name='unity-host')=>file(windows&&!/\.exe$/i.test(name)?name+'.exe':name)
const system32=(...parts)=>path.join(process.env.SystemRoot,'System32',...parts)
const MID='own-00000000000000000002'
const host='127.0.0.1'
const manifest={mid:MID,runtime:'love-unity',name:'Love',paused:false}
function seed() {
 const lines=[], now=Date.now()/1000-55
 const record=(by,o)=>lines.push(JSON.stringify({n:lines.length+1,t:now+3*lines.length,by,o}))
 const task=(who,text,n,gate=false)=>{
   record('you',{op:'said',who:'you',text,phrases:[{a:0,b:Array.from(text).length,n}]})
   const id='u'+(lines.length+1)
   record('Love',{op:'place',id,title:text,who,after:[],said:[n],oneway:gate,...gate&&{oneway_why:'Check this example task before starting.'}})
   return id
 }
 record('Love',{op:'map',title:'Field notebook',goal:'Plan a local field trip. Example tasks stay on this computer.',unity:1})
 for(const name of ['Ada','Ben'])record('Love',{op:'crew',name})
 const a=task('Ada','Choose a trail',1)
 record('Ada',{op:'drive',id:a,text:'Reading the trail map'})
 record('Ada',{op:'arrive',id:a,text:'Chose the river trail'})
 const b=task('Ben','Pack the field kit',2)
 record('Ben',{op:'drive',id:b,text:'Checking supplies'})
 task('Ada','Review the group itinerary',3,true)
 return lines.join('\n')+'\n'
}
function safeLocation(location,kind){
 const s=fs.lstatSync(location)
 if(!(kind==='directory'?s.isDirectory():s.isFile()&&s.nlink===1)||(!windows&&(s.uid!==process.getuid()||s.mode&0o077)))throw Error('Use a private '+kind+' owned by this user for '+location)
}
// Node mode bits do not express a Windows DACL. Set an inheritable owner-only
// ACL at creation and fail closed on an existing shared or redirected drive.
// Paths travel as data, never as PowerShell source.
function windowsWorkspace(home,create){
 const script=`
 $ErrorActionPreference = 'Stop'
 $root = $env:WAYZ_ROOT
 $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
 $sid = $identity.User
 if ($env:WAYZ_CREATE -eq '1') {
   $acl = [Security.AccessControl.DirectorySecurity]::new()
   $acl.SetOwner($sid)
   $acl.SetAccessRuleProtection($true,$false)
   $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit, ObjectInherit','None','Allow'))
   [void][IO.Directory]::CreateDirectory($root,$acl)
 }
 $pending = [Collections.Generic.Stack[string]]::new()
 $pending.Push($root)
 while ($pending.Count) {
   $path = $pending.Pop()
   $flags = [IO.File]::GetAttributes($path)
   if ($flags -band [IO.FileAttributes]::ReparsePoint) { throw 'Reparse point in workspace' }
   $directory = $flags -band [IO.FileAttributes]::Directory
   if ($directory) {
     $acl = [IO.Directory]::GetAccessControl($path)
   } else {
     $acl = [IO.File]::GetAccessControl($path)
   }
   $rules = $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])
   $owner = $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value
   # Elevated Windows tokens can assign their default Administrators owner
   # to child files. The private root must still be owned by this account.
   $adminChild = $path -ne $root -and $owner -eq 'S-1-5-32-544' -and $identity.Owner.Value -eq $owner
   if ($owner -ne $sid.Value -and !$adminChild) { throw 'Unexpected workspace owner' }
   $accountAccess = $false
   foreach ($rule in $rules) {
     if ($rule.AccessControlType -ne 'Allow') { continue }
     if ($rule.IdentityReference.Value -notin @($sid.Value,'S-1-5-18','S-1-5-32-544')) { throw 'Shared workspace' }
     if ($rule.IdentityReference.Value -eq $sid.Value -and (!$adminChild -or $rule.IsInherited)) { $accountAccess = $true }
   }
   if (!$accountAccess) { throw 'Missing private account access' }
   if ($directory) {
     foreach ($entry in [IO.Directory]::EnumerateFileSystemEntries($path)) { $pending.Push($entry) }
   }
 }
 [Console]::WriteLine('private-workspace')`
 // Never pass PowerShell 7's module search path to the Windows PowerShell 5 host.
 const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>key.toLowerCase()!=='psmodulepath'))
 const result=cp.execFileSync(system32('WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',script],{
   windowsHide:true,timeout:15000,encoding:'utf8',env:{...env,WAYZ_ROOT:home,WAYZ_CREATE:create?'1':'0'}
 })
 if(result.trim()!=='private-workspace')throw Error('Could not confirm workspace ownership')
}
function workspace(home){
 if(windows&&!/^[A-Za-z]:[\\/]/.test(home))throw Error('Use a local drive for the workspace')
 const location=path.join(home,'maps'), cfg=path.join(home,'follow.json'), journal=path.join(location,MID+'.jsonl')
 if(!fs.existsSync(home)){
   if(windows)windowsWorkspace(home,true)
   else fs.mkdirSync(home,{mode:0o700})
   fs.mkdirSync(location,{mode:0o700})
   fs.writeFileSync(journal,seed(),{flag:'wx',mode:0o600})
   fs.writeFileSync(cfg,JSON.stringify(manifest)+'\n',{flag:'wx',mode:0o600})
 }
 for(const dir of [home,location])safeLocation(dir,'directory')
 for(const fn of [cfg,journal])safeLocation(fn,'file')
 if(windows)windowsWorkspace(home,false)
 const m=JSON.parse(fs.readFileSync(cfg,'utf8'))
 if(m.mid!==MID||m.runtime!==manifest.runtime)throw Error('Unrecognized workspace')
 return {cfg,journal}
}
const port=()=>new Promise((resolve,reject)=>{
 const socket=net.createServer()
 socket.once('error',reject).listen(0,host,()=>{const p=socket.address().port;socket.close(()=>resolve(p))})
})
async function main(){
 const args=new Set(process.argv.slice(2))
 if([...args].some(a=>!['--no-open','--fast','--compare'].includes(a)))throw Error('Use node launch.cjs [--no-open] [--fast] [--compare]')
 const home=windows?path.join(process.env.LOCALAPPDATA,'Agent Wayz Unity'):file('.workspace')
 workspace(home)
 if(process.platform==='darwin')process.env.LOVE_PROFDATA||='/opt/homebrew/opt/llvm@20/bin/llvm-profdata'
 const profile=!args.has('--fast')&&process.env.LOVE_PROFDATA&&fs.existsSync(process.env.LOVE_PROFDATA)&&fs.existsSync(nativePath('unity-profile'))&&fs.existsSync(file('lens.cjs'))
 const p=await port()
 let second=await port()
 while(second===p)second=await port()
 const hostArgs=[file('profile-site'),home,MID,String(p),String(second)]
 if(!profile)hostArgs[4]=String(p)
 const target=nativePath(profile?'unity-profile':'unity-host')
 if(!fs.existsSync(target))throw Error('Missing '+target+'. Build the native Love host with node build-native.cjs first.')
 const child=cp.spawn(profile?process.execPath:target,profile?[file('lens.cjs'),target,...hostArgs]:hostArgs,{
  stdio:['inherit','pipe','inherit'],env:{...process.env, LOVE_ON_DEMAND:'1', LOVE_PORT:String(second), LOVE_REPORT:path.join(home,'last-host.love.html')}
 })
 let opened=false, buf=''
 const url='http://'+host+':'+p
 child.stdout.on('data',chunk=>{
  buf+=chunk
  const lines=buf.split(/\r?\n/);buf=lines.pop()
  for(const line of lines){
   console.log(line)
   if(line!==url||opened)continue
   opened=true
   console.log('Agent Wayz Unity   '+url+'/   ·   Compare   '+url+'/compare')
   console.log('Local example workspace   ·   Control-C stops the server')
   if(!args.has('--no-open')){
     const dest=url+(args.has('--compare')?'/compare':'/')
     const program=windows?system32('rundll32.exe'):process.platform==='darwin'?'/usr/bin/open':'xdg-open'
     cp.execFile(program,windows?['url.dll,FileProtocolHandler',dest]:[dest],{windowsHide:true},e=>{if(e)console.error('Open the local address above in your browser.')})
   }
  }
 })
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{if(!child.killed)child.kill(signal)})
 child.on('error',e=>{console.error(e.message);process.exitCode=1})
 child.on('exit',(code,signal)=>{process.exitCode=signal&&['SIGINT','SIGTERM'].includes(signal)?0:code??1})
}
module.exports={workspace,port,MID,manifest,seed,nativePath}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1})
