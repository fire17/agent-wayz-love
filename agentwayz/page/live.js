/* A map that is being driven right now. It follows the real clock, and what it shows comes from the map's own file and from the agents' own sessions.
   Going back in time shows how it came to be; letting go returns to now. */
'use strict';

const HALT = 3.2;                                                    // seconds that everybody stands still when a new message lands on the road

const said = text => String(text || '').replace(/\s+--as \S+$/, '');
const activityClock = t => { const s = Math.max(0, Math.floor(Date.now()/1000 - t)); return s < 60 ? s + 's' : Math.floor(s/60) + 'm ' + s%60 + 's'; };
const activityPast = label => ({
  'Running tests':'Ran tests', 'Running a command':'Ran command', 'Updating Wayz':'Updated Wayz',
  'Checking changes':'Checked changes', 'Searching files':'Searched files', 'Reading files':'Read files',
  'Editing files':'Edited files', 'Viewing an image':'Viewed image', 'Exploring files':'Explored files',
  'Using the browser':'Used browser', 'Using a tool':'Used tool', 'Searching the web':'Searched web',
  'Waiting for a result':'Waited', 'Updating the plan':'Updated plan', 'Checking a command':'Checked command'
})[label] || label;

class Live extends Story {
  constructor(id) {
    super({ name: 'live', messages: [] }, { live: true });
    Object.assign(this, { id, board: true, live: false, events: [], crew: [], trips: new Map(), states: new Map(), wakes: new Map(), calm: new Map(), last: 0, t0: 0, chapters: [], halts: [], notes: [], asks: new Map(), gears: new Map(), minds: new Map(), helped: [], end: 1, mapped: 0, ops: [], messages: [], phrases: [] });
    this.birthsOf = new Map();
  }

