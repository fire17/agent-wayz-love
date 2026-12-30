/* What happens on a live map besides driving: gates where there is no way back, questions, jams, roads made better, the genies as they really are,
   their flying carpets, and the guides, who fly to whom they help. Every look and every theme gets it, because all of them draw through S.roads and S.drivers. */
'use strict';

/* how wide a road is and how much room a place takes, by the layout a look stands on */
const GROUND = { streets: { wide: 18, rx: 19, ry: 19, pace: 1.6 }, nest: { wide: 24, rx: 72, ry: 36, pace: 1.15, beside: false }, lines: { wide: 11, rx: 14, ry: 14, pace: 1.35 } };
/* the colours of the agents themselves, those of their sashes (ACCENTS in being.js): plain, dark, light */
const OWN = ACCENTS.map((a, i) => [a, ['#8a6100', '#7d1156', '#0f6a85', '#232577', '#47250f', '#5b34a3'][i], ['#fff2c9', '#ffdcf0', '#d8f6ff', '#dfe0ff', '#f0dccd', '#f1e8ff'][i]]);
const TURN = 3.4, LIES = 50;                                         // seconds: how long a new form takes, and how long a rolled carpet stays
const owned = new WeakMap(), ownLook = look => owned.get(look) || owned.set(look, { ...look, tiers: OWN }).get(look);

const groundOf = S => ({ beside: true, foot: 2, end: 1.38, grow: 1, ...GROUND[S.base], ...app.world.anchor });      // a theme says in its anchor what is different
const roomAt = (S, id) => { const g = groundOf(S), k = g.beside ? clamp(.5 / S.cam.k, 1, g.grow) : Math.max(1, labelSize(S.cam.k, 13, 21) / 17), end = S.ends.has(id) ? g.end : 1; return { rx: g.rx * k * end, ry: g.ry * k * end }; };
const sizeOf = S => groundOf(S).pace * clamp(.85 / S.cam.k, .85, 1.9);
/* no way back from here, not driven yet, and no yes */
const gated = (S, p) => !!p?.oneway && !S.sign(p.id).yes && S.life(p.id).state !== 'arrived';

/* ── signs beside the road ──────────────────────────────────────────────── */

/* where each one stands. Worked out before the names are written, so that these keep clear of them */
function plant(S, list) {
  const q = sizeOf(S) * .6, out = S.signs = [], { wide, beside, foot } = groundOf(S); names.keep = [];
  const put = (kind, id, x, y, half, high, more) => { out.push({ kind, id, x, y, ...more }); names.keep.push([x - half * q, y - high * q, x + half * q, y + 3 * q]); S.marks.push([x, y - high * q * .5, id, Math.max(half, high * .55) * q]); };
  for (const f of app.flyers.values()) {
    if (f.plate) names.keep.push(f.plate); if (f.x == null) continue;
    const z = sizeOf(S), still = f.stood && Math.hypot(f.x - f.stood[0], f.y - f.stood[1]) < .5 * z; f.stood = [f.x, f.y]; if (!still) continue;
    names.keep.push([f.x - 17 * z, f.y - 46 * z, f.x + 17 * z, f.y - 2 * z]);
    // Leave a narrow channel for the tail above a stationary driver. Moving drivers pass by freely.
    if (S.base==='streets' && globalThis.labelViews?.native(S) && S.people.some(q=>q.text && app.flyers.get(q.name)===f)) {
      (S.titleKeep ||= []).push([f.x-6*z, f.y-46*z-100/S.cam.k, f.x+6*z, f.y-46*z]);
    }
  }
  for (const r of list) {
    const id = r.to.id; if (!(r.from === (mainRoad(S, r.to, r.to.roads.filter(d => S.at(d) && S.birth(d) > 0)) || '')) || r.way || r.birth < .6) continue;
    const at = S.at(id), n = roomAt(S, id), sign = S.sign(id), there = S.life(id).state === 'arrived', nest = S.base === 'nest';
    if (r.to.oneway && !there) { const g = r.line.point(Math.max(.12, 1 - ((nest ? n.ry : n.rx) + 20 * q) / r.line.length)); put('gate', id, g.x, g.y + wide * .3, 18, 46, { held: !sign.yes, no: !!sign.no }); }
    if (sign.question || sign.answered && (S.t - sign.answered.t < 60 || S.pick === id)) put('post', id, at.x + (beside ? n.rx + 15 * q : n.rx * .74), at.y + (beside ? foot : -n.ry * .35), 19, 45, { asked: sign.question || sign.answered.question, answer: sign.answered });
    if (sign.upgrades && there) put('star', id, at.x - n.rx * (beside ? .95 : .82), at.y - n.ry * (beside ? .95 : .7) + 8 * q, 12, 20, { times: sign.upgrades });
  }
}

