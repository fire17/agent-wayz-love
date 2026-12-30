/* A recorded request becomes a story with a clock: words, map, check, a drive in the head, the real drive, and next time.
   Everything is a function of time, so it can be scrubbed. The mapping is real (record_maps.py); the drive is made up, and the page says so. */
'use strict';

const TIERS = [
  { id: 'small', name: 'Small model', cost: 1 },
  { id: 'middle', name: 'Middle model', cost: 12 },
  { id: 'large', name: 'Large model', cost: 40 },
];
const tierOf = size => size >= 4 ? 2 : size >= 3 ? 1 : 0;
const WORK = { 1: 2, 2: 4, 3: 7, 4: 11, 5: 16 };                 // imagined minutes, by size

function numbers(v) {
  const out = [];
  for (const x of Array.isArray(v) ? v : v == null ? [] : [v]) {
    if (typeof x === 'number') out.push(x);
    else for (const m of String(x).matchAll(/(\d+)(?:-(\d+))?/g)) for (let i = +m[1]; i <= +(m[2] || m[1]); i++) out.push(i);
  }
  return out;
}

/* ── the graph after a number of operations ─────────────────────────────── */

function graphAt(ops, count) {
  const g = { title: '', goal: '', maps: [{ id: 'm1', title: '', goal: '' }], areas: new Map(), places: new Map(), ways: new Map(), asides: new Map() };
  for (let i = 0; i < count; i++) {
    const o = ops[i].o;
    if (o.op === 'map') { g.title = g.maps[0].title = o.title; g.goal = g.maps[0].goal = o.goal; }
    else if (o.op === 'newmap') g.maps.push({ id: o.id, title: o.title, goal: o.goal });
    else if (o.op === 'area') g.areas.set(o.id, { id: o.id, title: o.title, order: g.areas.get(o.id)?.order ?? g.areas.size });
    else if (o.op === 'place' || o.op === 'change') {
      if (g.areas.has(o.id) && !g.places.has(o.id)) { Object.assign(g.areas.get(o.id), { title: o.title || g.areas.get(o.id).title }); continue; }
      const old = g.places.get(o.id);
      if (!old && o.op === 'change') continue;
      const p = Object.assign({ id: o.id, title: o.id, do: '', done: '', kind: 'think', size: 2, after: [], said: [], meant: [], map: 'm1', in: '', order: g.places.size }, old);
      for (const k of ['title', 'do', 'done', 'kind', 'size', 'map', 'in', 'who', 'oneway', 'oneway_why', 'opens', 'draft']) if (o[k] != null) p[k] = o[k];
      for (const k of ['said', 'meant']) if (o[k] != null) p[k] = numbers(o[k]);
      if (o.after != null) p.after = [...new Set([].concat(o.after))].filter(d => d !== o.id);
      if (o.op === 'change' && o.after != null) p.follows = '';
      if (typeof o.follows === 'string') p.follows = o.follows;
      p.size = Math.min(5, Math.max(1, +p.size || 2));
      g.places.set(p.id, p);
    } else if (o.op === 'way') {
      if (!g.ways.has(o.for)) g.ways.set(o.for, []);
      g.ways.set(o.for, [...g.ways.get(o.for).filter(w => w.id !== o.id), { id: o.id, title: o.title, why: o.why }]);
    } else if (o.op === 'take') {                                         // the person took another road: it is the first one now
      const w = g.ways.get(o.id)?.find(w => w.id === o.way); if (w) g.ways.set(o.id, [w, ...g.ways.get(o.id).filter(x => x !== w)]);
    } else if (o.op === 'drop') { g.places.delete(o.id); g.ways.delete(o.id); }
    else if (o.op === 'aside') for (const n of numbers(o.at)) g.asides.set(n, o.why || 'asks for nothing');
  }
  g.layers=new Map();
  for(let i=0;i<count;i++){
    const {o,by,n,t}=ops[i];
    if(o.op==='layer')g.layers.set(o.key,{...o,by,n,t,active:true});
    else if(o.op==='layer_move'||o.op==='layer_ack'){
      const r=g.layers.get(o.key);
      if(!r)continue;
      if(o.op==='layer_move')Object.assign(r,{id:o.id,rework:o.rework,ack:'',moved:t,movedAt:n});
      else if(r.id===o.id)r.ack=by;
    }
  }
  const effective=new Map();
  for(const r of g.layers.values()){
    const p=g.places.get(r.id);
    if(!p)continue;
    (p.layers ||= []).push(r);
    if(!r.slot)continue;
    const k=r.id+'/'+r.slot,prev=effective.get(k);
    if(prev&&(r.corrects||['language','format','color','time'].includes(r.slot)))prev.active=false;
    effective.set(k,r);
  }
  for (const p of g.places.values()) p.needs = p.after.filter(d => g.places.has(d));
  for (const p of g.places.values()) p.roads = p.needs.filter(d => !p.needs.some(e => e !== d && reaches(g, d, e)));   // draw only the roads that say something new
  // Unassigned suggestions on an organized drive have reading order, but
  // cannot replace its destination or displace a district. Explicit links win.
  const grouped=new Set(),used=new Set();
  for(const p of g.places.values()){
    if(g.areas.has(p.in))grouped.add(p.map);
    for(const id of p.needs)used.add(id);
  }
  for(const p of g.places.values()){
    p.incoming=!!(grouped.has(p.map)&&p.draft&&!p.in&&!p.after.length&&!used.has(p.id));
  }
  // A sequence provides reading order without imposing a prerequisite.
  for (const p of g.places.values()) {
    const prior = g.places.get(p.follows);
    if (!p.incoming && !p.needs.length && prior && !prior.incoming && prior.order < p.order && !reaches(g,p.id,prior.id)) {
      p.roads = [prior.id]; p.sequence = true;
    }
  }
  const depth = new Map();
  const deep = (id, seen = new Set()) => {
    if (depth.has(id)) return depth.get(id);
    if (seen.has(id)) return 0;
    seen.add(id);
    const p = g.places.get(id);
    const v = 1 + Math.max(-1, ...(p.sequence ? p.roads : p.needs).map(d => deep(d, seen)));
    depth.set(id, v);
    return v;
  };
  for (const id of g.places.keys()) g.places.get(id).depth = deep(id);
  for (const m of g.maps) {                                              // the destination: the last place nobody waits for
    const mine = [...g.places.values()].filter(p => p.map === m.id);
    const ends = mine.filter(p => !p.incoming && !mine.some(q => q.needs.includes(p.id)));
    m.end = ends.sort((a, b) => b.depth - a.depth || b.order - a.order)[0]?.id;
  }
  return g;
}