  /* new events from the file; true when there are new words */
  take(events) {
    let words = false, backfill = false;
    // Imported commits may predate the map's first event. Start the replay
    // at the earliest evidence, keeping event numbers and message order.
    if (!this.last && events.length) {
      this.t0=events.reduce((t,e)=>e.restored ? Math.min(t,e.t) : t,events[0].t);
    }
    for (const e of events) {
      if (e.n <= this.last) continue;
      if (e.restored || e.continuation) this.connected = true;
      if ((e.restored || e.continuation) && e.t < this.events.at(-1)?.t) backfill = true;
      this.last = e.n; this.t0 ||= e.t; this.events.push(e);
      if(e.o.op==='rainbow')continue;
      const t = e.t - this.t0, o = e.o;
      if(o.op==='layer'||o.op==='layer_move'){
        for(const id of [o.id,o.from_id])if(id)this.sign(id,{t,op:'void',by:e.by});
      }
      if (e.kind === 'landmark' && e.asset) (this.assets ||= []).push(e);
      // Python counts code points. JavaScript slices UTF-16 code units.
      if (o.op === 'said' && /[\uD800-\uDBFF]/.test(o.text)) {
        const offsets = [0]; for (const ch of o.text) offsets.push(offsets.at(-1) + ch.length);
        o.phrases = o.phrases.map(p => ({ ...p, a: offsets[p.a], b: offsets[p.b] }));
      }
      if (o.yes === 0 && o.op !== 'yes') this.sign(o.id, { t, op: 'void', by: e.by });                 // the yes was for what stood there before
      if (o.op === 'said' && o.part?.[0] > 1 && this.messages.length) {          // a long message, written in parts (oldtalk.py): one message again
        const m = this.messages.at(-1), k = m.text.length + (o.gap || '').length, moved = o.phrases.map(p => ({ ...p, a: p.a + k, b: p.b + k }));
        m.text += (o.gap || '') + o.text; m.phrases = [...m.phrases, ...moved]; for (const p of moved) this.phrases.push({ n: p.n, a: p.a, b: p.b, msg: m.i }); words = true;
      } else if (o.op === 'said') {
        const i = this.messages.length, his = e.by === 'you' && !o.direct;       // his own words; what an agent passes on is told as that, and stops nobody
        this.messages.push({ i, text: o.text, s: t, typed: t + 1.1, from: t + 1.1, to: t + 1.1, phrases: o.phrases, by: his ? 'you' : o.who === 'you' ? `${o.direct || e.by} says you said` : o.who || e.by, direct: o.direct || '', speed: 1 });
        for (const p of o.phrases) this.phrases.push({ n: p.n, a: p.a, b: p.b, msg: i });
        if (i && his) this.halts.push(t);
        words = true;
      } else if (['drive', 'step', 'wait', 'arrive', 'block', 'back'].includes(o.op)) {
        const who = e.commit ? '' : o.who || e.by, trip = this.trips.get(o.id) || this.trips.set(o.id, []).get(o.id); trip.push({ t, op: o.op, text: said(o.text), who, n: e.n, commit:e.commit }); this.join(who);
        this.notes.push({ t, who, op: o.op, id: o.id, text: said(o.text) });
      } else if (o.op === 'crew') { this.join(o.name); (this.about ||= {})[o.name] = { ...(this.about?.[o.name] || {}), ...o }; }
      else if (o.op === 'state') (this.states.get(o.name) || this.states.set(o.name, []).get(o.name)).push({ t, is: o.is, text: o.text || '', on: o.on || [] });
      else if (o.op === 'wake') { (this.wakes.get(o.name) || this.wakes.set(o.name, []).get(o.name)).push(t); this.notes.push({ t, who: o.name, op: 'wake', text: e.by === 'you' ? 'You woke it: there is still way to go.' : ['watch', 'watchman'].includes(e.by) ? 'Woken by the watchman: there is still way to go.' : `Woken by ${e.by}: there is still way to go.` }); if (['watch', 'watchman'].includes(e.by)) this.helped.push({ t, guide: 'watchman', name: o.name, text: 'There is still way to go.' }); }
      else if (o.op === 'told') { const guide = o.guide || e.by; this.helped.push({ t, guide, name: o.name, text: o.text || '' }); this.notes.push({ t, who: o.name, op: 'told', guide, text: o.text || '' }); }
      else if (o.op === 'gear') { (this.gears.get(o.name) || this.gears.set(o.name, []).get(o.name)).push({ t, gear: o.gear }); this.notes.push({ t, who: o.name, op: 'gear', text: `You chose its gear: ${(GEARS_LOOK[o.gear]?.name || o.gear).toLowerCase()}.` }); }
      else if (['ask', 'answer', 'yes', 'no', 'upgrade'].includes(o.op)) { this.sign(o.id, { ...o, t, by: e.by }); this.notes.push({ t, who: e.by === 'you' ? '' : e.by, op: o.op, id: o.id, text: (o.op === 'upgrade' ? 'Better now: ' : o.op === 'ask' ? 'Asked: ' : '') + (o.text || '') }); }
      else if (o.op === 'calm') this.calm.set(o.name, !!o.on);
      else if (o.op === 'note') this.notes.push({ t, who: e.by, op: 'note', kind: e.kind, target: o.id, text: e.kind ? o.text.slice(0, 180) : o.text });
      else {
        if (o.op === 'map' && o.replay) this.ended = Math.max(1, o.replay.to - this.t0);     // a past conversation (oldtalk.py): its clock stops where it ended
        const drawn = { ...o }; for (const k of ['said', 'meant', 'at']) if (o[k] != null) drawn[k] = numbers(o[k]).filter(n => n > 0 && n <= this.phrases.length);      // what nobody had said yet is not meant, and later words do not become it
        this.ops.push({ t, o: drawn, n: e.n, by: e.by, msg: Math.max(0, this.messages.length - 1) });
        if (o.op === 'drop') { this.sign(o.id, { t, op: 'drop' }); this.trips.get(o.id)?.push({ t, op: 'drop', text: '', who: '' }); }
        if (o.no && ['place', 'change'].includes(o.op)) this.sign(o.id, { t, op: 'no', text: o.no, by: 'you' });
        if ((o.op === 'place' || o.op === 'area' || o.op === 'way') && !this.birthsOf.has(o.id)) this.birthsOf.set(o.id, t);
      }
    }
    // The log cursor is append-only. Imported work can predate a later
    // status check. Replay by observation time while retaining event IDs.
    if (backfill) {
      const order = (a,b) => a.t-b.t;
      for (const rows of [this.events, this.ops, this.notes, this.assets || [], ...this.trips.values(), ...this.asks.values()]) rows.sort(order);
      this.graphs.clear();
    }
    // The home and pause views can skip map painting. Deliver the source
    // at the end of this batch, without waiting for an animation frame.
    if(globalThis.wayzRainbow&&typeof app!=='undefined'&&app.story===this)
      globalThis.wayzRainbow.receive(this);
    return words;
  }
  join(name) { if (name && !this.crew.includes(name)) this.crew.push(name); }
  tier(name) { return Math.max(0, this.crew.indexOf(name)) % 3; }
  /* each agent has a colour of its own: its sash, its flags, the edge of what it says */
  own(name) { return Math.max(0, this.crew.indexOf(name)) % 6; }
  gearOf(name, t) { return this.gears.get(name)?.findLast(g => g.t <= t)?.gear || 'high'; }
  now() { return this.ended ?? Date.now() / 1000 - this.t0; }

