/* Ultracode: a workflow with many agents is a flying carpet with small genies aboard.
   The carpet is woven from its phases, first at the tail and last at the nose, and each phase shows its own share:
   green is done, red failed, gold is being worked on, pale is still to come. A finished run lands and rolls itself up. */
'use strict';

const { drawCarpet, carpetSpot, carpetHit, carpetRow, FLEET_SIGNS } = (() => {
const FLEET = { most: 14, dyes: ['#b0246f', '#1c63c4', '#7a45d1', '#0b7f7a', '#b4530b'], gold: '#ffc83d', cloth: { done: '#2fb866', failed: '#e5484d', works: '#ffc83d', waits: '#fff0c2', none: '#eadcc3' } };
const FLEET_STATES = ['done', 'failed', 'works', 'waits'];
const FLEET_SAYS = { done: 'done', failed: 'failed', works: 'at work', waits: 'waiting' };
const DEPTH = 27, SLANT = 11, LAND = 1.3, REST = 1.6, ROLL = 1.5;      // how deep the cloth is, and the seconds of landing, lying there, rolling up

/* ── what is known about a run, ready to draw ───────────────────────────── */

const flown = new Map();                                               // what each carpet looked like a moment ago, so that changes glide instead of jump

function phasesOf(run) {
  const agents = (run.agents || []).map(a => FLEET_STATES.includes(a.state) ? a : { ...a, state: 'waits' }), names = run.phases?.length ? run.phases.map(p => p?.title ?? String(p)) : [...new Set(agents.map(a => a.phase || run.name || 'Work'))];
  const index = p => typeof p === 'number' ? p : names.indexOf(p), last = Math.max(0, ...agents.map(a => index(a.phase))), here = Math.max(0, index(run.phase), last);
  const list = names.map((title, i) => ({ title, i, agents: [], done: 0, failed: 0, works: 0, waits: 0 }));
  for (const a of agents) { const p = list[index(a.phase)] || list[Math.min(here, list.length - 1)]; if (p) { p.agents.push(a); p[a.state] = (p[a.state] || 0) + 1; } }
  for (const p of list) { const open = p.works + p.waits; p.is = p.works ? 'now' : p.i > here ? 'next' : p.failed && p.i === here ? 'stuck' : p.agents.length && !open ? 'done' : p.i < here && !open ? 'done' : 'now'; }
  return { list, here, total: agents.length, done: agents.filter(a => a.state === 'done').length, failed: agents.filter(a => a.state === 'failed').length };
}
const finished = f => f.total > 0 && f.list.every(p => p.is === 'done');
const kinds = new Map(), kindOf = model => { let k = kinds.get(model); if (!k) kinds.set(model, k = { form: formOf(model), dress: PROVIDERS[providerOf(model)].tiers }); return k; };      // form and colour as in being.js

function remember(run, f, t, i) {
  const key = run.id || `${run.name}/${run.agents?.[0]?.id || i}`; let m = flown.get(key);
  if (!m) { if (flown.size > 60) flown.delete(flown.keys().next().value); flown.set(key, m = { t, lit: [], seats: new Map(), wide: [], end: finished(f) ? -99 : null }); f.list.forEach(p => { if (p.is === 'done') m.lit[p.i] = -99; }); }
  const near = 1 - Math.exp(-clamp(t - m.t, 0, .2) * 5); m.t = t;
  for (const p of f.list) { if (p.is !== 'done') m.lit[p.i] = null; else m.lit[p.i] ??= t; }
  if (!finished(f)) m.end = null; else m.end ??= t;
  const thin = Math.min(1, FLEET.most / (f.total || 1)); let sum = 0;
  f.list.forEach((p, k) => { const w = 2.5 + p.agents.length * thin; m.wide[k] = m.wide[k] == null ? w : mix(m.wide[k], w, near); sum += m.wide[k]; }); m.wide.length = f.list.length;
  const long = clamp(74 + sum * 4.6, 100, 168); m.long = m.long ? mix(m.long, long, near) : long; m.near = near; m.sum = sum || 1; return m;
}

/* where a carpet of a formation flies: the first at the point, the others behind it to both sides, a little smaller the more there are */
function carpetSpot(x, y, s, { i = 0, n = 1 } = {}) {
  const k = s * Math.max(.6, 1 - (n - 1) * .1), rank = Math.ceil(i / 2), side = i % 2 ? -1 : 1, back = Math.floor(n / 2);
  return { x: x + (back / 2 - rank) * 48 * k, y: y + (side * rank + (n % 2 ? 0 : .5)) * 98 * k, s: k };
}
/* the box to click on, in the same measure as x and y */
function carpetHit(x, y, s, run, how = {}) {
  const p = carpetSpot(x, y, s, how), w = 168 * p.s; return { x: p.x - w / 2, y: p.y - 60 * p.s, w, h: 106 * p.s };
}

/* ── the drawing ────────────────────────────────────────────────────────── */

/* a small genie on the cloth, its smoke curled under it. Colour and headdress are those of being.js: a flame, a tuft, a turban, a turban with a plume; how it holds itself is its state */
const TOPS = [null, new Path2D('M-4.800 -15 C-5 -19 -1.500 -19 -2.200 -23.500 C1.500 -21.500 2 -20.500 3 -22 C3.200 -19.500 5.200 -18.500 4.800 -15Z'), new Path2D('M-5.400 -14.500 C-6.500 -19 -4.500 -22 -8 -22.600 C-3 -24 2 -22 4.600 -17.500 L5.200 -14.500 Q0 -17.500 -5.400 -14.500Z'), new Path2D('M-6.200 -14.600 C-8.200 -19.500 -4 -22.200 0 -22 C4.200 -22.200 8.200 -19.500 6.200 -14.600 Q0 -17.800 -6.200 -14.600Z'), new Path2D('M-6.200 -14.600 C-8.600 -19 -6 -21.500 -3 -22.400 C-4 -25 -7 -26.500 -10 -25.500 C-7 -30 1 -28.500 1.500 -22.600 C5.500 -22 8.200 -19 6.200 -14.600 Q0 -17.800 -6.200 -14.600Z')];
const BODY = new Path2D('M-5 -9 C-7.500 -3 -4 .6 1 .4 C6 .4 7.500 -3 5 -9Z'), HEAD = new Path2D('M5.500 -13.600 A5.500 5.500 0 1 1 -5.500 -13.600 A5.500 5.500 0 1 1 5.500 -13.600Z');
function rider(c, x, y, state, t, seed, { form, dress: [skin, dark, light] }, eye) {
  const work = state === 'works', hop = work ? Math.abs(Math.sin(t * 5 + seed)) * 3.4 : 0, pale = state === 'waits', size = [0, .86, .94, 1, 1.03][form], top = TOPS[form]; let cloth = form > 2 ? '#fff' : form === 1 ? skin : dark;
  if (pale) [skin, dark, light, cloth] = ['#cbd2e4', '#8b95b3', '#f4f6fb', '#dfe4f0']; if (state === 'failed') [skin, dark, light, cloth] = ['#a8939c', '#6b5058', '#eadfe2', '#cdbcc2'];
  c.save(); c.translate(x, y); c.scale(size, size); c.fillStyle = 'rgba(40,20,40,.24)'; c.beginPath(); c.ellipse(0, 0, 5.6 - hop * .5, 1.9, 0, 0, 7); c.fill();
  c.translate(0, -hop); if (state === 'failed') c.rotate(-.42); else if (work) c.rotate(Math.sin(t * 5 + seed) * .09); if (pale) c.scale(.9, .86);
  c.lineJoin = c.lineCap = 'round';
  if (work) { const a = Math.sin(t * 10 + seed) * 2.6; c.beginPath(); c.moveTo(-4.500, -7.500); c.lineTo(-8.600, -10.500 - a); c.moveTo(4.500, -7.500); c.lineTo(8.600, -10.500 + a); }
  for (const [color, w] of [[dark, 4.200], ['#fff', 2.600]]) { c.strokeStyle = color; c.lineWidth = w; if (work) { c.lineWidth = w + 2.200; c.stroke(); c.lineWidth = w; } for (const p of [BODY, top, HEAD]) c.stroke(p); }
  if (work) { c.strokeStyle = skin; c.lineWidth = 2.500; c.stroke(); }
  c.fillStyle = skin; c.fill(BODY); c.fillStyle = light; c.fill(HEAD); c.fillStyle = cloth; c.fill(top); c.strokeStyle = dark; c.lineWidth = .9; c.stroke(top); if (form > 2) { c.beginPath(); c.moveTo(-6, -17.500); c.quadraticCurveTo(0, -21.500, 6.400, -17); c.stroke(); c.fillStyle = skin; c.beginPath(); c.arc(1.300, -17.800, 1.800, 0, 7); c.fill(); c.stroke(); }
  c.fillStyle = eye; for (const e of [-1.400, 2.500]) { c.beginPath(); c.ellipse(e, -11.700, pale ? 1.200 : .95, pale ? .3 : 1.300, 0, 0, 7); c.fill(); }
  c.restore();
}
function badge(c, x, y, r, good) { c.fillStyle = good ? '#17a34a' : '#e5484d'; c.strokeStyle = '#fff'; c.lineWidth = r * .34; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.stroke(); (good ? tick : cross)(c, x, y, r * .82, '#fff'); }

/* One carpet. x, y is the middle of the formation; `i` of `n` says which one this is.
   `plain`: without the pennant and the names. `ended`: seconds since the run ended, if that is known (null: it still runs). Left out, the carpet lands when every phase is done. `from`: [x, y] of the one that sent it. */
function drawCarpet(c, x, y, s, t, look, run, { i = 0, n = 1, ended, from, plain = false } = {}) {
  const f = phasesOf(run), m = remember(run, f, t, i), spot = carpetSpot(x, y, s, { i, n }), since = ended !== undefined ? ended ?? -1 : m.end == null ? -1 : t - m.end;
  const down = since < 0 ? 0 : ease(since / LAND * .7), roll = since < 0 ? 0 : clamp((since - LAND - REST) / ROLL), r = roll * roll * (3 - 2 * roll), up = 1 - down, dye = FLEET.dyes[i % FLEET.dyes.length], L = m.long, stuck = since < 0 && f.list.find(p => p.is === 'stuck'), busy = since < 0 && f.list.some(p => p.works);
  if (from) { const u = spot.s, tail = [spot.x - L * .5 * u, spot.y + 12 * u]; c.save(); c.globalAlpha *= up; c.lineCap = 'round'; c.setLineDash([.1 * u, 6 * u]); c.beginPath(); c.moveTo(...from); c.quadraticCurveTo((from[0] + tail[0]) / 2, Math.max(from[1], tail[1]) + 14 * u, ...tail); for (const [color, w] of [['#fff', 4], [dye, 2.300]]) { c.strokeStyle = color; c.lineWidth = w * u; c.stroke(); } c.restore(); }
  c.save(); c.translate(spot.x, spot.y); c.scale(spot.s, spot.s); const M = c.getTransform(), px = Math.hypot(M.a, M.b) / (window.devicePixelRatio || 1);      // how many points of the screen one unit is
  c.lineCap = c.lineJoin = 'round';

  const end = 1 - r, slide = r * L * .47, height = Math.sin(t * 1.500 + i * 1.9) * 2.4 * up + down * 21; let sag = null, u = 0;
  const bands = f.list.map((p, k) => { const b = { p, a: u, b: u += m.wide[k] / m.sum }; if (p === stuck) sag = (b.a + b.b) / 2; return b; });
  const at = (u, v) => {                                                // a point of the cloth: it ripples, more at the tail; the nose turns up; where it is stuck it hangs
    const nose = Math.max(0, u - .86) / .14; return [(u - .5) * L - v * SLANT + SLANT / 2 + slide, v * DEPTH - DEPTH / 2 + height + up * (Math.sin(u * 7 - t * (busy ? 4.2 : 2) + v * .7 + i) * (3.400 - u * 1.900) - nose * nose * 7 + (sag == null ? 0 : 8 * Math.exp(-(((u - sag) / .13) ** 2))))];
  };
  const patch = (a, b, v = 0, w = 1) => { const k = Math.max(1, Math.ceil((b - a) * 20)); c.beginPath(); for (let j = 0; j <= k; j++) { const q = at(a + (b - a) * j / k, v); j ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); } for (let j = k; j >= 0; j--) { const q = at(a + (b - a) * j / k, w); c.lineTo(q[0], q[1]); } c.closePath(); };

  c.fillStyle = look.shade; c.beginPath(); c.ellipse(slide + r * -L * .47, 40 - down * 4, mix(L * (.36 + down * .15), 21, r), 5.5 + down * 1.5, 0, 0, 7); c.fill();
  if (busy) for (let j = 0; j < 3; j++) { const q = (t * 1.1 + j * .37) % 1, wy = (j - 1) * 9 + height, wx = -L / 2 - 13 - q * 20 - (j % 2) * 5; c.globalAlpha = Math.sin(q * Math.PI) * .9; c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(wx, wy); c.lineTo(wx - 11, wy); c.stroke(); c.strokeStyle = dye; c.lineWidth = 1.300; c.stroke(); } c.globalAlpha = 1;

  if (end > .02) {
    const fringe = () => { c.beginPath(); for (let j = 0; j <= 6; j++) for (const [e, way] of end === 1 ? [[0, -1], [1, 1]] : [[0, -1]]) { const q = at(e, .04 + j * .153); c.moveTo(q[0], q[1]); c.lineTo(q[0] + way * (6 + Math.sin(t * 5 + j) * up), q[1] + 1.500 + Math.sin(t * 6 - j) * up); } };
    fringe(); c.strokeStyle = '#fff'; c.lineWidth = 5; c.stroke(); patch(0, end); c.lineWidth = 6; c.stroke();
    c.save(); c.translate(0, 4); patch(0, end); c.stroke(); c.fillStyle = '#3d1433'; c.fill(); c.restore();            // the thickness of the cloth
    fringe(); c.strokeStyle = '#f0a91b'; c.lineWidth = 2.200; c.stroke(); patch(0, end); c.fillStyle = dye; c.fill();
    for (const b of bands) weave(c, b, { at, patch, t, end, age: m.lit[b.p.i] == null ? null : t - m.lit[b.p.i], width: L });
  }
  if (r > 0) {                                                           // the part that is rolled up, seen from its open side
    const R = 4 + 9.500 * Math.sqrt(r), a = at(end, 0), b = at(end, 1), ay = a[1] - R + 2, by = b[1] - R + 4;
    c.strokeStyle = '#fff'; c.lineWidth = R * 2 + 6; c.beginPath(); c.moveTo(a[0], ay); c.lineTo(b[0], by); c.stroke(); c.strokeStyle = dye; c.lineWidth = R * 2; c.stroke();
    c.strokeStyle = '#f0a91b'; c.lineWidth = 3.200; for (const k of [.3, .62]) { const mx = mix(a[0], b[0], k), my = mix(ay, by, k); c.beginPath(); c.ellipse(mx, my, R, R, 0, -Math.PI * .72, Math.PI * .12); c.stroke(); }
    c.fillStyle = f.done < f.total ? FLEET.cloth.failed : FLEET.cloth.done; c.beginPath(); c.arc(b[0], by, R * .92, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.900; c.beginPath(); for (let j = 0; j <= 26; j++) { const w = j / 26, g = w * Math.PI * 4.4 - end * 9; c.lineTo(b[0] + Math.cos(g) * R * .82 * w, by + Math.sin(g) * R * .82 * w); } c.stroke();
  }

  // the riders sit on the colour of their state, in two rows
  const seats = seating(f, bands, m), step = Math.min(1, 1.6 * px + .2);
  for (const row of [0, 1]) for (const q of seats) if (q.row === row && q.u < end) { const [rx, ry] = at(q.u, .3 + row * .5), gone = r > 0 ? clamp((end - q.u) * 9) : 1; c.save(); c.translate(rx, ry); c.scale(step * gone, step * gone); rider(c, 0, 0, q.a.state, t, q.seed, kindOf(q.a.model), look.eye); c.restore(); if (gone === 1 && (q.a.state === 'done' || q.a.state === 'failed')) { const bad = q.a.state === 'failed'; badge(c, rx + (bad ? -7 : 5.500), ry - (bad ? 19 : 18.500), bad ? 5.600 + Math.sin(t * 4) * .5 : 4.300, !bad); } }
  for (const b of bands) { const rest = b.p.agents.length - seats.filter(q => q.p === b.p).length; if (rest > 0 && r === 0) { const q = at(b.b - .035, 1), h = clamp(9.500 / px, 7, 11), w = h * (1.1 + String(rest).length * .62); c.fillStyle = '#fff'; c.strokeStyle = dye; c.lineWidth = 1.600; box(c, q[0] - w, q[1] - h * .55, w, h * 1.300, h * .6); c.fill(); c.stroke(); say(c, '+' + rest, q[0] - w / 2, q[1] + h * .13, { size: h * .92, weight: 700, color: '#2a1430' }); } }

  if (!plain) { banner(c, { at, f, run, t, up, r, px, dye, stuck, L }); if (since < 0 && run.name !== '' && (n === 1 || px > 1.080)) captions(c, { at, bands, px, stuck }); }
  c.restore();
}

/* one phase in the cloth: its shares side by side, each with its own pattern, so that colour is not the only sign */
function weave(c, { p, a, b }, { at, patch, t, end, age, width }) {
  const gap = 1.500 / width; a += a ? gap : gap * 3; b -= b > .999 ? gap * 3 : gap; if (a >= end) return; const n = p.agents.length, last = Math.min(b, end), v0 = .12, v1 = .88; let u = a;
  const rows = n ? FLEET_STATES.filter(k => p[k]).map(k => [k, p[k] / n]) : [[p.is === 'done' ? 'done' : 'none', 1]];
  for (const [k, share] of rows) {
    const from = u, to = Math.min(last, u += share * (b - a)); if (to <= from) continue;
    patch(from, to, v0, v1); c.fillStyle = FLEET.cloth[k]; c.fill(); c.lineWidth = 1.500; c.beginPath(); const gapU = 8.500 / width, line = (...ps) => ps.forEach((q, j) => { const w = at(clamp(q[0], from, to), q[1]); j ? c.lineTo(w[0], w[1]) : c.moveTo(w[0], w[1]); });
    if (k === 'works') { c.strokeStyle = '#fff3c9'; c.lineWidth = 2.200; for (let q = from + (t * .9 % 1 - .5) * gapU; q < to; q += gapU) if (q > from && q + gapU * .5 < to) line([q, .2], [q + gapU * .5, .5], [q, .8]); }
    else if (k === 'failed') { c.strokeStyle = '#9d1f2c'; c.lineWidth = 2; for (let q = from - gapU; q < to; q += gapU * .7) line([q, .84], [q + gapU, .16]); }
    else { c.strokeStyle = k === 'done' ? '#8fe6b2' : k === 'waits' ? '#e2b75c' : '#bfa988'; const h = gapU * .36; for (let q = from + gapU * .6; q + h < to; q += gapU * 1.150) line([q - h, .5], [q, .3], [q + h, .5], [q, .7], [q - h, .5]); }
    c.stroke();
  }
  if (age != null && age < 1.6) {                                       // just finished: light runs over it and sparks rise
    const k = age / 1.6, q = mix(a, last, clamp(k * 1.7)); c.save(); c.globalAlpha = 1 - k; patch(a, Math.max(a + .001, q), v0, v1); c.fillStyle = '#eafff1'; c.fill(); c.fillStyle = '#fff'; c.strokeStyle = '#17a34a'; c.lineWidth = 1;
    for (let j = 0; j < 6; j++) { const w = at(mix(a, last, (j + .5) / 6), .3), h = 8 + ease(k) * (24 + j % 3 * 8), z = 3.600 * (1 - k * .5); c.beginPath(); c.moveTo(w[0], w[1] - h - z); c.quadraticCurveTo(w[0], w[1] - h, w[0] + z, w[1] - h); c.quadraticCurveTo(w[0], w[1] - h, w[0], w[1] - h + z); c.quadraticCurveTo(w[0], w[1] - h, w[0] - z, w[1] - h); c.quadraticCurveTo(w[0], w[1] - h, w[0], w[1] - h - z); c.fill(); c.stroke(); } c.restore();
  }
}

/* who sits where: everybody, or of a big crowd some of each state; somebody whose state changes slides over to its new colour */
function seating(f, bands, m) {
  const out = [], thin = Math.min(1, FLEET.most / (f.total || 1)); let left = FLEET.most, parts = bands.reduce((s, b) => s + FLEET_STATES.filter(k => b.p[k]).length, 0);
  for (const { p, a, b } of bands) {
    let u = a; const n = p.agents.length, wide = b - a;
    for (const k of FLEET_STATES) {
      if (!p[k]) continue; parts--; const mine = p.agents.filter(q => q.state === k), share = mine.length / n * wide, some = Math.min(Math.max(1, left - parts), mine.length, thin === 1 ? mine.length : Math.max(1, Math.floor(mine.length * thin))); left -= some;
      for (let j = 0; j < some; j++) { const q = mine[j], id = q.id ?? q.label, to = u + (j + .5) / some * share, was = m.seats.get(id), now = was == null ? to : mix(was, to, m.near); m.seats.set(id, now); out.push({ a: q, p, u: now, row: out.length % 2, seed: (p.i * 5 + j) * 1.7 }); }
      u += share;
    }
  }
  return out;
}

/* the pennant: on a mast at the nose, blown back over the heads */
function banner(c, { at, f, run, t, up, r, px, dye, stuck, L }) {
  const [mx, my] = r > 0 ? [mix(L * .44, 9, r), at(.5, .5)[1]] : at(.955, .4), big = clamp(13.500 / px, 10, 19), small = clamp(12 / px, 8.500, 13), high = big * 1.560, top = my - 29 - high - 10 * r, foot = my - 17 * r, count = `${f.done}/${f.total}`;
  c.font = `800 ${big}px ${FACE}`; const cw = c.measureText(count).width; let name = small * px < 7.500 ? '' : String(run.name ?? 'workflow'), nw = 0; const room = Math.max(40, L - cw - 24);
  if (name) { c.font = `600 ${small}px ${FACE}`; nw = c.measureText(name).width; if (nw > room) { name = name.slice(0, Math.max(3, Math.floor(name.length * room / nw) - 1)).trim() + '…'; nw = c.measureText(name).width; } }
  const w = cw + (name ? nw + 7 : 0) + 17, wave = k => Math.sin(t * 4 + k * 4) * 1.300 * k * (.35 + up * .65);
  c.strokeStyle = '#fff'; c.lineWidth = 5; c.beginPath(); c.moveTo(mx, foot); c.lineTo(mx, top - 2); c.stroke(); c.strokeStyle = '#8a5a12'; c.lineWidth = 2.400; c.stroke();
  c.beginPath(); c.moveTo(mx, top); for (let j = 1; j <= 6; j++) c.lineTo(mx - w * j / 6, top + wave(j / 6)); c.lineTo(mx - w + 5, top + high / 2 + wave(1)); c.lineTo(mx - w, top + high + wave(1)); for (let j = 5; j >= 0; j--) c.lineTo(mx - w * j / 6, top + high + wave(j / 6)); c.closePath();
  c.strokeStyle = '#fff'; c.lineWidth = 4; c.stroke(); c.fillStyle = dye; c.fill();
  say(c, count, mx - 5 - cw / 2, top + high / 2 + big * .05 + wave(.2), { size: big, weight: 800, color: '#fff' }); if (name) say(c, name, mx - 12 - cw - nw / 2, top + high / 2 + big * .05 + wave(.6), { size: small, weight: 600, color: '#fff' });
  if (stuck && small * px >= 7.500) {                                    // which part is stuck, on a red tag before the mast, where no other carpet flies
    const text = `${stuck.title.length > 18 ? stuck.title.slice(0, 17) + '…' : stuck.title}: stuck`, h = small * 1.560; c.font = `700 ${small}px ${FACE}`; const tw = c.measureText(text).width + 15; c.beginPath(); c.moveTo(mx, top + 3); c.lineTo(mx + tw, top + 3); c.lineTo(mx + tw, top + 3 + h); c.lineTo(mx, top + 3 + h); c.closePath(); c.strokeStyle = '#fff'; c.lineWidth = 4; c.stroke(); c.fillStyle = '#d02f3b'; c.fill(); say(c, text, mx + tw / 2 + 2, top + 3 + h * .53, { size: small, weight: 700, color: '#fff' });
  }
  if (r > .9 || stuck) badge(c, mx, top - 3, clamp(8 / px, 5.500, 9) * (stuck ? 1 + Math.sin(t * 4) * .07 : ease((r - .9) * 10)), !stuck && f.done === f.total);
  else { c.fillStyle = FLEET.gold; c.strokeStyle = '#fff'; c.lineWidth = 1.300; c.beginPath(); c.arc(mx, top - 3, 2.900, 0, 7); c.fill(); c.stroke(); }
}

/* the names of the phases under the cloth: all of them near by, from afar only the one that counts now */
function captions(c, { at, bands, px, stuck }) {
  const size = clamp(11.500 / px, 7.500, 13), all = px > 1.300, one = bands.findLast(b => b.p === stuck || !stuck && b.p.is === 'now'), y = at(.5, 1)[1] + 8 + size * .6, taken = []; if (size * px < 7) return;
  for (const q of all ? [one, ...bands.filter(b => b !== one)] : stuck ? [] : [one]) {
    if (!q) continue; const { p, a, b } = q, x = at((a + b) / 2, 1)[0]; c.font = `${q === one ? 700 : 500} ${size}px ${FACE}`; const w = c.measureText(p.title).width / 2 + 2, low = Math.max(0, at((a + b) / 2, 1)[1] + 8 + size * .6 - y);
    if (taken.some(([l, r]) => x + w > l && x - w < r)) continue; taken.push([x - w, x + w]);      // a name that has no room stays away; the card has them all
    say(c, p.title, x, y + low, { size, weight: q === one ? 700 : 500, color: p === stuck ? '#c21f2e' : p.is === 'done' ? '#0b6b31' : p.is === 'next' ? '#5a6180' : '#5b3a00', halo: 'rgba(255,255,255,.95)' });
  }
}

/* ── on the card of the agent that sent it ──────────────────────────────── */

const FLEET_LOOK = `.fleet { display: grid; gap: 9px; font-size: 14px; line-height: 1.4; } .fleet > b { font-weight: 600; overflow-wrap: anywhere; } .fleet > b span { font-weight: 400; color: var(--soft); white-space: nowrap; } .fleet .phases { display: flex; gap: 4px; } .fleet .phases div { min-width: 0; flex-basis: 0; } .fleet .phases i { display: flex; height: 13px; border-radius: 5px; overflow: hidden; background: var(--tray); box-shadow: inset 0 0 0 1px var(--line); } .fleet .phases u { min-width: 3px; } .fleet .phases small { display: block; font-size: 12.5px; color: var(--soft); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 3px; } .fleet .now small { color: var(--ink); font-weight: 600; } .fleet .stuck small { color: #e5484d; font-weight: 600; }
.fleet h4 { font-size: 13px; font-weight: 600; margin: 3px 0 2px; } .fleet p { font-size: 13.5px; color: var(--soft); overflow-wrap: anywhere; } #card .fleet ul, .fleet ul { list-style: none; padding: 0; display: grid; gap: 5px; } #card .fleet li, .fleet li { display: grid; grid-template-columns: 18px 1fr; gap: 7px; } .fleet li svg { width: 17px; height: 17px; margin-top: 1.5px; } .fleet li b { font-weight: 600; } .fleet li p { font-size: 13px; line-height: 1.35; }`;
const FLEET_MARK = { done: ['#17a34a', 'M5.500 10.500l3 3 6-6.500'], failed: ['#e5484d', 'M7 7l6 6M13 7l-6 6'], works: ['#d98e04', 'M7 6.500l3.500 3.500L7 13.500M11 6.500l3.500 3.500-3.500 3.500'], waits: ['#8b95b3', 'M10 6v4l2.500 2'] };

function carpetRow(run) {
  if (!document.getElementById('fleet-look')) document.head.append(el('style', { id: 'fleet-look', textContent: FLEET_LOOK }));
  const f = phasesOf(run), mark = k => { const s = el('span'); s.innerHTML = `<svg viewBox="0 0 20 20" style="stroke:#fff"><circle cx="10" cy="10" r="9.500" style="fill:${FLEET_MARK[k][0]};stroke:none"/><path d="${FLEET_MARK[k][1]}"/></svg>`; return s.firstChild; };
  const bar = el('div', { className: 'phases' }, ...f.list.map(p => { const d = el('div', { className: p.is, title: `${p.title}: ${FLEET_STATES.filter(k => p[k]).map(k => `${p[k]} ${FLEET_SAYS[k]}`).join(', ') || 'still to come'}` }, el('i', {}, ...FLEET_STATES.filter(k => p[k]).map(k => { const u = el('u'); u.style.cssText = `flex:${p[k]};background:${k === 'waits' ? 'transparent' : FLEET.cloth[k]}`; return u; })), el('small', { textContent: p.title, dir: 'auto' })); d.style.flexGrow = 2 + Math.min(12, p.agents.length); return d; }));
  const who = p => { const some = k => p.agents.filter(a => a.state === k), kind = a => String(a.model || '').replace(/^claude-|\[.*\]$|-\d{8}$/g, '');
    return el('div', {}, el('h4', { textContent: p.title, dir: 'auto' }), el('ul', {}, ...['failed', 'works'].flatMap(k => some(k).map(a => el('li', {}, mark(k), el('div', {}, el('b', { textContent: a.label || a.id, dir: 'auto' }), el('p', { textContent: [FLEET_SAYS[k], kind(a), a.now].filter(Boolean).join(' · '), dir: 'auto' }))))), ...['waits', 'done'].filter(k => p[k]).map(k => el('li', {}, mark(k), el('p', { textContent: `${p[k]} ${FLEET_SAYS[k]}: ${some(k).slice(0, 8).map(a => a.label || a.id).join(', ')}${p[k] > 8 ? ` and ${p[k] - 8} more` : ''}`, dir: 'auto' }))))); };
  const said = Array.isArray(run.log) ? run.log.at(-1) : run.log, line = typeof said === 'string' ? said : said?.text;
  return el('div', { className: 'fleet' }, el('b', { dir: 'auto' }, run.name || 'workflow', el('span', { textContent: `  ${f.done} of ${f.total} done${f.failed ? `, ${f.failed} failed` : ''}` })), bar, ...(line ? [el('p', { textContent: line, dir: 'auto' })] : []), ...f.list.filter(p => p.agents.length).map(who));
}

/* ── in the index ───────────────────────────────────────────────────────── */

const crowd = states => ({ id: 'sign' + states, name: '', phases: ['1', '2', '3'], phase: '2', agents: states.split('').map((k, i) => ({ id: i, phase: i < 2 ? '1' : '2', state: { d: 'done', w: 'works' }[k], model: ['haiku', 'opus', 'sonnet'][i % 3] })) });
const FLEET_SIGNS = [
  { id: 'carpet', name: 'Flying carpet', meaning: 'Ultracode: a workflow with many agents at work together. The pennant says how many of them are done.', draw: (c, look = Streets.look) => drawCarpet(c, 46, 54, .62, 1, look, crowd('ddww'), { ended: null }) },
  { id: 'phase', name: 'Bands in the cloth', meaning: 'The phases of the workflow. Green is done, gold is being worked on, pale is still to come.', draw: c => bandSign(c, 44, 44, 1.900, ['done', 'works', 'none']) },
  { id: 'stuck', name: 'Red band', meaning: 'Somebody aboard failed there. If the cloth hangs down, nobody in that phase goes on.', draw: c => { bandSign(c, 44, 50, 1.900, ['done', 'failed', 'none']); badge(c, 44, 26, 11, false); } },
  { id: 'rider', name: 'Rider', meaning: 'One agent of the workflow. It hops while it works, is pale while it waits, and has a tick when done or a cross when it failed.', draw: (c, look = Streets.look) => { c.save(); c.translate(44, 74); c.scale(2.600, 2.600); rider(c, 0, 0, 'works', 1, 0, kindOf('opus'), look.eye); c.restore(); } },
  { id: 'rolled', name: 'Rolled carpet', meaning: 'That workflow is over: it landed and rolled itself up. A cross says that not everybody came through.', draw: (c, look = Streets.look) => drawCarpet(c, 48, 29, 1.400, 1, look, crowd('dd'), { ended: 99, plain: true }) },
];
function bandSign(c, x, y, s, kinds) {
  const at = (u, v) => [(u - .5) * 34 - v * 5 + 2.5, v * 15 - 5 + Math.sin(u * 6) * 1.500 + (kinds[1] === 'failed' ? 4 * Math.exp(-(((u - .5) / .2) ** 2)) : 0)], patch = (a, b, v = 0, w = 1) => { c.beginPath(); for (let j = 0; j <= 8; j++) c.lineTo(...at(mix(a, b, j / 8), v)); for (let j = 8; j >= 0; j--) c.lineTo(...at(mix(a, b, j / 8), w)); c.closePath(); };
  c.save(); c.translate(x, y); c.scale(s, s); c.lineJoin = c.lineCap = 'round'; patch(0, 1); c.strokeStyle = '#fff'; c.lineWidth = 4; c.stroke(); c.fillStyle = FLEET.dyes[0]; c.fill();
  kinds.forEach((k, i) => weave(c, { p: { is: k === 'done' ? 'done' : 'now', agents: k === 'none' ? [] : [1], [k]: 1 }, a: i / 3, b: (i + 1) / 3 }, { at, patch, t: 0, end: 1, age: null, width: 38 })); c.restore();
}

return { drawCarpet, carpetSpot, carpetHit, carpetRow, FLEET_SIGNS };
})();
