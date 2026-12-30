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
    const rows=[];
    for(const p of S.places){
      if(!S.g.places.has(p.id))continue;
      const id=p.id,life=S.life(id),hit=S.story.latest(id,S.t),who=hit?.who||p.who||'';
      const person=crew.get(who),file=recent.get(id),age=S.t-(hit?.t??-Infinity);
      const present=person?.place===id&&person.is!=='gone';
      const assigned=Object.hasOwn(cfg.ranks,id)?tiers.indexOf(cfg.ranks[id]):-1;
      let tier=3, reason='Planned',weight=0;
      if(requests.has(id)){tier=0;reason='Needs you';weight=95;}
      else if(life.state==='blocked'){tier=0;reason='Blocked';weight=90;}
      else if(life.waits){tier=2;reason='Waiting';weight=30;}
      else if(life.state==='driving'&&hit?.op!=='arrive'){
        tier=present||age<90?1:2;reason=present||age<90?'Driving':'Last active';weight=present?78:51;
      }else if(file!=null&&S.t-file<75){tier=1;reason='New landmark';weight=67;}
      else if(hit?.op==='arrive'){tier=age<35?2:3;reason='Reached';weight=age<35?39:2;}
      else if(!p.incoming&&p.needs.every(d=>S.story.over(d,S.t))){tier=2;reason='Ready';weight=20;}
      if(person?.is==='gone'&&age>300&&weight>=30&&reason!=='New landmark'){
        reason=requests.has(id)?'Earlier request':'Session closed';tier=3;weight=4;
      }
      if(assigned>=0)tier=assigned;
      const selected=agent&&agent===who;
      const score=(4-tier)*120+weight+(selected?70:0)+Math.max(0,25-age);
      rows.push({id,title:p.title,who,tier,reason,score,at:Math.max(hit?.t??-1,file??-1),assigned,
                 eligible:assigned>=0||weight>=30&&reason!=='Last active'||selected&&weight>2});
    }
    return rows.sort((a,b)=>b.score-a.score||b.at-a.at||a.id.localeCompare(b.id));
  }
  function next(rows,last,seen,now,pace=1){
    const available=rows.filter(r=>r.eligible);
    if(!available.length)return rows[0]||null;
    const first=available[0],current=available.find(r=>r.id===last?.id);
    if(!current||first.tier<(last.top??current.tier))return first;
    if(now-last.since<dwell[current.tier]*pace)return current;
    // Revisit important work often, rotating peers and keeping a second branch in sight.
    const pool=available.filter(r=>r.tier<=Math.min(3,first.tier+1));
    if(pool.length<2)return first;
    const credit=r=>(now-(seen.get(r.id)??(now-20)))/(r.tier===first.tier?1:3)+r.score/150;
    return pool.filter(r=>r.id!==current.id).sort((a,b)=>credit(b)-credit(a))[0]||first;
  }
  function bounds(S,id,lens='street'){
    const p=S.at(id),v=S.view;
    if(!p)return S.full;
    const zoom=lens==='detail'?1.72:lens==='wide'?Math.max(.28,Math.min(.64,v.w/1200)):Math.max(.58,Math.min(1.08,v.w/935));
    const w=v.w/zoom,h=v.h/zoom;
    return {x:p.x-w*(lens==='detail'&&v.w>670?.32:.56),y:p.y-h*.57,w,h};
  }
  function frame(S,points){
    const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
    const x=Math.min(...xs)-160,y=Math.min(...ys)-160;
    return {x,y,w:Math.max(...xs)-x+145,h:Math.max(...ys)-y+125};
  }
  return {rank,next,bounds,frame,tiers,dwell};
})();