  /* what stands at a place beside the road: an open question or its answer, the yes or no of the person, and how often it was made better */
  sign(id, row) { (this.asks.get(id) || this.asks.set(id, []).get(id)).push(row); }
  signs(id, t) {
    const none = { question: null, answered: null, yes: 0, no: '', upgrades: 0, upgraded: null }, out = { ...none };
    for (const s of this.asks.get(id) || []) {
      if (s.t > t) break;
      if (s.op === 'drop') Object.assign(out, none); else if (s.op === 'ask') { out.question = s; out.answered = null; } else if (s.op === 'answer') { out.answered = { ...s, question: out.question }; out.question = null; }
      else if (s.op === 'yes') { out.yes = s.t || .01; out.no = ''; } else if (s.op === 'no') { out.no = s.text || 'no'; out.yes = 0; } else if (s.op === 'void') out.yes = 0; else { out.upgrades++; out.upgraded = s; }
    }
    return out;
  }
  /* The person said no to it: nobody drives there, and the road leads past it. `over`: nobody waits for it any more. As board.py judges it */
  refused(id, t) { return !!this.signs(id, t).no && !this.arrived(id, t); }
  arrived(id, t) { return this.latest(id, t)?.op === 'arrive'; }
  latest(id, t) { const s = this.trips.get(id)?.findLast(s => s.t <= t); return s?.op === 'drop' ? undefined : s; }
  over(id, t) { return this.arrived(id, t) || this.refused(id, t); }
  /* who drives there: whoever was named or drove last */
  driver(id, t) { const at = this.latest(id, t), mine = this.ops.filter(o => o.t <= t && o.o.id === id), op = mine.slice(mine.findLastIndex(o => o.o.op === 'drop') + 1).findLast(o => o.o.who != null && ['place', 'change'].includes(o.o.op)); return (at && (!op || at.n > op.n) ? at.who : op?.o.who) || ''; }
  /* what a step says to him before he decides, sent along with the decision: it counts only if the same stands there still (board.READ) */
  read(id, t) {
    const p=this.graph(t).places.get(id),details=p.layers?.filter(r=>r.active).map(r=>r.text).join(' · ');
    return { ...Object.fromEntries(['title','do','done','oneway_why'].map(k=>[k,String(p[k]||'').trim()])),who:this.driver(id,t),...(details?{details}:{}) };
  }
  born(id) { return this.birthsOf.get(id) ?? Infinity; }
  settled(t) { return this.graph(t); }
  chapter() { return this.chapters[0]; }

  halted(t) { const h = this.halts.findLast(h => t >= h && t < h + HALT); return h === undefined ? 0 : 1 - (t - h) / HALT; }

  /* how one of the crew is at a moment, and since when; nothing is known before its session was first looked at */
  mood(name, t) { return this.states.get(name)?.findLast(s => s.t <= t) || null; }
  /* when its session was last closed; only for a moment does not count */
  closed(name, t) { const l = this.states.get(name) || []; return l.findLast((s, i) => s.t <= t && s.is === 'gone' && Math.min(t, l[i + 1]?.t ?? t) - s.t >= 10)?.t ?? -1e9; }
  /* how long it stood still in between: asleep, waiting, or everybody stopped for a new message */
  stood(name, from, to) {
    let sum = 0; for (const h of this.halts) if (h > from) sum += clamp(to - h, 0, HALT);
    const list = this.states.get(name) || []; list.forEach((s, i) => { if (s.is === 'works') return; const a = Math.max(from, s.t), b = Math.min(to, list[i + 1]?.t ?? to); if (b > a) sum += b - a; }); return sum;
  }

