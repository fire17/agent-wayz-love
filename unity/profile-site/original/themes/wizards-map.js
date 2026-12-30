/* Wizard's map. The one idea: the plan is a thin pencil, the work is ink. A road that was walked keeps the footprints, a place that is reached gets its seal,
   and candle light falls on the parchment where somebody is at work. From far away the parchment lies under a sky full of stars. */
'use strict';
{
  const { TAU, rgba, smooth, sheet, once, near, stroke, along, glow } = KIT;
  const INK = '#2b1708', SEPIA = '#6d4a26', PAPER = '#e6d3a4', LIGHT = '#f3e5bf', GOLD = '#c98a12', FLAME = '#ffd98a', WAX = '#17683f', WAXED = '#0d4429', RED = '#b3231c', NIGHT = '#0c1028';
  const P = d => new Path2D(d);

  /* ── the pen ──────────────────────────────────────────────────────────── */

  /* the same road beside itself, drawn by a hand that is not quite steady */
  const beside = (line, off, shake = 1.1) => once(`ink${near(line)}/${off}`, () => {
    const r = seeded(near(line) + off), a = r() * 9, b = r() * 9, n = Math.max(4, Math.round(line.length / 7)), pts = []; for (let i = 0; i <= n; i++) { const p = line.point(i / n), d = off + (Math.sin(i * .7 + a) + Math.sin(i * .27 + b) * 1.3) * shake * .6; pts.push([p.x - Math.sin(p.angle) * d, p.y + Math.cos(p.angle) * d]); } return new Road(pts);
  });
  const rings = (r, shake, seed, n = 26) => once(`ring${r}/${shake}/${seed}`, () => { const rnd = seeded(seed), a = rnd() * 9, p = new Path2D(); for (let i = 0; i <= n + 1; i++) { const u = i / n * TAU, q = r + Math.sin(u * 3 + a) * shake + Math.sin(u * 5 + a * 2) * shake * .7; p.lineTo(Math.cos(u) * q, Math.sin(u) * q); } return p; });

  /* what stands on the map: one small drawing for each kind of work. body: the paper it covers, wash: what is coloured once it is reached, ink: the lines */
  const DRAWN = {
    build: { body: P('M-14 9V-7L-19 -6L0 -25L19 -6L14 -7V9Z'), wash: P('M-19 -6L0 -25L19 -6Z'), color: '#b5522e', ink: P('M-14 9V-7M14 -7V9M-14 9H14M-19 -6L0 -25L19 -6L-19 -6M-4 9V0Q0 -5 4 0V9M7 -2H11V3H7ZM8 -17.500V-27H12V-13.500M-11 -9L-8 -12M-4 -11L0 -15M3 -9L6 -12') },
    think: { body: P('M-10 9L-8 -20H-11L0 -38L11 -20H8L10 9Z'), wash: P('M-11 -20L0 -38L11 -20Z'), color: '#4a6a9c', ink: P('M-10 9L-8 -20M8 -20L10 9M-10 9H10M-11 -20L0 -38L11 -20ZM0 -38V-45L8 -42L0 -39.500M-2.500 -8V-12Q0 -16 2.500 -12V-8ZM-3.500 9V3Q0 -1.500 3.500 3V9M-7 -4H-4M4 -1H8M3.500 -16H6.500') },
    join: { body: P('M-23 9V-7Q0 -23 23 -7V9H12Q11 -3 0 -3Q-11 -3 -12 9Z'), wash: P('M-23 9V-1Q0 -16 23 -1V9H12Q11 -3 0 -3Q-11 -3 -12 9Z'), color: '#a08a5e', ink: P('M-23 9V-7M23 9V-7M-23 -7Q0 -23 23 -7M-23 0Q0 -16 23 0M-12 9Q-11 -3 0 -3Q11 -3 12 9M-23 9H-12M12 9H23M-13 -11.500V-5M-4 -14.500V-8M5 -14.500V-8M14 -11.500V-5M-17 5H-14M15 4H18') },
    act: { body: P('M-19 9L0 -25L19 9Z'), wash: P('M-19 9L0 -25L-6 9ZM19 9L0 -25L6 9Z'), color: '#b9772a', ink: P('M-19 9L0 -25L19 9ZM-6 9L0 -25L6 9M0 -25V-34L10 -30.500L0 -27.500M-22 9L-19 4M22 9L19 4') },
    find: { body: P('M-10 -21C-19 -17 -20 -3 -10 1C0 -3 -1 -17 -10 -21ZM8 -31C-2 -26 -3 -8 8 -3C19 -8 18 -26 8 -31Z'), wash: P('M-10 -21C-19 -17 -20 -3 -10 1C0 -3 -1 -17 -10 -21ZM8 -31C-2 -26 -3 -8 8 -3C19 -8 18 -26 8 -31Z'), color: '#5d7f43', ink: P('M-10 -21C-19 -17 -20 -3 -10 1C0 -3 -1 -17 -10 -21ZM8 -31C-2 -26 -3 -8 8 -3C19 -8 18 -26 8 -31ZM-10 9V-9M-10 -4L-14 -8M8 9V-14M8 -8L13 -14M8 -12L4 -17M-19 9H20') },
    write: { body: P('M-13 9V-14Q0 -31 13 -14V-7H23V9Z'), wash: P('M-13 -13Q0 -31 13 -14ZM11 -7H24V-3H13Z'), color: '#7a4a6e', ink: P('M-13 9V-14Q0 -31 13 -14V9M-13 9H23V-7H13M-13 -13H13M-4 -5A4 4 0 1 0 4 -5A4 4 0 1 0 -4 -5M0 -9V-1M-4 -5H4M-4 9V4H4V9M16 -3H20V2H16ZM-6 -20V-30Q0 -34 3 -40Q4 -31 -4 -26') },
    check: { body: P('M-9 9L-6 -13Q0 -22 6 -13L9 9Z'), wash: P('M-6 -13Q0 -22 6 -13Z'), color: '#8c5a2f', ink: P('M-9 9L-6 -13Q0 -22 6 -13L9 9ZM-6 -13H6M-3 9V3Q0 0 3 3V9M-2 -6H2V-2H-2ZM0 -15L-15 -29L-11 -32L0 -15L15 -29L18 -25L0 -15L14 -2L10 1L0 -15L-14 -2L-17 -6Z') },
    end: { body: P('M-36 11Q-30 4 -29 5V-20H-32L-22 -38L-13 -20V-14H-10V-28H-14L0 -50L14 -28H10V-14H13V-20L22 -38L32 -20H29V5Q32 5 36 11Z'), wash: P('M-32 -20L-22 -38L-12 -20ZM12 -20L22 -38L32 -20ZM-14 -28L0 -50L14 -28Z'), color: '#7c2f45', ink: P('M-29 8V-20M-16 8V-20M16 8V-20M29 8V-20M-32 -20L-22 -38L-12 -20ZM12 -20L22 -38L32 -20ZM-10 -14V-28M10 -14V-28M-14 -28L0 -50L14 -28ZM-16 -10V-14H-11V-11H-6V-14H-2V-11H2V-14H6V-11H11V-14H16V-10M-6 8V-1Q0 -8 6 -1V8M0 8V-4M-25 -12V-6M-20 -12V-6M20 -12V-6M25 -12V-6M-3 -20V-24Q0 -27 3 -24V-20ZM0 -50V-60L11 -56L0 -53M-38 11Q-20 5 0 9Q20 5 38 11') },
  };
  const FOOT = P('M-3.900 -1.500C-3.900 -2.700 -1.800 -2.900 -1.100 -1.700C-.8 -1 -.9 -.4 -1.300 .1L-3.400 .5C-3.900 .2 -4 -.6 -3.900 -1.500ZM-.4 -1.900C1.200 -2.900 4 -2.700 4.700 -.9C5.100 .5 3.400 1.500 1.600 1.200C.4 1 -.5 .7 -.7 -.2Z');

  /* ── parchment ────────────────────────────────────────────────────────── */

  const skin = () => once('parchment', () => sheet(512, 512, (c, w) => {        // stains and fibres; it repeats without a seam
    c.fillStyle = PAPER; c.fillRect(0, 0, w, w); const r = seeded('parchment'), over = (x, y, s, f) => { for (const a of [-w, 0, w]) for (const b of [-w, 0, w]) if (x + a > -s && x + a < w + s && y + b > -s && y + b < w + s) f(x + a, y + b); };
    for (let i = 0; i < 46; i++) { const x = r() * w, y = r() * w, s = 30 + r() * 110, dark = r() > .45, a = .03 + r() * .05; over(x, y, s, (X, Y) => { const g = c.createRadialGradient(X, Y, 0, X, Y, s), col = dark ? '150,104,50' : '255,246,214'; g.addColorStop(0, `rgba(${col},${a * 1.7})`); g.addColorStop(.7, `rgba(${col},${a})`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.fillRect(X - s, Y - s, s * 2, s * 2); }); }
    for (let i = 0; i < 900; i++) { const x = r() * w, y = r() * w, a = r() * TAU, l = 2 + r() * 9; c.strokeStyle = r() > .5 ? 'rgba(120,80,36,.11)' : 'rgba(255,248,224,.16)'; c.lineWidth = .5 + r() * .7; over(x, y, 12, (X, Y) => { c.beginPath(); c.moveTo(X, Y); c.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l); c.stroke(); }); }
  }, 1));
  const page = { x: 0, y: 0, w: 0, h: 0, ready: '' };
  function unroll(S) {                                                          // the sheet is as large as the map needs, and unrolls when the map grows
    const pts = [...S.L.spots.values(), ...S.L.starts.values()], xs = pts.map(p => p.x), ys = pts.map(p => p.y), to = pts.length > 1 ? [Math.min(...xs) - 150, Math.min(...ys) - 150, Math.max(...xs) + 190, Math.max(...ys) + 160] : [-330, -260, 1150, 480], e = page.ready === S.story ? .07 : 1; page.ready = S.story;
    page.x = mix(page.x, to[0], e); page.y = mix(page.y, to[1], e); page.w = mix(page.w, to[2] - to[0], e); page.h = mix(page.h, to[3] - to[1], e); const { x, y, w, h } = page;
    return once(`edge${[x, y, w, h].map(Math.round)}`, () => { const p = new Path2D(), side = (x0, y0, x1, y1, n) => { const r = seeded('edge' + n), k = Math.max(6, Math.round(Math.hypot(x1 - x0, y1 - y0) / 26)); for (let i = 0; i < k; i++) { const d = (r() - .5) * 13 + (r() > .93 ? 15 : 0), u = i / k; p.lineTo(mix(x0, x1, u) + (x0 === x1 ? d * (n > 2 ? 1 : -1) : 0), mix(y0, y1, u) + (y0 === y1 ? d * (n > 1 ? -1 : 1) : 0)); } }; side(x, y, x + w, y, 1); side(x + w, y, x + w, y + h, 2); side(x + w, y + h, x, y + h, 3); side(x, y + h, x, y, 4); p.closePath(); return p; });
  }

  /* ── light ────────────────────────────────────────────────────────────── */

  let shade = null;
  function candlelight(c, S) {                                                  // the parchment lies in the dark, but for where somebody is at work or could begin
    const f = 10, w = Math.ceil(S.w / f), h = Math.ceil(S.h / f); shade ||= document.createElement('canvas'); if (shade.width !== w || shade.height !== h) { shade.width = w; shade.height = h; }
    const q = shade.getContext('2d'); q.globalCompositeOperation = 'copy'; q.fillStyle = 'rgba(70,34,6,.27)'; q.fillRect(0, 0, w, h); q.globalCompositeOperation = 'destination-out'; let lit = 0;
    for (const p of S.see.values()) { const on = p.state === 'driving' || p.state === 'blocked' ? 1 : p.ready ? .5 : p.state === 'reached' ? .45 : 0; if (!on) continue; lit++; const [x, y] = S.cam.screen(p.x, p.y, S.view); glow(q, x / f, y / f, 230 * Math.max(.5, S.cam.k) * (1 + Math.sin(S.now * 7 + p.seed) * .02 + Math.sin(S.now * 3.1 + p.seed * 2) * .03) / f, '#ffffff', on); }
    if (!lit) glow(q, w * .62, h * .5, w * .55, '#ffffff', .9); c.imageSmoothingEnabled = true; c.drawImage(shade, 0, 0, S.w, S.h);
  }
  /* light on parchment is lost without a dark rim; in the sky it needs none */
  const spark = (c, x, y, r, a, color = FLAME, rim = '#7a4506') => { if (r <= 0 || a <= 0) return; const was = c.globalAlpha; c.globalAlpha = was * a; c.fillStyle = color; c.beginPath(); for (let i = 0; i < 8; i++) { const u = i / 8 * TAU, q = i % 2 ? r * .24 : r; c.lineTo(x + Math.cos(u) * q, y + Math.sin(u) * q); } c.closePath(); if (rim) { c.strokeStyle = rim; c.lineWidth = r * .3; c.stroke(); } c.fill(); c.globalAlpha = was; };
  function candle(c, x, y, s, t, seed) {
    const f = 1 + Math.sin(t * 9 + seed) * .06 + Math.sin(t * 4.3 + seed) * .06; c.save(); c.translate(x, y + Math.sin(t * .7 + seed) * 3 * s); c.scale(s, s); glow(c, 0, -14, 42 * f, '#ffc35a', .5); c.fillStyle = '#f2e6c8'; box(c, -3.500, -6, 7, 24, 1.500); c.fill(); c.fillStyle = 'rgba(120,80,40,.3)'; c.fillRect(1, -4, 2.500, 21);
    c.fillStyle = '#ffb63d'; c.beginPath(); c.moveTo(0, -20 * f); c.quadraticCurveTo(5, -11, 0, -7); c.quadraticCurveTo(-5, -11, 0, -20 * f); c.fill(); c.fillStyle = '#fff6d8'; c.beginPath(); c.ellipse(0, -10, 1.500, 3, 0, 0, 7); c.fill(); c.restore();
  }

  function seal(c, x, y, s, q) {                                                // it comes down from above, and the wax gives way
    const u = q.since / .32, fall = u < 1 ? 1 + (1 - u) ** 2 * 1.700 : 1 + Math.sin(clamp((q.since - .32) / .25) * Math.PI) * .12; c.save(); c.translate(x, y); if (q.since < 1.400 && u > 1) for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + .3, v = clamp((q.since - .32) / 1); spark(c, Math.cos(a) * (14 + ease(v) * 30) * s, Math.sin(a) * (14 + ease(v) * 30) * s, 7 * s * (1 - v), 1 - v, '#ffc940'); }
    c.globalAlpha *= Math.min(1, u + .3); c.rotate(-.2); c.scale(s * fall, s * fall); c.fillStyle = 'rgba(40,18,4,.35)'; c.save(); c.translate(1.500, 2.500); c.fill(rings(14, .9, 'wax')); c.restore(); c.fillStyle = WAX; c.fill(rings(14, .9, 'wax')); c.strokeStyle = WAXED; c.lineWidth = 1.300; c.stroke(rings(14, .9, 'wax'));
    c.lineWidth = 1.600; c.beginPath(); c.arc(0, 0, 9.800, 0, 7); c.stroke(); c.strokeStyle = 'rgba(190,240,205,.5)'; c.lineWidth = 1.400; c.beginPath(); c.arc(0, 0, 12, 3.500, 4.900); c.stroke(); c.rotate(.2); tick(c, 0, 0, 10, WAXED); tick(c, 0, -.8, 10, '#ffeec2'); c.restore();
  }

  const TINTS = ['#a9683a', '#5f7f8a', '#7d8a45', '#9a5a68', '#b48a2c', '#6d6a98', '#4f8470', '#a5643f'];
  makeTheme({
    id: 'wizards-map', name: 'Wizard\'s map', says: 'The plan is pencil, the work is ink. Footprints stay.', base: 'streets',
    font: { family: 'Frank Ruhl Libre', files: [['FrankRuhlLibre.ttf', '300 900']] },
    colors: { ground: NIGHT, pick: GOLD, start: INK, reached: WAX, blocked: RED, dream: GOLD },
    names: { size: [14.5, 28], weight: 600, width: 158, color: INK, reached: '#0c4327', blocked: '#8c140f', soft: '#5b3b1b', title: '#4a2a10', halo: 'rgba(243,229,191,.93)' },
    look: { shade: 'rgba(50,24,4,.5)', eye: '#20130a', ant: '#2b1708', load: '#c98a12' },
    css: { panel: '#f0e2bb', ink: '#2b1708', soft: '#66441f', line: '#cfb57e', key: '#6b2036', 'key-ink': '#fff3d6', lift: '0 10px 30px rgba(3,4,20,.55), inset 0 0 34px rgba(150,100,40,.22)', said: '#bfd3a0', meant: '#ecd179', aside: '#87694a', open: '#eab49f', tray: '#e2cf9c', hot: '#ffd24d' },
    size: [23, 34], reach: .82, anchor: { wide: 19, rx: 32, ry: 38, foot: 10, end: 1.4 }, stop: { stop: 34, orbit: [40, 30] },

    background(c, S) {
      const sky = once('sky', () => sheet(4, 512, (q, w, h) => { const g = q.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#070918'); g.addColorStop(.6, NIGHT); g.addColorStop(1, '#1b1a3c'); q.fillStyle = g; q.fillRect(0, 0, w, h); }, 1)); c.drawImage(sky, 0, 0, S.w, S.h);
      const r = seeded('stars'); for (let i = 0; i < 210; i++) { const x = r() * S.w, y = r() * S.h, s = r(), a = .35 + .65 * Math.abs(Math.sin(S.now * (.3 + s * .8) + i)); if (s > .93) spark(c, x, y, 5 + s * 2, a, '#fff3cf', ''); else { c.globalAlpha = a; c.fillStyle = s > .5 ? '#fdf3d8' : '#b9c4f2'; c.beginPath(); c.arc(x, y, .5 + s * 1.100, 0, 7); c.fill(); c.globalAlpha = 1; } }
      for (const [x, y, s, n] of [[.3, .1, .9, 1], [.47, .06, .7, 2], [.72, .1, 1, 3], [.93, .16, .8, 4], [.965, .5, 1, 5], [.29, .84, .8, 6], [.9, .8, .7, 7]]) candle(c, x * S.w, y * S.h, s * clamp(1.400 - S.cam.k * .5, .7, 1.300), S.now, n);
    },
    ground(c, S) {
      const edge = unroll(S), { x, y, w, h } = page; c.save(); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 40; c.shadowOffsetY = 12; c.fillStyle = PAPER; c.fill(edge); c.restore(); c.save(); c.clip(edge); c.fillStyle = once('skin', () => c.createPattern(skin(), 'repeat')); c.fillRect(x - 20, y - 20, w + 40, h + 40);
      for (const [wide, a] of [[120, .05], [70, .07], [34, .12], [12, .25]]) { c.strokeStyle = `rgba(92,48,12,${a})`; c.lineWidth = wide; c.stroke(edge); }
      const from = S.starts[0]?.[1]; if (from) { c.strokeStyle = 'rgba(92,56,20,.13)'; c.lineWidth = 1; c.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; c.moveTo(from.x + Math.cos(a) * 34, from.y + Math.sin(a) * 34); c.lineTo(from.x + Math.cos(a) * 4000, from.y + Math.sin(a) * 4000); } c.stroke(); }
      const m = c.getTransform(), d = KIT.dpr(); c.setTransform(d, 0, 0, d, 0, 0); candlelight(c, S); c.setTransform(m); c.restore();
    },
    area(c, a) {
      const shape = once(`land${[a.x, a.y, a.w, a.h].map(Math.round)}`, () => { const r = seeded(a.id), p = new Path2D(), n = 40, u0 = r() * 9; for (let i = 0; i <= n; i++) { const u = i / n * TAU, cs = Math.cos(u), sn = Math.sin(u), q = Math.pow(Math.abs(cs) ** 4 + Math.abs(sn) ** 4, -.25), d = 1 + Math.sin(u * 7 + u0) * .018 + Math.sin(u * 13 + u0) * .012; p.lineTo(a.x + a.w / 2 + cs * q * a.w * .53 * d, a.y + a.h / 2 + sn * q * a.h * .53 * d); } p.closePath(); return p; });
      const col = TINTS[a.order % TINTS.length]; c.fillStyle = rgba(col, .2); c.fill(shape); c.save(); c.clip(shape); c.strokeStyle = rgba(col, .2); c.lineWidth = 16; c.stroke(shape); c.restore(); c.strokeStyle = rgba(col, .75); c.lineWidth = 1.700; c.stroke(shape);
    },
    start(c, at, S) {                                                           // a compass rose; its needle never quite rests
      c.translate(at.x, at.y); c.fillStyle = LIGHT; c.strokeStyle = INK; c.lineWidth = 1.500; c.beginPath(); c.arc(0, 0, 25, 0, 7); c.fill(); c.stroke(); c.beginPath(); c.arc(0, 0, 21, 0, 7); c.stroke(); c.rotate(Math.sin(S.now * .9) * .1 + Math.sin(S.now * 2.3) * .03);
      for (let i = 0; i < 8; i++) { const long = i % 2 ? 14 : 31; c.save(); c.rotate(i * TAU / 8); c.beginPath(); c.moveTo(0, 0); c.lineTo(4.500, -7); c.lineTo(0, -long); c.closePath(); c.fillStyle = i ? INK : RED; c.fill(); c.beginPath(); c.moveTo(0, 0); c.lineTo(-4.500, -7); c.lineTo(0, -long); c.closePath(); c.fillStyle = LIGHT; c.fill(); c.lineWidth = 1; c.stroke(); c.restore(); }
    },

    roads: [
      (c, r) => stroke(c, r.line, LIGHT, r.way ? 11 : 20, { to: r.birth, alpha: r.way ? .5 : .75 }),
      (c, r) => { if (r.way) return stroke(c, beside(r.line, 0), SEPIA, 2.200, { to: r.birth, dash: [1, 8] }); for (const side of [-9, 9]) stroke(c, beside(r.line, side), SEPIA, 1.400, { to: r.birth, dash: [9, 5] }); },
      (c, r, S) => { if (r.dream > 0) along(r.line, 13, (p, k, i) => spark(c, p.x, p.y, 5 + Math.sin(S.now * 6 + i) * 1.200, .95, '#ffc940'), { to: r.dream }); },
      (c, r) => { if (r.drive > 0) stroke(c, r.line, r.bad ? '#e2ab8c' : '#c7b37a', 17, { to: r.drive }); },
      (c, r) => { if (r.drive > 0) for (const side of [-9, 9]) stroke(c, beside(r.line, side), r.bad ? RED : INK, 2.600, { to: r.drive }); },
      (c, r, S) => { if (r.drive > 0) along(r.line, 11.500, (p, k, i) => { if (!S.free(p.x, p.y, 9)) return; const side = i % 2 ? 1 : -1, new_ = clamp((r.drive - k) * r.line.length / 22); c.save(); c.translate(p.x - Math.sin(p.angle) * 3.900 * side, p.y + Math.cos(p.angle) * 3.900 * side); c.rotate(p.angle + side * .13 + (r.life.back ? Math.PI : 0)); c.scale(1.150 * (1.500 - new_ * .5), side * 1.150 * (1.500 - new_ * .5)); c.globalAlpha = new_ * (r.drive >= 1 ? .8 : 1); c.fillStyle = r.bad ? RED : INK; c.fill(FOOT); c.restore(); }, { from: 16 / r.line.length, to: r.drive }); },
      (c, r) => { if (r.shut) { const p = r.line.point(.62); c.translate(p.x, p.y); for (const a of [.7, -.75]) { c.save(); c.rotate(a); c.strokeStyle = RED; c.lineWidth = 4; c.beginPath(); c.moveTo(-17, -1); c.quadraticCurveTo(0, 2.500, 17, -.5); c.stroke(); c.restore(); } } },
    ],

    body(q) { const s = q.grow * 1.22; return [q.x - (q.end ? 36 : 20) * s, q.y - (q.end ? 58 : 38) * s, q.x + (q.end ? 38 : 28) * s, q.y + q.R * this.reach]; },
    place(c, q, S) {
      const d = DRAWN[q.end ? 'end' : q.kind] || DRAWN.build, s = q.grow * 1.22, done = q.state === 'reached', born = clamp(q.age / 1.300), inked = done ? 1 : q.state === 'driving' ? q.drive : q.state === 'blocked' ? .6 : 0; if (s <= 0) return;
      if (q.ready || q.state === 'driving') glow(c, q.x, q.y - 6, 42 * s * (1 + Math.sin(q.now * 6 + q.seed) * .03), '#ffcf70', q.ready ? .55 : .85);
      c.save(); c.translate(q.x, q.y); c.scale(s, s); c.fillStyle = LIGHT; c.fill(d.body); if (done) { c.globalAlpha *= .62 * smooth(q.since, 0, .8); c.fillStyle = d.color; c.fill(d.wash); c.globalAlpha = 1; }
      c.strokeStyle = SEPIA; c.lineWidth = q.ready ? 2 : 1.500; if (born < 1) c.setLineDash([born * 70, 200]); c.stroke(d.ink); if (inked > 0) { c.setLineDash(inked < 1 ? [inked * 62, 200] : []); c.strokeStyle = INK; c.lineWidth = 2.300; c.stroke(d.ink); } c.setLineDash([]); c.restore();
      if (q.age < 1.500 && q.age > 0) for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + q.age, v = q.age / 1.500; spark(c, q.x + Math.cos(a) * (16 + v * 34), q.y - 8 + Math.sin(a) * (16 + v * 34), 8 * (1 - v), 1 - v, '#ffc940'); }
      if (q.ready) candle(c, q.x - 24 * s, q.y + 2, .62 * s, q.now, q.seed);
      if (done) seal(c, q.x + (q.end ? 24 : 15) * s, q.y + 3 * s, (q.end ? 1.300 : 1) * s, q);
      if (q.state === 'blocked') { c.translate(q.x, q.y - 6 * s); c.scale(s, s); c.strokeStyle = RED; c.lineWidth = 2.600; c.stroke(rings(27, 1.800, 'no')); for (const a of [.78, -.8]) { c.save(); c.rotate(a); c.lineWidth = 5; c.beginPath(); c.moveTo(-20, -1.500); c.quadraticCurveTo(0, 3, 20, 0); c.stroke(); c.restore(); } }
    },
    ring(c, q) { c.translate(q.x, q.y - 8 * q.grow); c.strokeStyle = GOLD; c.lineWidth = 3.600; c.stroke(rings(Math.round(q.R + 11), 1.500, 'pick')); c.lineWidth = 1.500; c.stroke(rings(Math.round(q.R + 16), 1.500, 'pick2')); },
    /* new words: a trail of light flies in from where they were said */
    after(c, S) {
      if (S.fresh > 2.600) return; const [x0, y0] = S.cam.world(S.view.x - 20, S.view.y + S.view.h * .8, S.view), [x1, y1] = S.cam.world(S.view.x + S.view.w * .8, S.view.y + S.view.h * .22, S.view), z = 1 / S.cam.k, way = new Road(bezier([x0, y0], [mix(x0, x1, .3), y1 - 160 * z], [mix(x0, x1, .55), y0 + 90 * z], [x1, y1], 40)), head = ease(S.fresh / 2.200);
      for (let i = 0; i < 46; i++) { const k = head - i * .011, r = seeded(i); if (k <= 0) continue; const p = way.point(k), out = 1 - S.fresh / 2.600, d = (r() - .5) * i * 1.100 * z; spark(c, p.x + d, p.y + (r() - .5) * i * 1.100 * z + i * .25 * z, (i ? 9 - i * .13 : 15) * z * (.6 + r() * .6), out * (1 - i / 50), i % 3 ? '#ffe9a0' : '#ffc940'); } const p = way.point(head); glow(c, p.x, p.y, 70 * z, '#ffdf8a', 1 - S.fresh / 2.600);
    },
    rules: `& #words, & #top > div, & #time, & #card, & #race, & #bill, & #side, & #sign, & #dream, & #index { border-radius: 7px; border: 1px solid #b7985c; } & .message { font-size: 17.5px; line-height: 1.6; } & .message.long { font-size: 16px; } & #sign h1 { font-size: 24px; } & #sign p, & #crew p { font-size: 15px; }`,
  });
}
