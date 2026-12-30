/* How fast a map goes, and what lies around on it: the speedometer on the bar at the bottom, the panel behind it, dust and cobwebs on neglected stops, and the
   hammock over an agent that rests while only its helpers work. What is neglected, who leans and how fast is decided in agentwayz/push.py; here is how it looks.
   Loaded last: it needs the whole page, and tells the index and the cards what they have to know of it. */
'use strict';

const { drawNeglect, drawLean, drawSpeed, openPace, takePace, roadDust, paces, PACE_SIGNS } = (() => {
  const P = { pace: {}, lying: {}, came: new Map(), dust: new Map(), at: null, drawn: '', asked: '' };      // came: when a stop was first heard to be neglected, on the clock of its map
  const LONG = { park: Infinity, low: 3600, normal: 900, high: 300, full: 120 };                           // as in push.py, for looking back in time
  const HEALTH = { fresh: '#2fb866', busy: '#2f7be0', tired: '#e08a00', slow: '#b98a2e', stuck: '#e5484d', resting: '#7b8bd6', away: '#8b96bd' };
  const css = name => getComputedStyle(document.body).getPropertyValue('--' + name).trim(), here = () => P.pace[app.story?.id], lying = () => P.lying[app.story?.id] || [];
  const span = s => s < 90 ? 'a minute' : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(s < 36000 ? 1 : 0).replace('.0', '')} hours`;

  /* ── dust and a cobweb ────────────────────────────────────────────────────
     x, y is the middle of a stop of radius 16 s; age 0..1 is how long it lies there; big: how much larger the web is drawn than the stop, for far away.
     Pale threads on dark ground, dark ones on light */
  const REST = seeded('web'), RAYS = Array.from({ length: 8 }, (_, i) => ({ a: (i + .5) / 8 * Math.PI * 2 + (REST() - .5) * .3, r: .84 + REST() * .3 })), MOTES = Array.from({ length: 7 }, () => [REST(), REST(), REST()]);
  function drawNeglect(c, x, y, s, t, age = .5, pale = app.dark, big = 1) {
    const k = clamp(age), R = 10 + 11 * k, rings = 2 + Math.round(k), hub = [12, -13], sway = Math.sin(t * .7) * .035;
    c.save(); c.translate(x, y); c.scale(s, s); c.lineCap = c.lineJoin = 'round';
    c.fillStyle = pale ? `rgba(200,196,214,${.1 + .22 * k})` : `rgba(126,120,112,${.1 + .24 * k})`; c.beginPath(); c.arc(0, 0, 18, 0, 7); c.fill();                                             // it goes grey
    for (const [dx, dy, a, b] of [[-9, 15.500, 7, 2.600], [4, 17, 9, 3.200], [13, 15, 6, 2.300]]) { c.fillStyle = pale ? '#a7a0b8' : '#b3aa9c'; c.beginPath(); c.ellipse(dx, dy, a * (.55 + .5 * k), b * (.5 + .6 * k), 0, 0, 7); c.fill(); }
    for (const [i, [u, v, w]] of MOTES.entries()) { if (i > 2 + k * 5) break; const f = (t * (.03 + w * .03) + u) % 1; c.globalAlpha = Math.sin(f * Math.PI) * .8; c.fillStyle = pale ? '#d9d4e6' : '#9d9384'; c.beginPath(); c.arc(-15 + v * 32 + Math.sin(t * .5 + i) * 2, 15 - f * 26, .9 + w * .7, 0, 7); c.fill(); }
    c.globalAlpha = 1; c.translate(...hub); c.scale(big, big); c.rotate(sway); const tip = (q, u) => [Math.cos(q.a) * R * q.r * u, Math.sin(q.a) * R * q.r * u];
    const web = () => { c.beginPath(); for (const q of RAYS) { c.moveTo(0, 0); c.lineTo(...tip(q, 1.140)); } for (let n = 1; n <= rings; n++) { const u = n / rings * .96; RAYS.forEach((q, i) => { const p = RAYS[(i + 1) % RAYS.length], a = tip(q, u), b = tip(p, u); c.moveTo(...a); c.quadraticCurveTo((a[0] + b[0]) * .36, (a[1] + b[1]) * .36, ...b); }); } c.stroke(); };
    c.strokeStyle = pale ? 'rgba(20,14,38,.55)' : 'rgba(255,255,255,.9)'; c.lineWidth = big > 1.200 ? 2.100 : 3; web(); c.strokeStyle = pale ? '#f1edff' : '#56607f'; c.lineWidth = 1.150; web();
    if (k > .6) {                                                              // after a very long time somebody lives there
      const drop = R * .62 + 4 + Math.sin(t * .9) * 1.200, sx = R * .62, line = pale ? '#f1edff' : '#626b8c'; c.rotate(-sway); c.strokeStyle = line; c.lineWidth = .8; c.beginPath(); c.moveTo(sx, R * .4); c.lineTo(sx, drop); c.stroke();
      c.fillStyle = pale ? '#f1edff' : '#2c3150'; c.strokeStyle = c.fillStyle; c.lineWidth = .8; c.beginPath(); for (const side of [-1, 1]) for (const q of [-1.300, .2, 1.700]) { c.moveTo(sx, drop + 1.500); c.quadraticCurveTo(sx + side * 3, drop + q - 1, sx + side * 4.200, drop + q + 1.800); } c.stroke(); c.beginPath(); c.ellipse(sx, drop + 1.800, 1.900, 2.300, 0, 0, 7); c.fill();
    }
    c.restore();
  }

  /* a hammock: it rests, and only its helpers work */
  function drawLean(c, x, y, s, t) {
    const w = Math.sin(t * 1.200) * .9; c.save(); c.translate(x, y); c.scale(s, s); c.lineCap = c.lineJoin = 'round'; c.fillStyle = '#fff'; c.strokeStyle = '#0c8599'; c.lineWidth = 1.900; c.beginPath(); c.arc(0, 0, 12, 0, 7); c.fill(); c.stroke();
    c.strokeStyle = '#7d5a34'; c.lineWidth = 1.800; c.beginPath(); c.moveTo(-7.600, 6); c.lineTo(-7.600, -5.600); c.moveTo(7.600, 6); c.lineTo(7.600, -5.600); c.stroke();
    c.fillStyle = '#f3b37a'; c.beginPath(); c.arc(-3.300, -.6 + w * .3, 2, 0, 7); c.fill(); c.fillStyle = '#0c8599'; c.beginPath(); c.moveTo(-7.600, -4); c.quadraticCurveTo(w, 8.600, 7.600, -4); c.quadraticCurveTo(w, 4.200, -7.600, -4); c.fill(); c.restore();
  }

  /* ── the speedometer ──────────────────────────────────────────────────── */
  const A0 = Math.PI * .75, SWEEP = Math.PI * 1.500, tint = v => v < .12 ? '#8b96bd' : v < .35 ? '#e9a417' : '#2fb866';
  function drawSpeed(c, x, y, r, v) {
    const ink = css('ink'), some = v != null, k = clamp(v || 0); c.save(); c.translate(x, y); c.lineCap = 'round';
    c.fillStyle = css('panel'); c.strokeStyle = css('line'); c.lineWidth = r * .045; c.beginPath(); c.arc(0, 0, r * .97, 0, 7); c.fill(); c.stroke();
    c.lineWidth = r * .13; c.strokeStyle = css('tray'); c.beginPath(); c.arc(0, 0, r * .78, A0, A0 + SWEEP); c.stroke(); if (k > .01) { c.strokeStyle = tint(k); c.beginPath(); c.arc(0, 0, r * .78, A0, A0 + SWEEP * k); c.stroke(); }
    c.strokeStyle = css('soft'); for (let i = 0; i <= 10; i++) { const a = A0 + SWEEP * i / 10, far = i % 5 ? .6 : .55; c.globalAlpha = i % 5 ? .45 : .9; c.lineWidth = r * (i % 5 ? .02 : .035); c.beginPath(); c.moveTo(Math.cos(a) * r * .65, Math.sin(a) * r * .65); c.lineTo(Math.cos(a) * r * far, Math.sin(a) * r * far); c.stroke(); } c.globalAlpha = 1;
    say(c, some ? String(Math.round(k * 100)) : '–', 0, r * .6, { size: r * .36, weight: 700, color: ink });
    c.rotate(A0 + SWEEP * k); c.fillStyle = some ? ink : css('soft'); c.beginPath(); c.moveTo(-r * .14, -r * .05); c.lineTo(r * .68, -r * .012); c.lineTo(r * .68, r * .012); c.lineTo(-r * .14, r * .05); c.closePath(); c.fill(); c.beginPath(); c.arc(0, 0, r * .1, 0, 7); c.fill(); c.fillStyle = css('panel'); c.beginPath(); c.arc(0, 0, r * .04, 0, 7); c.fill(); c.restore();
  }

  const knob = el('button', { id: 'pace', hidden: true, onclick: () => openPace() }, Object.assign(el('canvas'), { width: 208, height: 208 }), el('span', {}, el('b'), el('small'))), sheet = el('aside', { id: 'paces', hidden: true, ariaLabel: 'How fast this map goes, and what lies around' });
  document.body.append(knob, sheet); knob.setAttribute('aria-expanded', 'false');

  function gauge(S) {                                                      // not while one looks back: these are the figures of now
    const now = here(); knob.hidden = !S.story.board || !now || !app.pinned; if (knob.hidden) { if (!sheet.hidden) openPace(false); return; }
    const small = innerWidth <= 760; knob.style.left = (small ? 188 : S.view.x + 226) + 'px'; const to = now.average ?? 0; P.at ??= to; P.at += (to - P.at) * (1 - Math.exp(-S.dt * 2)); if (Math.abs(to - P.at) < .003) P.at = to;
    const n = new Set(lying().flatMap(r => r.ids.length ? r.ids : [r.id])).size, key = [P.at.toFixed(3), now.average == null, app.world.id, now.line, n, app.pinned].join(); if (key === P.drawn) return; P.drawn = key;
    const c = knob.firstChild.getContext('2d'); c.clearRect(0, 0, 208, 208); drawSpeed(c, 104, 104, 102, now.average == null ? null : P.at);
    const [b, small_] = knob.lastChild.children; b.textContent = now.line; small_.textContent = n ? `${n} neglected waypoint${n === 1 ? '' : 'z'}` : 'Nothing lies around'; small_.className = n ? 'some' : '';
    knob.ariaLabel = `Average speed ${now.average == null ? 'unknown, nobody has anything to do' : `${Math.round(to * 100)} of 100`}. ${now.line}. ${small_.textContent}. Open`; knob.title = 'Average speed of everybody who has something to do, right now. Who rests counts as 0';
  }

  /* ── the panel ─────────────────────────────────────────────────────────── */
  function openPace(on = sheet.hidden) { if (on) { openIndex(false); shut(); } sheet.hidden = !on; P.asked = ''; knob.setAttribute('aria-expanded', on); app.touched = performance.now(); if (on) { sheet.scrollTop = 0; if (app.last) panel(app.last); } }
  const go = id => () => { openPace(false); pick(id); app.goto = id; if (app.last) app.last.cam.free = false; };

  /* somebody new for a stop: the page that can send agents out does it; without it, the words that would go out are shown, and nothing is sent */
  function put(r) { if (window.launchStops && r.ids.length) { openPace(false); return window.launchStops(r.ids); } P.asked = P.asked === r.id ? '' : r.id; if (app.last) panel(app.last); }

  function panel(S) {
    const now = here(), t0 = S.story.t0, t = S.story.now(), rows = lying(), wait = now?.wait, can = !!window.launchStops; if (!now) return openPace(false);
    const e = now.ends, till = e.from ? `${span(e.from * 60)}${e.to > e.from ? ` to ${span(e.to * 60)}` : ''}, if nothing new is asked` : `Cannot be said yet. ${e.why}`, fact = (title, ...what) => el('div', {}, el('dt', { textContent: title }), el('dd', {}, ...what));
    renew(sheet, [
      ['head', [now.average, now.of, now.line, app.world.id], () => [el('button', { className: 'close', innerHTML: ICON.close, ariaLabel: 'Close', onclick: () => openPace(false) }), el('div', { className: 'speed' }, picture(c => drawSpeed(c, 104, 104, 102, now.average), 104, 104.500), el('div', {}, el('h2', { textContent: 'Average speed' }), para(now.average == null ? 'Nobody has anything to do right now.' : `Of ${now.of === 1 ? 'the one agent that has' : `${now.of} agents that have`} something to do. Who rests counts as 0.`)))]],
      ['facts', [now.line, now.hour, wait?.id, wait && span(t + t0 - wait.since), till], () => [el('dl', {}, fact('Now', now.line + '.'), fact('In the last hour', now.hour === 1 ? '1 waypoint reached.' : `${now.hour} waypointz reached.`),
        fact('Longest wait', ...(wait ? [el('button', { ...AUTO, className: 'link', textContent: wait.title, onclick: go(wait.id) }), `, for ${span(t + t0 - wait.since)}.`] : ['Nothing waits.'])), fact('All reached', till[0].toUpperCase() + till.slice(1) + (e.from ? '.' : '')))]],
      ['agents', [now.agents, app.world.id, S.dark], () => [head('The agents'), el('ul', { className: 'agents' }, ...now.agents.map(a => { const full = Math.round(a.fuel * 100), dot = el('i'), bar = el('i'); dot.style.background = HEALTH[a.health]; bar.style.cssText = `width:${Math.min(100, full)}%;background:${full > 85 ? '#e5484d' : full > 70 ? '#e9a417' : '#0c8599'}`;
        return el('li', {}, picture(c => drawDial(c, 44, 44, 40, 0, { speed: a.level, gear: a.gear, dark: S.dark }), 40), el('div', {}, el('p', { className: 'name' }, el('button', { textContent: a.name, title: 'Its card', onclick: () => { openPace(false); meet(a.name); } }), el('span', { className: 'health' }, dot, a.health)), para(a.why, 'when')), el('div', { className: 'full', title: 'How much of its memory is full' }, el('b', { textContent: `${full}%` }), el('div', { className: 'fuel' }, bar), el('small', { textContent: 'memory' }))); }))]],
      ['lying', [rows.map(r => [r.id, r.text, r.title, span(t + t0 - r.since)]), P.asked, can, app.world.id], () => [head(rows.length ? `Neglected, the worst first` : 'Neglected'), rows.length ? el('ul', { className: 'lying' }, ...rows.slice(0, 30).map(r => { const age = grown(t + t0 - r.since, r.limit), open = P.asked === r.id;
        return el('li', {}, picture(c => drawNeglect(c, 38, 50, 1.500, 1, age), 38), el('div', {}, r.ids.length ? el('button', { ...AUTO, className: 'where', textContent: r.title, title: 'Show this waypoint', onclick: go(r.ids[0]) }) : el('b', { textContent: r.title }), para(r.text, 'when'), el('p', { className: 'acts' }, el('button', { textContent: 'Put somebody on it', ariaExpanded: can ? null : String(open), onclick: () => put(r) }), el('span', { textContent: `for ${span(t + t0 - r.since)}` })),
          ...(open ? [el('div', { className: 'letter' }, para(r.to ? `Nothing was sent. These words would go to ${r.to}:` : 'Nothing was sent, and nobody on this map has a session to send it to. The words would be:'), el('pre', { ...AUTO, textContent: r.letter }))] : []))); })) : para('Nothing lies around. Every waypoint that is ready has somebody on it, or waits for you.')]],
    ]);
  }

  /* ── on the map ────────────────────────────────────────────────────────── */
  const grown = (age, limit) => .15 + .85 * clamp((age / Math.max(1, limit) - 1) / 5);
  /* what is neglected at this moment: now as the server says it; back in time only what can be seen from the map alone, the stops nobody had left for */
  function dusty(S) {
    const s = S.story, out = new Map(), add = (id, k) => out.set(id, Math.max(k, out.get(id) || 0));
    if (app.pinned) { for (const r of lying()) for (const id of r.ids) { const trip = s.trips.get(id)?.at(-1), came = P.came.get(s.id + '/' + id) ?? Infinity; if (!(trip && trip.t > came)) add(id, grown(S.t + s.t0 - r.since, r.limit)); } return out; }
    for (const p of S.places) { if (S.life(p.id).state !== 'mapped' || p.who === 'you' || gated(S, p) || !p.needs.every(d => S.life(d).state === 'arrived')) continue; const since = Math.max(s.born(p.id), ...p.needs.map(d => s.trips.get(d)?.findLast(x => x.op === 'arrive' && x.t <= S.t)?.t || 0)), limit = LONG[s.gearOf(p.who, S.t)]; if (S.t - since > limit) add(p.id, grown(S.t - since, limit)); }
    return out;
  }
  function roadDust(c, S) {
    if (!S.story.board) return; const list = dusty(S), pale = S.base === 'nest' || S.dark, nest = S.base === 'nest'; S.dusty = list.size; if (P.of !== S.story.id) { P.of = S.story.id; P.dust.clear(); }
    for (const id of list.keys()) if (!P.dust.has(id)) P.dust.set(id, { seen: 0, age: 0 }); S.enter(c);
    for (const [id, d] of P.dust) {                                             // it comes slowly, and is gone at once when somebody leaves for it
      const to = list.get(id), at = S.at(id); d.seen = clamp(d.seen + (to ? S.dt * .8 : -S.dt * 5)); if (to) d.age = to; if (!to && !d.seen || !at) { P.dust.delete(id); continue; }
      const n = roomAt(S, id), q = nest ? 1.250 : n.rx / 19 * (S.base === 'lines' ? 1.150 : 1), big = clamp(.75 / S.cam.k, 1, 1.500); c.globalAlpha = d.seen * S.fade(id) * S.birth(id); if (c.globalAlpha > .01) drawNeglect(c, nest ? at.x + n.rx * .74 : at.x, nest ? at.y - n.ry * .42 : at.y, q, S.now, d.age, pale, big); c.globalAlpha = 1;
    }
    const s = sizeOf(S); for (const p of S.people) { const f = p.is === 'leans' && app.flyers.get(p.name); if (!f) continue; const genie = S.kind === 'genie', tall = FORMS[S.story.gear?.get(p.name)?.being?.form]?.tall || 47; drawLean(c, f.x + 15 * s, f.y - (genie ? tall - 3 : 22) * s, s, S.now); if (p.text && !S.says.some(b => b[2] === p.text)) S.says.push([f.x, f.y - 6 * s, p.text, p.own, ownLook(app.world.look), s, tall + 4]); }
    S.leave(c);
  }
  function paces(S) { gauge(S); if (sheet.hidden) return; if (!$('#card').hidden || !$('#index').hidden || $('#tray')?.hidden === false) return openPace(false); panel(S); }

  /* news of the server: {pace: {map: …}} often, {lying: {map: […]}} when something changed */
  function takePace(d) {
    if (d.pace) P.pace = d.pace; if (d.lying) { P.lying = d.lying; const all = new Set(); for (const [mid, rows] of Object.entries(d.lying)) for (const r of rows) for (const id of r.ids) { const key = mid + '/' + id; all.add(key); if (!P.came.has(key)) P.came.set(key, app.boards.get(mid)?.now() ?? 0); } for (const key of P.came.keys()) if (!all.has(key)) P.came.delete(key); }
    app.news = performance.now();
  }
  addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) openPace(false); });

  const PACE_SIGNS = [
    { id: 'neglected', name: 'Neglected waypoint', meaning: 'Nobody has been here for a long time, although somebody could. The web grows with the time, and is gone when somebody leaves for it.', draw: c => drawNeglect(c, 38, 50, 1.700, 1, .75) },
    { id: 'leans', name: 'Lets its helpers work', meaning: 'It rests while only what it sent out works, although there is more to do. The watchman tells it so.', draw: c => drawLean(c, 44, 44, 2.900, .4) },
    { id: 'pace', name: 'Average speed', meaning: 'Of all agents that have something to do. Who rests counts as 0. A click shows everybody, and what lies around.', draw: c => drawSpeed(c, 44, 44, 42, .62) },
  ];
  return { drawNeglect, drawLean, drawSpeed, openPace, takePace, roadDust, paces, PACE_SIGNS };
})();

/* what the index and the cards have to know of it */
DRAWN.push(...PACE_SIGNS.map(s => ({ ...s, id: 'sign:' + s.id, group: 'Signs on the road' })));
STATE.leans = 'Rests while its helpers work';
countBlocks = (count => () => { const n = count(), S = app.last; if (S?.story.board) { if (S.dusty) n['sign:neglected'] = S.dusty; const leans = S.people.filter(p => p.is === 'leans').length; if (leans) n['sign:leans'] = leans; } return n; })(countBlocks);