/* the person said no: a cross where the gate asked for the yes */
function refused(c, x, y, s) { x += 19 * s; y -= 43 * s; c.fillStyle = '#e5484d'; c.strokeStyle = '#fff'; c.lineWidth = 2.5 * s; c.beginPath(); c.arc(x, y, 9 * s, 0, 7); c.fill(); c.stroke(); cross(c, x, y, 7.5 * s, '#fff'); }

function roadside(S, c, list, s) {
  const q = s * .6, now = S.now, { wide } = groundOf(S), stuck = new Set(S.people.filter(p => p.is === 'jams').flatMap(p => p.on)); S.jams = new Map();
  for (const r of list) {
    if (r.way || !r.lead) continue; const there = r.life.state === 'arrived';
    if (there && S.sign(r.to.id).upgrades) { const edge = id => id ? (S.base === 'nest' ? roomAt(S, id).ry + 4 : roomAt(S, id).rx) / r.line.length : 0; drawUpgrade(c, r.line, edge(r.from), 1 - edge(r.to.id), s * .5, now, wide); }
    if (stuck.has(r.to.id) && !there) {
      const gap = (S.base === 'nest' ? roomAt(S, r.to.id).ry : roomAt(S, r.to.id).rx) + 6 * s, to = clamp(1 - gap / r.line.length, .3, 1), from = Math.max(0, to - 190 * s / r.line.length), p = r.line.point(to), b = r.line.point(mix(from, to, .34));
      drawJam(c, r.line, from, to, s * .62, now, wide * .82); jamBadge(c, b.x, b.y - (wide * .5 + 13 * q), q * 1.1, now); S.jams.set(r.to.id, { ...p, road: r.line, k: to });
    }
  }
  for (const p of S.places) if (!p.oneway && S.story.refused?.(p.id, S.t)) { const at = S.at(p.id), q = clamp(.8 / S.cam.k, .8, 2.4); if (at) refused(c, at.x - 6 * q, at.y + 34 * q, q); }              // refused by him: the road goes on without it
  for (const g of S.signs) {
    if (g.kind === 'star') upgradeBadge(c, g.x, g.y - 8 * q, q, now, g.times);
    if (g.kind === 'post') { const list_ = g.asked?.options || [], i = g.answer ? list_.indexOf(g.answer.text) : -1; signQuestion(c, g.x, g.y, q, now, { options: list_.length || 2, answered: !g.answer ? false : i < 0 ? true : i, since: g.answer ? S.t - g.answer.t : 9 }); }
    if (g.kind === 'gate') { signOneWay(c, g.x, g.y, q, now, { held: g.held }); if (g.no) refused(c, g.x, g.y, q); }
  }
}

/* ── who somebody is to look at ─────────────────────────────────────────── */

/* from its model, its gear and what it carries. Worked out again only when something of it changed */
function beingFor(S, name, model) {
  const g = S.story.gear?.get(name), skill = S.with(name).some(p => p.b === 'skill'), key = [model, g?.effort, g?.fuel, g?.folds, g?.permission, skill, S.story.own(name)].join();
  if (!g) return NOBODY[S.story.own(name)] ||= beingOf({}, S.story.own(name)); if (g.dressed !== key) { g.dressed = key; g.being = beingOf({ ...g, model, skill }, S.story.own(name)); } return g.being;
}
const NOBODY = [];
const mindOf = (S, name) => { const list = S.story.minds.get(name) || []; let i = -1; for (const m of list) if (m.t <= S.t) i++; return { i: Math.max(0, i), list }; };
const mindName = m => { const s = String(m || '').replace(/^claude-|\[.*?\]|-\d{8}$/g, '').replace(/-(\d+)-(\d+)$/, ' $1.$2').replace(/-(?=\d)/, ' '); return s && s[0].toUpperCase() + s.slice(1); };

