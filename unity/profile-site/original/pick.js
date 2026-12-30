/* Choosing stops on the map, and doing something with them: launching agents, waking who has them, letting them be.
   Shift or Cmd and a click chooses at any time. With "Choose stops" on, plain clicks and taps do, and dragging draws a box. */
'use strict';

const picks = { lying: {}, on: false, list: [], box: null, down: null, touch: new Map(), froze: [], fit: null, rows: [], says: '', sheet: null };
const PICKED = '#c2189b', UNTOUCHED = 600;
const board_ = () => app.example === 'live' && app.story?.board && !app.story.routes ? app.story : null;
const many = (n, one = 'waypoint') => `${n} ${one}${n === 1 ? '' : one === 'waypoint' ? 'z' : 's'}`;

/* ── how the stops stand, from the map's own events ─────────────────────── */

function standing(s) {
  if (picks.read?.s === s && picks.read.n === s.last) return picks.read.m; const m = new Map(), of = id => m.get(id) || m.set(id, { state: 'open', at: 0, rest: false, who: '', on: [] }).get(id);
  for (const { o, t, by } of s.events) {
    if (!o.id) continue; const p = of(o.id); p.at = t; if (o.rest != null) p.rest = o.rest; if (o.who) p.who = o.who;
    const to = { drive: 'driving', step: 'driving', wait: 'waiting', arrive: 'arrived', block: 'blocked', back: 'open' }[o.op]; if (to) { Object.assign(p, { state: to, who: o.who || by, on: o.on || [] }); if (to === 'driving') p.rest = false; }
  }
  picks.read = { s, n: s.last, m }; return m;
}
function groups(s) {                                                  // what lies around is decided by the server when it says so (push.py); until then by the time alone
  const m = standing(s), g = s.graph(1e12), now = Date.now() / 1000, told = picks.lying[s.id], of = id => m.get(id) || { state: 'open', at: 0 }, waits = [], quiet = [];
  for (const p of g.places.values()) {
    const q = of(p.id), sign = s.signs(p.id, 1e12); if (sign.no || p.oneway && !sign.yes) continue; if (['you', 'user'].includes(q.who || p.who) || q.state === 'arrived') continue;       // the person's own waypointz are nobody else's work
    if (told?.some(r => r.ids.includes(p.id))) quiet.push(p.id); if (!['open', 'waiting'].includes(q.state)) continue; if (q.state === 'waiting' || p.needs.some(d => of(d).state !== 'arrived' && !s.signs(d, 1e12).no)) waits.push(p.id); if (!told && !q.rest && now - q.at > UNTOUCHED) quiet.push(p.id);
  }
  return { waits, quiet };
}

/* ── choosing ───────────────────────────────────────────────────────────── */

function hold() { const cam = app.last?.cam; if (cam && !cam.free) { cam.free = true; picks.froze.push(app.world.id); } app.goto = ''; }      // the map stands still while one aims
function letGo() { for (const id of picks.froze) if (app.cams.has(id)) app.cams.get(id).free = false; picks.froze = []; }
function toggle(id) { if (!id) return; const i = picks.list.indexOf(id); if (i < 0) picks.list.push(id); else picks.list.splice(i, 1); hold(); picks.says = ''; bar(); }
function chooseAll(ids) { for (const id of ids) if (!picks.list.includes(id)) picks.list.push(id); picks.says = ids.length ? '' : 'There are none.'; hold(); const at = ids.map(id => app.pos.get(id)).filter(Boolean); if (at.length) picks.fit = { until: app.now + 1.4, at }; bar(); }
function choosing(on) { picks.on = on; picks.says = ''; if (on) { pick(''); meet(''); openIndex(false); hold(); } else { picks.list = []; picks.box = picks.down = null; picks.touch.clear(); letGo(); } canvas.classList.toggle('choosing', on); bar(); }

