/* The page takes its newest version by itself, at once. The program behind it does not while somebody dictates or talks, because that would cut them off. So a page can be
   newer than its server. Here is what follows from that: the page offers only what this server can do, and one calm line says that an update waits. It goes in when the person
   says so, never by itself, and nothing here opens the microphone again. */
'use strict';

const behind = { can: null, heard: false, runs: '', waits: '', going: '', since: 0 };
/* may this be offered? Until the server has spoken, and with one too old to say what it can, no */
const able = what => !!behind.can?.has(what);
const newer = () => behind.can && (behind.waits === 'voice' || !behind.can.has('update')) && !['off', '', undefined].includes(voice.mode);

function hearServer(d) {
  if (d.can) {
    behind.heard = true; behind.can = new Set(d.can); const other = d.runs !== behind.runs; behind.runs = d.runs;
    if (behind.going === 'wait' && other) { behind.going = 'here'; behind.waits = ''; setTimeout(() => { behind.going = ''; paintNews(); }, 9000); }
  }
  if (d.ready) { if (!behind.heard) behind.can = new Set(); behind.heard = false; }                 // an older server does not say what it can: then none of the newer things is offered
  if ('waits' in d) behind.waits = d.waits;
  paintNews();
}

async function letItIn() {                                                                          // only from the button below
  behind.going = 'wait'; behind.since = Date.now(); paintNews(); await setVoice('off');
  setTimeout(() => { if (behind.going === 'wait') { behind.going = 'late'; paintNews(); } }, 45000);
}

const NEWS = {
  ready: () => voice.mode === 'talk' ? 'An update is ready. It goes in when you have stopped talking with the map.' : 'An update is ready. It goes in when dictation is off.',
  wait: () => 'The microphone is closed. The update is going in…', here: () => 'The update is in. You can dictate again.', late: () => 'It has not come yet. Everything goes on as it was.',
};
function paintNews() {
  const box = $('#news'); if (!box) return; const how = behind.going || (newer() ? 'ready' : ''); if (box.dataset.how === how + voice.mode) return; box.dataset.how = how + voice.mode; box.hidden = !how; if (!how) return;
  box.replaceChildren(el('span', { textContent: NEWS[how]() }), ...(how === 'ready' ? [el('button', { type: 'button', textContent: voice.mode === 'talk' ? 'Stop and update' : 'Turn it off and update', onclick: letItIn })] : how === 'late' ? [el('button', { type: 'button', textContent: 'All right', onclick: () => { behind.going = ''; paintNews(); } })] : []));
}