/* what it looks like now; when its mind has changed since the last frame, it begins to turn into the new one */
function dress(S, name, f) {
  const { i, list } = mindOf(S, name), model = list[i]?.model || ''; if (f.mind != null && f.mind !== i && list[f.mind]) f.turn = { from: beingFor(S, name, list[f.mind].model), at: S.now, to: model }; f.mind = i;
  if (f.turn && S.now - f.turn.at > TURN) f.turn = null; return beingFor(S, name, model);
}

/* who it is, on a small plate under its feet, in its own colour. The names of places keep clear of it (plant); only in the nest, where they are written inside the rooms, it looks for a free side */
function plate(S, c, x, y, name, own, s) {
  const size = clamp(11.5 / S.cam.k, 10, 20); c.font = `600 ${size}px ${FACE}`; const w = c.measureText(name).width + size * .95, h = size * 1.42;
  if (S.base === 'nest') { const rooms = S.rooms_ ||= S.places.map(p => { const a = S.at(p.id), n = roomAt(S, p.id); return [a.x - n.rx * .8, a.y - size * 1.5, a.x + n.rx * .8, a.y + size * 1.5]; }), lost = ([u, v]) => rooms.reduce((sum, b) => sum + Math.max(0, Math.min(u + w / 2, b[2]) - Math.max(u - w / 2, b[0])) * Math.max(0, Math.min(v + h, b[3]) - Math.max(v, b[1])), 0); [x, y] = [[x, y], [x + w / 2 + 22 * s, y - 13 * s - h / 2], [x - w / 2 - 22 * s, y - 13 * s - h / 2], [x, y - 32 * s - h]].map((at, i) => [at, lost(at) + i * h]).sort((a, b) => a[1] - b[1])[0][0]; }
  c.fillStyle = OWN[own][1]; c.strokeStyle = '#fff'; c.lineWidth = size * .13; box(c, x - w / 2, y, w, h, size * .42); c.fill(); c.stroke();
  say(c, name, x, y + h * .53, { size, weight: 600, color: '#fff' }); return [x - w / 2, y, x + w / 2, y + h];
}

/* ── flying carpets ─────────────────────────────────────────────────────── */

