/* Foundry. The one idea: what glows is new. The plan is an empty mould in dark sand, the work is metal that is poured into it, and metal cools. After an hour away,
   one look shows what happened lately: white and yellow is now, orange was a while ago, cold bronze has long been done. */
'use strict';
{
  const { TAU, rgba, smooth, sheet, once, stroke, along, glow } = KIT;
  const SAND = '#1b1715', PIT = '#0b0908', RIM = '#75665a', BRONZE = '#c99a52', RED = '#e0352f', STEEL = '#d5dde4';
  const HEAT = [[201, 154, 82], [205, 120, 58], [236, 98, 30], [255, 158, 40], [255, 214, 92], [255, 247, 214]];
  const metal = h => { const u = clamp(h) * (HEAT.length - 1), i = Math.min(HEAT.length - 2, Math.floor(u)), k = u - i; return `rgb(${[0, 1, 2].map(n => Math.round(mix(HEAT[i][n], HEAT[i + 1][n], k))).join()})`; };
  const heat = (q, S) => q.state === 'reached' ? Math.exp(-q.since / (S.minute * 18)) : 1;           // half of it is gone after twelve minutes of work

  const sand = () => once('sand', () => sheet(300, 300, (c, w) => { c.fillStyle = SAND; c.fillRect(0, 0, w, w); const r = seeded('sand'); for (let i = 0; i < 5200; i++) { c.fillStyle = r() > .5 ? `rgba(255,226,196,${r() * .07})` : `rgba(0,0,0,${r() * .3})`; c.fillRect(r() * w, r() * w, 1.200, 1.200); } }, 1));
  const coinPath = (r, n, d) => once(`coin${r}/${n}`, () => { const p = new Path2D(); for (let i = 0; i <= 96; i++) { const a = i / 96 * TAU, q = r + Math.cos(a * n) * d; p.lineTo(Math.cos(a) * q, Math.sin(a) * q); } p.closePath(); return p; });
  function sparks(c, x, y, t, n, seed, k = 1) { for (let i = 0; i < n; i++) { const u = (t * (.7 + i % 3 * .2) + i * .371 + seed) % 1, a = -Math.PI / 2 + Math.sin(i * 7.300 + seed) * 1.100, d = u * (26 + i % 4 * 9) * k; c.globalAlpha = 1 - u; c.fillStyle = u < .4 ? '#fff3c4' : '#ffab3d'; c.beginPath(); c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d + u * u * 26 * k, 1.900 * (1 - u * .6), 0, 7); c.fill(); } c.globalAlpha = 1; }

  makeTheme({
    id: 'foundry', name: 'Foundry', says: 'What glows is new. Old work has cooled.', base: 'streets',
    colors: { ground: SAND, pick: '#ffffff', start: '#ff9a2e', reached: BRONZE, blocked: RED },
    names: { size: [13.5, 25], weight: 600, width: 150, color: '#e9ddd0', reached: '#ffdf9e', blocked: '#ffb9b0', driving: '#ffffff', soft: '#cbb8a6', title: '#f0c892', halo: 'rgba(18,14,12,.95)' },
    look: { shade: 'rgba(0,0,0,.45)', load: '#ffe08a' },
    css: { panel: '#26201c', ink: '#f8ede2', soft: '#c4b09f', line: '#453a33', key: '#ff9a2e', 'key-ink': '#2a1200', lift: '0 10px 30px rgba(0,0,0,.55)', said: '#6b4517', meant: '#54532a', aside: '#9f8d7e', open: '#8c2b2b', tray: '#332b26', hot: '#8f5a00' },
    size: [18, 28], reach: 1.05, anchor: { rx: 24, ry: 23 }, stop: { stop: 24, orbit: [38, 30] },

    background(c, S) { c.fillStyle = SAND; c.fillRect(0, 0, S.w, S.h); },
    ground(c, S) {
      const [x0, y0] = S.cam.world(0, 0, S.view), [x1, y1] = S.cam.world(S.w, S.h, S.view); c.fillStyle = once('sandfill', () => c.createPattern(sand(), 'repeat')); c.fillRect(x0, y0, x1 - x0, y1 - y0);
      for (const q of S.see.values()) { const h = q.state === 'driving' ? 1 : q.state === 'reached' ? heat(q, S) : 0; if (h > .04) glow(c, q.x, q.y, 170, '#ff7a1a', h * .34); }      // what is hot lights the sand around it
    },
    area(c, a) { c.fillStyle = 'rgba(255,214,170,.035)'; box(c, a.x, a.y, a.w, a.h, 9); c.fill(); c.strokeStyle = '#0a0807'; c.lineWidth = 9; c.stroke(); c.strokeStyle = '#4d4038'; c.lineWidth = 6; c.stroke(); c.strokeStyle = 'rgba(255,226,196,.16)'; c.lineWidth = 1.200; c.stroke(); c.fillStyle = '#8b7767'; for (const [x, y] of [[a.x, a.y], [a.x + a.w, a.y], [a.x + a.w, a.y + a.h], [a.x, a.y + a.h]]) { c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill(); } },
    start(c, at, S) {                                                           // the crucible everything is poured from
      c.translate(at.x, at.y); glow(c, 0, -4, 74 + Math.sin(S.now * 3) * 3, '#ff9a2e', .7); c.fillStyle = '#5b4d44'; c.strokeStyle = '#0a0807'; c.lineWidth = 3; c.beginPath(); c.moveTo(-21, -14); c.lineTo(-15, 17); c.quadraticCurveTo(0, 23, 15, 17); c.lineTo(21, -14); c.closePath(); c.fill(); c.stroke(); c.fillStyle = metal(.86 + Math.sin(S.now * 5) * .08); c.beginPath(); c.ellipse(0, -14, 21, 7, 0, 0, 7); c.fill(); c.stroke(); sparks(c, 0, -16, S.now * .6, 5, 1);
    },

    roads: [
      (c, r) => { c.translate(.8, 1.400); stroke(c, r.line, RIM, r.way ? 11 : 22, { to: r.birth, alpha: r.way ? .7 : 1, dash: r.way ? [7, 7] : null, cap: r.way ? 'butt' : 'round' }); },
      (c, r) => stroke(c, r.line, PIT, r.way ? 9.500 : 19.500, { to: r.birth }),
      (c, r) => stroke(c, r.line, '#9fd6b2', 3, { to: r.dream, dash: [2, 9] }),
      (c, r, S) => { if (r.drive <= 0 || r.q.jam) return; const h = heat(r.q, S); if (h > .1) stroke(c, r.line, '#ff7a1a', 36, { to: r.drive, alpha: h * .26 }); },
      (c, r, S) => { if (r.drive > 0) stroke(c, r.line, r.bad ? '#6e6a68' : r.q.jam ? '#4b3d35' : metal(heat(r.q, S) * (r.drive < 1 ? .8 : 1)), r.q.better ? 10 : 16, { to: r.drive }); },      // in a jam the metal hardens and goes dark: the jam itself is orange. A road made better is poured narrower, so that its gold lies on black
      (c, r, S) => { if (r.drive <= 0) return; const h = heat(r.q, S); if (r.bad || r.q.jam) return stroke(c, r.line, r.bad ? '#3b3634' : '#2c231e', 9, { to: r.drive, dash: [5, 9], cap: 'butt' }); if (h > .3) stroke(c, r.line, '#fff6cf', r.q.better ? 3 : 4.500, { to: r.drive, dash: [16, 26], off: r.drive < 1 ? -S.now * 46 : 0, alpha: h * .85 }); else if (!r.q.better) { c.translate(-.8, -4); stroke(c, r.line, '#ffe9b8', 2, { to: r.drive, alpha: .6 }); } },
      (c, r, S) => { if (r.drive > 0 && r.drive < 1 && !r.bad && !r.q.jam) { const p = r.line.point(r.drive); glow(c, p.x, p.y, 40, '#ffe9a0', .9); sparks(c, p.x, p.y, S.now, 7, r.q.seed); } },
      (c, r) => { if (r.shut) { const p = r.line.point(.62); c.translate(p.x, p.y); c.rotate(p.angle); c.fillStyle = STEEL; c.strokeStyle = '#0a0807'; c.lineWidth = 2; box(c, -6, -17, 12, 34, 3); c.fill(); c.stroke(); cross(c, 0, 0, 12, RED); } },
    ],

    place(c, q, S) {
      const s = q.grow, r = q.end ? 27 : 17.500, form = q.end ? coinPath(27, 12, 1.900) : coinPath(17.500, 1, 0), done = q.state === 'reached', bad = q.state === 'blocked', h = done ? heat(q, S) : 1; if (s <= 0) return; c.translate(q.x, q.y); c.scale(s, s);
      if (done) glow(c, 0, 0, r * 3.200, '#ff9a2e', h * .8); c.save(); c.translate(.8, 1.400); c.strokeStyle = RIM; c.lineWidth = 8; c.stroke(form); c.restore(); c.fillStyle = PIT; c.fill(form); c.strokeStyle = q.ready ? metal(.45 + Math.sin(q.now * 2.600 + q.seed) * .22) : '#2c2521'; c.lineWidth = q.ready ? 5 : 4; c.stroke(form);
      if (!done && !bad) { c.strokeStyle = q.ready ? '#c98a4a' : '#574a41'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, r * .58, 0, 7); c.stroke(); if (q.dream > 0) { c.strokeStyle = '#9fd6b2'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, r * .58, -Math.PI / 2, -Math.PI / 2 + q.dream * TAU); c.stroke(); } }
      if (q.state === 'driving') { c.save(); c.clip(form); const y = r - q.drive * r * 2; c.fillStyle = metal(.72); c.beginPath(); c.moveTo(-r - 3, r + 4); for (let i = 0; i <= 10; i++) c.lineTo(-r - 3 + i * (r * 2 + 6) / 10, y + Math.sin(i * 1.200 + q.now * 5) * 1.500); c.lineTo(r + 3, r + 4); c.fill(); c.strokeStyle = '#fff6cf'; c.lineWidth = 2.500; c.stroke(); c.restore(); }
      if (done) { const pop = q.since < .5 ? 1 + Math.sin(q.since / .5 * Math.PI) * .22 : 1; c.scale(pop, pop); c.fillStyle = metal(h); c.fill(form); c.strokeStyle = '#120c08'; c.lineWidth = 2; c.stroke(form); c.strokeStyle = 'rgba(255,248,224,.75)'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, r * .8, Math.PI * 1.050, Math.PI * 1.600); c.stroke(); c.save(); c.translate(0, 1.300); tick(c, 0, 0, r * .74, 'rgba(255,244,210,.8)'); c.restore(); tick(c, 0, 0, r * .74, '#2a1503'); if (q.since < 1.400) sparks(c, 0, 0, q.since * .7, 22, 0, 1.900); }
      if (bad) { const p = coinPath(20, 8, 1.200); c.fillStyle = STEEL; c.fill(p); c.strokeStyle = '#0a0807'; c.lineWidth = 2.500; c.stroke(p); cross(c, 0, 0, 17, RED); }
    },
    ring(c, q) { c.strokeStyle = '#ffffff'; c.lineWidth = 3.500; c.beginPath(); c.arc(q.x, q.y, q.R + 10, 0, 7); c.stroke(); },
    over(c, S) { for (let i = 0; i < 26; i++) { const r = seeded('ember' + i), x = r() * S.w, v = .012 + r() * .022, u = (S.now * v + r()) % 1; c.globalAlpha = Math.sin(u * Math.PI) * .55; c.fillStyle = '#ff9a3d'; c.beginPath(); c.arc(x + Math.sin(u * 9 + i) * 26, S.h * (1.050 - u), 1 + r() * 1.100, 0, 7); c.fill(); } },
  });
}
