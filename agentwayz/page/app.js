/* The page: a clock, the words on the left, the map behind everything, and whatever the person does with them. */
'use strict';

// Offscreen snapshots consume the stream without writing preferences or acknowledging it.
const wayzSnapshot = new URLSearchParams(location.search).get('wayz_snapshot') === '1';
if (wayzSnapshot) document.body.inert = true;
const $ = s => document.querySelector(s), el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const canvas = $('#map'), over = $('#over'), ctx = canvas.getContext('2d'), octx = over.getContext('2d');
const EXAMPLES = [...(window.LIVE ? [['live', 'Live']] : []), ['articles', window.LIVE ? 'Short' : 'Short request'], ['cart', 'A chat'], ['wayz', 'Recordings']];
const KINDS = [['genie', 'Genies'], ['ant', 'Ants'], ['light', 'Light']];
const ICON = { play: '<svg viewBox="0 0 20 20"><path d="M6 3.5v13l11-6.500z"/></svg>', pause: '<svg viewBox="0 0 20 20"><path d="M5 3.500h3.600v13H5zM11.400 3.500H15v13h-3.600z"/></svg>', close: '<svg viewBox="0 0 20 20"><path d="M5 5l10 10M15 5L5 15"/></svg>' };

const app = { story: null, world: WORLDS[0], kind: '', t: 0, playing: true, speed: 1, now: 0, pick: '', hover: '', hot: new Set(), pos: new Map(), layouts: new Map(), cams: new Map(), follow: true, guide: '', guided: '', asked: '', flyers: new Map(), spans: new Map(), flown: new Set(), example: '', live: null, boards: new Map(), board: '', pinned: true, pulse: {}, planning: {}, version: '' };
const pinned = () => app.story?.board && app.pinned;

/* ── choosing ───────────────────────────────────────────────────────────── */