/* These run before the map's own handlers. The stop is taken where the pointer went down, so a hand that is still moving hits what it aimed at. */
const mineNow = e => board_() && able('stops') && (picks.on || e.shiftKey || e.metaKey) && !(e.pointerType === 'mouse' && e.button);
canvas.addEventListener('pointerdown', e => {
  if (!mineNow(e)) return; e.stopImmediatePropagation(); e.preventDefault(); canvas.setPointerCapture(e.pointerId); picks.touch.set(e.pointerId, [e.clientX, e.clientY]); hold();
  if (picks.touch.size > 1) { picks.box = null; picks.down = null; return; }
  const [wx, wy] = app.last.cam.world(e.clientX, e.clientY, app.last.view); picks.down = { id: under(e.clientX, e.clientY), x: e.clientX, y: e.clientY, wx, wy, pointer: e.pointerId };
}, true);
canvas.addEventListener('pointermove', e => {
  if (app.story?.routes) return;
  const was = picks.touch.get(e.pointerId);
  if (!was) { if (picks.on) { e.stopImmediatePropagation(); app.hover = under(e.clientX, e.clientY); } return; }
  e.stopImmediatePropagation(); const cam = app.last.cam, d = picks.down;
  if (picks.touch.size === 2) { const o = [...picks.touch].find(([id]) => id !== e.pointerId)[1], a = Math.hypot(was[0] - o[0], was[1] - o[1]), b = Math.hypot(e.clientX - o[0], e.clientY - o[1]); cam.x -= (e.clientX - was[0]) / 2 / cam.k; cam.y -= (e.clientY - was[1]) / 2 / cam.k; cam.zoom(b / Math.max(1, a), (e.clientX + o[0]) / 2, (e.clientY + o[1]) / 2, app.last.view); }
  else if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 9) { const [x, y] = cam.world(e.clientX, e.clientY, app.last.view); picks.box = { x0: d.wx, y0: d.wy, x1: x, y1: y }; }
  picks.touch.set(e.pointerId, [e.clientX, e.clientY]);
}, true);
for (const kind of ['pointerup', 'pointercancel']) canvas.addEventListener(kind, e => {
  if (app.story?.routes) return;
  if (!picks.touch.has(e.pointerId)) return; e.stopImmediatePropagation(); picks.touch.delete(e.pointerId); const d = picks.down, b = picks.box; picks.down = picks.box = null; if (!d || kind === 'pointercancel') return;
  if (b) { const got = inside(b); for (const id of got) if (!picks.list.includes(id)) picks.list.push(id); picks.says = got.length ? '' : 'No waypoint is in that box.'; return bar(); }
  toggle(d.id || under(e.clientX, e.clientY));
}, true);
const inside = b => { const S = app.last, [x0, x1] = [b.x0, b.x1].sort((p, q) => p - q), [y0, y1] = [b.y0, b.y1].sort((p, q) => p - q); return S.places.filter(p => { const a = S.at(p.id); return S.g.places.has(p.id) && a.x >= x0 && a.x <= x1 && a.y >= y0 && a.y <= y1; }).map(p => p.id); };
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').open && (picks.on || picks.list.length)) choosing(false); });

/* place -> its number, for the moment: a theme may draw it itself, and moves the name of a chosen stop a little out */
const chosenOf = s => new Map(s?.board && s === app.story ? picks.list.map((id, i) => [id, i + 1]) : []);

