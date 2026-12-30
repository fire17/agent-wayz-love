// Both compared frames get the same observer and a playback control.
// It is omitted when either page runs standalone.
if (top!==parent) {
 const last120=new Float64Array(120)
 let cursor=0
 const snapshot=picture_
 let frames=0,work=0,elapsed=performance.now(),fps=null,mean=null
 picture_=function(at){
  const prev=app.last,time=performance.now()
  snapshot(at)
  const end=performance.now()
  if(prev!==app.last){work+=end-time;frames++;last120[cursor++%120]=end-time}
  if(end-elapsed>1200){
   fps=+(1000*frames/(end-elapsed)).toFixed(1)
   mean=frames?+(work/frames).toFixed(2):0
   elapsed=end;work=frames=0
  }
 }
 window.driveFeed={
  tail(){
   if(!cursor)return null
   const x=last120.slice(0,Math.min(120,cursor)).sort()
   return x[Math.ceil(.95*x.length)-1]
  },
  read(){
   if(!app.story?.last||!app.last||(!app.last.g&&!app.last.story?.routes))return null
   const names=(app.last.people||[]).filter(p=>p.place).map(p=>p.name)
   return {map:app.story.id,n:app.story.last,live:app.pinned,t:app.t,stops:app.last.g?.places?.size??app.last.total??0,fps,mean,active:names}
  },
  navigate(t){
   if(t===null){app.pinned=true;setPlaying(app.tracking!=='Paused');speed()}
   else{setPlaying(false);jump(t)}
   app.touched=performance.now()
  }
 }
}