  place(id, t) {
    const out = { state: 'mapped', drive: 0, dream: 0, tier: 0, tries: 1 }, trip = this.trips.get(id), size = this.graph(t).places.get(id)?.size || 2;
    if (this.imagine && t >= this.imagine.s) {
      const r = this.imagine.plan.times.get(id), k = (this.imagine.e - this.imagine.s) / (this.imagine.plan.total || 1);
      if (r) out.dream = clamp((t - this.imagine.s - r.s * k) / Math.max(.15, (r.e - r.s) * k)) * clamp((this.imagine.e + 2.5 - t) / .8);
    }
    if (!trip) return out;
    let from = null, share = null, at = null;
    for (const s of trip) {
      if (s.t > t) break;
      if (s.op === 'drop') { at = from = null; out.tier = 0; delete out.who; continue; }
      at = s; out.tier = this.tier(s.who); out.who = s.who;
      if ((s.op === 'drive' && at?.op !== 'wait') && from === null || (['step', 'wait'].includes(s.op) && from === null)) from = s.t;
      if (s.op === 'back') from = null;
    }
    if (!at || at.op === 'back') return at ? { ...out, state: 'mapped' } : out;
    /* how long is left nobody knows, so a driver slows down as it nears and never claims to have arrived */
    const run = (now, start) => .1 + .74 * (1 - Math.exp(-Math.max(0, now - start - this.stood(out.who, start, now)) / (WORK[size] * 45)));
    const begin = from ?? at.t;
    if (at.op === 'arrive') {
      const had = from === null ? 0 : run(at.t, begin), u = clamp((t - at.t) / 1.1);
      if (u < 1) return { ...out, state: 'driving', drive: mix(had, 1, ease(u)) };
      return { ...out, state: 'arrived', drive: 1, since: t - at.t - 1.1 };
    }
    if (at.op === 'block') return { ...out, state: 'blocked', drive: Math.min(.7, run(at.t, begin)) };
    return { ...out, state: 'driving', drive: run(at.op === 'wait' ? at.t : t, begin), waits: at.op === 'wait' };
  }

  /* where each of the crew is, and what it is doing */
  people(t, pulse) {
    return this.crew.map(name => {
      let place = '', since = 0, text = '', at = 0, waiting = false;
      for (const [id, trip] of this.trips) {
        const last = trip.findLast(s => s.t <= t); if (!last || last.who !== name) continue;
        if (['drive', 'step', 'wait'].includes(last.op) && last.t >= since) { place = id; since = last.t; text = last.text; at = last.t; waiting = last.op === 'wait'; }
      }
      const live = pulse?.[name], step = text;
      let fresh = false, label = '', source = '', work = null;
      const action = this.notes.findLast(n => n.who === name && n.t <= t);
      if ((!step || !pulse) && action?.kind && action.t > at) {
        text = action.text; at = action.t; fresh = true;
        if (action.target && this.graph(t).places.has(action.target) && !this.over(action.target, t)) place = action.target;
      }
      if (!text) { const n = this.notes.findLast(n => n.who === name && n.t <= t && n.text); if (n) { text = n.text; at = n.t; } }
      const m = this.mood(name, t);
      if (m && m.is !== 'works') { text = m.text || text; at = m.t; fresh = false; }
      else if (!waiting && pulse && this.ended == null && Math.abs(this.now() - t) < 5) {
        if (step) label = 'Current step';
        const now = Date.now() / 1000;
        if (live?.text && live.t <= now + 5 && now < (live.until ?? live.t + 120)) {
          source = live.source || 'activity';
          if (live.work && now - live.work.since < 120) work = live.work;
          if (step && (source === 'work' || work && source === 'action')) label = 'Current step';
          else if (step && source === 'action') label = 'Step · ' + live.text;
          else {
            text = live.text; at = live.t - this.t0;
            label = ({ caption: 'Codex · Live', status: 'Live status', task: 'Active task', title: 'Live tool', action: 'Recent activity' })[source] || 'Activity';
            if (source === 'caption' && now - live.t >= 60) label = 'Codex · ' + Math.floor((now - live.t) / 60) + 'm ago';
            if (source === 'desktop') label = 'Codex · On screen';
            if (source === 'codex') label = 'Codex CLI · Live';
            if (source === 'claude') label = 'Claude Code · Live';
            if (source === 'stream') label = 'Harness · Live';
          }
          fresh = true;
        }
      }
      return { name, place, text, at, fresh, source, label, work, tier: this.tier(name), own: this.own(name), on: m?.on || [], gear: this.gearOf(name, t), is: m?.is || (source || this.about?.[name]?.session ? 'works' : ''), rests: this.rests(name, t) };
    });
  }

