/* Three ways to see the same map. Each has a layout (where places stand) and a drawing (what they look like). S carries the moment. */
'use strict';

const GREEN = '#17a34a';
const tick = (c, x, y, s, color) => { c.strokeStyle = color; c.lineWidth = s * .34; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(x - s * .55, y + s * .02); c.lineTo(x - s * .12, y + s * .42); c.lineTo(x + s * .6, y - s * .42); c.stroke(); };
const cross = (c, x, y, s, color) => { c.strokeStyle = color; c.lineWidth = s * .34; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - s * .4, y - s * .4); c.lineTo(x + s * .4, y + s * .4); c.moveTo(x + s * .4, y - s * .4); c.lineTo(x - s * .4, y + s * .4); c.stroke(); };
const labelSize = (k, min = 13, max = 25) => clamp(12 / k, min, max);

/* who comes from where: the road that decides when a place can be left for is the one its driver takes */
function mainRoad(S,p,roads=p.roads){return LoveDrive.draw.mainRoad(S,p,roads)
}

/* ═══ Streets ═══════════════════════════════════════════════════════════════ */

const Streets = {
  id: 'streets', name: 'Streets', driver: 'genie',
  look: { tiers: [['#2f9bff', '#0b4f9e', '#cfe8ff'], ['#8a5cf6', '#4c2a9b', '#e6dcff'], ['#ff7a1a', '#9c3d00', '#ffe3c7']], shade: 'rgba(23,37,84,.18)', eye: '#101936', core: '#fff', ant: '#1a2140', load: '#ffd54a' },
  layout(S, g) {
    const { spots, blocks } = districts(g, { along: 184, across: 104, gap: 42, mapGap: 150 });
    const out = new Map(); for (const [id, s] of spots) out.set(id, { x: s.u, y: s.v });
    const starts = new Map(g.maps.filter(m => m.box).map(m => [m.id, { x: -170, y: m.box.v + m.box.height / 2 }]));
    return { spots: out, blocks, starts };
  },
  town: null,
  build(){this.town=LoveDrive.draw.town()},
  road(S,a,b,bulge=0){return LoveDrive.draw.road(a,b,bulge)},
  backdrop(c,S) {
    const {cam,view}=S,T=this.town;
    // Reflect adjacent tiles at their edges. Bound the number of tiles at continental scales.
    const scale=1,w=4600,h=3300,x0=-1230,y0=-960;
    const [l,t]=cam.world(0,0,view),[r,b]=cam.world(S.w,S.h,view);
    if(![l,t,r,b].every(Number.isFinite))return;
    if(cam.k<=.24){
      // Render the distant blocks once. Each scale stays anchored to the same
      // world origin as it fades into its neighbour, including during a pinch.
      if(!this.tiles){
        const tile=document.createElement('canvas'),g=tile.getContext('2d');
        tile.width=w*.48;tile.height=h*.48;
        for(const i of [0,1])for(const j of [0,1]){
          g.save();g.scale(.24,.24);g.translate(i*w,j*h);
          g.beginPath();g.rect(0,0,w,h);g.clip();g.translate(i*w,j*h);
          g.scale(i?-1:1,j?-1:1);g.translate(-x0,-y0);
          g.fillStyle='#dfe6f1';g.fillRect(x0,y0,w,h);
          g.fillStyle='#c2e4c4';g.fill(T.parks);
          for(const [path,color,width] of [[T.river,'#a5d2f3',74],[T.lanes,'#eef2f9',7],[T.streets,'#f8fafe',15]]){
            g.strokeStyle=color;g.lineWidth=width;g.stroke(path);
          }
          g.restore();
        }
        this.tiles=tile;
      }
      const level=Math.max(0,Math.log(.18/cam.k)/Math.log(4)),i=Math.floor(level);
      const pattern=this.pattern ||= c.createPattern(this.tiles,'repeat');
      c.save();
      for(const [z,alpha] of [[i,1],[i+1,clamp((level-i-.54)/.46)]]){
        if(!alpha)continue;
        pattern.setTransform(new DOMMatrix().scale(4**z).translate(x0,y0).scale(1/.24));
        c.globalAlpha=alpha;c.fillStyle=pattern;c.fillRect(l-1,t-1,r-l+2,b-t+2);
      }
      c.globalAlpha=.43*clamp(1-cam.k/.24);
      c.fillStyle='#eff3f7';c.fillRect(l-1,t-1,r-l+2,b-t+2);
      c.restore();return;
    }
    LoveDrive.draw.tiles(c,T,l,t,r,b,cam.k)
  },
  draw(c, S) {
    if (!this.town) this.build();
    const { cam, view, g } = S;
    const experiment=globalThis.evolutionMode?.get(),night=experiment?.night();
    if(night)experiment.nightGround(c,S);
    else {c.fillStyle = '#dfe6f1'; c.fillRect(0, 0, S.w, S.h);}
    S.enter(c);
    if(!night)this.backdrop(c,S);
    c.lineCap = 'round'; c.lineJoin = 'round';

    // neighbourhoods
    const titles = [], activeAreas = new Set();
    const districtLabels=globalThis.labelViews?.native(S);
    if(districtLabels&&cam.k>=.34){
      for(const p of S.g.places.values()){
        if(p.in && ['drive','step'].includes(S.story.latest(p.id,S.t)?.op))activeAreas.add(p.in);
      }
    }
    LoveDrive.draw.districts(c,S,0,night,titles,activeAreas)
    LoveDrive.draw.begin()
    const roads = S.roads((a,b,bulge)=>this.road(S,a,b,bulge))
    LoveDrive.draw.strokes(c,S,roads,night)
    const signs = [], others = [], size=labelSize(cam.k, 16, 30)*1.12;
    const reserved=S.titleKeep?names.keep.concat(S.titleKeep):names.keep;
    for (const [text, center, y, k, active, left, right] of titles) {
      const bounds=spread(c,text,center,y,size);
      const x=districtLabels?labelViews.clearTitle(S,center,y,center-bounds[0],size*.6,left,right,reserved):center;
      c.globalAlpha=k;
      say(c,text,x,y,{size,weight:700,color:night?(active?'#68eaff':'#ceddeb'):active?'#085dd3':'#33406b',halo:night?'#1b2837':'rgba(238,242,251,.95)'});
      c.globalAlpha=1;
      others.push([bounds[0]+x-center,bounds[1],bounds[2]+x-center,bounds[3]]);
    }
    S.regionTitles=others.slice();
    for (const r of roads) if (r.label && r.birth > .9 && cam.k > .55) { const p = r.line.point(.5); others.push(spread(c, r.label, p.x, p.y, labelSize(cam.k, 11, 17))); say(c, r.label, p.x, p.y, { size: labelSize(cam.k, 11, 17), color: night?'#ccdaea':'#4a5789', weight: 600, halo: night?'#1c2935':'#f6f8ff' }); }

    LoveDrive.draw.mapStarts(c,S)
    LoveDrive.draw.markers(c,S,signs,night)
    names(c, signs, others);
    S.drivers(c, roads, this.look, 1.6, { stop: 14, orbit: [34, 26] });
    S.leave(c);
  },
};

