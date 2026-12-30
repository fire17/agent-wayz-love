/* Three ways to see the same map. Each has a layout (where places stand) and a drawing (what they look like). S carries the moment. */
'use strict';

const GREEN = '#17a34a';
const tick = (c, x, y, s, color) => { c.strokeStyle = color; c.lineWidth = s * .34; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(x - s * .55, y + s * .02); c.lineTo(x - s * .12, y + s * .42); c.lineTo(x + s * .6, y - s * .42); c.stroke(); };
const cross = (c, x, y, s, color) => { c.strokeStyle = color; c.lineWidth = s * .34; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - s * .4, y - s * .4); c.lineTo(x + s * .4, y + s * .4); c.moveTo(x + s * .4, y - s * .4); c.lineTo(x - s * .4, y + s * .4); c.stroke(); };
const labelSize = (k, min = 13, max = 25) => clamp(12 / k, min, max);

/* who comes from where: the road that decides when a place can be left for is the one its driver takes */
function mainRoad(S, p, roads = p.roads) {
  const me = S.at(p.id), far = d => { const a = S.at(d); return a && me ? Math.hypot(a.x - me.x, a.y - me.y) : 0; };
  return [...roads].sort((a, b) => (S.g.places.get(b)?.depth || 0) - (S.g.places.get(a)?.depth || 0) || far(a) - far(b))[0];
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
  build() {                                                               // the sleeping town under the roads: always the same one
    const r = seeded('town'), streets = new Path2D(), lanes = new Path2D(), parks = new Path2D(), river = new Path2D(), houses = new Path2D(), [x0, x1, y0, y1] = [-1900, 4200, -1500, 2900];
    const xs = [], ys = [];
    for (let x = x0; x < x1; x += 84 + r() * 86) xs.push(x);
    for (let y = y0; y < y1; y += 70 + r() * 70) ys.push(y);
    const bend = (x, y) => [x + Math.sin(y / 420) * 46 + y * .12, y + Math.sin(x / 520) * 40 - x * .05];
    xs.forEach((x, i) => { const path = i % 5 ? lanes : streets; for (let y = y0; y <= y1; y += 70) { const p = bend(x, y); y === y0 ? path.moveTo(...p) : path.lineTo(...p); } });
    ys.forEach((y, i) => { const path = i % 5 ? lanes : streets; for (let x = x0; x <= x1; x += 80) { const p = bend(x, y); x === x0 ? path.moveTo(...p) : path.lineTo(...p); } });
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
      const v = r(), q = [[xs[i], ys[j]], [xs[i + 1], ys[j]], [xs[i + 1], ys[j + 1]], [xs[i], ys[j + 1]]].map(p => bend(...p));
      if (v < .075) { q.forEach((p, n) => n ? parks.lineTo(...p) : parks.moveTo(...p)); parks.closePath(); }
      else if (v < .55) for (let n = 0; n < 2 + r() * 3; n++) {
        const u = .16 + r() * .52, w = .16 + r() * .5, x = mix(xs[i], xs[i + 1], u), y = mix(ys[j], ys[j + 1], w), [a, b] = bend(x, y);
        houses.rect(a, b, 12 + r() * 20, 10 + r() * 14);
      }
    }
    river.moveTo(x0, 760); river.bezierCurveTo(-300, 420, 300, 980, 900, 640); river.bezierCurveTo(1500, 300, 1900, 900, x1, 300);
    this.town = { streets, lanes, parks, river, houses };
  },
  road(S, a, b, bulge = 0) {
    const compiled = globalThis.LovePaths?.road(1, a, b, bulge); if (compiled) return new Road(compiled);
    const dx = b.x - a.x;
    if (bulge) return new Road(bezier([a.x, a.y], [a.x + dx * .2, a.y + bulge], [b.x - dx * .25, b.y + bulge], [b.x, b.y]));
    const m = Math.max(26, Math.min(dx * .42, 120));
    return new Road(rounded([[a.x, a.y], [b.x - m - Math.min(60, dx * .22), a.y], [b.x - m, b.y], [b.x, b.y]], 40));
  },
  // Work and intent use one road primitive, including the kerb and the lane markings.
  paintRoads(c,roads,thickness=1,night=false) {
    if(globalThis.LovePaint?.paint(c,roads,thickness,night))return;
    const thick = thickness;
    for (const r of roads) { r.line.trace(c, 0, r.birth); c.strokeStyle = night?'#182430':r.way ? 'rgba(92,108,160,.5)' : '#8794ba'; c.lineWidth = (r.way ? 14 : 23) * thick; c.stroke(); }
    for (const r of roads) { r.line.trace(c, 0, r.birth); c.strokeStyle = night?'#516274':r.way ? '#f3f6fd' : '#ffffff'; c.lineWidth = (r.way ? 10 : 18) * thick; c.stroke(); }
    c.setLineDash([9, 11]); for (const r of roads) if (!r.way) { r.line.trace(c, 0, r.birth); c.strokeStyle = night?'#93a3b5':'#c3cce2'; c.lineWidth = 2; c.stroke(); } c.setLineDash([]);
    for (const r of roads) if (r.dream > 0) { r.line.trace(c, 0, r.dream); c.strokeStyle = r.way ? 'rgba(112,224,160,.45)' : 'rgba(96,220,150,.8)'; c.lineWidth = r.way ? 8 : 14; c.stroke(); }
    for (const r of roads) if (r.drive > 0) { r.line.trace(c, 0, r.drive); c.strokeStyle = r.ink || (r.bad ? '#e5484d' : night?'#39dffe':GREEN); c.lineWidth = 14*thick; c.stroke(); }
  },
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
    c.save();c.scale(scale,scale);
    c.lineCap='round';c.lineJoin='round';
    for(let i=Math.floor((l/scale-x0)/w);i<=(r/scale-x0)/w;i++){
      for(let j=Math.floor((t/scale-y0)/h);j<=(b/scale-y0)/h;j++){
        c.save();
        const x=x0+w*i,y=y0+h*j;
        c.beginPath();c.rect(x-.7,y-.7,w+1.4,h+1.4);c.clip();
        c.translate(x+(i%2?w:0),y+(j%2?h:0));c.scale(i%2?-1:1,j%2?-1:1);c.translate(-x0,-y0);
        c.fillStyle='#c2e4c4';c.fill(T.parks);
        if(cam.k>.3){c.fillStyle='#d1d9e8';c.fill(T.houses);}
        c.strokeStyle='#a5d2f3';c.lineWidth=74;c.stroke(T.river);
        c.strokeStyle='#eef2f9';c.lineWidth=7;c.stroke(T.lanes);
        c.strokeStyle='#f8fafe';c.lineWidth=15;c.stroke(T.streets);
        c.restore();
      }
    }
    c.restore();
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
    const tints = ['#ffd166', '#ff9fb2', '#8ecaff', '#c4a7ff', '#ffb37a', '#7fe0d2', '#f3a6e8', '#b9d66b'];
    const titles = [], activeAreas = new Set();
    const districtLabels=globalThis.labelViews?.native(S);
    if(districtLabels&&cam.k>=.34){
      for(const p of S.g.places.values()){
        if(p.in && ['drive','step'].includes(S.story.latest(p.id,S.t)?.op))activeAreas.add(p.in);
      }
    }
    for (const a of S.areas) {
      const hull = a.places.map(id => S.at(id)).filter(Boolean); if (!hull.length) continue;
      const k = Math.max(...a.places.map(id => S.birth(id))); if (k <= 0) continue;
      const x0 = Math.min(...hull.map(p => p.x)) - 74, x1 = Math.max(...hull.map(p => p.x)) + 74, y0 = Math.min(...hull.map(p => p.y)) - 52, y1 = Math.max(...hull.map(p => p.y)) + 64;
      c.globalAlpha = (night?.1:.34) * k; c.fillStyle = tints[a.order % tints.length]; box(c, x0, y0, x1 - x0, y1 - y0, 46); c.fill(); c.globalAlpha = k;
      c.globalAlpha = 1;
      const at=globalThis.labelViews?labelViews.heading(S,x0,x1,y0,y1):
        (!S.story.board||cam.k>=.34?[(x0+x1)/2,y0-2]:null);
      if(at)titles.push([a.title,...at,k,activeAreas.has(a.id),x0,x1]);
    }

    const roads = S.roads((a, b, bulge) => this.road(S, a, b, bulge));
    this.paintRoads(c,roads,S.story.board?Math.max(1,.26/cam.k):1,night);
    for (const r of roads) if (r.shut) { const p = r.line.point(.62); c.save(); c.translate(p.x, p.y); c.rotate(p.angle + Math.PI / 2); c.fillStyle = '#fff'; box(c, -17, -6, 34, 12, 3); c.fill(); c.fillStyle = '#e5484d'; for (let i = -1; i < 3; i++) { c.beginPath(); c.moveTo(i * 11 - 8, 6); c.lineTo(i * 11 - 2, -6); c.lineTo(i * 11 + 4, -6); c.lineTo(i * 11 - 2, 6); c.fill(); } c.restore(); }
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

    for (const [id, m] of S.starts) { const e = S.g.maps.find(q => q.id === id); if (!e?.end || S.birth(e.end) <= 0 && S.live === false && S.g.places.size === 0) continue; c.fillStyle = 'rgba(40,120,255,.2)'; c.beginPath(); c.arc(m.x, m.y, 25 + Math.sin(S.now * 2.4) * 3, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(m.x, m.y, 14, 0, 7); c.fill(); c.fillStyle = '#2a7bff'; c.beginPath(); c.arc(m.x, m.y, 9.5, 0, 7); c.fill(); }

    for (const p of S.places) {
      const { x, y } = S.at(p.id), k = S.birth(p.id), st = S.life(p.id), end = S.ends.has(p.id), R = (end ? 25 : 16) * k; if (k <= 0) continue;
      const done = st.state === 'arrived', pop = done && st.since < .5 ? 1 + Math.sin(st.since / .5 * Math.PI) * .32 : 1;
      c.globalAlpha = S.fade(p.id);
      if(S.story.board&&cam.k<.18){
        // Cap the dot in world units so crowded stops can still separate.
        const dot=Math.max(R,Math.min(2.9/cam.k,55))*pop;
        c.fillStyle=done?GREEN:st.state==='blocked'?'#e5484d':st.state==='driving'?'#215ed1':'#91a3ba';
        c.strokeStyle='white';c.lineWidth=.85/cam.k;
        c.beginPath();c.arc(x,y,dot,0,7);c.fill();c.stroke();
        c.globalAlpha=1;continue;
      }
      c.fillStyle = 'rgba(30,42,86,.22)'; c.beginPath(); c.ellipse(x, y + R * .9, R * .95, R * .4, 0, 0, 7); c.fill();
      c.fillStyle = done ? GREEN : st.state === 'blocked' ? '#e5484d' : '#fff'; c.strokeStyle = done ? '#0d7a36' : st.state === 'blocked' ? '#a11f27' : st.dream >= 1 ? '#3ecb80' : '#5b6aa0'; c.lineWidth = 4.5;
      c.beginPath(); c.arc(x, y, R * pop, 0, 7); c.fill(); c.stroke();
      if (st.state === 'driving') { c.strokeStyle = GREEN; c.lineWidth = 5; c.beginPath(); c.arc(x, y, R, -Math.PI / 2, -Math.PI / 2 + st.drive * Math.PI * 2); c.stroke(); }
      if (done) tick(c, x, y, R * .8, '#fff'); else if (st.state === 'blocked') cross(c, x, y, R * .8, '#fff');
      else if (end) { c.fillStyle = '#26345f'; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) c.fillRect(x - 10.5 + i * 7, y - 10.5 + j * 7, 7, 7); }
      if (S.pick === p.id || S.hover === p.id) { c.strokeStyle = '#ffb703'; c.lineWidth = 4; c.beginPath(); c.arc(x, y, R + 7, 0, 7); c.stroke(); }
      if (cam.k > .3 || end) signs.push({ text: p.title, x, y, r: R + 3, size: labelSize(cam.k) * (end ? 1.12 : 1), weight: end ? 700 : 600, color: night?(done?'#aaf4d7':'#f3f6fc'):done ? '#0b6b31' : '#1d2a55', width: 150 * Math.max(1, labelSize(cam.k) / 17), halo: night?'#152434':'rgba(255,255,255,.94)', alpha: S.fade(p.id) * k * (globalThis.labelViews?.native(S)?labelViews.streets(cam.k):1) });
      c.globalAlpha = 1;
    }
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
  tunnel(a, b, bulge = 0) {
    const compiled = globalThis.LovePaths?.road(2, a, b, bulge, seeded(Math.round(a.x) + '/' + Math.round(b.x))()); if (compiled) return new Road(compiled);
    const dy = b.y - a.y, r = seeded(Math.round(a.x) + '/' + Math.round(b.x)), w = (r() - .5) * 46;
    const pts = bezier([a.x, a.y], [a.x + w + bulge, a.y + dy * .52], [b.x - w + bulge, b.y - dy * .5], [b.x, b.y], 30);
    return new Road(pts);
  },
  cave(c, x, y, rx, ry, seed) {
    const r = seeded(seed), n = 11, pts = [];
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, k = .9 + r() * .2; pts.push([x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k]); }
    c.beginPath();
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; i ? c.quadraticCurveTo(a[0], a[1], m[0], m[1]) : (c.moveTo((pts[n - 1][0] + a[0]) / 2, (pts[n - 1][1] + a[1]) / 2), c.quadraticCurveTo(a[0], a[1], m[0], m[1])); }
    c.closePath();
  },
  draw(c, S) {
    const { cam, view, g } = S, [, top] = cam.screen(0, 0, view);
    const sky = c.createLinearGradient(0, top - 420 * cam.k, 0, top); sky.addColorStop(0, '#9fd4ee'); sky.addColorStop(1, '#e9f5e4'); c.fillStyle = sky; c.fillRect(0, 0, S.w, S.h);
    S.enter(c);
    const [x0] = cam.world(0, 0, view), [x1, y1] = cam.world(S.w, S.h, view);
    // earth, layer under layer
    const layers = [['#8a5230', 0], ['#743f2c', 120], ['#5d312b', 330], ['#47262c', 590], ['#341d2b', 900], ['#251627', 1300]];
    for (const [color, y] of layers) {
      if (y > y1) break;
      c.fillStyle = color; c.beginPath(); c.moveTo(x0, y1 + 50);
      for (let x = Math.floor(x0 / 40) * 40; x <= x1 + 40; x += 40) c.lineTo(x, y + (y ? Math.sin(x / 210 + y) * 16 + Math.sin(x / 83 + y * 2) * 7 : 0));
      c.lineTo(x1 + 40, y1 + 50); c.closePath(); c.fill();
    }
    const r = seeded('stones');
    for (let i = 0; i < 230; i++) { const x = -1400 + r() * 4600, y = 26 + r() * 1700, s = 3 + r() * 9; if (x < x0 || x > x1 || y > y1) { r(); r(); continue; } c.fillStyle = `rgba(${r() > .5 ? '255,220,180' : '20,8,16'},.13)`; c.beginPath(); c.ellipse(x, y, s * 1.3, s, r() * 3, 0, 7); c.fill(); }

    const titles = [];
    for (const a of S.areas) {                                            // rooms of the nest
      const hull = a.places.map(id => S.at(id)).filter(Boolean), k = Math.max(0, ...a.places.map(id => S.birth(id))); if (!hull.length || k <= 0) continue;
      const ax = Math.min(...hull.map(p => p.x)) - 98, bx = Math.max(...hull.map(p => p.x)) + 98, ay = Math.min(...hull.map(p => p.y)) - 62, by = Math.max(...hull.map(p => p.y)) + 58;
      c.globalAlpha = .13 * k; c.fillStyle = '#ffd9a0'; box(c, ax, ay, bx - ax, by - ay, 60); c.fill();
      c.globalAlpha = 1; titles.push([a.title, (ax + bx) / 2, ay + 1, k]);
    }

    // the words are the grass, and every word has roots down to what it asked for
    const cover = S.cover;
    for (const ph of S.story.phrases) {
      const msg = S.story.messages[ph.msg]; if (S.t < msg.s) continue;
      const x = this.blade(S, ph.n), how = cover.get(ph.n)?.how || 'open', grow = ease((S.t - msg.s - (ph.a / msg.text.length) * (msg.typed - msg.s)) / .5), h = (24 + Math.min(34, (ph.b - ph.a) * .42)) * grow, sway = Math.sin(S.now * 1.6 + ph.n) * 3;
      if (grow <= 0) continue;
      for (const id of cover.get(ph.n)?.places || []) {
        const p = S.at(id), k = S.birth(id); if (!p || k <= 0) continue;
        const hot = S.hot.has(ph.n) || S.pick === id || S.hover === id, line = new Road(bezier([x, 2], [x, p.y * .45], [p.x, p.y * .4], [p.x, p.y - 20], 16));
        line.trace(c, 0, k); c.strokeStyle = hot ? '#fff3c4' : how === 'said' ? 'rgba(190,226,130,.17)' : 'rgba(255,214,150,.13)'; c.lineWidth = hot ? 3 : 1.5; c.stroke();
      }
      c.fillStyle = S.hot.has(ph.n) ? '#fff3a0' : { said: '#3f9b2f', meant: '#9ac43c', aside: '#b9b48f', open: '#e5533d' }[how];
      const w = clamp(560 / S.story.phrases.length, 2.2, 7);
      c.beginPath(); c.moveTo(x - w, 3); c.quadraticCurveTo(x - w * .4, -h * .6, x + sway, -h); c.quadraticCurveTo(x + w * .7, -h * .5, x + w, 3); c.fill();
    }

    const roads = S.roads((a, b, bulge) => this.tunnel(a, b, bulge));
    const rooms = S.places.map(p => { const at = S.at(p.id), end = S.ends.has(p.id), size = labelSize(cam.k, 13, 21); return { p, x: at.x, y: at.y, k: S.birth(p.id), st: S.life(p.id), end, rx: (end ? 100 : 70) * Math.max(1, size / 17), ry: (end ? 48 : 34) * Math.max(1, size / 17), size }; }).filter(r => r.k > 0);
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const r of roads) { r.line.trace(c, 0, r.birth); c.strokeStyle = 'rgba(24,8,16,.42)'; c.lineWidth = r.way ? 21 : 35; c.stroke(); }
    for (const q of rooms) { this.cave(c, q.x, q.y + 2, (q.rx + 6) * q.k, (q.ry + 6) * q.k, q.p.id); c.fillStyle = 'rgba(24,8,16,.42)'; c.fill(); }
    for (const r of roads) { r.line.trace(c, 0, r.birth); c.strokeStyle = r.way ? '#a98261' : '#eccf98'; c.lineWidth = r.way ? 14 : 27; c.stroke(); }
    for (const r of roads) if (r.dream > 0) { r.line.trace(c, 0, r.dream); c.strokeStyle = r.way ? 'rgba(178,226,140,.55)' : '#c4e39b'; c.lineWidth = r.way ? 10 : 22; c.stroke(); }
    for (const r of roads) if (r.drive > 0) { r.line.trace(c, 0, r.drive); c.strokeStyle = r.bad ? '#cf5541' : '#79b53b'; c.lineWidth = 21; c.stroke(); }
    for (const r of roads) if (r.shut) { const p = r.line.point(.64), s = seeded('rock' + p.x); for (let i = 0; i < 9; i++) { c.fillStyle = i % 2 ? '#5d312b' : '#7b4733'; c.beginPath(); c.ellipse(p.x + (s() - .5) * 30, p.y + (s() - .5) * 24, 6 + s() * 5, 5 + s() * 4, s() * 3, 0, 7); c.fill(); } }
    for (const r of roads) if (r.label && r.birth > .9 && cam.k > .6) { const p = r.line.point(r.way ? .5 : .3); say(c, r.label, p.x, p.y, { size: labelSize(cam.k, 11, 17), color: '#ffe6bf', weight: 600, halo: 'rgba(40,18,24,.9)' }); }

    for (const q of rooms) {
      const done = q.st.state === 'arrived', pop = done && q.st.since < .5 ? 1 + Math.sin(q.st.since / .5 * Math.PI) * .12 : 1;
      c.globalAlpha = S.fade(q.p.id);
      this.cave(c, q.x, q.y, q.rx * q.k * pop, q.ry * q.k * pop, q.p.id);
      c.fillStyle = q.st.state === 'blocked' ? '#e39a83' : q.st.dream >= 1 ? '#d3eab0' : '#f3dbab'; c.fill();
      if (done || q.st.state === 'driving') {                              // green rises from the floor of the room
        c.save(); c.clip(); const level = done ? 1 : q.st.drive * .8, y = q.y + q.ry * 1.15 - level * q.ry * 2.4;
        c.fillStyle = '#8fc749'; c.beginPath(); c.moveTo(q.x - q.rx * 1.3, q.y + q.ry * 1.4);
        for (let i = 0; i <= 12; i++) c.lineTo(q.x - q.rx * 1.3 + i / 12 * q.rx * 2.6, y + (done ? 0 : Math.sin(i * 1.1 + S.now * 3) * 3));
        c.lineTo(q.x + q.rx * 1.3, q.y + q.ry * 1.4); c.closePath(); c.fill(); c.restore();
      }
      if (S.pick === q.p.id || S.hover === q.p.id) { this.cave(c, q.x, q.y, q.rx * q.k * pop, q.ry * q.k * pop, q.p.id); c.strokeStyle = '#fff6cf'; c.lineWidth = 4; c.stroke(); }
      if (q.end) for (let i = 0; i < 5; i++) { c.fillStyle = '#fffaf0'; c.beginPath(); c.ellipse(q.x + (i - 2) * 17, q.y + q.ry * .66, 6, 4.4, .3, 0, 7); c.fill(); }
      if (q.k > .5 && (cam.k > .33 || q.end)) say(c, q.p.title, q.x, q.y - (q.end ? 7 : 0), { size: q.size * (q.end ? 1.15 : 1), weight: q.end ? 700 : 600, color: '#2c1520', width: q.rx * 1.66, most: 3 });
      c.globalAlpha = 1;
    }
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
  track(a, b, bulge = 0) {
    const compiled = globalThis.LovePaths?.road(3, a, b, bulge); if (compiled) return new Road(compiled);
    if (bulge) { const y = b.y + Math.sign(bulge) * (18 + Math.abs(bulge) * .16), x = Math.min(b.x - 30, a.x + 26); return new Road(rounded([[a.x, a.y], [a.x + 8, a.y], [x, y], [Math.max(x + 2, b.x - 24), y], [b.x, b.y]], 12)); }
    const dy = b.y - a.y, dx = Math.max(10, b.x - a.x), run = Math.min(Math.abs(dy) * .42, dx - 14), turn = a.x + Math.min(12, dx * .1);
    if (Math.abs(dy) < 2) return new Road([[a.x, a.y], [b.x, b.y]]);
    return new Road(rounded([[a.x, a.y], [turn, a.y], [turn + Math.max(6, run), b.y], [b.x, b.y]], 20));
  },
  draw(c, S) {
    const { cam, view } = S, hue = p => this.hues[(S.g.areas.get(p?.in)?.order ?? 6) % this.hues.length];
    c.fillStyle = '#17153a'; c.fillRect(0, 0, S.w, S.h);
    S.enter(c);
    const [x0, y0] = cam.world(view.x, 0, view), [x1, y1] = cam.world(S.w, S.h, view), step = cam.k > .8 ? 5 : cam.k > .36 ? 10 : 20;
    for (let m = 0; m * this.px <= Math.max(x1, 0) && m < 400; m += step) {
      const x = m * this.px; if (x < x0 - 40) continue;
      c.strokeStyle = 'rgba(160,168,255,.13)'; c.lineWidth = 1 / cam.k; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke();
      const [, ty] = cam.world(0, view.y + view.h - (S.story.board ? 40 : 6), view); say(c, m ? `${m} min` : 'leave', x, ty, { size: 12 / cam.k, color: '#a5abe0', weight: 500 });
    }
    const tags = [], signs = [];
    for (const a of S.areas) {
      const first = a.places.map(id => S.at(id)).filter(Boolean).sort((p, q) => p.x - q.x)[0], k = Math.max(0, ...a.places.map(id => S.birth(id))); if (!first || !k) continue;
      const left = Math.min(...a.places.map(id => S.at(id)?.from ?? Infinity)) - 16; c.globalAlpha = k; c.fillStyle = this.hues[a.order % this.hues.length];
      c.font = `700 ${labelSize(cam.k, 14, 23)}px ${FACE}`; const w = c.measureText(a.title).width + 22, h = labelSize(cam.k, 14, 23) * 1.75;
      c.globalAlpha = 1; tags.push([a, left, first.y, w, h, k]);
    }
    const roads = S.roads((a, b, bulge) => this.track(a, b, bulge));
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const r of roads) { r.line.trace(c, 0, r.birth); c.strokeStyle = '#17153a'; c.lineWidth = 17; c.stroke(); r.line.trace(c, 0, r.birth); c.globalAlpha = r.way ? .22 : .42; c.strokeStyle = hue(r.to); c.lineWidth = r.way ? 5 : 9; if (r.way) c.setLineDash([3, 11]); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; }
    for (const r of roads) if (r.dream > 0) { r.line.trace(c, 0, r.dream); c.strokeStyle = 'rgba(110,240,165,.75)'; c.lineWidth = r.way ? 3 : 5; c.stroke(); }
    for (const r of roads) if (r.drive > 0) { r.line.trace(c, 0, r.drive); c.strokeStyle = r.bad ? '#ff5a5f' : hue(r.to); c.lineWidth = 11; c.stroke(); r.line.trace(c, 0, r.drive); c.strokeStyle = r.bad ? '#ffd0d0' : '#5cf09b'; c.lineWidth = 4; c.stroke(); }

    for (const [a, left, y, w, h, k] of tags) { c.globalAlpha = k; c.fillStyle = '#17153a'; box(c, left - w - 4, y - h / 2 - 4, w + 8, h + 8, 10); c.fill(); c.fillStyle = this.hues[a.order % this.hues.length]; box(c, left - w, y - h / 2, w, h, 7); c.fill(); say(c, a.title, left - w / 2, y + 1, { size: labelSize(cam.k, 14, 23), weight: 700, color: '#17153a' }); c.globalAlpha = 1; }
    const now = S.clock();                                                 // the moment itself: everything that drives, drives on this line
    if (now != null) { const x = now * this.px; c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1.6 / cam.k; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke(); }

    for (const p of S.places) {
      const at = S.at(p.id), k = S.birth(p.id), st = S.life(p.id), end = S.ends.has(p.id), R = (end ? 17 : 10.5) * k; if (k <= 0) continue;
      const done = st.state === 'arrived', pop = done && st.since < .5 ? 1 + Math.sin(st.since / .5 * Math.PI) * .4 : 1; c.globalAlpha = S.fade(p.id);
      if (done && st.since < .9) { c.strokeStyle = `rgba(92,240,155,${.8 * (1 - st.since / .9)})`; c.lineWidth = 3; c.beginPath(); c.arc(at.x, at.y, R + st.since * 46, 0, 7); c.stroke(); }
      c.fillStyle = done ? '#2fce78' : st.state === 'blocked' ? '#ff5a5f' : st.dream >= 1 ? '#c8f7da' : '#fff'; c.strokeStyle = done ? '#d5ffe5' : hue(p); c.lineWidth = done ? 3 : 5;
      c.beginPath(); c.arc(at.x, at.y, R * pop, 0, 7); c.fill(); c.stroke();
      if (done) tick(c, at.x, at.y, R * .85, '#0c3a22'); else if (st.state === 'blocked') cross(c, at.x, at.y, R * .85, '#fff');
      if (S.pick === p.id || S.hover === p.id) { c.strokeStyle = '#ffe066'; c.lineWidth = 3; c.beginPath(); c.arc(at.x, at.y, R + 8, 0, 7); c.stroke(); }
if (cam.k > .3 || end) signs.push({ text: p.title, x: at.x, y: at.y, r: R + 3, up: !at.flip, size: labelSize(cam.k, 13, 23) * (end ? 1.12 : 1), weight: end ? 700 : 500, color: done ? '#a9f5c8' : '#eceeff', width: 132 * Math.max(1, labelSize(cam.k, 13, 23) / 17), halo: 'rgba(23,21,58,.92)', alpha: S.fade(p.id) * k });
      c.globalAlpha = 1;
    }
    names(c, signs);
    S.drivers(c, roads, this.look, 1.35, { stop: 4, orbit: [26, 26] });
    S.leave(c);
  },
};

const WORLDS = [Streets, Nest, Lines];
