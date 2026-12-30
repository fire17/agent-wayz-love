/* Time. openHistory('RealTalk') shows a whole project from its first moment until now: a row for each session, its work as a road that is thick where it worked hard and thin where it
   rested, what the person asked as signposts, versions as flags, helpers as small lanes, and how one session handed over to the next. openHistory.map(id) shows one map the same way:
   every stop as a bar from when it was asked for to when it was reached, in lanes by agent. What others wrote (names, words, descriptions) only ever goes in as text. */
'use strict';

const openHistory = (() => {
  const EDGE_ = 74; let TOP = 78;                                          // room to the right of now; the time, and the flags under it, above the rows
  const HEAD = 40, AGAIN = 10000, STORE = 'wayz-history', LAST = 'wayz-history-project';

  /* ── words ────────────────────────────────────────────────────────────── */

  const EN = {
    button: 'Time', lanes: 'Time on lanes', project: 'A whole project', which: 'Choose a project', find: 'Search what was asked and done', filter: 'Its name, or a folder', close: 'Close', all: 'All', day: 'Last day', hours: 'Last 3 hours', hour: 'Last hour', quiet: 'Skip quiet time', now: 'now', closer: 'Zoom in', wider: 'Zoom out', whole: 'All of the time',
    s: n => `${n} s`, min: n => `${n} min`, h: (h, m) => m ? `${h} h ${m} min` : `${h} h`, d: (d, h) => h ? `${d} days ${h} h` : `${d} days`, ago: s => `${s} ago`, just: 'just now',
    sessions: n => n === 1 ? '1 session' : `${n} sessions`, commits: n => n === 1 ? '1 commit' : `${n} commits`, sum: (w, n, c, v) => `${w} of work in ${n}${c ? `, ${c}` : ''}${v ? `, version ${v}` : ''}`, reading: p => `Everything ever written here is being read, once: ${p} %`, looking: 'Looking for its sessions…', none: 'No session on this Mac belongs to it.', wrong: 'No answer from the server. Asking again.', off: 'This page cannot ask for it: Agent Wayz is not running.',
    worked: s => `${s} at work`, here: (a, b) => `${a} of ${b} on this project`, rested: s => `quiet for ${s}`, state: { works: 'at work now', needs: 'has a question for you', rests: 'resting', gone: 'closed' }, more: n => `and ${n} more`, helpers: n => n === 1 ? '1 helper' : `${n} helpers`,
    kinds: { helper: 'Subagent', workflow: 'Ultracode', lane: 'Worked for this session' }, aboard: (a, b) => `${a} of ${b} came back`, asked: 'You asked', voice: 'You said, by voice', aloud: 'You said aloud', askeds: n => `${n} things you asked for`, worked_on: 'What it was busy with', from: 'From', until: 'to', took: s => `took ${s}`,
    model: 'Model', tokens: 'Tokens', acts: 'Actions', turns: 'Turns', files: 'Files changed', filesof: (n, c) => c > n ? `${n}, ${c} times` : `${n}`, work: 'At work', folds: 'Memory folded', came: 'Commits', why: 'Why it is here', notmine: 'Does not belong', belongs: 'Belongs', doubt: n => n === 1 ? 'One more might belong' : `${n} more might belong`, doubts: 'Do these belong too?', undo: 'Ask me again', nolonger: 'You said that these do not belong', first: 'What you asked for there', nothing: 'Nothing you said there is on record.',
    because: { ran: w => `It ran in the project’s folder, ${w.n} % of the time`, changed: w => `It changed files there, ${w.n} times`, touched: w => `It worked on that folder from elsewhere, ${w.n} times`, called: () => 'It bears its name', beside: w => `It ran in a folder called ${w.text}`, said: w => `You spoke of it there, ${w.n} times`, began: () => 'Another session of the project branched off from it', branch: () => 'It branched off from a session of the project', lane: () => 'It worked for a session of the project', you: () => 'You said so' },
    link: { branch: 'Went on as a branch', message: 'A message', files: 'Went on with the same files' }, version: v => `Version ${v}`, commit: 'A commit', by: 'By', seeded: 'The time comes from the project’s own list of versions; there is no tag.', lookhere: 'Look closer', hits: n => n === 1 ? 'Found once' : `Found ${n} times`, nohits: 'Nothing found.', hitkind: { ask: 'you asked', step: 'it did', helper: 'helper', commit: 'commit', name: 'session' }, silent: s => `${s} quiet`,
    legend: ['thick: worked hard', 'dotted: rested', 'pale: on something else', 'you asked', 'a version', 'handed over'], point: 'messages: point at a row to see its own', there: (a, b) => `${a} of ${b} worked then`, maplegend: ['asked for', 'being driven', 'waits', 'closed road', 'reached', 'lies there, though the road is free', 'as it was imagined'],
    against: (d, l, w, b, k) => [`Imagined: ${d} of driving, as soon as what it needs is there.`, l ? `Really there ${l}.` : '', w ? `Waited ${w}.` : '', b ? (b === 1 ? 'The road was closed once.' : `The road was closed ${b} times.`) : '', k ? (k === 1 ? 'One step back, and another way.' : `${k} steps back.`) : ''].filter(Boolean).join(' '), later: t => `${t} later than imagined`, sooner: t => `${t} sooner than imagined`,
    longest: (t, s) => `Longest drive: ${t}, ${s}`, lies: (t, s) => `Lies longest: ${t}, ${s}`, alllies: n => `${n} waypointz lie there, though nothing is in their way`, nolies: 'Nothing lies neglected.', nobody: 'Nobody yet', stops: n => n === 1 ? '1 waypoint' : `${n} waypointz`, reached: n => `${n} reached`, driving: n => `${n} driving`, open: n => `${n} open`, liesfor: s => `lies for ${s}`, heldfor: s => `held for ${s}`, drivesfor: s => `for ${s} now`, onmap: 'Show it on the map', history: 'What happened', askedat: 'Asked for', drove: s => `Driven for ${s}`, waited: s => `Waited ${s} before anybody drove`, op: { drive: 'set off', step: 'on the way', wait: 'waits', arrive: 'reached', block: 'road closed', back: 'opened again' }, nomap: 'There is no live map.',
  };
  const HE = {
    button: 'זמן', lanes: 'הזמן על המסלולים', project: 'פרויקט שלם', which: 'לבחור פרויקט', find: 'חיפוש במה שביקשת ובמה שנעשה', filter: 'השם שלו, או תיקייה', close: 'סגירה', all: 'הכול', day: 'היממה האחרונה', hours: '3 השעות האחרונות', hour: 'השעה האחרונה', quiet: 'לדלג על זמן שקט', now: 'עכשיו', closer: 'להתקרב', wider: 'להתרחק', whole: 'כל הזמן',
    s: n => `${n} שנ׳`, min: n => `${n} דק׳`, h: (h, m) => m ? `${h} שע׳ ו־${m} דק׳` : `${h} שע׳`, d: (d, h) => h ? `${d} ימים ו־${h} שע׳` : `${d} ימים`, ago: s => `לפני ${s}`, just: 'ממש עכשיו',
    sessions: n => n === 1 ? 'שיחה אחת' : `${n} שיחות`, commits: n => n === 1 ? 'קומיט אחד' : `${n} קומיטים`, sum: (w, n, c, v) => `${w} של עבודה ב${n}${c ? `, ${c}` : ''}${v ? `, גרסה ${v}` : ''}`, reading: p => `כל מה שנכתב כאן אי פעם נקרא עכשיו, פעם אחת: ${p} %`, looking: 'מחפש את השיחות שלו…', none: 'אין במק הזה שיחה ששייכת אליו.', wrong: 'אין תשובה מהשרת. שואל שוב.', off: 'הדף הזה לא יכול לשאול: Agent Wayz לא רץ.',
    worked: s => `${s} בעבודה`, here: (a, b) => `${a} מתוך ${b} על הפרויקט הזה`, rested: s => `שקט כבר ${s}`, state: { works: 'עובד עכשיו', needs: 'יש לו שאלה אליך', rests: 'נח', gone: 'סגור' }, more: n => `ועוד ${n}`, helpers: n => n === 1 ? 'עוזר אחד' : `${n} עוזרים`,
    kinds: { helper: 'תת־סוכן', workflow: 'אולטרה־קוד', lane: 'עבד בשביל השיחה הזאת' }, aboard: (a, b) => `${a} מתוך ${b} חזרו`, asked: 'ביקשת', voice: 'ביקשת בקול', aloud: 'אמרת בקול', askeds: n => `${n} דברים שביקשת`, worked_on: 'במה הוא היה עסוק', from: 'מ', until: 'עד', took: s => `לקח ${s}`,
    model: 'מודל', tokens: 'טוקנים', acts: 'פעולות', turns: 'תורות', files: 'קבצים ששונו', filesof: (n, c) => c > n ? `${n}, ${c} פעמים` : `${n}`, work: 'בעבודה', folds: 'הזיכרון קופל', came: 'קומיטים', why: 'למה הוא כאן', notmine: 'לא שייך', belongs: 'שייך', doubt: n => n === 1 ? 'אולי שייכת עוד אחת' : `אולי שייכות עוד ${n}`, doubts: 'גם אלה שייכות?', undo: 'לשאול אותי שוב', nolonger: 'אמרת שאלה לא שייכות', first: 'מה ביקשת שם', nothing: 'אין רישום של משהו שאמרת שם.',
    because: { ran: w => `הוא רץ בתיקייה של הפרויקט, ${w.n} % מהזמן`, changed: w => `הוא שינה שם קבצים, ${w.n} פעמים`, touched: w => `הוא עבד על התיקייה הזאת ממקום אחר, ${w.n} פעמים`, called: () => 'הוא נקרא על שמו', beside: w => `הוא רץ בתיקייה בשם ${w.text}`, said: w => `דיברת שם על הפרויקט, ${w.n} פעמים`, began: () => 'שיחה אחרת של הפרויקט התפצלה ממנו', branch: () => 'הוא התפצל משיחה של הפרויקט', lane: () => 'הוא עבד בשביל שיחה של הפרויקט', you: () => 'אתה אמרת' },
    link: { branch: 'המשיך כענף', message: 'הודעה', files: 'המשיך עם אותם קבצים' }, version: v => `גרסה ${v}`, commit: 'קומיט', by: 'מי', seeded: 'השעה היא מהרשימה של הפרויקט עצמו; אין תג.', lookhere: 'להתקרב', hits: n => n === 1 ? 'נמצא פעם אחת' : `נמצא ${n} פעמים`, nohits: 'לא נמצא כלום.', hitkind: { ask: 'ביקשת', step: 'נעשה', helper: 'עוזר', commit: 'קומיט', name: 'שיחה' }, silent: s => `${s} שקט`,
    legend: ['עבה: עבד קשה', 'מנוקד: נח', 'חיוור: על משהו אחר', 'ביקשת', 'גרסה', 'העביר הלאה'], point: 'הודעות: להצביע על שורה כדי לראות את שלה', there: (a, b) => `${a} מתוך ${b} עבדו אז`, maplegend: ['ביקשת', 'בנסיעה', 'מחכה', 'דרך סגורה', 'הגיע', 'מונח שם, אף שהדרך פנויה', 'כמו שדמיינו'],
    against: (d, l, w, b, k) => [`בדמיון: ${d} של נסיעה, ברגע שמה שצריך כבר שם.`, l ? `באמת הגיע ${l}.` : '', w ? `חיכה ${w}.` : '', b ? (b === 1 ? 'הדרך נסגרה פעם אחת.' : `הדרך נסגרה ${b} פעמים.`) : '', k ? (k === 1 ? 'צעד אחד אחורה, ודרך אחרת.' : `${k} צעדים אחורה.`) : ''].filter(Boolean).join(' '), later: t => `${t} אחרי מה שדמיינו`, sooner: t => `${t} לפני מה שדמיינו`,
    longest: (t, s) => `הנסיעה הכי ארוכה: ${t}, ${s}`, lies: (t, s) => `מונח הכי הרבה: ${t}, ${s}`, alllies: n => `${n} תחנות מונחות שם, אף ששום דבר לא מפריע`, nolies: 'שום דבר לא מוזנח.', nobody: 'עוד אף אחד', stops: n => n === 1 ? 'תחנה אחת' : `${n} תחנות`, reached: n => `${n} הושגו`, driving: n => `${n} בנסיעה`, open: n => `${n} פתוחות`, liesfor: s => `מונח כבר ${s}`, heldfor: s => `מחכה כבר ${s}`, drivesfor: s => `כבר ${s}`, onmap: 'להראות על המפה', history: 'מה קרה', askedat: 'ביקשת', drove: s => `בנסיעה ${s}`, waited: s => `חיכה ${s} עד שמישהו יצא`, op: { drive: 'יצא לדרך', step: 'בדרך', wait: 'מחכה', arrive: 'הגיע', block: 'הדרך סגורה', back: 'נפתח שוב' }, nomap: 'אין מפה חיה.',
  };
  const hebrew = () => /^he/.test(document.documentElement.lang); let W = EN;
  const span = s => { s = Math.max(0, Math.round(s)); return s < 60 ? W.s(s) : s < 3570 ? W.min(Math.round(s / 60)) : s < 172800 ? W.h(Math.floor((s + 30) / 3600), Math.floor((s + 30) % 3600 / 60)) : W.d(Math.floor(s / 86400), Math.round(s % 86400 / 3600) % 24); };
  const many = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n || 0), called = m => typeof mindName === 'function' ? mindName(m) : String(m || '');
  const lang = () => hebrew() ? 'he' : 'en-GB', when = new Map();
  const say_ = (t, how) => { const key = lang() + how; if (!when.has(key)) when.set(key, new Intl.DateTimeFormat(lang(), { time: { hour: '2-digit', minute: '2-digit' }, day: { day: 'numeric', month: 'short' }, week: { weekday: 'short', day: 'numeric', month: 'short' }, month: { month: 'short', year: 'numeric' }, full: { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } }[how])); return when.get(key).format(t * 1000); };

  /* ── small tools ──────────────────────────────────────────────────────── */

  const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null && k !== '')); return e; };
  const NS = 'http://www.w3.org/2000/svg', icon = d => { const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s; };
  const ICONS = { close: 'M5 5l10 10M15 5L5 15', down: 'M5 8l5 5 5-5', plus: 'M10 4v12M4 10h12', minus: 'M4 10h12', find: 'M8.500 3.500a5 5 0 1 0 0 10 5 5 0 0 0 0-10M12.300 12.300L17 17' };
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches, own_ = text => make('span', { textContent: text, dir: 'auto' });
  async function fetched(path, q, post) {
    const r = await fetch(`${path}?${new URLSearchParams({ key: window.LIVE || '', ...(post ? {} : q) })}`, post ? { method: 'POST', body: JSON.stringify(q) } : { cache: 'no-store' }), d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || ''); return d;
  }
  const fits = new Map();
  function clipped(c, text, width) {                                        // as much of a text as there is room for
    const key = c.font + Math.round(width) + text; let v = fits.get(key); if (v !== undefined) return v; v = text;
    if (c.measureText(text).width > width) { let a = 0, b = text.length; while (a < b) { const m = (a + b + 1) >> 1; if (c.measureText(text.slice(0, m).trimEnd() + '…').width <= width) a = m; else b = m - 1; } v = a > 2 ? text.slice(0, a).trimEnd() + '…' : ''; }
    if (fits.size > 6000) fits.clear(); fits.set(key, v); return v;
  }
  function write(c, text, x, y, width, { size = 13, weight = 400, color = '#000', align = 'left' } = {}) {
    c.font = `${weight} ${size}px ${FACE}`; const v = width ? clipped(c, text, width) : text; if (!v) return 0; c.direction = RTL.test(v) ? 'rtl' : 'ltr'; c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = color; c.fillText(v, x, y); return c.measureText(v).width;
  }

  /* ── time that can be folded ──────────────────────────────────────────── */

  /* Pieces of the time, each with its own pace. Where nobody did anything for long, a long time can take little room; then `quiet` is on it. u is a second as wide as it is drawn */
  function scaled(from, to, busy, fold) {
    const out = [{ t: from, u: 0, k: 1 }]; if (!fold || !busy.length) return out;
    const rows = busy.map(b => [Math.max(from, b[0]), Math.min(to, b[1])]).filter(b => b[1] >= b[0]).sort((a, b) => a[0] - b[0]), join = []; for (const b of rows) { const l = join.at(-1); if (l && b[0] <= l[1] + 600) l[1] = Math.max(l[1], b[1]); else join.push([...b]); }
    const work = join.reduce((s, b) => s + b[1] - b[0], 0), least = Math.max(1800, work * .03), short = Math.max(300, work * .02); let at = from; const gaps = [];
    for (const [a, b] of [...join, [to, to]]) { if (a - at > least) gaps.push([at, a]); at = Math.max(at, b); }
    for (const [a, b] of gaps) { const l = out.at(-1), u = l.u + (a - l.t) * l.k; if (a > l.t) out.push({ t: a, u, k: short / (b - a), quiet: b - a }); else Object.assign(l, { k: short / (b - a), quiet: b - a }); out.push({ t: b, u: u + short, k: 1 }); }
    return out;
  }
  const piece = (list, key, v) => { let a = 0, b = list.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (list[m][key] <= v) a = m; else b = m - 1; } return list[a]; };
  // Beyond either end, keep margins and the live clock invertible.
  const U = t => {
    if (V.curve) {
      const d=t-V.from, axis=V.curve;
      return d<0 ? d : d>axis.end ? axis.total+d-axis.end : axis.project(d);
    }
    const p = piece(V.scale, 't', t); return p.u + (t - p.t) * p.k; }, T = u => {
    if (V.curve) {
      const axis=V.curve;
      return V.from+(u<0 ? u : u>axis.total ? axis.end+u-axis.total : axis.time(u));
    }
    const p = piece(V.scale, 'u', u); return p.t + (u - p.u) / p.k; };
  const X = t => (U(t) - V.a) * V.k, back_ = x => T(V.a + x / V.k);

  /* ── what is open ─────────────────────────────────────────────────────── */

  let V = null, box = null, before = null;
  const clock = () => Date.now() / 1000 + (V?.off || 0);
  const fresh = (mode, name) => ({ mode, name, data: null, rows: [], every: [], there: null, a: 0, k: 0, off: 0, scale: [{ t: 0, u: 0, k: 1 }], from: Date.now() / 1000 - 43200, pinned: true, fold: false, pick: null, hover: null, hits: null, q: '', tiles: new Map(), asks: 0, dirty: true, spots: [], y: new Map() });
  const width = () => Math.max(100, box.map.clientWidth);
  const end = () => U(clock()), least = () => (width() - EDGE_ - 14) / Math.max(60, end() - U(V.from));

  function reach(a, k) {                                                     // never past the beginning or far past now, never closer than makes sense
    V.k = clamp(k, least(), Math.max(least(), V.curve ? 100 : 3)); const right = end() + EDGE_ / V.k - width() / V.k, left = U(V.from) - 14 / V.k; V.a = clamp(a, Math.min(left, right), Math.max(left, right)); V.pinned = V.a >= right - 2 / V.k; V.all = V.k <= least() * 1.002; V.dirty = true;
  }
  function zoom(f, x = width() - EDGE_) { const u = V.a + x / V.k, k = clamp(V.k * f, least(), Math.max(least(), V.curve ? 100 : 3)); reach(V.pinned && x > width() - EDGE_ - 60 ? 1e12 : u - x / k, k); glide(null); closerLook(); }
  function show_(a, b) { const k = (width() - 40) / Math.max(30, U(b) - U(a)); glide({ a: U(a) - 20 / k, k }); }      // this stretch of time, over the whole width
  const last_ = s => s ? show_(Math.max(V.from, back_since(s)), clock() + EDGE_ / width() * s) : glide({ a: U(V.from), k: least() });
  function back_since(s) { return clock() - s; }
  let way = null;
  function glide(to) { if (!to) { way = null; return; } if (calm()) { reach(to.a, to.k); closerLook(); return; } way = { ...to, a0: V.a, k0: V.k, t: performance.now() }; V.dirty = true; }
  function gliding(at) { if (!way) return; const e = ease((at - way.t) / 420), k = Math.exp(mix(Math.log(way.k0), Math.log(way.k), e)), w = width(), mid0 = way.a0 + w / 2 / way.k0, mid1 = way.a + w / 2 / way.k, share_ = way.k === way.k0 ? e : (1 / k - 1 / way.k0) / (1 / way.k - 1 / way.k0); reach(mix(mid0, mid1, clamp(share_)) - w / 2 / k, k); if (at - way.t > 420) { reach(way.a, way.k); way = null; closerLook(); } }

  /* ── from the server ──────────────────────────────────────────────────── */

  async function follow(mine) {
    if (V !== mine) return; let wait = AGAIN;
    if (!document.hidden && mine.mode === 'project' && mine.name) {
      try {
        const d = await openHistory.ask('history', { project: mine.name }); if (V !== mine) return;
        if (d.reading) { note(d.reading[1] ? W.reading(Math.floor(100 * d.reading[0] / d.reading[1])) : W.looking); wait = 500; } else { taken(d); wait = Math.max(d.sessions.some(s => s.state === 'works') ? AGAIN : AGAIN * 3, (d.took || 0) * 25000); }
      } catch (why) { if (V !== mine) return; if (!mine.data) note(why.message && !/fetch|load/i.test(why.message) ? why.message : W.wrong); wait = 4000; }
    }
    clearTimeout(mine.timer); mine.timer = setTimeout(() => follow(mine), wait);
  }
  function taken(d) {
    const first = !V.data, t = V.data && back_(0); V.data = d; V.off = d.now - Date.now() / 1000; V.from = d.from; V.name = d.project.name; const there = V.there; V.every = d.sessions.map((s, i) => ({ id: s.id, s, i })); V.rows = there ? V.every.filter(r => there.has(r.id)) : V.every; try { localStorage.setItem(LAST, d.project.name); } catch { /* it is asked for the next time */ }
    const rates = d.sessions.filter(s => s.bin > 60).flatMap(s => s.flow.map(f => rate(f[1]))).sort((a, b) => a - b); V.full = rates.length > 40 ? clamp(rates[Math.floor(rates.length * .97)], .6, 2.8) : 2.8;
    note(d.sessions.length ? '' : W.none); refold(); if (first) { reach(U(V.from), 0); V.pick ||= null; } else if (!V.pinned) reach(U(t), V.k); if (V.pick?.kind === 'session' || V.pick?.kind === 'doubt') card(V.pick); head(); column(); closerLook(); remember_();
  }
  const rate = l => -Math.log(1.004 - Math.min(100, l) / 100);              // of a level, how much was done: a level is nearly full soon, this is not
  const busy = () => V.mode === 'map' ? V.rows.flatMap(r => r.stops.flatMap(s => [[s.asked, s.asked + 60], ...s.parts.map(p => [p.s, p.e])])) : V.data ? V.data.sessions.flatMap(s => [...(s.own || s.spans), ...s.helpers.map(h => [h.s, h.e || clock()])]).concat([[clock() - 60, clock()]]) : [];
  function refold() {
    const spans = busy(), finish = clock();
    V.curve = null;
    V.scale = scaled(V.from, finish, spans, V.fold === true);
    if (V.fold === 'parabolic') {
      const marks = V.mode === 'map' ? app.boards.get(V.name).events.map(e=>e.t) :
        spans.flat().concat((V.data?.sessions || []).flatMap(s=>s.labels.map(l=>l[0])),
          (V.data?.commits || []).map(c=>c.t), (V.data?.versions || []).map(v=>v.t));
      const times = marks.filter(Number.isFinite).map(t=>t-V.from).sort((a,b)=>a-b);
      V.curve = DriveTime.scale(times,finish-V.from,'parabolic');
    }
    V.dirty = true;
  }
  function changeScale(mode) {
    const a = back_(0), b = back_(width()), all = V.all;
    glide(null);
    V.fold = mode;
    refold();
    if (all) reach(0,0);
    else reach(U(a), width()/Math.max(.01, U(b)-U(a)));
    head(); closerLook(); remember_();
  }

  /* With many sessions, a closer look at some stretch of time shows those who worked then; the others come back with it */
  function whoWasThere(a, b) {
    const few = V.every.length > 16 && !V.all ? V.every.filter(r => r.s.spans.some(([x, y]) => x < b && y > a) || r.s.helpers.some(h => h.s < b && (h.e || b) > a) || r.id === V.pick?.row) : V.every, use = few.length ? few : V.every, sig = use === V.every ? null : new Set(use.map(r => r.id));
    if (sig?.size === V.there?.size && (!sig || [...sig].every(id => V.there.has(id)))) return; V.there = sig; V.rows = use; box.there.textContent = sig ? W.there(use.length, V.every.length) : ''; column();
  }
  /* When one looks closer, the rows in sight are asked for more: what it was busy with there, and minute by minute how hard it worked */
  let closer = 0;
  function closerLook() {
    clearTimeout(closer); if (V?.mode !== 'project' || !V.data) return;
    closer = setTimeout(() => {
      const mine = V, a = back_(0), b = Math.min(clock(), back_(width())), top = box.rows.scrollTop, bottom = top + box.rows.clientHeight; if (!V || b <= a) return; remember_(); whoWasThere(a, b);
      for (const r of V.rows.filter(r => r.y < bottom && r.y + r.h > top && r.h >= 60 && r.s.begin < b && r.s.end > a).slice(0, 9)) {
        const old = V.tiles.get(r.id), x = Math.max(a, r.s.begin), y = Math.min(b, r.s.end + 60), room = (y - x) * V.k; if (room < 90 || old && old.a <= x && old.b >= y - 90 && old.k < V.k * 1.5 && old.k > V.k / 1.5) continue;
        const wide = (y - x) * .5, from = Math.max(r.s.begin - 60, x - wide), to = Math.min(r.s.end + 60, y + wide), tile = { a: from, b: to, k: V.k, wait: true }; if (old && !old.wait) Object.assign(tile, { flow: old.flow, labels: old.labels, a_: old.a, b_: old.b }); V.tiles.set(r.id, tile);
        openHistory.ask('history/steps', { project: V.data.project.name, session: r.id, from: Math.round(from), to: Math.round(to), n: clamp(Math.round((to - from) * V.k / 150), 2, 60) }).then(d => { if (V !== mine) return; Object.assign(tile, { flow: d.flow, labels: d.labels, a_: from, b_: to, wait: false }); V.dirty = true; }, () => { if (V === mine) V.tiles.delete(r.id); });
      }
    }, 160);
  }

  /* ── where the rows stand ─────────────────────────────────────────────── */

  const LANE = 13, LINE = 25;
  function packed(list, most) {                                             // helpers that were there at the same time get lanes of their own
    const ends = []; let over = 0; for (const h of list) { let i = ends.findIndex(e => e < h.s - 60); if (i < 0) i = ends.length; if (i >= most) { h.lane = -1; over++; continue; } h.lane = i; ends[i] = h.e || Infinity; } return { n: ends.length, over };
  }
  function stand() {
    let y = TOP + 6; const n = V.rows.length, plain = n <= 7 ? clamp((box.rows.clientHeight - TOP - 20) / Math.max(1, n) - 50, 98, 128) : n <= 16 ? 78 : n <= 40 ? 46 : 34, chosen = V.pick?.row;
    for (const r of V.rows) {
      if (V.mode === 'map') r.h = r.stops.length * LINE + 24;
      else { const open_ = r.id === chosen, base = open_ ? Math.max(98, plain) : plain, p = packed(r.s.helpers, open_ ? 12 : plain >= 78 ? 3 : 0); r.over = p.over; r.lanes = p.n; r.h = base + Math.max(0, p.n) * LANE + (p.n ? 6 : 0); r.big = base >= 78; r.road = base >= 78 ? (base >= 98 ? 32 + base * .16 : 38) : r.h / 2; r.thick = base >= 78 ? 11 + clamp((base - 98) * .16, 0, 5) : base > 40 ? 7.5 : 5.5; }
      r.y = y; y += r.h;
    }
    V.tall = y + 26; box.tall.style.height = V.tall + 'px';
  }

  /* ── the column of names ──────────────────────────────────────────────── */

  const look_ = () => (typeof app === 'object' && app.world?.look) || { tiers: [['#2f9bff', '#0b4f9e', '#cfe8ff']], shade: 'rgba(23,37,84,.18)', eye: '#101936' };
  function genie(cv, model, seed, still = true, asleep = false) {
    const c = cv.getContext('2d'), w = cv.width, h = cv.height; c.clearRect(0, 0, w, h); if (typeof drawBeing !== 'function') return; const b = beingOf({ model, fuel: .35, effort: '' }, seed), tall = FORMS[b.form]?.tall || 47;
    drawBeing(c, { x: w * .52, y: h * .94, scale: Math.min(h * .84 / (tall + 4), w / 44), angle: 0, seed, still, asleep }, still ? 1 : performance.now() / 1000, look_(), b);
  }
  function column() {
    stand(); const kept = new Map([...box.names.children].map(b => [b.dataset.id, b])), chosen = V.pick?.row;
    box.names.replaceChildren(...V.rows.map((r, i) => {
      const b = kept.get(r.id) || make('button', { type: 'button' }, Object.assign(make('canvas'), { width: 76, height: 88 }), make('b', { dir: 'auto' }), make('p')), small = r.h < 60; b.dataset.id = r.id; b.className = small ? 'small' : ''; b.style.top = r.y + 'px'; b.style.height = r.h + 'px'; b.setAttribute('aria-pressed', V.mode === 'project' && r.id === chosen); b.onclick = () => V.mode === 'map' ? r.name && meetThere(r.name) : choose({ kind: 'session', row: r.id }); b.onmouseenter = () => { V.hover = { row: r.id }; V.dirty = true; }; b.onmouseleave = () => { V.hover = null; V.dirty = true; };
      const brief = n => n < 3600 ? W.min(Math.max(1, Math.round(n / 60))) : n < 172800 ? W.h(Math.round(n / 3600), 0) : W.d(Math.round(n / 86400), 0);
      const [name, facts, model, on] = V.mode === 'map' ? [r.name || W.nobody, [W.stops(r.stops.length), r.drives ? W.driving(r.drives) : '', r.open ? W.open(r.open) : ''].filter(Boolean).join(', '), r.model, r.drives] : [r.s.name, r.s.state === 'works' || r.s.state === 'needs' ? W.state[r.s.state] : (small ? brief : n => W.worked(span(n)))(r.s.own && r.s.mine > 60 ? r.s.mine : r.s.worked), r.s.model, r.s.state === 'works'];
      b.children[1].textContent = name; b.children[1].title = name; b.children[2].replaceChildren(on ? make('i') : '', facts, V.mode === 'project' && !small ? make('span', { textContent: `${say_(r.s.begin, 'full')}` }) : ''); const sig = [model, r.i ?? i, app?.world?.id].join(); if (b.dataset.sig !== sig) { b.dataset.sig = sig; genie(b.firstChild, model, r.i ?? i); } b.firstChild.style.visibility = V.mode === 'map' && !r.name ? 'hidden' : ''; return b;
    }));
    const n = V.mode === 'project' ? V.data?.maybe.length || 0 : 0; box.doubt.hidden = !n && !V.data?.no?.length; box.doubt.textContent = n ? W.doubt(n) : W.nolonger; V.dirty = true;
  }
  function meetThere(name) { close(); if (typeof meet === 'function') meet(name); }

  /* ── the picture ──────────────────────────────────────────────────────── */

  let ink = null;
  function inks() {
    const css = getComputedStyle(box.sheet), v = k => css.getPropertyValue(k).trim(); ink = Object.fromEntries(['panel', 'ink', 'soft', 'line', 'key', 'tray', 'go', 'go-dark', 'go-light', 'pale', 'gold', 'warm', 'bad', 'night', 'said', 'ask'].map(k => [k.replace('-', '_'), v('--' + k)])); ink.look = `${app?.world?.id} ${lang()}`;
  }
  const HOUR = 3600, STEPS = [60, 300, 600, 1800, HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR];
  const midnight = t => { const d = new Date(t * 1000); d.setHours(0, 0, 0, 0); return d.getTime() / 1000; }, days = (t, n) => { const d = new Date(t * 1000); d.setDate(d.getDate() + n); return d.getTime() / 1000; };

  function ticks(w) {                                                       // [time, what stands there, whether a day begins]
    if(V.curve) {
      const v={a:back_(0),b:back_(w),x:t=>X(t)/w,t:x=>back_(x*w)};
      return DriveTime.ticks(v,w,0,83).map(({t,step})=>{
        const big=step>=86400 || t===midnight(t);
        const time=step<60 ? new Date(t*1000).toTimeString().slice(0,8) : say_(t,'time');
        return [t,big ? say_(t,'day') : time,big];
      });
    }
    const out = [], a = back_(0), b = back_(w), day = 86400 * V.k; let step = STEPS.find(s => s * V.k >= 62);
    if (step) { for (let d = midnight(a); d < b; d = midnight(days(d, 1) + 7200)) for (let t = d; t < Math.min(b, d + 86400 - 1); t += step) { const h = new Date(t * 1000), midnight_ = t === d; if (t < a - step) continue; out.push([t, midnight_ ? say_(t, 'week') : say_(t, 'time'), midnight_, h]); } }
    else { const every = [1, 2, 7, 14, 30, 61, 122].find(n => n * day >= 74) || 244; let d = midnight(a); if (every === 7 || every === 14) while (new Date(d * 1000).getDay() !== (hebrew() ? 0 : 1)) d = days(d, -1); if (every >= 30) { const m = new Date(d * 1000); m.setDate(1); d = m.getTime() / 1000; } for (let i = 0; d < b && i < 400; i++) { out.push([d, say_(d, every >= 30 ? 'month' : 'day'), true]); if (every >= 30) { const m = new Date(d * 1000); m.setMonth(m.getMonth() + Math.round(every / 30)); d = m.getTime() / 1000; } else d = days(d, every); } }
    return out;
  }

  function ground(c, w, h) {
    c.fillStyle = ink.panel; c.fillRect(0, 0, w, h); const a = back_(0), b = back_(w);
    if (86400 * V.k > 60) for (let d = midnight(a) - 86400; d < b; d = midnight(days(d, 1) + 7200)) { const x0 = X(d + 22 * HOUR), x1 = X(d + 30 * HOUR); if (x1 > 0 && x0 < w && x1 - x0 > 2) { c.fillStyle = ink.night; c.fillRect(x0, 0, x1 - x0, h); } }
    const list = ticks(w); c.lineWidth = 1; for (const [t, , big] of list) { const x = Math.round(X(t)) + .5; if (piece(V.scale, 't', t).quiet && !big) continue; c.strokeStyle = ink.line; c.globalAlpha = big ? .9 : .42; c.beginPath(); c.moveTo(x, HEAD); c.lineTo(x, h); c.stroke(); } c.globalAlpha = 1; return list;
  }
  function seams(c, w, h) {                                                  // where quiet time is folded away
    for (const p of V.scale) if (p.quiet) { const x0 = X(p.t), x1 = X(p.t + p.quiet), m = (x0 + x1) / 2; if (x1 < 0 || x0 > w) continue; c.fillStyle = ink.tray; c.fillRect(x0, 0, x1 - x0, h); c.strokeStyle = ink.soft; c.globalAlpha = .4; c.lineWidth = 1.5; c.beginPath(); for (let y = TOP, i = 0; y < h; y += 7, i++) c.lineTo(m + (i % 2 ? 3 : -3), y); c.stroke(); c.globalAlpha = 1; }
  }
  function header(c, w, list) {
    c.fillStyle = ink.panel; c.fillRect(0, 0, w, HEAD); const order = [...list.filter(t => t[2]), ...list.filter(t => !t[2])], taken = [[X(clock()) - 26, X(clock()) + 26]]; if (!list.some(t => t[2] && X(t[0]) > 30 && X(t[0]) < 150)) { c.font = `600 12.5px ${FACE}`; const day = say_(back_(6), 86400 * V.k >= 74 ? 'week' : 86400 * V.k * 30 >= 74 ? 'day' : 'month'); taken.push([0, 8 + c.measureText(day).width]); write(c, day, 8, 20, 0, { size: 12.5, weight: 600, color: ink.ink }); }
    for (const [t, text, big] of order) { const p = piece(V.scale, 't', t); if (p.quiet && !big) continue; const x = X(t); c.font = `${big ? 600 : 400} 12.5px ${FACE}`; const l = c.measureText(text).width / 2; if (x < l - 4 || x > w - l || taken.some(([a, b]) => a < x + l + 8 && b > x - l - 8)) continue; taken.push([x - l, x + l]); write(c, text, x, 20, 0, { size: 12.5, weight: big ? 600 : 400, color: big ? ink.ink : ink.soft, align: 'center' }); }
    for (const p of V.scale) if (p.quiet) { const x = X(p.t + p.quiet / 2), l = 44; if (x > l && x < w - EDGE_ && !taken.some(([a, b]) => a < x + l && b > x - l)) { taken.push([x - l, x + l]); write(c, W.silent(span(p.quiet)), x, 20, 0, { size: 11.5, color: ink.soft, align: 'center' }); } }
    c.strokeStyle = ink.line; c.lineWidth = 1; c.beginPath(); c.moveTo(0, HEAD - .5); c.lineTo(w, HEAD - .5); c.stroke();
  }

  /* what came out of it, on a line of its own: a dot for each commit, a flag for each version */
  function flags(c, w) {
    const { commits, versions } = V.data, y = TOP - 9; c.fillStyle = ink.panel; c.globalAlpha = .86; c.fillRect(0, HEAD, w, 38); c.globalAlpha = 1;
    const dots = []; for (const m of commits) { const x = X(m.t); if (x < -9 || x > w + 9) continue; const l = dots.at(-1); if (l && x - l.x < 6) { l.list.push(m); continue; } dots.push({ x, list: [m] }); }
    for (const d of dots) { c.fillStyle = ink.soft; c.beginPath(); c.arc(d.x, y, Math.min(4.2, 2.4 + Math.log2(d.list.length) * .5), 0, 7); c.fill(); spot(d.x - 6, y - 6, 12, 14, { kind: 'commits', list: d.list }); }
    const taken = []; for (const v of [...versions].reverse()) {
      const x = X(v.t); if (x < -4 || x > w + 9) continue; c.font = `600 11.5px ${FACE}`; const name = v.v.length > 13 ? v.v.slice(0, 12) + '…' : v.v, wide = c.measureText(name).width + 13, room = !taken.some(([a, b]) => a < x + wide + 2 && b > x - 2), on = V.pick?.kind === 'version' && V.pick.v.v === v.v; if (!room) { c.fillStyle = ink.gold; c.fillRect(x - .7, y - 9, 1.4, 11); spot(x - 3, y - 12, 6, 16, { kind: 'version', v }); continue; } taken.push([x, x + wide]);
      c.fillStyle = ink.gold; c.fillRect(x - .8, y - 25, 1.6, 28); c.beginPath(); c.moveTo(x, y - 25); c.lineTo(x + wide, y - 25); c.lineTo(x + wide - 5, y - 17); c.lineTo(x + wide, y - 9); c.lineTo(x, y - 9); c.fill(); if (on) { c.strokeStyle = ink.ink; c.lineWidth = 1.5; c.stroke(); } write(c, name, x + 4.5, y - 16.5, 0, { size: 11.5, weight: 600, color: '#3a2a00' }); spot(x - 2, y - 27, wide + 4, 32, { kind: 'version', v });
    }
    c.strokeStyle = ink.line; c.lineWidth = 1; c.beginPath(); c.moveTo(0, TOP - .5); c.lineTo(w, TOP - .5); c.stroke();
  }

  /* a road is a ribbon: a point for every few pixels, as wide as the work was hard there */
  function ribbon(c, pts, y, color, dark, light) {
    if (!pts.length) return; const edge = side => { for (let i = 0; i < pts.length; i++) { const [x, r] = pts[side > 0 ? i : pts.length - 1 - i], q = pts[side > 0 ? i - 1 : pts.length - i]; if (!q) c.lineTo(x, y - side * r); else { const m = (x + q[0]) / 2; c.bezierCurveTo(m, y - side * q[1], m, y - side * r, x, y - side * r); } } };
    c.beginPath(); c.moveTo(pts[0][0], y); edge(1); edge(-1); c.closePath(); c.fillStyle = color; c.fill(); c.strokeStyle = dark; c.lineWidth = 1.1; c.lineJoin = 'round'; c.stroke();
    if (light && Math.max(...pts.map(p => p[1])) > 4.2 && pts.at(-1)[0] - pts[0][0] > 22) { c.save(); c.beginPath(); for (const [x, r] of pts) if (r > 3.4) c.rect(x - 2, y - 2, 4.2, 4); c.clip(); c.setLineDash([7, 8]); c.lineCap = 'butt'; c.strokeStyle = light; c.lineWidth = 1.5; c.beginPath(); c.moveTo(pts[0][0], y); c.lineTo(pts.at(-1)[0], y); c.stroke(); c.restore(); }
  }
  function road(c, r, y, w) {
    const s = r.s, x0 = X(s.begin), x1 = X(s.state === 'works' ? clock() : s.end); if (x1 < 0 || x0 > w) return;
    c.strokeStyle = ink.pale; c.lineWidth = 2.2; c.lineCap = 'round'; c.setLineDash([.1, 5.5]); c.beginPath(); c.moveTo(Math.max(-6, x0), y); c.lineTo(Math.min(w + 6, x1), y); c.stroke(); c.setLineDash([]);
    const tile = V.tiles.get(r.id), fine = tile?.flow && V.k * s.bin > 5, zero = Math.floor(s.begin / s.bin), all = [], cell = 3;
    if (fine) { const z = Math.floor(s.begin / 60); for (const [i, l, m] of s.flow) { const t = (zero + i) * s.bin; if (t + s.bin <= tile.a_ || t >= tile.b_) all.push([t, s.bin, l, m]); } for (const [i, l, m] of tile.flow) { const t = (z + i) * 60; if (t >= tile.a_ - 60 && t <= tile.b_) all.push([t, 60, l, m]); } all.sort((a, b) => a[0] - b[0]); } else for (const [i, l, m] of s.flow) all.push([(zero + i) * s.bin, s.bin, l, m]);
    const cells = new Map(); for (const [t, d, l, m] of all) { const a = X(t), b = X(t + d); if (b < -8 || a > w + 8) continue; const i0 = Math.floor(a / cell), i1 = Math.max(i0, Math.ceil(b / cell) - 1); for (let i = Math.max(-3, i0); i <= Math.min(i1, w / cell + 3); i++) { const g = cells.get(i) || cells.set(i, [0, 0, 0]).get(i); g[0] = Math.max(g[0], l); g[1] += m; g[2]++; } }
    /* a little of each piece goes to its neighbours, so that the road swells and narrows softly */
    const wide = new Map(); for (const [i, g] of cells) { const q = 1.3 + Math.pow(Math.min(1, rate(g[0]) / (fine || s.bin <= 60 ? 2.8 : V.full)), .8) * r.thick; for (const [d, k] of [[-2, 1], [-1, 2], [0, 3], [1, 2], [2, 1]]) wide.set(i + d, (wide.get(i + d) || 0) + q * k / 9); }
    const near = i => { for (const d of [0, 1, -1, 2, -2]) { const g = cells.get(i + d); if (g) return g[1] / g[2] >= 40; } return false; }, runs = []; let run = null;
    for (const i of [...wide.keys()].sort((a, b) => a - b)) { const mine = near(i), x = (i + .5) * cell, q = wide.get(i); if (run && i - run.i === 1 && run.mine === mine) run.pts.push([x, q]); else { const joins = run && i - run.i === 1; if (joins) run.pts.push([x - cell / 2, q]); run = { mine, pts: joins ? [[x - cell / 2, q], [x, q]] : [[x, q]] }; runs.push(run); } run.i = i; }
    c.save(); c.beginPath(); c.rect(-9, y - 40, X(clock()) + 9, 80); c.clip();      // nothing is driven yet beyond now
    for (const u of runs) ribbon(c, u.pts, y, u.mine ? ink.go : ink.pale, u.mine ? ink.go_dark : ink.soft + '55', u.mine ? ink.go_light : '');
    c.restore();
    if (s.state === 'works' || s.state === 'needs') { const x = X(clock()); if (x < w + 30) headOf(c, r, x, y); }
  }
  function headOf(c, r, x, y) { if (typeof drawBeing !== 'function') return; const { i } = r, b = beingOf({ model: r.s.model, fuel: .4 }, i), k = r.big ? .72 : .5; drawBeing(c, { x: x + 8, y: y + 6, scale: k * 47 / (FORMS[b.form]?.tall || 47) + .06, angle: 0, seed: i, moving: calm() ? 0 : .5, still: calm() }, performance.now() / 1000, look_(), b); }

  /* what the person asked for, as signposts beside the road */
  function posts(c, r, y, w) {
    const s = r.s, top = y - r.thick - (r.big ? 9 : 4), groups = []; for (const a of s.asks) { const x = X(a[0]); if (x < -300 || x > w + 9) continue; if (a[1] === 'aloud') { if (r.big && x > -4) { c.fillStyle = ink.ask; c.globalAlpha = .5; c.beginPath(); c.arc(x, y - r.thick - 4, 1.7, 0, 7); c.fill(); c.globalAlpha = 1; } continue; } const l = groups.at(-1); if (l && x - l.x < (r.big ? 20 : 9)) l.list.push(a); else groups.push({ x, list: [a] }); }
    groups.forEach((g, i) => {
      const n = g.list.length, { x } = g, on = V.pick?.kind === 'asks' && V.pick.row === r.id && V.pick.list[0][0] === g.list[0][0]; if (r.big) { c.strokeStyle = ink.ask; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x, y - 2); c.lineTo(x, top - 3); c.stroke(); }
      c.fillStyle = ink.ask; if (!r.big) { c.beginPath(); c.arc(x, top, 2.8 + Math.min(1.6, n * .2), 0, 7); c.fill(); spot(x - 6, top - 6, 12, 12, { kind: 'asks', row: r.id, list: g.list }); return; }
      const text = n > 1 ? String(n) : '', half = n > 9 ? 9 : 7; c.beginPath(); g.list[0][1] === 'voice' && n === 1 ? c.arc(x, top - 8, 6.4, 0, 7) : c.roundRect(x - half, top - 14, half * 2, 12, 3.5); c.fill(); if (on) { c.strokeStyle = ink.ink; c.lineWidth = 1.6; c.stroke(); } if (text) write(c, text, x, top - 7.6, 0, { size: 10.5, weight: 700, color: ink.panel, align: 'center' }); else { c.strokeStyle = ink.panel; c.lineWidth = 1.4; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - 3.4, top - 9.6); c.lineTo(x + 3.4, top - 9.6); c.moveTo(x - 3.4, top - 6.6); c.lineTo(x + 1.2, top - 6.6); c.stroke(); }
      const edge = s.state === 'works' && x > X(clock()) - 40 ? 0 : s.state === 'works' ? X(clock()) - 6 : w, next = (groups[i + 1]?.x ?? Math.min(edge, x + 340)) - (groups[i + 1] ? 14 : 0), left = x + half + 5, room = Math.min(320, next - left); if (room > 46) { const l = write(c, g.list[0][2], left, top - 7.6, room, { size: 12.5, weight: 500, color: ink.ink }); spot(x - half, top - 16, half * 2 + 5 + l, 26, { kind: 'asks', row: r.id, list: g.list }); } else spot(x - half - 2, top - 16, half * 2 + 4, 26, { kind: 'asks', row: r.id, list: g.list });
    });
  }
  function doings(c, r, y, w) {                                               // what it was busy with, under the road
    const tile = V.tiles.get(r.id), use = tile?.labels && tile.b_ > back_(0) && tile.a_ < back_(w) ? tile.labels : r.s.labels, rows = use.map(l => [X(l[0]), l]).filter(([x]) => x > -30 && x < w), out = []; for (const q of rows) if (!out.length || q[0] - out.at(-1)[0] > 86) out.push(q);
    out.forEach(([x, l], i) => { const from = Math.max(6, x), next = out[i + 1]?.[0] ?? Math.min(w, x + 300), room = Math.min(290, next - from - 12); if (room < 44) return; c.fillStyle = ink.soft; c.globalAlpha = .55; c.fillRect(x - .5, y + 3, 1, 8); c.globalAlpha = 1; const n = write(c, l[1], from + (x > 6 ? 5 : 0), y + 7.5, room, { size: 12, color: ink.soft }); spot(from, y - 2, n + 8, 18, { kind: 'doing', row: r.id, l }); });
  }
  function helpers(c, r, y, w) {
    const now = clock(); if (!r.lanes) { c.strokeStyle = ink.warm; c.lineWidth = 1.7; c.globalAlpha = .75; c.lineCap = 'butt'; c.beginPath(); for (const h of r.s.helpers) { const a = X(h.s), b = Math.max(a + 1.5, X(h.e || now)); if (b > 0 && a < w) { c.moveTo(a, y + r.thick + 3.5); c.lineTo(b, y + r.thick + 3.5); } } c.stroke(); c.globalAlpha = 1; return; }
    const top = r.y - box.rows.scrollTop + r.h - r.lanes * LANE - 5;
    for (const h of r.s.helpers) {
      if (h.lane < 0) continue; const a = X(h.s), b = Math.max(a + 3, X(h.e || now)), t = top + h.lane * LANE + 2, on = V.pick?.kind === 'helper' && V.pick.h.id === h.id; if (b < 0 || a > w) continue; const wf = h.kind === 'workflow';
      if (wf) { const n = Math.max(1, Math.min(4, Math.ceil((h.of || 1) / 4))); c.fillStyle = ink.warm; for (let i = 0; i < n; i++) c.fillRect(a, t + i * (8 / n), b - a, Math.max(1.4, 8 / n - 1)); } else { c.fillStyle = h.kind === 'lane' ? ink.go : ink.warm; c.beginPath(); c.roundRect(a, t + 1.5, b - a, 5.5, 2.7); c.fill(); } if (on) { c.strokeStyle = ink.ink; c.lineWidth = 1.5; c.strokeRect(a - 2, t - 1, b - a + 4, 10); }
      const next = r.s.helpers.reduce((m, q) => q.lane === h.lane && q.s > h.s ? Math.min(m, X(q.s)) : m, r.over ? w - EDGE_ + 8 : w), room = Math.min(240, next - Math.max(0, b) - 12); if (b - a > 70 && !wf) { c.save(); c.beginPath(); c.rect(a, t - 4, b - a - 4, 15); c.clip(); c.restore(); } if (room > 50) write(c, h.name, b + 6, t + 4.5, room, { size: 11, color: ink.soft }); spot(a - 3, t - 2, Math.max(9, b - a) + 6 + (room > 50 ? Math.min(room, 160) : 0), LANE - 1, { kind: 'helper', row: r.id, h });
    }
    const over = r.over ? r.s.helpers.filter(h => h.lane < 0 && X(h.e || now) > 0 && X(h.s) < w).length : 0; if (over) write(c, W.more(over), w - EDGE_ + 4, top + 4, EDGE_ - 6, { size: 11, color: ink.soft });
  }

  function arcs(c, w, h) {
    const by = new Map(V.rows.map(r => [r.id, r])), seen = [], top = box.rows.scrollTop, focus = V.hover?.row || (V.pick?.kind === 'link' ? '' : V.pick?.row), groups = [];
    for (const l of V.data.links) { const a = by.get(l.from), b = by.get(l.to); if (!a || !b) continue; const x0 = X(l.t), x1 = X(l.t2); if (Math.max(x0, x1) < -40 || Math.min(x0, x1) > w + 40) continue; const g = groups.find(g => g.a === a && g.b === b && g.kind === l.kind && Math.abs(g.x1 - x1) < 9); if (g) { g.list.push(l); continue; } groups.push({ a, b, kind: l.kind, x0, x1, list: [l] }); }
    const many_ = groups.length > 50; if (V.crowd !== many_) { V.crowd = many_; head(); }
    for (const g of groups) {
      const y0 = g.a.y - top + g.a.road, y1 = g.b.y - top + g.b.road, down = Math.sign(y1 - y0) || 1, dx = clamp(Math.abs(g.x1 - g.x0) * .45, 16, 130), mine = !focus || g.a.id === focus || g.b.id === focus, on = V.pick?.kind === 'link' && V.pick.list[0] === g.list[0]; if (many_ && !on && g.kind === 'message' && !(focus && mine)) continue; c.globalAlpha = on ? 1 : !mine ? .1 : focus ? .95 : many_ ? .5 : .7;
      c.strokeStyle = { branch: ink.go_dark, message: ink.ask, files: ink.warm }[g.kind]; c.lineWidth = g.kind === 'branch' ? 3 : Math.min(3.4, 1.5 + (g.list.length - 1) * .3); c.setLineDash(g.kind === 'files' ? [2, 5] : []); c.lineCap = 'round'; const tip = y1 - down * (g.b.thick * .5 + 5);
      c.beginPath(); c.moveTo(g.x0, y0); c.bezierCurveTo(g.x0 + dx, y0 + (y1 - y0) * .12, g.x1 - dx * .5, tip - down * Math.min(46, Math.abs(y1 - y0) * .5), g.x1, tip); c.stroke(); c.setLineDash([]); c.fillStyle = c.strokeStyle; c.beginPath(); c.moveTo(g.x1, tip + down * 5); c.lineTo(g.x1 - 4.2, tip - down * 2.5); c.lineTo(g.x1 + 4.2, tip - down * 2.5); c.fill(); c.beginPath(); c.arc(g.x0, y0, 2.8, 0, 7); c.fill(); c.globalAlpha = 1; seen.push(g);
      const m = u => { const v = 1 - u; return [v * v * v * g.x0 + 3 * v * v * u * (g.x0 + dx) + 3 * v * u * u * (g.x1 - dx * .5) + u * u * u * g.x1, v * v * v * y0 + 3 * v * v * u * (y0 + (y1 - y0) * .12) + 3 * v * u * u * (tip - down * Math.min(46, Math.abs(y1 - y0) * .5)) + u * u * u * tip]; }; for (const u of [.25, .4, .55, .7, .85, 1]) { const [x, y] = m(u); spot(x - 6, y - 6, 12, 12, { kind: 'link', list: g.list }, true); }
    }
  }

  /* where something was found */
  function found(c, w) { if (!V.hits?.length) return; const by = new Map(V.rows.map(r => [r.id, r])), top = box.rows.scrollTop; for (const h of V.hits) { const r = by.get(h.session), x = X(h.t); if (!r || x < -9 || x > w + 9) continue; const y = r.y - top + r.road, on = V.hit === h; c.strokeStyle = ink.bad; c.lineWidth = on ? 3.4 : 1.8; c.beginPath(); c.arc(x, y, on ? 11 : r.thick * .5 + 4, 0, 7); c.stroke(); } }

  const spot = (x, y, w, h, what, low = false) => V.spots.push({ x, y, w, h, what, low });
  function draw() {
    const cv = box.map, w = cv.clientWidth, h = box.rows.clientHeight, d = Math.min(2, devicePixelRatio || 1); if (cv.style.height !== h + 'px') { cv.style.height = h + 'px'; stand(); column(); } if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    if (ink?.look !== `${app?.world?.id} ${lang()}`) { inks(); column(); } const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.globalAlpha = 1; V.spots = []; if (V.pinned) { const all = V.all; reach(1e12, all ? 0 : V.k); V.all = all; } V.dirty = false; if (!V.k || !V.rows.length && V.mode === 'map') { c.fillStyle = ink.panel; c.fillRect(0, 0, w, h); return; }
    const list = ground(c, w, h), top = box.rows.scrollTop, here = V.rows.filter(r => r.y + r.h > top && r.y < top + h), dim = V.hits && V.q ? new Set(V.hits.map(x => x.session)) : null; seams(c, w, h);
    for (const r of V.rows) { const y = r.y - top; if (y > h || y + r.h < 0) continue; if (V.mode === 'project' && (r.id === V.pick?.row || r.id === V.hover?.row)) { c.fillStyle = ink.tray; c.globalAlpha = r.id === V.pick?.row ? .75 : .45; c.fillRect(0, y, w, r.h); c.globalAlpha = 1; } c.strokeStyle = ink.line; c.globalAlpha = .55; c.lineWidth = 1; c.beginPath(); c.moveTo(0, y + r.h - .5); c.lineTo(w, y + r.h - .5); c.stroke(); c.globalAlpha = 1; }
    if (V.mode === 'map') for (const r of here) bars(c, r, w); else if (V.data) {
      if (V.pick?.kind === 'version' || V.pick?.kind === 'commits') { const x = X((V.pick.v || V.pick.list[0]).t); c.fillStyle = ink.gold; c.fillRect(x - .8, TOP, 1.6, h); }
      arcs(c, w, h); for (const r of here) { const y = r.y - top + r.road; c.globalAlpha = dim && !dim.has(r.id) ? .25 : 1; road(c, r, y, w); helpers(c, r, y, w); if (r.big) doings(c, r, y + r.thick + 2, w); posts(c, r, y, w); c.globalAlpha = 1; } found(c, w);
    }
    const x = X(clock()); if (x < w + 5) { c.strokeStyle = ink.bad; c.lineWidth = 1.6; c.globalAlpha = .8; c.beginPath(); c.moveTo(x, 32); c.lineTo(x, h); c.stroke(); c.globalAlpha = 1; }
    header(c, w, list); if (V.mode === 'project' && V.data) flags(c, w); if (x < w + 5) { c.font = `600 12px ${FACE}`; const l = c.measureText(W.now).width / 2 + 7; c.fillStyle = ink.bad; c.beginPath(); c.roundRect(x - l, 10, l * 2, 20, 7); c.fill(); write(c, W.now, x, 20.5, 0, { size: 12, weight: 600, color: '#fff', align: 'center' }); }
    under_();
  }

  /* the whole time, below: how much was going on, and which part of it is seen above */
  function under_() {
    const cv = box.over, w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1), c = cv.getContext('2d'); if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); } c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); const a = U(V.from), k = w / Math.max(1, end() - a); V.over = { a, k };
    const sums = new Float32Array(Math.ceil(w / 2) + 1), one = new Float32Array(sums.length), put = (t, dt, v) => { const i0 = Math.max(0, Math.floor((U(t) - a) * k / 2)), i1 = Math.min(sums.length - 1, Math.max(i0, Math.ceil((U(t + dt) - a) * k / 2) - 1)); for (let i = i0; i <= i1; i++) one[i] = Math.max(one[i], v); }, add = () => { one.forEach((v, i) => { sums[i] += v; }); one.fill(0); };
    if (V.mode === 'map') for (const r of V.rows) for (const s of r.stops) { for (const p of s.parts) put(p.s, p.e - p.s, p.is === 'drives' ? 1 : .2); add(); } else for (const s of V.data?.sessions || []) { const z = Math.floor(s.begin / s.bin); for (const [i, l, m] of s.flow) if ((z + i + 1) * s.bin > V.from) put((z + i) * s.bin, s.bin, l * (m + 12) / 112); add(); }
    const most = Math.max(1e-6, ...sums); c.fillStyle = ink.go; c.globalAlpha = .75; c.beginPath(); c.moveTo(0, h); sums.forEach((v, i) => { const y = h - (v ? 2 + Math.sqrt(v / most) * (h - 9) : 0); c.lineTo(i * 2, y); c.lineTo(i * 2 + 2, y); }); c.lineTo(w, h); c.fill(); c.globalAlpha = 1; for (const v of V.data?.versions || []) { c.fillStyle = ink.gold; c.fillRect((U(v.t) - a) * k - .7, 0, 1.4, 9); }
    const x0 = clamp((V.a - a) * k, 0, w), x1 = clamp((V.a + width() / V.k - a) * k, 0, w); c.fillStyle = ink.panel; c.globalAlpha = .62; c.fillRect(0, 0, x0, h); c.fillRect(x1, 0, w - x1, h); c.globalAlpha = 1; c.strokeStyle = ink.key; c.lineWidth = 2; c.beginPath(); c.roundRect(x0 + 1, 1, Math.max(6, x1 - x0 - 2), h - 2, 5); c.stroke(); c.fillStyle = ink.key; for (const x of [x0 + 1, Math.max(x0 + 7, x1 - 1)]) { c.beginPath(); c.roundRect(x - 2.5, h / 2 - 8, 5, 16, 2.5); c.fill(); }
  }

  /* ── one map: every stop from when it was asked for to when it was reached ── */

  /* the road in the head: each as soon as what it needs is imagined to be there, at the pace that this very map really had. So the difference is what stood in the way, not a guess about minutes */
  function imagined(rows, g) {
    const work = id => WORK[g.places.get(id)?.size || 2] * 60, spent = new Map(), whose = new Map(); for (const r of rows) for (const q of r.parts) if (q.is === 'drives') (whose.get(r.who) || whose.set(r.who, []).get(r.who)).push([q.s, q.e, r.id]);
    for (const list of whose.values()) {                                       // one agent on several roads at once: the time is shared among them, or everything would look slow
      const cuts = [...new Set(list.flatMap(q => [q[0], q[1]]))].sort((a, b) => a - b); for (let i = 1; i < cuts.length; i++) { const on = list.filter(q => q[0] < cuts[i] && q[1] > cuts[i - 1]); for (const q of on) spent.set(q[2], (spent.get(q[2]) || 0) + (cuts[i] - cuts[i - 1]) / on.length); }
    }
    const pace = rows.filter(r => r.is === 'reached' && spent.get(r.id) > 5).map(r => spent.get(r.id) / work(r.id)).sort((a, b) => a - b), k = pace[pace.length >> 1] || 1, by = new Map(rows.map(r => [r.id, r])), done = new Map();
    const of = (id, on = []) => { const r = by.get(id); if (!r || on.includes(id)) return null; if (!done.has(id)) { const from = Math.max(r.asked, ...(g.places.get(id)?.needs || []).map(d => of(d, [...on, id])?.e || 0)); done.set(id, { s: from, e: from + work(id) * k }); } return done.get(id); };
    for (const r of rows) r.dream = of(r.id); return rows;
  }
  const against = p => { const d = p.dream; if (!d) return ''; const off = p.is === 'reached' ? p.end - d.e : 0, held = p.parts.filter(q => q.is === 'waits').reduce((n, q) => n + q.e - q.s, 0); return W.against(span(d.e - d.s), Math.abs(off) > 60 ? (off > 0 ? W.later : W.sooner)(span(Math.abs(off))) : '', held > 60 ? span(held) : '', p.trip.filter(q => q.op === 'block').length, p.trip.filter(q => q.op === 'back').length); };
  function stopsOf(s) {
    const now = s.now(), g = s.graph(now), out = [], reached = id => { const t = s.trips.get(id)?.at(-1); return t?.op === 'arrive' ? t.t : null; };
    for (const p of g.places.values()) {
      const words = [...p.said, ...p.meant].map(n => s.phrases.find(f => f.n === n)).filter(Boolean).map(f => s.messages[f.msg].s), asked = Math.min(...words, s.born(p.id)), trip = s.trips.get(p.id) || [], parts = []; let at = null; const put = (is, t) => { if (at) at.e = t; at = is ? { is, s: t, e: now } : null; if (at) parts.push(at); };
      for (const q of trip) { if (q.op === 'drive' || q.op === 'step') { if (at?.is !== 'drives') put('drives', q.t); } else if (q.op === 'wait') put('waits', q.t); else if (q.op === 'block') put('blocked', q.t); else { if (q.op === 'arrive' && !at) put('drives', q.t - 1); put('', q.t); } }
      const last = trip.at(-1), is = !last || last.op === 'back' || last.op === 'drop' ? 'open' : last.op === 'arrive' ? 'reached' : at?.is || 'drives', needs = p.needs.map(reached), free = is === 'open' && !s.refused?.(p.id, now) && p.needs.every((d, i) => s.over ? s.over(d, now) : needs[i] != null), since = Math.max(asked, last?.op === 'back' ? last.t : 0, ...needs.map(t => t || 0)), sign = s.signs(p.id, now), gate = p.oneway && !sign.yes;
      out.push({ id: p.id, title: p.title, who: (s.driver ? s.driver(p.id, now) : last?.who) || p.who || '', asked: s.t0 + asked, parts: parts.map(q => ({ ...q, s: s.t0 + q.s, e: s.t0 + q.e })), is, end: s.t0 + (is === 'reached' ? last.t : now), lies: free && !gate ? now - since : 0, since: s.t0 + since, free: free && !gate, drove: parts.filter(q => q.is === 'drives').reduce((n, q) => n + q.e - q.s, 0), trip: trip.map(q => ({ ...q, t: s.t0 + q.t })), better: (s.asks.get(p.id) || []).filter(q => q.op === 'upgrade').map(q => s.t0 + q.t), text: p.do || '' });
    }
    return imagined(out, g);
  }
  function mapped() {
    const s = typeof app === 'object' && app.boards.get(V.name); if (!s) { note(W.nomap); return; } const list = stopsOf(s), who = [...new Set([...s.crew, ...list.map(p => p.who)])].filter(Boolean); V.from = s.t0; V.off = 0; V.title = s.graph(1e12).title || V.name; const order = p => p.parts[0]?.s ?? 1e12;
    V.rows = [...who, ''].map(name => { const stops = list.filter(p => p.who === name).sort((a, b) => order(a) - order(b) || a.asked - b.asked); return { id: 'who:' + name, name, stops, drives: stops.filter(p => p.is === 'drives').length, open: stops.filter(p => p.is === 'open').length, model: s.gear?.get(name)?.model || s.minds.get(name)?.at(-1)?.model || '' }; }).filter(r => r.stops.length); note(list.length ? '' : W.none);
    V.slow = [...list].sort((a, b) => b.drove - a.drove)[0]; V.lazy = list.filter(p => p.free).sort((a, b) => b.lies - a.lies); const n = s.events.length; if (V.seen !== n) { const start=V.k && !V.pinned ? back_(0) : null; V.seen = n; refold(); if(start!=null)reach(U(start),V.k); head(); column(); if (V.pick?.kind === 'stop') { const now = list.find(p => p.id === V.pick.p.id); if (now) card({ ...V.pick, p: now }); } } else for (const r of V.rows) Object.assign(r, { y: V.y.get(r.id) }), stand(); V.dirty = true;
  }
  function bars(c, r, w) {
    const top = r.y - box.rows.scrollTop + 12, now = clock();
    r.stops.forEach((p, i) => {
      const y = top + i * LINE + LINE / 2, x0 = X(p.asked), xe = X(p.end), on = V.pick?.p?.id === p.id; if (y < TOP - 20 || y > box.map.clientHeight + 20) return; if (on) { c.fillStyle = ink.tray; c.fillRect(0, y - LINE / 2, w, LINE); }
      if (p.free) { const a = X(p.since); c.fillStyle = ink.warm; c.globalAlpha = .28; c.beginPath(); c.roundRect(a, y - 7, Math.max(5, xe - a), 14, 5); c.fill(); c.globalAlpha = 1; c.strokeStyle = ink.warm; c.lineWidth = 1.6; c.setLineDash([5, 4]); c.stroke(); c.setLineDash([]); }
      c.strokeStyle = ink.pale; c.lineWidth = 2.4; c.lineCap = 'round'; c.setLineDash([.1, 6]); c.beginPath(); c.moveTo(x0, y); c.lineTo(p.free ? X(p.since) : xe, y); c.stroke(); c.setLineDash([]); c.fillStyle = ink.ask; c.beginPath(); c.arc(x0, y, 3.6, 0, 7); c.fill();
      p.parts.forEach((q, k) => { const a = X(q.s), b = Math.max(a + 4, X(q.e)); if (b < 0 || a > w) return; const col = { drives: ink.go, waits: ink.warm, blocked: ink.bad }[q.is]; c.fillStyle = col; c.globalAlpha = q.is === 'waits' ? .5 : 1; c.beginPath(); c.roundRect(a, y - (q.is === 'drives' ? 7 : 4), b - a, q.is === 'drives' ? 14 : 8, q.is === 'drives' ? 5 : 3); c.fill(); c.globalAlpha = 1; if (q.is === 'drives' && b - a > 26) { c.strokeStyle = ink.go_light; c.lineWidth = 1.5; c.lineCap = 'butt'; c.setLineDash([7, 8]); c.lineDashOffset = p.is === 'drives' && k === p.parts.length - 1 && !calm() ? -performance.now() / 45 : 0; c.beginPath(); c.moveTo(a + 5, y); c.lineTo(b - 5, y); c.stroke(); c.setLineDash([]); c.lineDashOffset = 0; } });
      if (p.dream && p.parts.length) { const a = X(p.dream.s), b = Math.max(a + 5, X(p.dream.e)); if (b > 0 && a < w) { c.strokeStyle = ink.ask; c.globalAlpha = .6; c.lineWidth = 2; c.lineCap = 'round'; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(a, y + 11); c.lineTo(b, y + 11); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; } }
      if (p.is === 'reached') { c.fillStyle = ink.go_dark; c.beginPath(); c.arc(xe, y, 7.5, 0, 7); c.fill(); tick(c, xe, y, 7.5, '#fff'); } for (const t of p.better) { c.fillStyle = ink.gold; c.save(); c.translate(X(t), y - 8); c.beginPath(); for (let j = 0; j < 10; j++) { const q = j / 10 * Math.PI * 2 - Math.PI / 2, l = j % 2 ? 2.4 : 5.4; c.lineTo(Math.cos(q) * l, Math.sin(q) * l); } c.fill(); c.restore(); }
      /* its name stands where there is room: after the bar, or before it */
      const text = p.is === 'reached' ? span(p.drove) : p.is === 'drives' ? W.drivesfor(span(p.drove)) : p.free ? W.liesfor(span(p.lies)) : p.parts.length ? W.heldfor(span(now - p.parts.at(-1).s)) : '', right = Math.max(xe, x0) + 14, after = w - right - 8; c.font = `500 13px ${FACE}`; const need = Math.min(260, c.measureText(p.title).width) + (text ? 60 : 0), left = x0 - 12, color = p.free ? ink.ink : p.is === 'open' ? ink.soft : ink.ink;
      const facts = (x, room) => { const n = write(c, p.title, x, y, Math.max(30, room - (text ? 76 : 0)), { size: 13, weight: 500, color }); if (text) write(c, text, x + n + 8, y, room - n - 8, { size: 12, color: ink.soft }); return n; };
      if (after >= need) facts(right, after); else if (left >= need * .7) { c.font = `400 12px ${FACE}`; const t = text ? c.measureText(text).width + 8 : 0; const n = Math.min(left - t - 6, 320); c.font = `500 13px ${FACE}`; const v = clipped(c, p.title, n), l = c.measureText(v).width; write(c, v, left - t - l, y, 0, { size: 13, weight: 500, color }); if (text) write(c, text, left - t + 8, y, 0, { size: 12, color: ink.soft }); } else { const inside = Math.max(8, x0 + 10); c.font = `500 13px ${FACE}`; const v = clipped(c, p.title, Math.max(60, xe - inside - 90)), l = c.measureText(v + '  ' + text).width; c.fillStyle = ink.panel; c.globalAlpha = .86; c.beginPath(); c.roundRect(inside, y - 9, l + 14, 18, 6); c.fill(); c.globalAlpha = 1; facts(inside + 7, l + 90); }
      spot(0, y - LINE / 2, w, LINE, { kind: 'stop', row: r.id, p });
    });
  }

  /* ── the card on the right ────────────────────────────────────────────── */

  const row_ = (name, value) => value === '' || value == null || value === 0 ? null : make('div', { className: 'fact_' }, make('span', { textContent: name }), typeof value === 'object' ? value : make('b', { textContent: String(value) }));
  const line_ = (t, text, more = '', click) => { const li = make('li', {}, make('time', { textContent: say_(t, 'full') }), own_(text), more ? make('small', { textContent: more }) : null); if (click) { li.className = 'go'; li.tabIndex = 0; li.setAttribute('role', 'button'); li.onclick = click; li.onkeydown = e => { if (e.key === 'Enter') click(); }; } return li; };
  const listed = (title, rows, most = 12) => { if (!rows.length) return null; const ul = make('ul', {}, ...rows.slice(0, most)), s = make('section', {}, make('h3', { textContent: title }), ul); if (rows.length > most) { const b = make('button', { type: 'button', className: 'more', textContent: W.more(rows.length - most), onclick: () => { ul.append(...rows.slice(most)); b.remove(); } }); s.append(b); } return s; };
  const act_ = (text, click, first) => make('button', { type: 'button', className: 'do' + (first ? ' first' : ''), textContent: text, onclick: click });
  const near = (t, before_ = 900, after = 900) => show_(Math.max(V.from, t - before_), Math.min(clock() + 60, t + after)), sessionOf = id => V.data?.sessions.find(s => s.id === id);

  function choose(what) { const same = what && V.pick && JSON.stringify([what.kind, what.row, what.h?.id, what.p?.id, what.v?.v, what.list?.[0]]) === JSON.stringify([V.pick.kind, V.pick.row, V.pick.h?.id, V.pick.p?.id, V.pick.v?.v, V.pick.list?.[0]]); V.pick = same ? null : what; if (V.pick?.row && V.there && !V.there.has(V.pick.row)) { V.there = null; V.rows = V.every; } card(V.pick); column(); closerLook(); }
  function card(what) {
    const box_ = box.card; box.sheet.classList.toggle('with-card', !!what); box_.hidden = !what; if (!what) return box_.replaceChildren(); const s = sessionOf(what.row), keep = box_.dataset.of === what.kind + what.row ? box_.scrollTop : 0; box_.dataset.of = what.kind + what.row; const kids = [];
    if (what.kind === 'session' && s) {
      const cv = Object.assign(make('canvas'), { width: 108, height: 128 }); genie(cv, s.model, V.every.findIndex(r => r.id === s.id)); const why = s.why.map(w => make('li', { textContent: W.because[w.is]?.(w) || w.says })), typed = s.asks.filter(a => a[1] !== 'aloud'), made = V.data.commits.filter(c => c.session === s.id), links = V.data.links.filter(l => l.from === s.id || l.to === s.id);
      kids.push(make('div', { className: 'who_' }, cv, make('div', {}, make('h2', { textContent: s.name, dir: 'auto' }), make('p', { className: 'state_ ' + s.state }, make('i'), W.state[s.state] || ''))), make('p', { className: 'when_', textContent: `${say_(s.begin, 'full')} ${W.until} ${s.state === 'works' ? W.now : say_(s.end, 'full')}` }),
        make('div', { className: 'facts_' }, row_(W.work, s.own && s.mine > 60 ? W.here(span(s.mine), span(s.worked)) : span(s.worked)), row_(W.model, [...new Set(s.models.map(m => called(m[1])))].slice(-3).join(', ') || called(s.model)), row_(W.turns, s.turns), row_(W.acts, s.acts && s.acts.toLocaleString(lang())), row_(W.tokens, many(s.tokens)), row_(W.files, s.files.n ? W.filesof(s.files.n, s.files.changes) : ''), row_(W.folds, s.folds.length)),
        listed(W.first, typed.map(a => line_(a[0], a[2], a[1] === 'voice' ? W.voice : '', () => near(a[0]))), 8) || make('p', { className: 'quiet', textContent: W.nothing }), listed(W.worked_on, s.labels.map(l => line_(l[0], l[1], '', () => near(l[0]))), 6), listed(W.helpers(s.helpers.length), s.helpers.map(h => line_(h.s, h.name, [W.kinds[h.kind], called(h.model), span((h.e || clock()) - h.s)].filter(Boolean).join(', '), () => choose({ kind: 'helper', row: s.id, h }))), 6),
        listed(W.came, made.map(c => line_(c.t, c.text, `+${c.plus} −${c.minus}`, () => near(c.t))).reverse(), 5), listed(W.link.message, links.map(l => { const other = sessionOf(l.from === s.id ? l.to : l.from); return line_(l.t2, `${l.from === s.id ? '→' : '←'} ${other?.name || ''}`, [W.link[l.kind], l.text].filter(Boolean).join(': '), () => near(l.t2)); }), 6),
        s.files.top.length ? make('section', {}, make('h3', { textContent: W.files }), make('ul', { className: 'names_' }, ...s.files.top.map(([f, n]) => make('li', {}, make('bdi', { textContent: f }), make('small', { textContent: String(n) }))))) : null, make('section', {}, make('h3', { textContent: W.why }), make('ul', { className: 'why_' }, ...why)), make('div', { className: 'acts_' }, act_(W.lookhere, () => show_(Math.max(V.from, s.begin), s.end + 60), true), act_(W.notmine, () => decide(s.id, false))));
    } else if (what.kind === 'asks') kids.push(make('h2', { textContent: what.list.length > 1 ? W.askeds(what.list.length) : W[what.list[0][1] === 'voice' ? 'voice' : 'asked'] }), make('p', { className: 'when_', textContent: s?.name || '', dir: 'auto' }), what.list.length > 1 ? listed('', what.list.map(a => line_(a[0], a[2], a[1] === 'voice' ? W.voice : '', () => near(a[0], 600, 1800))), 40) : make('blockquote', { textContent: what.list[0][2], dir: 'auto' }), what.list.length > 1 ? null : make('p', { className: 'when_', textContent: say_(what.list[0][0], 'full') }), act_(W.lookhere, () => show_(what.list[0][0] - 300, what.list.at(-1)[0] + 1500), true));
    else if (what.kind === 'helper') { const h = what.h, m = new Map(); for (const [, , , model] of h.agents || []) if (model) m.set(called(model), (m.get(called(model)) || 0) + 1);
      kids.push(make('h2', { textContent: h.name, dir: 'auto' }), make('p', { className: 'when_', textContent: `${W.kinds[h.kind]}, ${say_(h.s, 'full')} ${W.until} ${h.e ? say_(h.e, 'time') : W.now}` }), h.about ? make('p', { textContent: h.about, dir: 'auto' }) : null, make('div', { className: 'facts_' }, row_(W.work, span((h.e || clock()) - h.s)), row_(W.model, called(h.model) || [...m].map(([k, n]) => `${k} ×${n}`).join(', ')), row_(W.tokens, h.tokens ? many(h.tokens) : ''), row_(W.acts, h.acts), row_(W.files, h.edits), row_(W.kinds.helper, h.of ? W.aboard(h.done, h.of) : '')),
        h.agents ? listed('', h.agents.map(([label, phase, state, model, a, b]) => line_(a || h.s, label, [phase, called(model), a && b ? span(b - a) : ''].filter(Boolean).join(', '))), 14) : null, h.steps?.length ? listed(W.worked_on, h.steps.map(l => line_(l[0], l[1])), 6) : null, act_(W.lookhere, () => show_(h.s - 60, (h.e || clock()) + 60), true)); }
    else if (what.kind === 'version') { const v = what.v, by = sessionOf(v.session); kids.push(make('h2', { textContent: W.version(v.v) }), make('p', { className: 'when_', textContent: say_(v.t, 'full') }), v.text ? make('blockquote', { textContent: v.text, dir: 'auto' }) : null, by ? make('div', { className: 'facts_' }, row_(W.by, by.name)) : null, v.from !== 'tag' ? make('p', { className: 'quiet', textContent: W.seeded }) : null, act_(W.lookhere, () => near(v.t, 3600, 900), true)); }
    else if (what.kind === 'commits') kids.push(make('h2', { textContent: what.list.length > 1 ? W.commits(what.list.length) : W.commit }), listed('', what.list.map(c => line_(c.t, c.text, `${c.id}, +${c.plus} −${c.minus}${sessionOf(c.session) ? `, ${sessionOf(c.session).name}` : ''}`)).reverse(), 30), act_(W.lookhere, () => show_(what.list[0].t - 1200, what.list.at(-1).t + 600), true));
    else if (what.kind === 'link') { const l = what.list[0]; kids.push(make('h2', { textContent: W.link[l.kind] }), make('div', { className: 'facts_' }, row_(W.from, sessionOf(l.from)?.name), row_(W.until, sessionOf(l.to)?.name)), listed('', what.list.map(l => line_(l.t2, l.text || W.link[l.kind], l.kind === 'files' ? String(l.n) : '')), 20), act_(W.lookhere, () => show_(l.t - 600, what.list.at(-1).t2 + 600), true)); }
    else if (what.kind === 'doing') kids.push(make('h2', { textContent: what.l[1], dir: 'auto' }), make('p', { className: 'when_', textContent: `${s?.name || ''}, ${say_(what.l[0], 'full')}` }), act_(W.lookhere, () => near(what.l[0], 400, 600), true));
    else if (what.kind === 'hits') kids.push(make('h2', { textContent: V.hits.length ? W.hits(V.hits.length) : W.nohits }), listed('', V.hits.map(h => line_(h.t, h.text, `${W.hitkind[h.kind]}, ${sessionOf(h.session)?.name || ''}`, () => { V.hit = h; near(h.t); })), 30));
    else if (what.kind === 'doubt') { const one = (m, yes, no) => make('li', {}, make('b', { textContent: m.name || m.id.slice(0, 8), dir: 'auto' }), m.begin ? make('time', { textContent: `${say_(m.begin, 'full')}, ${called(m.model)}` }) : null, m.why ? make('small', { textContent: m.why.map(w => W.because[w.is]?.(w) || w.says).join('. ') + '.' }) : null, make('div', { className: 'acts_' }, ...(yes ? [act_(W.belongs, () => decide(m.id, true)), act_(W.notmine, () => decide(m.id, false))] : [act_(W.undo, () => decide(m.id, null))])));
      kids.push(make('h2', { textContent: V.data.maybe.length ? W.doubts : W.nolonger }), V.data.maybe.length ? make('ul', { className: 'doubts' }, ...V.data.maybe.map(m => one(m, true))) : null, V.data.no.length && V.data.maybe.length ? make('h3', { textContent: W.nolonger }) : null, V.data.no.length ? make('ul', { className: 'doubts' }, ...V.data.no.map(id => one({ id }, false))) : null); }
    else if (what.kind === 'stop') { const p = what.p, before_ = (p.parts[0]?.s ?? clock()) - p.asked; kids.push(make('h2', { textContent: p.title, dir: 'auto' }), make('p', { className: 'when_', textContent: `${W.askedat} ${say_(p.asked, 'full')}${p.who ? `, ${p.who}` : ''}` }), p.text ? make('p', { textContent: p.text, dir: 'auto' }) : null, make('p', { textContent: p.free ? W.liesfor(span(p.lies)) : p.drove ? W.drove(span(p.drove)) : '' }), before_ > 60 && p.parts.length ? make('p', { className: 'quiet', textContent: W.waited(span(before_)) }) : null, p.parts.length && against(p) ? make('p', { className: 'quiet', textContent: against(p), dir: 'auto' }) : null, listed(W.history, p.trip.map(q => line_(q.t, q.text || W.op[q.op] || '', `${W.op[q.op] || ''}${q.who ? `, ${q.who}` : ''}`)), 20), act_(W.onmap, () => { const id = p.id, m = V.name; close(); if (typeof app === 'object') { if (app.board !== m && typeof show === 'function') show(m); if (typeof pick === 'function') pick(id); } }, true)); }
    box_.replaceChildren(make('button', { type: 'button', className: 'shut', ariaLabel: W.close, onclick: () => choose(null) }, icon(ICONS.close)), ...kids.filter(Boolean)); box_.scrollTop = keep;
  }
  async function decide(session, yes) { try { await openHistory.ask('history/choose', { project: V.data.project.id, session, yes }, true); if (V.pick?.kind === 'session') V.pick = null; clearTimeout(V.timer); await follow(V); if (V.pick?.kind !== 'doubt') card(V.pick); } catch (why) { note(why.message || W.wrong); } }

  /* ── the head of the sheet ────────────────────────────────────────────── */

  function note(text) { box.note.textContent = text; box.note.hidden = !text; }
  function head() {
    const map_ = V.mode === 'map'; box.title.firstChild.textContent = map_ ? V.title || W.lanes : V.data?.project.name || V.name || W.which; box.title.setAttribute('aria-label', W.which); box.tabs.replaceChildren(...[['map', W.lanes], ['project', W.project]].map(([m, name]) => { const b = make('button', { type: 'button', textContent: name, onclick: () => m === 'map' ? openHistory.map() : openHistory(lastOne()) }); b.setAttribute('aria-pressed', V.mode === m); return b; })); box.tabs.hidden = !(typeof app === 'object' && app.boards?.size);
    box.search.hidden = map_; box.sum.replaceChildren(); if (map_) { const s = V.slow, l = V.lazy?.[0]; if (s?.drove) box.sum.append(make('button', { type: 'button', textContent: W.longest(s.title, span(s.drove)), onclick: () => toStop(s) })); if (l) box.sum.append(make('button', { type: 'button', className: 'lazy', textContent: V.lazy.length > 1 ? `${W.lies(l.title, span(l.lies))}. ${W.alllies(V.lazy.length)}` : W.lies(l.title, span(l.lies)), onclick: () => toStop(l) })); else if (V.rows.length && !(typeof picks === 'object' && picks.lying[V.name]?.length)) box.sum.append(W.nolies); }
    else if (V.data) { const d = V.data; box.sum.append(W.sum(span(d.sessions.reduce((n, s) => n + (s.own && s.mine > 60 ? s.mine : s.worked), 0)), W.sessions(d.sessions.length), d.commits.length ? W.commits(d.commits.length) : '', d.versions.findLast(v => /^\d/.test(v.v))?.v || '')); }
    const L = map_ ? W.maplegend : W.legend, K = map_ ? ['dot_', 'go_', 'wait_', 'bad_', 'tick_', 'lazy_', 'dream_'] : ['thick_', 'thin_', 'pale_', 'post_', 'flag_', 'arc_']; box.legend.replaceChildren(...L.map((t, i) => make('span', {}, make('i', { className: K[i] }), V.crowd && K[i] === 'arc_' ? W.point : t)));
    box.near.replaceChildren(...[[W.all, 0], [W.day, 86400], [W.hours, 10800], [W.hour, 3600]].filter(([, s]) => clock() - V.from > s * 1.2).map(([name, s]) => make('button', { type: 'button', textContent: name, onclick: () => { last_(s); } })));
    box.fold.replaceChildren(...[['linear',hebrew()?'ליניארי':'Linear'],['parabolic',hebrew()?'פרבולי':'Parabolic'],['quiet',W.quiet]]
      .map(([value,textContent])=>make('option',{value,textContent})));
    box.fold.value=V.fold===true?'quiet':V.fold||'linear';
  }
  function toStop(p) { const r = V.rows.find(r => r.stops.some(q => q.id === p.id)), now = r.stops.find(q => q.id === p.id); V.pick = null; choose({ kind: 'stop', row: r.id, p: now }); box.rows.scrollTo({ top: r.y + r.stops.indexOf(now) * LINE - box.rows.clientHeight / 2, behavior: calm() ? 'auto' : 'smooth' }); show_(now.asked - 60, now.end + 120); }
  const lastOne = () => { try { return localStorage.getItem(LAST) || ''; } catch { return ''; } };

  async function pickOne() {
    if (!box.list.hidden) { box.list.hidden = true; return; } box.list.hidden = false; const mine = V, input = make('input', { type: 'text', placeholder: W.filter, ariaLabel: W.filter, dir: 'auto' }), ul = make('ul'); box.list.replaceChildren(input, ul); input.focus();
    let all = []; if (V.mode === 'map') all = [...app.boards.values()].sort((a, b) => b.events.at(-1).t - a.events.at(-1).t).map(s => ({ name: s.graph(1e12).title || s.id, last: s.events.at(-1).t, go: () => openHistory.map(s.id) }));
    else for (let i = 0; i < 600 && V === mine && !box.list.hidden; i++) { try { const d = await openHistory.ask('history/projects', {}); if (d.projects) { all = d.projects.map(p => ({ name: p.name, last: p.last, more: W.sessions(p.sessions), go: () => openHistory(p.folder) })); break; } ul.replaceChildren(make('li', { className: 'quiet', textContent: d.reading[1] ? W.reading(Math.floor(100 * d.reading[0] / d.reading[1])) : W.looking })); } catch (why) { ul.replaceChildren(make('li', { className: 'quiet', textContent: window.LIVE ? why.message || W.wrong : W.off })); return; } await new Promise(go => setTimeout(go, 500)); }
    const list = () => { const q = input.value.trim().toLowerCase(), hits = all.filter(p => p.name.toLowerCase().includes(q)).slice(0, 60); ul.replaceChildren(...hits.map(p => make('li', {}, make('button', { type: 'button', onclick: () => { box.list.hidden = true; p.go(); } }, make('b', { textContent: p.name, dir: 'auto' }), make('small', { textContent: [p.more, clock() - p.last < 60 ? W.just : W.ago(span(clock() - p.last))].filter(Boolean).join(', ') }))))); }; input.oninput = list; input.onkeydown = e => { if (e.key === 'Enter' && input.value.trim()) { const b = ul.querySelector('button'); if (b) b.click(); else if (V.mode !== 'map') { box.list.hidden = true; openHistory(input.value.trim()); } } }; list();
  }

  let typing = 0;
  function seek() {
    clearTimeout(typing); typing = setTimeout(async () => { const mine = V, q = box.find.value.trim(); if (!V?.data || q === V.q) return; V.q = q; if (!q) { V.hits = V.hit = null; if (V.pick?.kind === 'hits') choose(null); V.dirty = true; return; } try { const d = await openHistory.ask('history/search', { project: V.data.project.name, q }); if (V !== mine || V.q !== q) return; V.hits = d.hits; V.hit = null; V.pick = { kind: 'hits' }; card(V.pick); column(); } catch { /* the next letter asks again */ } }, 260);
  }

  /* ── the hand on it ───────────────────────────────────────────────────── */

  function under(x, y) { let best = null; for (let i = V.spots.length - 1; i >= 0; i--) { const s = V.spots[i]; if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) { if (!s.low) return s.what; best ||= s.what; } } if (best) return best; if (y < TOP) return null; const at = y + box.rows.scrollTop, r = V.rows.find(r => at >= r.y && at < r.y + r.h); return r && V.mode === 'project' ? { kind: 'session', row: r.id } : null; }
  function build() {
    const q = (tag, name, props = {}, ...kids) => { const e = make(tag, props, ...kids); $$[name] = e; return e; }, $$ = {};
    q('section', 'sheet', { id: 'history', hidden: true, tabIndex: -1 }, make('header', {}, make('div', { className: 'name_' }, q('button', 'title', { type: 'button', className: 'title', onclick: () => pickOne() }, make('span', { dir: 'auto' }), icon(ICONS.down)), q('p', 'sum', { className: 'sum' })), q('nav', 'tabs', { className: 'tabs' }), q('label', 'search', { className: 'find' }, icon(ICONS.find), q('input', 'find', { type: 'search', dir: 'auto' })), q('button', 'close', { type: 'button', className: 'shut', onclick: () => close() }, icon(ICONS.close)), q('div', 'list', { className: 'list', hidden: true })),
      make('div', { className: 'main' }, q('div', 'rows', { className: 'rows' }, q('div', 'tall', { className: 'tall' }, q('canvas', 'map', { tabIndex: 0 }), q('div', 'names', { className: 'names' }))), q('p', 'note', { className: 'note', role: 'status', hidden: true }), q('button', 'doubt', { type: 'button', className: 'doubt', hidden: true, onclick: () => choose({ kind: 'doubt' }) }), q('p', 'there', { className: 'there', role: 'status' }), q('aside', 'card', { className: 'card', hidden: true })),
      make('footer', {}, make('div', { className: 'tools' }, q('select', 'fold', { className:'history-scale', ariaLabel:hebrew()?'סולם זמן':'Time scale', onchange:e=>changeScale(({linear:false,quiet:true,parabolic:'parabolic'})[e.target.value]) }), q('span', 'near', { className: 'near' })), q('canvas', 'over', { className: 'over' }), make('div', { className: 'zoom' }, q('button', 'minus', { type: 'button', onclick: () => zoom(.6, width() / 2) }, icon(ICONS.minus)), q('button', 'plus', { type: 'button', onclick: () => zoom(1.7, V.pinned ? width() - EDGE_ : width() / 2) }, icon(ICONS.plus))), q('p', 'legend', { className: 'legend' })));
    document.body.append($$.sheet); const cv = $$.map; let held = null; const fingers = new Map();
    $$.find.oninput = seek; $$.rows.onscroll = () => { if (V) { V.dirty = true; closerLook(); } };
    cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, e.offsetX); held = { x: e.clientX, y: e.clientY, a: V.a, top: $$.rows.scrollTop, moved: 0 }; $$.list.hidden = true; };
    cv.onpointermove = e => {
      if (fingers.has(e.pointerId) && held) { const was = fingers.get(e.pointerId); fingers.set(e.pointerId, e.offsetX); if (fingers.size === 2) { const o = [...fingers].find(([id]) => id !== e.pointerId)[1]; held.moved = 99; zoom(Math.abs(e.offsetX - o) / Math.max(8, Math.abs(was - o)), (e.offsetX + o) / 2); return; } const dx = e.clientX - held.x, dy = e.clientY - held.y; held.moved = Math.max(held.moved, Math.abs(dx) + Math.abs(dy)); if (held.moved > 4) { way = null; cv.classList.add('drag'); reach(held.a - dx / V.k, V.k); $$.rows.scrollTop = held.top - dy; closerLook(); } return; }
      const what = under(e.offsetX, e.offsetY), row = what?.row || null; cv.classList.toggle('over', !!what); if ((V.hover?.row || null) !== row) { V.hover = row ? { row } : null; V.dirty = true; } cv.title = what?.kind === 'asks' ? what.list.map(a => a[2]).slice(0, 5).join('\n') : what?.kind === 'helper' ? what.h.name : what?.kind === 'version' ? what.v.text : what?.kind === 'doing' ? what.l[1] : (q => q ? W.silent(span(q)) : '')(piece(V.scale, 't', back_(e.offsetX)).quiet);
    };
    cv.onpointerup = cv.onpointercancel = e => { fingers.delete(e.pointerId); cv.classList.remove('drag'); if (held && held.moved <= 4 && e.type === 'pointerup') choose(under(e.offsetX, e.offsetY)); if (!fingers.size) held = null; }; cv.ondblclick = e => zoom(2.5, e.offsetX);
    /* two fingers sideways move through the time, up and down through the rows; pinching, or the wheel over the time itself, zooms. Where all rows are in sight there is nothing to scroll, so the wheel zooms too */
    $$.rows.addEventListener('wheel', e => { const x = e.clientX - cv.getBoundingClientRect().left, y = e.clientY - cv.getBoundingClientRect().top, side = Math.abs(e.deltaX) > Math.abs(e.deltaY), still = $$.rows.scrollHeight <= $$.rows.clientHeight + 2; way = null; if (e.ctrlKey || e.metaKey || !side && (y < TOP || still)) { e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .012 : .0022)), clamp(x, 0, width())); } else if (side) { e.preventDefault(); reach(V.a + e.deltaX / V.k, V.k); closerLook(); } }, { passive: false });
    const ov = $$.over; let grip = null; ov.onpointerdown = e => { ov.setPointerCapture(e.pointerId); const { a, k } = V.over, x0 = (V.a - a) * k, x1 = (V.a + width() / V.k - a) * k, x = e.offsetX; grip = Math.abs(x - x0) < 8 ? { side: 'left', u: V.a + width() / V.k } : Math.abs(x - x1) < 8 ? { side: 'right', u: V.a } : { side: 'all', d: x > x0 && x < x1 ? x - x0 : (x1 - x0) / 2 }; ov.onpointermove(e); };
    ov.onpointermove = e => { if (!grip) return; way = null; const { a, k } = V.over, u = a + e.offsetX / k; if (grip.side === 'all') reach(a + (e.offsetX - grip.d) / k, V.k); else { const [l, r] = grip.side === 'left' ? [Math.min(u, grip.u - 60), grip.u] : [grip.u, Math.max(u, grip.u + 60)]; reach(l, width() / (r - l)); } closerLook(); }; ov.onpointerup = ov.onpointercancel = () => { grip = null; };
    $$.sheet.addEventListener('keydown', e => {
      if (e.key !== 'Escape') e.stopPropagation(); if (e.target.matches('input,select')) { if (e.key === 'Enter' && e.target === $$.find && V.hits?.length) { const i = V.hits.indexOf(V.hit); V.hit = V.hits[(i + (e.shiftKey ? V.hits.length - 1 : 1)) % V.hits.length]; near(V.hit.t); } return; } const step = width() / V.k * .25, i = V.rows.findIndex(r => r.id === V.pick?.row);
      const go = { ArrowRight: () => reach(V.a + step, V.k), ArrowLeft: () => reach(V.a - step, V.k), '+': () => zoom(1.5, width() / 2), '=': () => zoom(1.5, width() / 2), '-': () => zoom(1 / 1.5, width() / 2), 0: () => last_(0), '/': () => $$.find.focus(), ArrowDown: () => V.mode === 'project' && V.rows.length && V.pick?.row !== V.rows.at(-1).id && choose({ kind: 'session', row: V.rows[i + 1].id }), ArrowUp: () => V.mode === 'project' && i > 0 && choose({ kind: 'session', row: V.rows[i - 1].id }) }[e.key]; if (go && !e.metaKey && !e.ctrlKey) { e.preventDefault(); way = null; go(); closerLook(); const r = V.rows.find(r => r.id === V.pick?.row); if (r && e.key.endsWith('p') | e.key.endsWith('n')) $$.rows.scrollTo({ top: r.y - TOP - 40 }); }
    });
    new ResizeObserver(() => { if (V?.k) { reach(V.all ? 0 : V.a, V.all ? 0 : V.k); closerLook(); } }).observe($$.map); return $$;
  }

  /* it moves only while somebody works or the hand is on it, and then only a little: the Mac may be in a conversation */
  let drawn = 0, told_ = 0;
  function breathe(at) {
    if (!V) return; requestAnimationFrame(breathe); if (document.hidden) return; gliding(at); if (V.mode === 'map' && at - told_ > 1000) { told_ = at; mapped(); }
    const lively = !calm() && (V.mode === 'map' ? V.rows.some(r => r.drives) : V.rows.some(r => r.s.state === 'works')); if (V.dirty || ink && ink.look !== `${app?.world?.id} ${lang()}` || at - drawn > (lively && V.pinned ? 90 : 5000)) { drawn = at; draw(); }
  }

  /* ── opening and closing ──────────────────────────────────────────────── */

  const remember_ = () => { try { V ? sessionStorage.setItem(STORE, JSON.stringify([V.mode, V.name, V.fold, V.pinned ? null : [back_(0), back_(width())], V.pick?.kind === 'session' ? V.pick.row : ''])) : sessionStorage.removeItem(STORE); } catch { /* then a new version of the page starts without it */ } };
  function open_(mode, name) {
    W = hebrew() ? HE : EN; box ||= build(); TOP = mode === 'map' ? 48 : 78; box.sheet.style.setProperty('--top', TOP + 'px'); if (!V) before = document.activeElement; const was = !!V; clearTimeout(V?.timer); V = fresh(mode, name); Object.assign(box.sheet, { hidden: false, dir: hebrew() ? 'rtl' : 'ltr' }); box.sheet.setAttribute('role', 'dialog'); box.sheet.setAttribute('aria-label', mode === 'map' ? W.lanes : W.project); box.find.value = ''; box.find.placeholder = W.find; box.find.setAttribute('aria-label', W.find); box.close.setAttribute('aria-label', W.close); box.plus.setAttribute('aria-label', W.closer); box.minus.setAttribute('aria-label', W.wider); box.map.setAttribute('aria-label', mode === 'map' ? W.lanes : W.project); box.over.setAttribute('aria-label', W.whole);
    inks(); box.names.replaceChildren(); box.there.textContent = ''; box.list.hidden = true; box.rows.scrollTop = 0; card(null); note(mode === 'project' ? W.looking : ''); document.body.classList.add('with-history'); head(); if (mode === 'map') { mapped(); reach(U(V.from), 0); } column(); if (!was) { box.sheet.focus({ preventScroll: true }); requestAnimationFrame(breathe); } remember_();
  }
  function openHistory(project) {
    open_('project', String(project || lastOne() || '')); if (!V.name) { note(''); pickOne(); } else follow(V);
  }
  function map(id, scale, range) { id ||= typeof app === 'object' && (app.board || (typeof newest === 'function' ? newest() : '')); if (!id) return openHistory(); open_('map', id);
    if (scale) changeScale(scale==='parabolic' ? scale : false);
    if (range) { const left=U(V.from+range[0]); reach(left,width()/Math.max(.01,U(V.from+range[1])-left)); }
  }
  function close() { if (!V) return; clearTimeout(V.timer); V = null; way = null; box.sheet.hidden = true; box.names.replaceChildren(); document.body.classList.remove('with-history'); remember_(); if (before?.isConnected) before.focus({ preventScroll: true }); }

  addEventListener('keydown', e => { if (V && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!box.list.hidden) box.list.hidden = true; else if (e.target === box.find && box.find.value) { box.find.value = ''; seek(); } else if (V.pick) choose(null); else close(); } }, true);
  addEventListener('click', e => { const b = e.target instanceof Element && e.target.closest('[data-history]'); if (b) openHistory(b.dataset.history); });
  addEventListener('DOMContentLoaded', () => {
    const keys = document.querySelector('#keys'); if (keys) { const b = make('button', { type: 'button', id: 'time-key', textContent: (hebrew() ? HE : EN).button, onclick: () => app.example === 'live' ? map() : openHistory() }); keys.prepend(b); }
    try { const [mode, name, fold, at, row] = JSON.parse(sessionStorage.getItem(STORE)); const go = () => { mode === 'map' ? map(name) : openHistory(name); if(fold) changeScale(fold); if (at || row) { const mine = V, wait = setInterval(() => { if (V !== mine) return clearInterval(wait); if (!V.rows.length) return; clearInterval(wait); refold(); if (row) choose({ kind: 'session', row }); if (at) { const k = width() / Math.max(30, U(at[1]) - U(at[0])); reach(U(at[0]), k); } }, 80); } }; if (mode === 'project') go(); else { const wait = setInterval(() => { if (app.boards.has(name)) { clearInterval(wait); go(); } }, 100); setTimeout(() => clearInterval(wait), 8000); } } catch { /* it was not open */ }
  });

  return window.openHistory = Object.assign(openHistory, { map, close, ask: fetched, isOpen: () => !!V, scaled, stopsOf });
})();
