/* An ultracode, opened up: every mind in every phase, what it does now, and whether it gets on. openMinds(map, who, part) opens it, Escape closes it.
   Names, prompts and results are strangers' text: they only ever go in as text. A first prompt is asked for by a click, and forgotten when its card closes.
   What is seen is said, never what must be done about it. What one could do are buttons: the first press shows what would happen and the exact words that would be
   sent, only a second one sends them, through openMinds.send(way, mind). Nothing here starts by itself. */
'use strict';

const openMinds = (() => {
  const EVERY = 2000, IDLE = 10000, WHOLE = 15;                         // asked every 2 s; every 10 s when all is over; every 15th time for everything, not only for what changed
  const SPAN = 300, CROWD = 12, KEEP = 160;                             // the line of life shows 5 minutes; from so many minds on, cards are small
  const ROW = 5, CHIPS = 4;                                             // of those who are done or wait, and of those who do not get on, so many are named at once
  const GLANCE = 15000;                                                 // somebody one keeps an eye on is looked at this often while the sheet is closed
  const SHEET = 'minds', STORE = 'wayz-minds', KEPT = 'wayz-minds-eyes';

  /* ── words ────────────────────────────────────────────────────────────── */

  const EN = {
    title: 'Everybody aboard', close: 'Close', runs: 'Other work', s: n => `${n} s`, min: n => `${n} min`, h: (h, m) => m ? `${h} h ${m} min` : `${h} h`, ago: s => `${s} ago`, now: 'just now',
    running: s => `running for ${s}`, ran: s => `ran for ${s}`, over: s => `ended ${s}`, done: (a, b) => `${a} of ${b} done`, works: n => `${n} at work`, waits: n => `${n} waiting`, failed: n => `${n} did not make it`, next: 'to come', other: 'Without a phase',
    allwell: 'Everybody at work is getting on.', allback: 'All are back.', someback: n => `It is over. ${n} did not make it.`, nobody: 'Nobody has set off yet.', look: n => n === 1 ? 'One is not getting on' : `${n} are not getting on`, more: n => `and ${n} more`, fewer: 'Fewer',
    sofar: 'All are back so far.', backs: 'all back so far', reading: (a, b) => `The records are being read: ${a} of ${b}`, once: n => `${n} fell silent together`, folded: n => `${n} done`,
    pulse: { fresh: 'Getting on', slow: 'Far behind the others', still: 'No sign of life', circling: 'Goes in circles', failing: 'Keeps failing' }, still: s => `No sign of life for ${s}`, long: s => `On one long step for ${s}`, thinks: s => `Thinks for ${s}`, reads: 'Its record is being read', twice: 'Was started again', rests: s => `Rests for ${s}, its own command runs`, until: t => `Until “${t}” ends`, broke: { line: 'Its line broke off', stop: 'Was interrupted' }, last: t => `Last: ${t}`, letbe: 'you let it be',
    why: { asks: n => `It asked its model ${n} times and got no answer`, open: t => `Nothing has come back from “${t}”`, model: 'Its model has not answered yet', together: n => `${n} fell silent at once, so it is probably not its doing`, error: (n, t) => `The same error ${n} times, last at “${t}”`, action: (n, t) => `“${t}” ${n} times, with the same outcome each time`,
      failing: (a, b) => `${a} of its last ${b} actions did not work`, line: t => t, stop: 'It has not gone on since', slow: s => `The others took about ${s}. Most that take this long still deliver`, over: 'It did not say why' },
    state: { waits: 'Waits for its turn', done: 'Done', failed: 'Did not make it' }, took: s => `took ${s}`, starts: 'Is setting off', nothing: 'It says nothing about it',
    tools: n => n === 1 ? '1 action' : `${n} actions`, tokens: n => `${n} tokens`, edits: n => n === 1 ? '1 edit' : `${n} edits`,
    prompt: 'The first prompt it got', read: 'Read its first prompt', asking: 'Fetching it…', copy: 'Copy', copied: 'Copied', select: 'Marked: press ⌘C', noprompt: 'It could not be fetched.', again: 'Try again', empty: 'It is empty.', cut: n => `${n} more characters are too many for a page. They are in its record.`,
    lately: 'Its latest actions', files: n => n === 1 ? 'One file' : `${n} files`, outcome: 'What came out', ended: 'How it ended', seen: 'What was seen', about: 'About it', model: 'Model', effort: 'Thinks', turns: 'Turns', begun: 'Set off', total: 'Time', bad: 'did not work', runs_: 'still at it',
    legend: ['The last 5 minutes, now at the right', 'an action', 'changed a file', 'did not work', 'still at it', 'silence'],
    asked: 'Looking for them…', deaf: 'No answer from the server. Asking again.', unknown: 'Nothing is written down about it.', stale: s => `Last heard ${s}`, life: (n, s) => `${n} actions in the last 5 minutes, the last one ${s}`,
    facts: { silent: 'Quiet since', limit: 'Unusual after', doing: 'It', asks: 'Asked its model', together: 'Silent with it', failed: 'Did not work', same: 'The same', tool: 'With', at: 'At it for', usual: 'Others took', back: 'Others back' }, times: n => `${n} times`, others: n => n === 1 ? 'one other' : `${n} others`, same: { error: 'error', action: 'action' }, lastof: (n, of) => `${n} of its last ${of} actions`, ofall: (n, of) => `${n} of ${of}`,
    doing: { answer: 'thinks or writes', 'answer-hard': 'thinks or writes, with high effort', 'answer-gpt': 'thinks or writes', command: 'runs a command', test: 'runs tests', build: 'builds or installs', browser: 'uses a browser', waiting: 'waits for something', 'own-task': 'waits for a command of its own', page: 'reads a web page', web: 'searches the web', file: 'reads or changes a file', server: 'asks another program', helper: 'waits for others it sent out', other: 'uses a tool' },
    tool: { Bash: 'a command', Read: 'reading a file', Edit: 'changing a file', Write: 'writing a file', NotebookEdit: 'changing a file', Grep: 'searching', Glob: 'looking for files', WebFetch: 'a web page', WebSearch: 'a web search', Agent: 'sending somebody out', Task: 'sending somebody out', Workflow: 'an ultracode', Monitor: 'a watch', mcp: 'another program' },
    ways: 'What you could do', anyway: 'Do something about it…', allways: 'All ways', reach: { map: 'Here on the map', parent: who => `Through ${who}`, person: 'Only you can' }, costs: 'Costs', loses: 'Is lost', noway: 'There is no way back from this.', letter: who => `Exactly this would go to ${who}, in its own window:`, where: 'The map cannot do this from outside. This is where you can:', its: who => `Its session is the one called ${who}.`,
    hint: 'Your hint, in your own words', send: who => `Send it to ${who}`, sendhard: who => `Send it to ${who}, there is no way back`, sending: 'Sending…', notnow: 'Not now', good: 'Good', sent: (name, who, at) => `“${name}” went to ${who} at ${at}. It hears it after the step it is in.`, unsent: why => `It was not sent: ${why}.`,
    cannot: { needs: who => `Nothing can be sent now: ${who} asks you something in its own window, and that comes first.`, gone: who => `Nothing can be sent: the session of ${who} is closed.`, stopped: who => `Nothing is sent: you stopped ${who} in its own window. Tell it there how to go on, then letters reach it again.`, off: () => 'This page cannot send letters.' },
    goeson: l => `${l} goes on again`, isback: l => `${l} is done`, isover: l => `${l} did not make it`, show: 'Look',
  };
  const HE = {
    title: 'כל מי שעל הסיפון', close: 'סגירה', runs: 'עבודות אחרות', s: n => `${n} שנ׳`, min: n => `${n} דק׳`, h: (h, m) => m ? `${h} שע׳ ו־${m} דק׳` : `${h} שע׳`, ago: s => `לפני ${s}`, now: 'ממש עכשיו',
    running: s => `רץ כבר ${s}`, ran: s => `רץ ${s}`, over: s => `נגמר ${s}`, done: (a, b) => `${a} מתוך ${b} סיימו`, works: n => `${n} עובדים`, waits: n => `${n} מחכים`, failed: n => `${n} לא הצליחו`, next: 'עוד לא התחיל', other: 'בלי שלב',
    allwell: 'כל מי שעובד מתקדם.', allback: 'כולם חזרו.', someback: n => `נגמר. ${n} לא הצליחו.`, nobody: 'עוד אף אחד לא יצא לדרך.', look: n => n === 1 ? 'אחד לא מתקדם' : `${n} לא מתקדמים`, more: n => `ועוד ${n}`, fewer: 'פחות',
    sofar: 'בינתיים כולם חזרו.', backs: 'בינתיים כולם חזרו', reading: (a, b) => `הרישומים נקראים עכשיו: ${a} מתוך ${b}`, once: n => `${n} השתתקו יחד`, folded: n => `${n} סיימו`,
    pulse: { fresh: 'מתקדם', slow: 'הרחק מאחורי האחרים', still: 'אין סימן חיים', circling: 'מסתובב במעגלים', failing: 'נכשל שוב ושוב' }, still: s => `אין סימן חיים כבר ${s}`, long: s => `בצעד אחד ארוך כבר ${s}`, thinks: s => `חושב כבר ${s}`, reads: 'הרישום שלו נקרא עכשיו', twice: 'התחיל מחדש', rests: s => `נח כבר ${s}, פקודה שלו רצה`, until: t => `עד ש„${t}” נגמר`, broke: { line: 'הקו שלו נקטע', stop: 'הופסק באמצע' }, last: t => `לאחרונה: ${t}`, letbe: 'הנחת לו',
    why: { asks: n => `הוא שאל את המודל שלו ${n} פעמים ולא קיבל תשובה`, open: t => `עוד לא חזר כלום מ„${t}”`, model: 'המודל שלו עוד לא ענה', together: n => `${n} השתתקו בבת אחת, אז כנראה זה לא הוא`, error: (n, t) => `אותה שגיאה ${n} פעמים, לאחרונה ב„${t}”`, action: (n, t) => `„${t}” ${n} פעמים, וכל פעם אותה תוצאה`,
      failing: (a, b) => `${a} מתוך ${b} הפעולות האחרונות לא הצליחו`, line: t => t, stop: 'מאז הוא לא המשיך', slow: s => `לאחרים זה לקח בערך ${s}. רוב מי שלוקח לו ככה מסיים בסוף`, over: 'הוא לא אמר למה' },
    state: { waits: 'מחכה לתורו', done: 'סיים', failed: 'לא הצליח' }, took: s => `לקח ${s}`, starts: 'יוצא לדרך', nothing: 'לא אמר על זה כלום',
    tools: n => n === 1 ? 'פעולה אחת' : `${n} פעולות`, tokens: n => `${n} טוקנים`, edits: n => n === 1 ? 'עריכה אחת' : `${n} עריכות`,
    prompt: 'ההנחיה הראשונה שקיבל', read: 'לקרוא את ההנחיה הראשונה', asking: 'מביא אותה…', copy: 'העתקה', copied: 'הועתק', select: 'סומן: ‎⌘C', noprompt: 'לא הצלחתי להביא אותה.', again: 'לנסות שוב', empty: 'היא ריקה.', cut: n => `יש עוד ${n} תווים, יותר מדי לדף אחד. הם ברישום שלו.`,
    lately: 'הפעולות האחרונות', files: n => n === 1 ? 'קובץ אחד' : `${n} קבצים`, outcome: 'מה יצא', ended: 'איך זה נגמר', seen: 'מה נראה', about: 'עליו', model: 'מודל', effort: 'חושב', turns: 'תורות', begun: 'יצא לדרך', total: 'זמן', bad: 'לא הצליח', runs_: 'עדיין בזה',
    legend: ['5 הדקות האחרונות, עכשיו בצד ימין', 'פעולה', 'שינה קובץ', 'לא הצליח', 'עדיין בזה', 'שקט'],
    asked: 'מחפש אותם…', deaf: 'אין תשובה מהשרת. שואל שוב.', unknown: 'לא כתוב עליו שום דבר.', stale: s => `נשמע לאחרונה ${s}`, life: (n, s) => `${n} פעולות ב־5 הדקות האחרונות, האחרונה ${s}`,
    facts: { silent: 'שקט מאז', limit: 'חריג אחרי', doing: 'הוא', asks: 'שאל את המודל', together: 'השתתקו איתו', failed: 'לא הצליחו', same: 'אותה', tool: 'עם', at: 'בזה כבר', usual: 'לאחרים לקח', back: 'אחרים שחזרו' }, times: n => `${n} פעמים`, others: n => n === 1 ? 'עוד אחד' : `עוד ${n}`, same: { error: 'שגיאה', action: 'פעולה' }, lastof: (n, of) => `${n} מתוך ${of} הפעולות האחרונות`, ofall: (n, of) => `${n} מתוך ${of}`,
    doing: { answer: 'חושב או כותב', 'answer-hard': 'חושב או כותב, במאמץ גבוה', 'answer-gpt': 'חושב או כותב', command: 'מריץ פקודה', test: 'מריץ בדיקות', build: 'בונה או מתקין', browser: 'משתמש בדפדפן', waiting: 'מחכה למשהו', 'own-task': 'מחכה לפקודה שלו', page: 'קורא דף ברשת', web: 'מחפש ברשת', file: 'קורא או משנה קובץ', server: 'שואל תוכנה אחרת', helper: 'מחכה לאחרים ששלח', other: 'משתמש בכלי' },
    tool: { Bash: 'פקודה', Read: 'קריאת קובץ', Edit: 'שינוי קובץ', Write: 'כתיבת קובץ', NotebookEdit: 'שינוי קובץ', Grep: 'חיפוש', Glob: 'חיפוש קבצים', WebFetch: 'דף ברשת', WebSearch: 'חיפוש ברשת', Agent: 'שליחת סוכן', Task: 'שליחת סוכן', Workflow: 'אולטרה־קוד', Monitor: 'מעקב', mcp: 'תוכנה אחרת' },
    ways: 'מה אפשר לעשות', anyway: 'בכל זאת לעשות משהו…', allways: 'כל הדרכים', reach: { map: 'כאן על המפה', parent: who => `דרך ${who}`, person: 'רק ממך' }, costs: 'עולה', loses: 'הולך לאיבוד', noway: 'מזה אין דרך חזרה.', letter: who => `בדיוק זה יישלח אל ${who}, בחלון שלו:`, where: 'את זה המפה לא יכולה לעשות מבחוץ. זה המקום:', its: who => `החלון הוא זה שנקרא ${who}.`,
    hint: 'הרמז, במילים שלך', send: who => `לשלוח אל ${who}`, sendhard: who => `לשלוח אל ${who}, בלי דרך חזרה`, sending: 'נשלח…', notnow: 'לא עכשיו', good: 'טוב', sent: (name, who, at) => `„${name}” נשלח אל ${who} ב־${at}. הוא ישמע את זה אחרי הצעד שהוא בתוכו.`, unsent: why => `זה לא נשלח: ${why}.`,
    cannot: { needs: who => `אי אפשר לשלוח עכשיו: ${who} שואל אותך משהו בחלון שלו, וזה קודם.`, gone: who => `אי אפשר לשלוח: החלון של ${who} סגור.`, stopped: who => `לא נשלח כלום: עצרת את ${who} בחלון שלו. אם יגידו לו שם איך להמשיך, מכתבים יגיעו אליו שוב.`, off: () => 'הדף הזה לא יכול לשלוח מכתבים.' },
    goeson: l => `${l} ממשיך שוב`, isback: l => `${l} סיים`, isover: l => `${l} לא הצליח`, show: 'להסתכל',
    /* what the reader words itself, when an agent did not say what it does */
    own: { Reading: 'קורא', Editing: 'עורך', Writing: 'כותב', Searching: 'מחפש', 'Running a command': 'מריץ פקודה', 'Reading the results': 'קורא את התוצאות', 'The results of a command': 'התוצאות של פקודה', 'Looking for files': 'מחפש קבצים', 'Searching the web': 'מחפש ברשת', 'Reading a page': 'קורא דף', 'Looking for a tool': 'מחפש כלי', 'Handing over': 'מעביר הלאה', 'Sending many out at once': 'שולח הרבה בבת אחת', 'Asking you something': 'שואל אותך משהו', 'A message to another agent': 'הודעה לסוכן אחר', 'Handing in what it found': 'מגיש את מה שמצא', 'Handing back its report': 'מחזיר את הדוח שלו', Working: 'עובד' },
  };
  const own = t => W.own ? W.own[t] || String(t || '').replace(/^(Reading|Editing|Writing) (?=\S+$)/, (_, v) => W.own[v] + ' ') : t || '';
  const hebrew = () => /^he/.test(document.documentElement.lang); let W = EN;
  const span = s => { s = Math.max(0, Math.round(s)); return s < 60 ? W.s(s) : s < 3600 ? W.min(Math.round(s / 60)) : W.h(Math.floor(s / 3600), Math.round(s % 3600 / 60) % 60); }, ago_ = s => s < 3 ? W.now : W.ago(span(s));
  const many = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n || 0);
  const called = m => { const v = String(m || '').replace(/^claude-|\[.*\]$|-\d{8}$/g, ''), c = /^([a-z]+)-(\d+)(?:-(\d+))?$/.exec(v); return c ? c[1][0].toUpperCase() + c[1].slice(1) + ' ' + c[2] + (c[3] ? '.' + c[3] : '') : v; };

  /* ── small tools ──────────────────────────────────────────────────────── */

  const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
  const write = (e, text) => { if (e.textContent !== text) e.textContent = text; }, hide = (e, on) => { if (e.hidden !== on) e.hidden = on; }, dress = (e, name) => { if (e.className !== name) e.className = name; };
  const NS = 'http://www.w3.org/2000/svg', icon = (d, size = 24) => { const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', `0 0 ${size} ${size}`); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s; };
  const redraw = (s, d) => { const p = s.firstChild; if (p.getAttribute('d') !== d) p.setAttribute('d', d); };
  /* the children of a box in this order, moving no more of them than needed: an open card keeps where one was reading */
  const settle_ = (box, kids) => { const keep = new Set(kids); for (const k of [...box.children]) if (!keep.has(k)) k.remove(); kids.forEach((k, i) => { if (box.children[i] !== k) box.insertBefore(k, box.children[i] || null); }); };
  const SHAPES = {
    fresh: 'M2 12.500h4.500l2.500-7 4 13 3-9 1.500 3H22', slow: 'M2 13h10l2-5 2.500 8 1.300-3H22', still: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17M9.800 9v6M14.200 9v6',
    circling: 'M19.500 12.500a7.500 7.500 0 1 1-2.300-5.900M17.600 2.800v4.200h-4.200', failing: 'M12 4l9 15.500H3zM12 10v4.200M12 16.800v.2',
    done: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17M8 12.300l2.800 2.800L16.200 9.500', failed: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17M9 9l6 6M15 9l-6 6', waits: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17M12 7.500V12l3 2',
    tick: 'M6.500 12.500l3.700 3.700L17.500 8.500', cross: 'M7.500 7.500l9 9M16.500 7.500l-9 9', close: 'M6 6l12 12M18 6L6 18', copy: 'M9 9h10v11H9zM15 9V4.500H5V16h4', dot: 'M12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5',
    oneway: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17M7.800 12h8.400', down: 'M6 9.500l6 6 6-6',
    workflow: 'M12 4.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4M5.500 15.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4M18.500 15.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4M12 8.500v3.500M5.500 15.500V12h13v3.500', helper: 'M12 4a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7M6 20c0-4 2.500-6.500 6-6.500s6 2.500 6 6.500',
  };
  const TROUBLE = ['failing', 'circling', 'still'];
  const sign = id => (typeof blocks === 'object' && blocks.by.get(id)?.icon) || SHAPES[id] || SHAPES.dot;
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── what is known ────────────────────────────────────────────────────── */

  let V = null, box = null;                                             // V: what is open now, null when closed. box: the sheet and its parts
  const clock = () => Date.now() / 1000 + V.off;                        // the server's clock
  const fresh = (map, who, part) => ({ map, who, part, run: {}, minds: new Map(), seen: new Map(), cards: new Map(), lanes: new Map(), off: 0, t: 0, asks: 0, heard: 0, wrong: '', open: '', prompt: null, ways: null, all: false, at: 0 });
  /* what the person decided about somebody, kept while the page lives: whom to let be (and with which mark), and on whom to keep an eye */
  const lets = new Map(), eyes = new Map(), letters = new Map(), name_ = (id, part = V.part) => `${part} ${id}`;

  function ask(path, extra = {}) { return openMinds.ask(path, { map: V.map, who: V.who, ...(V.part ? { part: V.part } : {}), ...extra }); }
  async function fetched(path, q) {
    const r = await fetch(`${path}?${new URLSearchParams({ key: window.LIVE || '', ...q })}`, { cache: 'no-store' }), d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || ''); return d;
  }

  async function follow(mine) {
    if (V !== mine) return; let wait = EVERY;
    if (!document.hidden) {
      const whole = !(mine.asks++ % WHOLE);
      try { const d = await ask('minds', whole || !mine.t ? {} : { since: mine.t }); if (V !== mine) return; take(d, whole || !mine.t); mine.wrong = ''; }
      catch (why) { if (V !== mine) return; mine.wrong = /^nothing is written/.test(why.message) ? W.unknown : why.message && !/fetch/i.test(why.message) ? why.message : W.deaf; }
      paint(); if (mine.run.ended && !mine.wrong) wait = IDLE;
    }
    setTimeout(() => follow(mine), wait);
  }
  function take(d, whole) {
    V.t = d.t || Date.now() / 1000; V.off = V.t - Date.now() / 1000; V.heard = V.t; V.run = d.run || V.run; const minds = d.minds || [];
    if (whole || d.ids) { const here = new Set(d.ids || minds.map(m => m.id)); for (const id of V.minds.keys()) if (!here.has(id)) { V.minds.delete(id); V.seen.delete(id); V.cards.delete(id); if (V.open === id) V.open = ''; } }
    for (const m of minds) {
      m.sign = m.life || (m.last == null ? 0 : V.t - m.last); V.minds.set(m.id, m); const eye = eyes.get(name_(m.id)); if (eye) watched(eye, m); const old = V.seen.get(m.id) || V.seen.set(m.id, new Map()).get(m.id);      // more than the last 12 actions are remembered while one looks
      for (const r of m.recent || []) old.set(`${r.t} ${r.text}`, r); for (const k of [...old.keys()].slice(0, -KEEP)) old.delete(k);
    }
  }

  const trouble = m => m.state === 'works' && TROUBLE.includes(m.pulse?.is) && lets.get(name_(m.id)) !== m.pulse.is ? m.pulse.is : '';
  const running = m => m.state === 'works' && m.recent?.find(r => r.how === 'works') || null;      // the oldest action it has no answer to yet
  const quietFor = m => m.sign ? Math.max(0, clock() - m.sign) : 0;
  function says(m) {
    if (m.again) return W.twice; if (m.reading) return W.reads;
    if (m.state !== 'works') return m.state === 'waits' ? W.state.waits : `${W.state[m.state]}${m.ended && m.started ? `, ${W.took(span(m.ended - m.started))}` : ''}`;
    const quiet = quietFor(m), is = W.pulse[m.pulse?.is] ? m.pulse.is : 'fresh', f = m.pulse?.facts || {}, r = running(m), let_ = lets.get(name_(m.id)) === is ? ` · ${W.letbe}` : '';
    if (f.rests) return W.rests(span(quiet)); if (f.broke) return `${W.broke[f.broke] || W.pulse.failing} · ${ago_(quiet)}${let_}`; if (is === 'still') return W.still(span(quiet)) + let_;
    if (is === 'fresh' && r && clock() - r.t > 45) return W.long(span(clock() - r.t)); if (is === 'fresh' && quiet > 45) return W.thinks(span(quiet)); return `${W.pulse[is]}${m.sign ? ` · ${ago_(quiet)}` : ''}${let_}`;
  }
  /* what is seen that says so, in the language of the page: made of the figures; the reader's own sentence stands in where they are missing */
  function why(m) {
    const p = m.pulse || {}, f = p.facts || {}, y = W.why, r = running(m);
    if (m.state === 'failed') return m.outcome || y.over; if (m.state !== 'works') return '';
    if (p.is === 'still') return f.together ? y.together(f.together) : f.asks ? y.asks(f.asks) : r?.text ? y.open(r.text) : f.doing ? y.model : p.why || '';
    if (p.is === 'circling') return f.times && y[f.what] ? y[f.what](f.times, f.text || r?.text || m.now || '') : p.why || '';
    if (p.is === 'failing') return f.broke === 'line' ? y.line(f.text || '') : f.broke ? y.stop : f.failed ? y.failing(f.failed, f.of) : p.why || '';
    return p.is === 'slow' ? f.usual ? y.slow(span(f.usual)) : p.why || '' : '';
  }
  /* what it does; or, when nothing is open and it has been quiet, what it did last: nobody should read that as what it does now */
  function doing(m) {
    if (m.state !== 'works') return [m.state === 'failed' ? why(m) : m.outcome || '', false]; const f = m.pulse?.facts || {}, r = running(m), now = own(m.now) || r?.text || '';
    if (f.rests) return [W.until(f.rests), false]; if (!now) return [m.recent?.length ? W.nothing : W.starts, false]; return !r && (quietFor(m) > 45 || f.broke) ? [W.last(now), true] : [now, false];
  }

  /* the phases in their order, and each with those that are in it */
  function phases() {
    const list = (V.run.phases || []).map(p => p && typeof p === 'object' ? { title: p.title || '', detail: p.detail || '', given: p.state || '', minds: [] } : { title: String(p), detail: '', given: '', minds: [] }), by = new Map(list.map(p => [p.title, p]));
    for (const m of V.minds.values()) { const k = m.phase || ''; let p = by.get(k); if (!p) { p = { title: k, detail: '', given: '', minds: [] }; by.set(k, p); list.push(p); } p.minds.push(m); }
    for (const p of list) { const n = k => p.minds.filter(m => m.state === k && !m.again).length; Object.assign(p, { done: n('done'), failed: n('failed'), works: n('works'), waits: n('waits') }); p.total = p.done + p.failed + p.works + p.waits; p.is = p.works ? 'now' : !p.minds.length ? (['done', 'failed'].includes(p.given) ? p.given : 'next') : p.waits ? (p.done + p.failed ? 'now' : 'next') : p.given === 'back' ? 'back' : p.done ? 'done' : 'failed'; }
    return list;
  }

  /* the other work one could look at: every ultracode on this map, and the subagents of this agent */
  function others() {
    const s = typeof app === 'object' && app.boards?.get(V.map), out = []; if (!s?.gear) return out; const now = s.now();
    for (const [who, g] of s.gear) for (const p of g.parts?.values() || []) if ((p.b === 'workflow' || p.b === 'helper' && who === V.who) && (p.e == null || now - p.e < 1800 || p.id === V.part)) out.push({ who, part: p.id, b: p.b, s: p.s, on: p.e == null, name: p.run?.name || p.text || '', count: p.run?.agents?.length ? `${p.run.agents.filter(a => a.state === 'done').length}/${p.run.agents.length}` : '' });
    return out.sort((a, b) => (a.b === 'helper') - (b.b === 'helper') || a.s - b.s).slice(-16);
  }

  /* ── the sheet ────────────────────────────────────────────────────────── */

  function build() {
    const $$ = {}, keep = (k, e) => $$[k] = e;
    keep('sheet', make('section', { id: SHEET, tabIndex: -1 }, keep('tabs', make('nav')),
      make('header', {}, keep('emblem', make('canvas', { width: 260, height: 170 })), make('div', {}, keep('name', make('h2', { dir: 'auto' })), keep('about', make('p', { className: 'about', dir: 'auto' })), keep('sum', make('p', { className: 'sum' })))),
      keep('foot', make('footer')), keep('close', make('button', { type: 'button', className: 'shut', onclick: () => close() }, icon(SHAPES.close)))));
    $$.foot.before(keep('body', make('div', { className: 'body' }, keep('head', $$.sheet.querySelector('header')), keep('road', make('ol')), keep('look', make('div', { className: 'look' })), keep('lanes', make('div')))));
    $$.sheet.setAttribute('role', 'dialog'); $$.sheet.addEventListener('keydown', e => { if (e.key !== 'Escape') e.stopPropagation(); });       // the keys of the map do not hear what is pressed in here
    $$.watcher = new IntersectionObserver(rows => { for (const r of rows) r.target.seen = r.isIntersecting; }, { root: $$.body, rootMargin: '80px' });
    document.body.append($$.sheet); return $$;
  }
  function legend() {
    const mark = k => make('i', { className: 'k ' + k }); const [span_, ...rest] = W.legend; box.foot.replaceChildren(make('span', { textContent: span_ }), ...['act', 'edit', 'bad', 'runs', 'quiet'].map((k, i) => make('span', {}, k === 'bad' ? icon(SHAPES.cross) : mark(k), rest[i])));
  }

  function paint() {
    if (!V) return; for (const m of V.minds.values()) { const k = name_(m.id); if (lets.has(k) && lets.get(k) !== m.pulse?.is) { lets.delete(k); keep_(); } }      // something new is seen
    const list = phases(), all = [...V.minds.values()].filter(m => !m.again), n = k => all.filter(m => m.state === k).length, solo = all.length === 1 && list.length < 2, crowd = all.length > CROWD, r = V.run, bad = all.filter(trouble);
    const tabs = others(), sig = tabs.map(o => [o.who, o.part, o.on, o.name, o.count, o.part === V.part].join()).join('|') + V.part; if (sig !== box.tabsig) { box.tabsig = sig; hide(box.tabs, tabs.length < 2); box.tabs.replaceChildren(...tabs.map(tab)); box.tabs.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    write(box.name, r.name || (solo && all[0].label) || W.title); write(box.about, r.about || ''); hide(box.about, !r.about || r.about === box.name.textContent); hide(box.head, solo);
    const time = r.started ? r.ended ? `${W.ran(span(r.ended - r.started))}, ${W.over(ago_(clock() - r.ended))}` : W.running(span(clock() - r.started)) : '';
    write(box.sum, [time, ...(solo || !all.length ? [] : [W.done(n('done'), all.length)]), ...(solo ? [] : [['works', n('works')], ['waits', n('waits')], ['failed', n('failed')]].filter(([, v]) => v).map(([k, v]) => W[k](v))), ...(V.wrong && V.heard ? [W.stale(ago_(clock() - V.heard))] : [])].filter(Boolean).join(' · '));
    hide(box.emblem, solo || !all.length || typeof drawCarpet !== 'function'); hide(box.road, list.length < 2); hide(box.foot, !n('works')); road(list); look(bad, n, all, solo); const high = (solo ? 0 : box.look.offsetHeight) + 'px'; if (box.high !== high) box.sheet.style.setProperty('--look', box.high = high);
    dress(box.sheet, (crowd ? 'crowd ' : '') + (solo ? 'solo' : ''));
    if (!all.length) { V.lanes.clear(); box.lanes.replaceChildren(make('p', { className: 'none', textContent: V.wrong || (V.t ? W.nobody : W.asked) })); return; }
    settle_(box.lanes, list.filter(p => p.minds.length || p.detail && !solo).map(p => lane(p, crowd, solo)));
    if (solo && !V.open) reveal(all[0].id, false);
    if (!V.begun) { V.begun = true; const at = V.lanes.get(list.find(p => p.is === 'now')?.title)?.el; if (at && at.offsetTop > box.body.clientHeight - 90) at.scrollIntoView({ block: 'start' }); }      // straight to those at work
    lifelines();
  }

  function tab(o) {
    const b = make('button', { type: 'button', onclick: () => { if (o.part !== V.part) openMinds(V.map, o.who, o.part); } }, icon(SHAPES[o.b]), make('span', { textContent: o.name, dir: 'auto' }), make('small', { textContent: o.count })); b.classList.toggle('on', o.on); if (o.part === V.part) b.setAttribute('aria-current', 'true'); return b;
  }

  /* the phases as a road with stops: green is driven, the stretch that is being driven moves, the rest is still to come */
  function road(list) {
    const key = JSON.stringify(list.map(p => [p.title, p.is, p.done, p.failed, p.total, p.works])); if (key === box.roadkey) return; box.roadkey = key;
    box.road.replaceChildren(...list.map(p => {
      const total = p.total, share = p.is === 'done' ? 1 : total ? (p.done + p.failed) / total : 0, count = total ? `${p.done}/${total}${p.is === 'back' ? ` · ${W.backs}` : ''}` : W.next;
      const li = make('li', { className: p.is }, make('button', { type: 'button', title: p.detail, onclick: () => V.lanes.get(p.title)?.el.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' }) }, make('i', {}, icon(p.is === 'done' || p.is === 'back' ? SHAPES.tick : p.is === 'failed' ? SHAPES.cross : SHAPES.dot)), make('b', { textContent: p.title || W.other, dir: 'auto' }), make('small', { textContent: count + (p.failed ? ` · ${W.failed(p.failed)}` : '') }))); li.style.setProperty('--share', share); if (p.is === 'now') li.setAttribute('aria-current', 'step'); return li;
    }));
  }

  /* who does not get on, before anything else; or that everybody does. In a crowd only their names; on a narrow window one line, which opens */
  function look(bad, n, all, solo) {
    const crowd = all.length > CROWD, gone = all.filter(m => m.state === 'failed'), late = all.filter(m => m.reading).length, most = Math.max(0, ...bad.map(m => m.pulse.facts?.together || 0)), once = most > 2 ? bad.filter(m => m.pulse.facts?.together === most) : [], rest = bad.filter(m => !once.includes(m));
    const key = JSON.stringify([bad.map(m => [m.id, says(m), m.pulse.facts?.together]), n('works'), n('waits'), gone.map(m => m.id), late, V.run.ended, V.wrong, all.length, solo, V.all]); if (key === box.lookkey) return; box.lookkey = key; hide(box.look, solo || !all.length);
    const over = !n('works') && !n('waits'), flip = () => { V.all = !V.all; paint(); }, go = m => () => { if (V.open !== m.id) reveal(m.id, true); else V.cards.get(m.id)?.el.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'nearest' }); };
    dress(box.look, `look${bad.length ? ' bad' : over && gone.length ? ' failed' : ''}${V.all ? ' all' : ''}`);
    const chip = (is, name, words, title, onclick) => { const b = make('button', { type: 'button', className: is, title, onclick }, icon(SHAPES[is]), make('b', { textContent: name, dir: 'auto' }), words ? make('span', { textContent: words }) : null); return b; }, one = m => chip(m.pulse.is, m.label, crowd ? '' : m.pulse.is === 'still' || m.pulse.facts?.broke ? says(m) : W.pulse[m.pulse.is], `${m.label}: ${says(m)}. ${why(m)}`, go(m)), lost = m => chip('failed', m.label, W.state.failed, `${m.label}: ${why(m)}`, go(m));
    const chips = [];
    if (once.length) chips.push(chip('still', W.once(once.length), ago_(quietFor(once[0])), once.map(m => m.label).join(', '), flip)); chips.push(...(V.all ? [...once, ...rest] : rest.slice(0, CHIPS)).map(one));
    if (rest.length > CHIPS && !V.all) chips.push(make('button', { type: 'button', className: 'more', textContent: W.more(rest.length - CHIPS), onclick: flip }));
    if (V.all || gone.length === 1) chips.push(...gone.map(lost)); else if (gone.length) chips.push(chip('failed', W.failed(gone.length), '', gone.map(m => m.label).join(', '), flip));
    if (V.all && (rest.length > CHIPS || once.length || gone.length > 1)) chips.push(make('button', { type: 'button', className: 'more', textContent: W.fewer, onclick: flip }));
    const kinds = [...new Set([...bad.map(m => m.pulse.is), ...(gone.length ? ['failed'] : [])])], sum = make('button', { type: 'button', className: 'sum_', onclick: flip }, bad.length ? null : icon(late ? SHAPES.waits : over ? (gone.length ? SHAPES.failed : SHAPES.done) : SHAPES.fresh),
      make('span', { textContent: bad.length ? W.look(bad.length) : late ? W.reading(all.length - late, all.length) : over ? V.run.ended ? gone.length ? W.someback(gone.length) : W.allback : W.sofar : W.allwell }), make('span', { className: 'signs' }, ...kinds.map(k => make('i', { className: k }, icon(SHAPES[k]), String(k === 'failed' ? gone.length : bad.filter(m => m.pulse.is === k).length))), kinds.length ? icon(SHAPES.down) : null));
    sum.disabled = !chips.length; sum.setAttribute('aria-expanded', V.all); box.look.replaceChildren(sum, ...(chips.length ? [make('div', { className: 'chips' }, ...chips)] : []));
  }

  /* in a phase first who does not get on, then who works, then who failed, is done or waits. The one that is open stays where it was, so that it does not jump under the eyes */
  const rank = m => m.state === 'works' ? trouble(m) ? 0 : 1 : m.again ? 5 : { failed: 2, done: 3 }[m.state] || 4, place = m => m.id === V.open ? V.at : rank(m);
  function lane(p, crowd, solo) {
    let L = V.lanes.get(p.title); if (!L) { L = { title: make('h3', { dir: 'auto' }), detail: make('p', { dir: 'auto' }), fold: make('button', { type: 'button', className: 'fold', onclick: () => { L.shown = !L.shown; paint(); } }, icon(SHAPES.tick), make('span'), icon(SHAPES.down)), grid: make('div', { className: 'grid' }), rest: make('div', { className: 'rest' }), more: make('button', { type: 'button', className: 'more', onclick: () => { L.all = !L.all; paint(); } }) }; L.el = make('section', {}, make('div', { className: 'head' }, L.title, L.detail, L.fold), L.grid, L.rest); V.lanes.set(p.title, L); }
    const over = !solo && !V.run.ended && ['done', 'failed'].includes(p.is) && p.minds.length > 0, folded = over && !L.shown && !p.minds.some(m => m.id === V.open);       // a phase that lies behind takes one line while the others go on
    hide(L.fold, !over); if (over) { redraw(L.fold.firstChild, p.done ? SHAPES.tick : SHAPES.cross); write(L.fold.children[1], [p.done ? W.folded(p.done) : '', p.failed ? W.failed(p.failed) : ''].filter(Boolean).join(' · ')); L.fold.setAttribute('aria-expanded', !folded); }
    write(L.title, p.title || W.other); write(L.detail, p.detail); hide(L.el.firstChild, solo || V.minds.size && !p.title && V.lanes.size < 2); dress(L.el, `lane ${p.is}${folded ? ' folded' : ''}`); hide(L.grid, folded); hide(L.rest, folded); if (folded) return L.el;
    const small = m => m.id !== V.open && (m.state === 'waits' || m.again || crowd && m.state === 'done'), cards = [], chips = []; for (const m of [...p.minds].sort((a, b) => place(a) - place(b))) { const c = card(m, small(m)); (small(m) ? chips : cards).push(c.el); }
    settle_(L.grid, cards); const fold = crowd && chips.length > ROW + 2; if (fold) write(L.more, L.all ? W.fewer : W.more(chips.length - ROW)); settle_(L.rest, fold ? [...(L.all ? chips : chips.slice(0, ROW)), L.more] : chips); hide(L.grid, !cards.length); hide(L.rest, !chips.length); return L.el;
  }

  /* ── one mind ─────────────────────────────────────────────────────────── */

  function card(m, chip) {
    let c = V.cards.get(m.id);
    if (!c) {
      c = { fig: make('canvas', { width: 88, height: 104 }), label: make('b', { dir: 'auto' }), pulse: make('span'), shape: icon(SHAPES.fresh), now: make('span', { className: 'now', dir: 'auto' }), why: make('span', { className: 'why', dir: 'auto' }), life: make('canvas', { className: 'life' }), sums: make('span', { className: 'sums' }) };
      c.face = make('button', { type: 'button', className: 'face', onclick: () => V.open === m.id ? shut() : reveal(m.id, true) }, c.fig, make('span', { className: 'who' }, c.label, make('span', { className: 'pulse' }, c.shape, c.pulse)), c.now, c.why, c.life, c.sums); c.el = make('article', {}, c.face); c.id = m.id;
      c.life.setAttribute('role', 'img'); c.life.onpointermove = e => { c.life.title = nearest(c.life, V.minds.get(m.id), e.offsetX); }; box.watcher.observe(c.el); V.cards.set(m.id, c);
    }
    const is = m.state === 'works' ? W.pulse[m.pulse?.is] ? m.pulse.is : 'fresh' : m.state, open_ = V.open === m.id, live = m.state === 'works', [now, was] = doing(m);
    dress(c.el, ['mind', is, chip ? 'chip' : '', open_ ? 'open' : '', trouble(m) ? 'bad' : ''].filter(Boolean).join(' ')); dress(c.now, was ? 'now was' : 'now'); c.face.setAttribute('aria-expanded', open_); c.face.title = chip ? `${m.label}: ${says(m)}` : '';
    write(c.label, m.label || m.id); write(c.pulse, says(m)); redraw(c.shape, SHAPES[is]); write(c.now, now); hide(c.now, !now || open_ && !live);
    write(c.why, live ? why(m) : ''); hide(c.why, !c.why.textContent); hide(c.life, !live);
    write(c.sums, [live && m.started ? span(clock() - m.started) : '', m.tools ? W.tools(m.tools) : '', m.tokens ? W.tokens(many(m.tokens)) : '', m.edits ? W.edits(m.edits) : ''].filter(Boolean).join(' · ')); hide(c.sums, !c.sums.textContent);
    const drawn = [m.state, m.model, m.effort, is, look_()?.shade].join(); if (c.drawn !== drawn) { c.drawn = drawn; figure(c, m, 1); }
    if (open_) { if (!c.whole) { c.whole = whole(m); c.el.append(c.whole.el); } fill(c.whole, m); } else if (c.whole) { c.whole.el.remove(); c.whole = null; }
    return c;
  }

  /* everything about it. Made when a card opens, then only filled in, so that one can go on reading and marking while it lives */
  function whole(m) {
    const w = { prompt: make('pre', { dir: 'auto', tabIndex: 0 }), copy: make('button', { type: 'button', className: 'small', onclick: () => copy(w) }, icon(SHAPES.copy), make('span')), get: make('button', { type: 'button', className: 'small', onclick: () => fetchPrompt(m.id) }), note: make('p', { className: 'soft' }), acts: make('ul'), files: make('div', { className: 'files' }), out: make('p', { className: 'out', dir: 'auto' }), facts: make('dl'), seen: make('dl'), ways: make('div', { className: 'wayrows' }) };
    const part = (k, title, ...kids) => w[k + '_'] = make('section', { className: k }, make('h4', { textContent: title }), ...kids);
    w.el = make('div', { className: 'whole' }, part('ways', W.ways, w.ways), make('div', {}, part('prompt', W.prompt, w.copy, w.get, w.note, w.prompt)), make('div', {}, part('out', W.outcome, w.out), part('seen', W.seen, w.seen), part('acts', W.lately, w.acts), part('files', '', w.files), part('facts', W.about, w.facts))); return w;
  }
  const pairs_ = rows => { const dl = make('dl'); pairs(dl, rows); return dl; };
  const pairs = (dl, rows) => { const key = JSON.stringify(rows); if (dl.key !== key) { dl.key = key; dl.replaceChildren(...rows.flatMap(([k, v]) => [make('dt', { textContent: k, dir: 'auto' }), make('dd', { textContent: v, dir: 'auto' })])); } };
  /* a long text in blocks, so that only what is in sight is laid out: a prompt of a million letters would hold the page for seconds. It is parted where a line ends */
  function lay(box, text) {
    if (box.text === text) return; box.text = text; const bits = [], end = /[^\n]\n/g;
    for (let a = 0; a < text.length;) { end.lastIndex = a + 6000; const m = end.exec(text); let b = m ? m.index + 1 : text.length; if (b - a > 60000) { const gap = text.indexOf(' ', a + 50000); if (gap > 0 && gap < b) b = gap; } bits.push(make('span', { textContent: text.slice(a, b) })); a = b + 1; }
    box.replaceChildren(...bits);
  }
  const atClock = t => new Date(t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  /* the figures behind its pulse, in plain words */
  function seen(m) {
    const p = m.pulse || {}, f = p.facts || {}, k = W.facts, tool = String(f.tool || ''); if (m.state !== 'works') return [];
    return ({ still: () => [[k.silent, m.sign ? atClock(m.sign) : ''], [k.doing, W.doing[f.doing] || ''], [k.limit, f.limit ? span(f.limit) : ''], [k.asks, f.asks ? W.times(f.asks) : ''], [k.together, f.together ? W.others(f.together - 1) : '']],
      circling: () => [[k.same, W.same[f.what] || ''], ['', f.times ? W.lastof(f.times, f.of) : ''], [k.tool, W.tool[tool.startsWith('mcp__') ? 'mcp' : tool] || tool]], failing: () => [[k.failed, f.failed ? W.lastof(f.failed, f.of) : '']],
      slow: () => [[k.at, f.at ? span(f.at) : ''], [k.usual, f.usual ? span(f.usual) : ''], [k.back, f.back ? W.ofall(f.back, f.of) : '']] }[p.is]?.() || []).filter(([, v]) => v);
  }
  function fill(w, m) {
    const p = V.prompt; w.el.classList.toggle('unread', !p?.text); hide(w.get, !!p && p.state !== 'failed'); write(w.get, p ? W.again : W.read); hide(w.copy, p?.state !== 'got' || !p.text); if (!w.copied) write(w.copy.lastChild, W.copy); write(w.note, !p || p.state === 'got' && p.text ? '' : { asking: W.asking, failed: W.noprompt, got: W.empty }[p.state]); if (p?.cut) write(w.note, W.cut(p.cut.toLocaleString())); hide(w.note, !w.note.textContent); lay(w.prompt, p?.text || ''); hide(w.prompt, !p?.text);
    write(w.out_.firstChild, m.state === 'failed' ? W.ended : W.outcome); write(w.out, m.outcome || (m.state === 'failed' ? W.why.over : '')); hide(w.out_, !w.out.textContent); const facts = seen(m); hide(w.seen_, !facts.length); pairs(w.seen, facts); drawWays(w, m);
    const acts = [...(m.recent || [])].reverse(), key = acts.map(a => [a.t, a.text, a.how, ago_(clock() - a.t)].join()).join('|'); hide(w.acts_, !acts.length);
    if (w.acts.key !== key) { w.acts.key = key; w.acts.replaceChildren(...acts.map((a, i) => { const bad = a.how === 'failed', on = a.how === 'works' && m.state === 'works'; return make('li', { className: bad ? 'failed' : '' }, icon(sign(a.block)), make('span', { textContent: a.text || '', dir: 'auto' }), make('small', { textContent: (bad ? W.bad + ' · ' : on ? W.runs_ + ' · ' : '') + ago_(clock() - a.t) })); })); }
    const files = m.files || [], fkey = files.join('\n'); hide(w.files_, !files.length); if (w.files.key !== fkey) { w.files.key = fkey; write(w.files_.firstChild, W.files(files.length)); w.files.replaceChildren(...files.map(f => make('span', { textContent: f, dir: 'auto' }))); }
    pairs(w.facts, [[W.model, called(m.model)], [W.effort, m.effort], [W.begun, m.started ? atClock(m.started) : ''], [W.total, m.started ? span((m.ended || clock()) - m.started) : ''], [W.turns, m.turns ? String(m.turns) : '']].filter(([, v]) => v));
  }
  async function fetchPrompt(id) {
    const mine = V, p = V.prompt = { state: 'asking', text: '' }; paint();
    try { const d = await ask('minds/prompt', { mind: id }); p.text = String(d.prompt ?? ''); p.cut = d.cut || 0; p.state = 'got'; } catch { p.state = 'failed'; }
    if (V === mine && V.prompt === p) paint();
  }
  /* ── what one could do about it ───────────────────────────────────────── */

  async function fetchWays(m) {
    const mine = V, was = V.ways?.id === m.id ? V.ways : null, y = V.ways = { id: m.id, key: wayKey(m), list: was?.list || [], to: was?.to || '', all: !!was?.all, chosen: '' };
    try { const d = await ask('minds/ways', { mind: m.id }); y.list = d.ways || []; y.to = d.to || ''; } catch { /* then there are none */ } if (V === mine && V.ways === y) paint(); return y;
  }
  const wayKey = m => [m.id, m.state, m.pulse?.is].join();
  function drawWays(w, m) {
    const can = m.state === 'works' || m.state === 'failed'; if (can && (!V.ways || !V.ways.chosen && V.ways.key !== wayKey(m))) fetchWays(m);
    const y = V.ways, name = name_(m.id), bad = !!trouble(m) || m.state === 'failed' || m.pulse?.is === 'slow', done = letters.get(name) || [], marked = m.state === 'works' && m.pulse?.is !== 'fresh', all = (can && y?.list || []).filter(x => x.id !== 'let' || marked), fit = all.filter(x => x.fits && (x.id !== 'let' || marked)), list = y?.all ? all : fit;
    hide(w.ways_, !all.length && !done.length); if (w.ways_.hidden) return; w.ways_.classList.toggle('calm', !bad && !y?.all); const mark = lets.get(name), key = JSON.stringify([list.map(x => x.id), all.length, y?.all, y?.chosen, y?.to, y?.state, y?.note, mark, eyes.has(name), done.length, bad]); if (key === w.ways.key) return; w.ways.key = key;
    const text = x => hebrew() && x.he?.name ? { ...x, ...x.he } : x, rows = ['map', 'parent', 'person'].map(r => [r, list.filter(x => x.reach === r)]).filter(([, l]) => l.length), held = w.ways.contains(document.activeElement) ? document.activeElement.dataset.way || 'x' : '';
    hide(w.ways_.firstChild, !list.length);
    w.ways.replaceChildren(...rows.map(([r, l]) => make('div', { className: 'by' }, make('span', { textContent: typeof W.reach[r] === 'function' ? W.reach[r](V.who) : W.reach[r], dir: 'auto' }), make('div', {}, ...l.map(x => {
      const on = x.id === 'let' ? !!mark : x.id === 'eye' && eyes.has(name), b = make('button', { type: 'button', title: text(x).meaning + (x.undo ? '' : ` ${W.noway}`), onclick: () => choose_(x, m) }, on ? icon(SHAPES.tick) : x.undo ? null : icon(SHAPES.oneway), make('span', { textContent: text(x).name }));
      b.dataset.way = x.id; if (!x.undo) b.className = 'hard'; if (x.reach === 'map') b.setAttribute('aria-pressed', on); else b.setAttribute('aria-expanded', y.chosen === x.id); return b;
    })))), ...(!y?.all && all.length > fit.length ? [make('button', { type: 'button', className: 'more', textContent: fit.length ? W.allways : W.anyway, onclick: () => { y.all = true; paint(); } })] : []), ...(y?.chosen ? [panel(y, m, text(list.find(x => x.id === y.chosen) || y.list.find(x => x.id === y.chosen)))] : []),
      ...done.map(l => make('p', { className: 'soft', textContent: W.sent(l.name, l.who, atClock(l.t)) })));
    if (held) (w.ways.querySelector(`[data-way="${CSS.escape(held)}"]`) || w.ways.querySelector('.panel button'))?.focus({ preventScroll: true });
  }
  /* the first press: what stays on the map is done at once and can be taken back; everything else only shows what it would be */
  async function choose_(x, m) {
    const name = name_(m.id); if (x.id === 'let') { lets.has(name) ? lets.delete(name) : lets.set(name, m.pulse?.is); keep_(); return paint(); }
    if (x.id === 'eye') { eyes.has(name) ? eyes.delete(name) : eyes.set(name, { map: V.map, who: V.who, part: V.part, id: m.id, label: m.label, is: m.pulse?.is, sign: m.sign }); keep_(); return paint(); }
    if (V.ways.chosen === x.id) { V.ways.chosen = ''; return paint(); }
    const mine = V, y = await fetchWays(m); if (V !== mine || V.ways !== y || V.open !== m.id) return; y.chosen = y.list.some(l => l.id === x.id) ? x.id : ''; paint();         // the words as they are this moment
    V.cards.get(m.id)?.whole?.ways.querySelector('.panel')?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'nearest' });
  }
  function panel(y, m, x) {
    const leave = text => make('button', { type: 'button', textContent: text, onclick: () => { y.chosen = y.state = y.note = ''; paint(); } }), p = make('div', { className: 'panel' }, make('h5', { className: 'what', textContent: x.name, dir: 'auto' }), make('p', { textContent: x.meaning, dir: 'auto' }), pairs_([[W.costs, x.costs], [W.loses, x.loses]]));
    if (x.reach === 'person') { p.append(make('h5', { textContent: W.where }), make('p', { className: 'where', textContent: x.words, dir: 'auto' }), make('p', { textContent: W.its(V.who), dir: 'auto' }), make('div', { className: 'acts' }, leave(W.good))); return p; }
    const letter = make('pre', { textContent: x.words, dir: 'auto', tabIndex: 0 }), wants = x.words.includes('{hint}'), hint = wants ? make('textarea', { rows: 2, dir: 'auto', placeholder: W.hint, ariaLabel: W.hint }) : null, words = () => letter.textContent = wants ? x.words.replace('{hint}', () => hint.value.trim() || '…') : x.words;
    const go = make('button', { type: 'button', className: 'go' + (x.undo ? '' : ' hard'), textContent: y.state === 'sending' ? W.sending : (x.undo ? W.send : W.sendhard)(V.who), disabled: y.state === 'sending' || wants, onclick: () => press(y, m, x, hint?.value.trim() || '') }); if (wants) { words(); hint.oninput = () => { words(); go.disabled = !hint.value.trim(); }; if (y.hint) { hint.value = y.hint; hint.oninput(); } }
    if (!x.undo) p.append(make('p', { className: 'noway' }, icon(SHAPES.oneway), make('span', { textContent: W.noway }))); if (hint) p.append(hint); p.append(make('h5', { textContent: W.letter(V.who), dir: 'auto' }), letter);
    if (y.to) p.append(make('p', { className: 'noway', textContent: (W.cannot[y.to] || W.cannot.off)(V.who), dir: 'auto' }), make('div', { className: 'acts' }, leave(W.good))); else p.append(make('div', { className: 'acts' }, go, leave(W.notnow))); const note = make('p', { className: 'noway', textContent: y.note || '', dir: 'auto' }); note.setAttribute('role', 'status'); if (y.note) p.append(note); return p;
  }
  /* the second press */
  async function press(y, m, x, hint) {
    if (y.state === 'sending') return; const who = V.who, name = name_(m.id); Object.assign(y, { state: 'sending', note: '', hint }); paint();
    try { await openMinds.send({ ...x, hint, to: who, map: V.map, who, part: V.part }, m); letters.set(name, [...(letters.get(name) || []).slice(-3), { name: x.name, who, t: Date.now() / 1000 }]); Object.assign(y, { state: '', chosen: '', hint: '' }); }
    catch (why_) { Object.assign(y, { state: '', note: W.unsent(String(why_?.message || why_ || '').replace(/\.$/, '') || W.deaf) }); } if (V) paint();
  }
  async function send(way, m) {
    const r = await fetch(`minds/send?${new URLSearchParams({ key: window.LIVE || '' })}`, { method: 'POST', body: JSON.stringify({ map: way.map, who: way.who, part: way.part, mind: m.id, way: way.id, words: way.words, hint: way.hint }) }), d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || String(r.status)); return d;
  }

  /* somebody one keeps an eye on: said once, when it goes on or ends. While the sheet is closed it is looked at now and then, and only it */
  function watched(eye, m) {
    if (!m || m.state === 'works' && (m.reading || m.pulse?.is === eye.is && !(eye.is === 'still' && m.sign > eye.sign + 1))) return;
    eyes.delete(name_(eye.id, eye.part)); keep_(); W = hebrew() ? HE : EN; const text = (m.state === 'works' ? W.goeson : m.state === 'done' ? W.isback : W.isover)(eye.label);
    if (!told) { told = make('div', { id: 'minds-told' }); told.setAttribute('role', 'status'); document.body.append(told); } told.dir = hebrew() ? 'rtl' : 'ltr';
    const note = make('p', { className: m.state === 'failed' ? 'failed' : 'fresh' }, icon(SHAPES[m.state === 'works' ? 'fresh' : m.state === 'done' ? 'done' : 'failed']), make('span', { textContent: text, dir: 'auto' }), make('button', { type: 'button', textContent: W.show, onclick: () => { note.remove(); openMinds(eye.map, eye.who, eye.part, eye.id); } }), make('button', { type: 'button', className: 'shut', ariaLabel: W.close, onclick: () => note.remove() }, icon(SHAPES.close))); told.append(note); while (told.children.length > 3) told.firstChild.remove();
  }
  let told = null;
  setInterval(async () => {
    if (document.hidden || !eyes.size) return; const by = new Map(); for (const e of eyes.values()) if (!V || V.part !== e.part || V.map !== e.map) by.set(`${e.map} ${e.who} ${e.part}`, [...(by.get(`${e.map} ${e.who} ${e.part}`) || []), e]);
    for (const list of by.values()) try { const { map, who, part, t } = list[0], d = await openMinds.ask('minds', { map, who, part, ...(t ? { since: t } : {}) }); for (const e of list) { e.t = d.t; const m = d.minds.find(m => m.id === e.id); if (m) watched(e, { ...m, sign: m.life }); } } catch { /* next time */ }
  }, GLANCE);
  const keep_ = () => { try { sessionStorage.setItem(KEPT, JSON.stringify([[...lets], [...eyes].map(([k, e]) => [k, { ...e, t: 0 }])])); } catch { /* then a new version of the page starts without them */ } };
  try { const [a, b] = JSON.parse(sessionStorage.getItem(KEPT)); for (const [k, v] of a) lets.set(k, v); for (const [k, v] of b) eyes.set(k, v); } catch { /* there were none */ }

  async function copy(w) {
    const done = text => { w.copied = true; write(w.copy.lastChild, text); setTimeout(() => { w.copied = false; if (V) write(w.copy.lastChild, W.copy); }, 1800); };
    try { await navigator.clipboard.writeText(V.prompt.text); done(W.copied); } catch { getSelection().selectAllChildren(w.prompt); done(W.select); }
  }
  /* a card opens; its first prompt is only asked for when it was clicked */
  function reveal(id, clicked) {
    V.at = V.minds.has(id) ? rank(V.minds.get(id)) : 0; V.open = id; V.prompt = V.ways = null; paint(); remember_(); if (!clicked) return; fetchPrompt(id); const e = V.cards.get(id)?.el; e?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
  }
  function shut() { if (V.minds.size === 1) return; const id = V.open; V.open = ''; V.prompt = V.ways = null; paint(); remember_(); V.cards.get(id)?.el.scrollIntoView({ block: 'nearest' }); }

  /* ── figures and lines of life ────────────────────────────────────────── */

  const look_ = () => typeof app === 'object' && app.world?.look || (typeof Streets === 'object' ? Streets.look : null);
  function figure(c, m, t) {
    const q = c.fig.getContext('2d'), look = look_(), live = m.state === 'works', is = m.pulse?.is; if (!look) return; q.clearRect(0, 0, 88, 104); q.save(); if (m.state === 'waits') q.globalAlpha = .45;
    if (typeof drawBeing === 'function') { const b = beingOf({ model: m.model, effort: live ? m.effort : '' }, Math.max(0, typeof app === 'object' && app.story?.crew ? app.story.crew.indexOf(V.who) : 0)); drawBeing(q, { x: 47, y: 97, scale: [0, 2.500, 2.150, 1.800, 1.420][b.form] || 1.800, angle: 0, seed: m.id.length + (m.id.charCodeAt(m.id.length - 1) || 0) % 9, asleep: live && is === 'still', sad: m.state === 'failed' || live && (is === 'failing' || is === 'circling'), still: !live }, t, look, b); }
    else if (typeof DRIVERS === 'object') DRIVERS.genie(q, { x: 47, y: 95, angle: 0, scale: 1.700, tier: 0, seed: 1, asleep: is === 'still' }, t, look); q.restore();
  }

  /* the last five minutes of one mind, now at the right. All lines have the same measure, so that they can be compared */
  const EDITS = ['write', 'edit'], at_ = (w, t, now) => w - 7 - (now - t) / SPAN * (w - 10);
  function lifeline(c, m, ink) {
    const cv = c.life, w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1), now = clock(); if (!w) return; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    const q = cv.getContext('2d'), y = h / 2, x = t => at_(w, t, now), from = Math.max(2, x(m.started || now - SPAN)), acts = [...V.seen.get(m.id).values()].filter(a => now - a.t < SPAN), run = running(m), quiet = now - (m.sign || now), bad = trouble(m) === 'still', end = w - 7; q.setTransform(d, 0, 0, d, 0, 0); q.clearRect(0, 0, w, h); q.lineCap = 'round';
    const line = (a, b, color, width, dash = []) => { q.strokeStyle = color; q.lineWidth = width; q.setLineDash(dash); q.beginPath(); q.moveTo(a, y); q.lineTo(b, y); q.stroke(); q.setLineDash([]); };
    const last = clamp(x(m.sign || now), 2, end), silent = !run && quiet > 20; line(from, silent ? Math.max(from, last) : end, ink.line, 2); if (silent) line(Math.max(from, last) + 5, end, bad ? ink.wait : ink.soft, bad ? 2.500 : 1.500, [.1, 5]);
    if (run) { const a = clamp(x(run.t), 2, end); line(a, end, ink.soft, 7); line(a, end, ink.panel, 3); }
    for (const a of acts) { const X = x(a.t); if (a.how === 'failed') { q.strokeStyle = ink.panel; q.lineWidth = 5; for (const s of [0, 1]) { q.beginPath(); q.moveTo(X - 3.500, y - 3.500); q.lineTo(X + 3.500, y + 3.500); q.moveTo(X + 3.500, y - 3.500); q.lineTo(X - 3.500, y + 3.500); q.stroke(); q.strokeStyle = ink.bad; q.lineWidth = 2.200; } } else { const edit = EDITS.includes(a.block), r = edit ? h / 2 - 2 : h / 2 - (h > 20 ? 7 : 4.500); q.strokeStyle = edit ? ink.key : ink.soft; q.lineWidth = edit ? 3 : 2; q.beginPath(); q.moveTo(X, y - r); q.lineTo(X, y + r); q.stroke(); } }
    q.beginPath(); q.arc(end + 1, y, 4, 0, 7); q.fillStyle = quiet < 12 || run && !bad ? ink.good : ink.panel; q.fill(); q.strokeStyle = quiet < 12 || run && !bad ? ink.good : bad ? ink.wait : ink.soft; q.lineWidth = 2; q.stroke();
    cv.setAttribute('aria-label', W.life(acts.length, ago_(quiet)));
  }
  function lifelines() {
    const css = getComputedStyle(document.body), v = k => css.getPropertyValue(k).trim(), ink = { line: v('--line'), soft: v('--soft'), ink: v('--ink'), key: v('--key'), panel: v('--panel'), bad: '#e5484d', wait: '#e9a417', good: '#2fb866' };
    for (const c of V.cards.values()) { const m = V.minds.get(c.id); if (m?.state === 'works' && c.el.isConnected && c.el.seen !== false) lifeline(c, m, ink); }
  }
  function nearest(cv, m, x) { const now = clock(); let best = null, near = 14; for (const a of V.seen.get(m.id)?.values() || []) { const d = Math.abs(at_(cv.clientWidth, a.t, now) - x); if (d <= near) { near = d; best = a; } } return best ? `${ago_(now - best.t)}: ${best.text}${best.how === 'failed' ? ` (${W.bad})` : ''}` : ''; }

  function emblem(t) {
    if (box.emblem.hidden) return; const q = box.emblem.getContext('2d'), list = phases(); q.clearRect(0, 0, 260, 170); q.save(); q.scale(1.450, 1.450);
    drawCarpet(q, 90, 66, 1, t, look_(), { id: 'minds' + V.part, name: '', phases: list.map(p => p.title), phase: list.findLast(p => p.is === 'now')?.title, agents: [...V.minds.values()].filter(m => !m.again).map(m => ({ id: m.id, label: m.label, phase: m.phase || '', state: m.state, model: m.model || '' })) }, { plain: true, ended: V.run.ended ? 0 : null }); q.restore();
  }

  /* those at work move; whoever stands still stands still here too. Few pictures a second: the Mac may be in a conversation */
  let moved = 0, told_ = 0, look0 = null;
  function breathe(at) {
    if (!V) return; requestAnimationFrame(breathe); if (at - moved < 70) return; moved = at;
    if (at - told_ > 1000) { told_ = at; if (V.minds.size) paint(); }                       // the clocks go on between two answers
    if (look0 !== look_()) { look0 = look_(); for (const c of V.cards.values()) c.drawn = ''; if (V.minds.size) paint(); }
    if (calm()) { if (!box.emblem.drawn) { box.emblem.drawn = true; emblem(1); } return; }
    emblem(at / 1000); let n = 0; for (const c of V.cards.values()) { const m = V.minds.get(c.id); if (n < 16 && m?.state === 'works' && m.pulse?.is !== 'still' && c.el.seen) { n++; figure(c, m, at / 1000); } }
  }

  /* ── opening and closing ──────────────────────────────────────────────── */

  let back = null;
  const remember_ = () => { try { V ? sessionStorage.setItem(STORE, JSON.stringify([V.map, V.who, V.part, V.open])) : sessionStorage.removeItem(STORE); } catch { /* then a new version of the page starts without it */ } };
  function openMinds(map, who, part = '', mind = '') {
    W = hebrew() ? HE : EN; box ||= build(); if (!V) back = document.activeElement; const was = !!V; V = fresh(map, who, part); if (!part) { const o = others().filter(o => o.who === who); V.part = (o.findLast(q => q.on && q.b === 'workflow') || o.findLast(q => q.on) || o.at(-1))?.part || ''; }
    Object.assign(box, { tabsig: null, roadkey: null, lookkey: null }); box.emblem.drawn = false; box.watcher.disconnect(); box.close.setAttribute('aria-label', W.close); box.sheet.setAttribute('aria-label', W.title); box.tabs.setAttribute('aria-label', W.runs); box.sheet.dir = hebrew() ? 'rtl' : 'ltr';
    box.sheet.hidden = false; box.body.scrollTop = 0; document.body.classList.add('with-minds'); legend(); paint(); remember_(); if (!was) { box.sheet.focus({ preventScroll: true }); requestAnimationFrame(breathe); } follow(V); if (mind) later(mind);
  }
  /* a card opens as soon as it is there. Nobody clicked, so its first prompt stays behind its button */
  function later(id) { const mine = V, wait = setInterval(() => { if (V !== mine) return clearInterval(wait); if (V.minds.size) { clearInterval(wait); if (V.minds.has(id) && V.minds.size > 1) reveal(id, false); } }, 100); }
  function close() { if (!V) return; V = null; box.watcher.disconnect(); box.sheet.hidden = true; box.lanes.replaceChildren(); document.body.classList.remove('with-minds'); remember_(); if (back?.isConnected) back.focus({ preventScroll: true }); }

  addEventListener('keydown', e => { if (V && e.key === 'Escape' && !(e.target instanceof Element && e.target.matches('textarea, input') && !box.sheet.contains(e.target))) { e.preventDefault(); e.stopPropagation(); if (V.ways?.chosen) { V.ways.chosen = V.ways.note = ''; paint(); } else close(); } }, true);
  /* whatever carries data-minds='["map","who","part"]' opens it when clicked */
  addEventListener('click', e => { const b = e.target instanceof Element && e.target.closest('[data-minds]'); if (b) try { openMinds(...JSON.parse(b.dataset.minds)); } catch { /* not for us */ } });
  addEventListener('DOMContentLoaded', () => { try { const [map, who, part, open_] = JSON.parse(sessionStorage.getItem(STORE)); openMinds(map, who, part, open_); } catch { /* it was not open */ } });

  return window.openMinds = Object.assign(openMinds, { ask: fetched, send, close, isOpen: () => !!V });       // on window too: the rest of the page asks there whether it is loaded
})();
