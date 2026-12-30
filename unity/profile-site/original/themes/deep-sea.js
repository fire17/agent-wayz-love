/* Deep sea. The one idea: what is done gives light, and in its light you see what can begin. The words float on the water; the deeper a place, the later it comes.
   Down there it is dark until the work arrives. Made with skills/wayz-theme, step by step. */
'use strict';
{
  const { TAU, rgba, smooth, sheet, once, near, stroke, along, glow } = KIT;
  const DARK = '#04182b', FOAM = '#d9f3f7', DIM = '#7fb2ca', LIT = '#86f7df', DONE = '#dcfff6', RED = '#ff6a70', PEARL = '#fff6e4';
  const WATER = [[0, '#1d5c94'], [.08, '#114a7c'], [.2, '#0a3862'], [.42, '#062748'], [1, '#031426']], DEEP = 1500;

  const drift = [[1, 26], [.6, 15], [.35, 34]];                                  // how the water moves: three slow waves
  const wave = (x, t, n = 0) => Math.sin(x / 88 + t * .6 + n * 2) * 4.500 + Math.sin(x / 37 - t * .8 + n) * 2;
  const bell = (c, r, open) => { const w = r * (1 + open * .06), h = r * (1.180 - open * .06); c.beginPath(); c.moveTo(-w, 3); c.bezierCurveTo(-w, -h * 1.150, w, -h * 1.150, w, 3); for (const [a, b] of [[.66, .33], [0, -.33], [-.66, -1]]) c.quadraticCurveTo(w * a, 10, w * b, 3); c.closePath(); };
  const arms = (c, r, long, t, seed) => { c.beginPath(); for (const [i, x] of [-.62, -.22, .2, .6].entries()) { c.moveTo(r * x, 5); for (let k = 1; k <= 5; k++) c.lineTo(r * x + Math.sin(t * 1.700 + seed + k * .9 + i * 1.300) * k * .9, 5 + k / 5 * long * (i % 2 ? 1 : .78)); } };
  /* half of a shell, its hinge at 0, 0 */
  const shell = once('shell', () => { const p = new Path2D(); p.moveTo(-9, 0); p.bezierCurveTo(-34, -4, -35, -20, -27, -25); for (let i = 0; i < 6; i++) p.quadraticCurveTo(-27 + i * 9 + 4.500, -34 - Math.sin((i + .5) / 6 * Math.PI) * 7, -18 + i * 9, -25 - Math.sin((i + 1) / 6 * Math.PI) * 5); p.bezierCurveTo(35, -20, 34, -4, 9, 0); p.closePath(); return p; }), ribs = once('ribs', () => { const p = new Path2D(); for (let i = -2; i <= 2; i++) { p.moveTo(i * 2.600, -3); p.lineTo(i * 9.500, -25); } return p; });

  makeTheme({
    id: 'deep-sea', name: 'Deep sea', says: 'What is done gives light, and shows what can begin.', base: 'nest', driver: 'genie',
    colors: { ground: DARK, pick: '#ffe28a', start: PEARL, reached: LIT, blocked: RED },
    names: { size: [13.500, 24], weight: 600, width: 148, color: '#cfe7f1', reached: '#eafffa', driving: '#ffffff', blocked: '#ffc3c4', soft: '#a9cfdf', title: '#bdeef0', halo: 'rgba(5,30,50,.93)' },
    look: { shade: 'rgba(2,12,24,.4)', load: '#ffe28a' },
    css: { panel: '#0b2c46', ink: '#e9f7fb', soft: '#a5c8d8', line: '#1f4c69', key: '#7fe9d3', 'key-ink': '#04231f', lift: '0 0 0 1px #1b4a68, 0 12px 32px rgba(1,10,20,.55)', said: '#17685f', meant: '#5a5a22', aside: '#83a6b8', open: '#8a3247', tray: '#113a58', hot: '#866a10' },
    size: [21, 27], reach: 1.250, anchor: { beside: true, wide: 16, rx: 27, ry: 27, foot: 8 }, room: [92, 58, 92, 74], pace: 1.350, stop: { stop: 34, orbit: [42, 34] },

    background(c, S) {                                                          // the evening above, the water below: both hold on to the map
      const [, top] = S.cam.screen(0, 0, S.view), k = S.cam.k, sky = c.createLinearGradient(0, top - 330 * k, 0, top); sky.addColorStop(0, '#223058'); sky.addColorStop(.6, '#7d6a8f'); sky.addColorStop(1, '#f0b48c'); c.fillStyle = sky; c.fillRect(0, 0, S.w, Math.max(0, top + 8)); const sea = c.createLinearGradient(0, top, 0, top + DEEP * k); for (const [at, col] of WATER) sea.addColorStop(at, col); c.fillStyle = sea; c.fillRect(0, top, S.w, S.h - top);
    },
    ground(c, S) {
      const [x0, y0] = S.cam.world(0, 0, S.view), [x1, y1] = S.cam.world(S.w, S.h, S.view), t = S.now;
      for (let i = 0; i < 7; i++) { const x = mix(x0, x1, (i + .5) / 7) + Math.sin(t * .13 + i * 2) * 60, w = 46 + i % 3 * 30, g = once('shaft', () => { const v = c.createLinearGradient(0, 0, 0, 620); v.addColorStop(0, 'rgba(190,245,240,.17)'); v.addColorStop(1, 'rgba(190,245,240,0)'); return v; }); c.fillStyle = g; c.globalAlpha = .5 + .5 * Math.sin(t * .4 + i * 1.700) ** 2; c.beginPath(); c.moveTo(x - w * .4, 2); c.lineTo(x + w * .4, 2); c.lineTo(x + w * 1.700 - 90, 620); c.lineTo(x - w * 1.100 - 90, 620); c.fill(); } c.globalAlpha = 1;
      for (const [n, [a, deep]] of drift.entries()) { c.fillStyle = `rgba(214,246,246,${a * .3})`; c.beginPath(); c.moveTo(x0, 60); for (let x = Math.floor(x0 / 14) * 14; x <= x1 + 14; x += 14) c.lineTo(x, n * 4 + wave(x, t, n)); for (let x = Math.ceil(x1 / 14) * 14; x >= x0 - 14; x -= 14) c.lineTo(x, n * 4 + deep * .3 + 3 + wave(x, t, n + .6)); c.closePath(); c.fill(); }
      const r = seeded('plankton'); c.fillStyle = FOAM; for (let i = 0; i < 150; i++) { const x = -900 + r() * 3600 + Math.sin(t * .2 + i) * 14, y = 40 + ((r() * 1700 - t * (2 + r() * 4)) % 1700 + 1700) % 1700, s = .8 + r() * 1.500; if (x < x0 || x > x1 || y < y0 || y > y1) continue; c.globalAlpha = .16 + .2 * Math.sin(t * .8 + i) ** 2; c.beginPath(); c.arc(x, y, s, 0, 7); c.fill(); } c.globalAlpha = 1;
      for (let i = 0; i < 2; i++) { const go = t * (13 - i * 4), x = x0 + ((go + i * 900) % (x1 - x0 + 500)) - 250, y = 210 + i * 380 + Math.sin(t * .22 + i) * 40; c.fillStyle = 'rgba(160,215,230,.22)'; for (let j = 0; j < 9; j++) { const fx = x - (j * 37 % 100) - j * 6, fy = y + (j * 53 % 74) + Math.sin(t * 2 + j) * 3, w = Math.sin(t * 7 + j) * 2.500; c.beginPath(); c.ellipse(fx, fy, 9, 3.600, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(fx - 7, fy); c.lineTo(fx - 14, fy - 4 + w); c.lineTo(fx - 14, fy + 4 + w); c.fill(); } }      // a few fish, on their way
      for (const q of S.see.values()) { const on = q.state === 'reached' ? ease(q.since / 2.500) : q.state === 'driving' ? q.drive * .6 : 0; if (on) glow(c, q.x, q.y, (q.end ? 340 : 250) * on, '#4fe3d0', .42 * on);
        if (q.ready) for (const d of q.p.needs || []) { const p = S.see.get(d); if (p?.state !== 'reached') continue; const far = Math.hypot(q.x - p.x, q.y - p.y), a = Math.atan2(q.y - p.y, q.x - p.x) - Math.PI / 2, k = ease(p.since / 2) * (.85 + Math.sin(t * 1.300 + q.seed) * .15); c.save(); c.translate(p.x, p.y); c.rotate(a); c.globalAlpha = k * .55; const v = c.createLinearGradient(0, 0, 0, far + 70); v.addColorStop(0, 'rgba(134,247,223,.75)'); v.addColorStop(1, 'rgba(134,247,223,.05)'); c.fillStyle = v; c.beginPath(); c.moveTo(-9, 6); c.lineTo(9, 6); c.lineTo(52, far + 34); c.quadraticCurveTo(0, far + 74, -52, far + 34); c.fill(); c.restore(); }      // the light of what is done falls on what can begin now
      }
      // each word is a glint on the water, and its light falls to what was made of it
      for (const ph of S.story.phrases) {
        const msg = S.story.messages[ph.msg]; if (S.t < msg.s + ph.a / msg.text.length * (msg.typed - msg.s)) continue; const x = Nest.blade(S, ph.n), y = wave(x, t), hot = S.hot.has(ph.n), how = S.cover.get(ph.n);
        for (const id of how?.places || []) { const q = S.see.get(id); if (!q) continue; const on = hot || q.picked; c.globalAlpha = q.k * (on ? .24 : .04); c.fillStyle = '#d6fff4'; c.beginPath(); c.moveTo(x - 1.500, y); c.lineTo(x + 1.500, y); c.lineTo(q.x + (on ? 11 : 7), q.y - q.R); c.lineTo(q.x - (on ? 11 : 7), q.y - q.R); c.fill(); }
        c.globalAlpha = how?.how === 'aside' ? .4 : 1; c.fillStyle = hot ? '#ffe28a' : how?.how === 'open' || !how ? RED : PEARL; c.beginPath(); c.ellipse(x, y, clamp((ph.b - ph.a) * .16, 2.500, 8), 2.200, wave(x + 6, t) * .03, 0, 7); c.fill(); c.globalAlpha = 1;
      }
    },
    area(c, a) { const shape = once(`cove${[a.x, a.y, a.w, a.h].map(Math.round)}`, () => { const p = new Path2D(), r = seeded(a.id), u0 = r() * 9; for (let i = 0; i <= 48; i++) { const u = i / 48 * TAU, cs = Math.cos(u), sn = Math.sin(u), q = Math.pow(Math.abs(cs) ** 5 + Math.abs(sn) ** 5, -.2) * (1 + Math.sin(u * 6 + u0) * .02); p.lineTo(a.x + a.w / 2 + cs * q * a.w * .52, a.y + a.h / 2 + sn * q * a.h * .52); } p.closePath(); return p; }); c.fillStyle = 'rgba(130,215,225,.075)'; c.fill(shape); c.strokeStyle = 'rgba(160,225,235,.3)'; c.lineWidth = 1.800; c.stroke(shape); },
    start(c, at, S) { const y = wave(at.x, S.now) - 3; c.translate(at.x, y); c.rotate(wave(at.x + 12, S.now) * .02); c.fillStyle = '#7a3f2c'; c.strokeStyle = '#2d1722'; c.lineWidth = 2; c.beginPath(); c.moveTo(-26, -5); c.quadraticCurveTo(0, 0, 26, -5); c.quadraticCurveTo(18, 11, 0, 11); c.quadraticCurveTo(-18, 11, -26, -5); c.fill(); c.stroke(); c.beginPath(); c.moveTo(0, -4); c.lineTo(0, -48); c.stroke(); c.fillStyle = PEARL; c.beginPath(); c.moveTo(2, -47); c.quadraticCurveTo(26, -26, 21, -9); c.lineTo(2, -9); c.fill(); c.stroke(); glow(c, -12, -12, 20, '#ffd27a', .9); c.fillStyle = '#ffe7a8'; c.beginPath(); c.arc(-12, -12, 3.500, 0, 7); c.fill(); },

    /* a current: empty bubbles where nobody was yet, a stream of light where somebody came through */
    roads: [
      (c, r) => stroke(c, r.line, '#062338', r.way ? 10 : 18, { to: r.birth, alpha: .5 }),
      (c, r, S) => { const free = r.q.ready && !r.way; c.strokeStyle = free ? '#ffffff' : DIM; c.lineWidth = r.way ? 1.200 : free ? 2.200 : 1.700; c.globalAlpha = r.way ? .75 : 1; along(r.line, r.way ? 13 : 15, (p, k, i) => { if (k < r.drive || !S.free(p.x, p.y, 10)) return; c.beginPath(); c.arc(p.x + Math.sin(i * 2.400) * (r.way ? 1 : 2.500), p.y, r.way ? 1.700 : 3.100 + i % 3 * .8, 0, 7); c.stroke(); }, { to: r.birth }); },
      (c, r) => stroke(c, r.line, '#b9f0c8', 4, { to: r.dream, dash: [2, 9] }),
      (c, r) => stroke(c, r.line, r.bad ? RED : '#2fb9ab', 21, { to: r.drive, alpha: .3 }),
      (c, r) => stroke(c, r.line, r.bad ? RED : LIT, 10, { to: r.drive }),
      (c, r, S) => stroke(c, r.line, '#ffffff', 3, { to: r.drive, dash: [7, 15], off: r.drive < 1 ? -S.now * 26 : 0, alpha: .75 }),
      (c, r) => { if (r.shut) { const p = r.line.point(.62); c.translate(p.x, p.y); c.strokeStyle = '#e7c79a'; c.lineWidth = 1.800; c.beginPath(); for (let i = -2; i <= 2; i++) { c.moveTo(i * 7 - 7, -13); c.lineTo(i * 7 + 7, 13); c.moveTo(i * 7 + 7, -13); c.lineTo(i * 7 - 7, 13); } c.stroke(); cross(c, 0, 0, 16, RED); } },
    ],

    place(c, q, S) {
      const done = q.state === 'reached', bad = q.state === 'blocked', on = done ? 1 : q.state === 'driving' ? q.drive : 0, t = q.now, breath = Math.sin(t * 1.500 + q.seed) * .5 + .5, pop = done && q.since < .6 ? 1 + Math.sin(q.since / .6 * Math.PI) * .24 : 1, edge = bad ? RED : done ? '#ffffff' : q.ready ? '#ffffff' : q.state === 'driving' ? LIT : DIM; if (q.grow <= 0) return;
      c.translate(q.x, q.y + (done ? Math.sin(t * .9 + q.seed) * 1.500 : 0)); c.scale(q.grow * pop, q.grow * pop); if (done && q.since < 1.300) { const u = q.since / 1.300; c.strokeStyle = rgba(DONE, 1 - u); c.lineWidth = 3; for (const e of [0, 18]) { c.beginPath(); c.arc(0, 0, 24 + e + ease(u) * 74, 0, 7); c.stroke(); } }
      if (done) glow(c, 0, -4, 62, LIT, .6 + breath * .15);
      if (q.end) {                                                              // the destination: a shell that opens over its pearl
        const open = done ? 1 : on * .5; c.save(); c.translate(0, 10); c.save(); c.scale(1, -.62); c.fillStyle = done ? '#f3a9a0' : bad ? '#5a2030' : '#16506e'; c.fill(shell); c.strokeStyle = edge; c.lineWidth = 2.500; c.stroke(shell); c.restore(); if (open > .1) { glow(c, 0, -9, 30 * open, '#fff0c0', open); c.fillStyle = PEARL; c.beginPath(); c.arc(0, -8, 11 * smooth(open, 0, .6), 0, 7); c.fill(); } c.translate(0, -open * 15); c.scale(1, 1 - open * .22); c.fillStyle = done ? '#ffc4b4' : bad ? '#5a2030' : '#1b5f80'; if (done) c.globalAlpha *= .96; c.fill(shell); c.strokeStyle = edge; c.lineWidth = 2.500; c.stroke(shell); c.lineWidth = 1.500; c.stroke(ribs); c.restore();
        if (done) { c.fillStyle = PEARL; c.strokeStyle = '#8a4d45'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 13, 0, 7); c.fill(); c.stroke(); tick(c, 0, 0, 11, '#0b4a45'); } if (bad) cross(c, 0, -4, 15, '#ffffff');
      } else {
        c.lineCap = 'round'; arms(c, 21, done ? 25 : on ? 12 + on * 11 : 8, t * (done || on ? 1 : .35), q.seed); c.strokeStyle = done ? LIT : bad ? '#c94c58' : on ? '#5fcabd' : '#5b93ad'; c.lineWidth = 2.600; c.stroke();
        bell(c, 21, done ? breath : 0); c.fillStyle = done ? DONE : bad ? '#5a2030' : '#0c3a58'; c.fill(); if (on && !done) { c.save(); c.clip(); c.fillStyle = LIT; const y = 10 - on * 33; c.beginPath(); c.moveTo(-26, 14); for (let i = 0; i <= 8; i++) c.lineTo(-26 + i * 6.500, y + Math.sin(i * 1.300 + t * 3) * 1.500); c.lineTo(26, 14); c.fill(); c.restore(); bell(c, 21, 0); } if (q.dream > 0 && !on) { c.save(); c.clip(); c.fillStyle = 'rgba(150,235,185,.55)'; c.fillRect(-24, 10 - q.dream * 33, 48, 40); c.restore(); bell(c, 21, 0); }
        c.strokeStyle = edge; c.lineWidth = q.ready || bad ? 3.200 : 2.400; c.stroke(); if (done) tick(c, 0, -7, 13, '#0b4a45'); if (bad) cross(c, 0, -7, 14, '#ffffff');
      }
      if (q.ready || q.state === 'driving') for (let i = 0; i < 4; i++) { const u = (t * .3 + i / 4 + q.seed) % 1; c.globalAlpha = Math.sin(u * Math.PI); c.strokeStyle = '#ffffff'; c.lineWidth = 1.500; c.beginPath(); c.arc((q.end ? 34 : 25) + Math.sin(u * 8 + i) * 4, 4 - u * 44, 2 + u * 2.500, 0, 7); c.stroke(); }      // it breathes: it could begin
    },
    ring(c, q) { c.strokeStyle = '#ffe28a'; c.lineWidth = 3.500; c.beginPath(); c.ellipse(q.x, q.y - 2, q.R + 14, q.R + 11, 0, 0, 7); c.stroke(); },
  });
}
