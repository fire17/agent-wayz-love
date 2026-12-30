/* Code rain. The one idea: the noise is the work. What falls behind the map are the real words: what was said, what the places are called, what is being done.
   Everything here is green, so green cannot mean "reached". What is not done yet is dim, hollow and restless; what is done stands still and shines white. */
'use strict';
{
  const { sheet, stroke, glow, rgba, dpr, smooth } = KIT, FONT = '"Cousine", Menlo, "Arial Hebrew", monospace';
  const INK = '#040a07', DIM = '#2c8a55', MID = '#5fd893', LIT = '#8dffba', DONE = '#eafff2', RED = '#ff5566';

  /* one sign, painted once in each colour, then only copied */
  const signs = new Map();
  function sign(c, ch, x, y, size, color) {
    const key = ch + color; let s = signs.get(key); if (!s) signs.set(key, s = sheet(24, 28, q => { q.font = `700 22px ${FONT}`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillStyle = color; q.fillText(ch, 12, 15); }, 2));
    c.drawImage(s, x - size * .545, y - size * .636, size * 1.09, size * 1.273);
  }
  const letters = text => [...String(text || '').replace(/[\s.,;:!?"'()]+/g, ' ').trim()];
  const NOISE = letters('01אבגדהוזחטיכלמנסעפצקרשת{}<>/=+*#');
  const pickOne = (list, n) => list[((Math.imul(n | 0, 2654435761) >>> 0) >>> 8) % list.length];

  /* ── the rain ─────────────────────────────────────────────────────────────
     It falls step by step, about eleven steps a second, onto a sheet of its own; each frame only copies that sheet. */
  const CELL = [17, 21], SHADES = ['#0b2f1c', '#0f4227', '#145634', '#1a6c42', '#238454', '#46b67c'];
  const rain = { sheet: null, cols: [], step: -1, words: [], next: 0, key: '' };
  function words(S) {                                                         // the newest first, so that what was just said is what falls
    const key = S.story.count(S.t) + '/' + S.story.messages.filter(m => m.s <= S.t).length + '/' + (S.people || []).map(p => p.text).join(); if (key === rain.key) return; rain.key = key; const { story, t } = S;
    const said = story.phrases.filter(p => story.messages[p.msg].s <= t).slice(-26).map(p => story.messages[p.msg].text.slice(p.a, p.b)), doing = (S.people || []).map(p => p.text), named = [...S.g.places.values()].slice(-22).flatMap(p => [p.title, p.do]);
    rain.words = [...doing, ...said, ...named].map(letters).filter(w => w.length > 2); rain.next = 0;
  }
  function fall(S) {
    const d = dpr(), n = Math.ceil(S.w / CELL[0]), rows = Math.ceil(S.h / CELL[1]), step = Math.floor(S.now * 11);
    if (!rain.sheet || rain.sheet.width !== Math.ceil(S.w * d) || rain.sheet.height !== Math.ceil(S.h * d)) { rain.sheet = Object.assign(document.createElement('canvas'), { width: Math.ceil(S.w * d), height: Math.ceil(S.h * d) }); const r = seeded('rain'); rain.cols = Array.from({ length: n }, (_, i) => ({ at: Math.floor(r() * (rows + 40)) - 20, pace: 1 + Math.floor(r() * 3), tail: 9 + Math.floor(r() * 15), text: null, rest: 0, i })); rain.step = -1; }
    if (step === rain.step) return; rain.step = step; words(S); if (!rain.words.length) rain.words = [NOISE];
    const c = rain.sheet.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, S.w, S.h);
    for (const q of rain.cols) {
      if (step % q.pace === 0) q.at++; if (!q.text || q.at - q.tail > rows) { if (q.text) q.at = -((step * 7 + q.i * 13) % 26); q.text = rain.words[rain.next++ % rain.words.length]; q.start = q.at; }
      for (let j = 0; j < q.tail; j++) { const row = q.at - j; if (row < 0 || row >= rows) continue; const ch = q.text[(row + 60) % q.text.length]; if (ch !== ' ') sign(c, ch, (q.i + .5) * CELL[0], (row + .5) * CELL[1], 14.5, SHADES[j ? Math.max(0, Math.round(4 - j / q.tail * 4.4)) : 5]); }
    }
  }

  const cells = (c, x, y, w, h) => { c.beginPath(); c.rect(x, y, w, h); };
  /* the four corners of a frame */
  const corners = (c, x, y, w, h, l) => { c.beginPath(); for (const [a, b, u, v] of [[x, y, 1, 1], [x + w, y, -1, 1], [x + w, y + h, -1, -1], [x, y + h, 1, -1]]) { c.moveTo(a + u * l, b); c.lineTo(a, b); c.lineTo(a, b + v * l); } };

  /* the words along a road. Where roads share a stretch, the first one there keeps it: two texts on top of each other are only dirt */
  function stream(c, r, S) {
    if (S.cam.k < .36) return; const own = r.way ? r.label : r.to.title, text = letters(r.way ? own : `${own} ${r.to.do || ''}`); if (!text.length) return;
    const gap = 12.5, n = Math.floor((r.line.length - 26) / gap), flows = r.life.state === 'driving' && r.lead, flow = flows ? S.now * 2.2 : 0, shift = flow % 1, first = Math.floor(flow), rtl = RTL.test(own);
    for (let i = 0; i < n; i++) {
      const k = (18 + (i + shift) * gap) / r.line.length; if (k > r.birth || k >= 1) break; const ch = text[(((rtl ? n - 1 - i + first : i - first) % text.length) + text.length) % text.length], p = r.line.point(k);
      if (ch !== ' ' && S.free(p.x, p.y, 10.5)) sign(c, ch, p.x, p.y, 12, k < r.drive ? (r.bad ? '#3d0710' : '#07301a') : r.dream > k ? LIT : flows ? MID : DIM);
    }
  }

  makeTheme({
    id: 'code-rain', name: 'Code rain', says: 'The noise is your own words. What is done stands still.', base: 'streets',
    font: { family: 'Cousine', files: [['Cousine.ttf', '300 500'], ['Cousine-Bold.ttf', '600 900']] },
    colors: { ground: INK, area: MID, pick: '#ffd84d', start: LIT, reached: DONE, blocked: RED },
    names: { size: [12.5, 23], width: 165, color: '#a9ecc5', reached: '#ffffff', blocked: '#ffb9c0', driving: '#d4ffe5', soft: '#86cfa4', title: '#6fe3a2', halo: 'rgba(4,10,7,.95)' },
    look: { shade: 'rgba(0,0,0,.45)', load: '#eafff2', ant: '#d9ffe8' },
    css: { panel: '#07140d', ink: '#d9ffe8', soft: '#8cc9a5', line: '#1c4a31', key: '#3ddc84', 'key-ink': '#04140b', lift: '0 0 0 1px #1c4a31, 0 10px 30px rgba(0,0,0,.6)', said: '#12633a', meant: '#4b5713', aside: '#76a48a', open: '#7e2432', tray: '#0f2619', hot: '#7a6500' },
    size: [17, 26], reach: 1.05, anchor: { wide: 19, rx: 24, ry: 23 },

    background(c, S) {
      c.fillStyle = INK; c.fillRect(0, 0, S.w, S.h); fall(S); c.drawImage(rain.sheet, 0, 0, S.w, S.h);
      const [x0, y0] = S.cam.screen(0, 0, S.view), step = 120 * S.cam.k * (S.cam.k < .4 ? 2 : 1); c.strokeStyle = 'rgba(70,255,150,.055)'; c.lineWidth = 1; c.beginPath();      // the grid holds on to the map, the rain does not
      for (let x = ((x0 % step) + step) % step; x < S.w; x += step) { c.moveTo(x, 0); c.lineTo(x, S.h); } for (let y = ((y0 % step) + step) % step; y < S.h; y += step) { c.moveTo(0, y); c.lineTo(S.w, y); } c.stroke();
    },
    area(c, a) {
      c.fillStyle = 'rgba(4,14,9,.55)'; cells(c, a.x, a.y, a.w, a.h); c.fill(); c.strokeStyle = rgba(MID, .14); c.lineWidth = 1.5; c.stroke(); corners(c, a.x, a.y, a.w, a.h, 22); c.strokeStyle = a.done ? DONE : MID; c.lineWidth = 3; c.lineCap = 'butt'; c.lineJoin = 'miter'; c.stroke();
    },
    start(c, at, S) { c.fillStyle = INK; cells(c, at.x - 15, at.y - 19, 30, 38); c.fill(); if (S.now % 1.1 < .72) { c.fillStyle = LIT; cells(c, at.x - 8, at.y - 13, 16, 26); c.fill(); } c.strokeStyle = DIM; c.lineWidth = 2; cells(c, at.x - 15, at.y - 19, 30, 38); c.stroke(); },

    /* a road is a stream of the words that describe where it leads */
    roads: [
      (c, r) => stroke(c, r.line, INK, r.way ? 22 : 32, { to: r.birth, alpha: .9 }),
      (c, r) => stroke(c, r.line, r.bad ? '#8b2433' : '#1c6b42', r.way ? 15 : 23, { to: r.birth, dash: r.way ? [6, 7] : null, cap: r.way ? 'butt' : 'round' }),
      (c, r) => stroke(c, r.line, '#07170e', r.way ? 12.5 : 19, { to: r.birth }),
      (c, r) => { if (r.drive > 0) { stroke(c, r.line, r.bad ? RED : DONE, 17, { to: r.drive }); if (!r.bad && r.drive < 1) { const p = r.line.point(r.drive); glow(c, p.x, p.y, 34, LIT, .5); } } },
      (c, r, S) => { if (r.drive > 0) stream(c, r, S); }, (c, r, S) => { if (!(r.drive > 0)) stream(c, r, S); },
      (c, r) => { if (r.shut) { const p = r.line.point(.62); c.translate(p.x, p.y); c.rotate(p.angle); c.fillStyle = INK; cells(c, -13, -17, 26, 34); c.fill(); c.strokeStyle = RED; c.lineWidth = 2.5; c.stroke(); cross(c, 0, 0, 17, RED); } },
    ],

    /* a place is a box of sixteen bits. They flicker; one by one they are set; then the box closes, white and still */
    place(c, q, S) {
      const R = q.R, x = q.x, y = q.y, bit = R * 2 / 5.2, t = q.now; if (R < 1) return;
      if (q.state === 'reached') {
        const u = clamp(q.since / .8), pop = 1 + Math.sin(u * Math.PI) * .25; glow(c, x, y, R * 2.6, MID, .5 + (1 - u) * .5);
        if (u < 1) { c.strokeStyle = rgba(LIT, 1 - u); c.lineWidth = 3; cells(c, x - R - u * 44, y - R - u * 44, (R + u * 44) * 2, (R + u * 44) * 2); c.stroke(); for (let i = 0; i < 14; i++) { const a = i * 2.4, far = (1 - ease(u * 1.4)) * 90 + 4; if (far > 6) sign(c, pickOne(NOISE, i * 31 + Math.floor(t * 14)), x + Math.cos(a) * far, y + Math.sin(a) * far, 15, LIT); } }
        c.fillStyle = DONE; cells(c, x - R * pop, y - R * pop, R * 2 * pop, R * 2 * pop); c.fill(); c.strokeStyle = MID; c.lineWidth = 2.5; c.stroke(); if (q.end) { cells(c, x - R - 6, y - R - 6, R * 2 + 12, R * 2 + 12); c.strokeStyle = DONE; c.stroke(); } return tick(c, x, y, R * .85, '#06331b');
      }
      const bad = q.state === 'blocked', jump = bad && t % 1.6 < .16 ? Math.sin(t * 90) * 4 : 0; c.translate(jump, 0); c.fillStyle = bad ? '#3a0a12' : '#06120b'; cells(c, x - R, y - R, R * 2, R * 2); c.fill();
      if (bad) { c.strokeStyle = RED; c.lineWidth = 3.5; c.stroke(); return cross(c, x, y, R * 1.05, RED); }
      const set = q.state === 'driving' ? q.drive * 16 : 0, dreamt = q.dream * 16;
      for (let i = 0; i < 16; i++) { const n = i * 7 % 16, bx = x - R + bit * (.6 + i % 4 * 1.33) - bit * .1, by = y + R - bit * (1.5 + (i >> 2) * 1.2), on = i < set, was = i < dreamt, wild = pickOne([0, 1, 2, 3], n + Math.floor(t * 3 + n * .3) * 17 + q.p.order * 5) === 0; c.fillStyle = on ? DONE : was ? MID : wild ? '#2f9a5e' : '#12402a'; c.fillRect(bx, by, bit * .92, bit * .92); }
      c.strokeStyle = q.state === 'driving' ? LIT : q.ready ? MID : DIM; c.lineWidth = q.state === 'driving' ? 3.5 : 2.5; cells(c, x - R, y - R, R * 2, R * 2); c.stroke();
      if (q.end) { cells(c, x - R - 6, y - R - 6, R * 2 + 12, R * 2 + 12); c.stroke(); } if (q.ready) { corners(c, x - R - 6, y - R - 6, R * 2 + 12, R * 2 + 12, 9); c.strokeStyle = t % 1.1 < .72 ? LIT : DIM; c.lineWidth = 3.5; c.stroke(); }
    },
    ring(c, q) { const R = q.R + 11; c.strokeStyle = '#ffd84d'; c.lineWidth = 4; c.lineCap = 'butt'; cells(c, q.x - R, q.y - R, R * 2, R * 2); c.stroke(); },
    /* a new name is read out of the noise, letter by letter */
    text(q) { if (q.age > 1.1 || q.age < 0) return q.title; const all = [...q.title], got = Math.floor(smooth(q.age, .1, 1.1) * all.length); return all.map((ch, i) => i < got || ch === ' ' ? ch : pickOne(RTL.test(q.title) ? NOISE.slice(2, 24) : NOISE.slice(24), i * 13 + Math.floor(q.now * 20))).join(''); },
    rules: `& #words, & #top > div, & #time, & #card, & #race, & #bill, & #side, & #sign, & #dream, & #index { border-radius: 4px; } & button, & textarea, & select, & blockquote { border-radius: 2px !important; } & #track u { border-radius: 0; } & #top button { font-size: 14px; padding: 8px 11px; } & .message { font-size: 15px; } & .message.long { font-size: 13.5px; }`,
  });
}
