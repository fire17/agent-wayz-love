/* Local, read-only view of the journal. The user's words, the reviewer's
   judgments and the crew's work are three separate inputs. Only a review
   accepted against its prefix of the journal can supply grades. */
(function(root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RainbowCore = factory();
})(globalThis, function() {
  'use strict';
  const text = value => typeof value === 'string' && !!value.trim();
  const obj = value => value && typeof value === 'object' && !Array.isArray(value);
  const axes = [0, 1, 2];
  const stateOf = row => row.state === undefined ? 'active' : row.state;
  const user = e => e.o.op === 'said' && e.o.who === 'you' &&
    (e.kind === 'message' || e.kind === 'page' || (!e.kind && e.by === 'you'));

  // Offline adapter for a caller-supplied, append-only conversation. A chat
  // message is never interpreted as an operation, proof or permission.
  function fromChat(messages, {utf16 = false} = {}) {
    const events = [];
    let phrase = 0;
    for (const m of messages) {
      if (m?.role !== 'human' && m?.role !== 'user') continue;
      const raw = m.text ?? m.content;
      if (typeof raw !== 'string') throw new TypeError('Expected plain text for each human message');
      if (!text(raw)) continue;
      const phrases = [];
      let start = 0, pos = 0;
      const size = s => utf16 ? s.length : Array.from(s).length;
      function add(end,gap) {
        const piece = raw.slice(start,end);
        if (text(piece)) {
          const a = pos + size(piece.slice(0,piece.search(/\S/u)));
          phrases.push({n:++phrase, a, b:a + size(piece.trim())});
        }
        pos += size(piece) + size(gap);
        start = end + gap.length;
      }
      for (const gap of raw.matchAll(/(?<=[.!?。？！؟])\s+|[\r\n]+/gu)) add(gap.index,gap[0]);
      add(raw.length,'');
      const n = events.length + 1;
      const e = {n,t:n,by:'you',kind:'message',o:{op:'said',who:'you',text:raw,phrases}};
      if (text(m.speaker)) e.speaker = m.speaker;
      events.push(e);
    }
    return events;
  }

  // A clarification is a system question and a user answer in a single
  // envelope. Keep Wayz phrase IDs, but never quote the question as intent.
  function answers(raw) {
    if (!/^\s*<send_user_message_question_reply>/.test(raw)) return null;
    const matches = [];
    try {
      const data = JSON.parse(raw.trim().replace(/^<send_user_message_question_reply>/, '')
        .replace(/<\/send_user_message_question_reply>$/, ''));
      const entries = Array.isArray(data) ? data : [data];
      const fields = raw.matchAll(/"answer"\s*:\s*("(?:[^"\\]|\\.)*")/gu);
      for (const field of fields) {
        const answer = JSON.parse(field[1]);
        if (text(answer) && entries.some(item => item?.answer === answer)) {
          matches.push({a:field.index + field[0].length - field[1].length + 1,
            b:field.index + field[0].length - 1, answer});
        }
      }
    } catch (_) { /* Malformed wrappers stay hidden, including the ID. */ }
    return matches;
  }

  function indexWords(book, event, utf16) {
    const {text:raw, phrases, part} = event.o;
    if (!(part?.[0] > 1 && book.turns)) book.turns++;
    if (typeof raw !== 'string' || !Array.isArray(phrases)) {
      book.issues.push({n:event.n, message:'Missing user text or phrase index'});
      return;
    }
    // Wayz writes code point positions. Live.take has already converted its
    // local copy to UTF-16, including offsets after non-BMP characters.
    let offsets;
    if (!utf16 && /[\uD800-\uDBFF]/.test(raw)) {
      offsets = [0];
      for (const ch of raw) offsets.push(offsets.at(-1) + ch.length);
    }
    const replies = answers(raw);
    if (replies && !replies.length) book.issues.push({n:event.n, message:'Unrecognized clarification answer'});
    for (const p of phrases) {
      const a = offsets ? offsets[p?.a] : p?.a, b = offsets ? offsets[p?.b] : p?.b;
      if (!Number.isSafeInteger(p?.n) || p.n < 1 || !Number.isInteger(a) || !Number.isInteger(b) ||
          a < 0 || a >= b || b > raw.length || book.words.has('P' + p.n)) {
        book.issues.push({n:event.n, message:'Invalid or duplicate phrase position'});
        continue;
      }
      const ref = 'P' + p.n;
      // Answers can span more than one numbered phrase. Use the original
      // offsets for split answers and JSON-decode complete answer strings.
      const quote = replies ? replies.filter(r => r.a < b && r.b > a).map(r =>
        r.a >= a && r.b <= b ? r.answer : raw.slice(Math.max(r.a,a), Math.min(r.b,b))).join('\n')
        : raw.slice(a, b);
      const source = {ref, turn:book.turns, text:quote};
      if (text(event.speaker)) source.speaker = event.speaker;
      book.words.set(ref, source);
    }
  }

  // Mirrors the Session Rainbow format, then checks provenance and the
  // immutability of requests carried over from the preceding accepted review.
  function check(review, {words, previous}) {
    const fail = message => { throw new Error(message); };
    const fields = (v, keys, where) => {
      if (!obj(v)) fail(where + ' must be an object');
      for (const k of keys.split(' ')) if (!text(v[k])) fail(where + ' needs text for ' + k);
    };
    const unique = (set, id, kind) => {
      if (!text(id) || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(id) || set.has(id))
        fail('Invalid or duplicate ' + kind + ' ID');
      set.add(id);
    };
    const list = (v, where) => {
      if (!Array.isArray(v) || !v.length) fail('Missing ' + where);
      return v;
    };
    const refs = (ids, where) => {
      const found = new Set();
      for (const id of list(ids, where + ' references')) {
        if (!words.has(id)) fail(where + ' references an unknown user phrase');
        unique(found, id, 'phrase in ' + where);
      }
      return found;
    };
    try {
      fields(review, 'session scope lang title version intro coverage start verdict', 'Review');
      for (const group of ['plots','guide','trials']) {
        const v = review[group];
        if (!obj(v) || !Object.keys(v).length || !Object.entries(v).every(([k,s]) =>
          text(k) && text(s) && (group !== 'plots' || ['A','B','C','Q'].includes(k))))
          fail('Invalid ' + group);
      }
      const turns = refs(review.turns, 'Review');
      for (const ref of words.keys()) if (!turns.has(ref)) fail('Unindexed source ' + ref);
      const skipped = review.dispositions === undefined ? {} : review.dispositions;
      if (!obj(skipped)) fail('Invalid dispositions');
      const accounted = new Set();
      for (const [key, why] of Object.entries(skipped)) {
        if (!turns.has(key) || !text(why)) fail('Dispositions need indexed references and reasons');
        accounted.add(key);
      }
      const batches = new Set(['pending']), itemIds = new Set(), rows = new Map();
      for (const batch of list(review.batches, 'batches')) {
        fields(batch, 'id name goal note', 'Batch');
        unique(batches, batch.id, 'batch');
        if (batch.owner !== undefined && !text(batch.owner)) fail('Invalid batch owner');
        for (const row of list(batch.items, 'items for ' + batch.id)) {
          fields(row, 'id ask plot via', 'Item');
          const {id,plot,scores,basis} = row;
          unique(itemIds, id, 'item');
          if (!Object.hasOwn(review.plots, plot)) fail('Unknown plot for ' + id);
          for (const ref of refs(row.refs, id)) {
            if (Object.hasOwn(skipped, ref)) fail('Excluded reference ' + ref + ' on ' + id);
            if (!words.get(ref).text) fail(ref + ' is wrapper metadata and requires a disposition');
            accounted.add(ref);
          }
          const state = stateOf(row);
          if (state === 'active') {
            fields(row, 'priority next', id);
            if (!['P0','P1','P2'].includes(row.priority)) fail('Invalid priority on ' + id);
          } else if (state === 'withdrawn' || state === 'superseded') fields(row, 'reason', id);
          else fail('Invalid state on ' + id);
          if (!Array.isArray(scores) || scores.length !== 3 || !axes.every(i =>
            scores[i] === null || scores[i] === 'na' ||
            (Number.isInteger(scores[i]) && scores[i] >= 0 && scores[i] <= 5)))
            fail(id + ' needs three grades 0..5, null or na');
          if (!Array.isArray(basis) || basis.length !== 3 || !axes.every(i => text(basis[i])))
            fail(id + ' needs three evidence notes');
          // The reviewer still judges the facts. Catch copied top grades
          // and bare labels that offer no axis-specific evidence or reason.
          const notes = basis.map(s => s.trim().replace(/\s+/gu,' ').toLowerCase());
          for (const i of axes) {
            if ((scores[i] === 5 || scores[i] === 'na') &&
                /^(?:[-—.]+|n\/?a|ok|done|pass|verified|excellent|unknown|unverified|not applicable|לא חל|לא נבדק|מצוין|אומת)$/u.test(notes[i]))
              fail('Explain grade ' + (i+1) + ' on ' + id);
            if (scores[i] === 5 && notes.some((s,k) => k !== i && s === notes[i]))
              fail('Top grades on ' + id + ' need independent evidence');
          }
          rows.set(id,row);
        }
      }
      for (const ref of turns) if (!accounted.has(ref)) fail('Unaccounted reference ' + ref);
      if (previous) {
        for (const key of ['session','scope']) if (review[key] !== previous[key]) fail('Different ' + key);
        const before = new Set(previous.turns);
        for (const ref of before) if (!turns.has(ref)) fail('Lost reference ' + ref);
        for (const batch of previous.batches) for (const old of batch.items) {
          const row = rows.get(old.id);
          if (!row) fail('Lost item ' + old.id);
          if (old.ask !== row.ask) fail('Changed request ' + old.id + '. Retain the original and add a correction.');
          const now = new Set(row.refs);
          if (!old.refs.every(k => now.has(k))) fail('Lost source links on ' + old.id);
          if (old.plot === 'A' && row.plot !== 'A') fail('Cannot demote an A request ' + old.id);
          if (stateOf(old) !== stateOf(row)) {
            if (stateOf(old) !== 'active') fail('Cannot reopen retired request ' + old.id);
            const cited = [...now, ...(row.reason.match(/P[1-9]\d*/g) || [])];
            if (!cited.some(k => turns.has(k) && !before.has(k) && !Object.hasOwn(skipped,k) && words.get(k).text))
              fail('Retiring ' + old.id + ' requires a new user reference in refs or reason');
          }
          for (const i of axes) if (row.scores[i] !== old.scores[i] && row.basis[i].trim() === old.basis[i].trim())
            fail('Changing grade ' + (i+1) + ' on ' + old.id + ' requires updated evidence');
        }
      }
      return [];
    } catch (err) { return [err.message]; }
  }

  // References are valid only after their phrase was spoken. Wayz accepts
  // single numbers, lists and inclusive ranges, e.g. [1,"3-7"].
  function links(v, book) {
    const out = [];
    for (const token of Array.isArray(v) ? v : [v]) {
      if (typeof token !== 'string' && !Number.isSafeInteger(token)) continue;
      for (const [,from,to] of String(token).matchAll(/(\d+)(?:\s*-\s*(\d+))?/g)) {
        const a = Number(from), b = Number(to || from);
        if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) continue;
        for (let i = a; i <= Math.min(b, a+2000); i++) if (book.words.has('P'+i)) out.push('P'+i);
      }
    }
    return out;
  }

  function work(book, e) {
    const {places, layers} = book, {o} = e, {op,id} = o;
    if (op === 'layer' || op === 'layer_move') {
      const row = op === 'layer' ? {...o, refs:links(o.refs, book)} : layers.get(o.key);
      if (row) {
        for (const target of [row.id, id]) if (places.has(target)) places.get(target).yes = false;
        row.id = id;
        layers.set(o.key,row);
      }
      return;
    }
    if (!text(id)) return;
    if (op === 'drop') { places.delete(id); return; }
    if (op === 'place' && !places.has(id))
      places.set(id, {id,title:id,status:'place',by:'',text:'',said:[],meant:[]});
    const p = places.get(id);
    if (!p) return;
    if (op === 'place' || op === 'change') {
      if (text(o.title)) p.title = o.title;
      if (typeof o.who === 'string') p.by = o.who;
      for (const k of ['said','meant']) if (o[k] != null) p[k] = links(o[k],book);
      if (o.oneway != null) p.oneway = !!o.oneway;
      if (o.no) p.no = o.no;
    } else if (['drive','step','block','wait','back','arrive','upgrade'].includes(op)) {
      if (op !== 'upgrade') p.status = op;
      p.by = o.who || e.by || p.by;
      p.text = o.text || '';
    } else if (e.by === 'you' && op === 'no') {
      p.no = o.text || 'No';
      p.yes = false;
    } else if (e.by === 'you' && op === 'yes') {
      p.no = '';
      p.yes = true;
    }
    if (o.yes === 0) p.yes = false;
  }

  function bySource({places, layers}) {
    const index = new Map(), effective = new Map();
    for (const layer of layers.values()) {
      const p = places.get(layer.id);
      if (!p) continue;
      (p.layers ||= []).push(layer);
      if (!layer.slot) continue;
      const key = p.id + '/' + layer.slot;
      const prev = effective.get(key);
      if (prev && (layer.corrects || ['language','format','color','time'].includes(layer.slot))) prev.old = true;
      effective.set(key,layer);
    }
    for (const p of places.values()) {
      const locked = p.status !== 'arrive' && (p.no ? 'no' : p.oneway && !p.yes ? 'gate' : '');
      const tactic = {id:p.id,title:p.title,status:locked || p.status,by:p.by,text:locked ? p.no || '' : p.text};
      const detail = (p.layers || []).filter(l => !l.old).flatMap(l => l.refs);
      for (const ref of new Set([...p.said, ...p.meant, ...detail])) {
        if (!index.has(ref)) index.set(ref, []);
        index.get(ref).push(tactic);
      }
    }
    return index;
  }

  function replay(events, {utf16 = false} = {}) {
    const book = {words:new Map(), turns:0, places:new Map(), layers:new Map(), previous:null, reviewEvent:null, issues:[]};
    // Live can sort backfilled events by observation time. Journal order is
    // the authority for phrase numbering and validation at each checkpoint.
    const ordered = events.some((e,i) => i && e?.n < events[i-1]?.n)
      ? events.slice().sort((a,b) => a?.n - b?.n) : events;
    for (const e of ordered) {
      if (!obj(e?.o)) continue;
      if (user(e)) indexWords(book,e,utf16);
      else if (e.kind === 'rainbow' && e.o.op === 'rainbow') {
        const errors = check(e.o.review,book);
        if (errors.length) book.issues.push({n:e.n, message:errors[0]});
        else {
          book.previous = e.o.review;
          book.reviewEvent = e.n;
        }
      } else work(book,e);
    }
    return book;
  }

  function validate(review, events, options) {
    const book = replay(events,options);
    return [...book.issues.map(issue => issue.message), ...check(review,book)];
  }

  function project(events, options = {}) {
    const book = replay(events, options), {words, turns, previous:review, reviewEvent, issues} = book;
    const linked = bySource(book);
    const he = /^he\b/i.test(options.lang || review?.lang || '');
    const t = (english, hebrew) => he ? hebrew : english;
    const unverified = t('Awaiting review','טרם נבדק');
    const classify = t('Review the new user request and link its phrases to outcomes.', 'לבדוק את הבקשה החדשה ולקשר את דברי המשתמש למטרות.');
    const handled = new Set(review?.turns || []), pending = [], drafts = new Map();
    for (const {ref, turn, text} of words.values()) if (!handled.has(ref)) {
      pending.push(ref);
      if (!text) continue;
      if (!drafts.has(turn)) drafts.set(turn, []);
      drafts.get(turn).push(ref);
    }
    const coverage = {total:words.size, reviewed:handled.size, turns, pending,
      excluded:Object.keys(review?.dispositions || {}).length};
    const open = [], uncertain = [];
    let activeA = 0;
    function item(row) {
      const state = stateOf(row), active = state === 'active';
      const sources = row.refs.map(ref => words.get(ref));
      const tactics = [...new Set(row.refs.flatMap(ref => linked.get(ref) || []))];
      const scores = row.scores.slice();
      const missing = axes.filter(i => scores[i] !== 5 && scores[i] !== 'na');
      if (scores.every(s => s === 'na')) missing.push(...axes);
      const ready = active && row.plot !== 'Q' && !missing.length;
      const result = {id:row.id,ask:row.ask,plot:row.plot,refs:row.refs.slice(),via:row.via,
        scores,basis:row.basis.slice(),priority:row.priority || '',next:row.next || '',
        state,tactics,sources,ready,missing};
      if (row.reason) result.reason = row.reason;
      if (active && row.plot === 'A') {
        activeA++;
        if (!ready) open.push(result);
      }
      if (active && row.plot === 'Q') uncertain.push(result);
      return result;
    }
    const batches = (review?.batches || []).map(b => ({id:b.id,name:b.name,goal:b.goal,
      note:b.note,owner:b.owner || '',items:b.items.map(item)}));
    if (drafts.size) {
      const items = [...drafts].map(([turn,refs]) => item({
        id:'pending:'+refs[0], ask:t('User message ','הודעת משתמש ') + turn,
        plot:'Q', refs, via:unverified, scores:[null,null,null], basis:axes.map(() => unverified),
        priority:'P0',next:classify
      }));
      batches.push({id:'pending', name:t('New requests','בקשות חדשות'), goal:classify,
        note:t('No grades until reviewed.','אין ציונים לפני בדיקה.'), owner:'',items});
    }
    const ready = !!activeA && !issues.length && !open.length && !pending.length && !uncertain.length;
    const next = pending.length ? uncertain.find(r => r.id.startsWith('pending:'))
      : uncertain[0] || open.sort((a,b) => a.priority.localeCompare(b.priority))[0];
    let action = next?.next || (ready ? t('All applicable A checks are verified.','כל הבדיקות הרלוונטיות ב־A אומתו.')
      : t('Identify the central outcome from the user’s words.', 'לזהות את המטרה העיקרית מתוך דברי המשתמש.'));
    if (pending.length) action = classify;
    if (issues.length) action = t('Check source and review integrity.', 'לבדוק את שלמות המקורות והסקירה.');
    const guide = {ready,action,itemId:next?.id || null,missing:next?.missing || [],
      open:open.length,uncertain:uncertain.length,activeA};
    // No redaction heuristic can prove that a title or cross-linked tactic
    // is public. For shared use expose only aggregate central readiness.
    if (options.shared) return {guide:{ready,open:open.length,activeA}};
    const exclusions=Object.entries(review?.dispositions || {}).map(([ref,reason]) =>
      ({ref, turn:words.get(ref)?.turn, reason}));
    return {batches, coverage, exclusions, guide, version:review?.version || '', reviewEvent, issues};
  }
  return Object.freeze({project,validate,fromChat});
});
