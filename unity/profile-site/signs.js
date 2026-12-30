/* The rules of the map, as things one can see: the guides (small birds that look after the travellers), the signs at the roadside,
   what a jam and an improved road look like, and how fast someone goes. Only drawing; when a sign is due is decided elsewhere.
   Needs story.js (clamp, mix, ease), world.js (Road, rounded, FACE, DRIVERS) and, for one picture of the index, worlds.js (Streets). s is the genie's scale, t is seconds. */
'use strict';

const GEARS_LOOK = {
  park: { letter: 'P', color: '#7683ad', name: 'Parked' },
  low: { letter: '1', color: '#2f9be0', name: 'Slow' },
  normal: { letter: '2', color: '#4a63e8', name: 'Normal' },
  high: { letter: '3', color: '#9340e0', name: 'Fast' },
  full: { letter: '4', color: '#e62e8b', name: 'Full speed' },
};

const GUIDES = [
  { id: 'watchman', name: 'Watchman', meaning: 'Wakes an agent that fell asleep on the way.' },
  { id: 'marshal', name: 'Traffic marshal', meaning: 'Clears a jam when a question holds the road without need.' },
  { id: 'courier', name: 'Courier', meaning: 'Carries your words to every agent at once.' },
  { id: 'surveyor', name: 'Surveyor', meaning: 'Works out the way again when you said something new.' },
  { id: 'scout', name: 'Scout', meaning: 'Looks for roads worth improving when everything is done.' },
  { id: 'roadguide', name: 'Road Guide', meaning: 'Checks for tangled dependencies, quiet stops and missing progress. Select it to inspect this route.' },
];

