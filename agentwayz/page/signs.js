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

// A client-side guide for private reviewed drives. It never represents a server worker.
if (globalThis.LIVE) GUIDES.push({id:'rainbowguide',name:'Rainbow Guide',
  meaning:'Tracks the remaining A checks. Select it to review the next eligible check, current holds and the last continuation request.'});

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


  // Rainbow Guide wears a compass, a golden crown and a fan of six RW_feathers.
  // Use the same silhouette passes, teal coat, orange feet and motion as the flock.
  const RW_SAIL=P('M-8 -6 Q-17 -9 -19 -20 Q-11 -21 -5 -12Z');
  const RW_RUFF=P('M-8 -17 C-14 -7 -6 -2 1 -2 C10 -2 11 -9 8 -18Z');
  const RW_CROWN=P('M-7 -23 Q-14 -28 -12 -31 Q-8 -31 -4 -28 Q-6 -33 -4 -34 Q-1 -34 1 -29 Q4 -34 7 -31 L5 -24Z');
  const RW_GOLD_BILL=P('M7 -22 Q15 -24 18 -18 L9 -16 L6 -18Z');
  const RW_SWEEP=P('M-4 -15 Q-12 -18 -13 -7 Q-12 -4 -8 -5 Q-3 -7 -4 -15Z');
  const RW_scarf=P('M-7 -16 Q0 -12 8 -16 L8 -13 Q1 -8 -6 -12Z');
  const RW_disk=disc(5.45),RW_face=oval(9.2,8.1);
  const RW_feathers=['#ef4754','#ff9835','#ffda4b','#29c77f','#349cf9','#9364ec'];
  const rainbowguide=[
    ()=>{feet(-3.4,3,-4);put(RW_SAIL,WING);
      if(pass===2)for(let i=0;i<6;i++)rod(-7,-9,-12-i*.98,-19+i*2.05,2.15,RW_feathers[i]);
      put(RW_RUFF,COAT);if(pass===2)spot(1,-8,6.7,5.6,CREAM);},
    ()=>{put(RW_CROWN,'#ffb733');
      if(pass===2){rod(-10.4,-29,-5,-25,2.2,'#f05b57');rod(-3.7,-32,-2,-27,2.2,'#ffef71');rod(5,-30,2,-26,2.2,'#8b71fe');}
      put(RW_GOLD_BILL,BEAK);if(pass===2)rod(11,-19,16,-18,.85,INK);
      put(RW_face,COAT,1,-21);
      if(pass===2){spot(3.3,-20.7,5.7,5.4,CREAM);eye(4.5,-21.1,2.65);spot(-4,-20.4,1.15,.95,'#80f3dc');}
      put(RW_scarf,'#de5348');
      if(pass===2)for(let i=0;i<6;i++){const a=i-2.5;rod(a*2.2-1,-12.8-a*a*.3,a*2.2+1,-12.8-a*a*.3,2.1,RW_feathers[i]);}},
    ()=>{if(B.up)flap(-5,-13,WING);else put(RW_SWEEP,WING);
      put(RW_disk,'#ffbc36',8,-7.3);
      if(pass===2){
        spot(8,-7.3,4.12,4.12,PAPER);
        C.save();C.translate(8,-7.3);C.rotate(.55+Math.sin(B.t*1.4)*.08);
        for(const color of [RED,INK]){
          C.fillStyle=color;C.beginPath();C.moveTo(0,-3.9);C.lineTo(1.55,0);C.lineTo(-1.55,0);C.closePath();C.fill();C.rotate(Math.PI);
        }
        C.restore();
      }}
  ];
  const FLOCK = { watchman, marshal, courier, surveyor, scout, roadguide, rainbowguide };
  function drawGuide(c, id, x, y, s, t, { busy = false, flying = false, angle = 0 } = {}) {
    const n = GUIDES.findIndex(g => g.id === id), bird = FLOCK[id]; if (!bird) return;
    B.t = t + n * 1.700; B.busy = !!busy; B.up = !!flying; B.blink = !busy && Math.sin(B.t * 1.500) > .985; B.beat = Math.sin(B.t * (flying ? 17 : 13));
    const lift = flying ? 12 + Math.sin(B.t * 4) * 1.200 : busy && id === 'courier' ? 3 + B.beat * .7 : 0;
    c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = 'rgba(16,20,52,.2)'; c.beginPath(); c.ellipse(0, .6, 9.500 - lift * .3, 2.600 - lift * .08, 0, 0, 7); c.fill();
    if (Math.cos(angle) < -.2) c.scale(-1, 1);
    c.translate(0, -lift); if (flying) { c.translate(0, -12); c.rotate(id === 'courier' ? .1 : .16); c.translate(0, 12); } else { const breath = 1 + Math.sin(B.t * 2.200) * .012; c.scale(2 - breath, breath); }
    if (id === 'watchman') glow(c); figure(c, bird); if (id === 'scout') chips(c); c.restore();
  }

  /* ── signs at the roadside ─────────────────────────────────────────────── */
  const PLATE = card(-17, -40, 34, 15, 3.500), LEAF = card(0, -4.600, 13.600, 9.200, 1.800);
  const letter = (text, x, y, size, color) => { C.font = `700 ${size}px ${FACE}`; C.textAlign = 'center'; C.textBaseline = 'middle'; C.direction = 'ltr'; C.fillStyle = color; C.fillText(text, x, y + size * .06); };
  const W = { t: 0, held: false, n: 2, picked: -1, fold: 1 };
  const gate = [
    () => { rod(-15.500, -1.500, -15.500, -30, 3.200, '#7683ad'); rod(15.500, -1.500, 15.500, -30, 3.200, '#7683ad'); put(PLATE, '#2456c9'); if (pass < 2) return;
      const go = W.held ? 0 : (W.t * .7 % 1) * 2.400 - .8; C.strokeStyle = '#fff'; C.lineWidth = 3.200; C.beginPath(); C.moveTo(-11, -36.500); C.lineTo(-11, -28.500); C.moveTo(-6 + go, -32.500); C.lineTo(9 + go, -32.500); C.moveTo(4.500 + go, -36.500); C.lineTo(9 + go, -32.500); C.lineTo(4.500 + go, -28.500); C.stroke(); },
    () => { for (const side of [-1, 1]) { C.save(); C.translate(side * 14, -13); C.scale(-side * (W.held ? 1 : .26), 1); if (!W.held) C.transform(1, .3, 0, 1, 0, 0); put(LEAF, '#fff'); if (pass === 2) { C.clip(LEAF); C.fillStyle = RED; for (const i of [0, 1]) { C.beginPath(); C.moveTo(i * 7.200 - 1, 5); C.lineTo(i * 7.200 + 3, -5); C.lineTo(i * 7.200 + 6.800, -5); C.lineTo(i * 7.200 + 2.800, 5); C.fill(); } } C.restore(); } },
  ];
  const bubble = disc(8), yes = [() => put(bubble, '#fff')];
  function signOneWay(c, x, y, s, t, { held = false } = {}) {
    W.t = t; W.held = !!held; c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = 'rgba(16,20,52,.2)'; c.beginPath(); c.ellipse(0, 0, 19, 3, 0, 0, 7); c.fill(); figure(c, gate);
    if (held) { const k = .5 + .5 * Math.sin(t * 3); c.translate(19, -43 - k * 1.500); figure(c, yes); c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(-3.800, .4); c.lineTo(-1, 3.200); c.lineTo(4, -3); c.strokeStyle = REACHED; c.lineWidth = 4.400; c.stroke(); c.strokeStyle = '#fff'; c.globalAlpha = 1 - k * .5; c.lineWidth = 1.900; c.stroke(); }
    c.restore();
  }

  const ASK = disc(8);
  const place = i => [i % 2 ? -1 : 1, (W.n > 3 ? -25 : -24) + i * (W.n > 3 ? 5.800 : 6.600)];
  const arm = (i, fill) => {
    const [side, y] = place(i), gone = W.picked >= 0 && W.picked !== i ? W.fold : 0, sway = W.picked < 0 ? Math.sin(W.t * 1.800 + i * 1.900) * .06 : 0, long = mix(18.500, 6.500, gone), h = mix(4.200, 2.700, gone);
    C.save(); C.translate(0, y); C.scale(side, 1); C.rotate(sway); C.beginPath(); C.moveTo(0, -h); C.lineTo(long - h, -h); C.lineTo(long, 0); C.lineTo(long - h, h); C.lineTo(0, h); C.closePath(); if (pass === 2) { C.fillStyle = fill; C.fill(); } else C.stroke(); C.restore();
    if (pass < 2 || gone > .3) return;
    if (W.picked === i) { C.strokeStyle = '#fff'; C.lineWidth = 2.200; C.beginPath(); C.moveTo(side * 8.500 - 3, y); C.lineTo(side * 8.500 - .8, y + 2.300); C.lineTo(side * 8.500 + 3.400, y - 2.400); C.stroke(); } else letter('ABCD'[i], side * 8.500, y, 7.400, INK);
  };
  const post = [
    () => { for (let i = 0; i < W.n; i++) if (W.picked >= 0 && W.picked !== i) arm(i, '#c3cadf'); },
    () => { rod(0, -1.500, 0, -30, 3, '#a8703a'); },
    () => { for (let i = 0; i < W.n; i++) if (W.picked < 0) arm(i, '#ffe9b8'); else if (W.picked === i) arm(i, REACHED); },
    () => { const b = W.picked < 0 ? Math.sin(W.t * 2.600) * .8 : 0; put(ASK, W.picked < 0 ? '#7a3ff0' : '#8b96bd', 0, -36 + b); if (pass === 2) letter('?', 0, -36 + b, 12.500, '#fff'); },
  ];
  /* answered: which arm (0 is the first), or true when it does not matter; since: seconds after the answer, for the arms to fold */
  function signQuestion(c, x, y, s, t, { answered = false, options = 2, since = 9 } = {}) {
    W.t = t; W.n = clamp(Array.isArray(options) ? options.length : +options || 2, 2, 4); W.picked = answered === false || answered == null ? -1 : answered === true ? 0 : clamp(+answered || 0, 0, W.n - 1); W.fold = ease(since / .7);
    c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = 'rgba(16,20,52,.2)'; c.beginPath(); c.ellipse(0, 0, 8, 2.600, 0, 0, 7); c.fill(); figure(c, post); c.restore();
  }

  /* ── on the road ───────────────────────────────────────────────────────── */
  const HEAT = Array.from({ length: 13 }, (_, i) => { const u = i / 12, a = [255, 184, 40], m = [240, 140, 0], b = [229, 60, 60], p = u < .4 ? [a, m, u / .4] : [m, b, (u - .4) / .6]; return `rgb(${[0, 1, 2].map(k => Math.round(mix(p[0][k], p[1][k], p[2]))).join(',')})`; });

  /* the agent stands at `to`; the tail of the jam is at `from` */
  function drawJam(c, road, from, to, s, t, width = 14 * s) {
    if (to <= from) return; const long = (to - from) * road.length, n = Math.min(HEAT.length, Math.max(3, Math.round(long / 10))), beat = .5 + .5 * Math.sin(t * 2.600);
    c.save(); c.lineJoin = 'round'; c.lineCap = 'round'; road.trace(c, from, to); c.strokeStyle = AMBER; c.globalAlpha = .2 + beat * .1; c.lineWidth = width * 2.100; c.stroke(); c.strokeStyle = RED; c.lineWidth = width * 2; c.globalAlpha = .09 + beat * .05; for (const k of [.35, .55, .75, .9]) { road.trace(c, mix(from, to, k), to); c.stroke(); } c.globalAlpha = 1; road.trace(c, mix(from, to, .97), to); c.lineWidth = width; c.strokeStyle = HEAT[HEAT.length - 1]; c.stroke();
    for (let i = 0; i < n; i++) { road.trace(c, mix(from, to, i / n), mix(from, to, Math.min(1, (i + 1) / n))); c.strokeStyle = HEAT[Math.round(i / (n - 1) * (HEAT.length - 1))]; c.lineWidth = width; c.lineCap = i ? 'butt' : 'round'; c.stroke(); if (!i) c.lineCap = 'butt'; }
    c.lineCap = 'round'; const step = 21 * s, w = width * .27, r = Math.max(1.400, width * .15);
    for (let d = step * .6; d < long; d += step) {
      const p = road.point(to - d / road.length), on = Math.pow(Math.max(0, Math.sin(t * 4.200 - d / step * .95)), 2), nx = -Math.sin(p.angle) * w, ny = Math.cos(p.angle) * w;
      for (const side of [-1, 1]) { const x = p.x + nx * side, y = p.y + ny * side; c.fillStyle = 'rgba(125,16,32,.55)'; c.beginPath(); c.arc(x, y, r * 1.200, 0, 7); c.fill(); if (on > .04) { c.globalAlpha = on * .45; c.fillStyle = '#ff2d2d'; c.beginPath(); c.arc(x, y, r * 3, 0, 7); c.fill(); c.globalAlpha = on; c.fillStyle = '#fff0e0'; c.beginPath(); c.arc(x, y, r * 1.250, 0, 7); c.fill(); c.globalAlpha = 1; } }
    }
    c.restore();
  }

  const SIGN = disc(11), CAR = P('M-6.500 5 L-6.500 0 Q-6.500 -1.500 -5.400 -2 L-4 -5.600 Q-3.600 -6.600 -2.500 -6.600 L2.500 -6.600 Q3.600 -6.600 4 -5.600 L5.400 -2 Q6.500 -1.500 6.500 0 L6.500 5Z'), PANE = P('M-3.700 -2.400 L-2.700 -5.200 L2.700 -5.200 L3.700 -2.400Z');
  const badge = [() => put(SIGN, AMBER)];
  function jamBadge(c, x, y, s, t) {
    c.save(); c.translate(x, y); c.scale(s, s); figure(c, badge); const on = Math.pow(Math.max(0, Math.sin(t * 4.200)), 2);
    c.fillStyle = INK; c.fillRect(-5.400, 4, 2.600, 3); c.fillRect(2.800, 4, 2.600, 3); c.fillStyle = '#fff'; c.fill(CAR); c.fillStyle = INK; c.fill(PANE);
    for (const q of [-4, 4]) { c.fillStyle = '#ff2d2d'; c.globalAlpha = on * .4; c.beginPath(); c.arc(q, 1.600, 4, 0, 7); c.fill(); c.globalAlpha = 1; c.fillStyle = on > .5 ? '#ff2d2d' : '#b3202b'; c.beginPath(); c.arc(q, 1.600, 1.900, 0, 7); c.fill(); } c.restore();
  }

  /* a line beside the road, `off` to its side */
  function edge(c, road, from, to, off) {
    const a = road.point(from), b = road.point(to), s = from * road.length, e = to * road.length, q = road.p; c.beginPath(); c.moveTo(a.x - Math.sin(a.angle) * off, a.y + Math.cos(a.angle) * off);
    for (let i = 1; i < q.length - 1; i++) if (road.at[i] > s && road.at[i] < e) { const dx = q[i + 1][0] - q[i - 1][0], dy = q[i + 1][1] - q[i - 1][1], d = Math.hypot(dx, dy) || 1; c.lineTo(q[i][0] - dy / d * off, q[i][1] + dx / d * off); }
    c.lineTo(b.x - Math.sin(b.angle) * off, b.y + Math.cos(b.angle) * off);
  }
  function drawUpgrade(c, road, from, to, s, t, width = 18) {
    if (to <= from) return; const L = road.length, long = (to - from) * L, off = width / 2 + 1.200 * s, reach = Math.min(long * .5, 46 * s), run = (t * 34 * s) % (long + reach * 2) - reach;
    c.save(); c.lineCap = c.lineJoin = 'round';
    for (const side of [-off, off]) { edge(c, road, from, to, side); c.strokeStyle = '#8a5a00'; c.lineWidth = 4.600 * s; c.stroke(); c.strokeStyle = GOLD; c.lineWidth = 3 * s; c.stroke(); }
    for (const [k, color] of [[1, '#ffd24a'], [.55, '#fff6cf']]) { const a = clamp(from + (run - reach * k / 2) / L, from, to), b = clamp(from + (run + reach * k / 2) / L, from, to); if (b > a) for (const side of [-off, off]) { edge(c, road, a, b, side); c.strokeStyle = color; c.lineWidth = 2.600 * s; c.stroke(); } }
    if (run > 0 && run < long) { const p = road.point(from + run / L), g = Math.sin(run / long * Math.PI); if (g > .25) for (const side of [-off, off]) { star(c, p.x - Math.sin(p.angle) * side, p.y + Math.cos(p.angle) * side, 9 * s * g, .3); c.strokeStyle = '#8a5a00'; c.lineWidth = 1.600 * s; c.stroke(); c.fillStyle = '#fff6cf'; c.fill(); } }
    c.restore();
  }

  const STAR = (() => { const p = new Path2D(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 6.400 : 11.500; p.lineTo(Math.cos(a) * r, Math.sin(a) * r); } p.closePath(); return p; })(), medal = [() => put(STAR, '#f5b90f')];
  function upgradeBadge(c, x, y, s, t, n = 1) {
    c.save(); c.translate(x, y); c.scale(s, s); c.rotate(Math.sin(t * 1.300) * .07); figure(c, medal); c.save(); c.clip(STAR); const u = (t * .32 % 1) * 60 - 20; c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.moveTo(u, -14); c.lineTo(u + 5, -14); c.lineTo(u - 6, 14); c.lineTo(u - 11, 14); c.fill(); c.restore();
    if (n > 1) letter(n > 9 ? '9+' : String(n), 0, 1, n > 9 ? 8 : 11, INK); else { c.strokeStyle = INK; c.lineWidth = 2.200; c.lineCap = c.lineJoin = 'round'; c.beginPath(); for (const q of [-.6, 3.600]) { c.moveTo(-3.200, q + 1.200); c.lineTo(0, q - 2); c.lineTo(3.200, q + 1.200); } c.stroke(); } c.restore();
  }

  /* ── speed ─────────────────────────────────────────────────────────────── */
  const A0 = Math.PI * .75, SWEEP = Math.PI * 1.500;
  function drawDial(c, x, y, r, t, { speed = 0, gear = 'normal', dark = false } = {}) {
    const g = GEARS_LOOK[gear] || GEARS_LOOK.normal, v = clamp(speed), a = A0 + SWEEP * clamp(v + (v > .01 ? (Math.sin(t * 23) * .6 + Math.sin(t * 37 + 1)) * (.004 + v * .011) : 0), 0, 1);
    c.save(); c.translate(x, y); c.lineCap = 'round'; c.fillStyle = dark ? '#262350' : '#fff'; c.strokeStyle = dark ? '#8f95d6' : INK; c.lineWidth = r * .1; c.beginPath(); c.arc(0, 0, r * .95, 0, 7); c.fill(); c.stroke();
    c.lineWidth = r * .17; c.strokeStyle = dark ? '#454182' : '#dbe1f0'; c.beginPath(); c.arc(0, 0, r * .71, A0, A0 + SWEEP); c.stroke(); if (v > .01) { c.strokeStyle = g.color; c.beginPath(); c.arc(0, 0, r * .71, A0, A0 + SWEEP * v); c.stroke(); }
    c.rotate(a); c.fillStyle = dark ? '#fff' : INK; c.beginPath(); c.moveTo(r * .34, -r * .15); c.lineTo(r * .87, 0); c.lineTo(r * .34, r * .15); c.closePath(); c.fill(); c.rotate(-a);
    c.fillStyle = g.color; c.beginPath(); c.arc(0, 0, r * .47, 0, 7); c.fill(); C = c; letter(g.letter, 0, 0, r * .7, '#fff'); c.restore();
  }

  /* x, y is the middle of the traveller; angle is where it is going */
  function speedLines(c, x, y, s, t, angle, speed) {
    const v = clamp((speed - .3) / .7); if (v <= 0) return; const n = 3 + Math.round(v * 3);
    c.save(); c.translate(x, y); c.rotate(angle); c.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const u = (t * (1.500 + v * 1.600) + i * .381) % 1, across = ((i * 2 + 1) / n - 1) * 13 * s, back = -(13 + u * 15 * (.5 + v)) * s, long = (9 + v * 20) * (.65 + (i * 7 % 5) * .13) * s;
      c.globalAlpha = Math.sin(u * Math.PI) * (.55 + v * .45); c.beginPath(); c.moveTo(back, across); c.lineTo(back - long, across); c.strokeStyle = '#fff'; c.lineWidth = 4.600 * s; c.stroke(); c.strokeStyle = '#3d7bff'; c.lineWidth = 2.200 * s; c.stroke();
    }
    c.restore();
  }

  /* ── the same, for the index: 88 by 88 ─────────────────────────────────── */
  let bend = null;
  const street = c => { bend ||= new Road(rounded([[-6, 66], [36, 66], [54, 30], [96, 30]], 26)); c.lineCap = c.lineJoin = 'round'; bend.trace(c); c.strokeStyle = '#8794ba'; c.lineWidth = 25; c.stroke(); bend.trace(c); c.strokeStyle = '#fff'; c.lineWidth = 20; c.stroke(); return bend; };
  const pose = { rainbowguide: [42, 74, 1.87, 1.1], roadguide: [39, 74, 2.05, 1.1], watchman: [38, 73, 2.150, 1.250], marshal: [44, 74, 2.050, .55], courier: [45, 69, 2.150, 1.100], surveyor: [35, 74, 1.950, 1.200], scout: [41, 74, 2.150, 1.300] };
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
