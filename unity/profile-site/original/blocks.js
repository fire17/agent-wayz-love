/* The building blocks: the coins around an agent, its subagents on a string, letters that fly, and the index that explains every sign.
   What a block is comes as data (agentwayz/blocks.json, and what the person asked for); here is only how it looks. */
'use strict';

const HUES = { 'The guides': '#126a7c', 'Signs on the road': '#2456c9', 'What genies wear': '#b8641b', 'Ultracode': '#b0246f', 'The map': '#17a34a', 'The travellers': '#2f7be0', 'What it has running': '#d9480f', 'What it is doing': '#7048e8', 'How it is made': '#0c8599', 'Asked for': '#d6336c' };
const LINGER = 2.6;                                                  // a quick action stays in sight this long
const blocks = { all: [], by: new Map(), paths: new Map(), making: {} };

function takeBlocks(d) {
  blocks.all = d.blocks; blocks.by = new Map(d.blocks.map(b => [b.id, b])); blocks.paths = new Map(d.blocks.filter(b => b.icon).map(b => [b.id, new Path2D(b.icon)])); const was = blocks.making; blocks.making = d.making || {}; app.news = performance.now();
  if (!$('#index').hidden) { drawIndex(); if (blocks.making.id && was.state === '') $(`#index [data-id="${blocks.making.id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
}
/* what an agent has with it, from the server; the newest state of each part */
function takeParts(d) {
  const s = app.boards.get(d.with); if (!s) return; const a = (s.gear ||= new Map()).get(d.who) || s.gear.set(d.who, { parts: new Map() }).get(d.who); Object.assign(a, { fuel: d.fuel, model: d.model, effort: d.effort, called: d.called, stats: d.stats, speed: d.speed, folds: d.folds, permission: d.permission });
  const minds = s.minds.get(d.who) || s.minds.set(d.who, []).get(d.who), plain = m => String(m || '').replace(/\[.*?\]/g, ''); if (d.model && plain(minds.at(-1)?.model) !== plain(d.model)) minds.push({ t: s.now(), model: d.model });      // it has a new mind
  for (const p of d.parts) a.parts.set(p.id, { ...p, s: p.s - s.t0, e: p.e == null ? null : p.e - s.t0, again: p.again ? p.again - s.t0 : 0 });      // an ordinary action is no reason to draw faster (frame() in app.js)
}
/* those in sight at a moment: what runs, and what was just done */
function partsAt(story, name, t) {
  const g = story.gear?.get(name), out = []; if (!g) return out; const gone = story.mood(name, t)?.is === 'gone', shut = story.closed(name, t);      // what ran in a session that was closed ended with it, although nobody wrote that down
  for (const p of g.parts.values()) if (p.s <= t && (p.run && p.e != null ? t < p.e + LIES : p.e == null ? p.lasts ? !gone && Math.max(p.s, p.again || 0) > shut : t - p.s < 600 : t < Math.max(p.e, p.s + LINGER) + (p.how ? 2 : 0))) out.push(p); return out;
}
const hue = id => HUES[blocks.by.get(id)?.group] || '#666';

function coin(c, id, x, y, r, { n = 1, alpha = 1, fail = false, beat = 0, turn = 0 } = {}) {
  r = Math.max(0, r); beat = Math.min(1, Math.max(0, beat)); c.save(); c.globalAlpha *= alpha; c.translate(x, y); if (beat > 0) { c.strokeStyle = hue(id); c.globalAlpha *= 1; c.lineWidth = r * .14; c.beginPath(); c.arc(0, 0, r * (1.1 + (1 - beat) * 1.1), 0, 7); c.save(); c.globalAlpha = beat * alpha; c.stroke(); c.restore(); }
  c.fillStyle = '#fff'; c.strokeStyle = fail ? '#e5484d' : hue(id); c.lineWidth = r * .17; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.stroke();
  if (turn) { c.save(); c.rotate(turn); c.setLineDash([r * .7, r * .55]); c.lineWidth = r * .1; c.beginPath(); c.arc(0, 0, r * 1.28, 0, 7); c.stroke(); c.restore(); }
  const p = blocks.paths.get(id); if (p) { const k = r * 1.36 / 24; c.scale(k, k); c.translate(-12, -12); c.strokeStyle = fail ? '#e5484d' : hue(id); c.lineWidth = 2.1; c.lineCap = c.lineJoin = 'round'; c.stroke(p); c.setTransform(c.getTransform()); }
  c.restore(); if (n > 1) { c.save(); c.globalAlpha *= alpha; c.fillStyle = hue(id); c.beginPath(); c.arc(x + r * .78, y - r * .72, r * .56, 0, 7); c.fill(); say(c, String(Math.min(99, n)), x + r * .78, y - r * .69, { size: r * .72, weight: 700, color: '#fff' }); c.restore(); }
}

/* a subagent: a small one of its own form and colour, on a string to the one that sent it. It sleeps while it rests between two tasks */
function helper(c, x, y, s, t, look, tier, seed, ax, ay, p = {}) {
  c.save(); c.strokeStyle = look.tiers[tier][1]; c.lineWidth = 1.300 * s; c.setLineDash([3 * s, 3 * s]); c.beginPath(); c.moveTo(ax, ay); c.quadraticCurveTo((ax + x) / 2, Math.max(ay, y) + 9 * s, x, y - 2 * s); c.stroke(); c.restore();
  if ((p.model || '') !== p.being?.model) p.being = beingOf({ model: p.model }, tier);
  drawBeing(c, { x, y: y + 9 * s, angle: 0, scale: s * Math.min(.95, 27 / FORMS[p.being.form].tall), seed, asleep: !!p.rests, still: !!p.rests }, t, look, p.being);
}

/* how long ago one of these last gave a sign. When the past is played, its last sign may still lie ahead: then there was none yet */
const beatAge = (ps, t, t0) => Math.min(99, ...ps.map(p => p.last ? t - (p.last - t0) : 99).filter(a => a >= 0));

/* everything one agent has with it, drawn around where it stands */
function gear(S, c, x, y, s, name, tier, look, tall = 47) {
  const parts = S.with(name).filter(p => !p.run); if (!parts.length) return; const t = S.now, cy = y - (S.kind === 'genie' ? tall * .34 : 0) * s, minds = parts.filter(p => p.b === 'helper').sort((p, q) => !!p.rests - !!q.rests || p.s - q.s), groups = new Map();
  for (const p of parts) if (p.b !== 'helper') { if (!groups.has(p.b)) groups.set(p.b, []); groups.get(p.b).push(p); }
  /* in ranks of six, those at work first. Up close they step apart, so that each has room for its name */
  const ranks = 3, shown = minds.length > ranks * 6 ? minds.slice(0, ranks * 6 - 1) : minds, apart = ease((S.cam.k - 1.2) / .7), per = Math.max(3, Math.ceil(shown.length / ranks));
  const spot = i => { const col = i % 6; return [x - mix(40 + col * 25, 52 + (i % per) * 48, apart) * s, y + mix(6 + (col % 2) * 15 - Math.floor(i / 6) * 33, 14 - Math.floor(i / per) * 43, apart) * s]; };
  shown.forEach((p, i) => {
    const [hx, hy] = spot(i);
    helper(c, hx, hy, s * .82, t, look, tier, i * 2, x - 6 * s, y - 4 * s, p); S.hits.push([hx, hy - 4 * s, name, 15 * s, { run: p.id, w: 15 * s, h: 17 * s, small: true }]);
    if (apart > .9) say(c, p.text, hx, hy + 14 * s, { size: clamp(11.5 / S.cam.k, 5, 7.5), weight: 600, color: look.tiers[tier][1], width: 45 * s, most: 2, halo: 'rgba(255,255,255,.92)' });
  });
  if (shown.length < minds.length) { const [hx, hy] = spot(shown.length), r = 11 * s; c.fillStyle = look.tiers[tier][1]; c.beginPath(); c.arc(hx, hy, r, 0, 7); c.fill(); say(c, `+${minds.length - shown.length}`, hx, hy + .5 * s, { size: 10.5 * s, weight: 700, color: '#fff' }); S.hits.push([hx, hy, name, r]); }      // the rest is on its card
  const list = [...groups].sort((a, b) => a[0] < b[0] ? -1 : 1).slice(0, 7), n = list.length;
  const at = list.map(([id, ps], i) => { const a = t * .32 + i / n * Math.PI * 2, depth = Math.sin(a), age = Math.min(...ps.map(p => S.t - p.s)), left = Math.max(...ps.map(p => p.e == null ? 9 : Math.max(p.e, p.s + LINGER) - S.t)); return { id, ps, x: x + Math.cos(a) * 45 * s, y: cy + depth * 19 * s, depth, size: (10.5 + depth * 1.4) * s * ease(age / .35), alpha: clamp(left / .5) }; });
  for (const q of at.sort((a, b) => a.depth - b.depth)) { if (q.id === 'workflow') S.hits.push([q.x, q.y, name, q.size, { run: q.ps[0].id, w: q.size, h: q.size, small: true }]); S.coins?.push([q.x, q.y, q.size * 1.15]); const runs = q.ps.filter(p => p.e == null && p.lasts).length, last = beatAge(q.ps, S.t, S.story.t0); coin(c, q.id, q.x, q.y, q.size, { n: q.ps.length, alpha: q.alpha, fail: q.ps.some(p => p.how === 'failed'), beat: last < 1.4 ? 1 - last / 1.4 : 0, turn: runs ? t * 1.3 : 0 }); }
}

/* the road an agent has open but is not on */
function pennant(S, c, x, y, s, tier, look, name) {
  const [skin, dark] = look.tiers[tier], w = Math.sin(S.now * 2.2 + x) * 1.6 * s; c.save(); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = dark; c.lineWidth = 2.400 * s; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 25 * s); c.stroke();
  c.fillStyle = skin; c.strokeStyle = '#fff'; c.lineWidth = 1.600 * s; c.beginPath(); c.moveTo(x, y - 25 * s); c.quadraticCurveTo(x + 8 * s, y - 28 * s + w, x + 17 * s, y - 23 * s); c.lineTo(x + 13 * s, y - 18 * s + w * .5); c.lineTo(x + 17 * s, y - 13 * s); c.quadraticCurveTo(x + 8 * s, y - 17 * s + w, x, y - 13 * s); c.closePath(); c.fill(); c.stroke(); c.restore(); S.hits.push([x + 7 * s, y - 16 * s, name, 15 * s]);
}

/* letters from one of the crew to another fly over the map */
function letters(S, c, s) {
  for (const p of S.people) for (const q of S.story.gear?.get(p.name)?.parts.values() || []) {
    if (!q.from || S.t < q.s - .1 || S.t > q.s + 2.4) continue; const from = S.people.find(o => S.story.gear.get(o.name)?.called === q.from && o.name !== p.name), a = from && app.flyers.get(from.name), b = app.flyers.get(p.name); if (!a || !b) continue;
    const u = ease((S.t - q.s) / 2), x = mix(a.x, b.x, u), y = mix(a.y, b.y, u) - Math.sin(u * Math.PI) * 90 * s; coin(c, 'letter', x, y, 13 * s, { alpha: clamp((2.4 - S.t + q.s) / .4) });
  }
}

/* ── the index ──────────────────────────────────────────────────────────── */

const svg = b => `<svg viewBox="0 0 24 24" style="color:${hue(b.id)}"><path d="${b.icon}"/></svg>`;
function countBlocks() {
  const n = {}, S = app.last, add = (k, v = 1) => { n[k] = (n[k] || 0) + v; }; if (!S?.story.board) return n;
  for (const p of S.places) { add('place'); const l = S.life(p.id); if (l.state === 'arrived') add('reached'); if (l.state === 'blocked') add('closed'); add('road', p.roads.length); } add('end', S.ends.size); add('area', S.areas.length); add('words', S.cover.size); add('stop', S.story.halts.filter(h => h <= S.t).length); for (const [id, w] of S.g.ways) if (S.g.places.has(id)) add('way', w.length - 1);
  for (const g of S.signs || []) if (!(g.kind === 'gate' && !g.held) && !(g.kind === 'post' && !S.sign(g.id)?.question)) add('sign:' + { gate: 'oneway', post: 'signpost', star: 'upgrade' }[g.kind]); add('sign:jam', S.jams?.size || 0); for (const b of flock.out.values()) add('sign:' + b.id);
  for (const p of S.people) { add('agent'); if (['sleeps', 'waits', 'needs'].includes(p.is)) add(p.is); if (S.story.about?.[p.name]?.session) add('sign:speed'); const being = S.story.gear?.get(p.name)?.being; if (being?.model) { add('wear:colour-' + being.provider); add('wear:form-' + being.form); } for (const q of S.with(p.name)) { add(q.b); if (q.run) { add('fleet:carpet'); add('fleet:rider', q.run.agents.length); } } if (S.story.gear?.get(p.name)) { add('model'); add('fuel'); } } add('flag', S.flags || 0); return n;
}
function figure(cv, how) {
  const c = cv.getContext('2d'), look = ownLook(app.world.look), k = S_KIND(), being = beingOf({ model: 'claude-opus-5-6', fuel: .4 }, 2); c.clearRect(0, 0, 88, 88); if (how === 'helper') return helper(c, 52, 58, 2.1, 1, look, 2, 1, 10, 30, { model: 'claude-haiku-4-5' });
  DRIVERS[k](c, k === 'genie' ? { x: how === 'works' ? 46 : 36, y: 82, angle: 0, scale: 1.5, being, seed: 1, still: true, asleep: how === 'sleeps' } : { x: 44, y: 54, angle: 0, scale: 1.9, tier: 0, seed: 1, k: 1, asleep: how === 'sleeps', still: true, road: new Road([[8, 54], [70, 54]]) }, 1, look); if (how !== 'works') mood(c, k === 'genie' ? 38 : 40, k === 'genie' ? 72 : 76, 1.35, how, 1.1, look, 2);
}
const S_KIND = () => app.kind || app.world.driver;
/* what the drawings on the map mean: they come with the files that draw them */
const DRAWN = [...SIGNS.map((s, i) => ({ ...s, id: 'sign:' + s.id, group: i < GUIDES.length ? 'The guides' : 'Signs on the road' })), ...WEAR.map(s => ({ ...s, id: 'wear:' + s.id, group: 'What genies wear' })), ...FLEET_SIGNS.map(s => ({ ...s, id: 'fleet:' + s.id, group: 'Ultracode' }))];
function drawIndex() {
  const n = countBlocks(), groups = new Map(); for (const b of [...blocks.all, ...DRAWN]) { if (!groups.has(b.group)) groups.set(b.group, []); groups.get(b.group).push(b); }
  const order = ['Asked for', 'The travellers', 'The guides', 'Signs on the road', 'Ultracode', 'What genies wear', 'What it has running', 'What it is doing', 'The map', 'How it is made'].filter(g => groups.has(g)), kept = $('#want')?.value || '', top = $('#index').scrollTop;
  const row = b => { const li = el('li', {}, el('i', { className: 'sign' }), el('div', {}, el('b', { textContent: b.name, dir: 'auto' }), el('p', { textContent: b.meaning, dir: 'auto' }), ...(b.when?.says?.length ? [el('p', { className: 'when', textContent: 'Seen in: ' + b.when.says.slice(0, 5).join(', ') })] : [])), el('span', { className: 'count', textContent: n[b.id] || '' })); li.dataset.id = b.id; if (blocks.making.id === b.id) li.className = 'fresh'; const sign = li.firstChild; if (b.figure) { const cv = Object.assign(el('canvas'), { width: 88, height: 88 }); sign.append(cv); figure(cv, b.figure); } else if (b.draw) { sign.classList.add('drawn'); const cv = Object.assign(el('canvas'), { width: 88, height: 88 }); sign.append(cv); b.draw(cv.getContext('2d'), app.world.look); } else sign.innerHTML = svg(b); if (b.group === 'Asked for') li.append(el('button', { className: 'drop', title: 'Take it out again', innerHTML: ICON.close, onclick: () => post('block', { drop: b.id }) })); return li; };
  const m = blocks.making, ask = el('form', { onsubmit: async e => { e.preventDefault(); const text = $('#want').value.trim(); if (!text) return; $('#want').value = ''; try { await post('block', { text }); } catch (why) { blocks.making = { state: 'failed', says: why.message }; drawIndex(); } } }, el('label', { htmlFor: 'want', textContent: 'What else should the map show?' }), el('div', {}, el('input', { id: 'want', dir: 'auto', placeholder: 'For example: when tests are running', value: kept }), el('button', { type: 'submit', textContent: 'Ask', disabled: m.state === '' })), ...(m.says ? [el('p', { className: 'made ' + m.state, dir: 'auto', textContent: m.says })] : []));
  $('#index').replaceChildren(el('button', { className: 'close', innerHTML: ICON.close, ariaLabel: 'Close', onclick: () => openIndex(false) }), el('h2', { textContent: 'Index of the map' }), ask, el('nav', { ariaLabel: 'Parts of the index' }, ...order.map(g => el('button', { textContent: g, onclick: () => { const h = $(`#index h3[data-group="${g}"]`), box = $('#index'); box.scrollTo({ top: h.offsetTop - 12, behavior: 'smooth' }); } }))), ...order.flatMap(g => [el('h3', { textContent: g }), el('ul', {}, ...groups.get(g).map(row))])); for (const h of $('#index').querySelectorAll('h3')) h.dataset.group = h.textContent; $('#index').scrollTop = top; blocks.counted = JSON.stringify(n);
}
function openIndex(on = $('#index').hidden) { $('#index').hidden = !on; $('#key').setAttribute('aria-pressed', on); if (on) { shut(); drawIndex(); } app.touched = performance.now(); }
setInterval(() => { if ($('#index').hidden || document.activeElement?.id === 'want') return; const n = countBlocks(), now = JSON.stringify(n); if (now !== blocks.counted) { blocks.counted = now; for (const li of document.querySelectorAll('#index li')) li.querySelector('.count').textContent = n[li.dataset.id] || ''; } }, 700);
$('#key').onclick = () => openIndex();
