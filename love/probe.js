// The viewer never sends conversation text, names, filenames or station ids to Atlas.
if(typeof window.addEventListener==='function'){
 const studio=location.origin
 const publicView=()=>{
  if(typeof app==='undefined'||!app.story?.last)return null
  const g=app.story.graph(app.t), places=[...g.places.values()]
  const byId=new Map(places.map((p,i)=>[p.id,i]))
  const nodes=places.map(p=>[p.depth,p.roads.map(id=>byId.get(id)),app.story.arrived(p.id,app.t)?1:0])
  const jobs=places.map(p=>[WORK[p.size]||4,p.needs.map(id=>byId.get(id))])
  return {...LoveDrive.log,nodes,jobs,last:app.story.last,seconds:Math.round(app.t),paused:!app.playing}
 }
 const open=()=>window.open(studio+'/wayz#live','_blank','popup,width=1350,height=880')
 function key(e){
  if(e.code!=='KeyV'||e.altKey||e.metaKey||e.ctrlKey||e.repeat||e.target?.isContentEditable||/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName))return
  e.preventDefault();open()
 }
 window.addEventListener('keydown',key)
 if(window.parent!==window)window.parent.addEventListener('keydown',key)
 function onRequest(e){
  if(e.origin!==studio||e.data?.observe!=='wayz-v1'||document.visibilityState==='hidden'&&performance.now()-sent<180)return
  const frame=publicView();if(!frame)return
  sent=performance.now()
  e.source.postMessage({love:1,project:'wayz',frame},studio)
 }
 let sent=-1e4
 window.addEventListener('message',onRequest)
 if(window.parent!==window){
  window.parent.addEventListener('message',onRequest)
  window.addEventListener('pagehide',()=>{window.parent.removeEventListener('message',onRequest);window.parent.removeEventListener('keydown',key)})
 }
}