const berths = new Map();
/* Beside its agent, where it covers the least of the map. Looked for again only when something has moved */
function berth(S, name, x, y, w, h, s) {
  const key = [Math.round(x / 50), Math.round(y / 50), Math.round(w / 20), Math.round(h / 20), S.places.length, Math.round(S.cam.k * 6), Math.round(S.cam.x / 90), Math.round(S.cam.y / 90), Math.round(S.view.w / 60), S.base, app.goto, S.pick].join(); let b = berths.get(S.story.id + name);
  if (!b || b.key !== key && S.now - b.at > (app.goto ? .4 : 1)) {
    const size = labelSize(S.cam.k), taken = S.places.filter(p => S.birth(p.id) > .3).map(p => { const a = S.at(p.id), n = roomAt(S, p.id); return [a.x - Math.max(n.rx, 62), a.y - n.ry - 6, a.x + Math.max(n.rx, 62), a.y + n.ry + size * 2.4]; });
    for (const q of S.people) { const f = app.flyers.get(q.name); if (f) taken.push([f.x - 45 * s, f.y - 92 * s, f.x + 45 * s, f.y + 14 * s]); } for (const [who, o] of berths) if (who !== S.story.id + name && who.startsWith(S.story.id) && S.now - o.seen < 1) taken.push(o.box); taken.push(...names.keep, ...names.done);
    const roads_ = S.ways_ ||= []; if (!roads_.length) for (const r of S.list) if (r.lead) for (let d = 0; d < r.line.length; d += 34) { const p = r.line.point(d / r.line.length); roads_.push([p.x - 12, p.y - 12, p.x + 12, p.y + 12]); }
    const [vx, vy] = S.cam.world(S.view.x, S.view.y, S.view), [wx, wy] = S.cam.world(S.view.x + S.view.w, S.view.y + S.view.h, S.view), over = (p, q) => Math.max(0, Math.min(p[2], q[2]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[3], q[3]) - Math.max(p[1], q[1])); let best = null, least = Infinity;
    const dear = [...new Set([app.goto, S.pick])].map(id => id && S.at(id) && [S.at(id), roomAt(S, id)]).filter(Boolean).map(([a, n]) => [a.x - n.rx - 84, a.y - n.ry - 44, a.x + n.rx + 84, a.y + n.ry + size * 3]);      // what the person is looking at stays free
    for (const [, at] of S.starts) taken.push([at.x - 30, at.y - 30, at.x + 30, at.y + 30]); const step = Math.max(46, (wx - vx) / 26);
    for (let X = vx + w / 2 + 6; X <= wx - w / 2; X += step) for (let Y = vy + h / 2; Y <= wy - h / 2 + 10; Y += step) {
      const dx = X - x, dy = Y - y, box_ = [X - w / 2, Y - h / 2, X + w / 2, Y + h / 2], cost = taken.reduce((sum, t) => sum + over(box_, t), 0) / (w * h) * 14 + dear.reduce((sum, t) => sum + over(box_, t), 0) / (w * h) * 120 + roads_.reduce((sum, t) => sum + over(box_, t), 0) / (w * h) * 2.4 + Math.hypot(dx, dy) / 700 + (b && Math.hypot(dx - b.to[0], dy - b.to[1]) < step ? -.2 : 0); if (cost < least) { least = cost; best = [dx, dy]; }
    }
    best ||= [0, -h / 2 - 90 * s];                                       // no room at all: right above it
    if (!b) berths.set(S.story.id + name, b = { dx: best[0], dy: best[1] }); Object.assign(b, { to: best, key, at: S.now });
  }
  const e = 1 - Math.exp(-S.dt * 3); b.dx = mix(b.dx, b.to[0], e); b.dy = mix(b.dy, b.to[1], e); b.seen = S.now; b.box = [x + b.dx - w / 2, y + b.dy - h / 2, x + b.dx + w / 2, y + b.dy + h / 2]; return b;
}

/* a workflow as it was at that moment: who had set off by then, and who was back */
function runAt(S, p) {
  if (S.t > S.story.now() - 4 || !p.run.agents.some(a => a.s)) return p.run; const t0 = S.story.t0, at = S.t + t0, agents = p.run.agents.filter(a => a.s && a.s <= at).map(a => a.e && a.e > at || !a.e && a.s && a.state !== 'works' && S.t < (p.e ?? Infinity) ? { ...a, state: 'works' } : a), last = agents.findLast(a => a.s && a.s <= at);
  return { ...p.run, agents, phase: last?.phase || p.run.phases[0] };
}
function carpets(S, c, q, x, y, s, look) {
  const all = S.with(q.name).filter(p => p.run).sort((a, b) => a.s - b.s).slice(-5), n = all.length; if (!n) return;
  const size = s * .78, hits = all.map((p, i) => carpetHit(0, 0, size, p.run, { i, n })), x0 = Math.min(...hits.map(h => h.x)), x1 = Math.max(...hits.map(h => h.x + h.w)), y0 = Math.min(...hits.map(h => h.y)) - 14 * size, y1 = Math.max(...hits.map(h => h.y + h.h)), b = berth(S, q.name, x, y, x1 - x0, y1 - y0, s), X = x + b.dx - (x0 + x1) / 2, Y = y + b.dy - (y0 + y1) / 2;
  all.map((p, i) => ({ p, i, y: carpetSpot(X, Y, size, { i, n }).y })).sort((a, b) => a.y - b.y).forEach(({ p, i }) => {
    const run = runAt(S, p), h = hits[i]; run.id ||= p.id; drawCarpet(c, X, Y, size, S.now, look, run, { i, n, ended: p.e == null || p.e > S.t ? null : S.t - p.e, from: [x, y - 14 * s] });
    S.hits.push([X + h.x + h.w / 2, Y + h.y + h.h / 2, q.name, h.h * .55, { run: p.id, w: h.w / 2, h: h.h / 2 }]);
  });
}