/* the rings, in every look; called by the page for each frame */
function stops(S) {
  if (picks.board !== S.story.id) { picks.board = S.story.id; picks.list = picks.list.filter(id => S.g.places.has(id)); bar(); }
  if (picks.fit) { if (app.now > picks.fit.until) picks.fit = null; else { const xs = picks.fit.at.map(a => a.x), ys = picks.fit.at.map(a => a.y), x = Math.min(...xs) - 150, y = Math.min(...ys) - 110; S.cam.toward({ x, y, w: Math.max(...xs) + 150 - x, h: Math.max(...ys) + 110 + 120 / S.cam.k - y }, S.view, .035); } }
  const gone = picks.list.filter(id => !S.g.places.has(id)); if (gone.length) { picks.list = picks.list.filter(id => S.g.places.has(id)); bar(); }
  const c = ctx, k = S.cam.k, aim = picks.box ? new Set(inside(picks.box)) : null; c.save(); c.lineJoin = 'round';
  const ring = (id, n) => {
    const a = S.at(id); if (!a) return; const [x, y] = S.cam.screen(a.x, a.y, S.view), room = roomAt(S, id), wide = room.rx > room.ry * 1.3, rx = Math.max(12, (wide ? room.rx : Math.max(room.rx, room.ry)) * k + 5), ry = wide ? Math.max(12, room.ry * k + 5) : rx;
    for (const [color, w] of [['#fff', 7.5], [PICKED, 4]]) { c.strokeStyle = color; c.lineWidth = w; if (!n) c.setLineDash([6, 5]); c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.stroke(); c.setLineDash([]); } if (!n) return;
    const r = n > 9 ? 12 : 11, bx = x + rx * .74, by = y - ry * .74; c.fillStyle = PICKED; c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.beginPath(); c.arc(bx, by, r, 0, 7); c.fill(); c.stroke(); say(c, String(n), bx, by + .5, { size: 13, weight: 700, color: '#fff' });
  };
  if (aim) for (const id of aim) if (!picks.list.includes(id)) ring(id, 0);
  if (!app.world.chosen) picks.list.forEach((id, i) => ring(id, i + 1));
  if (picks.box) { const [x0, y0] = S.cam.screen(picks.box.x0, picks.box.y0, S.view), [x1, y1] = S.cam.screen(picks.box.x1, picks.box.y1, S.view); c.fillStyle = 'rgba(194,24,155,.12)'; c.strokeStyle = PICKED; c.lineWidth = 2; c.beginPath(); c.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); c.fill(); c.stroke(); }
  c.restore();
}

/* ── the bar ────────────────────────────────────────────────────────────── */

const knob = (text, run, kind = '', off = false) => el('button', { type: 'button', className: kind, textContent: text, disabled: off, onclick: run });
function bar() {
  const box = $('#stops'), s = able('stops') ? board_() : null; box.hidden = !s; if (!s) return; const n = picks.list.length, on = picks.on || n, sent = picks.rows.filter(r => r.map === s.id), live = sent.filter(r => ['starting', 'open'].includes(r.state)).length, line = sent.filter(r => r.state === 'line').length;
  const g = on ? groups(s) : { waits: [], quiet: [] }, out = sent.length ? [knob(line ? `${many(live, 'agent')} out, ${line} in line` : `${many(sent.length, 'agent')} launched`, () => sheet('sent'))] : [];
  const key = JSON.stringify([on, picks.on, n, g.waits.length, g.quiet.length, picks.says, live, line, sent.length, picks.busy]); if (key === picks.key) return; picks.key = key; box.className = on ? 'on' : '';
  if (!on) return box.replaceChildren(knob('Choose waypointz', () => choosing(true), 'start'), ...out);
  const act = async (what, ids) => { picks.busy = true; bar(); try { picks.says = (await post('stops', { do: what, map: s.id, stops: ids })).told; if (what === 'rest') { picks.list = []; } } catch (why) { picks.says = why.message; } picks.busy = false; bar(); };
  box.replaceChildren(
    el('div', { className: 'line' }, el('b', { textContent: n ? `${many(n)} chosen` : 'Choose waypointz' }), ...(n ? [knob('Launch agents', () => sheet('plan'), 'main', picks.busy), knob('Wake who has them', () => act('wake', [...picks.list]), '', picks.busy), knob('Let them be', () => act('rest', [...picks.list]), '', picks.busy)] : [el('span', { textContent: matchMedia('(pointer: coarse)').matches ? 'Tap them, or draw a box around them.' : 'Click them, or drag a box around them.' })])),
    el('div', { className: 'line more' }, knob(`All that wait, ${g.waits.length}`, () => chooseAll(g.waits), '', !g.waits.length), Object.assign(knob(`All neglected, ${g.quiet.length}`, () => chooseAll(g.quiet), '', !g.quiet.length), { title: 'Nothing happened there for 10 minutes' }), ...(n && !picks.on ? [knob('Choose by plain clicks', () => { picks.on = true; canvas.classList.add('choosing'); bar(); })] : []), ...out, knob(n ? 'Clear' : 'Done', () => choosing(false), 'end')),
    ...(picks.says ? [el('p', { role: 'status', dir: 'auto', textContent: picks.says })] : []));
}
setInterval(bar, 1000);
function hearLaunch(rows) { picks.rows = rows; app.met = ''; app.news = performance.now(); bar(); if (picks.sheet?.view === 'sent' && $('#sheet').open) drawSheet(); }