/* ═══ Nest ══════════════════════════════════════════════════════════════════ */

const Nest = {
  id: 'nest', name: 'Nest', driver: 'ant',
  look: { tiers: [['#58b7ff', '#1b5e9a', '#dbf0ff'], ['#b583f5', '#5f36a3', '#efe2ff'], ['#ff9640', '#a84a08', '#ffe9d2']], shade: 'rgba(0,0,0,.18)', eye: '#22121a', core: '#fff', ant: '#21121a', load: '#6fae35' },
  layout(S, g) {
    const { spots, blocks } = districts(g, { along: 142, across: 166, gap: 26, mapGap: 170 });
    const out = new Map(); for (const [id, s] of spots) out.set(id, { x: s.v, y: 175 + s.u });
    const starts = new Map(g.maps.filter(m => m.box).map(m => [m.id, { x: m.box.v + m.box.height / 2, y: 0 }]));
    const right = Math.max(600, ...[...out.values()].map(p => p.x + 90)), left = Math.min(0, ...[...out.values()].map(p => p.x - 90));
    return { spots: out, blocks, starts, left, right };
  },
  blade(S, n) { const w = Math.max(700, S.L.right - S.L.left), total = S.story.phrases.length, mid = (S.L.left + S.L.right) / 2; return mid - w / 2 + (n - .5) / total * w; },
  tunnel(a,b,bulge=0){return LoveDrive.draw.road(a,b,bulge,1)},
  draw(c, S) {
    const { cam, view, g } = S, [, top] = cam.screen(0, 0, view);
    const sky = c.createLinearGradient(0, top - 420 * cam.k, 0, top); sky.addColorStop(0, '#9fd4ee'); sky.addColorStop(1, '#e9f5e4'); c.fillStyle = sky; c.fillRect(0, 0, S.w, S.h);
    S.enter(c);
    const [x0] = cam.world(0, 0, view), [x1, y1] = cam.world(S.w, S.h, view);
    LoveDrive.draw.ground(c,x0,x1,y1)
    const titles = [];
    LoveDrive.draw.districts(c,S,1,false,titles)
    LoveDrive.draw.wordRoots(c,S)
    LoveDrive.draw.begin()
    const roads = S.roads((a, b, bulge) => this.tunnel(a, b, bulge));
    c.lineCap='round';c.lineJoin='round'
    LoveDrive.draw.strokes(c,S,roads,false,1,true)
    LoveDrive.draw.markers(c,S,null,false,1,true)
    LoveDrive.draw.strokes(c,S,roads,false,1)
    for (const r of roads) if (r.label && r.birth > .9 && cam.k > .6) { const p = r.line.point(r.way ? .5 : .3); say(c, r.label, p.x, p.y, { size: labelSize(cam.k, 11, 17), color: '#ffe6bf', weight: 600, halo: 'rgba(40,18,24,.9)' }); }

    LoveDrive.draw.markers(c,S,null,false,1)
    for (const [text, x, y, k] of titles) { c.globalAlpha = k; say(c, text, x, y, { size: labelSize(cam.k, 15, 28) * 1.1, weight: 700, color: '#ffdca8', halo: 'rgba(48,22,26,.92)' }); c.globalAlpha = 1; }
    S.drivers(c, roads, this.look, 1.15, { stop: 56, orbit: [84, 46], swarm: true });
    S.leave(c);
  },
};

