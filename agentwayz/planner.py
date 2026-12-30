"""Words become a map. A model writes the map language line by line, and every line is on the map the moment it is written."""
from __future__ import annotations

import contextlib
import json
import os
import shutil
import subprocess
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

from . import board, phrases

RULES = """You turn what a person asked for into a road map, the way a navigation app would: one destination, areas, and the waypointz inside them.
The request is given as numbered phrases. Answer ONLY with JSON lines, one operation per line, no code fence. Operations:
{"op":"map","title":"2-4 words","goal":"the destination in one short sentence"}
{"op":"area","id":"a1","title":"1-3 words"}                      a part of the work; 3 to 7 of them, only if there are more than 6 waypointz
{"op":"place","id":"p1","in":"a1","title":"2-4 words","do":"the prompt for whoever does this one step, one or two sentences","after":["p0"],"said":[3,4],"meant":[5],"done":"how to tell it is done","kind":"find|think|write|build|act|check|join","size":1-5}
{"op":"way","id":"w1","for":"p1","title":"2-4 words","why":"short"}  only where the person set a destination but not the road, and there are really different roads: list 2-3 ways, the one you would take first
{"op":"aside","at":[1,2],"why":"greeting"}                       phrases that ask for nothing
{"op":"change","id":"p1", ...only the fields that change}         when a later message changes the map
{"op":"drop","id":"p1","why":"..."}
{"op":"newmap","id":"m2","title":"..","goal":"..","at":[9]}       when a later message has nothing to do with this map; then its places carry "map":"m2"
Rules:
- "said" = phrases that ask for this in so many words. "meant" = phrases that only imply it. Every phrase must end up in said, meant or aside. Use only the numbers that stand in [ ] before a phrase.
- A "change" of said or meant REPLACES the old list, and a dropped place takes its phrases with it: give the full new list, and move the phrases of a dropped place to another one.
- "after" holds ONLY what is truly needed first. Whatever can be done side by side must not wait. Refer only to places already written.
- When the same step is done for several separate things ("five articles", "each room"), make one place for each thing, side by side, up to 6.
- Write the areas first, then the places in the order they would be reached. The last place brings everything together and is the destination.
- Never change, move or drop a place that is driving or arrived, unless the person says so.
- Titles in the language of the request, short enough for a sign. No place that nobody asked for.
- A long request: at most 26 places in total.
- A place also gets "oneway":true,"oneway_why":"what could not be undone", but ONLY for a step that cannot be undone, that reaches other people (sending, publishing), or that costs money: an agent stops there until the person says yes. Leave both out everywhere else: whatever can be changed back is not one-way. Keep such a step a small place of its own, and let nothing wait for it that does not need it.
- A place with "no" was refused by the person. Leave it as it is, and never put the same step on the map again in other words, unless later words ask for it. What came after it goes on without it.
- Never make a place out of a question to the person ("ask which one first", "get approval"). Where there is a choice, plan the best way so that it can be changed later. What can be done side by side has no first."""

FROM_THE_MODEL = ("map", "newmap", "area", "place", "change", "drop", "way", "aside", "note")       # it draws. Asking, answering, saying yes and driving are for others


class Off(RuntimeError):
    """No model can be reached. The text says what to do."""


def settings() -> dict:
    try:
        return json.loads((board.HOME / "settings.json").read_text())
    except (OSError, ValueError):
        raise Off(f"no model is set up. Write {board.HOME / 'settings.json'} with base, key_file and model") from None