function choose(box, rows, get, set) {
  box.replaceChildren(...rows.map(([id, name]) => el('button', { textContent: name, onclick: () => { set(id); mark(); } })));
  const role = box.getAttribute('role') === 'radiogroup';
  const mark = () => [...box.children].forEach((b, i) => { if (role) { b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', get() === rows[i][0]); } else b.setAttribute('aria-pressed', get() === rows[i][0]); });
  mark(); return mark;
}
const markWorld = choose($('#worlds'), WORLDS.map(w => [w.id, w.name]), () => app.world.id, setWorld);
const markKind = choose($('#kinds'), KINDS, () => app.kind || app.world.driver, id => { app.kind = id; legend(); });
const markExample = choose($('#examples'), EXAMPLES, () => app.example, id => load(id));

function setWorld(id) {
  app.world = WORLDS.find(w => w.id === id); app.kind = ''; FACE = app.world.face || FACE_; app.pos.clear(); app.flyers.clear(); document.body.dataset.world = id; app.dark = darkPanel(); if (!$('#index').hidden) drawIndex();
  markWorld(); markKind(); remember(); legend();
}
const baseOf = w => w.base || w.id, darkPanel = () => { const m = getComputedStyle(document.body).getPropertyValue('--panel').trim().match(/^#(..)(..)(..)/); return !!m && m.slice(1).reduce((s, h) => s + parseInt(h, 16), 0) < 330; };
/* who drives in the examples: a genie shows the size of its model by its form, an ant and a light by their colour */
function legend() {
  const genie = (app.kind || app.world.driver) === 'genie';
  $('#tiers').replaceChildren(...TIERS.map((t, i) => { let d = el('i'); if (genie) { d = Object.assign(el('canvas'), { width: 44, height: 52 }); DRIVERS.genie(d.getContext('2d'), { x: 22, y: 48, angle: 0, scale: .92, tier: i, seed: 1, still: true }, 1, app.world.look); } else d.style.background = app.world.look.tiers[i][0]; return el('span', {}, d, t.name.replace(' model', '')); }));
}
const OURS = location.origin === 'null' ? '*' : location.origin;                  // only the page around this one hears it, never another website that holds it in a frame
// A tab opened before the upgrade may still have the earlier page shell.
if (window.frameElement?.tagName === 'IFRAME' && window.LIVE && parent.location.pathname === '/') {
  parent.document.title = window.frameElement.title = 'Agent Wayz';
}
function rememberURL(hash,state=null,push=false){
  try{
    history[push?'pushState':'replaceState'](state,'',hash);
    if(parent!==window)parent.postMessage({hash}, OURS);
  }catch{ /* a file page may refuse */ }
}
function remember(){
  if(!app.story)return;
  rememberURL('#'+app.world.id+'/'+app.example+(app.example==='live'?'/'+app.board:''));
}

function load(id, at = 0) {
  if (id === 'live') return show(app.board || newest());
  app.example = id; app.live = null; app.speed = 1; begin(new Story(MAPS[id]), at); markExample(); remember(); $('#which').hidden = $('#crew').hidden = $('#dream').hidden = true; speed();
}
function begin(story, at = 0, keep = false) {
  app.story = story; app.t = at; app.layouts = new Map(); app.last = null;
  if (!keep) { app.pos.clear(); app.flyers.clear(); app.cams.clear(); app.pick = ''; app.hot.clear(); app.playing = true; app.flown.clear(); $('#card').hidden = true; app.who = app.guide = app.asked = ''; }
  writeWords(); refreshActivity(); app.marked = ''; app.scrolled = 0;
}

/* ── the words ──────────────────────────────────────────────────────────── */

// The canvas shows a short line. This view keeps the full visible activity.
function refreshActivity() {
  const button = $('#activity'), box = $('#conversation'), s = app.story;
  button.hidden = !s?.board || !app.tracking;
  if (button.hidden) return;
  const count = s.events.filter(e => e.kind === 'tool').length;
  button.title = app.tracking + ' · Conversation · ' + count + (count === 1 ? ' call' : ' calls');
  button.textContent = $('#landmark-key').hidden || app.tracking !== 'Following' ? button.title : 'Conversation · ' + count + ' calls';
  button.dataset.follow = String(app.tracking === 'Following');
  button.dataset.issue = String(!['Following', 'Manual'].includes(app.tracking));
  if (!box.open) return;
  const rows = box.lastElementChild, atEnd = rows.scrollHeight - rows.scrollTop - rows.clientHeight < 40;
  for (const e of s.events.slice(rows.seen || 0)) {
    const o = e.o, what = { message: 'In chat', delegated: 'Delegated task', page: 'On the page', reply: e.by, tool: 'Tool', landmark: 'Landmark' }[e.kind];
    if (!what && !['drive', 'step', 'arrive', 'wait', 'back', 'block', 'upgrade', 'ask', 'answer'].includes(o.op)) continue;
    const when = new Date((e.at || e.t) * 1000).toLocaleTimeString();
    rows.append(el('article', {}, el('b', { textContent: (what || o.op) + (o.id ? ' · ' + o.id : '') }),
      el('time', { textContent: when }), el('p', { textContent: o.text || '', dir: 'auto' })));
  }
  rows.seen = s.events.length;
  if (atEnd) rows.scrollTop = rows.scrollHeight;
}
$('#activity').onclick = () => {
  const box = $('#conversation'); box.lastElementChild.replaceChildren(); box.lastElementChild.seen = 0;
  box.showModal(); refreshActivity();
};
$('#conversation button').onclick = () => $('#conversation').close();

function writeWords() {
  const talk = $('#talk'), many = app.story.messages.length > 1; app.spans.clear();
  talk.replaceChildren(...app.story.messages.flatMap((m, i) => {
    const long = m.text.length > 700, ltr = !RTL.test(m.text), p = el('p', { className: 'message' + (long ? ' long' : ''), dir: ltr ? 'ltr' : 'rtl' }); if (ltr) p.dataset.ltr = '';
    let at = 0;
    for (const ph of m.phrases) {
      if (ph.a > at) p.append(m.text.slice(at, ph.a));
      const s = el('span', { textContent: m.text.slice(ph.a, ph.b), className: 'unsaid', onclick: () => fromWords(ph.n) });
      s.onmouseenter = () => app.hot.add(ph.n); s.onmouseleave = () => { if (!app.pick) app.hot.delete(ph.n); };
      app.spans.set(ph.n, s); p.append(s); at = ph.b;
    }
    if (at < m.text.length) p.append(m.text.slice(at));
    const when = app.story.board ? new Date((app.story.t0 + m.s) * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '', who = app.example === 'wayz' ? `Recording ${i + 1}` : app.story.board ? `${m.by === 'you' ? 'You' : m.by}, ${when}${i ? ' · the way changed here' : ''}` : `Message ${i + 1}`;
    const head = many || app.story.board ? [el('p', { className: 'said-by' + (app.story.board && i ? ' new' : ''), textContent: who })] : [];
    m.el = p; m.head = head[0]; return [...head, p];
  }));
}
function fromWords(n) { const c = app.story.cover(app.t).get(n); if(c?.layer)return waypointLayers.open(c.layer,true); if (c?.places.length) pick(c.places[0], n); }

function paintWords(S) {
  const { story, t } = S;
  // The transcript changes at phrase boundaries, even on a high refresh display.
  // Keep animating as long as new words are due, without rebuilding the legend
  // or touching every old message on each intermediate frame.
  let count = 0, progress = '';
  for (const m of story.messages) {
    if (t < m.s) continue;
    count++;
    if (t < m.typed + .1) {
      const seen = (t - m.s) / Math.max(.01, m.typed - m.s) * m.text.length;
      progress += '/' + count + '.' + m.phrases.findLastIndex(ph => ph.a <= seen);
      if (pinned() && !story.ended && app.tracking !== 'Paused') S.settling = true;
    }
  }
  const key = story.count(t) + '/' + [...app.hot].join() + '/' + count + progress + (story.chapter(t)?.name === 'Check');
  if (key === app.marked) return; app.marked = key;
  const cover = S.cover, n = { said: 0, meant: 0, aside: 0, open: 0 }; let latest = 0;
  for (const m of story.messages) {
    const on = t >= m.s, seen = (t - m.s) / Math.max(.01, m.typed - m.s) * m.text.length; if (m.head) m.head.style.visibility = on ? '' : 'hidden';
    if(story.board)m.el.style.visibility=on?'':'hidden';
    m.el.classList.toggle('checked', on && !story.live && t >= m.to && !(story.board && app.planning[story.id] === ''));
    for (const ph of m.phrases) {
      const how = cover.get(ph.n)?.how || 'open', shown = on && ph.a <= seen; if (on) n[how]++;
      app.spans.get(ph.n).className = shown ? how + (app.hot.has(ph.n) ? ' hot' : '') : 'unsaid';
    }
    if (on) latest = m.i;
  }
  const total = n.said + n.meant + n.aside + n.open, some = (k, text) => n[k] ? text : '';
  $('#legend').innerHTML = `<span><i style="--c:var(--said)"></i>asked for <b>${n.said}</b></span>${some('meant', `<span><i style="--c:var(--meant)"></i>implied <b>${n.meant}</b></span>`)}${some('aside', `<span>set aside <b>${n.aside}</b></span>`)}<span style="margin-inline-start:auto">${n.open ? `<b>${n.open}</b> not on the map yet` : `<b>all ${total}</b> accounted for`}</span>`;
  const talk = $('#talk'), then = story.messages[latest];
  if (then?.head && app.latest !== story.id + latest) {                          // another moment, other last words: they are brought into sight if they are not
    app.latest = story.id + latest; const top = then.head.offsetTop - talk.offsetTop, end = then.el.offsetTop + then.el.offsetHeight - talk.offsetTop; if (end < talk.scrollTop + 40 || top > talk.scrollTop + talk.clientHeight - 40) { talk.scrollTop = top - 12; app.scrolled = then.el; }
  }
  if (then && !talk.matches(':hover') && app.playing) {                                // follow the marker, unless the person is reading
    const o = story.ops.slice(0, story.count(t)).reverse().find(o => o.o.said || o.o.meant), first = o && t < story.messages[latest].to + .5 && o.msg === latest ? numbers(o.o.said?.length ? o.o.said : o.o.meant)[0] : 0, target = first ? app.spans.get(first) : t < story.messages[latest].from ? story.messages[latest].el : null;
    if (target && target !== app.scrolled) { app.scrolled = target; const y = target.offsetTop - talk.offsetTop - talk.clientHeight * .3; if (first || latest) talk.scrollTo({ top: y, behavior: 'smooth' }); }
  }
}

/* ── the clock ──────────────────────────────────────────────────────────── */

function jump(t) { app.t = clamp(t, 0, app.story.end); if (app.story.board) { app.pinned = false; app.pos.clear(); app.flyers.clear(); flock.n = null; flock.out.clear(); speed(); } app.flown.clear(); for (const o of app.story.ops) if (o.t < app.t) app.flown.add(o); app.scrolled = 0; }
function setPlaying(v) { app.playing = v; mapClock.wake(); $('#play').innerHTML = v ? ICON.pause : ICON.play; $('#play').setAttribute('aria-label', v ? 'Pause' : 'Play'); }
function speed() {
  const b = $('#speed'), live = app.story?.board && !app.story.ended && app.tracking !== 'Paused';
  b.classList.toggle('now', !!live && app.pinned);
  b.textContent = live ? (app.pinned ? 'Live' : 'Go live') : 'End';
  b.ariaLabel = b.title = live ? 'Follow the live drive' : 'Jump to the end';
}

function caption(S) {
  const s = S.story, c = s.chapter(S.t), m = s.meters(S.t), row = [...s.messages].reverse().find(r => S.t >= r.s), n = k => k === 1 ? '1 waypoint' : `${k} waypointz`;
  if (s.board) return told(S, m, n);
  if (app.live?.busy) return ['Live', `A model is drawing this now. ${n(m.places)} so far.`];
  switch (c?.name) {
    case 'Words': return ['This is what was said.', ''];
    case 'More words': return ['The conversation goes on.', 'The same map takes the new words in.'];
    case 'Map': case 'Map again': return [`${n(m.places)} so far.`, `This is a real model's work, line by line as it wrote it${row.speed > 1.05 ? `, ${row.speed.toFixed(1)}× faster than it was` : ''}.`];
    case 'Check': return ['Nothing was missed.', `All ${m.phrases} phrases are on the map, or set aside because they ask for nothing.`];
    case 'Imagine': return ['The whole drive, in the head.', `Green spreads the way the work would. Up to ${s.imagine.plan.wide} waypointz can be driven side by side.`];
    case 'Drive': {
      const late = s.messages.slice(1).find(r => S.t >= r.s && S.t < r.to + .8 && s.driveStart && r.s >= s.driveStart); if (late) return ['A new message, while they drive.', 'The map changes under them.'];
      const d = s.drives.get(s.trouble), g = S.g.places.get(s.trouble); if (d && g && S.t >= d.fail - .7 && S.t < d.fail + 2) return [`"${g.title}" did not work out.`, S.g.ways.get(s.trouble)?.length > 1 ? 'Back a step, and round the other way.' : 'Back a step, and once more.'];
      return [`${m.reached} of ${m.places} reached, ${m.driving} on the road.`, 'A large model checks the work of the small ones. This drive is staged.'];
    }
    case 'Find cheaper': return ['Can a smaller model do this step?', 'Three try it side by side; the cheapest that passes gets the job. Staged.'];
    case 'Next time': return ['The same map, driven again.', 'Known roads, smaller models. Staged, with example numbers.'];
  }
  return ['', ''];
}

/* ── the moment ─────────────────────────────────────────────────────────── */

function moment(dt) {
  const story = app.story, t = app.t, g = story.graph(t), settled = story.settled(t), w = app.world;
  const base = baseOf(w), phase = base !== 'lines' ? 0 : story.again && t >= story.again.s ? 2 : story.driveStart && t >= story.driveStart ? 1 : 0, key = w.id + story.count(story.live ? t : 1e9) + '/' + [...story.graphs].find(([, v]) => v === settled)?.[0] + '/' + phase;
  const S = { story, t, now: app.now, g, w: innerWidth, h: innerHeight, live: story.live, pick: app.pick, hover: app.hover, hot: app.hot, kind: app.kind || w.driver, base, dt, dark: app.dark, marks: [] };
  if (!app.layouts.has(key)) app.layouts.set(key, w.layout({ story, t }, settled));
  S.L = app.layouts.get(key); S.starts = [...S.L.starts].filter(([id]) => g.maps.some(m => m.id === id)); S.areas = S.L.blocks.filter(b => b.incoming || g.areas.has(b.id)); S.cover = story.cover(t);
  window.RequestMotion?.track(S,app.pos,app.pinned && app.tracking!=='Paused' && !app.streamOffline);
  // Birth and removal use live time. Layout motion also runs while paused.
  const advancing = pinned() && !story.ended && app.tracking !== 'Paused';
  const blend = 1 - Math.exp(-dt * 5);
  for (const [id, to] of S.L.spots) {
    const at = app.pos.get(id), born = story.born(id);
    if (advancing && born <= t && t - born < .7) S.settling = true;
    if (!at || born > t) { app.pos.set(id, { ...to }); continue; }
    at.x = mix(at.x, to.x, blend); at.y = mix(at.y, to.y, blend); at.flip = to.flip;
    at.from = to.from == null ? undefined : mix(at.from ?? to.from, to.from, blend);
    if (Math.abs(at.x - to.x) > .1 || Math.abs(at.y - to.y) > .1) S.settling = true;
    else { at.x = to.x; at.y = to.y; }
  }
  const drops = new Map(story.ops.filter(o => o.o.op === 'drop' && o.t <= t && t - o.t < 1).map(o => [o.o.id, 1 - (t - o.t)]));
  window.RequestMotion?.move(S,app.pos,drops);
  if (advancing && drops.size) S.settling = true;
  S.places = [...g.places.values()];
  for (const id of drops.keys()) if (!g.places.has(id)) { const before = [...story.graphs.values()].map(x => x.places.get(id)).find(Boolean); if (before && app.pos.has(id)) S.places.push(before); }
  S.at = id => app.pos.get(id);
  S.birth = id => ease((t - story.born(id)) / .7);
  S.fade = id => g.places.has(id) ? 1 : drops.get(id) ?? 0;
  const lives = new Map(); const near = new Map(); S.with = name => { if (!near.has(name)) near.set(name, partsAt(story, name, t)); return near.get(name); };
  const signs = new Map(); S.sign = id => { if (!signs.has(id)) signs.set(id, story.board ? story.signs(id, t) : { question: null, answered: null, yes: 0, no: '', upgrades: 0 }); return signs.get(id); };
  S.life = id => { if (!lives.has(id)) lives.set(id, story.place(id, t)); return lives.get(id); };
  S.places = S.places.filter(p => S.at(p.id)); S.chosen = chosenOf(story);
  S.ends = new Set(g.maps.map(m => m.end).filter(Boolean));

  const wide = innerWidth > 760, left = wide ? $('#words').getBoundingClientRect().right + 10 : 0;
  const top = wide && !$('#sign').hidden ? Math.max(128, $('#sign').getBoundingClientRect().bottom + 12) : 128;                    // in a narrow window the title stands lower
  const dockTop = $('#time').getBoundingClientRect().top;
  S.view = wide ? { x: left, y: top, w: innerWidth - left - 24, h: dockTop - top - 22 } : (y => ({ x: 0, y, w: innerWidth, h: dockTop - y - 16 }))($('#words').getBoundingClientRect().bottom + 18);
  if(!wide&&story.board&&window.director&&!document.body.classList.contains('av-unfold')){
    S.view.y+=50;S.view.h-=50;
  }
  if (wide && story.again && t >= story.again.s) S.view.h -= 170;
  if (wide && (!$('#card').hidden || !$('#index').hidden)) S.view.w -= $('#index').hidden ? 350 : 420;
  if (!$('#pace').hidden) S.view.h -= wide ? 88 : 52; if (wide && !$('#paces').hidden) S.view.w -= 420;
  if(story.board&&!story.routes&&window.wayzNav)S.view=wayzNav.view(S);
  S.view.h = Math.max(90, S.view.h); S.view.w = Math.max(155, S.view.w);
  const camKey = w.id; if (!app.cams.has(camKey)) app.cams.set(camKey, new Camera()); S.cam = app.cams.get(camKey);
  S.says = []; S.hits = []; S.doing = new Map();
  if (story.board) {
    S.halted = story.halted(t);
    if (advancing && S.halted) S.settling = true;
    S.pulse = app.pinned && (!app.tracking || ['Following','Manual'].includes(app.tracking)) ? app.pulse[story.id] || {} : null;
    S.people = story.people(t, S.pulse);
    for (const p of S.people) if (p.place && p.text) S.doing.set(p.place, p.text);
    for (const n of story.notes) if (n.op === 'block' && n.t <= t && S.life(n.id).state === 'blocked') S.doing.set(n.id, n.text);
  }
  if (!S.cam.free || story.board) {
    const seen = S.places.filter(p => S.birth(p.id) > 0).map(p => S.at(p.id)), pts = seen.length ? [...seen, ...S.starts.filter(([id]) => seen.length && g.maps.find(m => m.id === id)?.end).map(([, m]) => m)] : [...S.L.starts.values(), ...(S.L.starts.size ? [] : [base === 'streets' ? { x: -170, y: 0 } : { x: 0, y: 0 }])], pad = { streets: [110, 84, 130, 96], nest: [130, 96, 130, 90], lines: [190, 70, 110, 66] }[base].map((v, i) => v + (story.board ? [0, 54, 0, 34][i] : 0));
    if (base === 'nest') { const mid = (S.L.left + S.L.right) / 2, half = Math.max(700, S.L.right - S.L.left) / 2; pts.push({ x: mid - half + 100, y: 40 }, { x: mid + half - 100, y: 40 }); if (!seen.length) pts.push({ x: mid, y: 330 }); }
    if (base === 'lines' && !seen.length) pts.push({ x: 700, y: 300 });
    if (base === 'streets' && !seen.length) pts.push({ x: 560, y: 120 });
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y), b = { x: Math.min(...xs) - pad[0], y: Math.min(...ys) - pad[1] }; b.w = Math.max(...xs) + pad[2] - b.x; b.h = Math.max(...ys) + pad[3] - b.y;
    S.full=b;
    S.fit=Math.min(S.view.w/b.w,S.view.h/b.h);
    if(story.board)window.wayzHome?.restore(S);
    if (story.board && window.director) {director.frame(S);window.labelViews?.frame(S);}
    else if (!S.cam.free) {
    const up = app.goto && S.at(app.goto) && S.birth(app.goto) > 0 ? S.at(app.goto) : null; if (up) { S.gliding = S.cam.toward({ x: up.x - 310, y: up.y - 190, w: 620, h: 380 }, S.view, dt * 1.3) > 2; } else {
    const whole = Math.min(S.view.w / b.w, S.view.h / b.h), near = story.board ? close(S, b, whole) : null; if (story.board) S.gliding = S.cam.toward(near || b, S.view, dt * (near ? .7 : .8)) > 2; else { const name = story.chapter(t)?.name || '', busy = app.follow && whole < .78 ? S.places.filter(p => /Map/.test(name) || story.live ? S.birth(p.id) > 0 && t - story.born(p.id) < 2.6 : /Drive|Next/.test(name) && ['driving', 'blocked'].includes(S.life(p.id).state)).flatMap(p => { const a = S.at(p.id), d = S.at(mainRoad(S, p)), k = S.life(p.id).drive; return d && /Drive|Next/.test(name) ? [a, { x: mix(d.x, a.x, k), y: mix(d.y, a.y, k) }] : [a]; }) : [];
    if (busy.length) {
      const [W, H] = [S.view.w / Math.min(.98, whole * 1.75), S.view.h / Math.min(.98, whole * 1.75)], bx = busy.map(p => p.x), by = busy.map(p => p.y), cx = (Math.min(...bx) + Math.max(...bx)) / 2, cy = (Math.min(...by) + Math.max(...by)) / 2;
      const w_ = Math.min(b.w, Math.max(W, Math.max(...bx) - Math.min(...bx) + 340)), h_ = Math.min(b.h, Math.max(H, Math.max(...by) - Math.min(...by) + 260));
      S.cam.toward({ x: clamp(cx - w_ / 2, b.x, Math.max(b.x, b.x + b.w - w_)), y: clamp(cy - h_ / 2, b.y, Math.max(b.y, b.y + b.h - h_)), w: w_, h: h_ }, S.view, dt * .55);
    } else S.cam.toward(b, S.view, dt * (story.live ? 1.7 : .8)); } }
    }
  }
  S.enter = c => { c.save(); c.translate(S.view.x + S.view.w / 2, S.view.y + S.view.h / 2); c.scale(S.cam.k, S.cam.k); c.translate(-S.cam.x, -S.cam.y); };
  S.leave = c => c.restore();
  S.clock = () => {
    if (story.again && t >= story.again.s) return clamp((t - story.again.s - .8) / (story.pace * .8), 0, story.again.plan.total);
    if (story.driveStart && t >= story.driveStart) return t < story.race.s ? clamp((t - story.driveStart) / story.pace, 0, story.plan.total) : null;
    if (story.imagine && t >= story.imagine.s) return clamp((t - story.imagine.s) / (story.imagine.e - story.imagine.s)) * story.imagine.plan.total;
    return null;
  };
  const status = story.board ? S.people.filter(p => p.label).map(p => [p.name, p.label, p.text, p.work?.phase].filter(Boolean).join(' · ')).join('\n') : '';
  if (app.spoken !== status) { $('#harness-status').textContent = status; app.spoken = status; }
  S.roads = make => { const list = roads(S, make); if (story.board) plant(S, list); else names.keep = []; return list; };
  S.drivers = (c, list, look, scale, way) => story.board ? travel(S, c, list, look, scale * clamp(.85 / S.cam.k, .85, 1.9), way) : drive(S, c, list, look, scale, way);
  return S;
}

/* A live map that is too big to be read as a whole is looked at closer, where it matters: whoever works or needs the person, what waits for his answer, and what was just made of his words.
   All of that has to fit into the free part of the window, with its heads and names; if it does not, the whole map is shown. null: the whole map */
const READABLE = .6, ROOM = { left: 120, right: 130, top: 150, bottom: 74 };                          // from which size on every name can be read; points of the screen around each of them
function close(S, b, whole) {
  if (!app.follow || whole >= READABLE) return null;
  if ((S.story.connected || app.projectUrl) && app.pinned && !app.goto) {
    const focus = projectRoute.current(S);
    if (focus && S.at(focus.id)) {
      const point = S.at(focus.id), k = clamp(S.view.w / 1150,.52,.95);
      const w = S.view.w / k, h = S.view.h / k;
      return {x:point.x-w*.56,y:point.y-h*.57,w,h};
    }
  }
  const pts = []; for (const p of S.places) if (S.birth(p.id) > 0 && (S.t - S.story.born(p.id) < 25 || S.sign(p.id).question || ['driving', 'blocked'].includes(S.life(p.id).state) || gated(S, p) && !S.sign(p.id).no && p.needs.every(d => S.story.over(d, S.t)))) pts.push(S.at(p.id));
  for (const p of app.last?.people || []) if (['works', 'needs', 'jams', ''].includes(p.is) && app.flyers.has(p.name)) pts.push(app.flyers.get(p.name));
  if (!pts.length) return null; const xs = pts.map(p => p.x), ys = pts.map(p => p.y), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.min(.98, whole * 1.75, (S.view.w - ROOM.left - ROOM.right) / Math.max(1, x1 - x0), (S.view.h - ROOM.top - ROOM.bottom) / Math.max(1, y1 - y0)); if (k < whole * 1.08) return null;
  // in the middle of them, but not past the edge of the map; only the room around each of them goes before that edge
  const mid = (lo, hi, before, after, from, size, see) => { const c = clamp((lo - before + hi + after) / 2, from + Math.min(size, see) / 2, from + size - Math.min(size, see) / 2); return clamp(c, hi + after - see / 2, lo - before + see / 2); };
  const w = S.view.w / k, h = S.view.h / k; return { x: mid(x0, x1, ROOM.left / k, ROOM.right / k, b.x, b.w, w) - w / 2, y: mid(y0, y1, ROOM.top / k, ROOM.bottom / k, b.y, b.h, h) - h / 2, w, h };
}

/* every road there is now, how far it has been drawn, imagined and driven */
function roads(S, make) {
  const out = [], starts = new Map(S.starts), learned = S.story.again && S.t >= S.story.again.s;
  for (const p of S.places) {
    const birth = S.birth(p.id) * S.fade(p.id), b = S.at(p.id); if (birth <= 0) continue;
    if (p.incoming) continue;
    const from = p.roads.filter(d => S.at(d) && S.birth(d) > 0), life = S.life(p.id), main = mainRoad(S, p, from), ways = S.g.ways.get(p.id) || [], hard = S.story.trouble === p.id && ways.length > 1;
    const around = hard && (life.second && !life.back || learned);
    for (const d of from.length ? from : ['']) {
      const a = d ? S.at(d) : starts.get(p.map); if (!a) continue;
      const lead = d === (main || ''), r = { from: d, to: p, line: make(a, b, 0), birth, dream: life.dream, drive: lead && around ? 0 : !lead && life.second === undefined && life.state === 'blocked' ? 0 : life.drive, life, lead: lead && !around };
      if (lead && hard) { r.bad = !learned && (life.state === 'blocked' || life.second); r.shut = learned || life.state === 'blocked' || !!life.second; }
      else if (lead) r.bad = life.state === 'blocked' || life.back;
      if (lead && ways.length) r.label = ways[0].title;
      out.push(r);
      if (lead) ways.slice(1).forEach((w, i) => {
        const side = (i % 2 ? -1 : 1) * (104 + 52 * (i >> 1)), taken = around && i === 0;
        out.push({ from: d, to: p, line: make(a, b, side), birth: S.birth(w.id) || birth, dream: life.dream, drive: taken ? life.drive : 0, way: !taken, label: w.title, life, lead: taken });
      });
    }
  }
  return out;
}

function drive(S, c, list, look, scale, { stop, orbit, swarm }) {
  const s = scale * clamp(.85 / S.cam.k, .85, 1.9), draw = DRIVERS[S.kind], ants = S.kind === 'ant';
  for (const r of list) {
    const l = r.life; if (!r.lead || !(l.state === 'driving' || l.state === 'blocked')) continue;
    const many = ants ? 1 + Math.min(4, r.to.size) : 1;
    for (let i = 0; i < many; i++) {
      const k = clamp(l.drive * Math.max(.3, 1 - stop / r.line.length) - i * 24 * s / r.line.length); if (i && k <= 0) continue;
      const p = r.line.point(k), n = i ? Math.sin(i * 3.1) * 5 * s : 0;
      draw(c, { x: p.x - Math.sin(p.angle) * n, y: p.y + Math.cos(p.angle) * n, angle: p.angle + (l.back ? Math.PI : 0), scale: s, tier: l.tier, k, road: r.line, seed: i * 2 + r.to.order, sad: l.state === 'blocked', load: !l.back }, S.now, look);
    }
    if (l.tier < 2 && l.drive > .84 && !l.back) {                            // the large one looks it over before it counts
      const e = S.at(r.to.id), u = (l.drive - .84) / .16, a = -1.1 + u * 5;
      const spot = new Road([[e.x - 60, e.y - 44], [e.x + Math.cos(a) * orbit[0] * (swarm ? 1 : s), e.y + Math.sin(a) * orbit[1] * (swarm ? 1 : s)]]); const p = spot.point(1);
      draw(c, { x: p.x, y: p.y, angle: a + Math.PI / 2, scale: s * .8, tier: 2, k: 1, road: spot, seed: 5 }, S.now, look);
    }
  }
}

/* ── words that fly to their place ──────────────────────────────────────── */

function fly(S) {
  octx.clearRect(0, 0, S.w, S.h);
  const talk = $('#talk').getBoundingClientRect(), colors = getComputedStyle(document.body), size = 14;
  for (const o of S.story.ops) {
    if (o.t > S.t) break; const age = S.t - o.t; if (age > 1.05 || app.flown.has(o) || !['place', 'change'].includes(o.o.op)) continue;
    const at = S.at(o.o.id); if (!at || !S.g.places.has(o.o.id)) continue;
    const how = o.o.said?.length ? 'said' : 'meant', list = numbers(o.o[how]).filter(n => app.spans.has(n)).slice(0, 2), [x1, y1] = S.cam.screen(at.x, at.y, S.view);
    if (list.length && pinned() && !S.story.ended && app.tracking !== 'Paused') S.moving = true;
    list.forEach((n, i) => {
      const k = clamp((age - i * .08) / .85); if (k <= 0 || k >= 1) return;
      const box_ = app.spans.get(n).getBoundingClientRect(), y0 = clamp(box_.top + box_.height / 2, talk.top + 14, talk.bottom - 14), x0 = clamp(box_.left + box_.width / 2, talk.left + 90, talk.right - 90), e = 1 - Math.pow(1 - k, 3), x = mix(x0, x1, e), y = mix(y0, y1, e) - Math.sin(e * Math.PI) * 60;
      const text = app.spans.get(n).textContent.split(/\s+/).slice(0, 5).join(' '), s = size * (1 - e * .35); octx.font = `500 ${s}px ${FACE}`;
      const w = octx.measureText(text).width + 18; octx.globalAlpha = k < .8 ? 1 : (1 - k) / .2; octx.fillStyle = colors.getPropertyValue('--' + how); box(octx, x - w / 2, y - s, w, s * 2, 7); octx.fill();
      say(octx, text, x, y + 1, { size: s, weight: 500, color: colors.getPropertyValue('--ink') }); octx.globalAlpha = 1;
    });
  }
}

/* ── the race, and what was saved ───────────────────────────────────────── */

function race(S) {
  const s = S.story, on = s.race && S.t >= s.race.s && S.t < s.race.e, card = $('#race'); card.hidden = !on; if (!on) return;
  const p = S.g.places.get(s.race.place), u = (S.t - s.race.s) / (s.race.e - s.race.s) * 5.3, c = card.querySelector('canvas').getContext('2d'), look = app.world.look, first = s.drives.get(s.race.place)?.tier, ink = getComputedStyle(document.body);
  const at = S.at(s.race.place), [sx, sy] = at ? S.cam.screen(at.x, at.y, S.view) : [S.w / 2, S.h / 2];
  if (S.w > 760) { card.style.left = clamp(sx + 46, S.view.x + 10, S.w - 480) + 'px'; card.style.top = clamp(sy + 30 + 280 > S.h - 150 ? sy - 310 : sy + 30, 112, S.h - 430) + 'px'; } else card.style.left = card.style.top = '';
  card.querySelector('h2').textContent = `Three models drive "${p?.title || ''}"`;
  c.clearRect(0, 0, 640, 270); const ends = [1.9, 2.6, 3.5];
  TIERS.forEach((tier, i) => {
    const y = 46 + i * 86, k = clamp(u / ends[i]), over_ = u > ends[i] + .35, ok = i > 0, line = new Road([[196, y], [540, y]]);
    say(c, tier.name, 0, y, { size: 24, weight: 500, color: ink.getPropertyValue('--ink'), align: 'left' });
    c.lineCap = 'round'; c.strokeStyle = ink.getPropertyValue('--tray'); c.lineWidth = 20; line.trace(c, 0, 1); c.stroke(); line.trace(c, 0, k); c.strokeStyle = over_ && !ok ? '#e5484d' : '#2fb866'; c.lineWidth = 12; c.stroke();
    if (k < 1) DRIVERS[S.kind](c, { ...line.point(k), k, road: line, scale: 2, tier: i, seed: i * 3, load: true }, S.now, look);
    if (over_) { c.fillStyle = ok ? '#2fb866' : '#e5484d'; c.beginPath(); c.arc(592, y, 21, 0, 7); c.fill(); (ok ? tick : cross)(c, 592, y, 19, '#fff'); }
  });
  card.querySelector('p').textContent = u < 2.3 ? 'Same words, same way of checking.' : u < 3.1 ? 'The small one failed the check.' : u < 4 ? 'The middle one passed.' : first === 2 ? 'From now on the middle one does this. The large one is not needed.' : 'The middle one keeps the job. The small one can learn, and try again.';
}
function bill(S) {
  const s = S.story, on = s.again && S.t >= s.again.s, b = $('#bill'); if (b.hidden === !on && app.billed === s) return; b.hidden = !on; app.billed = s; if (!on) return;
  const [a, z] = [s.first, s.second], row = (name, v, of, text, now) => `<div class="${now ? 'now' : ''}"><span>${name}</span><s style="width:${Math.max(3, v / of * 100)}%"></s><b>${text}</b></div>`;
  b.innerHTML = `<h2>First drive, and this one</h2>${row('Money, then', a.cost, a.cost, '$' + a.cost.toFixed(2))}${row('Money, now', z.cost, a.cost, '$' + z.cost.toFixed(2), 1)}${row('Time, then', a.minutes, a.minutes, Math.round(a.minutes) + ' min')}${row('Time, now', z.minutes, a.minutes, Math.round(z.minutes) + ' min', 1)}<p>Example numbers, to show the idea. Real ones come from real drives.</p>`;
}

/* ── the hand on the map ─────────────────────────────────────────────────── */

function under(x, y) {
  const S = app.last; if (!S) return ''; const [wx, wy] = S.cam.world(x, y, S.view), r = 26 / S.cam.k; let best = '', near = 1; for (const [mx, my, id, mr] of S.marks) if (Math.hypot(mx - wx, my - wy) < mr) return id;
  for (const p of S.places) { const a = S.at(p.id), rx = Math.max(S.base === 'nest' ? 78 : 30, r), ry = Math.max(S.base === 'nest' ? 38 : 30, r), d = Math.hypot((a.x - wx) / rx, (a.y - wy) / ry); if (d < near && S.birth(p.id) > .5) { near = d; best = p.id; } }
  return best;
}

let held = null; const fingers = new Map();
canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); held = { x: e.clientX, y: e.clientY, moved: 0 }; };
canvas.onpointermove = e => {
  const cam = app.last?.cam, was = fingers.get(e.pointerId);
  if (was && cam) {
    if (fingers.size === 2) { const other = [...fingers].find(([id]) => id !== e.pointerId)[1], a = Math.hypot(was[0] - other[0], was[1] - other[1]), b = Math.hypot(e.clientX - other[0], e.clientY - other[1]); cam.zoom(b / Math.max(1, a), (e.clientX + other[0]) / 2, (e.clientY + other[1]) / 2, app.last.view); held.moved = 99; }
    else { const dx = e.clientX - was[0], dy = e.clientY - was[1]; held.moved += Math.abs(dx) + Math.abs(dy); if (held.moved > 5) { cam.x -= dx / cam.k; cam.y -= dy / cam.k; cam.free = true; app.goto = ''; canvas.classList.add('drag'); } }
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
  } else { app.guided = app.story.board ? guideUnder(e.clientX, e.clientY) : ''; const who = app.guided || whoUnder(e.clientX, e.clientY); app.hover = who ? '' : under(e.clientX, e.clientY); canvas.classList.toggle('over', !!app.hover || !!who); }
};
/* the one that drives, sleeps or waits under the pointer */
function whoUnder(x, y) { const S = app.last; if (!S?.hits.length) return null; const [wx, wy] = S.cam.world(x, y, S.view); let best = null, near = 1; for (const [hx, hy, name, r, box_] of S.hits) { const d = box_ ? Math.max(Math.abs(hx - wx) / box_.w, Math.abs(hy - wy) / box_.h, box_.small ? 0 : .7) : Math.hypot(hx - wx, hy - wy) / Math.max(r, 20 / S.cam.k); if (d < near) { near = d; best = { name, run: box_?.run || '' }; } } return best; }
canvas.onpointerup = canvas.onpointercancel = e => { fingers.delete(e.pointerId); canvas.classList.remove('drag'); if (held && held.moved <= 5 && e.type === 'pointerup') { const bird = app.story.board && guideUnder(e.clientX, e.clientY), who = whoUnder(e.clientX, e.clientY); if (bird) visit(bird); else if (who) meet(who.name, who.run); else pick(under(e.clientX, e.clientY)); } };
canvas.addEventListener('wheel', e => { e.preventDefault(); app.goto = ''; if (app.last) app.last.cam.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0016)), e.clientX, e.clientY, app.last.view); }, { passive: false });
for (const b of document.querySelectorAll('[data-zoom]')) b.onclick = () => {
  app.goto='';const v=app.last.view,full=window.mapMotion?.full(),x=full?innerWidth/2:v.x+v.w/2,y=full?innerHeight/2:v.y+v.h/2;
  if(app.story.board&&window.mapMotion)mapMotion.push(Math.log(+b.dataset.zoom),x,y,0,0,false);
  else app.last.cam.zoom(+b.dataset.zoom,x,y,v);
};
$('#center').onclick = () => { if (app.goto) { app.goto = ''; app.last.cam.free = false; } else if (app.last.cam.free) app.last.cam.free = false; else app.follow = !app.follow; $('#center').title = app.follow ? 'Following the drivers' : 'The whole map'; };
addEventListener('keydown', e => {
  if(app.story?.routes)return;
  if (e.target.closest('textarea, input, select, [contenteditable=true]') || $('dialog[open]')) return; const i = '123'.indexOf(e.key);
  if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); $('#play').click(); } else if (i >= 0 && !e.metaKey) setWorld(WORLDS[i].id); else if (e.key === 'i' && !e.metaKey && !e.ctrlKey) openIndex(); else if (e.key === 'Escape') { openIndex(false); shut(); } else if (e.key === '0') $('#center').click();
});

