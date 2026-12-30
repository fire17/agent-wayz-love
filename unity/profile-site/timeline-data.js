/* A timeline is indexed in seconds since the first event. Compression is only
   a projection. Nothing in the model, the map clock or the review changes units. */
'use strict';
const DriveTime = (() => {
  const bound = (u, a, b) => Math.min(b, Math.max(a, u));
  const scale=LoveDrive.interaction.scale;
  function view(axis, a, b) {
    const left = axis.project(a), right = axis.project(b), span = Math.max(1e-10, right-left);
    return {a,b,left,right,span, x:t=>(axis.project(t)-left)/span, t:x=>axis.time(left+x*span)};
  }
  const windowAt=LoveDrive.interaction.windowAt;
  const steps = [.01,.02,.05,.1,.2,.5,1,2,5,10,15,30,60,120,300,600,900,1800,3600,7200,10800,21600,43200,86400,172800,604800,2592000,31536000];
  function ticks(v, width, base, spacing = 80) {
    // Sample in pixels. A year-long gap should cost no more than a second.
    if(width<=0) return [];
    const ticks = new Map();
    for (let px=0; px<=width+spacing/4; px+=spacing/4) {
      const x = px/width, r = spacing/width, local = v.t(Math.min(1,x+r/2))-v.t(Math.max(0,x-r/2));
      const step = steps.find(s=>s>=local*.65) || steps.at(-1);
      const raw = Math.round((base + v.t(x))/step)*step;
      const t = raw-base;
      if (t < v.a-1e-6 || t > v.b+1e-6) continue;
      const rank = steps.findLastIndex(k=> Math.abs(raw/k-Math.round(raw/k)) < 1e-6);
      ticks.set(raw, {t,step,rank,x:v.x(t)*width});
    }
    const out = [];
    for (const tick of [...ticks.values()].sort((a,b)=>b.rank-a.rank || a.t-b.t)) {
      if (out.every(q=>Math.abs(q.x-tick.x)>=spacing*.88)) out.push(tick);
    }
    return out.sort((a,b)=>a.t-b.t);
  }

  const names = {drive:'Started',step:'Step',arrive:'Reached',wait:'Waiting',block:'Blocked',back:'Reopened',drop:'Removed',
    said:'Request',change:'Revised',place:'Planned',map:'Map',newmap:'New map',area:'Area',way:'Route',aside:'Context',
    ask:'Question',answer:'Answer',yes:'Approved',no:'Declined',take:'Route chosen',upgrade:'Upgraded',state:'Status',
    wake:'Wake',gear:'Gear',calm:'Notifications',told:'Update',crew:'Joined',note:'Note',landmark:'Landmark',
    tool:'Tool call',reply:'Reply',delegated:'Brief',page:'Page request',message:'Request',chapter:'Chapter'};
  const lanesByCode=['','layer','drive','step','wait','arrive','block','tool','reply','landmark','chapter','change','request','decision','state','plan'];
  const spanKinds=['','drive','wait','block'];
  function example(s) {
    const out = [], put = (t,op,o={},by='')=>out.push({t,by,o:{op,...o}});
    for (const c of s.chapters || []) put(c.s,'chapter',{text:c.name,end:c.e});
    for (const m of s.messages) put(m.s,'said',{text:m.text});
    for (const {o,t} of s.ops) put(t,o.op,o);
    for (const round of [s,s.again]) for (const [id,d] of round?.drives || []) {
      const by = ['Small','Medium','Large'][d.tier] + ' model';
      put(d.s,'drive',{id},by);
      if (d.fail) { put(d.fail-(d.fail-d.s)*.2,'block',{id},by); put(d.fail,'drive',{id},by); }
      put(d.e,'arrive',{id},by);
    }
    return out.sort((a,b)=>a.t-b.t);
  }

  function model(story) {
    const base = story.board ? story.t0 : 0, data = story.board ? story.events : example(story);
    const rows = new Map(), events = [], intervals = [], progress = [], titles = new Map();
    const dataView=LoveDrive.interaction.tracks(data,base),references=[],toolPoints=[];
    const row = (id,label,kind,order) => {
      if (!rows.has(id)) rows.set(id,{id,label,kind,order,points:[],spans:[]});
      return rows.get(id);
    };
    const agent = who=>row('agent/'+who,who,'agent',2);
    const route = row('route','Waypoints','arrive',1);
    const add = (r,e) => { r.points.push(e); e.rows.push(r.id); };
    for(let index=0;index<data.length;index++){
      const p=8*index,item=data[index],o=item.o,op=item.kind||o.op,kind=lanesByCode[dataView[p]],id=o.id||'';
      if(!kind){
        events.at(-1).text+=(o.gap||'')+(o.text||'');
        continue;
      }
      const t=dataView[p+1],flags=dataView[p+4];
      const who=item.commit?'':(flags&8?o.name:o.who)||item.by||'';
      if(id&&o.title&&(flags&4))titles.set(id,o.title);
      const title = o.title || (id && (titles.get(id) || id));
      const code = item.n || events.length+1;
      const e = {t, op, kind, id, who, title, n:code, text:String(o.text || o.do || o.does || o.goal || o.is || o.why || ''),
        label:kind==='layer'?'Clarification':names[op] || op, rows:[], i:events.length};
      if(kind==='layer')e.layer=o.key;
      events.push(e);
      if(kind==='layer')add(row('layers','Layers','layer',0),e);
      else if (kind==='chapter') {
        const r = row('chapters','Chapters','chapter',0);
        add(r,e); r.spans.push({a:t,b:o.end,e,kind,title:e.text});
      } else if (kind==='request') add(row('input','Requests','request',3),e);
      else if (kind==='landmark') add(row('files','Landmarks','landmark',4),e);
      else if (kind==='tool') add(row('tools','Tool calls','tool',5),e);
      else if (kind==='reply') add(row('replies','Replies','reply',6),e);
      else if (kind==='decision') add(row('decisions','Decisions','decision',7),e);
      else if (kind==='state') {
        if (who && (flags&2)) add(agent(who),e);
        add(row('signals','Status','state',8),e);
      } else add(route,e);
      if(flags&16)add(row('git','Git history','plan',9),e);
      if(flags&1)progress.push({t,scope:dataView[p+2],done:dataView[p+3]});
      if(flags&128){
        const a=dataView[p+5];
        e.cycle={a,b:t,d:t-a};
      }
      if(who&&(flags&2)&&!(flags&8))add(agent(who),e);
      if(flags&32){
        const prior=references[dataView[p+6]-1];
        prior.b=t;e.before=prior;
      }
      if(flags&64){
        const span={a:t,b:null,kind:spanKinds[dataView[p+7]],who,id,title,e};
        references[index]=span;intervals.push(span);route.spans.push(span);
        if(who)agent(who).spans.push(span);
        e.span=span;
      }
      if((flags&256)&&who&&who!=='you')toolPoints.push(e);
    }
    for(const e of toolPoints)add(agent(e.who),e);
    if(story.routes){
      // All activity has one route, including requests and tools.
      const lanes=story.routes.map(r=>({id:r.key,label:r.label,kind:'agent',points:[],spans:[]}));
      for(const e of events){
        const lane=lanes[data[e.i].route];
        e.rows=[lane.id];lane.points.push(e);
        if(e.span){
          // Two sources may both use the same agent name. Keep their
          // simultaneous work distinct, even in the review and trend charts.
          e.span.who=lane.id+'|'+e.who;
          e.span.route=lane.id;
          lane.spans.push(e.span);
        }
      }
      return {base,events,intervals,progress,agents:lanes,rows:lanes,times:[...new Set(events.map(e=>e.t))]};
    }
    const lanes = [...rows.values()].filter(r=>r.points.length).sort((a,b)=>a.order-b.order);
    const agents = lanes.filter(r=>r.kind==='agent');
    for (const r of agents) r.points.sort((a,b)=>a.i-b.i);
    return {base, events, intervals, progress, agents, rows:lanes, times:[...new Set(events.map(e=>e.t))]};
  }

  const report=LoveDrive.interaction.review;
  return {scale, view, windowAt, ticks, model, report};
})();
