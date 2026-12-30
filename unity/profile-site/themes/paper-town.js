/* Paper town. The one idea: the time of day is how far the whole work is. It starts in the morning; every house is a cut-out that is put up floor by floor;
   and when all is done it is evening, and there is light in every window. Readable from the other end of the room, also by a child. */
'use strict';
{
  const { TAU, rgba, smooth, sheet, once, near, stroke, along, glow, poly } = KIT;
  const CARD = '#fffaf0', LINE = '#6a5f8f', INK = '#2a2350', ROAD = '#1f8f63', RED = '#d93a45', LAMP = '#ffd65c';
  const HOUSES = [['#ef7d6b', '#c9503f'], ['#5aa9d6', '#2f7fb0'], ['#f2b344', '#cf8a18'], ['#a98be0', '#7c5cc0'], ['#6dbf8b', '#3f9563'], ['#f08db0', '#cb5f88'], ['#4fb9b3', '#2b8f8a'], ['#d99a6c', '#b27142']];

  /* the day: ground, hills, trees, water, sky light */
  const DAY = [[0, ['#fbdccd', '#f5c6b6', '#a9c78f', '#b4d9ea']], [.22, ['#cdeec0', '#b3dfa4', '#6cb277', '#9ad4f0']], [.45, ['#d8efb4', '#bfe096', '#79b56a', '#9ed6ee']], [.62, ['#f6dda0', '#eec67f', '#a9a75a', '#e7c3a6']], [.84, ['#d79a94', '#bd7f8c', '#7d6b86', '#a7769f']], [1, ['#39417c', '#2f3569', '#28406a', '#4a5fae']]];
  const hex = v => [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16)), blend = (a, b, k) => { const p = hex(a), q = hex(b); return `rgb(${p.map((v, i) => Math.round(mix(v, q[i], k))).join()})`; };
  function light(part) { const k = clamp(part), i = Math.max(1, DAY.findIndex(d => d[0] >= k)), [a, p] = DAY[i - 1], [b, q] = DAY[i], u = (k - a) / (b - a); return p.map((v, n) => blend(v, q[n], u)); }

  const sheetOf = (col, deep, part) => { const p = hex(CARD), q = hex(col), n = hex(deep).map((v, i) => mix(v, hex('#39417c')[i], .55)), k = smooth(part, .55, 1) * .62; return `rgb(${p.map((v, i) => Math.round(mix(mix(v, q[i], .34), n[i], k))).join()})`; };

  /* a piece of paper: its shadow, then itself */
  const paper = (c, path, color, lift = 2.500) => { c.save(); c.translate(lift * .5, lift); c.fillStyle = 'rgba(38,28,70,.2)'; c.fill(path); c.restore(); c.fillStyle = color; c.fill(path); };
  const rect = (x, y, w, h, r = 0) => { const p = new Path2D(); r ? p.roundRect(x, y, w, h, r) : p.rect(x, y, w, h); return p; };
  const land = () => once('paper land', () => {                                 // hills, trees and a brook; always the same ones
    const r = seeded('paper'), hills = [], trees = [], brook = new Path2D(); for (let i = 0; i < 46; i++) { const p = new Path2D(), x = -1700 + r() * 5600, y = -1300 + r() * 3700, R = 130 + r() * 270, a0 = r() * 9; for (let j = 0; j <= 30; j++) { const a = j / 30 * TAU, q = R * (1 + Math.sin(a * 3 + a0) * .13 + Math.sin(a * 2 + a0 * 2) * .1); p.lineTo(x + Math.cos(a) * q * 1.500, y + Math.sin(a) * q * .7); } p.closePath(); hills.push(p); }
    for (let i = 0; i < 240; i++) trees.push([-1700 + r() * 5600, -1300 + r() * 3700, .7 + r() * .7, r() > .5]); trees.sort((a, b) => a[1] - b[1]); brook.moveTo(-1900, 700); brook.bezierCurveTo(-600, 380, 100, 940, 800, 700); brook.bezierCurveTo(1500, 420, 2100, 960, 4200, 420); return { hills, trees, brook };
  });

  /* a house by its number of floors. All of it, or only the first floors */
  const FLOOR = 8.8, half = q => q.end ? 25 : 17, floors = q => q.end ? 5 : clamp(q.size, 1, 5), tall = q => floors(q) * FLOOR + 3;
  const roof = (q, y) => { const w = half(q) + 4, p = new Path2D(); if (q.end) { p.moveTo(-w, y); p.lineTo(-w, y - 5); p.lineTo(-9, y - 5); p.lineTo(-9, y - 15); p.lineTo(0, y - 27); p.lineTo(9, y - 15); p.lineTo(9, y - 5); p.lineTo(w, y - 5); p.lineTo(w, y); } else if (q.p.order % 3 === 1) { p.moveTo(-w, y); p.lineTo(-w + 6, y - 12); p.lineTo(w - 6, y - 12); p.lineTo(w, y); } else if (q.p.order % 3 === 2) { p.moveTo(-w, y); p.quadraticCurveTo(0, y - 27, w, y); } else { p.moveTo(-w, y); p.lineTo(0, y - 16); p.lineTo(w, y); } p.closePath(); return p; };
  const outline = q => { const w = half(q), h = tall(q), p = new Path2D(); p.addPath(rect(-w, 10 - h, w * 2, h)); p.addPath(roof(q, 10 - h)); return p; };

  /* the sun crosses the sky once, from the first place to the last; then the moon and the stars hang on their strings. It is behind the map: names go first */
  function heaven(c, S) {
    const { x, w } = S.view, k = S.part, night = smooth(k, .82, 1), sx = x + w * (.5 + k * .47), low = 128; c.lineWidth = 1.500;
    if (night > 0) for (let i = 0; i < 9; i++) { const X = x + w * (.06 + i * .105), Y = 88 + (i * 37 % 60) + (1 - night) * -170 + Math.sin(S.now * .8 + i) * 2; c.strokeStyle = 'rgba(255,250,240,.45)'; c.beginPath(); c.moveTo(X, 0); c.lineTo(X, Y - 7); c.stroke(); c.save(); c.translate(X, Y); c.rotate(Math.sin(S.now * .7 + i) * .2); const p = new Path2D(); for (let j = 0; j < 10; j++) { const a = -Math.PI / 2 + j * Math.PI / 5, d = j % 2 ? 4 : 9; p.lineTo(Math.cos(a) * d, Math.sin(a) * d); } p.closePath(); paper(c, p, '#ffe9a6'); c.restore(); }
    if (night < 1) { c.save(); c.globalAlpha = 1 - night; c.translate(sx, low - Math.sin(clamp(k) * Math.PI) * 16 + 18); c.rotate(S.now * .05); const p = new Path2D(); for (let i = 0; i <= 28; i++) { const a = i / 28 * TAU, d = i % 2 ? 25 : 33; p.lineTo(Math.cos(a) * d, Math.sin(a) * d); } paper(c, p, k > .55 ? '#ff9f5a' : '#ffd257', 4); const q = new Path2D(); q.arc(0, 0, 20, 0, 7); paper(c, q, k > .55 ? '#ffc07a' : '#ffe99a', 2); c.restore(); }
    if (night > 0) { c.save(); c.globalAlpha = night; c.translate(x + w * .93, low + 24); const p = new Path2D(); p.arc(0, 0, 25, .9, 5.400); p.quadraticCurveTo(-13, 0, Math.cos(.9) * 25, Math.sin(.9) * 25); paper(c, p, '#fff0c2', 4); c.restore(); }
  }

  makeTheme({
    id: 'paper-town', name: 'Paper town', says: 'The time of day shows how far everything is.', base: 'streets',
    font: { family: 'Fredoka', files: [['Fredoka.ttf', '300 700']] },
    colors: { ground: '#d9ecc8', pick: '#ff9d1c', start: '#e2542f', reached: ROAD, blocked: RED },
    names: { size: [14, 27], weight: 600, width: 150, color: INK, reached: '#0d5a3b', blocked: '#a31722', soft: '#4d4478', title: '#4d3a86', halo: 'rgba(255,250,240,.95)' },
    look: { shade: 'rgba(38,28,70,.5)', eye: '#2a2350' },
    css: { panel: '#fffaf0', ink: '#2a2350', soft: '#5f5688', line: '#e3d8ea', key: '#c93f27', 'key-ink': '#ffffff', lift: '3px 5px 0 rgba(48,36,90,.2)', said: '#b9e6c4', meant: '#f8e59a', aside: '#877fa8', open: '#ffc4bd', tray: '#f1e8f2', hot: '#ffd257' },
    size: [24, 36], reach: .72, grow: 1.12, anchor: { wide: 20, rx: 29, ry: 36, foot: 12, end: 1.45 }, room: [80, 74, 80, 60], stop: { stop: 36, orbit: [46, 38] },

    background(c, S) { c.fillStyle = light(S.part)[0]; c.fillRect(0, 0, S.w, S.h); },
    ground(c, S) {
      const [, hill, tree, water] = light(S.part), L = land(), dark = smooth(S.part, .7, 1); c.fillStyle = hill; for (const [i, p] of L.hills.entries()) { c.globalAlpha = i % 2 ? .8 : .5; c.fill(p); } c.globalAlpha = 1;
      c.lineWidth = 62; c.strokeStyle = 'rgba(38,28,70,.1)'; c.save(); c.translate(2, 6); c.stroke(L.brook); c.restore(); c.strokeStyle = water; c.stroke(L.brook);
      const [x0, y0] = S.cam.world(-20, -20, S.view), [x1, y1] = S.cam.world(S.w + 20, S.h + 60, S.view); if (S.cam.k > .28) for (const [x, y, s, round] of L.trees) { if (x < x0 || x > x1 || y < y0 || y > y1) continue; c.fillStyle = 'rgba(38,28,70,.16)'; c.beginPath(); c.ellipse(x + 3, y + 2, 10 * s, 3.500 * s, 0, 0, 7); c.fill(); c.fillStyle = tree; c.beginPath(); if (round) c.ellipse(x, y - 13 * s, 9 * s, 12 * s, 0, 0, 7); else { c.moveTo(x - 10 * s, y); c.lineTo(x, y - 27 * s); c.lineTo(x + 10 * s, y); } c.fill(); c.fillStyle = 'rgba(255,255,255,.17)'; c.beginPath(); if (round) c.ellipse(x - 2.500 * s, y - 15 * s, 4 * s, 8 * s, 0, 0, 7); else { c.moveTo(x - 10 * s, y); c.lineTo(x, y - 27 * s); c.lineTo(x, y); } c.fill(); }
      if (dark > 0) for (const q of S.see.values()) if (q.state === 'reached') glow(c, q.x, q.y - 4, 88, '#ffcf6b', .6 * dark);
      const m = c.getTransform(), d = KIT.dpr(); c.setTransform(d, 0, 0, d, 0, 0); heaven(c, S); c.setTransform(m);
    },
    area(c, a, S) { const [col, deep] = HOUSES[a.order % HOUSES.length], p = rect(a.x, a.y, a.w, a.h, 34); paper(c, p, sheetOf(col, deep, S.part), 4); c.strokeStyle = rgba(CARD, .8); c.lineWidth = 3; c.stroke(p); },
    titles: { size: [16, 30], at: a => [a.x + a.w / 2, a.y - 2], pad: [1.7, 1] },
    body(q) { const s = q.grow * 1.24, w = (half(q) + 5) * s; return [q.x - w, q.y - (tall(q) + (q.end ? 17 : 7)) * s, q.x + w, q.y + q.R * this.reach]; },
    title(c, a, x, y, size) {                                                    // on a ribbon of its own colour
      c.font = `700 ${size}px ${FACE}`; const w = c.measureText(a.title).width / 2 + size * .7, h = size * .82, t = size * .55, dark = HOUSES[a.order % HOUSES.length][1], tail = new Path2D(); for (const s of [-1, 1]) { tail.moveTo(x + s * (w - t * .4), y - h + 4); tail.lineTo(x + s * (w + t * 1.500), y - h + 4); tail.lineTo(x + s * (w + t * .8), y + 4); tail.lineTo(x + s * (w + t * 1.500), y + h + 4); tail.lineTo(x + s * (w - t * .4), y + h + 4); tail.closePath(); }
      paper(c, tail, dark); paper(c, rect(x - w, y - h, w * 2, h * 2, 3), CARD, 2); say(c, a.title, x, y + size * .04, { size, weight: 700, color: this.names.title });
    },
    start(c, at, S) { c.translate(at.x, at.y); const w = Math.sin(S.now * 2) * 1.500; paper(c, rect(-3, -46, 6, 54, 2), '#b27142'); const f = new Path2D(); f.moveTo(2, -45); f.quadraticCurveTo(15, -50 + w, 34, -40); f.lineTo(27, -32 + w); f.lineTo(34, -23); f.quadraticCurveTo(15, -31 + w, 2, -25); f.closePath(); paper(c, f, '#e2542f'); c.fillStyle = 'rgba(38,28,70,.2)'; c.beginPath(); c.ellipse(0, 9, 13, 4, 0, 0, 7); c.fill(); },

    roads: [
      (c, r) => { c.translate(1.500, 3); stroke(c, r.line, 'rgba(38,28,70,.17)', r.way ? 12 : 21, { to: r.birth }); },
      (c, r) => stroke(c, r.line, LINE, r.way ? 12.500 : 21.500, { to: r.birth, dash: r.way ? [2, 6] : [8, 6], cap: 'butt', alpha: r.way ? .7 : 1 }),
      (c, r) => stroke(c, r.line, CARD, r.way ? 9 : 17.500, { to: r.birth }),
      (c, r) => stroke(c, r.line, '#9ddcb6', r.way ? 6 : 12, { to: r.dream }),
      (c, r) => stroke(c, r.line, r.bad ? RED : ROAD, 19, { to: r.drive }),
      (c, r) => stroke(c, r.line, CARD, 2.600, { to: r.drive, dash: [9, 10], cap: 'butt' }),
      (c, r) => { if (r.shut) { const p = r.line.point(.62); c.translate(p.x, p.y); paper(c, rect(-21, -13, 42, 13, 2), CARD); c.save(); c.clip(rect(-21, -13, 42, 13, 2)); c.fillStyle = RED; for (let i = -2; i < 3; i++) poly(c, [[i * 13 - 3, 0], [i * 13 + 4, 0], [i * 13 + 10, -13], [i * 13 + 3, -13]]), c.fill(); c.restore(); c.fillStyle = LINE; c.fillRect(-17, 0, 4, 11); c.fillRect(13, 0, 4, 11); } },
    ],

    place(c, q, S) {
      const s = q.grow * 1.24, n = floors(q), done = q.state === 'reached', up = done ? n : q.state === 'driving' ? q.drive * n * .96 : q.state === 'blocked' ? n * .55 : 0, w = half(q), [wall, edge] = HOUSES[(q.p.order * 5 + 1) % HOUSES.length], h = tall(q), hop = done && q.since < .5 ? 1 + Math.sin(q.since / .5 * Math.PI) * .16 : 1; if (s <= 0) return;
      c.translate(q.x, q.y); c.scale(s, s * hop); c.fillStyle = 'rgba(38,28,70,.2)'; c.beginPath(); c.ellipse(4, 11, w * 1.350, 6, 0, 0, 7); c.fill();
      c.fillStyle = rgba(CARD, up ? .8 : .93); c.fill(outline(q)); c.strokeStyle = q.ready ? '#e2542f' : LINE; c.lineWidth = q.ready ? 2.400 : 1.700; c.setLineDash([5, 3.600]); if (q.dream > 0 && !up) c.strokeStyle = ROAD; c.stroke(outline(q)); c.setLineDash([]);      // planned: a line to cut along
      for (let i = 0; i < n; i++) {                                              // each floor folds up out of the paper
        const k = smooth(up - i); if (k <= 0) continue; const y = 10 - i * FLOOR, fh = FLOOR * k, last = i === n - 1 ? 3 * k : 0; c.fillStyle = wall; c.fillRect(-w, y - fh - last, w * 2, fh + last + .3); c.fillStyle = 'rgba(38,28,70,.13)'; c.fillRect(w * .52, y - fh - last, w * .48, fh + last + .3); c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(-w, y - fh - last, w * 2, 1);
        if (k > .8) for (let j = 0, m = q.end ? 4 : 3; j < m; j++) { if (!i && j === 1) { c.fillStyle = edge; c.fillRect(-w + (j + .5) * w * 2 / m - 3.200, y - 7, 6.400, 7); continue; } c.fillStyle = done ? LAMP : '#fff3d8'; if (!done) c.globalAlpha *= .6; c.fillRect(-w + (j + .5) * w * 2 / m - 2.700, y - 6.900, 5.400, 4.600); if (!done) c.globalAlpha /= .6; }
      }
      if (done) paper(c, roof(q, 10 - h), edge, 1.500);
      if (q.state === 'driving') { const y = 10 - Math.min(h, up * FLOOR); c.strokeStyle = LINE; c.lineWidth = 1.800; c.beginPath(); c.moveTo(w + 7, 10); c.lineTo(w + 7, 6 - h); c.lineTo(-w * .3, 6 - h); c.moveTo(w + 7, 13 - h); c.lineTo(w - 4, 6 - h); const x = Math.sin(q.now * 1.300 + q.seed) * w * .35; c.moveTo(x, 6 - h); c.lineTo(x, Math.min(y - 4, 12 - h + 5)); c.stroke(); }
      if (q.ready) { const u = (q.now * .22 + q.seed) % 1, y = mix(10, 10 - h, u), a = Math.sin(q.now * 9) * .3 + .4; c.save(); c.translate(-w, y); c.rotate(-Math.PI / 2); c.strokeStyle = INK; c.lineWidth = 2; for (const e of [-1, 1]) { c.beginPath(); c.moveTo(9, -e * a * 8); c.lineTo(-5, e * a * 5); c.stroke(); c.beginPath(); c.arc(-8, e * a * 6.500, 2.800, 0, 7); c.stroke(); } c.restore(); }      // free to start: the scissors are out
      const bx = w + 1, by = 8 - h; if (done || q.state === 'blocked') { const p = new Path2D(); for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU, d = i % 2 ? 9.600 : 11.600; p.lineTo(bx + Math.cos(a) * d, by + Math.sin(a) * d); } paper(c, p, done ? ROAD : RED, 1.800); (done ? tick : cross)(c, bx, by, done ? 8.500 : 9.500, '#ffffff'); }
      if (done && q.since < 1.600) for (let i = 0; i < 16; i++) { const a = i * 2.400, v = q.since / 1.600, d = 14 + ease(v * 1.300) * (30 + i % 4 * 9); c.save(); c.translate(Math.cos(a) * d, -h * .5 + Math.sin(a) * d * .8 + v * v * 34); c.rotate(a + v * 7); c.globalAlpha = 1 - v * v; c.fillStyle = HOUSES[i % HOUSES.length][0]; c.fillRect(-3, -1.800, 6, 3.600); c.restore(); }
    },
    ring(c, q) { const h = tall(q) + 18, w = half(q) + 14; c.translate(q.x, q.y); c.scale(q.grow * 1.24, q.grow * 1.24); c.strokeStyle = '#ff9d1c'; c.lineWidth = 4; box(c, -w, 18 - h - 14, w * 2, h + 14, 12); c.stroke(); },
    rules: `& #words, & #top > div, & #time, & #card, & #race, & #bill, & #side, & #sign, & #dream, & #index { border-radius: 12px; } & .message { font-size: 16.5px; }`,
  });
}