function reaches(g, from, to, seen = new Set()) {                         // is `from` needed, somewhere down the line, by `to`?
  if (seen.has(to)) return false;
  seen.add(to);
  const p = g.places.get(to);
  return !!p && p.after.some(d => g.places.has(d) && (d === from || reaches(g, from, d, seen)));
}

/* ── driving in the head ────────────────────────────────────────────────── */

function schedule(g, minutes, { lanes = 0, from = () => 0 } = {}) {
  const left = new Set(g.places.keys()), out = new Map(), tail = new Map();
  const behind = id => {
    if (!tail.has(id)) { tail.set(id, 0); tail.set(id, minutes(g.places.get(id)) + Math.max(0, ...[...g.places.values()].filter(q => q.needs.includes(id)).map(q => behind(q.id)))); }
    return tail.get(id);
  };
  let now = 0, guard = 0;
  while (left.size && guard++ < 2000) {
    const busy = [...out.values()].filter(r => r.e > now + 1e-6).length;
    const free = [...left].filter(id => from(id) <= now + 1e-6 && g.places.get(id).needs.every(d => out.has(d) && out.get(d).e <= now + 1e-6)).sort((a, b) => behind(b) - behind(a));
    for (const id of free.slice(0, lanes ? Math.max(0, lanes - busy) : undefined)) { out.set(id, { s: now, e: now + minutes(g.places.get(id)) }); left.delete(id); }
    const next = [...[...out.values()].map(r => r.e), ...[...left].map(from)].filter(t => t > now + 1e-6);
    if (!next.length) break;
    now = Math.min(...next);
  }
  let at = [...out].sort((a, b) => b[1].e - a[1].e)[0]?.[0];
  const chain = new Set();
  while (at) { chain.add(at); at = g.places.get(at).needs.filter(d => out.has(d)).sort((a, b) => out.get(b).e - out.get(a).e)[0]; }
  const total = Math.max(0, ...[...out.values()].map(r => r.e));
  const wide = Math.max(0, ...[...out.values()].map(r => [...out.values()].filter(q => q.s <= r.s && q.e > r.s).length));
  return { times: out, total, chain, wide };
}

/* ── the story ──────────────────────────────────────────────────────────── */

