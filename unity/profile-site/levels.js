/* Levels: a waypoint can open into a map of its own ({"op":"change","id":"…","opens":"MAP"}). From far one sees the idea, and how much of its inside is reached; going closer goes in, going far away goes out again. */
'use strict';
const levels = { up: [], busy: false, last: 0 };
const NEARER = 2.6, FARTHER = .7;                                                  // how much closer, or further away, than the whole map before it goes in or out by itself
try { levels.up = JSON.parse(sessionStorage.getItem('levels') || '[]'); } catch {}

/* the map inside a waypoint: how much of it is reached, or null */
function within(p, boards = app.boards, t = 1e12) {
  const s = p?.opens && boards.get(p.opens); if (!s || !s.graph) return null; const now = Math.min(t, s.now?.() ?? t), all = [...s.graph(now).places.keys()], reached = all.filter(id => s.place(id, now + 5).state === 'arrived').length;
  return { id: p.opens, title: s.graph(now).title || p.opens, all: all.length, reached, driving: all.filter(id => s.place(id, now + 5).state === 'driving').length };
}
const upper = () => { const last = levels.up.at(-1); return last && last.to === app.board && app.boards.has(last.from) ? last : null; };

async function dive(to, into, then) {
  if (levels.busy || !app.boards.has(to)) return; levels.busy = true; const maps = [canvas, over], calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = (from, till) => calm ? null : Promise.all(maps.map(c => c.animate([from, till], { duration: 230, easing: 'cubic-bezier(.3,0,.2,1)', fill: 'forwards' }).finished.catch(() => {})));
  await play({ transform: 'scale(1)', opacity: 1 }, { transform: `scale(${into ? 1.5 : .7})`, opacity: 0 });
  then(); show(to); const c = app.cams; c.clear(); sessionStorage.setItem('levels', JSON.stringify(levels.up)); levels.last = performance.now();
  await play({ transform: `scale(${into ? .7 : 1.4})`, opacity: 0 }, { transform: 'scale(1)', opacity: 1 }); for (const m of maps) for (const a of m.getAnimations()) a.cancel(); levels.busy = false;
}
const goIn = id => { const p = app.last?.g.places.get(id), from = app.board; if (within(p)) dive(p.opens, true, () => { pick(''); levels.up.push({ from, id, to: p.opens }); }); };
const goOut = () => { const u = upper(); if (u) dive(u.from, false, () => { pick(''); levels.up.pop(); app.goto = ''; }); };

/* one part of the card of a waypoint (cards.js) */
const levelPart = p => { const i = within(p); return i && ['into', [p.id, i.reached, i.all, i.driving], () => [el('button', { type: 'button', className: 'into', textContent: `Go inside: ${i.reached} of ${i.all} reached`, onclick: () => goIn(p.id) })]]; };

/* once for every picture */
function drawLevels(S, c) {
  if (!S.story.board) return; const sign = $('#sign'), u = upper(); let back = $('#up');
  if (!!back !== !!u) { back?.remove(); if (u) { back = el('button', { id: 'up', type: 'button', onclick: goOut }); sign.prepend(back); } }
  if (u) { const t = `‹ ${app.boards.get(u.from).graph(1e12).title || u.from}`; if (back.textContent !== t) back.textContent = t; }
  const list = S.places.filter(p => p.opens && app.boards.has(p.opens)); if (list.length) { S.enter(c);
    for (const p of list) { const at = S.at(p.id); if (!at) continue; const i = within(p), k = clamp(.9 / S.cam.k, .8, 2.2), r = 21 * k, a = -Math.PI / 2, part = i.all ? i.reached / i.all : 0; c.save(); c.translate(at.x, at.y);
      for (const [dx, al] of [[7, .35], [3.5, .6]]) { c.globalAlpha = al; c.lineWidth = 2 * k; c.strokeStyle = '#5b6aa0'; c.beginPath(); c.arc(dx * k, -dx * k, r, a - .5, a + 2.1); c.stroke(); }            // a small pile: there is more behind it
      c.globalAlpha = 1; c.lineCap = 'round'; c.lineWidth = 6.5 * k; c.strokeStyle = '#fff'; c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); c.lineWidth = 3.6 * k; c.strokeStyle = '#c3cce0'; c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke();
      if (part) { c.strokeStyle = '#16a34a'; c.beginPath(); c.arc(0, 0, r, a, a + part * Math.PI * 2); c.stroke(); } c.restore(); }
    S.leave(c); }
  if (!S.cam.free || globalThis.geography?.active() || levels.busy || performance.now() - levels.last < 900) return;
  const whole = levels.whole?.w === S.w && levels.whole.b === app.board ? levels.whole.k : null; if (!whole) return;
  if (S.cam.k > whole * NEARER) { const mid = levels.at || [S.view.x + S.view.w / 2, S.view.y + S.view.h / 2], near = list.map(q => { const at = S.at(q.id), [x, y] = S.cam.screen(at.x, at.y, S.view); return [Math.hypot(x - mid[0], y - mid[1]), q.id]; }).sort((x, y) => x[0] - y[0])[0]; if (near && near[0] < 130) goIn(near[1]); }
  else if (u && S.cam.k < whole * FARTHER) goOut();
}
/* how large the whole map is on this screen */
function levelsWhole(S) { if (!S.cam.free) levels.whole = { w: S.w, b: app.board, k: S.fit || S.cam.k }; }
function levelsNow(S, c) { if (S.story.board) { levelsWhole(S); drawLevels(S, c); } }
if (typeof canvas !== 'undefined' && canvas.addEventListener) canvas.addEventListener('wheel', e => { levels.at = [e.clientX, e.clientY]; }, { passive: true });      // closer means closer to where the mouse is
if (typeof canvas !== 'undefined' && canvas.addEventListener) canvas.addEventListener('dblclick', e => { const id = typeof under === 'function' ? under(e.clientX, e.clientY) : ''; if (id && within(app.last?.g.places.get(id))) goIn(id); });
