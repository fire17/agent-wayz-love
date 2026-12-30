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
    LoveDrive.interaction.reset(this);
    let words = false, backfill = false;
    // Imported commits may predate the map's first event. Start the replay
    // at the earliest evidence, keeping event numbers and message order.
    if (!this.last && events.length) {
      this.t0=events.reduce((t,e)=>e.restored ? Math.min(t,e.t) : t,events[0].t);
    }
    for (const e of events) {
      const action=LoveDrive.interaction.record(this,e),kind=action&255;
      if(!kind)continue;
      if(action&256)this.connected=true;
      if(action&512)backfill=true;
      this.last = e.n; this.t0 ||= e.t; this.events.push(e);
      const t = e.t - this.t0, o = e.o;
      if(action&1024){
        for(const id of [o.id,o.from_id])if(id)this.sign(id,{t,op:'void',by:e.by});
      }
      if (action&4096) (this.assets ||= []).push(e);
      // Python counts code points. JavaScript slices UTF-16 code units.
      if (o.op === 'said' && /[\uD800-\uDBFF]/.test(o.text)) {
        const offsets = [0]; for (const ch of o.text) offsets.push(offsets.at(-1) + ch.length);
        o.phrases = o.phrases.map(p => ({ ...p, a: offsets[p.a], b: offsets[p.b] }));
      }
      if (action&2048) this.sign(o.id, { t, op: 'void', by: e.by });                 // the yes was for what stood there before
      if (kind===1) {          // a long message, written in parts (oldtalk.py): one message again
        const m = this.messages.at(-1), k = m.text.length + (o.gap || '').length, moved = o.phrases.map(p => ({ ...p, a: p.a + k, b: p.b + k }));
        m.text += (o.gap || '') + o.text; m.phrases = [...m.phrases, ...moved]; for (const p of moved) this.phrases.push({ n: p.n, a: p.a, b: p.b, msg: m.i }); words = true;
      } else if (kind===2) {
        const i = this.messages.length, his = !!(action&8192);       // his own words; what an agent passes on is told as that, and stops nobody
        this.messages.push({ i, text: o.text, s: t, typed: t + 1.1, from: t + 1.1, to: t + 1.1, phrases: o.phrases, by: his ? 'you' : o.who === 'you' ? `${o.direct || e.by} says you said` : o.who || e.by, direct: o.direct || '', speed: 1 });
        for (const p of o.phrases) this.phrases.push({ n: p.n, a: p.a, b: p.b, msg: i });
        if (action&16384) this.halts.push(t);
        words = true;
      } else if (kind===3) {
        const who = e.commit ? '' : o.who || e.by, trip = this.trips.get(o.id) || this.trips.set(o.id, []).get(o.id); trip.push({ t, op: o.op, text: said(o.text), who, n: e.n, commit:e.commit }); this.join(who);
        this.notes.push({ t, who, op: o.op, id: o.id, text: said(o.text) });
      } else if (kind===4) { this.join(o.name); (this.about ||= {})[o.name] = { ...(this.about?.[o.name] || {}), ...o }; }
      else if (kind===5) (this.states.get(o.name) || this.states.set(o.name, []).get(o.name)).push({ t, is: o.is, text: o.text || '', on: o.on || [] });
      else if (kind===6) { (this.wakes.get(o.name) || this.wakes.set(o.name, []).get(o.name)).push(t); this.notes.push({ t, who: o.name, op: 'wake', text: e.by === 'you' ? 'You woke it: there is still way to go.' : ['watch', 'watchman'].includes(e.by) ? 'Woken by the watchman: there is still way to go.' : `Woken by ${e.by}: there is still way to go.` }); if (['watch', 'watchman'].includes(e.by)) this.helped.push({ t, guide: 'watchman', name: o.name, text: 'There is still way to go.' }); }
      else if (kind===7) { const guide = o.guide || e.by; this.helped.push({ t, guide, name: o.name, text: o.text || '' }); this.notes.push({ t, who: o.name, op: 'told', guide, text: o.text || '' }); }
      else if (kind===8) { (this.gears.get(o.name) || this.gears.set(o.name, []).get(o.name)).push({ t, gear: o.gear }); this.notes.push({ t, who: o.name, op: 'gear', text: `You chose its gear: ${(GEARS_LOOK[o.gear]?.name || o.gear).toLowerCase()}.` }); }
      else if (kind===9) { this.sign(o.id, { ...o, t, by: e.by }); this.notes.push({ t, who: e.by === 'you' ? '' : e.by, op: o.op, id: o.id, text: (o.op === 'upgrade' ? 'Better now: ' : o.op === 'ask' ? 'Asked: ' : '') + (o.text || '') }); }
      else if (kind===10) this.calm.set(o.name, !!o.on);
      else if (kind===11) this.notes.push({ t, who: e.by, op: 'note', kind: e.kind, target: o.id, text: e.kind ? o.text.slice(0, 180) : o.text });
      else {
        if (action&524288) this.ended = Math.max(1, o.replay.to - this.t0);     // a past conversation (oldtalk.py): its clock stops where it ended
        const drawn = { ...o }; for (const k of ['said', 'meant', 'at']) if (o[k] != null) drawn[k] = numbers(o[k]).filter(n => n > 0 && n <= this.phrases.length);      // what nobody had said yet is not meant, and later words do not become it
        this.ops.push({ t, o: drawn, n: e.n, by: e.by, msg: Math.max(0, this.messages.length - 1) });
        if(action&163840)LoveDrive.interaction.assigned(this,this.ops.at(-1));
        if (action&32768) { this.sign(o.id, { t, op: 'drop' }); this.trips.get(o.id)?.push({ t, op: 'drop', text: '', who: '' }); }
        if (action&65536) this.sign(o.id, { t, op: 'no', text: o.no, by: 'you' });
        if ((action&262144) && !this.birthsOf.has(o.id)) this.birthsOf.set(o.id, t);
      }
    }
    // The log cursor is append-only. Imported work can predate a later
    // status check. Replay by observation time while retaining event IDs.
    if (backfill) {
      const order = (a,b) => a.t-b.t;
      for (const rows of [this.events, this.ops, this.notes, this.assets || [], ...this.trips.values(), ...this.asks.values()]) rows.sort(order);
      LoveDrive.interaction.reordered(this);
      this.graphs.clear();
    }
    window.Unity?.receive(this.last);
    return words;
  }
  join(name) { if (name && !this.crew.includes(name)) this.crew.push(name); }
  tier(name) { return Math.max(0, this.crew.indexOf(name)) % 3; }
  /* each agent has a colour of its own: its sash, its flags, the edge of what it says */
  own(name) { return Math.max(0, this.crew.indexOf(name)) % 6; }
  gearOf(name,t){return LoveDrive.interaction.gear(this,name,t)}
  now() { return this.ended ?? Date.now() / 1000 - this.t0; }

  /* what stands at a place beside the road: an open question or its answer, the yes or no of the person, and how often it was made better */
  sign(id, row) { (this.asks.get(id) || this.asks.set(id, []).get(id)).push(row); }
  signs(id,t){return LoveDrive.interaction.signs(this.asks.get(id),t)}
  /* The person said no to it: nobody drives there, and the road leads past it. `over`: nobody waits for it any more. As board.py judges it */
  refused(id, t) { return !!this.signs(id, t).no && !this.arrived(id, t); }
  arrived(id, t) { return this.latest(id, t)?.op === 'arrive'; }
  latest(id, t) {return LoveDrive.latest(this.trips.get(id),t)}
  over(id, t) { return this.arrived(id, t) || this.refused(id, t); }
  /* who drives there: whoever was named or drove last */
  driver(id,t){return LoveDrive.interaction.driver(this,id,t)}
  /* what a step says to him before he decides, sent along with the decision: it counts only if the same stands there still (board.READ) */
  read(id, t) {
    const p=this.graph(t).places.get(id),details=p.layers?.filter(r=>r.active).map(r=>r.text).join(' · ');
    return { ...Object.fromEntries(['title','do','done','oneway_why'].map(k=>[k,String(p[k]||'').trim()])),who:this.driver(id,t),...(details?{details}:{}) };
  }
  born(id) { return this.birthsOf.get(id) ?? Infinity; }
  settled(t) { return this.graph(t); }
  chapter() { return this.chapters[0]; }

  halted(t) {return LoveDrive.halted(this.halts,t)}

  /* how one of the crew is at a moment, and since when; nothing is known before its session was first looked at */
  mood(name,t){return LoveDrive.interaction.stateAt(this,name,t)}
  closed(name,t){return LoveDrive.interaction.stateAt(this,name,t,1)?.t??-1e9}
  stood(name,from,to){return LoveDrive.interaction.paused(this,name,from,to)}

  place(id, t) {return LoveDrive.place(this,id,t)}

  /* where each of the crew is, and what it is doing */
  people(t,pulse){return LoveDrive.interaction.people(this,t,pulse)}
  rests(name,t){return LoveDrive.interaction.rests(this,name,t)}
  agent(name,t,pulse){return LoveDrive.interaction.agent(this,name,t,pulse)}

  meters(t) {return LoveDrive.meters(this,t)}

  dream(t) { const g = this.graph(t), plan = schedule(g, p => WORK[p.size]); this.imagine = { s: t + .1, e: t + Math.min(7, 2.5 + g.places.size * .2), plan }; }
}

