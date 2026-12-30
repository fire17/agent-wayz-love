/* Dictating, and talking with the map. The ear and the voice are realtalk's, running beside this page (agentwayz/voice.py); here are the two buttons, the words
   as they come, and what the voice may do with the screen. */
'use strict';

const voice = { mode: 'off', state: {}, turns: [], level: 0, base: '', current: '', skip: '', sent: '' };
app.page = kept?.page || Math.random().toString(36).slice(2, 10);

const MIC = '<svg viewBox="0 0 20 20"><rect x="7.2" y="2.5" width="5.6" height="9.5" rx="2.8"/><path d="M4.200 9.500a5.800 5.800 0 0 0 11.600 0M10 15.300v2.500"/></svg>', WAVE = '<svg viewBox="0 0 20 20"><path d="M3 8.500v3M6.500 5.500v9M10 3v14M13.500 6v8M17 8.500v3"/></svg>';

const post = (path, body) => fetch(`${path}?key=${window.LIVE}`, { method: 'POST', body: JSON.stringify(body) }).then(async r => { const d = await r.json(); if (!r.ok) throw new Error(r.status === 404 ? 'This part is newer than the program behind your page, which never renews itself while dictation is on. Click the microphone once to turn dictation off, wait three seconds, and try again' : d.error); return d; });

async function setVoice(mode) {
  voice.mode = mode; voice.state = { ...voice.state, mode, why: mode === 'off' ? '' : 'starting', problem: '' }; if (mode === 'dictate') { voice.base = $('#say').value; voice.current = ''; $('#say').focus(); } if (mode !== 'off') voice.turns = []; paintVoice();
  try { await post('voice', { mode, page: app.page, map: app.story.board ? app.board : '', screen: screenNow() }); } catch (why) { voice.state = { ...voice.state, mode: 'off', problem: why.message }; voice.mode = 'off'; paintVoice(); }
}

function paintVoice() {
  const s = voice.state, on = s.mode && s.mode !== 'off', d = $('#dictate'), t = $('#talkto');
  d.setAttribute('aria-pressed', s.mode === 'dictate'); t.setAttribute('aria-pressed', s.mode === 'talk'); d.title = s.mode === 'dictate' ? 'Stop dictating' : 'Dictate instead of typing'; t.title = s.mode === 'talk' ? 'Stop talking with the map' : 'Talk with Agent Wayz: it moves the map and takes what you want';
  t.lastChild.textContent = s.mode === 'talk' ? 'Stop' : 'Talk';
  d.hidden = t.hidden = !s.able;
  const box = $('#voice'); box.hidden = !on && !s.problem; if (box.hidden) return;
  const line = s.problem && !on ? s.problem : s.why === 'starting' ? 'Getting ready…' : s.mic_why === 'light' && !s.mic ? 'The microphone is closed. Caps Lock opens it.' : s.mic_why === 'ear' && !s.mic ? `${s.held_by || 'Another app'} has the microphone now.` : s.speaking ? 'Speaking' : s.mic ? (s.mode === 'dictate' ? 'Writing down what you say' : 'Listening') : 'The microphone is closed.';
  $('#voice .line span').textContent = line; box.classList.toggle('open', !!s.mic); box.classList.toggle('bad', !!s.problem && !on);
  const said = $('#voice .said'); said.replaceChildren(...(s.mode === 'talk' ? voice.turns.slice(-4) : []).filter(x => x.text).map(x => el('p', { className: x.who, dir: 'auto', textContent: x.text }))); said.scrollTop = 1e6;
}

/* one line from the voice */
function hearVoice(d) {
  if (d.state) { voice.state = d.state; voice.mode = d.state.mode; paintNews(); return paintVoice(); }
  if (d.is === 'level') { voice.level = d.v; $('#voice .meter i').style.transform = `scaleX(${clamp(d.v * 1.6)})`; return; }
  if (d.is === 'user' && voice.mode === 'dictate') return write(d);
  if (d.is === 'user' || d.is === 'reply') {
    let turn = voice.turns.find(x => x.id === d.id && x.who === d.is); if (!turn) voice.turns.push(turn = { id: d.id, who: d.is, text: '' }); turn.text = d.text || ''; if (d.done && !turn.text) voice.turns = voice.turns.filter(x => x !== turn); voice.turns.splice(0, voice.turns.length - 12); return paintVoice();
  }
  if (d.do && d.page === app.page) { let got; try { got = onScreen(d.do.name, d.do.args || {}); } catch (why) { got = { ok: false, why: why.message }; } setTimeout(() => post('answer', { call: d.call, got: got.ok === false ? got : { ok: true, ...got, screen: screenNow() }, screen: screenNow() }).catch(() => {}), 60); }
}