class Story {
  constructor(rec, { live = false } = {}) {
    this.rec = rec; this.live = live;
    this.ops = []; this.chapters = []; this.messages = []; this.phrases = [];
    this.graphs = new Map();
    const during = rec.name === 'cart';                                    // the chat goes on while the agents are already driving
    let t = .4;
    const chapter = (name, from, to) => this.chapters.push({ name, s: from, e: to });

    rec.messages.forEach((m, i) => {
      if (i && during) return;
      t = this.message(m, i, t, chapter);
    });
    this.mapped = t;
    if (live) { this.end = t; return; }

    if (!during) { chapter('Check', t, t + 2); t += 2; }
    // in the head
    const head = schedule(this.graph(t), p => WORK[p.size]);
    const span = Math.min(6, 2.5 + this.graph(t).places.size * .16);
    this.imagine = { s: t, e: t + span, plan: head };
    chapter('Imagine', t, t + span + 1); t += span + 1;

    // for real (made up)
    const start = this.driveStart = t;
    const pace = this.pace = during ? .56 : rec.name === 'wayz' ? .3 : .42;            // seconds on screen for a minute of work
    const minutes = p => WORK[p.size];
    let late = start;
    if (during) {
      late = start + 2;
      rec.messages.slice(1).forEach((m, i) => { late = this.message(m, i + 1, late, null) + .9; });
    }
    const last = this.graph(1e9), born = new Map(), changed = new Map();
    for (const o of this.ops) if (o.o.op === 'place') born.set(o.o.id, o.t); else if (o.o.op === 'change' && (o.o.after || o.o.title)) changed.set(o.o.id, o.t);
    const from = id => Math.max(0, (Math.max(born.get(id) || 0, changed.get(id) || 0) - start) / pace + .5);
    const trouble = this.trouble = this.pickTrouble(last);
    const plan = schedule(last, p => minutes(p) + (p.id === trouble ? minutes(p) * .9 : 0), { lanes: 6, from });
    this.drives = new Map([...plan.times].map(([id, r]) => {
      const p = last.places.get(id), d = { s: start + r.s * pace, e: start + r.e * pace, tier: tierOf(p.size), tries: 1 };
      if (id === trouble) { d.fail = d.s + (d.e - d.s) * .5; d.tries = 2; }
      return [id, d];
    }));
    this.plan = plan;
    t = Math.max(start + plan.total * pace, late) + 1.6;
    chapter('Drive', start, t);
    this.first = this.bill(last, plan, p => tierOf(p.size));

    // the race that finds a cheaper driver, then the same map again
    this.race = { s: t + .3, e: t + 5.6, place: this.pickRace(last) };
    chapter('Find cheaper', t, t + 6); t += 6;
    const cheap = p => p.id === this.race.place ? 1 : Math.max(0, tierOf(p.size) - 1);
    const quick = p => WORK[p.size] * .62;
    const again = schedule(last, quick, { lanes: 6 });
    this.again = { s: t, plan: again, drives: new Map([...again.times].map(([id, r]) => [id, { s: t + .8 + r.s * pace * .8, e: t + .8 + r.e * pace * .8, tier: cheap(last.places.get(id)), tries: 1 }])) };
    this.second = this.bill(last, again, cheap);
    const over = t + .8 + again.total * pace * .8 + 2.5;
    chapter('Next time', t, over);
    this.end = over;
  }

  message(m, i, t, chapter) {
    const words = m.text.split(/\s+/).length;
    const quick = i && !chapter && !this.live, typed = this.live ? 0 : Math.min(3.2, (quick ? .5 : .9) + words * .035);
    const row = { i, text: m.text, s: t, typed: t + typed, phrases: m.phrases };
    this.messages.push(row);
    for (const p of m.phrases) this.phrases.push({ n: p.n, a: p.a, b: p.b, msg: i });
    if (chapter) chapter(i ? 'More words' : 'Words', t, t + typed);
    t += typed + (this.live ? 0 : .35);
    const real = m.ops.length ? m.ops[m.ops.length - 1][0] : 0;
    const speed = this.live ? 1 : Math.max(1, real / Math.min(quick ? 2.2 : 13, 2.6 + m.ops.length * .34));
    const first = !this.live && m.ops.length ? m.ops[0][0] - .4 : 0;
    row.from = t;
    for (const [at, o] of m.ops) this.ops.push({ t: t + Math.max(0, at - first) / speed, o, msg: i });
    const end = this.ops.length && m.ops.length ? this.ops[this.ops.length - 1].t + (this.live ? 0 : .7) : t;
    row.to = end; row.real = real; row.speed = speed;
    if (chapter) chapter(i ? 'Map again' : 'Map', t, end);
    return end;
  }

  pickTrouble(g) {                                                           // the detour is shown where the model really drew several ways
    const ways = [...g.ways.keys()].filter(id => g.places.has(id));
    if (ways.length) return ways[0];
    return [...g.places.values()].filter(p => p.size >= 2 && p.depth > 0).sort((a, b) => a.depth - b.depth)[0]?.id;
  }
  pickRace(g) { const list = [...g.places.values()].filter(p => p.map === 'm1' && p.id !== g.maps[0].end); return (list.find(p => p.size >= 4) || list.sort((a, b) => b.size - a.size)[0] || g.places.get(g.maps[0].end))?.id; }