const { drawGuide, signOneWay, signQuestion, drawJam, jamBadge, drawUpgrade, upgradeBadge, drawDial, speedLines, SIGNS } = (() => {
  const INK = '#1b2247', COAT = '#2094a6', WING = '#126a7c', CREAM = '#fff1d6', BEAK = '#ff9d2e', PAPER = '#fffdf6';
  const REACHED = '#17a34a', RED = '#e5484d', AMBER = '#f08c00', GOLD = '#e0a100';
  const P = d => new Path2D(d), disc = r => { const p = new Path2D(); p.arc(0, 0, r, 0, 7); return p; }, oval = (a, b) => { const p = new Path2D(); p.ellipse(0, 0, a, b, 0, 0, 7); return p; }, card = (x, y, w, h, r) => { const p = new Path2D(); p.roundRect(x, y, w, h, r); return p; };

  /* ── a pen that outlines ────────────────────────────────────────────────
     Every figure is drawn three times: white around it (so it stands on any ground), a dark line, then the colours.
     Shapes that touch become one silhouette. A figure is a list of layers, back to front. */
  let C = null, pass = 0;
  const HALO = 5, LINE = 2.4;
  function put(path, fill, x = 0, y = 0, turn = 0) {
    C.save(); C.translate(x, y); if (turn) C.rotate(turn);
    if (pass === 2) { C.fillStyle = fill; C.fill(path); } else C.stroke(path);
    C.restore();
  }
  function rod(x0, y0, x1, y1, w, color) {
    C.beginPath(); C.moveTo(x0, y0); C.lineTo(x1, y1);
    if (pass === 2) { C.strokeStyle = color; C.lineWidth = w; C.stroke(); } else { C.lineWidth = w + (pass ? LINE : HALO); C.stroke(); C.lineWidth = pass ? LINE : HALO; }
  }
  const outline = () => { C.strokeStyle = pass ? INK : '#fff'; C.lineWidth = pass ? LINE : HALO; };
  function figure(c, layers) {
    C = c; c.lineJoin = c.lineCap = 'round';
    pass = 0; for (const f of layers) { outline(); f(); }
    for (const f of layers) { pass = 1; outline(); f(); pass = 2; f(); }
  }
  const spot = (x, y, a, b, color) => { C.fillStyle = color; C.beginPath(); C.ellipse(x, y, a, b, 0, 0, 7); C.fill(); };
  const star = (c, x, y, r, inner = .32, n = 4, turn = 0) => { c.beginPath(); for (let i = 0; i < n * 2; i++) { const a = turn - Math.PI / 2 + i * Math.PI / n, q = i % 2 ? r * inner : r; i ? c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q) : c.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); };

  /* ── the birds ──────────────────────────────────────────────────────────
     One family: a teal coat, a cream front, an orange beak and feet. What it wears says what it does. */
  const B = { t: 0, busy: false, up: false, blink: false, beat: 0 };         // the bird being drawn, so that nothing is made per frame
  const REST = P('M-1.500 -2 C3 -3 5 2 2.600 8 C1.500 10.600 -1.600 10.600 -2.800 8.500 C-4.600 5 -4.500 0 -1.500 -2Z');
  const SPREAD = P('M3 2 C-3 4 -10 -2 -12 -12 C-9.500 -10.600 -8 -10.400 -6.600 -11.200 C-6.400 -13.400 -5.600 -15 -4.200 -16.400 C-2.800 -14 -1.200 -13 .6 -13.400 C3.400 -9 6 -3 3 2Z');
  const GLOVE = P('M-2.700 2 C-4.300 -1 -4 -5.200 0 -5.400 C4 -5.200 4 -1 2.700 2 C1.600 3.400 -1.600 3.400 -2.700 2Z'), THUMB = oval(1.500, 2.300);
  const eye = (x, y, r) => { spot(x, y, r, B.blink ? r * .22 : r * 1.12, INK); if (!B.blink) spot(x + r * .34, y - r * .42, r * .36, r * .36, '#fff'); };
  const feet = (a, b, top) => { for (const x of [a, b]) if (B.up) rod(x, top, x - 2.500, top + 2.200, 1.500, BEAK); else { rod(x, top, x, -.8, 1.500, BEAK); rod(x - .8, -.6, x + 2.200, -.6, 1.500, BEAK); } };
  const flap = (x, y, color) => put(SPREAD, color, x, y, mix(-.05, -1.800, .5 + .5 * B.beat));                      // seen from the side
  const fan = glove => { for (const side of [1, -1]) { C.save(); C.translate(-side * 6, -12.500); C.scale(side, 1); C.rotate(mix(.05, -1.150, .5 + .5 * B.beat)); if (glove) put(GLOVE, '#fff', -8.600, -14, -.5); put(SPREAD, WING); C.restore(); } };   // seen from the front

  const OWL = P('M-8.400 -25.800 Q0 -20.600 8.400 -25.800 C10.200 -20 10 -14 9 -9 C8 -3.600 4.600 -1.800 0 -1.800 C-4.600 -1.800 -8 -3.600 -9 -9 C-10 -14 -10.200 -20 -8.400 -25.800Z');
  const LAMP = P('M-2.200 3 L2.200 3 L3.600 5 L3.600 10.400 Q3.600 11.600 2.400 11.600 L-2.400 11.600 Q-3.600 11.600 -3.600 10.400 L-3.600 5Z'), TIP = P('M-1.700 -1 L1.700 -1 L0 2.600Z');
  const reach = () => B.busy ? 1.750 + Math.sin(B.t * 3.500) * .08 : 1.340 + Math.sin(B.t * 1.300) * .03, hookX = () => B.up ? 0 : 7 + Math.sin(reach()) * 8.800, hookY = () => B.up ? -.5 : -12.800 + Math.cos(reach()) * 8.800;
  const swing = () => B.busy ? Math.sin(B.t * 7) * .62 : Math.sin(B.t * 1.700) * .13;
  const watchman = [
    () => { if (B.up) fan(); feet(-3.600, 2.400, -3); put(OWL, COAT); if (pass < 2) return;
      const h = B.busy ? Math.sin(B.t * 3.500) * .7 : Math.sin(B.t * .6) * 1.500;
      spot(0, -7, 5.400, 4.800, CREAM); C.strokeStyle = COAT; C.lineWidth = 1; C.beginPath(); for (const [x, y] of [[-2.200, -8.500], [2.200, -8.500], [0, -5.500]]) { C.moveTo(x - 1.200, y - .6); C.lineTo(x, y + .6); C.lineTo(x + 1.200, y - .6); } C.stroke();
      for (const x of [-4, 4]) spot(x + h, -16.600, 4.900, 5, CREAM);
      for (const x of [-3.700, 3.700]) eye(x + h * 1.200, B.busy || B.up ? -16.600 : -16, B.busy || B.up ? 3.100 : 2.700); if (!B.busy && !B.up) { C.fillStyle = COAT; for (const x of [-4, 4]) { C.beginPath(); C.arc(x + h, -16.600, 5.100, Math.PI * 1.070, Math.PI * 1.930); C.fill(); } }
      C.save(); C.translate(h * 1.150, -13.200); C.fillStyle = BEAK; C.fill(TIP); C.restore(); },
    () => { if (!B.up) { put(REST, WING, -7.400, -13.500, .12); put(REST, WING, 7, -12.800, -reach()); }
      C.save(); C.translate(hookX(), hookY()); C.rotate(swing());
      if (pass === 2) { C.strokeStyle = INK; C.lineWidth = 1.200; C.beginPath(); C.arc(0, 1.500, 2, 0, 7); C.stroke(); }
      put(LAMP, '#ffd23f'); if (pass === 2) { spot(0, 8, 1.700, 2.300, '#fff8d8'); C.fillStyle = INK; C.fillRect(-3.600, 4.200, 7.200, 1.200); } C.restore(); },
  ];
  const glow = c => { const w = swing(), x = hookX() - Math.sin(w) * 8, y = hookY() + Math.cos(w) * 8, r = B.busy ? 14 + Math.sin(B.t * 7) * 1.500 : 9.500; c.fillStyle = '#ffdc5e'; for (const [k, o] of [[1, .3], [.68, .4]]) { c.globalAlpha = o; c.beginPath(); c.arc(x, y, r * k, 0, 7); c.fill(); } c.globalAlpha = 1; };

  const PLUMP = P('M0 -22.500 C5.800 -22.500 8.400 -18 8.400 -12.500 C9.600 -5.500 5.600 -1.800 0 -1.800 C-5.600 -1.800 -9.600 -5.500 -8.400 -12.500 C-8.400 -18 -5.800 -22.500 0 -22.500Z');
  const CAP = P('M-7.600 -19.600 C-10.400 -23.600 -6 -27 .6 -26.600 C7.400 -26.400 10.400 -23 7.600 -19.600Z'), PEAK = P('M1 -20.200 L10.600 -19.500 Q12 -17.600 8.800 -17.700 L1 -18.200Z'), BILL = P('M.8 -14.800 Q6 -16 8.800 -13 Q5 -11.400 1.200 -12.200Z');
  const hand = (x0, y0, a, side) => { const x = x0 + Math.cos(a) * 8.200, y = y0 + Math.sin(a) * 8.200; rod(x0, y0, x, y, 3.200, WING); put(THUMB, '#fff', x - side * 3, y + .6, a - Math.PI / 2 * side); put(GLOVE, '#fff', x + Math.cos(a) * 1.500, y + Math.sin(a) * 1.500, a + Math.PI / 2); };
  const marshal = [
    () => { if (B.up) fan(true); feet(-3.600, 2.400, -3); put(PLUMP, COAT); if (pass < 2) return;
      spot(3, -14.400, 5.300, 4.700, CREAM); C.strokeStyle = '#fff'; C.lineWidth = 2.800; C.beginPath(); C.moveTo(-6.600, -10.600); C.lineTo(2.600, -3.600); C.stroke(); eye(.9, -15.600, 1.900); eye(6, -15.600, 1.900); C.save(); C.translate(0, 1.300); C.fillStyle = BEAK; C.fill(BILL); C.restore(); },
    () => { put(PEAK, INK, 0, -1.100); put(CAP, '#2c3a86', 0, -1.300); if (pass === 2) { C.fillStyle = '#fff'; C.fillRect(-7.600, -22.700, 15.400, 1.900); spot(1.800, -25, 1.400, 1.400, '#ffd23f'); } },
    () => { const w = Math.sin(B.t * 6); if (B.busy) { hand(7.400, -12, -.95 + w * .42, 1); hand(-7.400, -12, Math.PI + .1 + Math.sin(B.t * 6 + 1.200) * .38, -1); } else if (!B.up) { const i = Math.sin(B.t * 1.400) * .07; hand(7.200, -11.500, 1.100 + i, 1); hand(-7.200, -11.500, Math.PI - 1.100 - i, -1); } },
  ];

  const SWIFT = P('M-9.500 -6.500 C-8 -14 -1.500 -20.500 5 -21.500 C10.500 -22 12.500 -17.500 11 -13.500 C9 -7 3 -2.800 -4 -2.900 C-7.500 -3 -10 -4.500 -9.500 -6.500Z'), FORK = P('M-6 -11 C-10 -12 -15 -13.500 -19.500 -13 C-16.500 -10.500 -14.500 -9.500 -13.500 -8.200 C-15.500 -7 -17 -5.500 -18.500 -2.500 C-13.500 -3 -9 -4 -5 -5Z');
  const FRONT = P('M10.600 -13.300 C8.500 -7 3 -3.200 -3.500 -3.500 C1.500 -6 4 -10 5.200 -14.500 C7.500 -16 10.500 -15.500 10.600 -13.300Z'), NIB = P('M11 -18.800 L16.500 -16.200 L10.800 -14.800Z'), FOLDED = P('M3.500 -15 C-3 -17.500 -10 -13.500 -16.500 -16.500 C-13.500 -10.500 -6 -7 0 -8.600 C4 -9.800 5.500 -13.500 3.500 -15Z');
  const BAG = card(-4.600, 0, 9.200, 7.200, 1.500), LETTER = card(-3.200, -3.200, 6.400, 6, .6);
  const courier = [
    () => { feet(-.5, 3.500, -4); if (B.up || B.busy) flap(3, -14, WING); put(FORK, WING); put(SWIFT, COAT); put(NIB, BEAK); if (pass < 2) return;
      C.fillStyle = CREAM; C.fill(FRONT); spot(6.600, -17, 2.900, 3, CREAM); eye(7.100, -17, 1.850); },
    () => { B.up || B.busy ? flap(-1.500, -13, WING) : put(FOLDED, WING, 0, 0, Math.sin(B.t * 1.600) * .03); },
    () => { if (pass === 2) { C.strokeStyle = '#7d3f14'; C.lineWidth = 1.600; C.beginPath(); C.moveTo(5.500, -12); C.lineTo(.5, -7); C.stroke(); }
      const h = B.busy ? Math.abs(Math.sin(B.t * 9)) * 1.800 : 0, a = B.busy || B.up ? Math.sin(B.t * 9) * .1 : 0; put(LETTER, PAPER, -.5, -8.200 - h, a - .1); put(BAG, '#c26a2b', -.5, -8, a); if (pass < 2) return;
      C.save(); C.translate(-.5, -8); C.rotate(a); C.fillStyle = '#8f4617'; C.beginPath(); C.moveTo(-4.600, 1); C.lineTo(4.600, 1); C.lineTo(0, 4.800); C.closePath(); C.fill(); spot(0, 4.200, 1, 1, '#ffd23f'); C.restore(); },
  ];

  const HERON = P('M-11.500 -10.500 C-8 -17.500 -1 -19.500 4.500 -17 C7.500 -15 6.500 -10.600 2 -9 C-3 -7.600 -8 -8.300 -11.500 -10.500Z'), HEAD = disc(4.500), SPEAR = P('M9.500 -26.200 L21 -22.800 L9.500 -21.600Z'), PLUME = P('M5 -28.500 C1 -31 -3 -30.500 -6 -28 C-3 -28 -1.500 -27 -.5 -25.500 L4 -24Z');
  const roll = card(-2, -5.800, 4, 11.600, 1.600), tube = card(-9, -2.400, 21, 4.800, 2);
  const surveyor = [
    () => { const lift = !B.up && !B.busy && Math.sin(B.t * .7) > -.2; if (B.up) { rod(-3, -10, -10, -6.500, 1.500, BEAK); rod(0, -10, -7, -5, 1.500, BEAK); } else { rod(-1.500, -10, -1.500, -.7, 1.500, BEAK); rod(-2.300, -.6, .8, -.6, 1.500, BEAK); if (lift) { rod(2, -10, 4.600, -6.500, 1.500, BEAK); rod(4.600, -6.500, 1.500, -4.400, 1.500, BEAK); } else { rod(2.300, -10, 2.300, -.7, 1.500, BEAK); rod(1.500, -.6, 4.600, -.6, 1.500, BEAK); } }
      if (B.up) flap(1, -14.500, WING); const n = B.busy ? .16 + Math.sin(B.t * 2.200) * .1 : Math.sin(B.t * .9) * .04; put(HERON, COAT); rod(3.600, -15, 5.800, -22, 4.200, COAT);
      C.save(); C.translate(4, -16); C.rotate(n); C.translate(-4, 16); put(PLUME, WING); put(SPEAR, BEAK); put(HEAD, COAT, 6.400, -24.500); if (pass === 2) { spot(8, -23.800, 2.700, 2.900, CREAM); eye(8.100, -24.600, 1.650); } C.restore();
      if (pass === 2) spot(2.400, -12.600, 3.300, 2.700, CREAM); },
    () => { if (B.busy) { const w = 3 + 13.500 * ease(.5 - .5 * Math.cos(B.t * 1.800)), x = 8, y = -11; C.beginPath(); C.rect(x, y - 4.800, w, 9.600);
        if (pass < 2) C.stroke(); else { C.fillStyle = PAPER; C.fill(); C.save(); C.clip(); C.strokeStyle = COAT; C.lineWidth = 1.500; C.setLineDash([2, 2.200]); C.beginPath(); C.moveTo(x + 2, y + 3); C.bezierCurveTo(x + 6, y - 5, x + 8, y + 5, x + 13, y - 1.500); C.stroke(); C.setLineDash([]); spot(x + 13, y - 1.800, 1.700, 1.700, RED); C.restore(); }
        put(roll, '#ffe6b0', x, y); put(roll, '#ffe6b0', x + w, y);
      } else { put(tube, PAPER, -.5, -11.300, -.2); if (pass === 2) { C.save(); C.translate(-.5, -11.300); C.rotate(-.2); C.fillStyle = RED; C.fillRect(4.600, -2.400, 2, 4.800); C.strokeStyle = INK; C.lineWidth = .9; C.beginPath(); C.arc(9.800, 0, 1, 0, 7); C.stroke(); C.restore(); } } },
    () => { if (B.up) flap(-3, -14, WING); else put(REST, WING, -1, -15.400, B.busy ? -1.150 : 1.150); },
  ];

  const PECKER = P('M-7 -5.500 C-9 -11.500 -6 -18.500 .5 -18.500 C6.500 -18.500 8.600 -12.500 7.200 -7.500 C6 -3.200 2.500 -1.800 -1 -2 C-4 -2.200 -6.200 -3.200 -7 -5.500Z'), STIFF = P('M-4.500 -8.500 L-14 -1 L-9.500 -.6 L-1.500 -3Z'), SKULL = disc(5.500), CHISEL = P('M6 -22.600 L18 -19.200 L6 -17.200Z'), CREST = P('M6 -25 C1 -30 -6 -30 -11.500 -25.500 C-8.500 -25.500 -7.500 -24.500 -9 -21.500 C-6 -21.500 -4 -20.500 -3 -18.500 L4 -22Z');
  const HAMMER = card(-3, -1.500, 6, 3, .9);
  const peck = () => B.busy && B.t * 1.150 % 1 < .66 ? Math.abs(Math.sin(B.t * 19)) : 0;
  const scout = [
    () => { feet(-1.500, 3.500, -3); if (B.up) flap(1, -12.500, WING); put(STIFF, WING); put(PECKER, COAT); if (pass === 2) { spot(3, -11, 3.700, 5.200, CREAM); }
      const k = peck(), n = B.busy ? .1 + k * .42 : Math.sin(B.t * 1.100) * .07; C.save(); C.translate(k * 1.500, -15.500); C.rotate(n); C.translate(0, 15.500); put(CREST, '#ef3f6b'); put(CHISEL, BEAK); put(SKULL, COAT, 2.200, -20.600); if (pass === 2) { spot(5, -19.600, 2.900, 3.200, CREAM); eye(4.700, -20.800, 1.800); } C.restore(); },
    () => { B.up ? flap(-3, -11.500, WING) : put(REST, WING, -4, -13.500, .2); },
    () => { if (pass === 2) { C.save(); C.clip(PECKER); C.fillStyle = '#8f4617'; C.fillRect(-9, -7.200, 18, 2.900); C.restore(); C.fillStyle = '#ffd23f'; C.fillRect(1.600, -7.400, 2.600, 3.300); }
      const a = Math.sin(B.t * (B.busy ? 9 : 1.600)) * (B.busy ? .16 : .05); C.save(); C.translate(6.400, -6.500); C.rotate(a - .1); rod(0, 0, 0, 4.600, 1.300, '#e0b27a'); put(HAMMER, '#a9b4cf', 0, -.4); C.restore(); },
  ];
  const chips = c => { const k = peck(); if (k < .55) return; c.fillStyle = GOLD; c.strokeStyle = '#fff'; c.lineWidth = 1.200; for (let i = 0; i < 3; i++) { const a = -.9 + i * .95, r = 3 + (B.t * 7 + i) % 1 * 5; star(c, 19 + Math.cos(a) * r, -10.500 + Math.sin(a) * r, 2.600, .4); c.stroke(); c.fill(); } };

  // A kingfisher carrying a two-way trail sign, with a gold crest.
  const GUIDE_BODY=P('M-8 -19 C-11 -8 -6 -3 0 -3 C8 -3 10 -15 7 -20 Z');
  const GUIDE_CREST=P('M-7 -21 L-14 -27 Q-6 -26 -2 -24 L-9 -30 Q0 -29 4 -24 Z');
  const GUIDE_BILL=P('M6 -21 L18 -18 L6 -16 Z');
  const GUIDE_TAIL=P('M-4 -5 L-16 -4 L-7 -12 Z');
  const POINTER=P('M-8 -3 H5 L9 0 L5 3 H-8 Z');
  const roadguide=[
    ()=>{feet(-3,2,-4);put(GUIDE_TAIL,WING);if(B.up)flap(0,-14,WING);put(GUIDE_BODY,COAT);
      if(pass===2)spot(2,-10,5,6,CREAM);},
    ()=>{C.save();C.translate(0,-19);C.rotate(Math.sin(B.t*(B.busy?4:1.5))*(B.busy?.22:.06));
      put(GUIDE_CREST,'#ffb833',0,19);put(GUIDE_BILL,BEAK,0,19);put(ovalHead,COAT);
      if(pass===2){spot(3,1,4.3,4.4,CREAM);eye(3.6,.5,2.3);spot(-5,1,1.4,1.1,'#70ede0');}C.restore();},
    ()=>{if(B.up)flap(-4,-11,WING);else put(REST,WING,-6,-13,.5);
      rod(10,-13,10,-2,2,INK);put(POINTER,'#ffbf3e',10,-11,-.13);put(POINTER,'#fff6d7',10,-5,Math.PI+.13);
      if(pass===2){rod(6,-11,13,-12,1.4,INK);rod(7,-5,13,-4,1.4,INK);}}
  ];
  const ovalHead=oval(8.7,7.5);


  const FLOCK = { watchman, marshal, courier, surveyor, scout, roadguide };
  const drawGuide=LoveDrive.draw.guidePainter(GUIDES,B,[...GUIDES.map(g=>c=>figure(c,FLOCK[g.id])),glow,chips]);
  /* ── signs at the roadside ─────────────────────────────────────────────── */
  const PLATE = card(-17, -40, 34, 15, 3.500), LEAF = card(0, -4.600, 13.600, 9.200, 1.800);
  const bubble=disc(8),ASK=disc(8);
  const drawJam=LoveDrive.draw.jam;
  const SIGN = disc(11), CAR = P('M-6.500 5 L-6.500 0 Q-6.500 -1.500 -5.400 -2 L-4 -5.600 Q-3.600 -6.600 -2.500 -6.600 L2.500 -6.600 Q3.600 -6.600 4 -5.600 L5.400 -2 Q6.500 -1.500 6.500 0 L6.500 5Z'), PANE = P('M-3.700 -2.400 L-2.700 -5.200 L2.700 -5.200 L3.700 -2.400Z');
  const drawUpgrade=LoveDrive.draw.upgrade;
  const STAR = (() => { const p = new Path2D(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 6.400 : 11.500; p.lineTo(Math.cos(a) * r, Math.sin(a) * r); } p.closePath(); return p; })();
  const {signOneWay,signQuestion,jamBadge,upgradeBadge}=LoveDrive.draw.badgePainter([PLATE,LEAF,bubble,ASK,SIGN,CAR,PANE,STAR]);
  const drawDial=LoveDrive.draw.dial, speedLines=LoveDrive.draw.wind;
  /* ── the same, for the index: 88 by 88 ─────────────────────────────────── */
  let bend = null;
  const street = c => { bend ||= new Road(rounded([[-6, 66], [36, 66], [54, 30], [96, 30]], 26)); c.lineCap = c.lineJoin = 'round'; bend.trace(c); c.strokeStyle = '#8794ba'; c.lineWidth = 25; c.stroke(); bend.trace(c); c.strokeStyle = '#fff'; c.lineWidth = 20; c.stroke(); return bend; };
  const pose = { roadguide: [39, 74, 2.05, 1.1], watchman: [38, 73, 2.150, 1.250], marshal: [44, 74, 2.050, .55], courier: [45, 69, 2.150, 1.100], surveyor: [35, 74, 1.950, 1.200], scout: [41, 74, 2.150, 1.300] };
  const SIGNS = [
    ...GUIDES.map(g => ({ ...g, draw: c => drawGuide(c, g.id, ...pose[g.id], { busy: true }) })),
    { id: 'oneway', name: 'No way back', meaning: 'Publishing, deleting or spending. The agent waits here for your yes.', draw: c => signOneWay(c, 39, 73, 1.220, .5, { held: true }) },
    { id: 'signpost', name: 'Open question', meaning: 'Each arm is a possible answer. The one you choose turns green.', draw: c => signQuestion(c, 44, 78, 1.550, 0, { options: 3 }) },
    { id: 'jam', name: 'Jam', meaning: 'An agent stands still for a question that need not stop it.', draw: c => { drawJam(c, street(c), .1, .74, 1, .5, 15); jamBadge(c, 53, 32, 1.450, .37); } },
    { id: 'upgrade', name: 'Improved road', meaning: 'This road was made better after it was reached. The gold stays.', draw: c => { const r = street(c); r.trace(c); c.strokeStyle = REACHED; c.lineWidth = 15; c.stroke(); drawUpgrade(c, r, 0, 1, 1, .9, 20); upgradeBadge(c, 45, 48, 1.500, .1, 1); } },
    { id: 'speed', name: 'Speed', meaning: 'How fast an agent works, and its gear: P is parked, 4 is full speed.', draw: c => drawDial(c, 44, 44, 36, 0, { speed: .72, gear: 'high' }) },
    { id: 'streaks', name: 'Going fast', meaning: 'Lines behind an agent that gets a lot done right now.', draw: c => { speedLines(c, 62, 46, 1.150, .3, 0, 1); DRIVERS.genie(c, { x: 60, y: 73, angle: 0, scale: 1.250, tier: 2, seed: 1, moving: .6 }, .3, Streets.look); } },
  ];

  return { drawGuide, signOneWay, signQuestion, drawJam, jamBadge, drawUpgrade, upgradeBadge, drawDial, speedLines, SIGNS };
})();