/* ── the travellers ─────────────────────────────────────────────────────── */

/* on a live map every agent is there once: where it works now. It flies from road to road; the others it has open keep its flag */
function travel(S, c, list, plain, s, { stop, swarm }) {
  const look = ownLook(plain), draw = DRIVERS[S.kind], genie = S.kind === 'genie', spots = new Map(); S.flags = 0; S.moving = false; S.list = list; S.coins = []; if (!S.signs) plant(S, list); roadside(S, c, list, s);
  for (const r of list) {
    const l = r.life; if (!r.lead || !(l.state === 'driving' || l.state === 'blocked') || !l.who) continue; const k = clamp(l.drive * Math.max(.3, 1 - stop / r.line.length)), p = r.line.point(k), who = S.people.find(q => q.name === l.who);
    if (who?.place === r.to.id) spots.set(l.who, { ...p, road: r.line, k, l }); else { S.flags++; pennant(S, c, p.x, p.y, s * .92, S.story.own(l.who), look, l.who); if (l.state === 'blocked') { const text = S.doing.get(r.to.id); if (text) S.says.push([p.x, p.y, text, S.story.own(l.who), look, s]); } }
  }
  let new_ = 0; const here = [];
  for (const q of S.people) {
    if (q.is === 'gone' && !spots.has(q.name)) continue; const a = S.at(q.rests), start = S.starts[0]?.[1], gate = q.is === 'waits' && S.signs.find(g => g.kind === 'gate' && g.held && S.g.places.get(g.id)?.who === q.name && S.g.places.get(g.id).needs.every(d => S.life(d).state === 'arrived')); let to = spots.get(q.name);
    if (q.is === 'jams' && S.jams.has(q.on[0])) to = S.jams.get(q.on[0]);                                       // it stands where its question holds the road
    else if (gate && !to) to = { x: gate.x - (swarm ? 0 : 30 * s), y: gate.y - (swarm ? 46 * s : 5), angle: 0, sits: true };
    if (!to && a) { const post = S.signs.some(g => g.kind === 'post' && g.id === q.rests); to = { x: a.x + (swarm ? post ? 122 : 88 : (post ? 68 : 28) * s), y: a.y + (swarm ? 0 : 6), angle: Math.PI, sits: true }; }
    if (!to && start) to = { x: start.x - new_++ * 34 * s, y: start.y + 24 * s, angle: 0, sits: true }; if (!to) continue;                            // new here: it stands at the beginning
    let f = app.flyers.get(q.name); if (!f) app.flyers.set(q.name, f = { x: to.x, y: to.y }); const far = Math.hypot(to.x - f.x, to.y - f.y), e = 1 - Math.exp(-S.dt * (far > 60 ? 2.6 : 7)); f.x = mix(f.x, to.x, e); f.y = mix(f.y, to.y, e); if (far > 3) S.moving = true; here.push({ q, f, to, far });
  }
  for (const { q, f } of here) carpets(S, c, q, f.x, f.y, s, look);
  for (const { q, f, to, far } of here) {
    const being = dress(S, q.name, f), kind = FORMS[being.form], tall = genie ? kind.tall : 30, lift = genie ? Math.min(34, far * .16) * s : 0, x = f.x, y = f.y - lift, is = to.l?.waits && q.is !== 'needs' ? 'waits' : q.is, moving = far > 12, still = !moving && (!['works', ''].includes(is) || !!to.sits), g = S.story.gear?.get(q.name), speed = app.pinned && q.is === 'works' ? g?.speed?.level || 0 : 0, session = !!S.story.about?.[q.name]?.session;
    gear(S, c, x, y, s, q.name, q.own, look, tall);
    const road = to.road && !moving ? to.road : new Road([[x - 70, y], [x, y]]), k = to.road && !moving ? to.k : 1, angle = moving ? Math.atan2(to.y - f.y, to.x - f.x) : to.angle, mid = y - (genie ? tall * .46 : 0) * s;
    if (S.kind === 'ant' && to.road && !moving && !still) for (let i = 3; i > 0; i--) { const kk = k - i * 24 * s / to.road.length; if (kk > 0) { const p = to.road.point(kk); draw(c, { ...p, scale: s * .8, tier: q.own, k: kk, road, seed: i * 2 }, S.now, look); } }
    if (S.kind !== 'light' && !still) speedLines(c, x, mid, s * .92, S.now, genie ? Math.cos(angle) < -.2 ? Math.PI : 0 : angle, speed);
    const d = { x, y, angle, scale: s, tier: q.own, k, road, seed: q.own * 3, sad: to.l?.state === 'blocked' || is === 'jams', load: !to.sits, asleep: is === 'sleeps' && !moving, still, moving: moving ? clamp(far / 90) : still ? 0 : speed * .5, being };
    if (genie && f.turn) { S.moving = true; drawEvolve(c, d, S.now, look, f.turn.from, being, (S.now - f.turn.at) / TURN); } else draw(c, d, S.now, look);
    if (session) { const [dx, dy] = [x - (genie ? kind.wide + 13 : 24) * s, y - (genie ? tall - 7 : 22) * s]; drawDial(c, dx, dy, 9 * s, S.now, { speed, gear: q.gear, dark: S.dark }); S.coins.push([dx, dy, 9 * s]); }
    const at_ = plate(S, c, x, y + (genie ? 4 : 13) * s, q.name, q.own, s); f.plate = moving ? null : at_;
    if (['sleeps', 'waits', 'needs', 'jams'].includes(is)) mood(c, x, y - (genie ? tall - 39 : -14) * s, s, is, S.now, look, q.own);
    S.hits.push([x, mid, q.name, (genie ? Math.max(20, tall * .5) : 24) * s]); if (app.who === q.name) { c.strokeStyle = '#ffb703'; c.lineWidth = 2.500 * s; c.beginPath(); c.arc(x, mid, (genie ? tall * .56 + 2 : 27) * s, 0, 7); c.stroke(); }
    if (!S.halted && q.text && (!to.sits || q.is === 'works' && q.fresh || ['sleeps', 'waits', 'needs', 'jams'].includes(q.is))) S.says.push([x, y - 6 * s, q.text, q.own, look, s, tall + 4, q.label, q]);
  }
  namesOver(c, S.coins); letters(S, c, s);
}

