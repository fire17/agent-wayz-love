/* A fictional conversation. The only output is a prefix of an in-memory Wayz
   journal. No board, network, clock or saved application state is involved. */
(() => {
  'use strict';
  const copy = value => JSON.parse(JSON.stringify(value));
  const agent = 'נועם';
  const title = 'רשימת הקניות';
  const goal = 'לערוך את רשימת הקניות גם בסופר בלי קליטה.';

  // A sandbox message is already on the browser side of Live.take(). Keep the
  // original string intact and use UTF-16 slice offsets, including after emoji.
  function said(text, first) {
    const phrases = [];
    let a = 0;
    function add(b) {
      const part = text.slice(a, b);
      const from = a + part.search(/\S/u);
      if (from >= a) phrases.push({n:first + phrases.length, a:from, b:a + part.trimEnd().length});
    }
    for (const gap of text.matchAll(/(?<=[.!?;])\s+|[\r\n]+/gu)) {
      add(gap.index);
      a = gap.index + gap[0].length;
    }
    add(text.length);
    return {op:'said', who:'you', text, phrases};
  }
  const place = (id, title, said, done, after=[]) =>
    ({op:'place', id, title, who:agent, said, done, after});
  const work = (op, id, text) => ({op, id, text});

  function request(id, n, ask, via, next, plot='A') {
    return {id, refs:['P' + n], ask, via, next, plot, state:'active',
      priority:plot === 'A' ? 'P0' : 'P1', scores:[null, null, null],
      basis:['טרם נבדק בפועל.', 'טרם נבדקה הדרך ממסך הבית.', 'טרם נצפה שימוש.']};
  }

  function example() {
    const frames = [];
    function frame(speaker, title, text, ...ops) {
      frames.push({speaker, title, text, ops});
    }
    const offline = request('offline', 1, 'לערוך רשימה בלי קליטה',
      'בית ← רשימת קניות ← הוספת פריט', 'לפתוח שוב במצב טיסה ולוודא שכל השינויים נשמרו.');
    const menu = request('menu', 2, 'לפתוח את הרשימה מהתפריט',
      'בית ← תפריט ← רשימת קניות', 'למצוא את הרשימה בתפריט בלי הסבר.');
    const home = request('home', 3, 'לפתוח את הרשימה ממסך הבית',
      'בית ← סמל הסל', 'לוודא שאפשר למצוא את הרשימה בלי רמז.');
    const undo = request('undo', 4, 'לבטל מחיקה של פריט',
      'רשימת קניות ← מחיקה ← ביטול', 'למחוק בטעות ולהחזיר את הפריט באצבע ובמקלדת.');
    const flight = request('flight', 5, 'לבדוק אוטומטית במצב טיסה',
      'בדיקות ← מצב טיסה', 'להרחיב את הבדיקה לאתחול מלא של הטלפון.', 'B');
    const shopping = {id:'01', name:'קניות בלי קליטה', goal, owner:agent,
      note:'הרשימה תיפתח מהתפריט גם בלי חיבור לרשת.', items:[offline, menu]};
    const checks = {id:'02', name:'בדיקות ברקע', owner:agent,
      goal:'לזהות תקלות לפני שהן מגיעות לקונים.',
      note:'בדיקת הרקע מתריעה כשפריט נעלם בלי חיבור.', items:[flight]};
    const report = {
      session:'shopping-demo', scope:'full', lang:'he', title, version:'הדמיה מקומית',
      intro:'הקניות והבדיקות בתרחיש הזה מדומות.', start:'התחילו במסך הבית של הטלפון.',
      plots:{A:'הקנייה בסופר'}, turns:['P1', 'P2'], dispositions:{}, batches:[shopping],
      guide:{'מה בודקים':'גם אחרי סגירת תחנה בודקים מימוש, דרך הגעה וחוויית שימוש.'},
      trials:{'בסופר':'להפעיל מצב טיסה, להוסיף חלב ולפתוח את הרשימה מחדש.'}
    };
    let revision = 0;
    function review(verdict) {
      report.coverage = 'נבדקו ' + report.turns.length + ' מקטעי בקשה בהדמיה בלבד.';
      report.verdict = verdict;
      // Later corrections and proof must never change a previous review.
      return {op:'rainbow', revision:++revision, review:copy(report)};
    }

    const first = 'אני רוצה לערוך את רשימת הקניות גם בלי קליטה. שימו את הרשימה בתפריט.';
    frame('user', 'בסופר אין קליטה', first,
      {op:'map', title, goal}, said(first, 1), review('שתי בקשות ממתינות לבדיקה.'));

    frame('agent', 'העבודה מתחילה', 'אני שומר את השינויים בטלפון ומכין קיצור דרך בתפריט.',
      place('list', 'שמירה בטלפון', [1], 'שינויים נשמרים בלי חיבור.'),
      place('shortcut', 'קיצור בתפריט', [2], 'הקיצור פותח את הרשימה.'),
      work('drive', 'list', 'בודק הוספה ומחיקה ללא רשת.'),
      work('drive', 'shortcut', 'מכין קיצור בתפריט.'));

    const correction = 'בעצם עדיף לפתוח את הרשימה ממסך הבית במקום מהתפריט. תנו לי גם לבטל מחיקה של פריט.';
    menu.state = 'superseded';
    menu.reason = 'ב־P3 הוחלפה הכניסה מהתפריט בכניסה ממסך הבית.';
    menu.refs.push('P3');
    shopping.items.push(home, undo);
    shopping.note = 'הכניסה עוברת למסך הבית. הבקשה המקורית נשמרת בהיסטוריה.';
    report.turns.push('P3', 'P4');
    frame('user', 'מהתפריט למסך הבית', correction,
      said(correction, 3), review('קיצור הדרך השתנה ונוספה בקשה לביטול מחיקה.'));

    const support = 'הוסיפו בדיקה אוטומטית במצב טיסה.';
    report.turns.push('P5');
    report.plots.B = 'בדיקות רקע';
    report.batches.push(checks);
    frame('user', 'עוד בדיקה ברקע', support,
      said(support, 5), review('שלוש בקשות לקניות ובדיקת רקע אחת.'),
      {op:'change', id:'shortcut', title:'קיצור במסך הבית', said:[2, 3]},
      work('step', 'shortcut', 'מעביר את הקיצור למסך הבית.'),
      place('restore', 'שחזור פריט', [4], 'ביטול מחזיר את הפריט למקומו.'),
      work('drive', 'restore', 'מוסיף אפשרות ביטול.'),
      place('test', 'בדיקת מצב טיסה', [5], 'הבדיקה מתריעה על פריט חסר.', ['list']));

    frame('agent', 'כל התחנות נסגרו', 'סיימתי ארבע תחנות. מה עדיין צריך לבדוק בסופר?',
      work('arrive', 'list', 'הוספתי חלב בלי רשת והוא נשמר ברשימה.'),
      work('arrive', 'shortcut', 'לחיצה על הסל במסך הבית פתחה את הרשימה.'),
      work('arrive', 'restore', 'ביטול החזיר את החלב למקומו.'),
      work('drive', 'test', 'מריץ בדיקה במצב טיסה.'),
      work('arrive', 'test', 'הבדיקה זיהתה פריט חסר.'));

    offline.scores = [4, 5, 5];
    offline.basis = [
      'עריכה וסנכרון עברו בשני טלפונים. פתיחה מחדש ללא רשת טרם נבדקה.',
      'כל הקונים מצאו הוספה ועריכה ברשימה בלי עזרה בשני גדלי מסך.',
      'במגע ובמקלדת החיווי על שמירה מקומית נשאר קריא והמיקוד חזר לשורה הנכונה.'
    ];
    home.scores = [5, 2, 5];
    home.basis = [
      'הקיצור פתח את הרשימה הנכונה גם אחרי אתחול ובמצב טיסה.',
      'ארבעה מחמישה קונים זיהו את סמל הסל רק אחרי רמז.',
      'בכניסה ובחזרה נשמרו הגלילה והמיקוד גם במגע ובמקלדת במסך צר ורחב.'
    ];
    undo.scores = [5, 5, null];
    undo.basis = [
      'ביטול החזיר מיקום וכמות גם אחרי מחיקות רצופות ואחרי סנכרון.',
      'כל הקונים מצאו את כפתור הביטול ליד הפריט בלי עזרה בשני גדלי מסך.',
      'עדיין לא נבדק אם קל להספיק לבטל מחיקה.'
    ];
    flight.scores = [3, 'na', 'na'];
    flight.basis = [
      'בדיקת הרקע זיהתה פריט חסר בטלפון אחד.',
      'הבדיקה רצה אוטומטית בלי כניסה מצד הקונה.',
      'לבדיקת הרקע אין ממשק לקונים.'
    ];
    const gaps = 'חסרים מבחן פתיחה מחדש, קיצור שקל למצוא ובדיקת נוחות הביטול.';
    frame('review', 'שלושה פערים נשארו', gaps, review(gaps));

    offline.scores[0] = 5;
    offline.basis[0] = 'בשני הטלפונים נשמרו כל השינויים אחרי סגירה במצב טיסה וסנכרון בחיבור חוזר.';
    frame('agent', 'הרשימה נשמרה', 'פתחתי שוב בלי רשת. החלב עדיין ברשימה והכמות נכונה.',
      work('upgrade', 'list', offline.basis[0]), review('נותר לבדוק את הקיצור ואת נוחות הביטול.'));

    home.via = 'בית ← רשימת קניות';
    home.scores[1] = 5;
    home.basis[1] = 'אחרי הוספת הכיתוב ״רשימת קניות״ כל חמשת הקונים החדשים מצאו את הקיצור בלי רמז במסך צר ורחב.';
    frame('agent', 'לקיצור יש שם', 'הוספתי ״רשימת קניות״ ליד הסל. הפעם כולם מצאו אותו לבד.',
      work('upgrade', 'shortcut', home.basis[1]), review('נותר לבדוק אם קל לבטל מחיקה.'));

    undo.scores[2] = 5;
    undo.basis[2] = 'כל הקונים ביטלו בנחת במגע ובמקלדת גם במסך צר ובטקסט מוגדל. המיקוד חזר לפריט.';
    const verdict = 'שלוש הבקשות קיבלו סגול בכל ציר. אפשר להרחיב את בדיקת הרקע.';
    frame('review', 'אפשר לצאת לקניות', verdict,
      work('upgrade', 'restore', undo.basis[2]), review(verdict));
    return frames;
  }

  function create() {
    const script = example();
    let frames = script, index = 0;
    function journal() {
      return frames.slice(0, index + 1).flatMap(f => f.ops).map((o, i) => {
        const e = {n:i+1, t:1700000000 + i, by:agent, o};
        if (o.op === 'said') Object.assign(e, {kind:'page', by:'you'});
        if (o.op === 'rainbow') Object.assign(e, {kind:'rainbow', by:'בדיקה'});
        return e;
      });
    }
    function state() {
      const {title, speaker, text, custom=false, workDone=false} = frames[index];
      return {events:copy(journal()), index, total:frames.length, title, speaker, text, custom, workDone};
    }
    function append(speaker, title, text, ops, workDone=false) {
      frames = frames.slice(0, index+1);
      frames.push({speaker, title, text, ops, custom:true, workDone});
      index++;
    }
    function say(text) {
      if (typeof text !== 'string' || !text.trim()) return;
      const last = journal().findLast(e => e.o.op === 'said');
      append('user', 'הודעה משלך', text, [said(text, last.o.phrases.at(-1).n + 1)]);
    }
    // Check each new turn independently, even if several landed before the
    // agent's first step. Rebuild from the visible prefix so rewinding is exact.
    function advance() {
      const pending = new Map();
      for (const frame of frames.slice(0, index+1)) {
        if (!frame.custom) continue;
        for (const o of frame.ops) {
          if (o.op === 'said') {
            const refs = o.phrases.map(p => p.n);
            pending.set('check-' + refs[0], {refs});
          } else if (o.op === 'arrive') pending.delete(o.id);
          else if (pending.has(o.id)) pending.get(o.id).prior = o.op;
        }
      }
      if (!pending.size) return;
      const ops = [];
      for (const [id, {refs, prior}] of pending) {
        if (!prior) {
          ops.push(place(id, 'בדיקת מקור · P' + refs[0], refs, 'כל מקטעי ההודעה משויכים לתחנה.'),
            work('drive', id, 'אני בודק שכל חלק בבקשה מקושר למקור.'));
        } else if (prior === 'drive') {
          ops.push(work('step', id, 'קישרתי את התחנה למקור ההודעה · ' + refs.map(n => 'P' + n).join(' · ')));
        } else {
          ops.push(work('arrive', id, 'כל מקטעי ההודעה מקושרים. הבקשה עדיין ממתינה לבדיקה.'));
        }
      }
      const last = ops.at(-1);
      const heading = {drive:'בדיקת מקור', step:'קישור לתחנה', arrive:'המקור נבדק'};
      append('agent', heading[last.op], last.text, ops, last.op === 'arrive');
    }
    return {state, say, work:advance,
      prev() { if (index > 0) index--; },
      next() { if (index + 1 < frames.length) index++; },
      reset() { index = 0; frames = script; }
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = {create};
  else globalThis.RainbowPlay = {create};
})();
