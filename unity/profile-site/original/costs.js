/* What the road has taken, and a cheaper way on. openCosts(map) opens it, Escape closes it.
   The figures come from agentwayz/costs.py. What was shared out between stops carries a ≈ here, and money is always at list price: a measure, not a bill.
   A proposal is only words until the person presses: "Try it" shows the whole trial first, and only a second press starts it. */
'use strict';

const openCosts = (() => {
  const EVERY = 15000, SOON = 1200, STORE = 'wayz-costs';               // asked again: usually · while records are still being read, or a trial runs
  const TOP = 40, THIN = 3, PITCH = 96, ROOM = 62;                      // the road: at its widest, at its thinnest, from row to row, for one stop

  /* ── words ────────────────────────────────────────────────────────────── */

  const list = (all, and) => all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} ${and}${all.at(-1)}`;
  const EN = {
    title: 'What this road took', close: 'Close', key: 'Costs', price: 'at list price', note: 'A measure to compare with, not a bill: a subscription pays for this.', source: d => `Prices of ${d}`,
    min: n => `${n} min`, h: (h, m) => m ? `${h} h ${m} min` : `${h} h`, s: n => `${n} s`, about: 'about',
    parts: ['Read for the first time', 'Read again', 'Written'], tokens: 'tokens', work: 'of work', helpers: n => n === 1 ? '1 helper' : `${n} helpers`, reading: n => `Its records are still being read, ${n}%. The figures grow until then.`, empty: 'Nobody with a session has driven here yet, so there is nothing to add up.', deaf: 'No answer from the server. Asking again.', wait: 'Adding it up…',
    where: 'Where it went', wide: 'The wider the road, the more it took to the next waypoint.', shared: 'shared out: several waypointz were on the road at the same time', open: 'still on the road', dear: 'much more than usual', opened: 'opened again', between: 'Between the waypointz', betweens: 'talking, planning, and looking after helpers',
    unpriced: n => `${n} tokens are of models without a known price. They are not in the sum.`, show: 'Show it on the map', made: s => `${s} of work to make`, again: s => `then ${s} more, after it was opened again`, onroad: s => `${s} on the road`, tries: n => `set off ${n} times`, holds: 'It holds', broke: 'It did not hold at first', going: 'Not reached yet', drove: (who, n) => `${who}${n ? `, with ${n === 1 ? '1 helper' : `${n} helpers`}` : ''}`, guess: 'Several waypointz were on the road at the same time. This is its share, by its size.', exact: 'It was alone on the road, so this is exact.', unseen: 'Nothing was seen of its drive.',
    offers: 'What it would try next', sure: ['', 'A first hint', 'Fairly sure', 'Well supported'], less: n => `${n}% less`, more: n => `${n}% more`, saved: m => `${m} less`, astop: 'a waypoint', try: 'Try it', later: 'Not now', none: 'Nothing to propose yet.',
    down: (k, a, n, from, to, less) => `“${k}” held ${a} of ${n} times with ${from}. Try ${to}${less == null ? '. How much less it takes, only a trial can tell' : `: about ${less}% less a waypoint, if it needs as many tokens`}.`, up: (k, a, n, from, to) => `“${k}” went wrong ${a} of ${n} times with ${from}. One step up, to ${to}.`,
    memory: (who, n, share, light, m) => `With every answer ${who} read its whole memory again, ${n} tokens: ${share}% of what it took itself. With ${light} it would have been about ${m} less.`, fold: 'Fold its conversation with /compact, or give the next waypointz to fresh agents.', far: n => n === 1 ? 'One such waypoint is still ahead.' : `${n} such waypointz are still ahead.`, estimate: 'Much of it was shared out between waypointz, so take it as an estimate.', real: 'These do something real, like sending, so there is no trial for them.',
    little: names => `Too little to say yet about ${names}. A step down is proposed when three waypointz of a kind have held.`, and: 'and ',
    trial: 'What would happen', cases: 'Driven again', drives: 'Who drives', first: s => `${s}, to compare with`, then: s => `then ${s}`, ifheld: s => `and only if all of that holds, ${s}`, judge: 'Who judges', judged: s => `${s} sees both results as A and B. Whose is whose it is not told.`, ends: 'It ends', end: 'as soon as one step does not hold. The step before it is the one to take.', most: 'At most', likely: m => `probably about ${m}`, place: 'Where', folder: 'In a new empty folder that is thrown away afterwards. Nothing real is changed.', start: m => `Start it, at most ${m}`, starting: 'Setting off…', off: 'It cannot start yet: nothing is plugged in that could drive it. Everything else is ready.', runs: (k, m) => `A trial is under way: “${k}”, at most ${m}.`, stop: 'Stop it', asked: 'Working it out…',
    ran: (k, s, m) => `Tried for “${k}”: ${s} is enough. It took ${m}.`, broken: (k, why) => `The trial for “${k}” ended early: ${why}.`,
    ways: 'What is still ahead', way: { cheapest: 'The cheapest', quickest: 'The quickest', best: 'The best' }, from: (a, b) => `between ${a} and ${b}`, stops: (a, b) => a === b ? (a === 1 ? 'for the one waypoint ahead' : `for all ${a} waypointz ahead`) : `for ${a} of ${b} waypointz ahead`, untried: n => n === 1 ? '1 of them is not proven: a trial first' : `${n} of them are not proven: a trial first`, notime: 'How long is not known: nobody drove it this way yet', time: s => `about ${s} when all that can goes side by side`, same: 'All three are the same for now: these kinds were driven in one way only.', unknown: n => `About ${n} there is too little to say.`, nothing: 'Everything on this map has set off already.', yours: n => n === 1 ? 'One more waypoint is yours.' : `${n} more waypointz are yours.`,
    ladder: 'The ladder of models', climb: 'A step down when it holds, a step up when it does not.', held: (a, n) => `${a} of ${n} held`, passed: (a, n) => `${a} of ${n} in trials`, never: 'Not tried', next: 'the next step down', here: 'the lowest that has proven itself', about_: m => `about ${m} a waypoint`, bill: m => `${m} a waypoint`, onlyyou: 'Only when you ask for it yourself', learned: (a, b) => `The first of its kind took ${a} of work, the later ones ${b} in the middle.`,
    quote: t => `“${t}”`, effort: { low: 'low effort', medium: 'medium effort', high: 'high effort', xhigh: 'extra high effort', max: 'the highest effort' }, with: (s, e) => e ? `${s} with ${e}` : s, kinds: 'Kinds of work', kind: k => k.name, step: { opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku', fable: 'Fable' },
  };
  const HE = {
    title: 'כמה לקחה הדרך', close: 'סגירה', key: 'עלות', price: 'לפי המחירון', note: 'מידה להשוואה, לא חשבון לתשלום: על זה משלם המנוי.', source: d => `מחירים מ־${d}`,
    min: n => `${n} דק׳`, h: (h, m) => m ? `${h} שע׳ ו־${m} דק׳` : `${h} שע׳`, s: n => `${n} שנ׳`, about: 'בערך',
    parts: ['נקרא בפעם הראשונה', 'נקרא שוב', 'נכתב'], tokens: 'טוקנים', work: 'של עבודה', helpers: n => n === 1 ? 'עוזר אחד' : `${n} עוזרים`, reading: n => `הרישומים עוד נקראים, ${n}%. עד אז המספרים גדלים.`, empty: 'עוד לא נסע כאן מישהו עם חלון משלו, אז אין מה לסכם.', deaf: 'אין תשובה מהשרת. שואל שוב.', wait: 'מסכם…',
    where: 'לאן זה הלך', wide: 'ככל שהדרך רחבה יותר, כך לקח יותר להגיע לתחנה הבאה.', shared: 'חולק בהערכה: כמה תחנות היו בדרך באותו זמן', open: 'עדיין בדרך', dear: 'הרבה יותר מהרגיל', opened: 'נפתח שוב', between: 'בין התחנות', betweens: 'שיחה, תכנון וטיפול בעוזרים',
    unpriced: n => `${n} טוקנים הם של מודלים שאין להם מחיר ידוע. הם לא בסכום.`, show: 'להראות על המפה', made: s => `${s} של עבודה כדי להגיע`, again: s => `ועוד ${s} אחרי שנפתחה שוב`, onroad: s => `${s} בדרך`, tries: n => `יצאו אליה ${n} פעמים`, holds: 'מחזיקה', broke: 'בהתחלה לא החזיקה', going: 'עוד לא הגיעו אליה', drove: (who, n) => `${who}${n ? (n === 1 ? ', עם עוזר אחד' : `, עם ${n} עוזרים`) : ''}`, guess: 'כמה תחנות היו בדרך באותו זמן. זה החלק שלה, לפי הגודל.', exact: 'היא הייתה לבד בדרך, אז זה מדויק.', unseen: 'לא נראה כלום מהנסיעה אליה.',
    offers: 'מה כדאי לנסות עכשיו', sure: ['', 'רמז ראשון', 'די בטוח', 'מבוסס היטב'], less: n => `${n}% פחות`, more: n => `${n}% יותר`, saved: m => `${m} פחות`, astop: 'לתחנה', try: 'לנסות', later: 'לא עכשיו', none: 'עוד אין מה להציע.',
    down: (k, a, n, from, to, less) => `„${k}” החזיק ${a} מתוך ${n} פעמים עם ${from}. שווה לנסות ${to}${less == null ? '. כמה פחות זה ייקח, רק ניסיון יגיד' : `: בערך ${less}% פחות לתחנה, אם יידרשו אותם טוקנים`}.`, up: (k, a, n, from, to) => `„${k}” השתבש ${a} מתוך ${n} פעמים עם ${from}. צעד אחד למעלה, אל ${to}.`,
    memory: (who, n, share, light, m) => `עם כל תשובה ${who} קורא שוב את כל הזיכרון שלו, ${n} טוקנים: ${share}% ממה שהוא עצמו לקח. עם ${light} זה היה בערך ${m} פחות.`, fold: 'אפשר לקפל את השיחה שלו עם \u2066/compact\u2069, או לתת את התחנות הבאות לסוכנים רעננים.', far: n => n === 1 ? 'יש עוד תחנה אחת כזאת בהמשך.' : `יש עוד ${n} תחנות כאלה בהמשך.`, estimate: 'חלק גדול מזה חולק בין תחנות, אז זו הערכה.', real: 'אלה עושים משהו אמיתי, כמו לשלוח, אז אין להם ניסיון.',
    little: names => `עוד מוקדם לומר משהו על ${names}. צעד למטה מוצע אחרי ששלוש תחנות מאותו סוג החזיקו.`, and: 'ו',
    trial: 'מה יקרה', cases: 'ייסעו שוב', drives: 'מי נוהג', first: s => `${s}, כדי להשוות`, then: s => `אחר כך ${s}`, ifheld: s => `ורק אם הכול החזיק, ${s}`, judge: 'מי שופט', judged: s => `${s} רואה את שתי התוצאות בתור A ו־B. של מי כל אחת, לא אומרים לו.`, ends: 'נגמר', end: 'ברגע שצעד אחד לא מחזיק. הצעד שלפניו הוא הנכון.', most: 'לכל היותר', likely: m => `כנראה בערך ${m}`, place: 'איפה', folder: 'בתיקייה חדשה וריקה, שנזרקת בסוף. שום דבר אמיתי לא משתנה.', start: m => `להתחיל, לכל היותר ${m}`, starting: 'יוצא לדרך…', off: 'עוד אי אפשר להתחיל: עוד לא מחובר מי שינהג. כל השאר מוכן.', runs: (k, m) => `ניסיון בדרך: „${k}”, לכל היותר ${m}.`, stop: 'לעצור', asked: 'מחשב…',
    ran: (k, s, m) => `נוסה עבור „${k}”: ${s} מספיק. זה לקח ${m}.`, broken: (k, why) => `הניסיון עבור „${k}” נגמר באמצע: ${why}.`,
    ways: 'מה עוד לפנינו', way: { cheapest: 'הכי זול', quickest: 'הכי מהיר', best: 'הכי טוב' }, from: (a, b) => `בין ${a} ל־${b}`, stops: (a, b) => a === b ? (a === 1 ? 'לתחנה האחת שלפנינו' : `לכל ${a} התחנות שלפנינו`) : `ל־${a} מתוך ${b} תחנות שלפנינו`, untried: n => n === 1 ? 'אחת מהן לא הוכחה: קודם ניסיון' : `${n} מהן לא הוכחו: קודם ניסיון`, notime: 'כמה זמן, לא ידוע: עוד לא נסעו ככה', time: s => `בערך ${s}, כשכל מה שאפשר נוסע במקביל`, same: 'כרגע שלושתם אותו דבר: בסוגים האלה נסעו רק בדרך אחת.', unknown: n => `על ${n} עוד מוקדם לומר משהו.`, nothing: 'כל מה שעל המפה כבר יצא לדרך.', yours: n => n === 1 ? 'עוד תחנה אחת היא שלך.' : `עוד ${n} תחנות הן שלך.`,
    ladder: 'סולם המודלים', climb: 'צעד למטה כשזה מחזיק, צעד למעלה כשלא.', held: (a, n) => `${a} מתוך ${n} החזיקו`, passed: (a, n) => `${a} מתוך ${n} בניסיונות`, never: 'לא נוסה', next: 'הצעד הבא למטה', here: 'הכי נמוך שהוכיח את עצמו', about_: m => `בערך ${m} לתחנה`, bill: m => `${m} לתחנה`, onlyyou: 'רק אם מבקשים אותו במפורש', learned: (a, b) => `הראשונה מהסוג הזה לקחה ${a} של עבודה, הבאות בדרך כלל ${b}.`,
    quote: t => `„${t}”`, effort: { low: 'מאמץ נמוך', medium: 'מאמץ בינוני', high: 'מאמץ גבוה', xhigh: 'מאמץ גבוה מאוד', max: 'המאמץ הגבוה ביותר' }, with: (s, e) => e ? `${s} ב${e.replace(/^ה/, '')}` : s, kinds: 'סוגי עבודה', kind: k => k.he, step: EN.step,
  };
  const hebrew = () => /^he/.test(document.documentElement.lang); let W = EN;
  const span = s => { s = Math.max(0, Math.round(s || 0)); return s < 60 ? W.s(s) : s < 3600 ? W.min(Math.round(s / 60)) : W.h(Math.floor(s / 3600), Math.round(s % 3600 / 60) % 60); };
  const many = n => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(Math.round(n || 0));
  /* money stands in one direction, also inside Hebrew */
  const usd = (m, guess) => `\u2066${guess ? '≈ ' : ''}${m > 0 && m < .01 ? '<$0.01' : `$${m >= 1000 ? Math.round(m).toLocaleString('en') : m.toFixed(2)}`}\u2069`;
  const step = g => W.step[g.step] || g.step || '', who = g => W.with(step(g), W.effort[g.effort]);
  const pct = x => Math.round(Math.abs(x) * 100);

  /* ── the road: pure geometry, so that it can be tested without a page ──── */

  function lay(stops, width, rtl = false) {
    const most = Math.max(.01, ...stops.map(s => s.money)), per = Math.max(3, Math.floor((width - PITCH) / ROOM)), rows = Math.max(1, Math.ceil(stops.length / per)), R = PITCH / 2, L = width - PITCH, top = TOP / 2 + 34;
    const turn = Math.PI * R, row = L + turn, wide = m => Math.max(THIN, m / most * TOP), at = stops.map((_, i) => Math.floor(i / per) * row + (i % per + .5) * L / per), w = stops.map(s => wide(s.money)), end = at.length ? at.at(-1) + 26 : 0;
    const point = s => {                                                 // where the middle of the road is after so many pixels of it, and which way it goes
      const r = Math.min(rows - 1, Math.floor(s / row)), u = s - r * row, back = r % 2; let x, y, a;
      if (u <= L) { x = back ? width - R - u : R + u; y = top + r * PITCH; a = back ? Math.PI : 0; } else { const k = (u - L) / R - Math.PI / 2, side = back ? -1 : 1; x = (back ? R : width - R) + side * Math.cos(k) * R; y = top + r * PITCH + R + Math.sin(k) * R; a = side > 0 ? k + Math.PI / 2 : Math.PI / 2 - k; }
      return rtl ? { x: width - x, y, a: Math.PI - a } : { x, y, a };
    };
    const widthAt = s => { let i = at.findIndex(a => a >= s); if (i < 0) i = at.length - 1; const from = i ? at[i - 1] : 0, u = Math.min(1, (s - from) / Math.min(34, (at[i] - from) * .6 || 1)), e = u * u * (3 - 2 * u); return i ? w[i - 1] + (w[i] - w[i - 1]) * e : w[0]; };
    const ribbon = (a, b) => { const l = [], r = [], n = Math.max(2, Math.ceil((b - a) / 5)); for (let i = 0; i <= n; i++) { const s = a + (b - a) * i / n, p = point(s), h = widthAt(s) / 2; l.push([p.x + Math.sin(p.a) * h, p.y - Math.cos(p.a) * h]); r.unshift([p.x - Math.sin(p.a) * h, p.y + Math.cos(p.a) * h]); } return 'M' + [...l, ...r].map(q => q.map(v => v.toFixed(1)).join(' ')).join('L') + 'Z'; };
    const line = (a, b) => { const n = Math.max(2, Math.ceil((b - a) / 6)); return 'M' + Array.from({ length: n + 1 }, (_, i) => { const p = point(a + (b - a) * i / n); return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`; }).join('L'); };
    const spots = stops.map((s, i) => ({ ...point(at[i]), w: w[i], i, row: Math.floor(i / per) }));
    /* the dearest have their name beside the road, as many as fit without touching */
    const taken = [], named = []; for (const p of [...spots].sort((a, b) => b.w - a.w)) {
      if (named.length >= 4 * rows || stops[p.i].money < most * .04) break; const text = short(stops[p.i].title), half = Math.max(30, text.length * 3.7), x = Math.min(width - half - R + 6, Math.max(half + R - 6, p.x)); if (taken.some(t => t.row === p.row && Math.abs(t.x - x) < t.half + half + 8)) continue;
      const near = Math.max(...spots.filter(q => q.row === p.row && Math.abs(q.x - x) < half + 24).map(q => q.w)); taken.push({ row: p.row, x, half }); named.push({ i: p.i, x, under: p.x, text, up: p.y - near / 2 - 9, down: p.y + near / 2 + 17 });
    }
    return { width, height: top + (rows - 1) * PITCH + TOP / 2 + 30, rows, spots, named, at, end, parts: stops.map((s, i) => ({ i, d: ribbon(i ? at[i - 1] - .6 : 0, i === stops.length - 1 ? end : at[i] + .6), line: w[i] >= 13 ? line(i ? Math.max(at[i - 1], at[i] - 46) : 0, at[i]) : '' })) };
  }
  const short = (t, n = 21) => t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;

  /* ── small tools ──────────────────────────────────────────────────────── */

  const make = (tag, props = {}, ...kids) => { const { data, ...rest } = props, e = Object.assign(document.createElement(tag), rest); for (const k in data || {}) e.dataset[k] = data[k]; e.append(...kids.flat().filter(k => k != null && k !== false && k !== '')); return e; };
  const NS = 'http://www.w3.org/2000/svg', draw = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]); e.append(...kids.flat().filter(Boolean)); return e; };
  const icon = d => draw('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, draw('path', { d }));
  const SHAPES = { down: 'M12 4v15M5.500 12.500L12 19l6.500-6.500', up: 'M12 20V5M5.500 11.500L12 5l6.500 6.500', memory: 'M4 7.500l8-3.500 8 3.500-8 3.500zM4 12l8 3.500 8-3.500M4 16.500L12 20l8-3.500', close: 'M6 6l12 12M18 6L6 18', tick: 'M5.500 12.500l4.300 4.300L18.500 8', cross: 'M7 7l10 10M17 7L7 17', again: 'M19.500 12.500a7.500 7.500 0 1 1-2.300-5.900M17.600 2.800v4.200h-4.200' };
  const text = (tag, className, ...kids) => make(tag, { className }, ...kids), own = t => `\u2068${t}\u2069`, dots = n => make('span', { className: 'dots', title: W.sure[n] }, ...[1, 2, 3].map(i => make('i', { className: i <= n ? 'on' : '' })), W.sure[n]);

  /* ── what is known ────────────────────────────────────────────────────── */

  let V = null, box = null, back = null;                                // V: what is open now. box: the sheet and its parts
  const fetched = async (path, q) => { const r = await fetch(`${path}?${new URLSearchParams({ key: window.LIVE || '', ...q })}`, { cache: 'no-store' }), d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || ''); return d; };
  const sent = async (path, body) => { const r = await fetch(`${path}?key=${window.LIVE || ''}`, { method: 'POST', body: JSON.stringify(body) }), d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || ''); return d; };

  async function follow(mine, once = false) {
    if (V !== mine) return; let wait = EVERY;
    if (!document.hidden) { try { const d = await openCosts.ask('costs', { map: mine.map }); if (V !== mine) return; mine.d = d; mine.wrong = ''; if (d.reading || d.running) wait = SOON; } catch (why) { if (V !== mine) return; mine.wrong = why.message && !/fetch/i.test(why.message) ? why.message : W.deaf; wait = 4000; } paint(); }
    if (!once) mine.timer = setTimeout(() => follow(mine), wait);
  }
  const kindOf = id => V.d.kinds.find(k => k.id === id), nameOf = id => { const k = kindOf(id); return k ? W.kind(k) : id; }, stopOf = id => V.d.stops.find(s => s.id === id), titleOf = id => stopOf(id)?.title || V.d.titles?.[id] || id;

  /* ── the parts of the sheet. One is made again only when what it shows has changed, so that a button under the finger stays ─── */

  function part(name, key, build) {
    const e = box[name], now = JSON.stringify([key, W === HE]); if (e.made === now) return; e.made = now; const kids = build(), held = e.contains(document.activeElement) ? document.activeElement.dataset.hold : ''; e.replaceChildren(...[kids].flat().filter(Boolean)); e.hidden = !e.childNodes.length; if (held) e.querySelector(`[data-hold="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
  }

  function paint() {
    if (!V) return; const d = V.d;
    part('say', [V.wrong, !d, d?.reading && Math.floor(d.reading[0] / Math.max(1, d.reading[1]) * 20), d?.running], () => V.wrong ? text('p', 'bad', V.wrong) : !d ? text('p', '', W.wait) : d.running ? make('p', { className: 'runs' }, make('i'), W.runs(nameOf(d.running.kind), usd(d.running.most)), make('button', { type: 'button', textContent: W.stop, data: { hold: 'stop' }, onclick: e => press(e.target, 'costs/stop', {}) })) : d.reading ? text('p', '', W.reading(Math.floor(d.reading[0] / Math.max(1, d.reading[1]) * 100))) : null);
    if (!d) return; if (!d.stops.length && !d.total.money) { for (const n of ['head', 'where', 'offers', 'ways', 'ladder']) part(n, 'empty', () => n === 'head' ? [make('h2', { textContent: W.title }), text('p', 'soft', W.empty)] : null); return; }
    V.stop = stopOf(V.stop) ? V.stop : [...d.stops].sort((a, b) => b.money - a.money)[0]?.id || ''; if (!kindOf(V.kind)) V.kind = (d.proposals.find(p => p.kind) || [...d.kinds].sort((a, b) => b.stops.length - a.stops.length)[0] || {}).kind || d.kinds[0]?.id || '';
    part('head', [d.total, d.prices], head); part('where', [d.stops, d.between, V.stop, box.sheet.clientWidth], where); part('offers', [d.proposals, d.kinds, d.trials, d.can, V.trying, V.trial, V.told], offers); part('ways', [d.ways, d.titles], ways); part('ladder', [d.kinds, V.kind, d.ladder], ladder);
  }

  function head() {
    const { total: t, prices: p } = V.d, sum = t.parts.reduce((a, b) => a + b, 0) || 1, kinds = ['fresh', 'again', 'written'], bar = make('div', { className: 'fuel_', role: 'img' }, ...kinds.map((k, i) => { const e = make('i', { className: k }); e.style.flexGrow = t.parts[i] / sum; return e; }));
    bar.setAttribute('aria-label', kinds.map((k, i) => `${W.parts[i]}: ${usd(t.parts[i])}`).join(', '));
    return [make('div', { className: 'sum' }, make('div', {}, make('h2', { textContent: W.title }), make('p', { className: 'big' }, make('b', { textContent: usd(t.money) }), ' ', make('span', { textContent: W.price })), text('p', 'soft', W.note, ' ', make('a', { href: p.source, target: '_blank', rel: 'noopener noreferrer', textContent: W.source(p.date) }))),
      make('div', { className: 'split' }, bar, make('dl', {}, ...kinds.map((k, i) => make('div', { className: k }, make('dt', {}, make('i'), W.parts[i]), make('dd', {}, make('b', { textContent: usd(t.parts[i]) }), make('span', { textContent: `${many(t[k])} ${W.tokens}` }))))), make('p', { className: 'soft' }, `${span(t.work)} ${W.work}`, t.helpers ? ` · ${W.helpers(t.helpers)}` : ''), t.unpriced ? text('p', 'soft', W.unpriced(many(t.unpriced))) : null))];
  }

  /* the road itself */
  function where() {
    const d = V.d, rtl = W === HE, L = lay(d.stops, Math.max(300, box.where.clientWidth || box.body.clientWidth - 48), rtl), svg = draw('svg', { class: 'road', viewBox: `0 0 ${L.width} ${L.height}`, width: L.width, height: L.height, role: 'group', 'aria-label': W.where, style: `width:${L.width}px;height:${L.height}px` });
    const pattern = draw('pattern', { id: 'costs-open', width: 9, height: 9, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, draw('rect', { width: 9, height: 9, class: 'under' }), draw('rect', { width: 4, height: 9, class: 'stripe' })); svg.append(draw('defs', {}, pattern));
    const look = s => (s.dear ? 'dear ' : '') + (s.reached ? '' : 'open ') + (s.id === V.stop ? 'chosen' : '');
    svg.append(draw('g', { class: 'ribbon' }, L.parts.map(p => draw('path', { d: p.d, class: look(d.stops[p.i]) }))), draw('g', { class: 'dash' }, L.parts.filter(p => p.line).map(p => draw('path', { d: p.line }))));
    for (const p of L.spots) {
      const s = d.stops[p.i], r = Math.max(5, Math.min(9, p.w / 4 + 3)), g = draw('g', { class: `spot ${look(s)} ${s.opened ? 'again' : ''}`, tabindex: 0, role: 'button', 'aria-pressed': s.id === V.stop, 'aria-label': `${s.title}, ${usd(s.money, s.guess > .05)}`, transform: `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})` }, draw('title', {}, `${s.title} · ${usd(s.money, s.guess > .05)}`), draw('circle', { r: Math.max(19, p.w / 2 + 4), class: 'hit' }), draw('circle', { r, class: 'dot' }), s.reached && draw('path', { d: s.opened ? 'M2.600 1.200a2.900 2.900 0 1 1-.8-3.100M2.300 -3.600v2h-2' : 'M-2.600 .2l1.800 1.900L2.700 -1.900', class: 'mark', transform: `scale(${(r / 5.5).toFixed(2)})` }));
      g.dataset.hold = 'stop ' + s.id; const choose = () => { V.stop = s.id; remember(); paint(); }; g.onclick = choose; g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); const all = [...svg.querySelectorAll('.spot')], n = all[all.indexOf(g) + (e.key === 'ArrowRight' === !rtl ? 1 : -1)]; n?.focus(); n?.onclick(); } }; svg.append(g);
    }
    for (const n of L.named) { const s = d.stops[n.i]; svg.append(draw('g', { class: 'name', 'aria-hidden': 'true' }, Object.assign(draw('text', { x: n.x.toFixed(1), y: n.up.toFixed(1), direction: /[\u0590-\u05ff]/.test(n.text) ? 'rtl' : 'ltr' }), { textContent: n.text }), Object.assign(draw('text', { x: n.under.toFixed(1), y: n.down.toFixed(1), class: 'money', direction: 'ltr' }), { textContent: usd(s.money, s.guess > .05) }))); }
    const b = d.between, key = (c, t) => make('span', { className: c }, make('i'), t);
    return [make('div', { className: 'top' }, make('h3', { textContent: W.where }), text('p', 'soft', W.wide)), svg, make('p', { className: 'legend' }, d.stops.some(s => s.dear) && key('dear', W.dear), d.stops.some(s => !s.reached) && key('open', W.open), d.stops.some(s => s.opened) && key('again', W.opened), d.stops.some(s => s.guess > .05) && make('span', {}, make('b', { textContent: '≈' }), W.shared)), detail(stopOf(V.stop)),
      b.money ? make('p', { className: 'between' }, make('b', { textContent: usd(b.money) }), text('span', '', `${W.between}: ${W.betweens}`)) : null];
  }
  function detail(s) {
    if (!s) return null; const sum = s.parts.reduce((a, b) => a + b, 0) || 1, bar = make('div', { className: 'fuel_' }, ...['fresh', 'again', 'written'].map((k, i) => { const e = make('i', { className: k, title: `${W.parts[i]}: ${usd(s.parts[i])}` }); e.style.flexGrow = s.parts[i] / sum; return e; }));
    const facts = [s.money && W.drove(who(s), s.helpers), s.work && W.made(span(s.work)), s.again && W.again(span(s.again)), s.road > s.work * 1.3 && W.onroad(span(s.road)), s.tries > 1 && W.tries(s.tries), !s.reached ? W.going : s.held ? W.holds : W.broke].filter(Boolean);
    return make('div', { className: 'stop' + (s.dear ? ' dear' : '') }, make('div', {}, make('b', { className: 'what', dir: 'auto', textContent: s.title }), text('p', '', facts.join(' · ')), text('p', 'soft', !s.money ? W.unseen : s.guess > .05 ? W.guess : W.exact)), make('div', { className: 'took' }, make('b', { textContent: usd(s.money, s.guess > .05) }), bar, make('button', { type: 'button', className: 'link', textContent: W.show, data: { hold: 'show' }, onclick: () => { close(); if (typeof pick === 'function') { pick(s.id); if (typeof app === 'object') { app.goto = s.id; if (app.last) app.last.cam.free = false; } } } })));
  }

  /* what it would try next */
  const says = p => { const g = p.from; return p.rule === 'memory' ? W.memory(own(p.who), p.carried.toLocaleString('en'), pct(p.share), p.light.toLocaleString('en'), usd(p.saves)) : p.rule === 'up' ? W.up(nameOf(p.kind), p.wrong, p.n, who(g), who(p.to)) : W.down(nameOf(p.kind), g.held + g.passed, p.n, who(g), g.effort === p.to.effort ? step(p.to) : who(p.to), p.less == null ? null : pct(p.less)); };
  function offers() {
    const d = V.d, few = d.kinds.filter(k => !k.low && k.stops.length && !k.outside), last = d.trials.at(-1);
    const row = p => {
      const open_ = V.trying === p.id, more = [p.rule === 'memory' ? W.fold : p.ahead ? W.far(p.ahead) : '', p.from?.guess > .5 && W.estimate, p.rule === 'down' && !p.trial && W.real].filter(Boolean).join(' ');
      return make('li', { className: p.rule + (open_ ? ' open' : '') }, make('span', { className: 'sign_' }, icon(SHAPES[p.rule])), make('div', {}, text('p', 'words', says(p)), text('p', 'soft', dots(p.sure), more)), make('div', { className: 'gain' }, p.rule === 'memory' ? make('b', { textContent: W.saved(usd(p.saves)) }) : p.less == null ? null : make('b', { textContent: p.less >= 0 ? W.less(pct(p.less)) : W.more(pct(p.less)) }), p.rule !== 'memory' && p.less != null ? make('small', { textContent: W.astop }) : null),
        make('div', { className: 'acts_' }, p.trial && make('button', { type: 'button', className: open_ ? '' : 'go', textContent: W.try, data: { hold: 'try ' + p.id }, ariaExpanded: String(open_), onclick: () => tryIt(p) }), make('button', { type: 'button', textContent: W.later, data: { hold: 'later ' + p.id }, onclick: e => press(e.target, 'costs/later', { map: V.map, id: p.id }) })), open_ && plan(p));
    };
    return [make('h3', { textContent: W.offers }), last && (last.state === 'done' ? text('p', 'ran', W.ran(nameOf(last.kind), who(last.settled), usd(last.spent))) : text('p', 'ran', W.broken(nameOf(last.kind), last.why))), d.proposals.length ? make('ul', {}, ...d.proposals.map(row)) : text('p', 'soft', W.none), few.length ? text('p', 'soft few', W.little(list(few.map(k => W.quote(W.kind(k))), W.and))) : null];
  }
  async function tryIt(p) {
    if (V.trying === p.id) { V.trying = ''; return paint(); } const mine = V; V.trying = p.id; V.trial = null; V.told = ''; paint();
    try { const t = await openCosts.ask('costs/trial', { map: V.map, kind: p.kind }); if (V === mine && V.trying === p.id) V.trial = t; } catch (why) { if (V === mine) V.told = why.message || W.deaf; } paint();
  }
  /* the whole trial, before anything runs */
  function plan(p) {
    const t = V.trial; if (!t) return make('div', { className: 'plan' }, text('p', V.told ? 'bad' : 'soft', V.told || W.asked)); const row = (k, ...v) => [make('dt', { textContent: k }), make('dd', {}, ...v)], [a, b] = t.steps, same = t.steps.every(s => s.effort === t.first.effort), say_ = s => same ? step(s) : who(s);
    return make('div', { className: 'plan' }, make('h4', { textContent: W.trial }), make('dl', {}, ...row(W.cases, ...t.cases.map(c => make('span', { className: 'case', dir: 'auto', textContent: c.title }))), ...row(W.drives, [W.first(who(t.first)), W.then(say_(a)), b && W.ifheld(say_(b))].filter(Boolean).join(', ') + '.'), ...row(W.judge, W.judged(step({ step: Object.keys(W.step).find(s => t.judge.model.includes(s)) }))), ...row(W.ends, W.end), ...row(W.place, W.folder), ...row(W.most, make('b', { textContent: usd(t.most) }), ` ${W.price}, ${W.likely(usd(t.expect))}`)),
      make('div', { className: 'acts_' }, make('button', { type: 'button', className: 'go', textContent: W.start(usd(t.most)), disabled: !t.can, data: { hold: 'start' }, onclick: e => press(e.target, 'costs/start', { map: V.map, kind: p.kind, most: t.most }, () => { V.trying = ''; }) })), !t.can ? text('p', 'soft', W.off) : V.told ? text('p', 'bad', V.told) : null);
  }
  async function press(button, path, body, then = () => {}) { const mine = V; button.disabled = true; try { await openCosts.send(path, body); if (V === mine) { V.told = ''; then(); } } catch (why) { if (V === mine) V.told = why.message || W.deaf; button.disabled = false; } if (V === mine) { clearTimeout(V.timer); follow(V); } }

  /* the three ways for what has not set off */
  function ways() {
    const w = V.d.ways, all = ['cheapest', 'quickest', 'best'], rest = [w.unknown.length && W.unknown(list(w.unknown.map(i => W.quote(own(titleOf(i)))), W.and)), w.yours.length && W.yours(w.yours.length)].filter(Boolean).join(' '); if (!w.stops.length) return [make('h3', { textContent: W.ways }), text('p', 'soft', W.nothing, ' ', rest)];
    const n = w.best.stops.length, same = n && all.every(k => w[k].money === w.best.money && w[k].time === w.best.time && !w[k].untried), card = k => { const x = w[k], by = new Map(); for (const s of x.stops) by.set(who(s), (by.get(who(s)) || 0) + 1); return make('li', {}, make('h4', { textContent: W.way[k] }), make('p', { className: 'big' }, make('b', { textContent: usd(x.money, true) })), text('p', 'soft', W.from(usd(x.least), usd(x.most))), text('p', '', [...by].map(([g, c]) => by.size > 1 ? `${c} × ${g}` : g).join(', ')), text('p', 'soft', x.time == null ? W.notime : W.time(span(x.time))), x.untried ? text('p', 'warn', W.untried(x.untried)) : null); };
    return [make('div', { className: 'top' }, make('h3', { textContent: W.ways }), n ? text('p', 'soft', W.stops(n, w.stops.length)) : null), n ? make('ul', { className: 'three' }, ...all.map(card)) : null, text('p', 'soft', same ? W.same : '', ' ', rest)];
  }

  /* the ladder of one kind of work: the dearest model on top, a rung for each */
  function ladder() {
    const d = V.d, k = kindOf(V.kind); if (!k) return null; const known = d.kinds.filter(x => x.rungs.length), low = k.low, next = k.next, usual = k.rungs.find(g => low && g.step === low.step && g.effort === low.effort), offer = d.proposals.find(p => p.rule === 'down' && p.kind === k.id);
    const marks = g => make('span', { className: 'marks', title: W.held(g.held, g.n) }, ...Array.from({ length: Math.min(14, g.n) }, (_, i) => icon(SHAPES[i < g.held ? 'tick' : 'cross'])).map((e, i) => { e.setAttribute('class', i < g.held ? 'ok' : 'no'); return e; }));
    const rung = s => {
      const mine = k.rungs.filter(g => g.step === s.id), fig = make('canvas', { width: 88, height: 104 }), is = low?.step === s.id ? 'here' : next?.step === s.id ? 'next' : mine.length ? 'seen' : 'never'; figure(fig, s.model, is === 'never' || is === 'next');
      return make('li', { className: is }, fig, make('div', {}, make('b', { textContent: W.step[s.id] || s.id }), is === 'here' ? make('span', { className: 'tag', textContent: W.here }) : is === 'next' ? make('span', { className: 'tag', textContent: W.next }) : null,
        ...mine.map(g => make('p', {}, make('span', { className: 'eff', textContent: W.effort[g.effort] || g.effort }), g.n ? marks(g) : null, make('span', { className: 'soft', textContent: [g.n && W.held(g.held, g.n), g.tried && W.passed(g.passed, g.tried)].filter(Boolean).join(' · ') }))), next && next.step === s.id && low?.step === s.id ? make('p', { className: 'soft', textContent: `${W.next}: ${W.effort[next.effort]}` }) : null, mine.length ? null : make('p', { className: 'soft', textContent: s.asked ? W.onlyyou : W.never })),
        make('span', { className: 'cost' }, mine.some(g => g.money) ? W.bill(usd(mine.find(g => g.money).money, mine.find(g => g.money).guess > .05)) : is === 'next' && usual && offer?.less != null ? W.about_(usd(usual.money * (1 - offer.less))) : ''));
    };
    const chips = make('div', { className: 'chips_', role: 'radiogroup', ariaLabel: W.kinds }, ...known.map(x => { const b = make('button', { type: 'button', data: { hold: 'kind ' + x.id }, onclick: () => { V.kind = x.id; remember(); paint(); } }, W.kind(x), make('small', { textContent: x.rungs.reduce((n, g) => n + g.n + g.tried, 0) })); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', x.id === k.id); return b; }));
    return [make('div', { className: 'top' }, make('h3', { textContent: W.ladder }), text('p', 'soft', W.climb)), chips, make('ol', {}, ...[...d.ladder].reverse().map(rung)), k.first && k.later && k.stops.length > 3 ? text('p', 'soft', W.learned(span(k.first), span(k.later))) : null];
  }
  function figure(cv, model, pale) {
    const q = cv.getContext('2d'), look = typeof app === 'object' && app.world?.look; if (!look || typeof drawBeing !== 'function') return; q.save(); if (pale) q.globalAlpha = .45; const b = beingOf({ model, effort: '' }, 0); drawBeing(q, { x: 45, y: 97, scale: [0, 2.500, 2.150, 1.800, 1.420][b.form] || 1.800, angle: 0, seed: 1, still: true }, 1, look, b); q.restore();
  }

  /* ── opening and closing ──────────────────────────────────────────────── */

  function build() {
    const b = { say: make('div', { className: 'say' }), head: make('header'), where: make('section', { className: 'where' }), offers: make('section', { className: 'offers' }), ways: make('section', { className: 'ways' }), ladder: make('section', { className: 'ladder' }) };
    b.body = make('div', { className: 'body' }, b.say, b.head, b.where, b.offers, b.ways, b.ladder); b.close = make('button', { type: 'button', className: 'shut', onclick: () => close() }, icon(SHAPES.close)); b.sheet = make('section', { id: 'costs', tabIndex: -1, hidden: true }, b.close, b.body); b.sheet.setAttribute('role', 'dialog'); document.body.append(b.sheet);
    addEventListener('resize', () => { if (V) { box.where.made = ''; paint(); } }); return b;
  }
  const remember = () => { try { V ? sessionStorage.setItem(STORE, JSON.stringify([V.map, V.stop, V.kind])) : sessionStorage.removeItem(STORE); } catch { /* then a new version of the page starts without it */ } };
  function openCosts(map, stop = '', kind = '') {
    W = hebrew() ? HE : EN; window.openMinds?.close?.(); box ||= build(); if (!V) back = document.activeElement; else clearTimeout(V.timer); V = { map, stop, kind, d: V?.map === map ? V.d : null, wrong: '', trying: '', trial: null, told: '' }; for (const n of ['say', 'head', 'where', 'offers', 'ways', 'ladder']) { box[n].made = ''; if (!V.d) box[n].replaceChildren(); }
    box.sheet.dir = W === HE ? 'rtl' : 'ltr'; box.sheet.setAttribute('aria-label', W.title); box.close.setAttribute('aria-label', W.close); box.sheet.hidden = false; box.body.scrollTop = 0; document.body.classList.add('with-costs'); document.querySelector('#cost-key')?.setAttribute('aria-pressed', 'true'); remember(); paint(); box.sheet.focus({ preventScroll: true }); follow(V);
  }
  function close() { if (!V) return; clearTimeout(V.timer); V = null; box.sheet.hidden = true; document.body.classList.remove('with-costs'); document.querySelector('#cost-key')?.setAttribute('aria-pressed', 'false'); remember(); if (back?.isConnected) back.focus({ preventScroll: true }); }

  addEventListener('keydown', e => { if (V && e.key === 'Escape' && !document.body.classList.contains('with-minds')) { e.preventDefault(); e.stopPropagation(); if (V.trying) { V.trying = ''; paint(); } else close(); } }, true);
  addEventListener('DOMContentLoaded', () => {
    const keys = document.querySelector('#keys'); if (keys && window.LIVE) { const b = make('button', { id: 'cost-key', textContent: (hebrew() ? HE : EN).key, onclick: () => V ? close() : openCosts(app.board) }); b.setAttribute('aria-pressed', 'false'); keys.prepend(b); }
    try { const [map, stop, kind] = JSON.parse(sessionStorage.getItem(STORE)); openCosts(map, stop, kind); } catch { /* it was not open */ }
  });

  /* in another look the colours follow by themselves; only the genies on the ladder have to be drawn again */
  let look0 = null; setInterval(() => { const now = typeof app === 'object' && app.world?.look; if (V && now !== look0) { look0 = now; box.ladder.made = ''; paint(); } }, 600);

  return window.openCosts = Object.assign(openCosts, { ask: fetched, send: sent, close, lay, words: { EN, HE }, isOpen: () => !!V });
})();