  /* where one that is on no road sits down: at the last place it reached */
  rests(name, t) { let best = '', when = -1; for (const [id, trip] of this.trips) { const s = trip.findLast(s => s.t <= t); if (s?.op === 'arrive' && s.who === name && s.t > when) { best = id; when = s.t; } } return best; }

  /* everything about one agent, for its card */
  agent(name, t, pulse) {
    const g = this.graph(t), p = this.people(t, pulse).find(p => p.name === name), last = id => this.latest(id, t), mine = [...g.places.values()].filter(q => (this.driver(q.id, t) || q.who) === name), is = q => last(q.id)?.op;
    const no = q => this.refused(q.id, t), gate = q => q.oneway && !this.signs(q.id, t).yes, ready = q => q.needs.every(d => this.over(d, t)), on = mine.filter(q => ['drive', 'step', 'wait'].includes(is(q))), open_ = mine.filter(q => (!is(q) || is(q) === 'back') && !no(q));
    return { ...p, about: this.about?.[name]?.does || '', since: this.mood(name, t)?.t, on, next: open_.filter(q => ready(q) && !gate(q)), gates: open_.filter(q => ready(q) && gate(q)), held: open_.filter(q => !ready(q)), refused: mine.filter(no), got: mine.filter(q => is(q) === 'arrive'), asks: [...g.places.values()].filter(q => { const s = this.signs(q.id, t).question; return s && (s.by === name || q.who === name); }), stuck: mine.filter(q => is(q) === 'block'), calm: !!this.calm.get(name),
      wakes: (this.wakes.get(name) || []).length, notes: this.notes.filter(n => n.who === name && n.t <= t && n.text).slice(-7).reverse() };
  }

  meters(t) {
    const g = this.graph(t), cover = this.cover(t); let reached = 0, driving = 0, waiting = 0, blocked = 0, refused = 0;
    for (const id of g.places.keys()) { const s = this.place(id, t).state; if (s === 'arrived') reached++; if (s === 'driving') { if (this.latest(id,t)?.op==='wait') waiting++; else driving++; } if (s === 'blocked') blocked++; if (this.refused(id, t)) refused++; }
    const here = this.phrases.filter(p => this.messages[p.msg].s <= t);
    return { phrases: here.length, covered: here.filter(p => cover.has(p.n)).length, places: g.places.size, reached, driving, waiting, blocked, refused };
  }

  dream(t) { const g = this.graph(t), plan = schedule(g, p => WORK[p.size]); this.imagine = { s: t + .1, e: t + Math.min(7, 2.5 + g.places.size * .2), plan }; }
}

/* ── the sign that lands on the road ────────────────────────────────────── */