/* ── the sheet: what would be started, before anything is ───────────────── */

const sheet_ = $('#sheet');
sheet_.addEventListener('keydown', e => e.stopPropagation()); sheet_.addEventListener('close', () => { if (!picks.leaving) picks.sheet = null; });
sheet_.addEventListener('click', e => { if (e.target === sheet_ && !Object.keys(picks.sheet?.edits || {}).length) sheet_.close(); });

async function sheet(view, from) {
  const s = board_(); if (!s) return; picks.sheet = { view, map: s.id, stops: [...picks.list], how: '', lead: 'opus', model: 'opus', gear: 'high', most: 4, folder: '', edits: {}, models: {}, on: {}, open: {}, says: '', plan: null, ...from };
  if (!sheet_.open) sheet_.showModal(); drawSheet(); if (view === 'plan') await planned();
}
async function planned() {
  const h = picks.sheet; try { const p = await post('stops', { do: 'plan', map: h.map, stops: h.stops, how: h.how, gear: h.gear }); if (picks.sheet !== h) return; h.plan = p; h.says = ''; h.folder ||= p.folders[0] || ''; for (const r of p.stops) h.on[r.id] ??= !r.left; } catch (why) { h.says = why.message; }
  if (picks.sheet === h) drawSheet();
}
const LEAD = '+lead', leads = () => picks.sheet?.how === LEAD, isFor = (r, id) => (r.stops || [r.stop]).includes(id);
/* a lead is told only of the waypointz that are switched on */
const wordsOf = p => picks.sheet.edits[LEAD] ?? p.lead.prompt.split('\n').filter(l => { const m = l.match(/<task of ([\w.-]+)>\s*$/); return !m || picks.sheet.on[m[1]]; }).join('\n').replace('<the helpers>', `at most ${picks.sheet.most} at the same time, with the models chosen above`);
const textOf = r => picks.sheet.edits[r.id] ?? r.prompt, short = f => f.replace(/^\/Users\/[^/]+/, '~');
function copy(text) { const b = knob('Copy', async () => { try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { getSelection().selectAllChildren(b.previousSibling); b.textContent = 'Press Cmd C'; } }, 'copy'); return b; }

