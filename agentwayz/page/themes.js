/* Themes: more ways to see the same map. A theme takes where things stand from one of the three looks and draws them in its own way.
   What every look must do alike is done here, once; a theme (themes/ID.js) says only what makes it itself. How to make one: docs/THEMES.md */
'use strict';

const THEMES = ['code-rain', 'wizards-map', 'paper-town', 'night-music', 'first-light', 'foundry', 'deep-sea'];

const { makeTheme, KIT } = (() => {
  /* ── a small box of tools ─────────────────────────────────────────────── */

  const TAU = Math.PI * 2, dpr = () => Math.min(2, devicePixelRatio || 1);
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };
  const smooth = (v, a = 0, b = 1) => { const u = clamp((v - a) / (b - a)); return u * u * (3 - 2 * u); };
  const sheet = (w, h, paint, scale = dpr()) => { const s = Object.assign(document.createElement('canvas'), { width: Math.ceil(w * scale), height: Math.ceil(h * scale) }), c = s.getContext('2d'); c.scale(scale, scale); paint(c, w, h); return s; };   // something drawn once and used often

  /* what takes long to work out (a shaky line, a sheet of paper) is worked out once, and kept as long as it is used */
  const kept = new Map();
  function once(key, make) { let v = kept.get(key); if (v === undefined) v = make(); else kept.delete(key); kept.set(key, v); if (kept.size > 1500) for (const old of kept.keys()) { kept.delete(old); if (kept.size < 1200) break; } return v; }
  /* long work in small steps, a few milliseconds of each frame: steps is a generator that yields often and returns what it made. Until it is done, what was there before stays */
  const works = new Map();
  function steadily(name, key, steps, hurry = false) {
    let w = works.get(name); if (!w) works.set(name, w = { made: null, key: null, job: null, at: 0 }); const now = performance.now(), until = now + (hurry ? 1e6 : now - w.at > 120 ? 24 : 3); w.at = now;
    if (!w.job && key !== w.key) { w.job = steps(); w.next = key; } if (w.job) { let r; do r = w.job.next(); while (!r.done && performance.now() < until); if (r.done) Object.assign(w, { made: r.value, key: w.next, job: null }); } return w.made;
  }
  const near = r => { const a = r.p[0], b = r.p[r.p.length - 1]; return [a[0], a[1], b[0], b[1], r.length].map(Math.round).join(); };

  /* a part of a road */
  function stroke(c, line, color, width, { from = 0, to = 1, dash = null, off = 0, cap = 'round', alpha = 1 } = {}) {
    if (to <= from) return; line.trace(c, from, to); const was = c.globalAlpha; c.globalAlpha = was * alpha; c.strokeStyle = color; c.lineWidth = width; c.lineCap = cap; c.lineJoin = 'round';
    if (dash) { c.setLineDash(dash); c.lineDashOffset = off; } c.stroke(); if (dash) c.setLineDash([]); c.lineCap = 'round'; c.globalAlpha = was;
  }
  /* something at every step of a road: fn(point, how far along 0..1, which) */
  function along(line, step, fn, { from = 0, to = 1, shift = 0 } = {}) { const n = Math.floor(line.length / step); for (let i = 0; i <= n; i++) { const k = (i + shift) * step / line.length; if (k >= from && k <= to) fn(line.point(k), k, i); } }
  /* soft light, painted once for each colour */
  function glow(c, x, y, r, color, alpha = 1) {
    if (alpha <= 0) return; const g = once('glow' + color, () => sheet(128, 128, q => { const v = q.createRadialGradient(64, 64, 0, 64, 64, 64); [[0, 1], [.25, .6], [.55, .2], [1, 0]].forEach(([s, a]) => v.addColorStop(s, rgba(color, a))); q.fillStyle = v; q.fillRect(0, 0, 128, 128); }, 1));
    const was = c.globalAlpha; c.globalAlpha = was * Math.min(1, alpha); c.drawImage(g, x - r, y - r, r * 2, r * 2); c.globalAlpha = was;
  }
  const poly = (c, pts, close = true) => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); if (close) c.closePath(); };

  /* ── what every place is at this moment ───────────────────────────────── */

  function sight(S, T) {
    const out = new Map(), grow = clamp(.5 / S.cam.k, 1, T.grow), stuck = new Set((S.people || []).filter(p => p.is === 'jams').flatMap(p => p.on || []));
    for (const p of S.places) {
      const at = S.at(p.id), k = S.birth(p.id); if (k <= 0) continue; const life = S.life(p.id), end = S.ends.has(p.id), state = { arrived: 'reached', driving: 'driving', blocked: 'blocked' }[life.state] || 'waiting';
      out.set(p.id, { p, id: p.id, title: p.title, x: at.x, y: at.y, from: at.from, flip: at.flip, k, end, state, drive: life.drive, dream: life.dream, tier: life.tier, since: state === 'reached' ? life.since ?? 9 : 0, age: S.t - S.story.born(p.id), fade: S.fade(p.id), size: p.size, kind: p.kind,
        R: T.size[end ? 1 : 0] * k * grow, grow: k * grow, seed: p.order * 1.7, picked: S.pick === p.id || S.hover === p.id, now: S.now, chosen: S.chosen?.get(p.id) || 0, dust: S.dust?.get(p.id) || 0, jam: stuck.has(p.id) && state !== 'reached', better: state === 'reached' && S.sign?.(p.id)?.upgrades || 0 });      // chosen: its number in the row the person picked; dust: how long nobody cared, 0..1
    }
    for (const q of out.values()) q.ready = q.state === 'waiting' && (q.p.needs || []).every(d => !out.has(d) || out.get(d).state === 'reached');      // nothing holds it: it could be driven now
    return out;
  }

  /* the ground an area covers, whichever way the layout runs */
  function hulls(S, T, see) {
    const out = [];
    for (const a of S.areas) {
      const mine = a.places.map(id => see.get(id)).filter(Boolean); if (!mine.length) continue; const [l, t, r, b] = T.room, xs = mine.map(q => q.x), ys = mine.map(q => q.y);
      const x0 = Math.min(...xs, ...mine.map(q => q.from ?? Infinity)) - l, y0 = Math.min(...ys) - t;
      out.push({ ...a, places: mine, k: Math.max(...mine.map(q => q.k)), x: x0, y: y0, w: Math.max(...xs) + r - x0, h: Math.max(...ys) + b - y0, done: mine.every(q => q.state === 'reached') });
    }
    return out;
  }

  /* Where the name of an area goes: at its edge, but where no place stands and no other name is. It stays where it is unless another spot is clearly better */
  const over = (p, q) => Math.max(0, Math.min(p[2], q[2]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[3], q[3]) - Math.max(p[1], q[1]));
  const under = (c, T, q, size) => { const at = T.spot ? T.spot(q) : q; c.font = `${T.names.weight} ${size}px ${FACE}`; const most = Math.max(at.wide || 0, T.names.width * Math.max(1, size / 17)), all = c.measureText(q.title).width, w = Math.min(all, most) / 2 + size * .3, y = at.y + (at.r ?? q.R * T.reach + 3) + size * .4; return [at.x - w, y, at.x + w, y + (all > most ? 2 : 1) * size * 1.18]; };      // where the name of a place will most likely stand
  function seat(c, T, areas, bodies, size) {
    const [px, py] = T.titles.pad || [.2, .62], taken = [...bodies, ...names.keep || []]; T.seats ||= new Map();
    for (const a of areas) {
      const [x, y] = T.titles.at(a, size); a.at = [x, y]; if (T.base === 'lines') { a.box = spread(c, a.title, x, y, size); continue; } c.font = `700 ${size}px ${FACE}`; const w = c.measureText(a.title).width / 2 + size * px, h = size * py, box_ = (u, v) => [x + u - w, y + v - h, x + u + w, y + v + h], room = Math.max(0, a.w / 2 - w), out = a.w / 2 + w * .4; let best = 0, least = Infinity, n = 0;
      // along the top, a little above it, along the bottom; in the middle, to the sides, or sticking out at a corner
      for (const [v, dear] of [[0, 0], [-1.1 * size, .6], [a.h + size * .5, 1.8]]) for (const [u, dearer] of [[0, 0], [-room / 2, .2], [room / 2, .2], [-room, .3], [room, .3], [-out, 1], [out, 1]]) { const cost = taken.reduce((s, t) => s + over(box_(u, v), t), 0) / (size * size) * 2 + dear + dearer - (T.seats.get(a.id) === n ? .5 : 0); if (cost < least) { least = cost; best = n; a.at = [x + u, y + v]; a.box = box_(u, v); } n++; }
      T.seats.set(a.id, best); taken.push(a.box);
    }
  }

  function share(S, T, see) { const all = [...see.values()], now = all.length ? all.filter(q => q.state === 'reached').length / all.length : 0; if (T.story !== S.story || Math.abs(T.part - now) > .3) T.part = now; T.story = S.story; return T.part += (now - T.part) * .03; }

  /* ── one frame ────────────────────────────────────────────────────────── */

  const layer = (c, alpha, draw) => { c.save(); c.globalAlpha = alpha; c.lineCap = c.lineJoin = 'round'; draw(); c.restore(); };
  function draw(c, S, T) {
    const k = S.cam.k, see = S.see = sight(S, T), news = S.story.messages.findLast(m => m.s <= S.t); S.fresh = news ? S.t - news.s : 99;      // seconds since something new was said
    S.minute = S.story.board ? 60 : S.story.pace || .5; S.part = share(S, T, see); const full = new Map();      // how long a minute of work is on this clock; how much of the map is reached, 0..1
    S.free = (x, y, r) => { const a = Math.floor(x / 16), b = Math.floor(y / 16), at = (i, j) => (a + i) * 9973 + b + j; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const p of full.get(at(i, j)) || []) if (Math.hypot(p[0] - x, p[1] - y) < r) return false; const k = at(0, 0); full.has(k) ? full.get(k).push([x, y]) : full.set(k, [[x, y]]); return true; };      // where roads share a stretch, what lies on them is drawn once; r up to 16
    layer(c, 1, () => T.background(c, S)); S.enter(c);
    if (T.ground) layer(c, 1, () => T.ground(c, S));
    const areas = hulls(S, T, see); for (const a of areas) layer(c, a.k, () => T.area(c, a, S));
    const list = S.roads((a, b, bulge) => T.way(S, a, b, bulge)); for (const r of list) r.q = see.get(r.to.id);
    for (const paint of T.roads) for (const r of list) if (r.q) layer(c, 1, () => paint(c, r, S));
    const [tMin, tMax] = T.titles.size, size = labelSize(k, tMin, tMax) * 1.12, others = [], signs = [], labels = [], ns = labelSize(k, ...T.names.size); seat(c, T, areas, [...see.values()].flatMap(q => k > .3 || q.end ? [T.body(q), under(c, T, q, ns)] : [T.body(q)]), size); for (const a of areas) others.push(a.box);
    if (k > .55) for (const r of list) if (r.label && r.birth > .9) { const p = r.line.point(r.way ? .5 : T.base === 'streets' ? .5 : .3), s = labelSize(k, 11, 17); others.push(spread(c, r.label, p.x, p.y, s)); labels.push([r.label, p.x, p.y, { size: s, weight: 600, color: T.names.soft, halo: T.names.halo }]); }
    for (const [id, at] of S.starts) if (S.g.maps.find(m => m.id === id)?.end || !S.places.length) layer(c, 1, () => T.start(c, at, S));
    const clock = S.clock(); if (T.base === 'lines' && clock != null) layer(c, 1, () => T.line(c, clock * Lines.px, S));
    for (const q of see.values()) {
      layer(c, q.fade, () => T.place(c, q, S)); if (q.picked) layer(c, q.fade, () => T.ring(c, q, S)); if (q.dust && T.neglected) layer(c, q.fade, () => T.neglected(c, q, S)); if (q.chosen && T.chosen) layer(c, q.fade, () => T.chosen(c, q, S));
      if (!T.inside && (k > .3 || q.end)) { const s = labelSize(k, ...T.names.size); const at = T.spot ? T.spot(q) : q; signs.push({ text: T.text ? T.text(q, S) : q.title, x: at.x, y: at.y, r: (at.r ?? q.R * T.reach + 3) + (q.chosen ? 9 : 0), up: q.flip === 0, size: s * (q.end ? 1.12 : 1), weight: q.end ? 700 : T.names.weight, color: T.names[q.state] || T.names.color, width: Math.max(at.wide || 0, T.names.width * Math.max(1, s / 17)), halo: T.names.halo, alpha: q.fade * q.k }); }
    }
    // every name goes over every place: what is drawn never covers what is written
    for (const a of areas) layer(c, a.k, () => T.title(c, a, ...a.at, size, S)); for (const l of labels) say(c, ...l); names(c, signs, others);
    if (T.after) layer(c, 1, () => T.after(c, S, list));
    S.drivers(c, list, T.look, T.pace, T.stop);
    S.leave(c); if (T.over) layer(c, 1, () => T.over(c, S));
  }

  /* ── what a theme gets when it says nothing about it ──────────────────── */

  const plain = {
    body(q) { const r = q.R * this.reach; return [q.x - r, q.y - r, q.x + r, q.y + r]; },
    background(c, S) { c.fillStyle = this.colors.ground; c.fillRect(0, 0, S.w, S.h); },
    area(c, a) { c.globalAlpha *= .12; c.fillStyle = this.colors.area; box(c, a.x, a.y, a.w, a.h, 40); c.fill(); },
    title(c, a, x, y, size) { say(c, a.title, x, y, { size, weight: 700, color: this.names.title || this.names.color, halo: this.names.halo }); },
    start(c, at, S) { const { start } = this.colors; c.fillStyle = start; c.globalAlpha = .22; c.beginPath(); c.arc(at.x, at.y, 25 + Math.sin(S.now * 2.4) * 3, 0, 7); c.fill(); c.globalAlpha = 1; c.beginPath(); c.arc(at.x, at.y, 11, 0, 7); c.fill(); },
    line(c, x, S) { const [, y0] = S.cam.world(0, 0, S.view), [, y1] = S.cam.world(0, S.h, S.view); c.strokeStyle = this.colors.pick; c.lineWidth = 1.6 / S.cam.k; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke(); },
    ring(c, q) { c.strokeStyle = this.colors.pick; c.lineWidth = 4; c.beginPath(); c.arc(q.x, q.y, q.R * this.reach + 6, 0, 7); c.stroke(); },
    place(c, q) {
      const C = this.colors, pop = q.state === 'reached' && q.since < .5 ? 1 + Math.sin(q.since / .5 * Math.PI) * .3 : 1; c.fillStyle = q.state === 'reached' ? C.reached : q.state === 'blocked' ? C.blocked : C.place; c.strokeStyle = q.ready ? C.pick : C.edge; c.lineWidth = 4;
      c.beginPath(); c.arc(q.x, q.y, q.R * pop, 0, 7); c.fill(); c.stroke(); if (q.state === 'driving') { c.strokeStyle = C.reached; c.beginPath(); c.arc(q.x, q.y, q.R, -Math.PI / 2, -Math.PI / 2 + q.drive * TAU); c.stroke(); }
      if (q.state === 'reached') tick(c, q.x, q.y, q.R * .8, C.mark); if (q.state === 'blocked') cross(c, q.x, q.y, q.R * .8, C.mark);
    },
  };
  const roads = C => [
    (c, r) => stroke(c, r.line, C.edge, r.way ? 13 : 22, { to: r.birth }), (c, r) => stroke(c, r.line, C.road, r.way ? 9 : 17, { to: r.birth }),
    (c, r) => stroke(c, r.line, C.dream, r.way ? 6 : 11, { to: r.dream, alpha: .6 }), (c, r) => stroke(c, r.line, r.bad ? C.blocked : C.reached, 12, { to: r.drive }),
    (c, r) => { if (r.shut) { const p = r.line.point(.62); cross(c, p.x, p.y, 15, C.blocked); } },
  ];
  /* what comes with each of the three layouts: how a road runs, where names go, how near a driver comes */
  const BASE = {
    streets: { way: (S, a, b, bulge) => Streets.road(S, a, b, bulge), room: [74, 52, 74, 64], titles: { size: [16, 30], at: a => [a.x + a.w / 2, a.y - 2] }, pace: 1.6, stop: { stop: 14, orbit: [34, 26] } },
    nest: { way: (S, a, b, bulge) => Nest.tunnel(a, b, bulge), room: [98, 62, 98, 58], titles: { size: [15, 28], at: a => [a.x + a.w / 2, a.y + 1] }, pace: 1.15, stop: { stop: 56, orbit: [84, 46], swarm: true } },
    lines: { way: (S, a, b, bulge) => Lines.track(a, b, bulge), room: [16, 40, 30, 44], titles: { size: [14, 23], at: (a, size) => [a.x - 12, a.y + 40] }, pace: 1.35, stop: { stop: 4, orbit: [26, 26] } },
  };
  const TIERS_ = [['#2f9bff', '#0b4f9e', '#cfe8ff'], ['#8a5cf6', '#4c2a9b', '#e6dcff'], ['#ff7a1a', '#9c3d00', '#ffe3c7']];

  function makeTheme(t) {
    const base = WORLDS.find(w => w.id === (t.base || 'streets')), T = { driver: base.driver, size: [16, 25], reach: 1, grow: 1.4, ...BASE[base.id], ...plain, ...t, base: base.id };
    T.colors = { ground: '#20242c', area: '#ffffff', road: '#3a4150', edge: '#59627a', dream: '#8fd6b0', reached: '#2fce78', blocked: '#ff5a5f', place: '#ffffff', mark: '#ffffff', pick: '#ffc93c', start: '#4aa3ff', ...t.colors };
    T.names = { size: [13, 25], weight: 600, width: 150, color: '#f2f4fa', soft: '#c3cadb', halo: rgba(T.colors.ground, .94), ...t.names }; T.look = { tiers: TIERS_, shade: 'rgba(0,0,0,.3)', eye: '#101936', core: '#ffffff', ant: '#e9ecff', load: '#ffd54a', ...t.look };
    T.roads = t.roads || roads(T.colors); T.layout = (S, g) => base.layout(S, g); T.draw = (c, S) => safely(c, S, T, base); if (t.font) T.face = `"${t.font.family}", Rubik, "Arial Hebrew", sans-serif`;
    T.anchor = { pace: T.pace, grow: T.grow, ...t.anchor }; dress(T); WORLDS.push(T); return T;
  }

  /* a mistake in a theme must never stop the map: then the look it stands on is shown instead, and the console says why */
  function safely(c, S, T, base) {
    const as = c.getTransform(); if (!T.broken) try { return draw(c, S, T); } catch (why) { T.broken = true; console.error(`The theme ${T.id} does not work: ${why.stack || why}`); for (let i = 0; i < 60; i++) c.restore(); c.setTransform(as); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.setLineDash([]); }
    base.draw(c, S);
  }

  /* the panels of the page in the colours of the theme */
  function dress(T) {
    const me = `body[data-world=${T.id}]`, vars = Object.entries(T.css || {}).map(([k, v]) => `--${k}: ${v};`).join(' '), file = f => `url("themes/fonts/${f}") format("truetype")`;
    const fonts = (T.font?.files || []).map(([f, weight]) => `@font-face { font-family: "${T.font.family}"; src: ${file(f)}; font-weight: ${weight}; font-display: block; }`).join('\n');
    document.head.append(Object.assign(document.createElement('style'), { textContent: `${fonts}\n${me} { ${vars} background: ${T.colors.ground};${T.face ? ` font-family: ${T.face};` : ''} }\n${me} :is(.said-by.new, #card .state.needs, #index .made.failed) { color: ${T.names.blocked || T.names.color}; }\n${(T.rules || '').replaceAll('&', me)}` }));
  }

  return { makeTheme, KIT: { TAU, dpr, rgba, smooth, sheet, once, steadily, near, stroke, along, glow, poly } };
})();

