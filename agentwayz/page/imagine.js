/* The drive in the head, on a live map: it begins where things stand at this moment, and it ends where it really would end. Nothing is started by it. */
const NEVER = 1e9, WALLS = { closed: 'the road is closed', refused: 'you said no', gate: 'it waits for your yes', yours: 'it is yours to do' };

function ahead(story, t) {
  const g = story.graph(t), walls = [], state = new Map([...g.places.keys()].map(id => [id, story.place(id, t)]));
  for (const p of g.places.values()) {
    const s = state.get(p.id); if (s.state === 'arrived') continue;
    const why = story.refused?.(p.id, t) ? 'refused' : s.state === 'blocked' ? 'closed' : p.oneway && !story.signs(p.id, t).yes ? 'gate' : p.who === 'you' ? 'yours' : '';
    if (why) walls.push({ id: p.id, title: p.title || p.id, why });
  }
  const shut = new Set(walls.map(w => w.id)), open = [...g.places.values()].filter(p => state.get(p.id).state !== 'arrived');
  const plan = schedule(g, p => { const s = state.get(p.id); return s.state === 'arrived' ? .001 : WORK[p.size] * Math.max(.1, 1 - (s.drive || 0)); }, { from: id => shut.has(id) ? NEVER : 0 });
  for (const [id, r] of plan.times) if (r.s >= NEVER) plan.times.delete(id);                              // the walls, and all that lies behind them
  plan.total = Math.max(0, ...[...plan.times.values()].map(r => r.e));
  const reach = open.filter(p => plan.times.has(p.id)); plan.wide = Math.max(0, ...reach.map(p => plan.times.get(p.id)).map(r => reach.filter(q => { const o = plan.times.get(q.id); return o.s <= r.s && o.e > r.s; }).length));
  // only the walls that the wave runs into: what lies behind another wall is not what holds it up
  const met = walls.filter(w => g.places.get(w.id).needs.every(d => !g.places.has(d) || plan.times.has(d)));
  return { plan, left: open.length, reach: reach.length, walls: met, nobody: reach.filter(p => !p.who && !state.get(p.id).who).length };
}

if (typeof Live === 'function') Live.prototype.dream = function (t) {
  const a = ahead(this, t); this.imagine = { ...a, s: t + .1, e: t + Math.min(7, 2.5 + a.reach * .2) };
};

/* two lines for the bar below */
function dreamSays(m) {
  const n = k => k === 1 ? '1 waypoint' : `${k} waypointz`; if (!m.walls) return ['The whole drive, in the head.', `Up to ${n(m.plan.wide)} could be driven side by side.`];
  if (!m.left) return ['Everything is reached.', 'There is nothing left to imagine.'];
  const all = m.reach === m.left, w = m.walls, first = w.slice(0, 2).map(x => `“${x.title}” (${WALLS[x.why]})`).join(' and ');
  return [all ? 'From here to the end, in the head.' : `From here on, in the head: ${m.reach} of ${n(m.left)}.`,
    [m.reach && `Up to ${m.plan.wide} side by side.`, w.length && `It would stop at ${first}${w.length > 2 ? `, and at ${w.length - 2} more` : ''}.`, m.nobody && `${m.nobody} ${m.nobody === 1 ? 'has' : 'have'} nobody yet.`].filter(Boolean).join(' ')];
}