/* dictated words go into the box as they are spoken; what the person types over them stays theirs */
function write(d) {
  if (d.id === voice.skip) return; const box = $('#say');
  if (d.id !== voice.current) { voice.current = d.id; voice.base = box.value; }
  box.value = [voice.base.trimEnd(), (d.text || '').trim()].filter(Boolean).join(' '); box.scrollTop = 1e6; if (d.done) { voice.base = box.value; voice.current = ''; }
}
$('#say').addEventListener('input', () => { if (voice.current) { voice.skip = voice.current; voice.current = ''; } voice.base = $('#say').value; });

/* ── what the voice may do here ─────────────────────────────────────────── */

const LOOK = { streets: 'Streets', nest: 'Nest', lines: 'Lines' }, KIND = { genies: 'genie', ants: 'ant', light: 'light' };
function screenNow() {
  const s = app.story; if (!s) return {}; const g = s.graph(app.t), back = Math.round((s.end - app.t) / 60);
  return { map: s.board ? app.board : '', look: LOOK[app.world.id] || app.world.name, drivers: Object.keys(KIND).find(k => KIND[k] === (app.kind || app.world.driver)), time: !s.board ? 'an example is playing, not a live map' : app.pinned ? 'now' : `${back} minutes back`, card: g.places.get(app.pick)?.title || app.who || GUIDES.find(g => g.id === app.guide)?.name || '', view: MENU.VIEWS.find(v => v.there() && v.isOpen())?.name || '', chosen: picks.list.length, sees: app.goto ? 'one place up close' : app.last?.cam.free ? 'a part of the map' : app.follow ? 'the drivers' : 'the whole map' };
}
function onScreen(name, a) {
  if (!app.story.board && !(name === 'show' && a.map) && name !== 'show') show(app.board || newest());
  if (name === 'go') {
    if (a.to === 'place') { if (!app.story.graph(app.t).places.has(a.place)) { app.pinned = true; app.t = app.story.now(); } pick(a.place); app.goto = a.place; app.last.cam.free = false; }
    else if (a.to === 'whole') { app.goto = ''; app.last.cam.free = false; app.follow = false; pick(''); }
    else if (a.to === 'drivers') { app.goto = ''; app.last.cam.free = false; app.follow = true; }
    else if (a.to === 'close_card') pick('');
    else if (a.to === 'closer' || a.to === 'farther') { app.goto = ''; const v = app.last.view; app.last.cam.zoom(a.to === 'closer' ? 1.55 : .62, v.x + v.w / 2, v.y + v.h / 2, v); }
  } else if (name === 'show') { if (LOOK[a.look]) setWorld(a.look); if (KIND[a.drivers]) { app.kind = KIND[a.drivers]; markKind(); } if (a.map) { if (!app.boards.has(a.map)) throw new Error('that map is not here yet'); show(a.map); } }
  else if (name === 'agent') { meet(a.name); const p = app.last.people?.find(p => p.name === a.name); app.goto = p?.place || p?.rests || ''; app.last.cam.free = false; }
  else if (name === 'history') {
    const s = app.story;
    if (a.to === 'now') { app.pinned = true; app.pos.clear(); setPlaying(true); speed(); }
    else { const at = a.to === 'start' ? .01 : a.to === 'message' ? s.messages[clamp(Math.round(a.number || 1), 1, s.messages.length) - 1].s + .2 : s.end - (a.number || 5) * 60; jump(at); app.pinned = false; setPlaying(a.play !== false); speed(); }
  } else if (name === 'index') openIndex(a.do !== 'close');
  else if (name === 'view') { const v = MENU.VIEWS.find(v => v.id === (a.view === 'speed' ? 'pace' : a.view)); if (!v?.there()) throw new Error('that view is not here now'); if (v.isOpen() !== (a.do !== 'close')) MENU.go(v); }
  else if (name === 'imagine') $('#dream').click();
  app.touched = app.news = performance.now(); return {};
}
/* the voice hears of it when the person moves something by hand */
setInterval(() => { if (voice.mode !== 'talk') return; const now = JSON.stringify(screenNow()); if (now !== voice.sent) { voice.sent = now; post('answer', { call: '', got: null, screen: screenNow() }).catch(() => {}); } }, 1500);

if (window.LIVE) {
  $('#dictate').hidden = $('#talkto').hidden = true; $('#dictate').innerHTML = MIC; $('#talkto').innerHTML = WAVE + '<span>Talk</span>';
  $('#dictate').onclick = () => setVoice(voice.mode === 'dictate' ? 'off' : 'dictate'); $('#talkto').onclick = () => setVoice(voice.mode === 'talk' ? 'off' : 'talk'); $('#voice button').onclick = () => { voice.state.problem = ''; setVoice('off'); };
  if (kept?.voice) { Object.assign(voice, kept.voice); paintVoice(); }
}