/* ── live: the maps themselves, as they change ──────────────────────────── */

const newest = () => [...app.boards.values()].sort((a, b) => (b.events.at(-1)?.t || 0) - (a.events.at(-1)?.t || 0))[0]?.id || '';
const ago = s => s < 5 ? 'now' : s < 60 ? `${Math.round(s)} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;

function show(id, at) {
  const s = app.boards.get(id); if (!s) return load('cart'); if (at == null && s.ended) at = 0; app.board = id; if (able('shown')) post('shown', { page: app.page, map: id }).catch(() => {});      // this one gets the past of its agents too, the others only what runs
  app.example = 'live'; app.live = null; app.pinned = at == null;
  app.goto = ''; s.chapters = [{ name: 'So far', s: 0, e: 1 }]; begin(s, at ?? s.now()); $('#maps').value = id; markExample(); remember(); speed(); setPlaying(true);
  $('#which').hidden = app.boards.size < 2; $('#maps').value = id; $('#crew').hidden = false; $('#dream').hidden = false; $('#fresh').hidden = !window.LIVE || !!app.fresh; app.crewed = null; $('#crew').replaceChildren(); if (at == null) requestAnimationFrame(() => { const m = s.messages.at(-1)?.head; if (m) $('#talk').scrollTop = m.offsetTop - $('#talk').offsetTop - 12; });
}
function listMaps() {
  const box = $('#maps'); box.replaceChildren(...[...app.boards.values()].sort((a, b) => b.events.at(-1).t - a.events.at(-1).t).map(s => el('option', { value: s.id, textContent: s.graph(1e12).title || s.messages[0]?.text.slice(0, 40) || s.id }))); box.value = app.board; $('#which').hidden = app.example !== 'live' || app.boards.size < 2;
}
$('#maps').onchange = e => show(e.target.value);
$('#dream').onclick = () => { app.pinned = true; app.story.dream(app.story.now()); app.news = performance.now(); speed(); };

function told(S, m, n) {
  const s = S.story, left = S.halted; if (left) return ['Everybody stops.', left > .48 ? 'You said something new.' : 'The way is being worked out again.'];
  if (app.planning[s.id] === '') return ['A model is drawing this now.', `${n(m.places)} so far.`];
  if (s.imagine && S.t < s.imagine.e + 1) return dreamSays(s.imagine);
  const lazy = S.people.filter(p => p.is === 'sleeps'), asks = S.people.filter(p => p.is === 'needs'), jam = S.people.find(p => p.is === 'jams'), turned = S.people.find(p => app.flyers.get(p.name)?.turn), held = app.pinned ? openOnes(S) : [], gate = held.find(h => h.kind === 'gate' && S.t - (s.mood(h.p.who, S.t)?.t ?? -99) < 20); if (turned) return [`${turned.name} takes a new form.`, `Its model is ${mindName(app.flyers.get(turned.name).turn.to)} now.`];
  if (asks.length) return [`${asks[0].name} has a question for you.`, 'You find it in its own window. Until you answer, it stands still.'];
  if (lazy.length && S.t - lazy[0].at < 600) return [`${lazy.map(p => p.name).join(' and ')} fell asleep on the way.`, s.calm.get(lazy[0].name) ? 'You let it rest.' : new Set(lazy.map(p => p.gear)).size > 1 ? 'The watchman wakes each of them as its gear says.' : waking(lazy[0].gear)];
  const leans = S.people.find(p => p.is === 'leans'); if (leans && !jam) return [`${leans.name} lets its helpers work.`, 'There is more to do meanwhile. The watchman tells it so.'];
  if (jam) return [`${jam.name} stands in a jam.`, 'A question holds the road, and it need not. The marshal clears it.'];
  if (gate) return [`“${gate.p.title}” waits for your yes.`, 'There is no way back from there. Everything else goes on.'];
  const last = s.notes.findLast(x => x.t <= S.t && ['arrive', 'block', 'back', 'note', 'upgrade'].includes(x.op)), g = last && S.g.places.get(last.id)?.title, verb = { arrive: 'reached', block: 'is stuck at', back: 'turned back from', upgrade: 'improved' }[last?.op];
  const summary = `${m.reached} of ${m.places} reached, ${m.driving} on the road${m.waiting ? `, ${m.waiting} waiting` : ''}${m.blocked ? `, ${m.blocked} blocked` : ''}${m.refused ? `, ${m.refused} you said no to` : ''}.`;
  const active = S.people.filter(p => p.label && p.text).sort((a, b) => b.at - a.at)[0];
  if (active && (!last || last.t <= active.at || last.kind === 'tool')) return [summary, active.name + ' · ' + active.text];
  return [summary, last ? (g ? `${last.who} ${verb} "${g}". ${last.text.replace(/^Better now: /, '')}` : last.text) : ''];
}

const gearing = id => { const g = el('i', { className: 'gearing', textContent: GEARS_LOOK[id].letter, title: `Gear: ${GEARS_LOOK[id].name}` }); g.style.background = GEARS_LOOK[id].color; return g; };
function crew(S) {
  const box = $('#crew'), look = app.world.look, key = S.people.map(p => [p.name, partsAt(S.story, p.name, S.t).filter(q => q.lasts && q.e == null).length, p.is, p.place, p.text, p.gear, S.story.gear?.get(p.name)?.dressed, ago(S.t - p.at), app.world.id, S.kind].join()).join('|'); if (key === app.crewed) return; app.crewed = key; box.hidden = !S.people.length;
  if (box.children.length !== S.people.length) box.replaceChildren(...S.people.map(() => el('button', {}, Object.assign(el('canvas'), { width: 68, height: 80 }), el('b'), el('p'))));
  S.people.forEach((p, i) => {
    const row = box.children[i], place = S.g.places.get(p.place), { i: m, list } = mindOf(S, p.name); row.onclick = () => meet(p.name); row.title = p.text || ''; figureOf(row.firstChild.getContext('2d'), S, p.name, beingFor(S, p.name, list[m]?.model || ''), p);
    row.children[1].replaceChildren(p.name + ' ', el('span', { textContent: { sleeps: 'asleep', waits: 'waiting', jams: 'in a jam', needs: 'needs you', leans: 'lets its helpers work', gone: 'closed', done: 'done' }[p.is] || (place ? `→ ${place.title}` : p.fresh ? '' : 'resting'), dir: 'auto' }), ...(S.story.about?.[p.name]?.session ? [gearing(p.gear)] : []));
    row.children[2].replaceChildren(p.text ? `${p.text} ` : 'Nothing yet ', el('i', { textContent: p.at ? ago(S.t - p.at) : '' }));
    const runs = partsAt(S.story, p.name, S.t).filter(q => q.lasts && q.e == null), sig = runs.map(q => q.b).join(); if (row.dataset.runs !== sig) { row.dataset.runs = sig; row.querySelector('.runs')?.remove(); if (runs.length) { const box_ = el('span', { className: 'runs' }); box_.innerHTML = [...new Set(runs.map(q => q.b))].map(b => blocks.by.get(b)?.icon ? svg(blocks.by.get(b)) + `<small>${runs.filter(q => q.b === b).length}</small>` : '').join(''); row.append(box_); } }
  });
}

/* what an agent reports while it works, and what the guides note down: seen at once, but nothing that would have to be drawn faster */
const QUIET = new Set(['step', 'wait', 'state', 'told', 'wake', 'note', 'crew', 'calm']);
// A stream receipt only says which revision reached a visible live frame.
// It cannot attest that a human or agent inspected the picture.
function reportLiveFrame(stream) {
  if (wayzSnapshot || /HeadlessChrome/i.test(navigator.userAgent)) return;
  let revision = 0, last = -Infinity, seq = 0, pending = false;
  const controller = new AbortController();
  function send(visible) {
    fetch('/view-receipt', {
      method:'POST', keepalive:true, headers:{'X-Wayz-Key':window.LIVE},
      body:JSON.stringify({map:app.board, stream, seq:++seq, visible, revision})
    }).catch(() => {});
  }
  function hide() {
    if (revision) send(false);
    revision = 0;
    last = -Infinity;
  }
  addEventListener('pagehide', hide, {signal:controller.signal});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hide();
  }, {signal:controller.signal});
  function active(story) {
    return document.visibilityState === 'visible' && !frameElement?.classList.contains('next') &&
      story.board && app.board === story.id && app.pinned && !app.streamOffline &&
      app.tracking !== 'Paused' && !app.faults && !window.IncomingDemo?.visible() &&
      typeof LoveDrive !== 'undefined' && LoveDrive.log.frames > 0 && LoveDrive.log.graphs > 0;
  }
  return {
    close() { controller.abort(); hide(); },
    painted(story, at) {
      if (!active(story)) return hide();
      if (pending || at - last < (revision === story.last ? 10000 : 250)) return;
      // The next frame runs after paint. A newer event needs its own draw.
      const drawn = story.last;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        if (controller.signal.aborted || story !== app.story || drawn !== story.last || !active(story)) return;
        last = at;
        revision = drawn;
        send(true);
      });
    }
  };
}

if (window.LIVE) {
  let lost = 0;
  const listen = () => {
    const looks = app.board || kept?.board || (startBoard ? decodeURIComponent(startBoard) : ''), from = new EventSource(`events?key=${window.LIVE}&page=${app.page || ''}&map=${encodeURIComponent(looks)}`);
    from.onmessage = e => {
      mapClock.wake();
      const d = JSON.parse(e.data); lost = 0; app.streamOffline = false;
      if(d.version&&parent!==window){
        try{parent.wayzVersion?.(window,d.version);}catch{/* Only the local page shell can receive version updates. */}
      }
      if (d.map) {
        const s = app.boards.get(d.map) || app.boards.set(d.map, new Live(d.map)).get(d.map), words = s.take(d.events); if (d.events.some(e => !QUIET.has(e.o.op))) app.news = performance.now();
        if (app.story === s) { if (words) { const at = app.t, held = app.pick; begin(s, at, true); app.pick = held; if (app.pinned) $('#talk').scrollTo({ top: 1e6, behavior: 'smooth' }); } else s.graphs.size > 40 && s.graphs.clear(); }
        if (app.opened) listMaps();
      }
      if ('tracking' in d || d.map) {
        if ('tracking' in d) {
          const wasPaused = app.tracking === 'Paused';
          app.tracking = d.tracking;
          app.projectUrl = d.project || '';
          if (app.story?.board) {
            if (app.pinned && wasPaused && d.tracking === 'Following') setPlaying(true);
            speed();
          }
        }
        refreshActivity();
      }
      if (d.now) { app.pulse = d.now; const was = app.planning; app.planning = d.planning; if (JSON.stringify(was) !== JSON.stringify(d.planning)) app.news = performance.now(); const w = app.waiting; if (w && was[w] === '' && d.planning[w]) { $('#status').textContent = d.planning[w] === 'done' ? ($('#words').classList.contains('asked') ? '' : 'Say more, and this map changes.') : d.planning[w]; app.waiting = ''; app.marked = ''; } }
      if (d.voice) window.hearVoice?.(d.voice);
      if (d.blocks) takeBlocks(d);
      if (d.with) takeParts(d);
      if (d.pace || d.lying) takePace(d);
      if (d.launch) hearLaunch(d.launch);
      if (d.lying) picks.lying = d.lying;
      if (wayzSnapshot && d.can) d.can = d.can.filter(cap => cap === 'follow');
      if (d.can?.includes('follow')) {
        document.body.classList.add('following');
        $('#say').placeholder = 'Add a change. The agent gets it';
        $('#send').textContent = 'Add to map';
      }
      if (d.can || d.ready || 'waits' in d) hearServer(d);
      if (d.viewStream) {
        app.receipt?.close();
        app.receipt = reportLiveFrame(d.viewStream);
      }
      if (d.ready) { app.opened = true; listMaps(); app.first?.(); }
    };
    from.onerror = () => { app.streamOffline = true; if (from.readyState === 2) { from.close(); setTimeout(listen, Math.min(5000, 400 * ++lost)); } };
  };
  addEventListener('DOMContentLoaded', listen);
  $('#mine').hidden = false;
  $('#say').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#mine').requestSubmit(); } };
  $('#fresh').onclick = () => { freshly(); $('#say').focus(); };
  let submission;
  $('#mine').onsubmit = async e => {
    e.preventDefault(); const text = $('#say').value.trim(); if (!text || $('#send').disabled) return; $('#send').disabled = true; $('#status').textContent = 'Thinking…';
    try {
      const into = app.story.board && !app.fresh ? app.board : '';
      if(submission?.text!==text||submission.map!==into)submission={text,map:into,requestId:crypto.randomUUID()};
      const r=await fetch('say?key='+window.LIVE,{method:'POST',body:JSON.stringify(submission)}), d=await r.json();
      if(!r.ok)throw new Error(d.error);
      submission=null;
      $('#say').value = ''; app.fresh = false; if (!d.local) { app.waiting = d.map; app.planning[d.map] = ''; }
      for (let i = 0; i < 40 && !app.boards.has(d.map); i++) await new Promise(done => setTimeout(done, 100)); if (app.board !== d.map || app.example !== 'live') show(d.map); app.pinned = true; speed(); $('#fresh').hidden = false; $('#status').textContent = '';
    } catch (why) { $('#status').textContent = `That did not work: ${String(why.message).slice(0, 400)}. Try again.`; }
    $('#send').disabled = false;
  };
}

/* what a new version of this page needs to go on exactly where this one was (index.html) */
function freshly() { app.fresh = true; $('#fresh').hidden = true; $('#status').textContent = 'The next words open a new map.'; }
/* what he typed while the new version was getting ready behind this one: taken over at the very last moment, letter by letter */
window.wayzLast = () => { const say = $('#say'), own = $('#card .own input'), a = document.activeElement; return { draft: say.value, at: [say.selectionStart, say.selectionEnd], typing: a === say, own: own?.value, writes: a === own, fresh: !!app.fresh }; };
/* the old page in front of this one, as long as this one is still out of sight */
function before_() { try { return [...parent.document.querySelectorAll('iframe')].find(f => f.contentWindow !== window && f.contentWindow?.wayzLast) || null; } catch { return null; } }
function takeOver() {
  const old = before_(); if (!old) return;
  const w = old.contentWindow, theirs = w.document.querySelector('#say'), say = $('#say'); let k = w.wayzLast();
  const same = () => { if (say.value !== theirs.value) say.value = theirs.value; if (k.fresh && !app.fresh) freshly(); const own = $('#card .own input'); if (own && k.own != null) own.value = k.own; };
  const step = () => { if (!old.isConnected) return; k = w.wayzLast(); same(); requestAnimationFrame(step); }; step();
  // the keyboard changes hands in the very moment the old one goes, with its last letter: never before, or letters land where nobody sees them
  addEventListener('focus', () => { same(); if (k.typing) { say.focus(); const n = theirs.value.length === k.draft.length ? k.at : [theirs.selectionStart, theirs.selectionEnd]; say.setSelectionRange(...n); } else if (k.writes) $('#card .own input')?.focus({ preventScroll: true }); }, { once: true });
}
window.wayzState = () => ({ streets: window.geography?.rainbowView?.(), page: app.page, timeline: driveTimeline.snapshot(), voice: typeof voice === 'object' ? { mode: voice.mode, state: voice.state, turns: voice.turns } : null, goto: app.goto, world: app.world.id, example: app.example, board: app.board, kind: app.kind, t: app.t, pinned: app.pinned, playing: app.playing, speed: app.speed, follow: app.follow, pick: app.pick, who: app.who, guide: app.guide, asked: app.asked, own: $('#card .own input')?.value || '', writes: !!document.activeElement?.closest?.('.own'), card: $('#card').scrollTop, now: app.now, flyers: [...app.flyers], flock: { n: flock.n, story: flock.story, out: [...flock.out] }, berths: [...berths], minds: [...app.boards].map(([id, s]) => [id, [...s.minds]]), index: !$('#index').hidden, want: $('#want')?.value, draft: $('#say').value, fresh: !!app.fresh, typing: document.activeElement === $('#say'), scroll: $('#talk').scrollTop, cams: [...app.cams].map(([k, c]) => [k, { x: c.x, y: c.y, k: c.k, free: c.free }]), pos: [...app.pos] });

/* what was half typed on a card, and how far it was read: only once the card is there again */
function goOn(k) { const own = $('#card .own input'); app.unfinished = null; if (k.own && own) own.value = k.own; if (k.writes && own && !before_()) own.focus({ preventScroll: true }); $('#card').scrollTop = k.card || 0; }

/* ── every frame ────────────────────────────────────────────────────────── */

function fit() { const d = Math.min(2, devicePixelRatio || 1); for (const c of [canvas, over]) { c.width = innerWidth * d; c.height = innerHeight * d; c.getContext('2d').setTransform(d, 0, 0, d, 0, 0); } }
addEventListener('resize', fit); fit();
// Only the map owns this clock. Keep the stream and other animation callbacks
// independent. A pinned live drive can be playing with no motion to paint.
let before = performance.now();
const mapClock = (() => {
  let started = false, pending = null, timer = null, until = 0, hidden = false;
  const shell = window.frameElement;
  const suspended = () => hidden || document.hidden || shell?.inert;
  function stop() {
    clearTimeout(timer); timer = null;
    if (pending !== null) cancelAnimationFrame(pending);
    pending = null;
  }
  function wake(ms = 0) {
    if (!started || suspended()) return;
    if (ms > 0) until = Math.max(until, performance.now() + ms);
    clearTimeout(timer); timer = null;
    if (pending === null) pending = requestAnimationFrame(frame);
  }
  function visibility() {
    stop();
    if (!suspended()) wake();
  }
  function rest() {
    timer = null;
    if (suspended()) return;
    const s = app.story;
    // Advance wall-time labels without redrawing the street or advancing a
    // paused playhead. Periodically renew the live view receipt after paint.
    if (performance.now() - before >= 10000 || app.last?.story !== s) return wake();
    try {
      if (window.wayzHome?.active()) wayzHome.tick(app.last);
      else if (s.board && app.pinned && app.tracking !== 'Paused') {
        if (s.routes || window.director?.due?.()) return wake();
        s.end = app.t = Math.max(.01, s.now());
        driveTimeline.paint({story:s, t:app.t});
      }
    } catch { return wake(); }
    if (pending === null) timer = setTimeout(rest, 1000);
  }
  function next(at) {
    if (suspended() || pending !== null || window.IncomingDemo?.visible()) return;
    if (!window.wayzHome?.active() &&
        (at < until || app.live?.busy || (app.playing && !pinned()) ||
         window.mapMotion?.animating?.() || app.last?.gliding || app.last?.moving || app.last?.settling || app.unfinished)) return wake();
    if (app.story?.board || window.wayzHome?.active()) timer = setTimeout(rest, 1000);
  }
  // Programmatic navigation and asynchronous data also use these two stamps.
  for (const key of ['touched','news']) {
    let value = app[key] || 0;
    Object.defineProperty(app, key, {enumerable:true, configurable:true,
      get: () => value, set(v) { value = v; wake(key === 'news' ? 350 : 0); }});
  }
  for (const type of ['pointermove','pointerdown','pointerup','pointercancel','wheel','keydown',
      'keyup','click','input','change','resize','focus','hashchange','popstate','pageshow']) {
    addEventListener(type, () => { app.touched = performance.now(); }, {capture:true, passive:true});
  }
  document.addEventListener('visibilitychange', visibility);
  addEventListener('pagehide', stop);
  if (shell) new MutationObserver(visibility).observe(shell,{attributes:true,attributeFilter:['inert']});
  if (window.IntersectionObserver) new IntersectionObserver(([entry]) => {
    hidden = !entry.isIntersecting; visibility();
  }).observe(document.documentElement);
  return {wake, next, begin() { pending = null; return !suspended(); }, start() { started = true; wake(350); }};
})();
function picture_(at) {
  // Keep consuming events, but don't move the camera, playhead or render
  // a second full canvas behind the modal. Pinned maps catch up on return.
  if(app.last && window.IncomingDemo?.visible()){before=at;return;}
  if (window.wayzHome?.active() && app.last && app.story === app.last.story) {
    before = at; wayzHome.tick(app.last); return;
  }
  const dt = Math.min(.1, Math.max(0, (at - before) / 1000)); before = at; app.now += dt;
  if (app.live?.busy && app.live.t0) app.t = app.live.base + (performance.now() - app.live.t0) / 1000;
  else if(!window.stationZoom?.active())driveTimeline.advance(dt);
  if(app.story.routes){sharedRoutes.frame(dt);return;}
  if (app.story.board) {
    const s = app.story, paused = app.tracking === 'Paused';
    const last = paused && s.events.length ? s.events.at(-1).t - s.t0 : s.now();
    s.end = Math.max(.01, last);
    app.t = app.pinned ? s.end : Math.min(app.t,s.end);
    if (paused && app.pinned && app.playing) setPlaying(false);
    if (s.chapters[0]) s.chapters[0].e = s.end;
  }
  const S = app.last = moment(dt);
  // Keep live events and camera movement current. Skip the obscured street
  // renderer only when the opt-in projection has painted a complete frame.
  if (!app.unfinished && window.geography?.covered?.()) return;
  landmarks.paint(S);
  if(window.stationZoom?.active()&&stationZoom.paint(S)){
    app.world.draw(ctx,S);octx.clearRect(0,0,S.w,S.h);return;
  }
  window.RoadGuide?.paint(S);
  if(!S.story.board)window.RoadGuide?.perch(0,0,false);
  projectRoute.paint(S);
  app.world.draw(ctx, S); roadDust(ctx, S); window.RequestMotion?.draw(ctx,S); if (S.says.length) { S.enter(ctx); for (const b of S.says) bubble(S, ctx, ...b); S.leave(ctx); } fly(S); if (S.story.board) { halt(S, octx); guides(S, octx); crew(S); stops(S); levelsNow(S, octx); } cards(S); paces(S); if (app.unfinished) goOn(app.unfinished); paintWords(S); race(S); bill(S);
  const [b, more] = caption(S); if (app.said !== b + more) { app.said = b + more; $('#caption b').textContent = b; $('#caption span').textContent = more; }
  $('#tiers').hidden = S.story.board || !(S.story.driveStart && S.t >= S.story.driveStart);
  driveTimeline.paint(S);
  landmarks.position(S);
  window.director?.paint(S);
  window.waypointLayers?.paint(S);
  window.wayzNav?.paint(S);
  const starGoal=S.story.board&&app.pinned&&window.director?.star().goal;
  const goal=starGoal?'★ '+starGoal:S.g.goal;
  const head = S.g.title + '|' + goal; if (app.head !== head) { app.head = head; $('#sign h1').textContent = S.g.title; $('#sign p').textContent = goal; $('#sign').dir = RTL.test(goal) ? 'rtl' : 'ltr'; $('#sign').hidden = !S.g.title; }
  app.receipt?.painted(S.story, at);
}
/* The heartbeat of the page. Retry a failed paint on the next frame */
function frame(at) {
  if (!mapClock.begin()) return;
  try { picture_(at); } catch (why) {
    mapClock.wake();
    app.faults = (app.faults || 0) + 1; if (app.fault !== why.message) { app.fault = why.message; console.error('one picture was left out:', why); }
    for (const c of [ctx, octx]) for (let i = 0; i < 60; i++) c.restore();                 // whatever was half drawn is closed again
  }
  mapClock.next(at);
}

const [startWorld, startExample, boardLink, startPanel, startRoutes] = location.hash.slice(1).split('/');
const startBoard = /^agent-wa(?:ze|yz)$/.test(boardLink) ? 'agent-wayz' : boardLink;
let kept = null; if (!wayzSnapshot) try { kept = JSON.parse(sessionStorage.getItem('wayz') || 'null'); } catch { /* starts afresh */ }
function start() {
  // A stale handover must never apply another board's clock or selection.
  if(kept && startBoard && kept.board!==decodeURIComponent(startBoard))kept=null;
  const k = kept, world = k?.world || startWorld; setWorld(WORLDS.some(w => w.id === world) ? world : 'streets');
  const example = k?.example || (window.LIVE && app.boards.size ? 'live' : startExample || 'cart'), board = [k?.board, startBoard && decodeURIComponent(startBoard), newest()].find(b => app.boards.has(b));
  if (example === 'live' && board) { app.board = board; show(board, k && !k.pinned && k.timeline?.replay ? k.t : undefined); } else load(MAPS[example] ? example : 'cart', k?.t || 0);
  if (k) {
    app.kind = k.kind; markKind(); app.speed = k.speed; app.follow = k.follow; app.goto = k.goto || ''; setPlaying(k.playing); speed(); $('#say').value = k.draft || ''; if (k.fresh) freshly(); if (k.typing && !before_()) $('#say').focus();
    for (const [id, c] of k.cams) app.cams.set(id, Object.assign(new Camera(), c, { ready: true })); app.pos = new Map(k.pos); app.now = k.now || 0; app.flyers = new Map(k.flyers); if (k.flock) Object.assign(flock, k.flock, { out: new Map(k.flock.out) }); for (const [who, b] of k.berths || []) berths.set(who, b); for (const [id, list] of k.minds || []) { const s = app.boards.get(id); if (s) s.minds = new Map(list); } app.flown = new Set(app.story.ops.filter(o => o.t < app.t)); app.scrolled = 0; $('#talk').scrollTop = k.scroll; if (k.pick) pick(k.pick); if (k.who) meet(k.who); if (k.guide) visit(k.guide); app.goto = k.goto || ''; app.asked = k.asked || ''; app.unfinished = k; if (k.index) { openIndex(true); if (k.want && $('#want')) $('#want').value = k.want; }
  } else setPlaying(!matchMedia('(prefers-reduced-motion: reduce)').matches);
  // Only swap in a complete first frame, including Home and its navigation.
  document.fonts.load('600 16px Rubik').finally(()=>requestAnimationFrame(t=>{
    before = t; app.touched = t; picture_(t);
    document.documentElement.classList.remove('wayz-loading','wayz-delayed');
    mapClock.start();
    if(parent!==window){takeOver();parent.postMessage('ready', OURS);}
  }));
}
// The event stream may be ready well before the last script, or take seconds
// to arrive. Neither case should expose a different drive or a sample map.
function bootWayz(){
  if(!window.LIVE||app.opened){start();return;}
  const late=setTimeout(()=>document.documentElement.classList.add('wayz-delayed'),2500);
  app.first=()=>{clearTimeout(late);app.first=null;start();};
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bootWayz,{once:true});
else bootWayz();
