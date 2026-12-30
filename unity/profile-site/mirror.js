// Only the comparison shell enables synchronized wheel input. Never relay click actions.
if(top!==parent&&top.location.origin===location.origin)window.addEventListener('wheel',e=>{
 if(!e.isTrusted||!e.target?.closest?.('#map,#av-signposts,#region-names,.landmark-pin,#av-ring,#station-entry,.wl-pin'))return
 top.syncZoom?.(window,e)
},{passive:true,capture:true})
