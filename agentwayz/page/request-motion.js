/* Keep the actual waypoint under its pointer during filing. Only live events on
   the same sheet can move a point. Replays, jumps and first loads stay literal. */
'use strict';
globalThis.RequestMotion=(()=>{
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const flights=new Map();
  let previous=null,source=null,world='',positions=null;
  const clamp01=u=>Math.max(0,Math.min(1,u));
  function track(S,pos,active){
    const {g,story}=S;
    if(!active||!story.board||story.routes||story.ended||positions!==pos||
       !pos.size||source!==story.id||world!==S.base||reduced.matches){
      flights.clear();
      previous=null;
    }
    if(!active||!story.board||story.routes||story.ended)return;
    if(previous&&previous!==g){
      let byRef=null,index=0;
      for(const old of previous.places.values()){
        if(!old.incoming||!pos.has(old.id))continue;
        const current=g.places.get(old.id);
        if(current?.incoming)continue;
        let to=old.id,kind='file';
        if(!current){
          if(!old.said.length)continue;
          // A reroute transfers the exact source numbers. Never infer a
          // destination from similar wording or from the nearest dot.
          if(!byRef){
            byRef=new Map();
            for(const p of g.places.values())for(const n of new Set(p.said))
              byRef.set(n,byRef.has(n)?null:p.id);
          }
          const ids=new Set(old.said.map(n=>byRef.get(n)));
          to=ids.size===1&&byRef.get(old.said[0])||null;
          if(to&&g.places.get(to).map!==old.map)continue;
          if(!to&&!old.said.every(n=>g.asides.has(n)))continue;
          kind=to?'merge':'aside';
        }else if(current.map!==old.map)continue;
        else if(current.after.length||!previous.areas.has(current.in))kind='branch';
        const {x,y}=pos.get(old.id);
        flights.set(old.id,{x,y,to,kind,start:S.now+Math.min(.34,.052*index++),u:0});
      }
    }
    previous=g;source=story.id;world=S.base;positions=pos;
    for(const [id,f] of flights){
      if(f.to&&!g.places.has(f.to)||g.places.get(id)?.incoming||S.now>f.start+1.42){
        flights.delete(id);
      }
    }
  }
  function point(f,u){
    const dx=f.tx-f.x,dy=f.ty-f.y,arch=Math.min(110,Math.hypot(dx,dy)*.16);
    if(typeof LoveDrive!=='undefined'&&LoveDrive.requestAxis){
      const axis=LoveDrive.requestAxis;
      return {x:axis(f.x,f.tx,0,u),y:axis(f.y,f.ty,arch,u)};
    }
    const p=u*u*(3-2*u);
    return {x:f.x+dx*p,y:f.y+dy*p-arch*4*p*(1-p)};
  }
  function move(S,pos,drops){
    for(const [id,f] of flights){
      const target=f.to===id?S.L.spots.get(id):pos.get(f.to);
      f.tx=target?.x??f.x;f.ty=target?.y??f.y-55;
      f.u=clamp01((S.now-f.start)/1.04);
      if(f.to===id&&pos.has(id)&&target)Object.assign(pos.get(id),point(f,f.u));
      else drops.delete(id);
    }
  }
  function draw(ctx,S){
    if (flights.size) S.moving = true;
    if(!flights.size||!S.story.board)return;
    ctx.save();
    for(const f of flights.values()){
      if(!Number.isFinite(f.tx)||S.now<f.start)continue;
      const place=p=>S.cam.screen(p.x,p.y,S.view);
      const [x,y]=place(point(f,f.u)),merge=f.kind==='merge',aside=f.kind==='aside';
      const branch=f.kind==='branch';
      const color=aside?'#7849bc':merge?'#128454':'#1969df';
      const fade=1-clamp01((S.now-f.start-1.04)/.38);
      if(!aside){
        ctx.globalAlpha=.62*fade;ctx.strokeStyle=color;ctx.lineWidth=2;
        ctx.setLineDash([3,5]);ctx.lineCap='round';ctx.beginPath();
        for(let i=0;i<=22;i++){
          const a=place(point(f,f.u*i/22));
          if(i)ctx.lineTo(...a);else ctx.moveTo(...a);
        }
        ctx.stroke();ctx.setLineDash([]);
      }
      if(branch&&f.u>.52){
        // Grow the junction at the known destination as the new branch arrives.
        const [tx,ty]=place({x:f.tx,y:f.ty});
        ctx.globalAlpha=fade*clamp01((f.u-.52)*4);
        ctx.fillStyle='#fff';ctx.strokeStyle=color;ctx.lineWidth=2;
        ctx.beginPath();ctx.arc(tx,ty,4+5*clamp01((f.u-.52)*2),0,Math.PI*2);ctx.fill();ctx.stroke();
      }
      const r=aside?8*(1-f.u):merge?6*(1-.8*f.u):6;
      ctx.globalAlpha=aside?fade*(1-f.u):fade;ctx.strokeStyle='#fff';ctx.lineWidth=2;
      ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.stroke();
      if(!aside&&f.u>.8){
        ctx.strokeStyle=color;ctx.globalAlpha=.8*fade;
        ctx.beginPath();ctx.arc(x,y,7+13*(1-fade),0,Math.PI*2);ctx.stroke();
      }
    }
    ctx.restore();
  }
  return {track,move,draw};
})();
