/* A timeline is indexed in seconds since the first event. Compression is only
   a projection. Nothing in the model, the map clock or the review changes units. */
'use strict';
const DriveTime = (() => {
  const bound = (u, a, b) => Math.min(b, Math.max(a, u));
  function floorIndex(values, x) {
    let a = 0, b = values.length;
    while (a < b) { const i = (a + b) >> 1; if (values[i] <= x) a = i + 1; else b = i; }
    return Math.max(0, a - 1);
  }
  // Between recorded instants, real seconds grow quadratically with distance
  // from the nearest event. The two halves meet with the same slope. Subsecond
  // events get a small minimum separation, simultaneous events share a marker.
  function scale(times, end, mode, spread = .45) {
    end = Math.max(.001,end);
    const min = .38 + spread*2.5, max = 150/(1+9*spread*spread);
    const at = [0], pos = [0], gaps = [];
    const curve = d => d / (Math.sqrt(d + .25) + .5);
    const curved = mode === 'parabolic';
    function insert(t) {
      const a = at.at(-1), d = t - a;
      if (!(d > 0)) return;
      if (d >= 120) gaps.push({a, b:t, d});
      at.push(t);
      pos.push(pos.at(-1) + (curved ? bound(2 * curve(d / 2), min, max) : d));
    }
    for (const t of times) if (t < end) insert(t);
    insert(end);
    function convert(t, back) {
      const [in_, out] = back ? [pos, at] : [at, pos];
      if (t <= 0 || !curved) return bound(t, 0, out.at(-1));
      if (t >= in_.at(-1)) return out.at(-1);
      const i = floorIndex(in_, t), d = at[i+1]-at[i], w = pos[i+1]-pos[i];
      const right = t > (in_[i]+in_[i+1])/2, j = right ? i+1 : i;
      const u = Math.abs(t-in_[j]), ratio = 2 * curve(d / 2) / w;
      const s = back ? u * ratio : 0;
      const delta = back ? s * (s + 1) : curve(u) / ratio;
      return out[j] + (right ? -delta : delta);
    }
    return {end, total:pos.at(-1), gaps, project:t=>convert(t,false), time:x=>convert(x,true)};
  }

  function view(axis, a, b) {
    const left = axis.project(a), right = axis.project(b), span = Math.max(1e-10, right-left);
    return {a,b,left,right,span, x:t=>(axis.project(t)-left)/span, t:x=>axis.time(left+x*span)};
  }
  function windowAt(axis, anchor, fraction, width) {
    width = bound(width, Math.min(.035, axis.total), axis.total);
    const p = bound(axis.project(anchor)-fraction*width, 0, axis.total-width);
    return [axis.time(p), axis.time(p+width)];
  }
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
  function category(op) {
    if(op==='layer'||op==='layer_move')return 'layer';
    if (['drive','step','arrive','wait','block','tool','reply','landmark','chapter'].includes(op)) return op;
    if (['change','drop','back','take','upgrade'].includes(op)) return 'change';
    if (['said','message','page','delegated'].includes(op)) return 'request';
    if (['ask','answer','yes','no'].includes(op)) return 'decision';
    if (['state','wake','gear','calm','told','crew'].includes(op)) return 'state';
    return 'plan';
  }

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
    const rows = new Map(), events = [], intervals = [], progress = [], open = new Map(), titles = new Map();
    const placed = new Set(), reached = new Set(), started = new Map();
    const row = (id,label,kind,order) => {
      if (!rows.has(id)) rows.set(id,{id,label,kind,order,points:[],spans:[]});
      return rows.get(id);
    };
    const agent = who=>row('agent/'+who,who,'agent',2);
    const route = row('route','Waypoints','arrive',1);
    const add = (r,e) => { r.points.push(e); e.rows.push(r.id); };
    let t = 0;
    for (const item of data) {
      if(item.o.op==='rainbow')continue;
      const o = item.o, op = item.kind || o.op, kind = category(op), id = o.id || '';
      if (o.part?.[0]>1 && events.at(-1)?.kind==='request') {
        events.at(-1).text+=(o.gap||'')+(o.text||'');
        continue;
      }
      t = Math.max(t,item.t-base);
      const who = item.commit ? '' : (['crew','state','gear','wake','calm','told'].includes(op) ? o.name : o.who) || item.by || '';
      if (id && o.title && ['place','change'].includes(op)) titles.set(id,o.title);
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
        if (who && ['state','crew'].includes(op)) add(agent(who),e);
        add(row('signals','Status','state',8),e);
      } else add(route,e);
      if(item.commit && ['arrive','note'].includes(op))add(row('git','Git history','plan',9),e);
      if (op==='place') placed.add(id);
      if (op==='drop') placed.delete(id);
      if (op==='arrive' && placed.has(id)) reached.add(id);
      else if (['back','drop','drive','step','wait','block'].includes(op)) reached.delete(id);
      if (!progress.length || progress.at(-1).scope!==placed.size || progress.at(-1).done!==reached.size)
        progress.push({t, scope:placed.size, done:reached.size});
      if (id && ['drive','step','wait','block','arrive','back','drop'].includes(op)) {
        if (['drop','arrive','back'].includes(op)) {
          if(op==='arrive' && started.has(id)) e.cycle={a:started.get(id), b:t, d:t-started.get(id)};
          started.delete(id);
        } else if(!started.has(id)) started.set(id,t);
        const prior = open.get(id);
        const state = ['drive','step','back'].includes(op) ? 'drive' : op;
        if (who && op!=='drop') add(agent(who),e);
        if (prior && prior.kind===state && prior.who===who && op==='step') continue;
        if (prior) { prior.b=t; open.delete(id); e.before = prior; }
        if (!['drop','arrive','back'].includes(op)) {
          const span = {a:t,b:null,kind:state,who,id,title,e};
          open.set(id,span); intervals.push(span); route.spans.push(span);
          if (who) agent(who).spans.push(span);
          e.span=span;
        }
      }
    }
    // A tool-only contributor still has their own track. Attribute the mark
    // once in the event list even when it appears on two different tracks.
    for (const e of events) if (['tool','reply','landmark'].includes(e.kind) && e.who && e.who!=='you') add(agent(e.who),e);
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

  function union(spans) {
    let sum=0, last=-Infinity;
    for (const {a,b} of spans) { sum+=Math.max(0,b-Math.max(a,last)); last=Math.max(last,b); }
    return sum;
  }
  function report(m,a,b) {
    const points = m.events.filter(e=>e.t>=a && e.t<=b);
    const spans = m.intervals.filter(s=>s.a<b && (s.b??b)>a).map(s=>({...s,a:Math.max(a,s.a),b:Math.min(b,s.b??b)}));
    const waits = spans.filter(s=>s.kind==='wait' || s.kind==='block');
    const edges = spans.filter(s=>s.who && s.kind==='drive' && s.b>s.a)
      .flatMap(s=>[[s.a,1,s.who],[s.b,-1,s.who]]).sort((x,y)=>x[0]-y[0] || x[1]-y[1]);
    let peak=0, last=a, parallel=0, peakAt=a;
    const active = new Map(), activity=[];
    for (const [t,d,who] of edges) {
      if(active.size && t>last)activity.push({a:last,b:t,count:active.size});
      if (active.size>1) parallel+=t-last;
      last=t;
      const count=(active.get(who)||0)+d;
      if (count) active.set(who,count); else active.delete(who);
      if (active.size>peak) { peak=active.size; peakAt=t; }
    }
    let longest = {a,b:a,d:0}, cursor=a;
    for (const t of [...points.map(e=>e.t),b]) {
      if (t-cursor>longest.d) longest={a:cursor,b:t,d:t-cursor};
      cursor=t;
    }
    const end=m.progress.findLast(p=>p.t<=b) || {scope:0,done:0};
    const count = (...ops)=>points.filter(e=>ops.includes(e.op)).length;
    const contributors = m.agents.map(r=>{
      const driving=spans.filter(s=>(s.route?s.route===r.id:s.who===r.label) && s.kind==='drive');
      const actions=r.points.filter(e=>e.t>=a && e.t<=b);
      return {row:r, driving:union(driving), arrivals:actions.filter(e=>e.kind==='arrive').length,
        events:actions.length, first:actions[0]?.t??driving[0]?.a};
    }).filter(x=>x.first!=null);
    // Attribute a cycle to the interval in which it finished. Without a
    // recorded start, an arrival still counts but has no measured duration.
    const timed=points.filter(e=>e.cycle).sort((x,y)=>x.cycle.d-y.cycle.d), mid=timed.length>>1;
    const median=timed.length ? (timed[mid].cycle.d+timed[(timed.length-1)>>1].cycle.d)/2 : null;
    return {points, end, longest, waits, held:union(waits), peak, peakAt, parallel, contributors,activity,timed,median,
      arrivals:count('arrive'), reopened:count('back'), blocks:count('block'), changes:count('change','take'),
      calls:count('tool'), files:count('landmark'), distinct:new Set(points.filter(e=>e.op==='arrive').map(e=>e.id)).size};
  }
  return {scale, view, windowAt, ticks, model, report};
})();
