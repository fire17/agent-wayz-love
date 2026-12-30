/* What the three worlds share: a camera, roads as measured lines, and the drivers. */
'use strict';

const seeded = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
const RTL = { test: s => (String(s).match(/[\u0590-\u06ff]/g) || []).length > (String(s).match(/[A-Za-z\u00c0-\u024f]/g) || []).length };          // he mixes both languages: the one there is more of decides

/* ── roads ──────────────────────────────────────────────────────────────── */

class Road {
  constructor(points) {
    this.p = points; this.at = [0];
    for (let i = 1; i < points.length; i++) this.at.push(this.at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    this.length = this.at[this.at.length - 1] || 1;
  }
  point(k) {
    const d = clamp(k) * this.length;
    let i = 1;
    while (i < this.at.length - 1 && this.at[i] < d) i++;
    const a = this.p[i - 1], b = this.p[i] || a, u = (d - this.at[i - 1]) / Math.max(1e-6, this.at[i] - this.at[i - 1]);
    return { x: mix(a[0], b[0], u), y: mix(a[1], b[1], u), angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  }
  trace(c, from = 0, to = 1) {
    if (to <= from) return;
    const a = this.point(from), b = this.point(to), s = from * this.length, e = to * this.length;
    c.beginPath(); c.moveTo(a.x, a.y);
    for (let i = 1; i < this.p.length - 1; i++) if (this.at[i] > s && this.at[i] < e) c.lineTo(this.p[i][0], this.p[i][1]);
    c.lineTo(b.x, b.y);
  }
}

/* corners become curves; the result is a dense line that can be drawn in part and walked on */
function rounded(corners, radius = 46) {
  const compiled = globalThis.LovePaths?.rounded(corners, radius); if (compiled) return compiled;
  const out = [corners[0]];
  for (let i = 1; i < corners.length - 1; i++) {
    const [p, q, r] = [corners[i - 1], corners[i], corners[i + 1]];
    const a = Math.hypot(p[0] - q[0], p[1] - q[1]), b = Math.hypot(r[0] - q[0], r[1] - q[1]), d = Math.min(radius, a / 2, b / 2);
    if (d < 1) { out.push(q); continue; }
    const s = [q[0] + (p[0] - q[0]) / a * d, q[1] + (p[1] - q[1]) / a * d], e = [q[0] + (r[0] - q[0]) / b * d, q[1] + (r[1] - q[1]) / b * d];
    for (let k = 0; k <= 10; k++) { const u = k / 10, v = 1 - u; out.push([v * v * s[0] + 2 * u * v * q[0] + u * u * e[0], v * v * s[1] + 2 * u * v * q[1] + u * u * e[1]]); }
  }
  out.push(corners[corners.length - 1]);
  return out;
}

function bezier(a, b, c, d, n = 28) {
  const compiled = globalThis.LovePaths?.bezier(a, b, c, d, n); if (compiled) return compiled;
  const out = [];
  for (let i = 0; i <= n; i++) { const u = i / n, v = 1 - u; out.push([0, 1].map(k => v * v * v * a[k] + 3 * v * v * u * b[k] + 3 * v * u * u * c[k] + u * u * u * d[k])); }
  return out;
}

/* ── words on a canvas ──────────────────────────────────────────────────── */

const FACE_ = 'Rubik, "Arial Hebrew", sans-serif';
let FACE = FACE_;                                                     // a theme may bring its own (app.world.face)
function lines(c, text, width, most = 3) {
  const out = []; let row = '';
  for (const w of String(text).split(/\s+/)) {
    const next = row ? row + ' ' + w : w;
    if (row && c.measureText(next).width > width) { out.push(row); row = w; } else row = next;
  }
  if (row) out.push(row);
  if (out.length > most) { out.length = most; out[most - 1] = out[most - 1].replace(/.{2}$/, '') + '…'; }
  return out;
}
function say(c, text, x, y, { size = 14, weight = 500, color = '#000', align = 'center', width = 0, most = 2, lead = 1.18, halo = '' } = {}) {
  c.font = `${weight} ${size}px ${FACE}`; c.textAlign = align; c.textBaseline = 'middle'; c.direction = RTL.test(text) ? 'rtl' : 'ltr';
  const rows = width ? lines(c, text, width, most) : [String(text)], top = y - (rows.length - 1) * size * lead / 2;
  rows.forEach((r, i) => {
    if (halo) { c.strokeStyle = halo; c.lineWidth = size * .34; c.lineJoin = 'round'; c.strokeText(r, x, top + i * size * lead); }
    c.fillStyle = color; c.fillText(r, x, top + i * size * lead);
  });
  return { rows: rows.length, width: Math.max(...rows.map(r => c.measureText(r).width)), height: rows.length * size * lead };
}
function box(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

/* Names that never sit on each other: each tries under its place, then over it, then a little further out. */
function settle(c, items, others) {
  const taken = [...items.map(i => [i.x - i.r, i.y - i.r, i.x + i.r, i.y + i.r]), ...others], out = [];
  for (const [n, i] of items.entries()) {
    c.font = `${i.weight} ${i.size}px ${FACE}`;
    const rows = lines(c, i.text, i.width, 2), w = Math.max(...rows.map(r => c.measureText(r).width)) / 2 + i.size * .3, h = rows.length * i.size * 1.18, first = i.up ? -1 : 1;
    let best = null, least = Infinity;
    for (const [side, far, aside] of [[first, 0, 0], [-first, 0, 0], [first, 0, .8], [first, 0, -.8], [-first, 0, .8], [-first, 0, -.8], [first, 1, 0], [-first, 1, 0], [first, 1, .8], [first, 1, -.8], [first, 2, 0], [-first, 2, 0]]) {      // over or under it, or that way and to a side: never on the road itself
      const lx = i.x + aside * w, y = i.y + side * (i.r + i.size * .45 + h / 2 + far * i.size * 1.25), box = [lx - w, y - h / 2, lx + w, y + h / 2];
      const hit = taken.reduce((s, t, k) => k === n ? s : s + Math.max(0, Math.min(box[2], t[2]) - Math.max(box[0], t[0])) * Math.max(0, Math.min(box[3], t[3]) - Math.max(box[1], t[1])), 0) + far * i.size * 4 + (aside ? i.size * 2 : 0);
      if (hit < least) { least = hit; best = { ...i, lx, ly: y, box, far, side }; }
      if (hit <= far * i.size * 4 + (aside ? i.size * 2 : 0)) break;
    }
    taken.push(best.box); out.push(best);
  }
  return out;
}
function spread(c, text, x, y, size) { c.font = `700 ${size}px ${FACE}`; const w = c.measureText(text).width / 2; return [x - w, y - size * .6, x + w, y + size * .6]; }
function names(c, items, others = []) {
  names.done = [...others]; names.items = [];
  for (const i of settle(c, items, [...others, ...names.keep])) {
    names.done.push(i.box); names.items.push(i);
    if (i.far) { c.strokeStyle = i.color; c.globalAlpha = .5 * i.alpha; c.lineWidth = i.size * .09; c.beginPath(); c.moveTo(i.x, i.y + i.side * i.r); c.lineTo(i.x, i.ly - i.side * (i.box[3] - i.box[1]) / 2); c.stroke(); }
    c.globalAlpha = i.alpha; say(c, i.text, i.lx, i.ly, { size: i.size, weight: i.weight, color: i.color, width: i.width, halo: i.halo }); c.globalAlpha = 1;
  }
}

names.keep = []; names.done = []; names.items = [];                  // where signs stand beside the road (road.js), and where which names were written
/* a name that something small was drawn over is written once more, on top of it */
function namesOver(c, spots) { for (const i of names.items) if (spots.some(([x, y, r]) => x + r > i.box[0] && x - r < i.box[2] && y + r > i.box[1] && y - r < i.box[3])) { c.globalAlpha = i.alpha; say(c, i.text, i.lx ?? i.x, i.ly, { size: i.size, weight: i.weight, color: i.color, width: i.width, halo: i.halo }); c.globalAlpha = 1; } }

/* ── drivers ────────────────────────────────────────────────────────────── */

const STAGED = [];
const DRIVERS = {
  /* a genie, as being.js draws it. In the examples its form is the size of its model: a spark, a sprite, a genie */
  genie(c, d, t, look) { drawBeing(c, d, t, look, d.being || (STAGED[d.tier] ||= beingOf({ model: ['claude-haiku-4-5', 'claude-sonnet-5', 'claude-opus-5-6'][d.tier], fuel: .4 }, [2, 1, 0][d.tier]))); },
  /* an ant: three beads, six legs that really step, and a crumb of the work in its jaws */
  ant(c, d, t, look) {
    const s = d.scale * .92, w = d.asleep || d.still ? d.seed : t * 16 + d.seed, [skin, dark] = look.tiers[d.tier];
    c.save(); c.translate(d.x, d.y); c.rotate(d.angle);
    c.strokeStyle = look.ant; c.lineWidth = 1.5 * s; c.lineCap = 'round'; c.lineJoin = 'round';
    for (const side of [-1, 1]) for (const [i, x] of [-3, 0, 3].entries()) {
      const step = Math.sin(w + (i % 2 ? Math.PI : 0) + (side > 0 ? Math.PI : 0)) * 2.6 * s, out = (i - 1) * 4.6 * s;
      c.beginPath(); c.moveTo(x * s, side * 1.5 * s); c.lineTo(x * s + out * .5 + step * .4, side * 6 * s); c.lineTo(x * s + out + step, side * 9.4 * s); c.stroke();
    }
    c.beginPath(); c.moveTo(9.5 * s, -1.5 * s); c.quadraticCurveTo(13 * s, -5 * s, 15.5 * s, (-5 + Math.sin(w * .5)) * s); c.moveTo(9.5 * s, 1.5 * s); c.quadraticCurveTo(13 * s, 5 * s, 15.5 * s, (5 + Math.cos(w * .5)) * s); c.stroke();
    c.fillStyle = look.ant; c.beginPath(); c.ellipse(-9 * s, 0, 6.4 * s, 4.7 * s, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(0, 0, 3.8 * s, 2.7 * s, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(7 * s, 0, 3.7 * s, 3.3 * s, 0, 0, 7); c.fill();
    c.fillStyle = skin; c.beginPath(); c.ellipse(-9 * s, 0, 3.9 * s, 2.5 * s, 0, 0, 7); c.fill();
    if (d.load) { c.fillStyle = look.load; c.beginPath(); c.arc(13 * s, 0, 3.4 * s, 0, 7); c.fill(); }
    c.restore();
  },
  /* light: one bright head and a tail of sparks that thins out behind it */
  light(c, d, t, look) {
    const [skin] = look.tiers[d.tier], s = d.scale;
    c.save();
    for (let i = 26; i >= 0; i--) {
      const back = d.k - i * .011 * (220 / Math.max(120, d.road.length)) * 2.2; if (back < 0) continue;
      const p = d.road.point(back), n = Math.sin(i * 2.4 + t * 9 + d.seed) * i * .16 * s;
      c.globalAlpha = (1 - i / 27) * .85; c.fillStyle = i < 3 ? look.core : skin;
      c.beginPath(); c.arc(p.x - Math.sin(p.angle) * n, p.y + Math.cos(p.angle) * n, Math.max(.6, (5.2 - i * .17) * s), 0, 7); c.fill();
    }
    c.restore();
  },
};

/* how a driver is, over whatever drives: asleep, waiting, or with a question for the person */
function mood(c, x, y, s, how, t, look, tier) {
  c.save(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.direction = 'ltr';
  if (how === 'sleeps') for (let i = 0; i < 3; i++) {
    const u = (t * .33 + i / 3) % 1, z = (7 + u * 9) * s; c.globalAlpha = Math.sin(u * Math.PI); c.font = `800 ${z}px ${FACE}`; const px = x + (10 + u * 17 + Math.sin(u * 7) * 3) * s, py = y - (30 + u * 34) * s;
    c.strokeStyle = '#fff'; c.lineWidth = z * .28; c.strokeText('z', px, py); c.fillStyle = look.tiers[tier][1]; c.fillText('z', px, py);
  }
  if (how === 'waits') {
    const q = Math.floor(t / 2.4) % 2, turn = clamp((t % 2.4 - 1.9) / .5), h = 8.500 * s; c.translate(x + 15 * s, y - 36 * s); c.fillStyle = '#fff'; c.strokeStyle = look.tiers[tier][1]; c.lineWidth = 1.800 * s; c.beginPath(); c.arc(0, 0, 11.500 * s, 0, 7); c.fill(); c.stroke();
    c.rotate((q + ease(turn)) * Math.PI); c.beginPath(); c.moveTo(-h * .6, -h * .75); c.lineTo(h * .6, -h * .75); c.lineTo(-h * .6, h * .75); c.lineTo(h * .6, h * .75); c.closePath(); c.fillStyle = look.tiers[tier][2]; c.fill(); c.stroke();
  }
  if (how === 'jams') jamBadge(c, x + 17 * s, y - 37 * s, .95 * s, t);
  if (how === 'needs') { const j = Math.abs(Math.sin(t * 3)) * 4 * s; c.translate(x + 14 * s, y - 36 * s - j); c.fillStyle = '#e5484d'; c.strokeStyle = '#fff'; c.lineWidth = 2 * s; c.beginPath(); c.arc(0, 0, 11 * s, 0, 7); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.font = `800 ${15 * s}px ${FACE}`; c.fillText('?', 0, 1 * s); }
  c.restore();
}

/* ── the camera ─────────────────────────────────────────────────────────── */

class Camera {
  constructor() { this.x = 0; this.y = 0; this.k = 1; this.free = false; this.ready = false; }
  toward(b, view, dt, jump) {
    const k = clamp(Math.min(view.w / (b.w || 1), view.h / (b.h || 1)), .004, 2), x = b.x + b.w / 2, y = b.y + b.h / 2;
    const e = jump || !this.ready ? 1 : 1 - Math.exp(-dt * 2.6);
    const old = this.k, way = Math.hypot(x - this.x, y - this.y) * old + Math.abs(k - old) * 900;
    this.k = mix(old, k, e);
    // Keep the destination approaching in screen space, even on a long zoom in.
    const remaining = (1-e) * Math.min(1, old / this.k);
    this.x = x + (this.x - x) * remaining; this.y = y + (this.y - y) * remaining;
    this.ready = true; return way;
  }
  screen(x, y, view) { return [view.x + view.w / 2 + (x - this.x) * this.k, view.y + view.h / 2 + (y - this.y) * this.k]; }
  world(x, y, view) { return [this.x + (x - view.x - view.w / 2) / this.k, this.y + (y - view.y - view.h / 2) / this.k]; }
  zoom(f, x, y, view) {
    const [wx, wy] = this.world(x, y, view); this.k = clamp(this.k * f, .002, 3.2);
    const [nx, ny] = this.world(x, y, view); this.x += wx - nx; this.y += wy - ny; this.free = true;
  }
}

/* Areas and columns, shared by Streets and Nest: how deep a place is decides how far along it stands; its area decides the row.
   Areas that never meet may share a row, so the map stays compact. */
function districts(g, { along, across, gap, mapGap }) {
  const spots = new Map(), blocks = []; let base = 0;
  const edge=g.maps.length>1?Math.max(0,...[...g.places.values()].map(p=>p.depth))*along+along*2:0;
  let trayFloor=-Infinity;
  for (const m of g.maps) {
    const mine = [...g.places.values()].filter(p => p.map === m.id); if (!mine.length) continue;
    const pending=mine.filter(p=>p.incoming);
    const groups = new Map();
    for (const p of mine) { if(p.incoming)continue; const key = p.id === m.end && mine.length-pending.length > 1 ? '·end' : p.in || '·'; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(p); }
    const col = p => p.id === m.end ? Math.max(...mine.map(q => q.depth)) : p.depth;
    const list = [...groups].filter(([k]) => k !== '·end').map(([key, ps]) => {
      const stack = new Map(); for (const p of ps) { if (!stack.has(p.depth)) stack.set(p.depth, []); stack.get(p.depth).push(p); }
      return { key, ps, from: Math.min(...ps.map(col)), to: Math.max(...ps.map(col)), tall: Math.max(...[...stack.values()].map(s => s.length)), stack, mean: ps.reduce((s, p) => s + p.depth, 0) / ps.length };
    }).sort((a, b) => a.from - b.from || a.mean - b.mean || b.ps.length - a.ps.length);
    const rows = [];
    for (const a of list) {
      let r = rows.find(r => r.every(q => q.to < a.from || q.from > a.to));
      if (!r) rows.push(r = []);
      r.push(a);
    }
    const order = []; rows.forEach((r, i) => i % 2 ? order.unshift(r) : order.push(r));      // the busiest rows in the middle
    let y = 0; const top = [];
    for (const r of order) { const tall = Math.max(...r.map(a => a.tall)); top.push(y); r.forEach(a => { a.y = y + tall * across / 2; a.height = tall * across; }); y += tall * across + gap; }
    const height = Math.max(across, y - gap);
    for (const a of list) {
      for (const [d, ps] of a.stack) ps.sort((p, q) => p.order - q.order).forEach((p, i) => {
        const r = seeded(p.id + a.key);
        spots.set(p.id, { u: d * along + (r() - .5) * along * .14, v: base + a.y + (i - (ps.length - 1) / 2) * across + (r() - .5) * across * .16 });
      });
      if (g.areas.has(a.key)) blocks.push({ id: a.key, title: g.areas.get(a.key).title, order: g.areas.get(a.key).order, places: a.ps.map(p => p.id) });
    }
    if (groups.has('·end')) spots.set(m.end, { u: (Math.max(g.places.get(m.end).depth, 1 + Math.max(...mine.filter(q => q.id !== m.end).map(q => q.depth))) + .1) * along, v: base + height / 2 });
    m.box = { v: base, height, u: Math.max(...mine.map(q => q.depth)) * along };
    // Keep the inbox outside the packing pass (including other maps).
    // A long prompt can extend the tray, never the critical path.
    if(pending.length){
      const cols=Math.ceil(Math.sqrt(pending.length));
      const u=edge||Math.max(...[...groups.values()].flat().map(q=>spots.get(q.id).u))+along*1.25;
      const rows=Math.ceil(pending.length/cols);
      const start=Math.max(trayFloor,base+height/2-(rows-1)*across/2);
      pending.forEach((p,i)=>spots.set(p.id,{u:u+i%cols*along,v:start+Math.floor(i/cols)*across}));
      trayFloor=start+rows*across+gap;
      blocks.push({id:'@incoming/'+m.id,incoming:true,title:'Incoming requests',order:2,places:pending.map(p=>p.id)});
    }
    base += height + mapGap;
  }
  return { spots, blocks };
}