function halt(S, c) {
  const left = S.story.halted(S.t); if (!left) return;
  const m = S.story.messages.findLast(m => m.s <= S.t), age = (1 - left) * HALT, drivers = S.places.filter(p => S.life(p.id).state === 'driving').map(p => { const a = S.at(p.id), d = S.at(mainRoad(S, p)) || a, k = S.life(p.id).drive; return { x: mix(d.x, a.x, k), y: mix(d.y, a.y, k) }; });
  const at = drivers.length ? { x: drivers.reduce((s, d) => s + d.x, 0) / drivers.length, y: Math.min(...drivers.map(d => d.y)) } : { x: S.cam.x, y: S.cam.y };
  const [x, y0] = S.cam.screen(at.x, at.y, S.view), drop = ease(age / .45), y = mix(y0 - 190, y0 - 96, drop), out = clamp((HALT - age) / .35), words = m.text.replace(/\s+/g, ' ');
  c.save(); c.globalAlpha = Math.min(drop, out);
  for (let i = 0; i < 3; i++) { const u = (age * .8 + i / 3) % 1; c.strokeStyle = `rgba(229,72,77,${.5 * (1 - u)})`; c.lineWidth = 4; c.beginPath(); c.arc(x, y0, 18 + u * 64, 0, 7); c.stroke(); }
  c.font = `600 15px ${FACE}`; const rows = lines(c, words, 280, 3), w = 320, h = 54 + rows.length * 20, left_ = clamp(x - w / 2, S.view.x + 8, S.w - w - 12), top = Math.max(118, y - h);
  c.fillStyle = '#e5484d'; box(c, left_, top, w, h, 14); c.fill(); c.beginPath(); c.moveTo(x - 11, top + h - 1); c.lineTo(x + 11, top + h - 1); c.lineTo(x, top + h + 14); c.fill();
  say(c, age < 1.7 ? 'You said something new' : 'Finding the new way', left_ + 18, top + 20, { size: 13.5, weight: 600, color: '#ffe1e1', align: 'left' });
  const rtl = RTL.test(words); rows.forEach((r, i) => say(c, r, rtl ? left_ + w - 18 : left_ + 18, top + 44 + i * 20, { size: 15, weight: 600, color: '#fff', align: rtl ? 'right' : 'left' }));
  c.restore();
}