function drawSheet() {
  const h = picks.sheet; if (!h) return; const top = sheet_.querySelector('.list')?.scrollTop || 0, close = el('button', { className: 'close', type: 'button', innerHTML: ICON.close, ariaLabel: 'Close', onclick: () => sheet_.close() });
  if (h.view === 'sent') {
    const rows = picks.rows.filter(r => r.map === h.map).sort((a, b) => 'open starting failed line done'.indexOf(a.state) - 'open starting failed line done'.indexOf(b.state) || a.t - b.t), state = { line: 'In line', starting: 'Starting', open: 'At work in its own window', done: 'Finished', failed: 'Did not start' }, waits = rows.filter(r => r.state === 'line').length;
    sheet_.replaceChildren(close, el('h2', { textContent: h.told ? 'Handed over' : 'Agents you launched' }), el('p', { className: 'sub', dir: 'auto', textContent: h.told || 'Each has a window of its own. To look into one, put its line into a terminal.' }),
      el('ol', { className: 'list sent' }, ...rows.map(r => el('li', {}, el('div', { className: 'head' }, el('i', { className: 'dot is-' + r.state }), el('div', {}, el('b', { dir: 'auto', textContent: r.title }), el('p', { textContent: `${r.name}. ${r.why || state[r.state]}` }))), ...(r.open ? [el('div', { className: 'open' }, el('code', { textContent: r.open }), copy(r.open))] : [])))),
      ...(h.closed ? [el('p', { className: 'sub after', role: 'status', textContent: h.closed })] : []),
      el('footer', {}, ...(able('close') && doneOnes(board_()).length ? [knob(`Close the ${doneOnes(board_()).length === 1 ? 'one that is' : `${doneOnes(board_()).length} that are`} done`, () => closing_(doneOnes(board_()).map(r => r.stop)))] : []), ...(waits ? [knob(`Take the ${waits} in line out`, async () => { try { picks.rows = (await post('stops', { do: 'drop', map: h.map })).rows; } catch (why) { h.told = why.message; } drawSheet(); bar(); })] : []), knob('Close', () => sheet_.close(), 'main')));
    return;
  }
  const p = h.plan, on = p ? p.stops.filter(r => h.on[r.id]) : [], n = on.length, led = leads() && p?.lead, own = !h.how || led;
  if (!p) return sheet_.replaceChildren(close, el('h2', { textContent: `Launch agents for ${many(h.stops.length)}` }), el('p', { className: 'sub', role: 'status', textContent: h.says || 'Writing their first prompts…' }));
  const radio = (id, name, text) => { const i = Object.assign(el('input'), { type: 'radio', name: 'how', checked: h.how === id, onchange: () => { h.how = id; planned(); } }); return el('label', { className: 'how' }, i, el('span', {}, el('b', { textContent: name }), el('small', { textContent: text }))); };
  const select = (label, rows, value, set) => { const x = el('select', { onchange: e => { set(e.target.value); drawSheet(); } }, ...rows.map(([v, t]) => el('option', { value: v, textContent: t }))); x.value = value; return el('label', {}, el('span', { textContent: label }), x); };
  const go = knob(h.busy ? 'Starting…' : !n ? 'No waypoint is switched on' : led ? `Start one lead for ${many(n)}` : h.how ? `Ask ${h.how} for ${many(n, 'subagent')}` : `Start ${many(n, 'agent')}`, launchNow, 'main', !n || h.busy || own && !p.folders.length);
  sheet_.replaceChildren(close, el('h2', { textContent: `Launch agents for ${many(h.stops.length)}` }), el('p', { className: 'sub', textContent: `${led ? 'One new agent leads. It sends out helpers, and looks at what each one brings back.' : 'One agent for each waypoint.'} Nothing starts before you press the button below.` }),
    el('fieldset', { className: 'hows' }, radio('', 'New sessions', 'Each in a window of its own'), ...(p.leads ? [radio(p.leads, 'One lead', 'One new session, with helpers of its own')] : []), ...p.crew.slice(0, 3).map(c => radio(c, `Subagents of ${c}`, 'It sends them out and looks after them'))),
    el('div', { className: 'options' }, ...(led ? [select('The lead', p.models.map(m => [m.id, m.name]), h.lead, v => { h.lead = v; })] : []), select(led ? 'Its helpers' : 'Model', p.models.map(m => [m.id, m.name]), h.model, v => { h.model = v; }), select('Gear', p.gears.map(g => [g, `${GEARS_LOOK[g].letter}  ${GEARS_LOOK[g].name}`]), h.gear, v => { h.gear = v; planned(); }), select('At the same time', Array.from({ length: p.most }, (_, i) => [i + 1, i + 1]), h.most, v => { h.most = +v; }), ...(own && p.folders.length ? [p.folders.length > 1 ? select('Folder', p.folders.map(f => [f, short(f)]), h.folder, v => { h.folder = v; }) : el('div', { className: 'folder' }, el('span', { textContent: 'Folder' }), el('b', { textContent: short(p.folders[0]) }))] : [])),
    el('ol', { className: 'list' }, ...(led ? [firstOf(p)] : []), ...p.stops.map((r, i) => {
      const tick_ = Object.assign(el('input'), { type: 'checkbox', checked: !!h.on[r.id], disabled: r.never, ariaLabel: `An agent for ${r.title}`, onchange: e => { h.on[r.id] = e.target.checked; drawSheet(); } }), wait = r.missing.length ? `Waits for ${r.missing.slice(0, 2).join(' and ')}${r.missing.length > 2 ? ` and ${r.missing.length - 2} more` : ''}. It does what it can before, and prepares the rest.` : 'Nothing is in its way.', had = r.who && !r.left && r.who !== h.how ? ` ${r.who} had it so far.` : '';
      const area = el('textarea', { dir: 'auto', spellcheck: false, ariaLabel: `First prompt for ${r.title}`, value: textOf(r), oninput: e => { if (e.target.value === r.prompt) delete h.edits[r.id]; else h.edits[r.id] = e.target.value; mark.hidden = !(r.id in h.edits); } }), mark = el('span', { className: 'changed', hidden: !(r.id in h.edits) }, 'Changed by you. ', knob('Put it back', () => { delete h.edits[r.id]; drawSheet(); }));
      const more = el('details', { open: !!h.open[r.id], ontoggle: e => { h.open[r.id] = e.target.open; } }, el('summary', { textContent: led ? 'What its helper is told' : 'Its first prompt' }), area, mark);
      return el('li', { className: h.on[r.id] ? '' : 'off' }, ...(r.never ? [knob('Look', () => { sheet_.close(); pick(r.id); app.goto = r.id; if (app.last) app.last.cam.free = false; }, 'look')] : []), el('label', { className: 'head' }, tick_, el('div', {}, el('b', { dir: 'auto', textContent: r.title }), el('p', { textContent: r.never ? r.left : r.left ? `${r.left} ${h.on[r.id] ? 'You put it back.' : 'So it is left out, unless you tick it.'}` : wait + had }))), ...(h.on[r.id] && p.models.length > 1 ? [Object.assign(select(led ? 'Its helper' : 'Its model', [['', `as above, ${p.models.find(m => m.id === h.model)?.name || h.model}`], ...p.models.map(m => [m.id, m.name])], h.models[r.id] || '', v => { h.models[r.id] = v; }), { className: 'own-model' })] : []), more);
    })),
    ...(h.says || !p.folders.length && own ? [el('p', { className: 'bad', role: 'alert', dir: 'auto', textContent: h.says || 'Nobody works on this map in a folder that Claude Code knows, so a new session would hang on a question. Open one session on this map first.' })] : []),
    el('footer', {}, el('p', { textContent: h.how && !led ? 'The prompts go to it as files. It starts them.' : led ? `At most ${many(h.most, 'helper')} at the same time. Whoever had these waypointz is told. The lead asks you before anything is sent, published or bought.` : `${n > h.most ? `${h.most} start now, ${n - h.most} stand in line. ` : ''}Whoever had these waypointz is told. The new agents ask you before anything is sent, published or bought.` }), knob('Cancel', () => sheet_.close()), go));
  const list = sheet_.querySelector('.list'); if (list) list.scrollTop = top;
}
/* the first prompt of a lead, to read and to change like the others */
function firstOf(p) {
  const h = picks.sheet, area = el('textarea', { dir: 'auto', spellcheck: false, ariaLabel: 'First prompt of the lead', value: wordsOf(p), oninput: e => { h.edits[LEAD] = e.target.value; mark.hidden = false; } }), mark = el('span', { className: 'changed', hidden: !(LEAD in h.edits) }, 'Changed by you. ', knob('Put it back', () => { delete h.edits[LEAD]; drawSheet(); }));
  return el('li', { className: 'lead' }, el('div', { className: 'head' }, el('i', { className: 'dot is-open' }), el('div', {}, el('b', { textContent: 'The lead' }), el('p', { textContent: `${p.lead.name}. It splits the work, tries out what comes back, and joins it.` }))), el('details', { open: !!h.open[LEAD], ontoggle: e => { h.open[LEAD] = e.target.open; } }, el('summary', { textContent: 'Its first prompt' }), area, mark));
}
async function launchNow() {
  const h = picks.sheet, on = h.plan.stops.filter(r => h.on[r.id]); h.busy = true; h.says = ''; drawSheet(); const led = leads();
  try {
    const got = await post('stops', { do: 'launch', map: h.map, how: h.how, lead: h.lead, model: h.model, models: h.models, gear: h.gear, most: h.most, folder: h.how && !led ? '' : h.folder, stops: on.map(r => r.id), prompts: Object.fromEntries([...on.map(r => [r.id, textOf(r)]), ...(led ? [[LEAD, h.edits[LEAD] ?? h.plan.lead.prompt]] : [])]), names: Object.fromEntries(on.map(r => [r.id, r.name])) });
    if (got.rows) picks.rows = got.rows; choosing(false); picks.sheet = { view: 'sent', map: h.map, told: got.told || '', edits: {} }; drawSheet(); bar();
  } catch (why) { h.busy = false; h.says = `Nothing was started: ${why.message}.`; drawSheet(); }
}

