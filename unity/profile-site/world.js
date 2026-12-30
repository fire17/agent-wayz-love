/* What the three worlds share: a camera, roads as measured lines, and the drivers. */
'use strict';

const seeded = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
const RTL = { test: s => (String(s).match(/[\u0590-\u06ff]/g) || []).length > (String(s).match(/[A-Za-z\u00c0-\u024f]/g) || []).length };          // he mixes both languages: the one there is more of decides

/* ── roads ──────────────────────────────────────────────────────────────── */

class Road {
  constructor(points){LoveDrive.draw.measure(this,points)}
  point(k){return LoveDrive.draw.point(this,k)}
  trace(c,from=0,to=1){LoveDrive.draw.trace(this,c,from,to)}
}

/* corners become curves; the result is a dense line that can be drawn in part and walked on */
function rounded(corners, radius = 46) {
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

// Share wrapping and widths between the Love collision solver and the final
// glyph pass. Never cache glyph pixels or suppress a Canvas draw command.
const wayzLayout = (() => {
  const byFont = new Map();
  let count = 0;
  function reset(){ byFont.clear(); count = 0; }
  for (const event of ['loading','loadingdone','loadingerror']) document.fonts?.addEventListener(event,reset);
  return function layout(c,text,width,most,alwaysWrap=false) {
    const ready = document.fonts?.status === 'loaded';
    let bucket;
    if (ready) {
      const key=c.font+'|'+c.direction+'|'+c.fontKerning+'|'+c.fontStretch+'|'+c.fontVariantCaps+'|'+c.letterSpacing+'|'+c.wordSpacing+'|'+c.textRendering+'|'+width+'|'+most+'|'+alwaysWrap;
      bucket=byFont.get(key);
      if (bucket) {
        const old=bucket.get(text);
        if (old) return old;
      } else {
        if (count >= 1024) reset();
        byFont.set(key,bucket=new Map());
      }
    }
    const rows=width || alwaysWrap ? lines(c,text,width,most) : [String(text)];
    let w=-Infinity;
    for(const t of rows) w=Math.max(w,c.measureText(t).width);
    const result={rows,width:w};
    if (bucket) {
      if (count >= 1024) reset();
      else {bucket.set(text,result);count++;}
    }
    return result;
  };
})();
function say(c, text, x, y, { size = 14, weight = 500, color = '#000', align = 'center', width = 0, most = 2, lead = 1.18, halo = '' } = {}) {
  c.font = `${weight} ${size}px ${FACE}`; c.textAlign = align; c.textBaseline = 'middle'; c.direction = RTL.test(text) ? 'rtl' : 'ltr';
  const run=wayzLayout(c,text,width,most),rows=run.rows, top = y - (rows.length - 1) * size * lead / 2;
  rows.forEach((r, i) => {
    if (halo) { c.strokeStyle = halo; c.lineWidth = size * .34; c.lineJoin = 'round'; c.strokeText(r, x, top + i * size * lead); }
    c.fillStyle = color; c.fillText(r, x, top + i * size * lead);
  });
  return { rows: rows.length, width: run.width, height: rows.length * size * lead };
}
function box(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

/* Names that never sit on each other: each tries under its place, then over it, then a little further out. */
function settle(c,items,others){return LoveDrive.draw.settle(c,items,others)}
function spread(c, text, x, y, size) { c.font = `700 ${size}px ${FACE}`; const w = c.measureText(text).width / 2; return [x - w, y - size * .6, x + w, y + size * .6]; }
function names(c,items,others=[]){LoveDrive.draw.paintNames(c,items,others)}
names.keep = []; names.done = []; names.items = [];                  // where signs stand beside the road (road.js), and where which names were written
/* a name that something small was drawn over is written once more, on top of it */
function namesOver(c,spots){LoveDrive.draw.restoreNames(c,spots)}

/* ── drivers ────────────────────────────────────────────────────────────── */

const STAGED = [];
const DRIVERS = {
  /* a genie, as being.js draws it. In the examples its form is the size of its model: a spark, a sprite, a genie */
  genie(c, d, t, look) { drawBeing(c, d, t, look, d.being || (STAGED[d.tier] ||= beingOf({ model: ['claude-haiku-4-5', 'claude-sonnet-5', 'claude-opus-5-6'][d.tier], fuel: .4 }, [2, 1, 0][d.tier]))); },
  ant:LoveDrive.draw.ant,light:LoveDrive.draw.light,
};

/* how a driver is, over whatever drives: asleep, waiting, or with a question for the person */
function mood(c,x,y,s,how,t,look,tier){LoveDrive.draw.mood(c,x,y,s,how,t,look,tier)
}

/* ── the camera ─────────────────────────────────────────────────────────── */

class Camera {
 constructor(){this.x=0;this.y=0;this.k=1;this.free=false;this.ready=false}
 toward(bounds,view,dt,jump){
  const distance=LoveDrive.camera(this,view,bounds,0,dt,Number(!!jump||!this.ready))
  this.ready=true
  return distance
 }
 screen(x,y,v){
  return [LoveDrive.axis(0,v.x,v.w,this.x,this.k,x),LoveDrive.axis(0,v.y,v.h,this.y,this.k,y)]
 }
 world(x,y,v){
  return [LoveDrive.axis(1,v.x,v.w,this.x,this.k,x),LoveDrive.axis(1,v.y,v.h,this.y,this.k,y)]
 }
 zoom(factor,x,y,v){
  LoveDrive.camera(this,v,{x,y,w:0,h:0},1,factor,0)
  this.free=true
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