/* ── the guides ─────────────────────────────────────────────────────────── */

/* They sit on the edge of the bar at the bottom. When one has something to do it flies to whom it helps, stays a moment, and flies home. It goes by the clock on the
   wall, not by that of the map, so that a replay shows it at the speed one can see. */
const flock = { n: null, story: null, out: new Map(), perch: [] };     // n: how much of what the guides did has been seen here
const PERCH = 1.12, HELPS = 3.8, OLD = { watch: 'watchman', planner: 'surveyor' };
const guideName = id => OLD[id] || id;

function guides(S, c) {
  if(window.mapMotion?.full()){flock.perch=[];window.RainbowGuide?.leaveDrive();window.RoadGuide?.perch(0,0,false);return;}
  const time = $('#time').getBoundingClientRect(), small = S.w <= 760, home = i => [(small ? 26 : S.view.x + 26) + i * (small ? 34 : 43), time.top + 1], story = S.story, fresh = app.pinned ? 6 : 1e9; flock.perch = [];
  const until = t => story.helped.filter(h => h.t <= t).length, n = until(S.t);
  if (flock.story !== story.id) { flock.story = story.id; flock.n = until(S.t - (app.pinned ? 2 : 0)); flock.out.clear(); } if (flock.n == null || n < flock.n) flock.n = n;
  for (const h of story.helped.slice(flock.n, n).filter(h => S.t - h.t < fresh).slice(-6)) { const i = GUIDES.findIndex(g => g.id === guideName(h.guide)); if (i >= 0) { const [x, y] = home(i); flock.out.set(GUIDES[i].id + '/' + h.name, { id: GUIDES[i].id, i, name: h.name, text: h.text, x, y, began: S.now, ...flock.out.get(GUIDES[i].id + '/' + h.name), helps: 0, back: false }); } }
  flock.n = n;
  const drawn = story.ops.findLast(o => o.t <= S.t && o.o.op === 'place' && ['surveyor', 'planner'].includes(o.by)), spot = drawn && S.t - drawn.t < 3 && S.at(drawn.o.id) ? drawn.o.id : '', plans = app.pinned && app.planning[story.id] === ''; let surveyor = flock.out.get('surveyor/');
  if (spot && !surveyor) { const [x, y] = home(3); flock.out.set('surveyor/', surveyor = { id: 'surveyor', i: 3, name: '', text: '', x, y, began: S.now, helps: 0 }); } if (surveyor && spot) Object.assign(surveyor, { spot, helps: surveyor.helps && S.now, back: false });
  for (const [key, b] of flock.out) {
    const f = b.name ? app.flyers.get(b.name) : S.at(b.spot), [hx, hy] = home(b.i); let to = [hx, hy];
    if (!b.back && f) { const [x, y] = S.cam.screen(f.x, f.y, S.view), who = S.people.find(p => p.name === b.name), away = !b.name ? 34 : (25 * sizeOf(S) * S.cam.k + 14) * (who?.is === 'works' ? 1 : -1); b.side = Math.sign(away); to = [clamp(x + away, S.view.x + 20, S.w - 30), clamp(y + 2, 130, time.top - 30)]; } else b.back = true;
    if (b.helps && S.now - b.helps > HELPS || S.now - b.began > 14) b.back = true; const dx = to[0] - b.x, dy = to[1] - b.y, far = Math.hypot(dx, dy), step = Math.min(far, clamp(far * 3, 190, 1150) * S.dt); if (far > 1) { b.x += dx / far * step; b.y += dy / far * step; }
    const there = far - step < 5; if (there && b.back) { flock.out.delete(key); continue; } if (there && !b.helps) b.helps = S.now;
    drawGuide(c, b.id, b.x, b.y, PERCH, S.now, { busy: there, flying: !there, angle: there ? b.side < 0 ? 0 : Math.PI : Math.atan2(dy, dx) }); flock.perch.push([b.x, b.y - 16, b.id, 20]); if (there && b.text) tag(c, S, b.text, b.x, b.y + 5);
  }
  const [bx,by]=home(GUIDES.findIndex(g=>g.id==='roadguide'));
  const covered=small && !($('#card').hidden && $('#index').hidden);
  window.RoadGuide?.perch(bx,by,!covered);
  if (covered) { window.RainbowGuide?.leaveDrive(); return; }                 // on a narrow window the card lies where they sit
  const away = new Set([...flock.out.values()].map(b => b.id));
  GUIDES.forEach((g, i) => {
    if (g.id==='rainbowguide') {
      // A review is a signpost, not a new work event. Never invent a flight.
      const at=window.RainbowGuide?.perch(S,c,bx,by);
      if(at)flock.perch.push([at.x,at.y-at.scale*16,g.id,at.scale*16]);
      return;
    }
    if (away.has(g.id)) return; const [x, y] = home(i); drawGuide(c, g.id, x, y, PERCH, S.now, { busy: g.id === 'roadguide' ? window.RoadGuide?.alert() : g.id === 'surveyor' && plans }); flock.perch.push([x, y - 16, g.id, 20]); if (g.id!=='roadguide' && app.guided === g.id && !app.guide) tag(c, S, g.name, x, y - 62); });
  S.moving ||= flock.out.size > 0 || plans;
}
/* a few words under a guide: what it brings */
function tag(c, S, text, x, y) {
  const css = getComputedStyle(document.body), size = 12.5; c.font = `500 ${size}px ${FACE}`; const rows = lines(c, text, 190, 2), w = Math.max(...rows.map(r => c.measureText(r).width)) + 18, h = rows.length * 16 + 9, left = clamp(x - w / 2, S.view.x + 6, S.w - w - 10);
  c.save(); c.shadowColor = 'rgba(20,24,60,.28)'; c.shadowBlur = 8; c.shadowOffsetY = 2; c.fillStyle = css.getPropertyValue('--panel'); box(c, left, y, w, h, 8); c.fill(); c.restore(); say(c, rows.join(' '), left + w / 2, y + h / 2, { size, weight: 500, color: css.getPropertyValue('--ink'), width: 190, most: 2, lead: 1.28 });
}
const guideUnder = (x, y) => flock.perch.find(([px, py, , r]) => Math.hypot(px - x, py - y) < r)?.[2] || '';
