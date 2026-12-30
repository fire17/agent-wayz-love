/* Night music. The one idea: a place is a note, as long as its work. What is written one above the other sounds together: that is what is driven side by side.
   Each area is a voice with a colour of its own. An open note is still to come, a full one has been played. */
'use strict';
{
  const { TAU, rgba, smooth, sheet, once, stroke, glow } = KIT;
  const NIGHT = '#1b1029', CREAM = '#fff4dc', GOLD = '#ffd27a', RED = '#ff5d63', VOICES = ['#ffb14a', '#5cc8ff', '#ff86ae', '#8fe07a', '#c6a2ff', '#ffe066', '#54e0c4', '#ff9270'];
  const voice = (S, q) => VOICES[(S.g.areas.get(q.p.in)?.order ?? 5) % VOICES.length], H = q => (q.end ? 17 : 13) * q.grow;
  const from = q => Math.min(q.from ?? q.x - 50, q.x - 26);

  /* a note: a bar with round ends, up to a part of its length */
  function bar(c, q, h, to = 1) { const a = from(q); c.beginPath(); c.roundRect(a, q.y - h, Math.max(h, (q.x - a) * to), h * 2, h); }
  function string(c, q, S, color) {                                             // what sounds, trembles
    const a = from(q), b = q.x, n = Math.max(12, Math.round((b - a) / 5)); c.strokeStyle = color; c.lineWidth = 2; for (const e of [1, -1]) { c.beginPath(); for (let i = 0; i <= n; i++) { const u = i / n, y = q.y + e * Math.sin(u * Math.PI) * Math.sin(u * 15 + S.now * 9) * H(q) * .5; i ? c.lineTo(mix(a, b, u), y) : c.moveTo(a, y); } c.stroke(); }
  }

  makeTheme({
    id: 'night-music', name: 'Night music', says: 'What sounds together is worked on together.', base: 'lines', driver: 'genie',
    colors: { ground: NIGHT, pick: GOLD, start: GOLD, blocked: RED },
    names: { size: [13, 24], weight: 500, width: 132, color: '#e9dcf5', reached: CREAM, blocked: '#ffb7b9', driving: '#ffffff', soft: '#c9b4dc', halo: 'rgba(27,16,41,.94)' },
    look: { shade: 'rgba(0,0,0,.35)', load: GOLD },
    css: { panel: '#281a3b', ink: '#fbeffd', soft: '#c6b2d8', line: '#453160', key: '#ffd27a', 'key-ink': '#2b1a07', lift: '0 10px 30px rgba(8,2,18,.55)', said: '#5a4a86', meant: '#7a4d3f', aside: '#a08cb5', open: '#8f2f4b', tray: '#35244d', hot: '#8a6410' },
    size: [13, 17], reach: 1, grow: 1.75, anchor: { wide: 8, rx: 16, ry: 17 }, pace: 1.35, stop: { stop: 6, orbit: [30, 30] },
    spot: q => ({ x: (from(q) + q.x) / 2, y: q.y, r: H(q) + 3, wide: q.x - from(q) - 6 }),

    background(c, S) {
      c.fillStyle = once(`hall${S.w}/${S.h}`, () => { const g = c.createRadialGradient(S.w * .62, S.h * .42, 60, S.w * .62, S.h * .42, S.w * .62); g.addColorStop(0, '#34204d'); g.addColorStop(.55, '#231536'); g.addColorStop(1, '#150b21'); return g; }); c.fillRect(0, 0, S.w, S.h);
    },
    ground(c, S) {                                                              // five lines for every voice, and a bar line every ten minutes
      const [x0, y0] = S.cam.world(0, 0, S.view), [x1, y1] = S.cam.world(S.w, S.h, S.view), step = S.cam.k > .8 ? 5 : S.cam.k > .36 ? 10 : 20, thin = Math.max(.8, .7 / S.cam.k);
      const rows = new Map(); for (const q of S.see.values()) rows.set(Math.round(q.y), Math.max(rows.get(Math.round(q.y)) || 0, q.k)); c.lineWidth = thin; for (const [y, k] of rows) { c.strokeStyle = `rgba(255,236,205,${.13 * k})`; c.beginPath(); for (let i = -2; i <= 2; i++) { c.moveTo(x0, y + i * 13); c.lineTo(x1, y + i * 13); } c.stroke(); }
      for (let m = 0; m * Lines.px <= Math.max(x1, 0) && m < 400; m += step) { const x = m * Lines.px; if (x < x0 - 40) continue; c.strokeStyle = 'rgba(255,236,205,.12)'; c.lineWidth = thin * 1.300; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke(); const [, ty] = S.cam.world(0, S.view.y + S.view.h - 6, S.view); say(c, m ? `${m} min` : 'leave', x, ty, { size: 12 / S.cam.k, color: '#bfa9d3', weight: 500, halo: this.names.halo }); }
    },
    area(c, a) { const col = VOICES[a.order % VOICES.length]; c.fillStyle = rgba(col, .055); box(c, a.x, a.y, a.w, a.h, 22); c.fill(); c.fillStyle = col; box(c, a.x - 3, a.y + 6, 5, a.h - 12, 2.500); c.fill(); },
    titles: { size: [14, 24], at: (a, size) => [a.x + 6 - size * 2.200, a.y + 40] },
    title(c, a, x, y, size) { say(c, a.title, a.x - size * .55, y, { size, weight: 700, color: VOICES[a.order % VOICES.length], align: 'right', halo: this.names.halo }); },
    start(c, at, S) { glow(c, at.x, at.y, 44 + Math.sin(S.now * 2) * 4, GOLD, .5); c.fillStyle = CREAM; c.beginPath(); c.ellipse(at.x - 3, at.y + 8, 8, 6, -.4, 0, 7); c.fill(); c.fillRect(at.x + 2.500, at.y - 24, 2.500, 31); c.beginPath(); c.moveTo(at.x + 2.500, at.y - 24); c.quadraticCurveTo(at.x + 19, at.y - 17, at.x + 13, at.y - 3); c.quadraticCurveTo(at.x + 14, at.y - 13, at.x + 3, at.y - 14); c.fill(); },

    /* what leads from one note to the next is a slur: thin, and gold once it was played */
    roads: [
      (c, r) => stroke(c, r.line, NIGHT, r.way ? 6 : 9, { to: r.birth }),
      (c, r) => stroke(c, r.line, '#8a76a3', r.way ? 1.800 : 2.800, { to: r.birth, dash: r.way ? [2, 7] : null }),
      (c, r) => stroke(c, r.line, '#ffe9b8', 3, { to: r.dream, dash: [1, 8] }),
      (c, r) => stroke(c, r.line, r.bad ? RED : GOLD, 4.500, { to: r.drive }),
      (c, r) => { if (r.shut) { const p = r.line.point(.3); cross(c, p.x, p.y, 15, RED); } },
    ],

    place(c, q, S) {
      const col = voice(S, q), h = H(q), done = q.state === 'reached', bad = q.state === 'blocked', part = done ? 1 : q.drive, u = clamp(q.since / .9); if (q.k <= .05) return; c.globalAlpha *= q.k;
      if (q.state === 'driving' && !q.jam) glow(c, mix(from(q), q.x, part), q.y, 74, col, .55); if (done && u < 1) { c.strokeStyle = rgba(CREAM, (1 - u) * .8); c.lineWidth = 2.500; for (const e of [0, 14]) { const a = from(q), o = u * 40 + e; c.beginPath(); c.roundRect(a - o, q.y - h - o * .6, q.x - a + o * 2, h * 2 + o * 1.200, h + o * .6); c.stroke(); } }
      bar(c, q, h); c.fillStyle = '#2a1b3e'; c.fill(); if (q.state === 'driving' && !q.jam) { c.save(); c.clip(); string(c, q, S, rgba(col, .85)); c.restore(); }
      if (q.dream > 0) { bar(c, q, h, q.dream); c.fillStyle = rgba(col, .3); c.fill(); }
      if (part > 0) { bar(c, q, h, part); c.fillStyle = bad ? RED : q.jam ? '#4a3560' : col; c.fill(); if (done) { c.save(); c.clip(); c.fillStyle = 'rgba(255,255,255,.28)'; c.fillRect(from(q), q.y - h, q.x - from(q), h * .62); c.restore(); } }
      bar(c, q, h); c.strokeStyle = bad ? RED : q.ready ? CREAM : col; c.lineWidth = q.ready ? 3.400 : 2.400; if (!done && !q.ready && q.state === 'waiting') c.globalAlpha *= .85; c.stroke();
      if (q.ready) { const b = .5 + .5 * Math.sin(q.now * 3.500 + q.seed); c.fillStyle = CREAM; c.beginPath(); c.arc(from(q) + h, q.y, h * (.32 + b * .16), 0, 7); c.fill(); }
      if (q.end) { c.fillStyle = CREAM; c.fillRect(q.x + 7, q.y - 30, 2.500, 60); c.fillRect(q.x + 13, q.y - 30, 7, 60); }                    // the last note, then the double bar
      if (done) { c.fillStyle = NIGHT; c.beginPath(); c.arc(q.x - h, q.y, h * .78, 0, 7); c.fill(); tick(c, q.x - h, q.y, h * .72, CREAM); } if (bad) { c.fillStyle = NIGHT; c.beginPath(); c.arc(q.x - h, q.y, h * .8, 0, 7); c.fill(); cross(c, q.x - h, q.y, h * .8, RED); }
      if (q.state === 'driving' && !q.jam) for (let i = 0; i < 3; i++) { const v = (q.now * .28 + i / 3 + q.seed) % 1, x = mix(from(q), q.x, part) - 8 + Math.sin(v * 7 + i) * 9 - v * 12, y = q.y - h - 8 - v * 46; c.globalAlpha = Math.sin(v * Math.PI) * .9; c.fillStyle = col; c.beginPath(); c.ellipse(x, y, 3.800, 2.900, -.4, 0, 7); c.fill(); c.fillRect(x + 2.500, y - 12, 1.500, 12); }
    },
    ring(c, q) { const h = H(q) + 7, a = from(q) - 7; c.strokeStyle = GOLD; c.lineWidth = 3.500; c.beginPath(); c.roundRect(a, q.y - h, q.x - a + 7, h * 2, h); c.stroke(); },
    /* the moment itself, and the chord that sounds in it */
    line(c, x, S) {
      const [, y0] = S.cam.world(0, 0, S.view), [, y1] = S.cam.world(0, S.h, S.view), on = [...S.see.values()].filter(q => q.state === 'driving').map(q => q.y).sort((a, b) => a - b); c.strokeStyle = 'rgba(255,244,220,.5)'; c.lineWidth = 1.500 / S.cam.k; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke();
      if (on.length > 1) { c.strokeStyle = CREAM; c.lineWidth = 4; c.beginPath(); c.moveTo(x, on[0]); c.lineTo(x, on.at(-1)); c.stroke(); glow(c, x, (on[0] + on.at(-1)) / 2, (on.at(-1) - on[0]) * .7 + 40, GOLD, .16); }
    },
    rules: `& #words, & #top > div, & #time, & #card, & #race, & #bill, & #side, & #sign, & #dream, & #index { border-radius: 16px; }`,
  });
}