for (const id of THEMES) document.write(`<script src="themes/${id}.js"><\/script>`);

/* ── choosing one: the map as it is right now, in every theme ───────────────
   The first three looks stay in the bar, with the chosen theme beside them; all themes are in a tray behind one button. */
addEventListener('DOMContentLoaded', () => {
  const bar = document.querySelector('#worlds'); if (!bar || typeof setWorld !== 'function') return; const tray = el('aside', { id: 'tray', hidden: true, ariaLabel: 'Themes' }), knob = el('button', { id: 'more', textContent: 'Themes', onclick: () => open_(tray.hidden) }); knob.setAttribute('aria-expanded', 'false'); bar.after(el('div', { id: 'themes' }, knob)); document.body.append(tray);
  document.head.append(Object.assign(document.createElement('style'), { textContent: `#worlds button:nth-child(n+4):not([aria-checked=true]) { display: none; } #tray { position: fixed; z-index: 4; right: 18px; top: 84px; width: 452px; max-height: calc(100vh - 236px); overflow-y: auto; padding: 14px; border-radius: 18px; background: var(--panel); box-shadow: var(--lift); display: grid; grid-template-columns: 1fr 1fr; gap: 12px; scrollbar-width: thin; }
    #tray button { text-align: start; border-radius: 12px; padding: 0 0 6px; } #tray canvas { position: static; width: 100%; height: 92px; border-radius: 10px; display: block; margin-bottom: 7px; } #tray b { font-weight: 600; } #tray p { font-size: 13px; line-height: 1.35; color: var(--soft); text-wrap: pretty; } #tray [aria-pressed=true] canvas { outline: 3px solid var(--key); outline-offset: 2px; } #more[aria-expanded=true] { background: var(--tray); color: var(--ink); } @media (min-width: 1421px) { #sign { max-width: min(470px, calc(100vw - 1184px)); } } @media (min-width: 1181px) and (max-width: 1420px) { #sign { top: 80px; } } @media (max-width: 760px) { #themes { display: none; } }` }));
  function small(w, W, H) {                                                    // the same moment through a small window, where the work is
    const S = app.last, L = w.layout({ story: S.story, t: S.t }, S.story.settled(S.t)), spot = id => L.spots.get(id), d = KIT.dpr(), cv = Object.assign(el('canvas'), { width: W * d, height: H * d }), c = cv.getContext('2d'), Z = { ...S, L, w: W, h: H, view: { x: 0, y: 0, w: W, h: H }, at: spot, pick: '', hover: '', hot: new Set(), kind: w.driver, base: w.base || w.id, hurry: true, says: [], hits: [], cam: new Camera(), places: S.places.filter(p => spot(p.id)), areas: L.blocks.filter(b => S.g.areas.has(b.id)), starts: [...L.starts].filter(([id]) => S.g.maps.some(m => m.id === id)) };
    const all = Z.places.map(p => spot(p.id)), work = Z.places.filter(p => ['driving', 'blocked'].includes(S.life(p.id).state)).map(p => spot(p.id)), mid = (work.length ? work : all).reduce((s, p, i, l) => ({ x: s.x + p.x / l.length, y: s.y + p.y / l.length }), { x: 0, y: 0 }); Object.assign(Z.cam, { ...mid, k: .295 });
    Z.enter = q => { q.save(); q.translate(W / 2, H / 2); q.scale(Z.cam.k, Z.cam.k); q.translate(-Z.cam.x, -Z.cam.y); }; Z.leave = q => q.restore(); Z.roads = make => roads(Z, make); Z.drivers = () => {}; names.keep = []; c.scale(d, d); w.draw(c, Z); return cv;
  }
  function open_(on) {
    if (on) { openIndex(false); meet(''); pick(''); } tray.hidden = !on; knob.setAttribute('aria-expanded', on); if (!on) return tray.replaceChildren(); const face = FACE;
    tray.replaceChildren(...WORLDS.slice(3).map(w => { const b = el('button', { onclick: () => { setWorld(w.id); mark(); } }, el('canvas'), el('b', { textContent: w.name }), el('p', { textContent: w.says || '' })); b.dataset.id = w.id; try { FACE = w.face || face; b.firstChild.replaceWith(small(w, 206, 92)); } catch (why) { console.warn(w.id, why); } return b; })); FACE = face; mark();
  }
  const mark = () => { for (const b of tray.children) b.setAttribute('aria-pressed', b.dataset.id === app.world.id); };
  addEventListener('keydown', e => { if (e.key === 'Escape' && !tray.hidden) open_(false); }); document.addEventListener('pointerdown', e => { if (!tray.hidden && !tray.contains(e.target) && e.target !== knob) open_(false); }, true);
});