/* ── the sign that lands on the road ────────────────────────────────────── */

function halt(S, c) {
  const left = S.story.halted(S.t); if (!left) return;
  const m=S.story.messages.findLast(m=>m.s<=S.t),age=(1-left)*HALT,[x,y0]=LoveDrive.focusAlert(S)
  if(!m)return
  const words=m.text.replace(/\s+/g,' ')
  c.save();c.font=`600 15px ${FACE}`
  const rows=lines(c,words,Math.max(24,Math.min(280,S.w-S.view.x-60)),3)
  const frame=LoveDrive.frameAlert(age,x,y0,S.view.x,S.w,rows.length)
  if(!frame){c.restore();return}
  const [opacity,left_,top,w,h,pointer,phase]=frame
  c.globalAlpha=opacity
  for(let i=0;i<3;i++){
    c.strokeStyle=`rgba(229,72,77,${frame[8+i*2]})`;c.lineWidth=4
    c.beginPath();c.arc(x,y0,frame[7+i*2],0,7);c.stroke()
  }
  c.fillStyle='#e5484d';box(c,left_,top,w,h,14);c.fill()
  c.beginPath();c.moveTo(pointer-11,top+h-1);c.lineTo(pointer+11,top+h-1);c.lineTo(pointer,top+h+14);c.fill()
  say(c,phase?'Finding the new way':'You said something new',left_+18,top+20,{size:13.5,weight:600,color:'#ffe1e1',align:'left'})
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
  const read = S.read_ ||= [...(S.base === 'nest' ? S.places.map(p => { const a = S.at(p.id), n = roomAt(S, p.id); return [a.x - n.rx, a.y - n.ry * .7, a.x + n.rx, a.y + n.ry * .7]; }) : names.done), ...names.keep], [vx, vy] = S.cam.world(S.view.x, S.view.y - 10, S.view), [wx, wy] = S.cam.world(S.view.x + S.view.w + 14, S.view.y + S.view.h + 14, S.view);
  const best=LoveDrive.caption(all,read,vx,vy,wx,wy,x,low,w,h,size,was)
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