  bill(g, plan, tier) {
    let cost = 0, work = 0;
    for (const p of g.places.values()) { cost += WORK[p.size] * TIERS[tier(p)].cost * .0011; work += WORK[p.size]; }
    return { minutes: plan.total, cost, work, wide: plan.wide };
  }

  count(t) { let n = 0; while (n < this.ops.length && this.ops[n].t <= t) n++; return n; }
  graph(t) {
    const n = this.count(t);
    if (!this.graphs.has(n)) this.graphs.set(n, graphAt(this.ops, n));
    return this.graphs.get(n);
  }
  /* the graph whose layout to use: while a message is being mapped, places already stand where they will stay */
  settled(t) {
    if (this.live) return this.graph(t);
    let msg = -1;
    for (const o of this.ops) if (o.t <= t) msg = o.msg;
    let n = 0;
    for (const o of this.ops) if (o.msg <= msg) n++;
    if (!this.graphs.has(n)) this.graphs.set(n, graphAt(this.ops, n));
    return this.graphs.get(n);
  }
  born(id) {
    this.births ||= new Map();
    if (!this.births.has(id)) { const o = this.ops.find(o => (o.o.op === 'place' || o.o.op === 'area') && o.o.id === id); if (o) this.births.set(id, o.t); }
    return this.births.get(id) ?? Infinity;
  }
  chapter(t) { let c = this.chapters[0]; for (const k of this.chapters) if (t >= k.s) c = k; return c; }

  /* where one place is in its life, at a moment */
  place(id, t) {
    const out = { state: 'mapped', drive: 0, dream: 0, tier: 0, tries: 1 };
    if (this.imagine) {
      const r = this.imagine.plan.times.get(id), k = (this.imagine.e - this.imagine.s) / (this.imagine.plan.total || 1);
      if (r && t >= this.imagine.s) out.dream = clamp((t - this.imagine.s - r.s * k) / Math.max(.15, (r.e - r.s) * k));
      if (t > this.driveStart) out.dream = Math.max(0, out.dream * (1 - (t - this.driveStart) / .8));
    }
    const second = this.again && t >= this.again.s, d = (second ? this.again.drives : this.drives)?.get(id);
    if (d && t >= (second ? this.again.s : this.driveStart)) {
      out.tier = d.tier; out.tries = d.tries;
      if (t >= d.e) { out.state = 'arrived'; out.drive = 1; out.since = t - d.e; }
      else if (t >= d.s) {
        out.state = 'driving';
        if (d.fail && t < d.fail) out.drive = .62 * clamp((t - d.s) / (d.fail - d.s) * 1.25);
        else if (d.fail) { const u = clamp((t - d.fail) / (d.e - d.fail)); out.second = true; out.drive = u < .22 ? .62 * (1 - u / .22) : (u - .22) / .78; out.back = u < .22; }
        else out.drive = clamp((t - d.s) / (d.e - d.s));
        if (d.fail && t >= d.fail - (d.fail - d.s) * .2 && t < d.fail) out.state = 'blocked';
      } else out.state = 'waiting';
    }
    return out;
  }

  /* every phrase of the request, and what became of it */
  cover(t) {
    const g = this.graph(t), out = new Map();
    for (const p of g.places.values()) {
      for (const n of p.meant) if (!out.has(n) || out.get(n).how !== 'said') out.set(n, { how: 'meant', places: [...(out.get(n)?.places || []), p.id] });
      for (const n of p.said) out.set(n, { how: 'said', places: [...(out.get(n)?.places || []), p.id] });
    }
    for(const r of g.layers.values())for(const n of r.refs)out.set(n,{how:'said',places:g.places.has(r.id)?[r.id]:[],layer:r.key});
    for (const n of g.asides.keys()) if (!out.has(n)) out.set(n, { how: 'aside', places: [] });
    return out;
  }

  meters(t) {
    const g = this.graph(t), cover = this.cover(t), here = this.phrases.filter(p => this.messages[p.msg].s <= t);
    let reached = 0, driving = 0;
    for (const id of g.places.keys()) { const s = this.place(id, t); if (s.state === 'arrived') reached++; if (s.state === 'driving' || s.state === 'blocked') driving++; }
    return { phrases: here.length, covered: here.filter(p => cover.has(p.n)).length, places: g.places.size, reached, driving };
  }
}

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = v => 1 - Math.pow(1 - clamp(v), 4);
const mix = (a, b, k) => a + (b - a) * k;
