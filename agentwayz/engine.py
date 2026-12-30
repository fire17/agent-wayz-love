"""Bind the Love drive ABI once, failing loudly if the renderer changes."""
from functools import lru_cache
from pathlib import Path
import base64

HERE = Path(__file__).resolve().parent.parent / "love"

def studio(origin):
    return (HERE / "wayz.html").read_bytes().replace(b"__WAYZ_ORIGIN__", origin.encode())

def swap(text,start,end,body):
    i=text.index(start);j=text.index(end,i+len(start))
    return text[:i]+body+text[j:]
@lru_cache(maxsize=1)
def sources(PAGE):
    js=(HERE/'love.js').read_text(encoding="utf-8").replace('__MODULE__',base64.b64encode((HERE/'drive.wasm').read_bytes()).decode())
    js=js.replace(' return {log,routes', (HERE/'schedule.js').read_text(encoding="utf-8")+'\n return {log,schedule,routes')
    js+=';\n'+(HERE/'probe.js').read_text(encoding="utf-8")
    story=(PAGE/'story.js').read_text(encoding="utf-8")
    story=swap(story,'  for (const p of g.places.values()) p.needs =','  return g;','  LoveDrive.routes(g)\n')
    story=swap(story,'  count(t) {','  graph(t) {','  count(t) { return LoveDrive.seek(this.ops,t); }\n')
    story=swap(story,'function schedule(g, minutes,','/* ── the story', 'function schedule(g, minutes, opts){return LoveDrive.schedule(g,minutes,opts)}\n')
    live=(PAGE/'live.js').read_text(encoding="utf-8")
    live=swap(live,'  latest(id, t) {','  over(id, t)', '  latest(id, t) {return LoveDrive.latest(this.trips.get(id),t)}\n')
    live=swap(live,'  halted(t) {','  /* how one of the crew','  halted(t) {return LoveDrive.halted(this.halts,t)}\n\n')
    live=swap(live,'  place(id, t) {','  /* where each of the crew','  place(id, t) {return LoveDrive.place(this,id,t)}\n\n')
    world=(PAGE/'world.js').read_text(encoding="utf-8")
    start=world.index('class Camera {')
    world=world[:start]+(HERE/'camera.js').read_text(encoding="utf-8")+world[world.index('\n}',start)+2:]
    return {'/world.js':world.encode(),'/story.js':("'use strict';\n"+js+'\n'+story).encode(),'/live.js':live.encode()}
