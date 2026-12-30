/* Screen time belongs to work, not to the highest-volume stream of tool events. */
'use strict';
const CameraPlan=(()=>{
  const tiers=['critical','high','normal','low'];
  const dwell=[16,12,8,5];
  function rank(S,cfg,agent=''){
    const requests=new Set(openOnes(S).map(r=>r.kind==='needs'?r.p.place||r.p.rests:r.p.id));
    const crew=new Map(S.people.map(a=>[a.name,a]));
    const recent=new Map();
    for(const e of S.story.assets||[])if(e.t<=S.story.t0+S.t)recent.set(e.o.id,e.t-S.story.t0);
    return LoveDrive.interaction.cameraRank(S,cfg,agent,requests,crew,recent,tiers);
  }
  const next=LoveDrive.interaction.cameraNext;
  function bounds(S,id,lens='street'){
    const point=S.at(id);
    return point?LoveDrive.interaction.cameraLens(S.view,[point],lens==='detail'?1:lens==='wide'?2:0):S.full;
  }
  function frame(S,points){return LoveDrive.interaction.cameraLens(S.view,points,3)}
  return {rank,next,bounds,frame,tiers,dwell};
})();
