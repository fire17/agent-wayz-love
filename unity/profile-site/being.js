/* The genies. Colour is who made the model, form is what kind of model it is, and everything they wear means one thing.
   Units are those of the map at scale 1: the road is y = 0, up is minus, and a genie looks to the right. */
'use strict';

const { PROVIDERS, ACCENTS, FORMS, providerOf, formOf, versionOf, drawBeing, drawEvolve, beingOf, WEAR } = (() => {
  const TAU = Math.PI * 2, GOLD = '#ffc42e', EDGE = 2.8, sin = Math.sin, cos = Math.cos;

  /* ── colours ──────────────────────────────────────────────────────────── */

  const PROVIDERS = {
    anthropic: { name: 'Anthropic', tiers: ['#ee8a3c', '#8a3c0e', '#ffe7cf'] },
    openai: { name: 'OpenAI', tiers: ['#14a5b5', '#0a5160', '#d2f3f6'] },
    google: { name: 'Google', tiers: ['#3f7ff2', '#183f96', '#d9e6ff'] },
    xai: { name: 'xAI', tiers: ['#566070', '#20252e', '#dde2ea'] },
    moonshot: { name: 'Moonshot', tiers: ['#8f5cf0', '#43229a', '#eadfff'] },
    meta: { name: 'Meta', tiers: ['#ec62a8', '#8a1f59', '#ffe0ef'] },
    unknown: { name: 'Unknown', tiers: ['#8fa1bd', '#45556f', '#e8eef7'] },
  };
  const ACCENTS = ['#ffcb2e', '#d92f9a', '#43cdf2', '#4043c8', '#7a4627', '#c7a4ff'];

  const parsed = new Map(), rgb = h => { let v = parsed.get(h); if (!v) { const n = parseInt(h.slice(1), 16); parsed.set(h, v = [n >> 16, n >> 8 & 255, n & 255]); } return v; };
  const blend = (a, b, k) => { const p = rgb(a), q = rgb(b); return '#' + ((1 << 24) + (Math.round(mix(p[0], q[0], k)) << 16) + (Math.round(mix(p[1], q[1], k)) << 8) + Math.round(mix(p[2], q[2], k))).toString(16).slice(1); };
  for (const p of Object.values(PROVIDERS)) {
    const [skin, dark, light] = p.tiers;
    Object.assign(p, { skin, dark, light, face: blend(skin, light, .52), wrap: blend(light, '#ffffff', .35), patch: blend(skin, dark, .62), hot: Array.from({ length: 9 }, (_, i) => blend(skin, dark, i / 8 * .62)) });
  }

  /* ── what a model's name says ─────────────────────────────────────────── */

  const plain = m => String(m || '').toLowerCase().replace(/\[.*?\]/g, '');
  const MAKERS = [['anthropic', /claude|anthropic|opus|sonnet|haiku|fable|mythos/], ['google', /gemini|gemma|google/], ['xai', /grok|xai/], ['moonshot', /kimi|moonshot|\bk\d/], ['meta', /llama|\bmeta\b|\bmuse/], ['openai', /gpt|codex|openai|\bo[1-9]\b|\b(sol|terra|luna|astra)\b/]];
  const providerOf = model => { const m = plain(model); return (MAKERS.find(([, r]) => r.test(m)) || ['unknown'])[0]; };
  const formOf = model => {
    const m = plain(model);
    if (/haiku|flash|(?<!ge)mini|nano|lite|\bluna\b|(^|[^\d.])([1-9]|1[0-4])b\b/.test(m)) return 1;
    if (/fable|mythos|\bastra\b|ultra/.test(m)) return 4;
    return /opus|\bsol\b|\bpro\b/.test(m) ? 3 : 2;
  };
  const versionOf = model => { const v = /(\d{1,2})(?![\db])(?:[.-](\d{1,2})(?![\db]))?/.exec(plain(model)); return { major: v ? +v[1] : 0, minor: v && v[2] ? +v[2] : 0 }; };
  const EFFORT = { low: 0, medium: 1, high: 2, xhigh: 3, max: 4, ultracode: 4 };
  const BELT = { auto: 'auto', acceptedits: 'auto', free: 'free', bypasspermissions: 'free', never: 'free', plan: 'plan' };
  const beingOf = (gear, accent = 0) => {
    const g = gear || {};
    return { model: g.model || '', provider: providerOf(g.model), form: formOf(g.model), minor: clamp(versionOf(g.model).minor, 0, 9), accent: ACCENTS[(accent % 6 + 6) % 6], think: EFFORT[g.effort] || 0, fuel: clamp(+g.fuel || 0), folds: g.folds | 0, belt: BELT[String(g.permission || '').toLowerCase()] || '', skill: !!g.skill };
  };

  /* ── the four forms: where things sit on each ─────────────────────────── */

  // tail: x, y and half the width, from the waist down to the tip. The curve through them is made once
  const FORMS = [null,
    { name: 'Spark', tall: 27, wide: 8, waist: [-9.4, 4.7, 3.1], stone: [1.7, -20.9, 1.8], neck: -11, rise: 1.7, hip: [7.4, -7.6, .62], book: [-15, -11, .72], tail: [[0, -10, 4.5], [.6, -7, 4.3], [1.9, -4.2, 3.3], [.2, -1.6, 2.3], [-3.4, -.9, 1.7], [-6.2, -2.4, 1.1], [-6, -4.8, .3]], patch: .66, sway: 1.5, pace: 5 },
    { name: 'Sprite', tall: 38, wide: 9, waist: [-13, 5, 3.6], stone: [-.6, -32.9, 2], neck: -19.5, rise: 0, hip: [8.4, -10.8, .8], book: [-17, -15, .84], tail: [[0, -13.4, 4.9], [.7, -10, 5], [2.2, -6.4, 4.1], [1.2, -2.8, 3], [-2.6, -.9, 2.3], [-7, -1.4, 1.7], [-9.2, -4.4, 1], [-7.6, -6.4, .3]], patch: .82, sway: 2, pace: 3.8 },
    { name: 'Genie', tall: 47, wide: 11, waist: [-17.4, 6.6, 4.4], stone: [2.2, -41.4, 2.5], neck: -27.5, rise: 1.6, hip: [11, -14.6, .96], book: [-20.5, -21, .98], tail: [[0, -17.6, 6.4], [.8, -13.6, 6.6], [2.7, -9, 5.5], [1.6, -4.2, 4], [-3, -1.4, 3], [-8.6, -1.4, 2.3], [-12.4, -4.6, 1.5], [-11.2, -8, .9], [-8.8, -7.6, .3]], patch: 1, sway: 2.2, pace: 3 },
    { name: 'Great genie', tall: 62, wide: 15, waist: [-22.6, 7.6, 5], stone: [2.4, -52.6, 3.1], neck: -37.5, rise: .4, hip: [13, -19.4, 1.1], book: [-28, -15.5, 1.08], tail: [[0, -22.8, 7.4], [1, -18, 7.8], [3.4, -12.4, 6.9], [3, -6.6, 5.2], [-1.8, -2.2, 3.9], [-8.4, -1.2, 3], [-14.6, -3.4, 2.2], [-16.8, -8, 1.5], [-13.8, -11, 1], [-11.4, -8.8, .3]], patch: 1.16, sway: 2.4, pace: 2.2 },
  ];
  const N = 19, bx = new Float32Array(N), by = new Float32Array(N), nx = new Float32Array(N), ny = new Float32Array(N);
  for (const f of FORMS) if (f) {
    const q = f.tail, n = q.length - 1; f.line = Array.from({ length: N }, (_, i) => {
      const u = i / (N - 1) * n, k = Math.min(n - 1, Math.floor(u)), v = u - k, a = q[Math.max(0, k - 1)], b = q[k], e = q[k + 1], g = q[Math.min(n, k + 2)];
      return [0, 1, 2].map(j => .5 * (2 * b[j] + (e[j] - a[j]) * v + (2 * a[j] - 5 * b[j] + 4 * e[j] - g[j]) * v * v + (3 * b[j] - a[j] - 3 * e[j] + g[j]) * v * v * v));
    });
  }

  /* ── the pen: once around in white, once in colour ────────────────────── */

  let ink = false, edge = EDGE, flat = '', much = 0;                                    // flat: the one colour that everything turns to while it evolves
  const tone = col => much ? blend(col, flat, much) : col;
  const shape = (c, col, path) => { if (ink) { c.fillStyle = tone(col); path ? c.fill(path) : c.fill(); } else path ? c.stroke(path) : c.stroke(); };
  const line = (c, col, w, path) => { if (!ink) return; c.strokeStyle = tone(col); c.lineWidth = w; path ? c.stroke(path) : c.stroke(); };
  const oval = (c, x, y, a, b, r = 0) => { c.beginPath(); c.ellipse(x, y, a, b, r, 0, TAU); };
  function limb(c, x, y, a, l, e, m, w, col) {                             // a shoulder, an elbow and a hand; angles from straight down, forward is plus
    const kx = x + sin(a) * l, ky = y + cos(a) * l, hx = kx + sin(e) * m, hy = ky + cos(e) * m;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(kx, ky, hx, hy); const was = c.lineWidth;
    if (ink) c.strokeStyle = tone(col); c.lineWidth = ink ? w : w + edge; c.stroke(); c.lineWidth = was;
    c.beginPath(); c.arc(hx, hy, w * .66, 0, TAU); shape(c, col);
  }

  const glows = new Map();
  function glow(c, x, y, r, col, a) {
    if (a <= 0) return; let g = glows.get(col);
    if (!g) { g = document.createElement('canvas'); g.width = g.height = 96; const q = g.getContext('2d'), v = q.createRadialGradient(48, 48, 0, 48, 48, 48), [R, G, B] = rgb(col); [[0, 1], [.35, .62], [.7, .18], [1, 0]].forEach(([s, k]) => v.addColorStop(s, `rgba(${R},${G},${B},${k})`)); q.fillStyle = v; q.fillRect(0, 0, 96, 96); glows.set(col, g); }
    const was = c.globalAlpha; c.globalAlpha = was * Math.min(1, a); c.drawImage(g, x - r, y - r, r * 2, r * 2); c.globalAlpha = was;
  }
  const STAR = new Path2D('M0 -1Q.16 -.16 1 0Q.16 .16 0 1Q-.16 .16 -1 0Q-.16 -.16 0 -1Z');
  function star(c, x, y, r, turn, col) { c.save(); c.translate(x, y); c.rotate(turn); c.scale(r, r); c.lineJoin = 'round'; c.strokeStyle = '#fff'; c.lineWidth = 1.5 / r; c.stroke(STAR); c.fillStyle = col; c.fill(STAR); c.restore(); }

  /* ── the parts ────────────────────────────────────────────────────────── */

  const P = d => new Path2D(d);
  const SHAPES = {
    2: { chest: P('M-4.8 -12.4Q-7.8 -18.6 -4.4 -20.6L4.4 -20.6Q7.8 -18.6 4.9 -12.4Z'), vest: P('M-4.8 -12.4Q-7.8 -18.6 -4.4 -20.6L-1.5 -20.6Q-3.4 -16 -2.7 -12.4ZM4.9 -12.4Q7.8 -18.6 4.4 -20.6L2.3 -20.6Q4.2 -16 3.3 -12.4Z') },
    3: { under: P('M-8.7 -26Q-10.6 -21.4 -7.4 -21.6L5 -24.8'), over: P('M8.7 -26Q10.6 -21.2 7.4 -21.3L-3.4 -22.3'), chest: P('M-6.4 -17Q-12.4 -26.4 -6.6 -28.2L6.6 -28.2Q12.4 -26.4 6.7 -17Z'), wrap: P('M-8.7 -36.2C-10.8 -43 -5 -47.2 .4 -47C6 -47 10.6 -42.6 8.8 -36.2Q0 -40.4 -8.7 -36.2Z'), bands: P('M-8.6 -38.4Q-1 -42.6 2 -41.4Q6 -40.8 8.8 -38M-6.6 -43Q-1 -45 2.2 -41.6Q5.4 -45.4 7.8 -42.2'), knot: P('M-7.8 -39Q-12.6 -41.4 -13.2 -37.4Q-11.4 -35.6 -8 -36.6Z') },
    4: { chest: P('M-7.4 -21.8Q-12.2 -30 -11 -36Q-6 -38.6 0 -38.6Q6 -38.6 11 -36Q12.2 -30 7.6 -21.8Z'), breast: P('M-7.6 -31.4Q-3.6 -28.4 .6 -31.2Q4.6 -28.4 8 -31.6M.6 -31.2L.7 -27.4'), collar: P('M-8.4 -36.4Q-12 -40.6 -13 -46.4Q-6.6 -42 0 -42Q6.6 -42 13 -46.4Q12 -40.6 8.4 -36.4Z'), pad: P('M5.6 -37.8Q11.6 -42.6 17.6 -38.2Q16.4 -32.8 10.6 -32.6Q6.4 -34 5.6 -37.8Z'), padline: P('M7.6 -36.4Q12 -39.4 16.2 -36.6'), wrap: P('M-8.8 -46.8C-13.4 -52.6 -8.6 -59 0 -59C8.8 -59 13.4 -52.6 9 -46.8Q0 -52.6 -8.8 -46.8Z'), bands: P('M-9.8 -49Q-1 -54.2 2.2 -52.6Q6.6 -52.4 10 -48.8M-10 -53.6Q-3.4 -56.6 2.4 -52.8Q6 -57.4 10 -53.8M-5 -58Q0 -57.6 2.4 -53'), beard: P('M-3.2 -38.4Q-1.4 -33.4 4.8 -30Q3.6 -33 6.6 -38.8Q2.2 -35.6 -3.2 -38.4Z') },
  };

  /* the smoke it stands on. It is a glass for its memory: what is in there rises from the ground up */
  function tailPath(f, K) {
    const p = new Path2D(), L = f.line, fat = 1 + K.swell;
    for (let i = 0; i < N; i++) { const v = i / (N - 1), w = v * v; bx[i] = L[i][0] + sin(K.t * f.pace - v * 3.6 + K.seed) * f.sway * K.live * w - K.go * f.wide * .62 * v; by[i] = L[i][1] - K.go * v * f.tall * .05 + (K.asleep ? v * .8 : 0); }
    for (let i = 0; i < N; i++) { const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1), dx = bx[b] - bx[a], dy = by[b] - by[a], l = Math.hypot(dx, dy) || 1, w = Math.max(.2, L[i][2]) * (i ? fat : 1); nx[i] = -dy / l * w; ny[i] = dx / l * w; }
    p.moveTo(bx[0] - nx[0], by[0] - ny[0]);
    for (let i = 1; i < N - 1; i++) p.quadraticCurveTo(bx[i] - nx[i], by[i] - ny[i], (bx[i] - nx[i] + bx[i + 1] - nx[i + 1]) / 2, (by[i] - ny[i] + by[i + 1] - ny[i + 1]) / 2);
    p.quadraticCurveTo(bx[N - 1] - nx[N - 1], by[N - 1] - ny[N - 1], bx[N - 1], by[N - 1]); p.lineTo(bx[N - 1] + nx[N - 1], by[N - 1] + ny[N - 1]);
    for (let i = N - 2; i > 0; i--) p.quadraticCurveTo(bx[i] + nx[i], by[i] + ny[i], (bx[i] + nx[i] + bx[i - 1] + nx[i - 1]) / 2, (by[i] + ny[i] + by[i - 1] + ny[i - 1]) / 2);
    p.lineTo(bx[0] + nx[0], by[0] + ny[0]); p.closePath(); return p;
  }
  function tail(c, f, K) {
    if (!ink) return c.stroke(K.tail);
    const top = f.waist[0], full = K.b.fuel, y = mix(1.6, top + 1, full), wide = f.wide * 2.2; c.save(); c.clip(K.tail);
    c.fillStyle = tone(K.p.light); c.fillRect(-wide, top - 4, wide * 2, 8 - top);
    if (full > .01) { c.fillStyle = tone(K.p.hot[Math.round(K.beat * 8)]); c.beginPath(); c.moveTo(-wide, 5); for (let i = 0; i <= 10; i++) { const x = -wide + i * wide * .2; c.lineTo(x, y + sin(x * .55 + K.t * 3.4) * .7 * K.live); } c.lineTo(wide, 5); c.closePath(); c.fill(); c.strokeStyle = tone(K.p.dark); c.lineWidth = .8; c.stroke(); }
    c.strokeStyle = tone(K.p.skin); c.lineWidth = 2; c.stroke(K.tail); c.restore();
    const n = Math.min(4, K.b.folds | 0), z = f.patch;                     // one patch for each time the memory was folded
    for (let i = 0; i < n; i++) {
      const k = [4, 7, 10, 13][i], r = Math.max(1.4, Math.min(2.7 * z, f.line[k][2] * .7)), q = r * .62; c.save(); c.translate(bx[k] + (i % 2 ? .8 : -.8) * z, by[k]); c.rotate(i % 2 ? .3 : -.24);
      c.fillStyle = tone(K.p.patch); c.beginPath(); c.roundRect(-r, -r, r * 2, r * 2, r * .34); c.fill(); c.strokeStyle = tone(K.p.light); c.lineWidth = r * .22; c.setLineDash([q * 1.2, q * .8]); c.lineDashOffset = -q * .4; c.lineCap = 'butt'; c.strokeRect(-q, -q, q * 2, q * 2); c.restore();
    }
  }

  /* the sash in the agent's own colour, its two loose ends, and a bead for each step of the version */
  function ends(c, f, K) {
    const [y, w, h] = f.waist, l = h * 2.5;
    for (const s of [0, 1]) {
      const a = sin(K.t * (4.4 + K.go * 5) + K.seed + s * 1.3) * (.7 + K.go) * K.live, x = -w * .86, X = x - l * (.32 + s * .3 + K.go * .8) + a, Y = y + l * (1.05 - s * .26 - K.go * .72) - a * K.go;
      c.beginPath(); c.moveTo(x, y - h * .3); c.quadraticCurveTo(x - l * (.3 + K.go * .2), y + l * .1 + a - K.go * a * 3.4, X - h * .24, Y - h * .1); c.lineTo(X + h * .34, Y + h * .22); c.quadraticCurveTo(x - l * (.06 + K.go * .36), y + l * .32 + a - K.go * a * 3.4, x + h * .5, y + h * .34); c.closePath(); shape(c, K.b.accent); line(c, blend(K.b.accent, '#1b1630', .45), .55);
    }
  }
  function sash(c, f, K) {
    const [y, w, h] = f.waist, sag = h * .34; c.beginPath(); c.moveTo(-w, y - h / 2); c.quadraticCurveTo(0, y - h / 2 + sag * 2, w, y - h / 2); c.quadraticCurveTo(w + h * .3, y, w, y + h / 2); c.quadraticCurveTo(0, y + h / 2 + sag * 2, -w, y + h / 2); c.quadraticCurveTo(-w - h * .3, y, -w, y - h / 2); c.closePath(); shape(c, K.b.accent); line(c, blend(K.b.accent, '#1b1630', .45), h * .14);
    const v = K.b.minor | 0; if (!ink || !v) return;
    const small = v > 6 ? v - 5 : v, big = v > 6 ? 1.75 : 0, r = Math.min(h * .3, w * 1.78 / (2.3 * (small + big))), step = r * 2.3; let x = -(small + big - 1) * step / 2;
    for (let i = big ? -1 : 0; i < small; i++) { const q = i < 0 ? r * 1.7 : r, at = i < 0 ? x + step * (big - 1) / 2 : x; c.beginPath(); c.arc(at, y + sag * (1 - at * at / w / w), q, 0, TAU); c.fillStyle = tone('#ffffff'); c.fill(); c.strokeStyle = tone('#2b2036'); c.lineWidth = r * .42; c.stroke(); x += i < 0 ? step * big : step; }
  }
  function stone(c, f, K) {
    const [x, y, r] = f.stone, a = K.b.think * .12 * (1 + sin(K.t * 5) * .5); c.beginPath(); c.moveTo(x, y - r * 1.16); c.quadraticCurveTo(x + r * 1.1, y - r * .9, x + r, y); c.quadraticCurveTo(x + r * .8, y + r, x, y + r * 1.16); c.quadraticCurveTo(x - r * .8, y + r, x - r, y); c.quadraticCurveTo(x - r * 1.1, y - r * .9, x, y - r * 1.16); c.closePath();
    shape(c, a ? blend(K.b.accent, '#ffffff', Math.min(.6, a)) : K.b.accent); line(c, K.p.dark, r * .36); if (ink) { oval(c, x - r * .3, y - r * .4, r * .26, r * .2); c.fillStyle = tone('#ffffff'); c.fill(); }
  }

  /* eyes, brows and a mouth: awake, asleep, sad, and a wink now and then */
  function face(c, K, x, y, k, { brow = 0, gap = 5 } = {}) {
    if (!ink) return; const e = tone(K.look.eye), g = K.gaze * .7, shut = K.asleep || K.blink; c.fillStyle = c.strokeStyle = e; c.lineCap = 'round';
    c.save(); c.globalAlpha *= .42; c.fillStyle = tone(K.p.skin); oval(c, x - gap * .5 - 1.6 * k, y + 2.7 * k, 1.5 * k, .95 * k); c.fill(); oval(c, x + gap * .5 + 1.5 * k, y + 2.7 * k, 1.3 * k, .95 * k); c.fill(); c.restore();
    for (const s of [-1, 1]) {
      const ex = x + s * gap / 2 + g, wink = K.wink && s > 0;
      if (shut || wink) { c.lineWidth = 1.05 * k; c.beginPath(); wink && !shut ? c.arc(ex, y + 1.1 * k, 1.5 * k, Math.PI * 1.15, Math.PI * 1.85) : c.arc(ex, y - .5 * k, 1.5 * k, .35, Math.PI - .35); c.stroke(); }
      else { oval(c, ex, y + (K.sad ? .4 * k : 0), 1.32 * k, (K.sad ? 1.6 : 1.95) * k); c.fill(); c.fillStyle = tone('#ffffff'); oval(c, ex + .42 * k, y - .62 * k, .46 * k, .5 * k); c.fill(); c.fillStyle = e; }
      if (K.sad) { c.lineWidth = .95 * k; c.beginPath(); c.moveTo(ex - s * 1.5 * k, y - 4.2 * k); c.lineTo(ex + s * 1.5 * k, y - 2.9 * k); c.stroke(); }
      else if (brow) { c.lineWidth = brow * k; c.strokeStyle = tone(K.p.dark); c.beginPath(); c.moveTo(ex - s * 1.6 * k, y - 3.1 * k); c.quadraticCurveTo(ex + s * .6 * k, y - 4.6 * k - K.lift, ex + s * 2 * k, y - 3 * k); c.stroke(); c.strokeStyle = e; }
    }
    c.lineWidth = 1.05 * k; c.beginPath(); if (K.asleep) c.ellipse(x + .4 * k, y + 3.9 * k, (.7 + K.breath * .25) * k, (.8 + K.breath * .35) * k, 0, 0, TAU); else if (K.sad) c.arc(x + g * .5, y + 5.8 * k, 1.7 * k, Math.PI * 1.17, Math.PI * 1.83); else c.arc(x + g * .5, y + 2.2 * k, 2 * k, .32, Math.PI - .32); c.stroke();
  }
  function ear(c, K, x, y, k, side) { const d = K.sad || K.asleep ? 2.2 : 0; c.beginPath(); c.moveTo(x, y - 2.1 * k); c.quadraticCurveTo(x + side * 2.4 * k, y - 3 * k + d, x + side * 4.6 * k, y - 3.4 * k + d * 1.7); c.quadraticCurveTo(x + side * 3.6 * k, y + 1 * k + d * .4, x, y + 1.9 * k); c.closePath(); shape(c, K.p.face); }
  function nod(c, f, K, x = 0) { c.translate(x, f.neck); c.rotate(K.tilt); c.translate(-x, -f.neck + K.drop - f.rise); }

  /* ── the bodies ───────────────────────────────────────────────────────── */

  const BODY = {
    /* a spark: hardly more than a flame with a face. It hops, and now and then it turns once around itself */
    1(c, f, K) {
      ends(c, f, K); tail(c, f, K); const l = sin(K.t * 9 + K.seed) * .8 * K.live - K.go * 4.4, droop = K.sad || K.asleep ? 4 : 0, h = K.asleep ? 0 : sin(K.t * 5 + K.seed) * 1.2 * K.live;
      for (const s of [-1, 1]) { c.beginPath(); c.arc(s * 9 + (K.go ? 2 : 0), -12.4 + h * s - (K.go ? 1.6 : 0), 1.9, 0, TAU); shape(c, K.p.face); }
      c.save(); nod(c, f, K); c.beginPath(); c.moveTo(0, -8.4); c.bezierCurveTo(-5.8, -8.4, -8.2, -12, -7.8, -15.8); c.bezierCurveTo(-7.4, -20, -4, -21.4, -2.6 + l - droop * .7, -27.4 + droop * 1.2 + Math.abs(l) * .4); c.bezierCurveTo(-1 + l * .3, -24.4 + droop * .4, 1.4, -24.6, 3 + l * .5, -26 + droop); c.bezierCurveTo(3.4, -23, 8, -20, 7.8, -15.2); c.bezierCurveTo(7.8, -11.6, 5.4, -8.4, 0, -8.4); c.closePath(); shape(c, K.p.skin);
      if (ink) { c.fillStyle = tone(K.p.face); oval(c, .9, -14.2, 6.1, 5.1); c.fill(); } face(c, K, 1.7, -15.2, .95, { gap: 4.8 }); stone(c, f, K); c.restore(); sash(c, f, K);
    },
    /* a sprite: arms that swing, a tuft of hair, always looking around; from time to time it waves */
    2(c, f, K) {
      const S = SHAPES[2], w = K.t * 2.4 + K.seed, wave = K.act, hang = K.asleep ? 0 : sin(w) * .42 * K.live; ends(c, f, K);
      limb(c, -5.2, -18.6, -.5 + hang - K.go * .7, 3.4, -.15 + hang * 1.5 - K.go * 1.2, 3.6, 2.7, K.p.face); tail(c, f, K); shape(c, K.p.skin, S.chest); if (ink) { c.fillStyle = tone(K.p.dark); c.fill(S.vest); }
      c.save(); nod(c, f, K); ear(c, K, -6, -25.4, 1, -1); ear(c, K, 6.2, -25.4, .7, 1);
      const l = sin(K.t * 3.1 + K.seed) * 1.1 * K.live - K.go * 4.5, d = K.sad || K.asleep ? 3.4 : 0; c.beginPath(); c.moveTo(-3.1, -31.6); c.bezierCurveTo(-5.6 - d * .6, -35 + d * .3, -4.4 + l * .6 - d, -38.6 + d, -7.4 + l - d * .6, -39.4 + d * 2); c.bezierCurveTo(-1.6 + l * .7, -41 + d * 1.4, 3.4 + l * .2, -36.4 + d * .3, 1.9, -31.6); c.closePath(); shape(c, K.p.dark);
      oval(c, 0, -25.8, 7.1, 6.9); shape(c, K.p.face); face(c, K, 1.7, -25.8, 1.04); if (ink) { c.strokeStyle = tone(K.p.dark); c.lineWidth = 1.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(-3.8, -32); c.quadraticCurveTo(-.6, -30.8, 2.6, -32); c.stroke(); } stone(c, f, K); c.restore(); sash(c, f, K);
      const up = wave ? 2.5 + sin(K.t * 11) * .34 : 0; limb(c, 5.2, -18.6, mix(.5 - hang + K.go * .9, 1.9, wave), 3.4, mix(.2 - hang * 1.5 + K.go * 1.5, up, wave), 3.8, 2.7, K.p.face);
    },
    /* a genie: arms folded, a turban with a stone, calm. It nods, and it winks */
    3(c, f, K) {
      const S = SHAPES[3]; ends(c, f, K); tail(c, f, K); shape(c, K.p.skin, S.chest);
      const y = K.breath * .3; c.save(); c.translate(0, -y);
      for (const [path, hand] of [[S.under, 5.6], [S.over, 0]]) { if (ink) { c.strokeStyle = tone(K.p.dark); c.lineWidth = 4.7; c.stroke(path); c.strokeStyle = tone(K.p.face); c.lineWidth = 3.2; c.stroke(path); if (hand) { c.beginPath(); c.arc(hand, -24.9, 2.1, 0, TAU); c.fillStyle = tone(K.p.face); c.fill(); } } else { c.lineWidth = 3.2 + edge; c.stroke(path); c.lineWidth = edge; } }
      c.restore();
      c.save(); nod(c, f, K); ear(c, K, -6.8, -34, 1, -1); shape(c, K.p.wrap, S.knot); oval(c, 0, -34.2, 7.7, 7.5); shape(c, K.p.face); face(c, K, 2, -34, 1.14, { gap: 5 }); shape(c, K.p.wrap, S.wrap); line(c, K.p.dark, .95, S.bands); stone(c, f, K); c.restore(); sash(c, f, K);
    },
    /* a great genie: a cape that fills with wind, a plume, open hands that slowly gather and let go */
    4(c, f, K) {
      const S = SHAPES[4], w = K.t * 1.5 + K.seed, a = sin(w) * 1.5 * K.live, b = sin(w * 1.3 + 2) * 1.5 * K.live, g = K.go * 11, open = K.asleep ? 0 : 1, o = sin(K.t * 1.1 + K.seed) * .22 * K.live;
      c.beginPath(); c.moveTo(-8, -38); c.bezierCurveTo(-15, -31, -14.5 + a * .5 - g * .4, -19, -18.5 + a - g, -9.4 - K.go * 5); c.quadraticCurveTo(-13 + a - g, -11 + b * .4, -9.6 + b - g * .8, -7.4 - K.go * 3); c.quadraticCurveTo(-4 - g * .6, -10 + a * .4, 0 + a * .6 - g * .5, -7 - K.go); c.quadraticCurveTo(6 - g * .4, -10.4 + b * .4, 9.6 + b * .6 - g * .5, -7.6); c.quadraticCurveTo(13 - g * .4, -11, 17 + b - g * .7, -9.6); c.bezierCurveTo(13.5 + b * .5 - g * .3, -19, 15, -31, 8, -38); c.closePath(); shape(c, K.p.dark);
      if (ink) { c.strokeStyle = tone(K.p.patch); c.lineWidth = 1; c.lineCap = 'round'; c.beginPath(); c.moveTo(-11.5, -30); c.quadraticCurveTo(-11 - g * .3, -19, -13.5 + a - g, -12.5); c.moveTo(11.5, -30); c.quadraticCurveTo(11 - g * .3, -19, 12.5 + b - g * .6, -12.5); c.stroke(); }
      shape(c, K.p.dark, S.collar); ends(c, f, K);
      limb(c, -11.4, -34.4, mix(-.25, -.72 + o - K.go * .5, open), 6.4, mix(.1, -1.75 - o * 1.6 + K.go * .5, open), 6.4, 3.9, K.p.face); tail(c, f, K); shape(c, K.p.skin, S.chest); line(c, K.p.patch, .9, S.breast);
      limb(c, 11.6, -34.4, mix(.25, .72 - o + K.go * .4, open), 6.4, mix(-.1, 1.95 + o * 1.6 + K.act * .5 - K.go * .2, open), 6.4, 3.9, K.p.face);
      for (const s of [1, -1]) { c.save(); c.scale(s, 1); shape(c, K.p.light, S.pad); line(c, K.p.dark, .9, S.padline); c.restore(); }
      c.save(); nod(c, f, K); const l = sin(K.t * 1.9 + K.seed) * 1.5 * K.live - K.go * 4, d = K.sad || K.asleep ? 4 : 0; c.beginPath(); c.moveTo(2.6, -57.4); c.bezierCurveTo(3.2, -64.4 + d * .5, -3.4 + l * .5, -67 + d, -11.4 + l - d * .4, -63.4 + d * 2); c.bezierCurveTo(-7.6 + l * .7, -62 + d * 1.6, -9 + l * .7, -60.4 + d * 1.4, -8.4 + l * .6, -59 + d * 1.3); c.bezierCurveTo(-5, -61 + d * .8, -1.6, -60, -.6, -57); c.closePath(); shape(c, K.p.skin); if (ink) { c.strokeStyle = tone(K.p.dark); c.lineWidth = .8; c.beginPath(); c.moveTo(1.2, -58); c.quadraticCurveTo(.4, -63.4 + d * .7, -7.4 + l * .8, -62.4 + d * 1.6); c.stroke(); }
      ear(c, K, -6.8, -44.6, 1.05, -1); oval(c, 0, -44.4, 7.7, 8.2); shape(c, K.p.face); face(c, K, 2, -43.5, 1.08, { brow: 1.35, gap: 5 }); shape(c, K.p.dark, S.beard); shape(c, K.p.wrap, S.wrap); line(c, K.p.dark, .95, S.bands); stone(c, f, K); c.restore(); sash(c, f, K);
    },
  };

  /* ── what it carries ──────────────────────────────────────────────────── */

  const KEY = P('M0 0a2.5 2.5 0 1 1 .01 0M0 0V6.8M0 6.6H2.7M0 4.2H2.1'), LOCK = P('M-1.9 3V.7A2.1 2.1 0 0 1 2.3 .3L2.5 1'), BROWN = '#54350c';
  const ITEMS = {
    auto(c) { c.translate(0, 3); for (const [col, w] of [['#fff', 5], [BROWN, 3.2], [GOLD, 1.7]]) { c.strokeStyle = col; c.lineWidth = w; c.stroke(KEY); } },
    free(c) { c.rotate(-.12); c.translate(0, .6); c.save(); c.translate(-1.9, 3); c.rotate(-.62); c.translate(1.9, -3); for (const [col, w] of [['#fff', 4.8], [BROWN, 3], ['#e8edf5', 1.3]]) { c.strokeStyle = col; c.lineWidth = w; c.stroke(LOCK); } c.restore(); box(c, -3.7, 2.8, 7.4, 6, 1.5); c.strokeStyle = '#fff'; c.lineWidth = 3.4; c.stroke(); c.fillStyle = GOLD; c.fill(); c.strokeStyle = BROWN; c.lineWidth = 1; c.stroke(); c.fillStyle = BROWN; c.beginPath(); c.arc(0, 5.2, 1, 0, TAU); c.fill(); c.fillRect(-.45, 5.2, .9, 2); },
    plan(c) { c.rotate(.1); box(c, -3, .8, 6, 8.4, .6); c.strokeStyle = '#fff'; c.lineWidth = 3.6; c.stroke(); box(c, -4.4, .2, 8.8, 2.2, 1.1); c.stroke(); box(c, -4.4, 7.8, 8.8, 2.2, 1.1); c.stroke(); box(c, -3, .8, 6, 8.4, .6); c.fillStyle = '#fff3d1'; c.fill(); c.strokeStyle = BROWN; c.lineWidth = .8; c.beginPath(); for (const y of [3.9, 5.3, 6.7]) { c.moveTo(-1.8, y); c.lineTo(y > 6 ? .6 : 1.8, y); } c.stroke(); for (const y of [.2, 7.8]) { box(c, -4.4, y, 8.8, 2.2, 1.1); c.fillStyle = '#e9c27a'; c.fill(); c.stroke(); } },
  };
  function carried(c, f, K) {
    const b = K.b; c.lineCap = c.lineJoin = 'round';
    if (ITEMS[b.belt]) { const [x, y, k] = f.hip; c.save(); c.translate(x, y); c.rotate(sin(K.t * 2.6 + K.seed) * .09 * K.live + K.go * .5); c.scale(k, k); ITEMS[b.belt](c); c.restore(); }
    if (b.skill) {
      const [x, y, k] = f.book, h = sin(K.t * 1.9 + K.seed) * 1.1 * K.live; c.save(); c.translate(x - K.go * 3, y + h); c.scale(k, k); c.rotate(-.1); glow(c, 0, -1, 13, GOLD, .7 + sin(K.t * 2.7) * .16); c.fillStyle = K.p.dark; c.strokeStyle = '#fff'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(0, 4.2); c.quadraticCurveTo(-3.4, 2.2, -7.2, 3.2); c.lineTo(-7.2, -3.4); c.quadraticCurveTo(0, -4, 0, -2); c.quadraticCurveTo(0, -4, 7.2, -3.4); c.lineTo(7.2, 3.2); c.quadraticCurveTo(3.4, 2.2, 0, 4.2); c.closePath(); c.stroke(); c.fill();
      c.fillStyle = '#fff8e2'; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(0, 2.9); c.quadraticCurveTo(s * 3, .8, s * 6.3, 1.9); c.lineTo(s * 6.3, -4.3); c.quadraticCurveTo(s * 2.8, -5.2, 0, -3); c.closePath(); c.fill(); }
      const turn = (K.t * .55 + K.seed) % 1.6; if (turn < 1 && !K.asleep) { const s = cos(turn * Math.PI); c.fillStyle = '#ffeebb'; c.beginPath(); c.moveTo(0, 2.9); c.quadraticCurveTo(s * 3, .4 - sin(turn * Math.PI) * 2, s * 6.2, 1.6 - sin(turn * Math.PI) * 2.6); c.lineTo(s * 6.2, -4.5 - sin(turn * Math.PI) * 2.6); c.quadraticCurveTo(s * 2.8, -5.4 - sin(turn * Math.PI) * 2, 0, -3); c.closePath(); c.fill(); }
      c.strokeStyle = K.p.dark; c.lineWidth = .7; c.beginPath(); c.moveTo(0, -3); c.lineTo(0, 3); c.moveTo(1.7, -1.9); c.lineTo(4.9, -2.7); c.moveTo(1.7, -.1); c.lineTo(4.9, -.8); c.moveTo(-1.7, -1.9); c.lineTo(-4.9, -2.7); c.moveTo(-1.7, -.1); c.lineTo(-4.9, -.8); c.stroke(); c.restore();
    }
  }

  /* how hard it thinks: a warm light behind the stone, then sparks around it, then rays, then the whole sky of it */
  const RAYS = (() => { const p = new Path2D(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, r = i % 2 ? .78 : 1; p.moveTo(cos(a - .1) * .42, sin(a - .1) * .42); p.lineTo(cos(a) * r, sin(a) * r); p.lineTo(cos(a + .1) * .42, sin(a + .1) * .42); p.closePath(); } return p; })();
  function thought(c, f, K, front) {
    const n = K.asleep ? 0 : K.b.think | 0; if (n <= 0) return; const [x, y, r] = f.stone, R = f.wide * .5 + 6.5 + n * .8, t = K.t; c.save(); nod(c, f, K); c.translate(x * .5, y - r * .5);
    if (!front) { glow(c, 0, 0, R * (1 + n * .16), GOLD, .4 + n * .14 + sin(t * 3) * .06); if (n > 2) { c.save(); c.rotate(t * .35); const q = R * (n > 3 ? 1.46 : 1.16) + sin(t * 3) * .8; c.scale(q, q); c.globalAlpha *= n > 3 ? .85 : .6; c.fillStyle = GOLD; c.fill(RAYS); c.restore(); } }
    const m = [0, 1, 3, 5, 6][n]; for (let i = 0; i < m; i++) { const a = t * (1.2 + n * .25) + i / m * TAU, s = sin(a); if (s > 0 !== front) continue; star(c, cos(a) * R, s * R * .2 - (i % 2) * 2.4 - 1, (1.9 + n * .2 + sin(t * 7 + i * 2) * .5) * (f.wide > 8 ? 1 : .82) * (front ? 1 - .85 * s * s * s : 1), t * 2 + i, i % 2 ? '#ff9f1c' : GOLD); }
    if (n > 3 && front) for (let i = 0; i < 5; i++) { const u = (t * .62 + i / 5) % 1, a = i * 2.4 + K.seed; c.globalAlpha = sin(u * Math.PI); star(c, sin(a) * R * .8 + sin(u * 6 + i) * 1.6, -R * .3 - u * R * 1.15, 1.7 * (1.2 - u * .5), u * 4, i % 2 ? GOLD : '#fff0a8'); }
    c.restore();
  }

  /* ── a whole being ────────────────────────────────────────────────────── */

  const wake = (t, seed, every, long) => { const u = (t + seed * 1.7) % every; return u > long ? 0 : Math.min(1, u * 5, (long - u) * 5); };   // now and then, softly in and out
  function paint(c, d, t, look, b, turn = 1, grow = 1) {
    const form = clamp(b.form | 0 || 2, 1, 4), f = FORMS[form], p = PROVIDERS[b.provider] || PROVIDERS.unknown, seed = d.seed || 0, asleep = !!d.asleep, go = asleep ? 0 : clamp(+d.moving || 0), s = d.scale * grow, way = cos(d.angle || 0) < -.2 ? -1 : 1, live = asleep ? .3 : d.still ? .55 : 1;
    const breath = asleep ? sin(t * 1.25 + seed) : sin(t * 2.5 + seed), act = asleep || d.sad || go ? 0 : wake(t, seed, 6.5, 1.3), hot = b.fuel >= .85 ? .5 + .5 * sin(t * 5) : 0;
    const K = { t, seed, asleep, go, live, breath, look, p, act, b: typeof b.accent === 'number' ? { ...b, accent: ACCENTS[b.accent % 6] } : b.accent ? b : { ...b, accent: ACCENTS[0] }, sad: !!d.sad && !asleep, beat: hot, swell: hot * .14, blink: (t * .9 + seed * 1.3) % 3.7 < .13, wink: form === 3 && act > .5, lift: form === 4 ? act * 1.2 : 0, gaze: go ? 1 : asleep || d.sad ? 0 : clamp(sin(t * .8 + seed) * 2.5, -1, 1) * (form === 2 ? 1.5 : .7), tilt: 0, drop: 0, tail: null };
    K.tilt = asleep ? .24 + breath * .025 : d.sad ? .13 : sin(t * 1.3 + seed) * .035 * live + (form === 3 ? act * sin(t * 7) * .05 : 0) - go * .05; K.drop = asleep ? f.tall * .022 : d.sad ? .5 : 0;
    // each form has its own way to hang in the air
    const hop = Math.abs(sin(t * 3.3 + seed)), air = asleep ? breath * .4 - .5 : form === 1 ? hop * 3.4 * live : form === 2 ? (1 + sin(t * 2.9 + seed)) * 1.2 * live : form === 3 ? (1 + sin(t * 2.1 + seed)) * 1.1 * live : (1 + sin(t * 1.3 + seed)) * 1.5 * live, squash = form === 1 && !asleep ? (hop - .55) * .1 * live : breath * (asleep ? .035 : .014), lean = go * .17 + (asleep ? .05 : 0) + (form === 2 && !go ? sin(t * 1.45 + seed) * .06 * live : 0), twirl = form === 1 && act > 0 ? cos(((t + seed * 1.7) % 6.5) / 1.3 * TAU) : 1;
    c.save(); c.translate(d.x, d.y); c.scale(s, s); c.lineJoin = c.lineCap = 'round';
    c.fillStyle = look.shade; oval(c, 0, 2.4, f.wide * (1.15 - air * .035), f.wide * .34); c.fill();
    c.translate(0, -air - .6); c.scale(way * twirl * turn * (1 - squash * .7), 1 + squash); c.rotate(lean); K.tail = tailPath(f, K);
    if (hot) glow(c, -f.wide * .2, f.waist[0] * .42, f.wide * 1.7, p.skin, .35 + hot * .5);
    if (much < .5) { c.globalAlpha = 1 - much; thought(c, f, K, false); c.globalAlpha = 1; }
    ink = false; for (const [col, w] of [[look.shade, EDGE + 1.7], ['#fff', EDGE]]) { c.strokeStyle = col; c.lineWidth = edge = w; BODY[form](c, f, K); }
    ink = true; BODY[form](c, f, K); ink = false;
    if (much < .5) { c.globalAlpha = 1 - much * 2; carried(c, f, K); thought(c, f, K, true); }
    c.restore();
  }
  const drawBeing = (c, d, t, look, b) => paint(c, d, t, look, b);

  /* ── a new form ───────────────────────────────────────────────────────── */

  const smooth = (v, a, b) => { const u = clamp((v - a) / (b - a)); return u * u * (3 - 2 * u); };
  /* Smoke winds up around the old one as it turns to light; at the turn where only its edge is seen the new one takes its place */
  function drawEvolve(c, d, t, look, from, to, u) {
    if (u <= 0) return drawBeing(c, d, t, look, from); if (u >= 1) return drawBeing(c, d, t, look, to);
    const A = FORMS[clamp(from.form | 0 || 2, 1, 4)], B = FORMS[clamp(to.form | 0 || 2, 1, 4)], p = PROVIDERS[to.provider] || PROVIDERS.unknown, s = d.scale, still = { ...d, moving: (+d.moving || 0) * (1 - smooth(u, 0, .15) + smooth(u, .88, 1)), asleep: false, sad: false };
    const angle = smooth(u, .18, .8) * Math.PI * 4, fresh = angle >= Math.PI * 2.5, tall = mix(A.tall, B.tall, smooth(u, .3, .68)), h = tall * s, light = smooth(u, .08, .32) * (1 - smooth(u, .72, .94)), pop = u > .68 ? sin(smooth(u, .68, .92) * Math.PI) * .1 : -sin(smooth(u, 0, .3) * Math.PI) * .06, lift = smooth(u, .1, .45) * (1 - smooth(u, .72, .92)) * 5 * s;
    c.save(); c.translate(d.x, d.y); glow(c, 0, -h * .5, h * (.7 + light * .35), GOLD, light * .75); glow(c, 0, -h * .5, h * .62, p.light, light * .8);
    if (light > 0) { c.save(); c.translate(0, -h * .5 - lift); c.rotate(t * .5 + u * 2); const q = h * (.55 + light * .32); c.scale(q, q); c.globalAlpha = light * .42; c.fillStyle = GOLD; c.fill(RAYS); c.restore(); }
    // light comes in from around it
    for (let i = 0; i < 16; i++) { const v = clamp((u - i * .008) / .36); if (v <= 0 || v >= 1) continue; const r = (1 - v * v) * h * .95 + 4 * s, a = i * 2.4 + v * 2.6; c.globalAlpha = Math.min(1, v * 4) * .95; star(c, cos(a) * r, -h * .5 + sin(a) * r * .7, (2.4 - v * 1) * s, a, i % 3 ? GOLD : p.skin); }
    c.globalAlpha = 1; const up = smooth(u, .16, .56), off = smooth(u, .56, .82); smoke(c, p, h, s, angle, up, off, false); c.restore();
    flat = '#ffe7b0'; much = light; paint(c, { ...still, x: d.x, y: d.y - lift }, t, look, fresh ? to : from, cos(angle) || .02, tall / (fresh ? B : A).tall * (1 + pop)); much = 0; flat = '';
    c.save(); c.translate(d.x, d.y); smoke(c, p, h, s, angle, up, off, true);
    const o = clamp((u - .7) / .3); if (o > 0) { const e = 1 - (1 - o) ** 3; c.strokeStyle = p.skin; c.globalAlpha = (1 - o) * .7; c.lineWidth = (1 - o) * 2.6 * s; c.beginPath(); c.ellipse(0, -h * .5, h * (.5 + e * .6), h * (.5 + e * .48), 0, 0, TAU); c.stroke(); for (let i = 0; i < 20; i++) { const a = i / 20 * TAU + i % 3 * .2, r = h * (.42 + e * (.4 + i % 4 * .13)); c.globalAlpha = Math.min(1, (1 - o) * 1.7); star(c, cos(a) * r, -h * .5 + sin(a) * r * .86 + o * o * 9 * s, (3.2 - i % 3 * .7) * s * (1.1 - o * .6), a + o * 3, [GOLD, p.skin, to.accent || GOLD][i % 3]); } }
    c.restore();
  }
  function smoke(c, p, h, s, angle, up, off, front) {
    if (up <= 0 || off >= 1) return; c.save(); c.lineCap = c.lineJoin = 'round';
    for (const [col, w] of [['#fff', 2.6], [p.skin, 0]]) for (let k = 0; k < 2; k++) { c.strokeStyle = col; for (let i = 0; i < 26; i++) {
      const v = i / 26, z = (i + 1) / 26; if (z > up || v < off) continue; const a = angle * 1.2 + v * 7 + k * Math.PI, b = angle * 1.2 + z * 7 + k * Math.PI; if (sin((a + b) / 2) > 0 !== front) continue;
      const R = h * (.2 + .17 * sin(v * 2.8)), Q = h * (.2 + .17 * sin(z * 2.8)); c.lineWidth = (1 + 3.4 * sin(clamp((v - off) / Math.max(.05, up - off)) * Math.PI)) * Math.min(1, (up - off) * 2.6) * s + w * s; c.beginPath(); c.moveTo(cos(a) * R, -v * h * 1.08 + sin(a) * R * .24); c.lineTo(cos(b) * Q, -z * h * 1.08 + sin(b) * Q * .24); c.stroke();
    } }
    c.restore();
  }

  /* ── the index: what each thing on them means ─────────────────────────── */

  const some = { provider: 'anthropic', form: 3, minor: 0, accent: ACCENTS[2], think: 0, fuel: .4, folds: 0, belt: '', skill: false };
  const card = (id, name, meaning, b, zoom = 1.56, cx = 0, cy = -23) => ({ id, name, meaning, draw(c, look) { c.save(); c.clearRect(0, 0, 88, 88); c.beginPath(); c.rect(0, 0, 88, 88); c.clip(); drawBeing(c, { x: 44 - cx * zoom, y: 44 - cy * zoom, scale: zoom, angle: 0, seed: 1, still: true }, 1, look, { ...some, ...b }); c.restore(); } });
  const COLOURS = { anthropic: 'Orange', openai: 'Teal', google: 'Blue', xai: 'Dark grey', moonshot: 'Violet', meta: 'Pink', unknown: 'Grey-blue' };
  const WEAR = [
    ...Object.entries(PROVIDERS).map(([id, p]) => card('colour-' + id, COLOURS[id], id === 'unknown' ? 'It is not known who made its model' : `Its model is made by ${p.name}`, { provider: id })),
    card('form-1', 'Spark', 'A small, quick model', { form: 1 }, 1.2, 0, -33), card('form-2', 'Sprite', 'A middle-sized model', { form: 2 }, 1.2, 0, -33), card('form-3', 'Genie', 'A large model', { form: 3 }, 1.2, 0, -33), card('form-4', 'Great genie', 'One of the largest models there are', { form: 4 }, 1.2, 0, -33),
    card('beads', 'Beads', 'The version of its model: 5.3 has three beads. A big bead counts as five', { minor: 3 }, 3.8, 0, -18),
    card('sash', 'Sash and stone', 'Which agent it is: each has its own colour', { accent: ACCENTS[1] }),
    card('think', 'Sparks', 'How hard it thinks', { think: 4 }, 1.9, 0, -40),
    card('fuel', 'Smoke tail', 'How full its memory is. Nearly full, it pulses', { fuel: .6 }, 3, -2, -11),
    card('folds', 'Patches', 'How often its memory was folded into a summary', { folds: 3, fuel: .1 }, 3, -2, -11),
    card('belt-auto', 'Key', 'It goes on by itself, within limits', { belt: 'auto' }, 3.8, 8, -12), card('belt-free', 'Open lock', 'It may do anything without asking', { belt: 'free' }, 3.8, 8, -12), card('belt-plan', 'Scroll', 'It only plans, and changes nothing', { belt: 'plan' }, 3.8, 8, -12),
    card('skill', 'Glowing book', 'It is using a skill', { skill: true }, 2.6, -14, -22),
  ];

  return { PROVIDERS, ACCENTS, FORMS, providerOf, formOf, versionOf, drawBeing, drawEvolve, beingOf, WEAR };
})();