/* ═══ Lines ═════════════════════════════════════════════════════════════════ */

const Lines = {
  id: 'lines', name: 'Lines', driver: 'light',
  look: { tiers: [['#7cd0ff', '#1f5f90', '#e2f5ff'], ['#cfa8ff', '#5a33a3', '#f3eaff'], ['#ffb066', '#9c4a0c', '#fff0de']], shade: 'rgba(0,0,0,.3)', eye: '#0f1230', core: '#ffffff', ant: '#e9ecff', load: '#52e08f' },
  hues: ['#ff6f61', '#ffc53d', '#4cbcff', '#b794ff', '#ff8fcf', '#ff9d4d', '#8ea2ff', '#e6e0c8'],
  px: 27,
  layout(S, g) {
    const phase = S.story.again && S.t >= S.story.again.s ? S.story.again.plan : S.story.plan && S.t >= S.story.driveStart ? S.story.plan : (g.plan ||= schedule(g, p => WORK[p.size]));
    const spare = g.plan ||= schedule(g, p => WORK[p.size]), time = id => phase.times.get(id) || spare.times.get(id) || { s: 0, e: 4 };
    const out = new Map(), starts = new Map(), blocks = []; let y = 0;
    for (const m of g.maps) {
      const mine = [...g.places.values()].filter(p => p.map === m.id); if (!mine.length) continue;
      const top = y, keys = [...new Set(mine.map(p => p.in || '·'))].sort((a, b) => Math.min(...mine.filter(p => (p.in || '·') === a).map(p => time(p.id).s)) - Math.min(...mine.filter(p => (p.in || '·') === b).map(p => time(p.id).s)));
      for (const key of keys) {
        const ps = mine.filter(p => (p.in || '·') === key).sort((a, b) => time(a.id).s - time(b.id).s), rows = [];
        for (const p of ps) {
          const r = time(p.id); let i = rows.findIndex(end => end <= r.s + 1e-6); if (i < 0) i = rows.push(0) - 1;
          rows[i] = r.e; out.set(p.id, { x: r.e * this.px, y: y + i * 92, from: r.s * this.px, flip: ps.indexOf(p) % 2 });
        }
        if (g.areas.has(key)) blocks.push({ id: key, title: g.areas.get(key).title, order: g.areas.get(key).order, places: ps.map(p => p.id), y0: y, rows: rows.length });
        y += rows.length * 92 + 26;
      }
      starts.set(m.id, { x: Math.min(...mine.map(p => time(p.id).s)) * this.px, y: (top + y - 118) / 2 }); y += 70;
    }
    return { spots: out, blocks, starts, bottom: y - 90, total: phase.total };
  },
  track(a,b,bulge=0){return LoveDrive.draw.road(a,b,bulge,2)},
  draw(c, S) {
    const { cam, view } = S, hue = p => this.hues[(S.g.areas.get(p?.in)?.order ?? 6) % this.hues.length];
    c.fillStyle = '#17153a'; c.fillRect(0, 0, S.w, S.h);
    S.enter(c);
    const [x0, y0] = cam.world(view.x, 0, view), [x1, y1] = cam.world(S.w, S.h, view);
    LoveDrive.draw.grid(c,S,this.px,x0,x1,y0,y1)
    const signs=[];
    LoveDrive.draw.begin()
    const roads = S.roads((a, b, bulge) => this.track(a, b, bulge));
    c.lineCap = 'round'; c.lineJoin = 'round';
    LoveDrive.draw.strokes(c,S,roads,false,2)
    LoveDrive.draw.districts(c,S,2,false)
    const now=S.clock()
    if(now!=null)LoveDrive.draw.grid(c,S,this.px,x0,x1,y0,y1,now)
    LoveDrive.draw.markers(c,S,signs,false,2)
    names(c, signs);
    S.drivers(c, roads, this.look, 1.35, { stop: 4, orbit: [26, 26] });
    S.leave(c);
  },
};

const WORLDS = [Streets, Nest, Lines];