def stream(messages: list[dict], model: str | None = None, usage: dict | None = None, effort: str | None = None):
    """Operations, as the model writes them."""
    try:
        s = settings()
    except Off:
        s = {}
    if not s.get("base"):                                         # nobody set up a server for it: then Claude Code does it, which is here anyway
        yield from claude(messages, model or s.get("model"), usage, effort or s.get("effort", "low"))
        return
    key = Path(s["key_file"]).expanduser().read_text().strip()
    body = {"model": model or s.get("model", "claude-sonnet-5-6"), "messages": messages, "max_tokens": 16000, "stream": True, "reasoning_effort": effort or s.get("effort", "low")}
    if usage is not None:                                         # the tokens counted go into it, when the server tells them
        body["stream_options"] = {"include_usage": True}
    ask = urllib.request.Request(s["base"].rstrip("/") + "/v1/chat/completions", json.dumps(body).encode(), {"Authorization": "Bearer " + key, "Content-Type": "application/json"})
    buf = ""
    try:
        with urllib.request.urlopen(ask, timeout=300) as r:
            for line in r:
                if not line.startswith(b"data: ") or b"[DONE]" in line:
                    continue
                try:
                    chunk = json.loads(line[6:])
                    if usage is not None and chunk.get("usage"):
                        usage.update(chunk["usage"])
                    for c in chunk.get("choices") or []:
                        buf += (c.get("delta") or {}).get("content") or ""
                except (ValueError, TypeError, AttributeError):      # one line that arrived broken does not end the map
                    continue
                *whole, buf = buf.split("\n")
                yield from filter(None, map(_op, whole))
    except urllib.error.HTTPError as why:
        raise Off(f"the model refused ({why.code})") from None
    except OSError as why:
        raise Off(f"the model cannot be reached ({type(why).__name__})") from None
    if o := _op(buf):
        yield o


def program() -> str:
    """Claude Code on this Mac, also when the server was started with a short PATH."""
    known = (Path.home() / ".local/bin/claude", Path("/opt/homebrew/bin/claude"), Path("/usr/local/bin/claude"), Path.home() / ".bun/bin/claude")
    return os.environ.get("WAYZ_CLAUDE") or shutil.which("claude") or next((str(p) for p in known if os.access(p, os.X_OK)), "")