/* What a driver is doing, over its head: a little to the side, or higher, where a name or another one would be covered. It stays where it was as long as that is no worse */
const leaning = new Map();
function bubble(S, c, x, y, text, tier, look, s, tall = 54, label = '', person = null) {
  const sheets=S.said_?[]:window.waypointLayers?.obstacle(S)||[];
  const work = person?.work, previous = work?.recent?.[0];
  const size = clamp((label ? 14 : 12.5) / S.cam.k, 11, label ? 42 : 25), pad = size * .8;
  const width = Math.max(size * 8, Math.min(size * (label ? 23 : 17), (S.view.w - 36) / S.cam.k - pad * 2));
  c.font = `600 ${size * .8}px ${FACE}`;
  const header = label ? c.measureText(label).width + size * 1.1 : 0;
  c.font = `500 ${size}px ${FACE}`;
  const rows = lines(c, text, width, label ? 3 : 2);
  for (let i = 0; i < rows.length; i++) {
    if (c.measureText(rows[i]).width <= width) continue;
    const chars = Array.from(rows[i]).slice(0, 120);
    while (chars.length && c.measureText(chars.join('') + '…').width > width) chars.pop();
    rows[i] = chars.join('') + '…';
  }
  const w = Math.max(work ? Math.min(width, size * 21) : 0, header, ...rows.map(r => c.measureText(r).width)) + pad * 2;
  const footer = work ? size * 1.9 : 0;
  const extra = label ? size * 1.3 : 0, h = rows.length * size * 1.25 + pad * 1.35 + extra + footer, low = y - h - (S.kind === 'genie' ? tall : 18) * s - size * .7, css = getComputedStyle(document.body), all = S.said_ ||= [...sheets,...(S.base === 'nest' ? [] : S.places.map(p => { const a = S.at(p.id), n = roomAt(S, p.id); return [a.x - n.rx, a.y - n.ry, a.x + n.rx, a.y + n.ry]; })), ...S.hits.map(([hx, hy, , r, b]) => b ? [hx - b.w, hy - b.h, hx + b.w, hy + b.h] : [hx - r * .7, hy - r * .7, hx + r * .7, hy + r * .7])], was = leaning.get(tier + text);
  const read = S.read_ ||= [...(S.base === 'nest' ? S.places.map(p => { const a = S.at(p.id), n = roomAt(S, p.id); return [a.x - n.rx, a.y - n.ry * .7, a.x + n.rx, a.y + n.ry * .7]; }) : names.done), ...names.keep], [vx, vy] = S.cam.world(S.view.x, S.view.y - 10, S.view), [wx, wy] = S.cam.world(S.view.x + S.view.w + 14, S.view.y + S.view.h + 14, S.view), on = (b, x0, y0, x1, y1) => Math.max(0, Math.min(x1, b[2]) - Math.max(x0, b[0])) * Math.max(0, Math.min(y1, b[3]) - Math.max(y0, b[1]));
  let best = [0, 0], least = Infinity; for (const up of [0, .7, 1.5, 2.4, 3.3]) for (const side of [0, -.36, .36, -.7, .7, -1.05, 1.05]) {      // of a name counts how much of the name is lost, of all else how much of the bubble lies on it
    const l = x - w / 2 + side * w, t = low - up * h, over = (x0, y0, x1, y1) => all.reduce((sum, b) => sum + on(b, x0, y0, x1, y1), 0), hit = (over(l, t, l + w, t + h) * 2 + over(x - size, t + h, x + size, low + h) * 2) / (w * h) + read.reduce((sum, b) => sum + (on(b, l, t, l + w, t + h) + on(b, x - size * .5, t + h, x + size * .5, low + h)) / ((b[2] - b[0]) * (b[3] - b[1])), 0) * 1.6 + (1 - on([vx, vy, wx, wy], l, t, l + w, t + h) / (w * h)) * 5 + up * .12 + side * side * .34 - (was && was[0] === up && was[1] === side ? .15 : 0); if (hit < least) { least = hit; best = [up, side]; }
  }
  if (window.wayzRainbow?.architecture?.coversSpeech(S, low - best[0] * h)) return;
  if (leaning.size > 200) leaning.clear(); leaning.set(tier + text, best); const top = low - best[0] * h, left = x - w / 2 + best[1] * w, mid = left + w / 2, foot = clamp(x, left + size, left + w - size); all.push([left, top, left + w, top + h]);
  c.fillStyle = css.getPropertyValue('--panel'); c.strokeStyle = look.tiers[tier][0]; c.lineWidth = size * .16; box(c, left, top, w, h, size * .7); c.fill(); c.stroke();
  const tail = size * clamp(.5 - best[0] * .13, .2, .5); c.beginPath(); c.moveTo(foot - tail, top + h); c.lineTo(foot + tail, top + h); c.lineTo(x, low + h + size * .7); c.fillStyle = look.tiers[tier][0]; c.fill();
  const ink = css.getPropertyValue('--ink');
  if (label) {
    const yLabel = top + pad * 1.22;
    c.fillStyle = look.tiers[tier][0]; c.beginPath(); c.arc(mid - header / 2 + size * .3, yLabel, size * .245, 0, 7); c.fill();
    c.save(); c.globalAlpha *= .76;
    say(c, label, mid + size * .5, yLabel, { size: size * .8, weight: 600, color: ink });
    c.restore();
  }
  rows.forEach((row, i) => say(c, row, mid, top + (h + extra - footer) / 2 + (i - (rows.length - 1) / 2) * size * 1.25, { size, weight: 500, color: ink }));
  if (person && label) S.hits.push([mid, top + h / 2, person.name, 0, {w:w/2, h:h/2, small:true, status:true}]);
  if (!work) return;
  const Y = top + h - footer * .51, L = left + pad, R = left + w - pad;
  const dot = work.count ? '#4187f6' : '#0fa47d';
  c.save(); c.globalAlpha *= .17; c.fillStyle = ink; c.fillRect(L, top + h - footer, R - L, size * .07); c.restore();
  c.save(); c.globalAlpha *= .18 + Math.sin(S.now * 4) * .08;
  c.fillStyle = dot; c.beginPath(); c.arc(L + size * .25, Y, size * .48, 0, 7); c.fill(); c.restore();
  c.fillStyle = dot; c.beginPath(); c.arc(L + size * .25, Y, size * .24, 0, 7); c.fill();
  const phase = (work.count > 1 ? work.count + ' tools active' : work.phase) + ' · ' + activityClock(work.since);
  const font = size * .83;
  c.font = `600 ${font}px ${FACE}`;
  const fit = Math.min(1, (R - L - 2.1 * size) / c.measureText(phase).width);
  const shown = say(c, phase, L + size * .95, Y, {size:font * fit, weight:600, color:ink, align:'left'});
  say(c, '›', R - size * .1, Y, {size:size * 1.22, weight:600, color:ink});
  if (previous) {
    const tail = (previous.failed ? '× ' : '✓ ') + activityPast(previous.label);
    c.font = `500 ${font}px ${FACE}`;
    if (c.measureText(tail).width + shown.width + 2.6 * size < R - L) {
      c.save(); c.globalAlpha *= .78;
      say(c, tail, R - size, Y, { size:font, color:previous.failed ? '#d54c47' : ink, align:'right' });
      c.restore();
    }
  }
}
