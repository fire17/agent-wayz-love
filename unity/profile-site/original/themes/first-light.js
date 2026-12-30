/* First light. The one idea: big work is a high hill, and day breaks over what is done. Before anything is driven the land lies in moonlight; from every place that is reached
   the morning spreads. One look says where the heavy work is, and how much of the land is still dark. */
'use strict';
{
  const { TAU, rgba, smooth, steadily, stroke, glow } = KIT;
  const NIGHT = '#141f30', PALE = '#d7e4f2', SUN = '#ffd257', DARK = '#16202f', RED = '#ff5a52';
  const RAMP = { night: [[22, 33, 50], [28, 46, 78], [38, 70, 118], [62, 106, 168], [86, 132, 202]], day: [[88, 128, 92], [122, 156, 92], [172, 172, 98], [222, 184, 116], [250, 234, 200]] };
  const colour = (ramp, h) => { const u = clamp(h) * (ramp.length - 1), i = Math.min(ramp.length - 2, Math.floor(u)), k = u - i; return [0, 1, 2].map(n => mix(ramp[i][n], ramp[i + 1][n], k)); };

  /* ── the land ─────────────────────────────────────────────────────────────
     Worked out once for each layout, in small steps: how high every spot is, its light and shadow, and the lines of equal height. */
  const CELL = 9, FINE = 2, lit = { land: null, key: '', sheet: null };
  const rolling = (x, y) => .12 + .05 * Math.sin(x / 210 + 1) * Math.cos(y / 170) + .035 * Math.sin(x / 83 + y / 121) + .025 * Math.sin(y / 61 - x / 97 + 2) + .012 * Math.sin(x / 31) * Math.sin(y / 27);
  function* shape(pts) {
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x0 = Math.min(-300, ...xs) - 560, y0 = Math.min(0, ...ys) - 460, w = Math.ceil((Math.max(500, ...xs) + 560 - x0) / CELL), h = Math.ceil((Math.max(300, ...ys) + 460 - y0) / CELL), f = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) f[j * w + i] = rolling(x0 + i * CELL, y0 + j * CELL), i || j % 6 || (yield);
    for (const p of pts) { const wide = 44 + p.size * 11 + (p.end ? 26 : 0), high = .13 + p.size * .125 + (p.end ? .2 : 0), R = wide * 2.600, r = seeded(Math.round(p.x)), a0 = r() * 9; for (let j = Math.max(0, Math.floor((p.y - R - y0) / CELL)); j < Math.min(h, (p.y + R - y0) / CELL); j++) for (let i = Math.max(0, Math.floor((p.x - R - x0) / CELL)); i < Math.min(w, (p.x + R - x0) / CELL); i++) { const dx = x0 + i * CELL - p.x, dy = y0 + j * CELL - p.y, a = Math.atan2(dy, dx), d = Math.hypot(dx, dy) / wide * (1 + Math.sin(a * 5 + a0) * .12 + Math.sin(a * 3 - a0) * .1), n = j * w + i; f[n] = Math.max(f[n], f[n] * .55 + high * Math.exp(-d * d * .9)); } yield; }
    const small = function* (ramp, lift) { const s = Object.assign(document.createElement('canvas'), { width: w, height: h }), c = s.getContext('2d'), im = c.createImageData(w, h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { if (!i && j % 6 === 0) yield; const n = j * w + i, dx = f[j * w + Math.min(w - 1, i + 1)] - f[j * w + Math.max(0, i - 1)], dy = f[Math.min(h - 1, j + 1) * w + i] - f[Math.max(0, j - 1) * w + i], sun = clamp(1 + (dx * 1.050 + dy * 1.250) * lift, .55, 1.450), q = colour(ramp, f[n] * 1.050); for (let k = 0; k < 3; k++) im.data[n * 4 + k] = q[k] * sun; im.data[n * 4 + 3] = 255; } c.putImageData(im, 0, 0); return s; };
    const bands = [], v = CELL / FINE; let lines; for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { if (!i && j % 8 === 0) { yield; if (j % 32 === 0) bands.push(lines = [new Path2D(), new Path2D()]); } const a = f[j * w + i], b = f[j * w + i + 1], d = f[(j + 1) * w + i], e = f[(j + 1) * w + i + 1], top = Math.max(a, b, d, e); for (let level = Math.max(1, Math.ceil(Math.min(a, b, d, e) / .05)); level * .05 < top; level++) { const t = level * .05, p = lines[level % 4 ? 0 : 1], hit = []; if (a > t !== b > t) hit.push([i + (t - a) / (b - a), j]); if (b > t !== e > t) hit.push([i + 1, j + (t - b) / (e - b)]); if (d > t !== e > t) hit.push([i + (t - d) / (e - d), j + 1]); if (a > t !== d > t) hit.push([i, j + (t - a) / (d - a)]); for (let n = 0; n + 1 < hit.length; n += 2) { p.moveTo((hit[n][0] + .5) * v, (hit[n][1] + .5) * v); p.lineTo((hit[n + 1][0] + .5) * v, (hit[n + 1][1] + .5) * v); } } }
    const full = function* (ramp, lift, ink) { const s = Object.assign(document.createElement('canvas'), { width: Math.round(w * v), height: Math.round(h * v) }), c = s.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(yield* small(ramp, lift), 0, 0, s.width, s.height); c.strokeStyle = ink; for (const [thin, thick] of bands) { yield; c.lineWidth = .7; c.stroke(thin); c.lineWidth = 1.300; c.stroke(thick); } return s; };
    return { x: x0, y: y0, w: w * CELL, h: h * CELL, night: yield* full(RAMP.night, 3.300, 'rgba(188,212,238,.2)'), day: yield* full(RAMP.day, 2.900, 'rgba(84,52,14,.34)') };
  }
  function daylight(S, land) {                                                        // the day, only as far as it has spread
    const done = [...S.see.values()].filter(q => q.state === 'reached'), all = S.part ** 4 * 2.6, key = Math.round(all * 40) + done.map(q => q.id + Math.round(q.x) + Math.min(60, Math.round(q.since * 20))).join(); if (land === lit.land && key === lit.key) return done.length; Object.assign(lit, { land, key }); const s = lit.sheet ||= document.createElement('canvas'); if (s.width !== land.day.width || s.height !== land.day.height) { s.width = land.day.width; s.height = land.day.height; }
    const c = s.getContext('2d'); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, s.width, s.height); for (const q of done) { const r = (165 + q.size * 16) * (1 + all) * ease(q.since / 3) / FINE; for (const k of [1, .72]) glow(c, (q.x - land.x) / FINE, (q.y - land.y) / FINE, r * k, '#ffffff', 1); } c.globalCompositeOperation = 'source-in'; c.drawImage(land.day, 0, 0); return done.length;
  }

  const hill = (c, r) => { c.beginPath(); c.moveTo(-r, r * .72); c.lineTo(0, -r * .95); c.lineTo(r, r * .72); c.closePath(); };
  function fire(c, x, y, s, t) { glow(c, x, y - 4 * s, 34 * s * (1 + Math.sin(t * 8) * .05), '#ffab3d', .75); for (const [w, h, col] of [[5, 13, '#ff8a2a'], [2.800, 8, '#ffe08a']]) { const f = h * (1 + Math.sin(t * 11 + h) * .12); c.fillStyle = col; c.beginPath(); c.moveTo(x, y - f * s); c.quadraticCurveTo(x + w * s * 1.300, y - 3 * s, x, y); c.quadraticCurveTo(x - w * s * 1.300, y - 3 * s, x, y - f * s); c.fill(); } c.strokeStyle = '#6b4a30'; c.lineWidth = 2.200 * s; c.beginPath(); c.moveTo(x - 6 * s, y + 2 * s); c.lineTo(x + 6 * s, y - .5 * s); c.moveTo(x + 6 * s, y + 2 * s); c.lineTo(x - 6 * s, y - .5 * s); c.stroke(); }

  makeTheme({
    id: 'first-light', name: 'First light', says: 'Big work is a high hill. Day breaks over what is done.', base: 'streets',
    colors: { ground: NIGHT, pick: '#ffffff', start: SUN, blocked: RED, reached: SUN },
    names: { size: [13.5, 25], weight: 600, width: 150, color: '#e8f0fa', reached: '#ffe9a8', blocked: '#ffc0bb', soft: '#c0d0e2', title: '#ffffff', halo: 'rgba(17,26,41,.92)' },
    look: { shade: 'rgba(8,14,26,.45)', load: SUN },
    css: { panel: '#1c2a3e', ink: '#eef4fb', soft: '#aebfd3', line: '#34465f', key: '#ffd257', 'key-ink': '#2a1d00', lift: '0 0 0 1px #34465f, 0 10px 30px rgba(6,11,22,.5)', said: '#34653f', meant: '#6a5a1c', aside: '#8ea1b8', open: '#8a3540', tray: '#26374e', hot: '#8c6a00' },
    size: [16, 24], reach: 1, anchor: { wide: 12, rx: 25, ry: 23 }, stop: { stop: 26, orbit: [38, 30] },

    background(c, S) { c.fillStyle = '#16212f'; c.fillRect(0, 0, S.w, S.h); },
    ground(c, S) {
      const pts = [...S.L.spots].map(([id, p]) => ({ x: p.x, y: p.y, size: S.g.places.get(id)?.size || 2, end: S.ends.has(id) })), land = steadily('land', pts.map(p => `${Math.round(p.x)},${Math.round(p.y)},${p.size}`).join(), () => shape(pts), S.hurry); if (!land) return;
      c.imageSmoothingQuality = 'high'; c.drawImage(land.night, land.x, land.y, land.w, land.h); if (daylight(S, land)) c.drawImage(lit.sheet, land.x, land.y, land.w, land.h);
    },
    area(c, a) { c.strokeStyle = 'rgba(232,240,250,.42)'; c.lineWidth = 1.800; c.setLineDash([10, 5, 2, 5]); box(c, a.x, a.y, a.w, a.h, 50); c.stroke(); c.setLineDash([]); c.fillStyle = 'rgba(232,240,250,.035)'; c.fill(); },
    title(c, a, x, y, size) { c.letterSpacing = RTL.test(a.title) ? '0px' : `${size * .09}px`; say(c, a.title, x, y, { size, weight: 700, color: '#ffffff', halo: this.names.halo }); c.letterSpacing = '0px'; },
    start(c, at, S) { c.translate(at.x, at.y); glow(c, 0, 2, 60 + Math.sin(S.now * 3) * 2, '#ffbf5e', .7); c.lineJoin = 'round'; c.beginPath(); c.moveTo(-24, 15); c.lineTo(0, -21); c.lineTo(24, 15); c.closePath(); c.fillStyle = '#f0a04b'; c.fill(); c.strokeStyle = DARK; c.lineWidth = 2.500; c.stroke(); c.beginPath(); c.moveTo(-8, 15); c.lineTo(0, -21); c.lineTo(8, 15); c.closePath(); c.fillStyle = '#fff0c0'; c.fill(); c.stroke(); },

    /* a trail: marked with stones where nobody walked yet, trodden and light where somebody did */
    roads: [
      (c, r) => stroke(c, r.line, DARK, r.way ? 7 : 12, { to: r.birth, alpha: r.way ? .35 : .55 }),
      (c, r) => stroke(c, r.line, PALE, r.way ? 2.600 : 4.600, { to: r.birth, dash: r.way ? [.1, 11] : [.1, 9.500], alpha: r.way ? .75 : 1 }),
      (c, r) => stroke(c, r.line, '#9fe6b8', 4.500, { to: r.dream, dash: [6, 6] }),
      (c, r) => stroke(c, r.line, DARK, 14, { to: r.drive }),
      (c, r) => stroke(c, r.line, r.bad ? RED : '#fff1c2', 8, { to: r.drive }),
      (c, r) => { if (r.drive > 0 && r.drive < 1) { const p = r.line.point(r.drive); glow(c, p.x, p.y, 62, r.bad ? RED : SUN, .5); } },
      (c, r) => { if (r.shut) { const p = r.line.point(.62), s = seeded('fall' + Math.round(p.x)); for (let i = 0; i < 9; i++) { c.fillStyle = i % 2 ? '#8796a8' : '#5d6b7d'; c.strokeStyle = DARK; c.lineWidth = 1.500; c.beginPath(); c.ellipse(p.x + (s() - .5) * 32, p.y + (s() - .5) * 26, 5 + s() * 5, 4 + s() * 4, s() * 3, 0, 7); c.fill(); c.stroke(); } cross(c, p.x, p.y, 13, RED); } },
    ],

    place(c, q, S) {
      const R = q.R, done = q.state === 'reached', bad = q.state === 'blocked', u = clamp(q.since / 1.200); if (R < 1) return; c.translate(q.x, q.y);
      if (done) {                                                               // the sun stands over it
        const up = ease(q.since / .8); if (u < 1) { c.strokeStyle = rgba(SUN, 1 - u); c.lineWidth = 3; c.beginPath(); c.arc(0, 0, R + u * 70, 0, 7); c.stroke(); } glow(c, 0, 0, R * 2.700, SUN, .55 + (1 - u) * .45); c.save(); c.rotate(q.now * .06 + q.seed); c.strokeStyle = DARK; c.lineWidth = 6.500; const ray = () => { c.beginPath(); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, l = (i % 2 ? 1.330 : 1.500) * up; c.moveTo(Math.cos(a) * R * .9, Math.sin(a) * R * .9); c.lineTo(Math.cos(a) * R * l, Math.sin(a) * R * l); } c.stroke(); }; ray(); c.strokeStyle = SUN; c.lineWidth = 3.400; ray(); c.restore();
        c.fillStyle = '#ffe48f'; c.strokeStyle = DARK; c.lineWidth = 2.500; c.beginPath(); c.arc(0, 0, R * .98, 0, 7); c.fill(); c.stroke(); return tick(c, 0, 0, R * .78, '#3b2a00');
      }
      hill(c, R + 1.500); c.strokeStyle = DARK; c.lineWidth = 8; c.stroke(); c.fillStyle = bad ? '#4a1a20' : '#22324a'; c.fill(); if (q.state === 'driving') { c.save(); hill(c, R); c.clip(); c.fillStyle = SUN; const y = R * .72 - q.drive * R * 1.670; c.fillRect(-R, y, R * 2, R * 2); c.restore(); }
      if (q.dream > 0 && q.state === 'waiting') { c.save(); hill(c, R); c.clip(); c.fillStyle = '#7fcf9c'; c.fillRect(-R, R * .72 - q.dream * R * 1.670, R * 2, R * 2); c.restore(); } hill(c, R); c.strokeStyle = bad ? RED : q.ready ? '#ffffff' : '#a9bdd4'; c.lineWidth = q.ready || bad ? 3.600 : 2.600; c.stroke(); if (bad) cross(c, 0, R * .16, R * .72, '#ffffff');
      if (q.end) { hill(c, R + 8); c.lineWidth = 2.500; c.stroke(); } if (q.ready) fire(c, -R - 7, R * .72, .95 * q.grow, q.now + q.seed);
    },
    ring(c, q) { c.strokeStyle = '#ffffff'; c.lineWidth = 3.500; c.beginPath(); c.arc(q.x, q.y, q.R * 1.500 + 6, 0, 7); c.stroke(); },
  });
}