def claude(messages: list[dict], model: str | None, usage: dict | None, effort: str):
    """The same through Claude Code, as the person is signed in to it. It gets no tools, none of the person's hooks, skills or servers, and keeps no record: it only writes the lines."""
    from . import launch
    if not (exe := program()):
        raise Off(f"no model can be reached: Claude Code is not on this Mac, and {board.HOME / 'settings.json'} names no other (base, key_file, model)")
    system = "\n\n".join(m["content"] for m in messages if m["role"] == "system")
    ask = "\n\n".join(m["content"] if m["role"] == "user" else f"You answered:\n{m['content']}" for m in messages if m["role"] != "system")
    argv = [exe, "-p", "--safe-mode", "--model", model or "sonnet", "--effort", effort, "--tools", "", "--no-session-persistence", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--system-prompt", system]
    board.HOME.mkdir(parents=True, exist_ok=True)
    try:
        p = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf-8", cwd=board.HOME, env=launch.clean(os.environ))
    except OSError as why:
        raise Off(f"Claude Code could not be started ({why.strerror})") from None
    late = threading.Timer(300, p.kill)
    late.start()
    buf, end = "", None
    try:
        with contextlib.suppress(OSError):
            p.stdin.write(ask)
            p.stdin.close()
        for line in p.stdout:
            try:
                d = json.loads(line)
            except ValueError:
                continue
            if d.get("type") == "result":
                end = d
            elif d.get("type") == "stream_event" and (d.get("event") or {}).get("type") == "content_block_delta":
                *whole, buf = (buf + ((d["event"].get("delta") or {}).get("text") or "")).split("\n")
                yield from filter(None, map(_op, whole))
        if o := _op(buf):
            yield o
        if end is None or end.get("is_error"):
            raise Off("Claude Code gave no answer" + (f": {board.short(str(end.get('result') or ''), 160)}" if end else ". Is it signed in? Open claude once in a terminal"))
        if usage is not None and (u := end.get("usage")):
            usage.update(prompt_tokens=sum(u.get(k) or 0 for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")), completion_tokens=u.get("output_tokens") or 0)
    finally:                                                      # also when nobody wants the rest of it
        late.cancel()
        if p.poll() is None:
            p.kill()
        p.wait()


def _op(line: str) -> dict | None:
    line = line.strip()
    try:
        return json.loads(line) if line.startswith("{") else None
    except ValueError:
        return None


BLOCK = """Agent Wayz shows agents at work on a map. Beside each agent, small round coins show what it is doing or has running. Every kind of coin is a BLOCK, described by data alone.
The person asks for a new block. Answer with ONE JSON object on ONE line, nothing else.

If it can be recognised from the name of the tool an agent uses and the words in the short description of that action, make it:
{"id":"short-lowercase","name":"1-3 words","meaning":"one short sentence for the person","icon":"an SVG path","when":{"tools":["Bash"],"says":["test","pytest"]}}
- when.tools: exact tool names, or a prefix with * at the end. Empty = any tool. when.says: words of which one must begin a word in the description, lowercase, all the likely forms. Empty = any.
  Both given: both must fit. Agents write descriptions like "Run the tests and show what failed", "Commit and push the fix", "Take screenshots of the page".
- icon: one path for a 24 by 24 box, drawn as a line 2 wide with round ends, not filled. Between 4 and 20. Simple and unmistakable, at most 12 commands. Only the letters of SVG paths, numbers, spaces, dots, commas and minus.

If it needs something else (a new look, another behaviour, a source of data that is not an action of an agent), do not force it:
{"build":"one sentence: what has to be built"}"""


def block(text: str, known: list[dict], tools: list[str]) -> dict:
    ask = f"The person asks: {text}\n\nBlocks that exist: {', '.join(b['id'] + ' (' + b['name'] + ')' for b in known)}\nTools seen so far: {', '.join(sorted(tools)[:60])}"
    talk = [{"role": "system", "content": BLOCK}, {"role": "user", "content": ask}]
    from . import harness
    why = "the model gave no block"
    for _ in range(3):
        got = next(iter(stream(talk)), None)
        if got and got.get("build"):
            return {"build": board.short(got["build"], 300)}
        try:
            return {**harness.check(got), "asked": text}                      # the person's words, whole
        except board.Refused as e:
            why = str(e)
            talk += [{"role": "assistant", "content": json.dumps(got, ensure_ascii=False)}, {"role": "user", "content": f"Not usable: {why}. Once more, one line of JSON."}]
    raise board.Refused(why)


def listing(events: list[dict], after: int = 0) -> str:
    out = []
    for e in events:
        if e["o"]["op"] == "said":
            out += [f"[{p['n']}] {e['o']['text'][p['a']:p['b']]}" for p in e["o"]["phrases"] if p["n"] > after]
    return "\n".join(out)


def standing(b: board.Board) -> str:
    keep = ("id", "in", "map", "title", "after", "said", "meant", "who", "state", "size", "oneway", "oneway_why", "no")
    rows = [json.dumps({"op": "area", "id": k, "title": v}, ensure_ascii=False) for k, v in b.areas.items()]
    state = rows + [json.dumps({k: p[k] for k in keep if p.get(k)}, ensure_ascii=False) for p in b.places.values()]
    if b.layers:
        state.append("Clarifications are covered. Preserve the original place and its dependencies. Never make another place for a layer, change an approval, or decide a pending target.")
        state.extend(board.layers.lines(b))
    return "\n".join(state)


def drawn(o: dict) -> dict:
    """The model can close a road to all but the person; opening it again is not its business."""
    return o if o.get("oneway") is True else {k: v for k, v in o.items() if k not in ("oneway", "oneway_why")}


def plan(mid: str, by: str = "surveyor", extra: str = "") -> dict:
    """Map every phrase that nothing on the map answers yet. Goes round until none is left, three times at most."""
    t0, refused = time.time(), []
    for turn in range(3):
        events = board.read(mid)
        b = board.Board(events)
        open_ = b.missing()
        if not open_:
            break
        if not b.places:
            ask = f"The request:\n{listing(events)}"
        else:
            ask = f"The whole conversation so far:\n{listing(events)}\n\nThe map now:\n{standing(b)}\n\nThese phrases are not on the map yet: {open_}. Update the map: only the lines that change or are new. New ids must be new."
        if b.crew:
            names = "; ".join(f"{c['name']}: {c.get('does', '')}" for c in b.crew.values())
            ask += f'\n\nThe work is shared by: {names}. Give every place a "who" with exactly one of these names; what several of them should do becomes one place for each.'
        for o in stream([{"role": "system", "content": RULES}, {"role": "user", "content": ask + ("\n\n" + extra if extra and not turn else "")}]):
            if o.get("op") in FROM_THE_MODEL:
                if b.layers and o["op"] in ("place","change","drop"):
                    covered={n for r in b.layers.values() for n in r["refs"]}
                    refs=set(board.phrases.numbers(o.get("said"))+board.phrases.numbers(o.get("meant")))
                    if refs and refs<=covered or o["op"]=="drop" and board.layers.active(b,o.get("id")):
                        continue
                refused += board.put(mid, by, [drawn(o)], strict=False)[1]
    b = board.Board(board.read(mid))
    return {"places": len(b.places), "open": b.missing(), "seconds": round(time.time() - t0, 1), "refused": refused}
