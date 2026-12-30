/* The cards beside the map: a place, an agent or a guide up close; and the short list of what waits for the person. A card is made of parts, and only a part
   that changed is made again, so that a button under the finger stays the one it was. */
'use strict';

function renew(box, parts) {
  const had = new Map([...box.children].map(e => [e.dataset.part, e])); let after = null;
  for (const [id, key, make] of parts.filter(Boolean)) {
    const now = JSON.stringify(key); let e = had.get(id); had.delete(id);
    if (!e || e.made !== now) {
      const fresh = el('section', {}, ...make().filter(Boolean)); fresh.dataset.part = id; fresh.made = now;
      if (e) { const all = q => [...q.querySelectorAll('button, input')], n = all(e).indexOf(document.activeElement); e.replaceWith(fresh); if (n >= 0) all(fresh)[n]?.focus({ preventScroll: true }); } e = fresh;
    }
    if ((after ? after.nextElementSibling : box.firstElementChild) !== e) after ? after.after(e) : box.prepend(e); after = e;
  }
  for (const e of had.values()) e.remove();
}

const AUTO = { dir: 'auto' }, spanOf = s => ago(s).replace(' ago', '').replace('now', 'a few seconds');
const clockAt = (story, t) => new Date((story.t0 + t) * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const count = n => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : Math.round(n || 0).toLocaleString('en');
const head = text => el('h3', { textContent: text }), para = (text, className = '') => el('p', { ...AUTO, className, textContent: text });
const closing = () => el('button', { className: 'close', innerHTML: ICON.close, ariaLabel: 'Close', onclick: () => shut() });
function shut() { app.who = app.guide = ''; pick(''); }
/* a sign of the map as a small picture; all signs are drawn on 88 by 88 */
function picture(draw, w = 44, h = w) { const cv = Object.assign(el('canvas', { className: 'picture' }), w === h ? { width: 88, height: 88 } : { width: w * 2, height: h * 2 }); cv.style.cssText = `width:${w}px;height:${h}px`; draw(cv.getContext('2d'), app.world.look); return cv; }
const acts = (...list) => el('div', { className: 'acts' }, ...list.filter(Boolean));
const signFor = id => SIGNS.find(s => s.id === id)?.draw || (() => {});

/* What the person decides goes to the server at once; the map, and so the card, changes when it is written down there */
async function decide(path, body, button) {
  const all = [...button.closest('section, form').querySelectorAll('button')]; for (const b of all) b.disabled = true; app.asked = '';
  try { app.asked = [].concat((await post(path, { map: app.story.id, ...body })).told || []).join(' '); } catch (why) { app.asked = `That did not work: ${why.message}`; }
  setTimeout(() => { for (const b of all) b.disabled = false; }, 900); app.touched = performance.now();
}
const act = (text, path, body, className = '') => el('button', { className: 'act ' + className, textContent: text, onclick: e => decide(path, body, e.target) });

/* how soon the watchman comes, by gear: the seconds are those of crew.GEARS */
const WAKES = { park: 0, low: 600, normal: 90, high: 45, full: 20 };
const waking = (gear, s = WAKES[gear]) => !s ? 'It is parked, so nobody wakes it.' : s < 60 ? 'The watchman wakes it in a moment.' : `In this gear the watchman comes after ${s < 120 ? `${s} seconds` : `${s / 60} minutes`}. “Wake it”, on its card, does it now.`;

/* ── what waits for the person ──────────────────────────────────────────── */

function answers(id, q) {
  return el('div', { className: 'answers' }, ...q.options.map((o, i) => { const b = el('button', { ...AUTO, onclick: e => decide('answer_question', { id, text: o, asked: q.text }, e.currentTarget) }, el('i', { textContent: 'ABCD'[i] }), el('span', { ...AUTO, textContent: o })); if (o === q.best) { b.className = 'best'; b.title = 'It goes on with this one until you choose'; } return b; }));
}
/* who stands still until the person answers in its own window, then the gates somebody has come to, then the open questions */
function openOnes(S) {
  const by = (a, b) => a.t - b.t, gates = [], asks = [], needs = (S.people || []).filter(p => p.is === 'needs').map(p => ({ kind: 'needs', p, t: p.at }));
  for (const p of S.places) {
    const sign = S.sign(p.id); if (gated(S, p) && !sign.no && p.needs.every(d => S.story.over(d, S.t))) gates.push({ kind: 'gate', p, t: S.story.born(p.id) });
    if (sign.question) asks.push({ kind: 'ask', p, q: sign.question, t: sign.question.t });
  }
  return [...needs.sort(by), ...gates.sort(by), ...asks.sort(by)];
}
function asking(S) {
  const box = $('#asks'), list = S.story.board && app.pinned ? openOnes(S) : []; box.hidden = !list.length; $('#words').classList.toggle('asked', !!list.length); if (!list.length) { if (box.firstChild) box.replaceChildren(); return; }
  const go = p => () => { pick(p.id); app.goto = p.id; S.cam.free = false; }, to = p => () => { meet(p.name); app.goto = p.place || p.rests || ''; S.cam.free = false; };
  renew(box, [['head', list.length, () => [el('h2', {}, list.length === 1 ? 'A question for you' : 'Questions for you', el('span', { textContent: list.length > 1 ? list.length : '' }))]],
    app.asked.startsWith('That did not work') && !app.pick && !app.who && ['asked', app.asked, () => [para(app.asked, 'when')]],
    ...list.map(({ kind, p, q }) => kind === 'needs'
      ? ['needs' + p.name, [p.name, app.world.id, S.kind, S.story.gear?.get(p.name)?.dressed], () => [el('div', { className: 'ask' }, picture(c => figureOf(c, S, p.name, beingFor(S, p.name, mindOf(S, p.name).list[mindOf(S, p.name).i]?.model || ''), p, 32, 38), 32, 38), el('div', {}, el('p', { ...AUTO, className: 'what', textContent: `${p.name} stands still` }), para('It asks you, in its own window', 'when')), el('button', { textContent: 'Look', title: 'Show who it is, and where', className: 'first', onclick: to(p) }))]]
      : kind === 'gate'
      ? ['gate' + p.id, [p.title, p.who, p.oneway_why, app.world.id], () => [el('div', { className: 'ask' }, picture(signFor('oneway'), 32), el('div', {}, el('p', { ...AUTO, className: 'what', textContent: p.title }), para(p.who ? `${p.who} waits for your yes` : 'Waits for your yes', 'when')), el('button', { textContent: 'Look', title: 'Show it, with Yes and No', className: 'first', onclick: go(p) }))]]
      : ['ask' + p.id, [p.title, q.text, q.options, q.best], () => [el('div', { className: 'ask' }, picture(signFor('signpost'), 32), el('div', {}, el('button', { ...AUTO, className: 'where', textContent: p.title, title: 'Show this waypoint', onclick: go(p) }), para(q.text, 'what'))), answers(p.id, q)]])]);
}

/* ── a place ────────────────────────────────────────────────────────────── */

const PLACE = { mapped: 'Not begun', driving: 'On the road', blocked: 'Blocked', arrived: 'Reached' };
function pick(id, n) {
  const card = $('#card'); app.who = ''; app.guide = ''; app.pick = id; app.asked = app.goto = ''; if (id) openIndex(false); app.hot.clear(); card.hidden = !id; if (!id) return;
  const p = app.story.graph(app.t).places.get(id); if (!p) return pick(''); for (const k of n ? [n] : [...p.said, ...p.meant]) app.hot.add(k);
  if (app.last) placing(app.last); card.scrollTop = 0; app.touched = performance.now(); app.spans.get(n || p.said[0] || p.meant[0])?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
function placing(S) {
  const s = S.story, g = s.graph(S.t), p = g.places.get(app.pick); if (!p) return pick(''); const card = $('#card'), id = p.id, live = s.board, sign = S.sign(id), life = s.place(id, S.t), now = live && app.pinned, q = sign.question;
  const words = k => app.spans.get(k)?.textContent || '', plan = (g.plan ||= schedule(g, o => WORK[o.size])).times, me = plan.get(id), beside = me ? [...plan].filter(([o, r]) => o !== id && r.s < me.e - .01 && r.e > me.s + .01).map(([o]) => o) : [], quotes = [...p.said.map(k => [k, 'said']), ...p.meant.map(k => [k, 'meant'])];
  const some = (title, ids) => { const list = ids.map(d => g.places.get(d)).filter(Boolean); return list.length && [title, [id, list.map(o => o.title)], () => [head(title), el('div', { className: 'places' }, ...list.slice(0, 9).map(o => el('button', { ...AUTO, textContent: o.title, onclick: () => pick(o.id) })), ...(list.length > 9 ? [para(`and ${list.length - 9} more`, 'when')] : []))]]; };
  const who = life.who || p.who, no = live && s.refused(id, S.t), state = no ? 'You said no' : life.state === 'driving' && life.waits ? 'Waiting' : gated(S, p) && life.state !== 'blocked' ? 'Waits for your yes' : PLACE[life.state], read = live ? s.read(id, S.t) : null, doing = life.state !== 'mapped' && s.trips?.get(id)?.findLast(x => x.t <= S.t)?.text || '';
  renew(card, [
    ['title', [id, p.title, p.do], () => [closing(), el('h2', { ...AUTO, textContent: p.title }), p.do && p.do !== p.title && para(p.do)]],
    live && ['state', [id, state, who, doing], () => [el('p', { className: `state ${life.state}${gated(S, p) || no ? ' held' : ''}` }, el('i'), state + (who ? ', ' : ''), who ? (s.crew.includes(who) ? el('button', { className: 'link', textContent: who, onclick: () => meet(who) }) : who) : ''), doing && para(doing, 'when')]],
    live && window.wayzRainbow?.returnPart?.(id,s),
    live && window.stationZoom && ['station',id,()=>[stationZoom.button(id)]],
    live && levelPart(p),
    live && landmarks.card(id),
    read?.details && ['clarifications',[id,read.details],()=>[head('Effective instructions'),para(read.details)]],
    p.oneway && live && life.state !== 'arrived' && ['gate', [id, read, sign.yes, sign.no, now, app.world.id], () => [el('div', { className: 'fact' }, picture(c => { signOneWay(c, 39, 73, 1.22, .5, { held: !sign.yes }); if (sign.no) refused(c, 39, 73, 1.22); }), el('div', {}, el('b', { textContent: 'There is no way back from here.' }), p.oneway_why && para(p.oneway_why))),
      sign.yes ? para(`You said yes at ${clockAt(s, sign.yes)}. It counts for this step as it stands here.`, 'when') : sign.no ? para(`You said no${sign.no === 'no' ? '' : `: ${sign.no}`}. The rest goes on without it.`, 'when') : null,
      now && acts(!sign.yes && act('Yes, do it', 'yes', { id, read }, 'yes'), !sign.no && act(sign.yes ? 'Take the yes back' : 'No, leave it', 'no', { id, text: sign.yes ? 'The yes was taken back' : 'no' }, 'no'))]],
    no && !p.oneway && ['no', [id, read, sign.no, now], () => [para(`You said no to this${sign.no === 'no' ? '' : `: ${sign.no}`}. The rest goes on without it.`), now && acts(act('Do it after all', 'yes', { id, read }))]],
    q && ['question', [id, q.t, q.text, now, app.world.id], () => [el('div', { className: 'fact' }, picture(c => signQuestion(c, 44, 78, 1.55, 0, { options: q.options.length })), el('div', {}, el('b', { ...AUTO, textContent: q.text }), para(p.oneway ? `${q.by} waits here for your answer.` : q.best ? `It goes on with “${q.best}” until you choose.` : 'The rest goes on meanwhile.', 'when'))),
      now ? answers(id, q) : para(q.options.join(' · '), 'when'), now && el('form', { className: 'own', onsubmit: e => { e.preventDefault(); const t = e.target.elements[0].value.trim(); if (t) decide('answer_question', { id, text: t, asked: q.text }, e.target.elements[1]); } }, el('input', { ...AUTO, placeholder: 'Or in your own words', ariaLabel: 'Your own answer' }), el('button', { type: 'submit', textContent: 'Answer' }))]],
    app.asked && ['asked', app.asked, () => [para(app.asked, 'when')]],
    sign.answered && ['answered', [id, sign.answered.t], () => [head('You were asked'), sign.answered.question && para(sign.answered.question.text), para(`${sign.answered.by === 'you' ? 'Your answer' : `${sign.answered.by} settled it`}: ${sign.answered.text}`, 'given')]],
    sign.upgrades && ['upgrades', [id, sign.upgrades, app.world.id], () => [el('div', { className: 'fact' }, picture(c => upgradeBadge(c, 44, 46, 2.5, .1, sign.upgrades)), el('div', {}, el('b', { textContent: sign.upgrades > 1 ? `Made better ${sign.upgrades} times` : 'Made better after it was reached' }), para(sign.upgraded.text)))]],
    now && launching(S, p, life),
    p.done && ['done', [id, p.done], () => [head('Done when'), para(p.done)]],
    quotes.length && ['words', [id, quotes], () => [head('Because you said'), ...quotes.slice(0, 7).map(([k, how]) => el('blockquote', { ...AUTO, className: how, textContent: words(k) })), quotes.length > 7 && para(`and ${quotes.length - 7} more, lit up in the text`, 'when')]],
    some('Waits for', p.needs.filter(d => !live || !s.refused(d, S.t))), live && some('Goes on without', p.needs.filter(d => s.refused(d, S.t))), some('Can be driven beside', beside),
    now && !p.oneway && !no && life.state !== 'arrived' && ['leave', [id, life.state], () => [acts(act('Leave this out', 'no', { id, text: 'no' }, 'no'))]],
    g.ways.get(id) && ['ways', [id, g.ways.get(id), now, life.state, no], () => [head(g.ways.get(id).length > 1 ? 'Roads that lead there' : 'The road there'), el('ul', { className: 'roads' }, ...g.ways.get(id).map((w, i) => el('li', { className: i ? '' : 'taken' }, el('b', { ...AUTO, textContent: w.title }), w.why && para(w.why, 'when'), i ? now && !no && life.state !== 'arrived' && act('Take this road', 'take', { id, way: w.id }) : g.ways.get(id).length > 1 && para('Taken now', 'when'))))]],
  ].filter(Boolean));
}

/* ── an agent ───────────────────────────────────────────────────────────── */

const STATE = { works: 'Working', waits: 'Waiting', sleeps: 'Asleep on the way', jams: 'In a jam', needs: 'Has a question for you', done: 'Everything of its own is reached', gone: 'Its session is closed', '': 'On the map, without a session to look at' };
const HOW = { park: 'Brings its work to a safe point and rests. Nobody wakes it.', low: 'One thing at a time, the cheapest way.', normal: 'Steady work, with high effort.', high: 'Extra high effort, side by side where the road is free.', full: 'The highest effort, as wide as makes sense.' };
const FIGURES = [['turns', 'Turns'], ['tokens', 'Tokens'], ['tools', 'Tool calls'], ['edits', 'File edits'], ['shells', 'Shells'], ['minds', 'Subagents']];

function meet(name, part = '') { app.pick = app.guide = app.asked = app.goto = ''; app.hot.clear(); app.who = name; if (name) openIndex(false); $('#card').hidden = !name; $('#card').scrollTop = 0; app.touched = performance.now(); if (name && app.last) meeting(app.last); if (part) $(`#card [data-part="run${CSS.escape(part)}"]`)?.scrollIntoView({ block: 'start' }); }
function activityRows(work) {
  const rows = work.recent.map(r => {
    const when = new Date(r.at * 1000).toLocaleTimeString([], {hour12:false, hour:'2-digit', minute:'2-digit', second:'2-digit'});
    const duration = r.seconds <= 0 ? '' : r.seconds < .1 ? '<0.1s' : r.seconds.toFixed(1) + 's';
    return el('div', {className:'work-row' + (r.failed ? ' failed' : '')},
      el('time', {textContent:when}), el('span', {textContent:(r.failed ? 'Failed · ' + r.label : activityPast(r.label))}),
      el('small', {textContent:duration}));
  });
  const current = work.phase + (work.count > 1 ? ' · ' + work.count + ' tools' : '');
  return [head('Background activity'), el('div', {className:'work-now'}, el('i'), el('b',{textContent:current}),
    el('time', {textContent:activityClock(work.since)})), ...rows,
    para(work.phase === 'Thinking' ? 'Thinking is inferred between visible actions. Only public activity is shown.' : 'Tool names and timing only. Commands and output stay private.', 'when')];
}
function meeting(S) {
  const s = S.story, a = s.agent(app.who, S.t, S.pulse), name = app.who; if (!a?.name) return shut(); const g = s.gear?.get(name), all = S.with(name), runs = all.filter(p => p.run).sort((p, q) => (p.e == null ? 0 : 1) - (q.e == null ? 0 : 1) || q.s - p.s).slice(0, 4), rest_ = all.filter(p => !p.run).sort((p, q) => q.lasts - p.lasts || q.s - p.s), parts = [...rest_.filter(p => p.b === 'helper'), ...rest_.filter(p => p.b !== 'helper').slice(0, 9)], now = app.pinned, session = !!s.about?.[name]?.session, being = beingFor(S, name, mindOf(S, name).list[mindOf(S, name).i]?.model || '');
  const places = (title, list) => list.length && [title, [name, list.map(p => p.id + p.title)], () => [head(title), el('div', { className: 'places' }, ...list.map(p => el('button', { ...AUTO, textContent: p.title, onclick: () => pick(p.id) })))]];
  const wake = now && ['sleeps', 'waits', 'done'].includes(a.is) && (a.on.length || a.next.length), calm = now && a.is && a.is !== 'gone', fuel = Math.round((g?.fuel || 0) * 100), st = g?.stats, v = g?.speed, face = c => figureOf(c, S, name, being, a, 62, 74), since = st ? Math.max(0, st.since - s.t0) : 0;
  renew($('#card'), [
    ['who', [name, a.is, a.since && spanOf(S.t - a.since), g?.dressed, S.kind, app.world.id, a.own], () => [closing(), el('div', { className: 'who' }, picture(face, 62, 74), el('div', {}, el('h2', { textContent: name }), el('p', { className: 'state ' + a.is }, el('i'), STATE[a.is] + (a.since && a.is !== 'done' ? `, for ${spanOf(S.t - a.since)}` : '')), being.model && para(`${mindName(being.model)}${g?.effort ? `, thinking ${g.effort}` : ''}`, 'when')))]],
    session && ['gear', [name, a.gear, now], () => [el('div', { className: 'gears', role: 'radiogroup', ariaLabel: 'Gear' }, ...Object.entries(GEARS_LOOK).map(([id, l]) => { const b = el('button', { textContent: l.letter, title: `${l.name}. ${HOW[id]}`, ariaLabel: l.name, disabled: !now, onclick: e => id !== a.gear && decide('gear', { name, gear: id }, e.target) }); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', id === a.gear); b.style.setProperty('--g', l.color); return b; })), el('p', { className: 'gearing' }, el('b', { textContent: GEARS_LOOK[a.gear].name + '. ' }), HOW[a.gear])]],
    a.text && ['text', [name, a.is, a.text, a.label], () => [head(a.label || (a.is === 'works' ? 'Right now' : a.is === 'waits' ? 'Waiting for' : 'Where it stands')), para(a.text)]],
    a.work && ['background', [a.work, activityClock(a.work.since)], () => activityRows(a.work)],
    !a.work && a.is === 'works' && a.at && ['when', ago(S.t - a.at), () => [para(ago(S.t - a.at), 'when')]],
    (wake || calm || a.is === 'sleeps') && ['acts', [name, wake, calm, a.calm, a.is], () => [a.is === 'sleeps' && para(a.calm ? 'You let it rest, so nobody wakes it.' : waking(a.gear).replace(/ “Wake it”.*/, ''), 'when'), (wake || calm) && acts(wake && act('Wake it', 'wake', { name }), calm && act(a.calm ? 'It may be woken again' : 'Let it rest', 'put', { by: 'you', ops: [{ op: 'calm', name, on: !a.calm }] }))]],
    app.asked && ['asked', app.asked, () => [para(app.asked, 'when')]],
    windowOf(name),
    places('Its questions for you', a.asks),
    st && ['did', [name, st, Math.round(since)], () => [head(since > 1 ? `Since ${clockAt(s, since)}` : 'Since this map began'), el('div', { className: 'figures' }, ...FIGURES.map(([k, title]) => el('div', { title: k === 'tokens' ? 'Read for the first time, and written. What it read again is not counted' : k === 'turns' ? 'How often it was spoken to and set to work' : '' }, el('b', { textContent: count(st[k]) }), el('span', { textContent: k === 'edits' && st.files ? `Edits in ${st.files} file${st.files === 1 ? '' : 's'}` : title }))))]],
    v && now && a.is !== 'gone' && ['speed', [name, v, a.gear, S.dark], () => [el('div', { className: 'pace' }, picture(c => drawDial(c, 44, 44, 40, 0, { speed: v.level, gear: a.gear, dark: S.dark })), para(v.level > .01 ? `${count(v.tokens_min)} tokens and ${v.tools_min} tool calls a minute` : 'Nothing written in the last three minutes'))]],
    ...runs.map(p => ['run' + p.id, [p.run, p.e, now || Math.floor(S.t)], () => [head('Ultracode'), carpetRow(runAt(S, p)), window.openMinds && able('minds') && acts(el('button', { className: 'act', textContent: 'Look inside', onclick: () => openMinds(s.id, name, p.id) }))]]),
    parts.length && ['with', [name, parts.map(p => [p.id, p.text, p.now, p.e, p.n, p.rests, p.how, p.e == null && spanOf(S.t - p.s)])], () => [head('With it now'), el('ul', { className: 'with' }, ...parts.map(p => { const b = blocks.by.get(p.b), li = el('li', {}, el('i', { className: 'sign' }), el('div', AUTO, el('b', { textContent: (b?.name || p.b) + ' ' }), p.text, ...(p.now ? [para(p.now, 'when')] : []), para([p.model && mindName(p.model), p.rests ? 'resting' : p.how === 'failed' ? 'did not work' : p.e == null ? `for ${spanOf(S.t - p.s)}${p.n ? `, it saw ${p.n}` : ''}` : 'just done'].filter(Boolean).join(', '), 'when'))); if (p.b === 'helper') li.firstChild.append(picture(c => drawBeing(c, { x: 45, y: 80, angle: 0, scale: Math.min(1.7, 66 / FORMS[formOf(p.model)].tall), seed: 1, still: true, asleep: !!p.rests }, 1, app.world.look, beingOf(p, s.own(name))), 30)); else if (b?.icon) li.firstChild.innerHTML = svg(b); if (p.b === 'helper' && window.openMinds && able('minds')) li.lastChild.append(el('button', { className: 'link', textContent: 'Look inside', onclick: () => openMinds(s.id, name, p.id) })); return li; }))]],
    g?.model && ['memory', [fuel, g.folds], () => [head('Memory'), el('div', { className: 'fuel', title: 'How much of its memory is full' }, Object.assign(el('i'), { style: `width:${Math.min(100, fuel)}%` })), para(`${fuel}% full${g.folds ? `, folded into a summary ${g.folds === 1 ? 'once' : `${g.folds} times`}` : ''}`, 'when')]],
    places('On the road to', a.on), places('Stuck at', a.stuck), places('Can leave now for', a.next), places('Waits for your yes', a.gates), places('Later, when others are there', a.held), places('You said no to', a.refused),
    a.notes.length && ['notes', [name, a.notes.map(n => [n.t, ago(S.t - n.t)])], () => [head('Lately'), el('ul', {}, ...a.notes.map(n => el('li', AUTO, el('span', { textContent: ago(S.t - n.t) + ' ' }), n.text)))]],
    a.got.length && [...places(`Reached, ${a.got.length}`, a.got.slice(-14))], a.about && ['about', [name, a.about], () => [head('Its part'), para(a.about)]],
  ].filter(Boolean));
}
/* whoever drives, as a picture on a card or in the list */
function figureOf(c, S, name, being, a, w = 34, h = 40) {
  const W = w * 2, H = h * 2, look = ownLook(app.world.look), f = FORMS[being.form], k = Math.min(H / (f.tall + 9), W / (f.wide * 2 + 16), H / 50); c.clearRect(0, 0, W, H);
  DRIVERS[S.kind](c, S.kind === 'genie' ? { x: W * .54, y: H - 6 * k, angle: 0, scale: k, seed: 1, still: true, asleep: a.is === 'sleeps', sad: a.is === 'jams', being } : { x: W / 2, y: H / 2, angle: 0, scale: W / 32, tier: a.own, seed: 1, k: 1, still: true, road: new Road([[W * .06, H / 2], [W * .84, H / 2]]) }, 1, look);
}

/* ── a guide ────────────────────────────────────────────────────────────── */

function visit(id) { if(id==='rainbowguide')return window.RainbowGuide?.open(); app.pick = app.who = ''; app.hot.clear(); app.guide = id; openIndex(false); $('#card').hidden = !id; $('#card').scrollTop = 0; app.touched = performance.now(); if (id && app.last) visiting(app.last); }
function visiting(S) {
  const g = GUIDES.find(g => g.id === app.guide), s = S.story; if (!g || !s.board) return shut();
  if (g.id === 'roadguide' && window.RoadGuide) return window.RoadGuide.card(S,g);
  const did = g.id === 'surveyor' ? s.messages.filter(m => m.s <= S.t).map(m => ({ t: m.s, name: '', text: `Made waypointz of: ${m.text.replace(/\s+/g, ' ').slice(0, 90)}${m.text.length > 90 ? '…' : ''}` })) : s.helped.filter(h => guideName(h.guide) === g.id && h.t <= S.t), last = did.slice(-9).reverse(), busy = [...flock.out.values()].some(b => b.id === g.id) || g.id === 'surveyor' && app.pinned && app.planning[s.id] === '';
  renew($('#card'), [
    ['who', [g.id, busy, app.world.id], () => [closing(), el('div', { className: 'who' }, picture(signFor(g.id), 62), el('div', {}, el('h2', { textContent: g.name }), el('p', { className: `state ${busy ? 'works' : ''}` }, el('i'), busy ? 'At work' : 'Looks out'))), para(g.meaning)]],
    ['did', [g.id, last.map(h => [h.t, h.name, ago(S.t - h.t)]), did.length], () => last.length ? [head(did.length > 9 ? `Lately, of ${did.length}` : 'Lately'), el('ul', {}, ...last.map(h => el('li', AUTO, el('span', { textContent: ago(S.t - h.t) + ' ' }), h.name && el('button', { className: 'link', textContent: h.name, onclick: () => meet(h.name) }), (h.name ? ': ' : '') + h.text)))] : [para('It had nothing to do on this map so far.', 'when')]],
  ]);
}

/* which card is open, kept up to date */
function cards(S) { if (app.pick) placing(S); else if (app.who) meeting(S); else if (app.guide) visiting(S); if (S.story.board) asking(S); else $('#asks').hidden = true; }