/* on the card of an agent: how to open its window */
function windowOf(name) {
  const r = picks.rows.find(r => r.name === name && r.open && r.map === app.board), end = r && r.state === 'open' && able('close') && !busy(name);
  return r && ['window', [r.open, r.state, end, picks.told], () => [head(r.state === 'done' ? 'Open it again' : 'Its own window'), el('div', { className: 'open' }, el('code', { textContent: r.open }), copy(r.open)), end && acts(el('button', { className: 'act', textContent: 'Close it', title: 'Its conversation is kept, and can be opened again', onclick: () => closing_([r.stop]) })), r.state === 'done' && para(r.why, 'when'), picks.told && para(picks.told, 'when')]];
}
/* those that have reached their waypoint and rest have nothing left to do in their windows; the conversations stay */
const busy = name => app.last?.people?.find(p => p.name === name)?.is === 'works', doneOnes = s => picks.rows.filter(r => r.map === s.id && r.state === 'open' && (r.stops || [r.stop]).every(id => standing(s).get(id)?.state === 'arrived') && !busy(r.name));
async function closing_(ids) { const s = board_(); if (!s || !ids.length) return; try { const got = await post('stops', { do: 'close', map: s.id, stops: ids }); picks.rows = got.rows; picks.told = got.told; } catch (why) { picks.told = `That did not work: ${why.message}`; } setTimeout(() => { picks.told = ''; }, 12000); if (picks.sheet?.view === 'sent') { picks.sheet.closed = picks.told; drawSheet(); } bar(); }
/* on the card of a stop: somebody for this one */
function launching(S, p, life) {
  if (!able('stops')) return null; const sign = S.sign(p.id), off = life.state === 'arrived' || sign.no || p.oneway && !sign.yes || ['you', 'user'].includes(life.who || p.who), has = picks.rows.find(r => isFor(r, p.id) && r.map === app.board && ['line', 'starting', 'open'].includes(r.state));
  return !off && ['launch', [p.id, has?.state], () => [acts(el('button', { className: 'act', textContent: has ? has.state === 'line' ? 'Its agent stands in line' : 'Its agent was launched' : 'Launch an agent', onclick: () => has ? sheet('sent') : launchStops([p.id]) }))]];
}
/* the same from anywhere else on the page: the panel of what lies around uses it */
window.launchStops = ids => sheet('plan', { stops: [...new Set(ids)] });

/* a newer version of this page goes on where this one was */
{ const was = window.wayzState; window.wayzState = () => { picks.leaving = true; setTimeout(() => { picks.leaving = false; }, 9500); return { ...was(), stops: { on: picks.on, list: picks.list, froze: picks.froze, rows: picks.rows, sheet: picks.sheet } }; };
  const k = kept?.stops; if (k) { Object.assign(picks, { on: k.on, list: k.list, froze: k.froze || [], rows: k.rows || [] }); canvas.classList.toggle('choosing', k.on); if (k.sheet) { const wait = setInterval(() => { if (!board_()) return; clearInterval(wait); sheet(k.sheet.view, { ...k.sheet, busy: false }); }, 100); } } }
