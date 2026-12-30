"""Old talk becomes a map. A whole past conversation of Claude Code (a session record in ~/.claude/projects) is played again into a map, at the times it
really happened: the person's words exactly as they came, the places the planner draws from them one message after the other, and what the agent then really
did, step by step, on the road it served.

Only on this Mac. The words of the person are taken whole, never cut short and never changed; a message longer than a map line can hold is written as parts
that join back to it exactly (`gap` holds the spaces between two parts). Of the agent's actions only the kind and the short description are taken, the way
harness.py does: nothing it read, wrote or ran. A model is called only through planner.py.

    python3 -m agentwayz.oldtalk FILE.jsonl [--id ID] [--words N] [--dry]
    python3 -m agentwayz.oldtalk --check FILE.jsonl ID           every word there, in order?
    python3 -m agentwayz.oldtalk --list [N]                       recent conversations, with how many messages and actions
"""
from __future__ import annotations

import contextlib
import json
import re
import shutil
import sys
import tempfile
import time
from datetime import datetime
from pathlib import Path

from . import board, crew, planner, watch
from .harness import Trace

PERSON = "you"
HELPERS = ("Agent", "Task")
SKIP = re.compile(r"^\s*(<task-notification>|<local-command-|<system-reminder>|<cross-session-message|<teammate-message|<bash-|Caveat: |\[Request interrupted)")
COMMAND = re.compile(r"<command-name>(.*?)</command-name>", re.S)
ARGS = re.compile(r"<command-args>(.*?)</command-args>", re.S)
LINE = board.TEXT["text"]                   # the most a "said" line holds
VAGUE = set(watch.VERBS.values()) | {"The results of a command", ""}

ASSIGN = """A conversation between a person and a coding agent has already happened. A map was drawn from the person's words. You are given that map, the
person's latest message, then every action the agent took after it, numbered, with its short description, and the last thing the agent said.
Say which place of the map each action served. Answer ONLY with JSON lines, one per place that was worked on, no code fence:
{"id":"p3","acts":[1,2,5],"end":"arrive","text":"..."}
- id: a place of the map. acts: the numbers of the actions that served it. An action that served no place is left out.
- end: "arrive" only when the record shows the place was done and seen to work (the agent said so, a check passed); "block" when it stopped on
  something in the way; otherwise "on".
- text: in plain words, under 30 words, in the language of the person's words: what there was at the end and what in the record shows it; or what was
  in the way; or what was being done.
- Never invent: only what the descriptions and the last words show."""


def when(stamp: str) -> float:
    return datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp()


def words_of(d: dict) -> str | None:
    """The text a person typed in this line of a record, exactly; None when the line is not the person's."""
    d = watch.typed(d)
    if d.get("type") != "user" or d.get("isSidechain") or d.get("isMeta") or d.get("isCompactSummary"):
        return None
    origin = (d.get("origin") or {}).get("kind")
    if origin not in (None, "human"):
        return None
    c = d.get("message", {}).get("content")
    if isinstance(c, list):
        if any(b.get("type") == "tool_result" for b in c):
            return None
        text = "\n\n".join(b.get("text", "") for b in c if b.get("type") == "text")
    else:
        text = c if isinstance(c, str) else ""
    if text.lstrip().startswith("<command-") and (m := COMMAND.search(text)):
        args = ARGS.search(text)
        text = (m.group(1).strip() + " " + (args.group(1).strip() if args else "")).strip()
    elif origin is None and SKIP.match(text):
        return None
    return text


def first_sentence(text: str) -> str:
    line = next((x.strip(" #*-`>") for x in text.splitlines() if re.search(r"\w", x)), "")
    return re.split(r"(?<=[.!?:])\s", line)[0][:140]


def pictures_of(d: dict) -> int:
    c = watch.typed(d).get("message", {}).get("content")
    return sum(b.get("type") == "image" for b in c) if isinstance(c, list) else 0


def read(path: Path) -> dict:
    """{session, title, words: [{t, text, pictures}], acts: [{t, tool, text, who}], replies: [{t, text}], helpers: {name: does}}"""
    out = {"session": Path(path).stem, "title": "", "agent": "", "words": [], "acts": [], "replies": [], "helpers": {}, "cwd": ""}
    seen, aloud = set(), ""
    for line in Path(path).read_text(encoding="utf-8", errors="replace").splitlines():
        try:
            d = board.row(line)
        except ValueError:
            continue
        if d.get("type") == "custom-title":
            out["title"] = d.get("customTitle") or out["title"]
        if d.get("type") == "agent-name":
            out["agent"] = d.get("agentName") or out["agent"]
        if not d.get("timestamp") or d.get("isSidechain"):
            continue
        out["cwd"] = out["cwd"] or d.get("cwd", "")
        key = d.get("uuid")
        if key and key in seen:
            continue
        seen.add(key)
        t = when(d["timestamp"])
        text = words_of(d)
        if text is not None and (text.strip() or pictures_of(d)):
            out["words"].append({"t": t, "text": text, "pictures": pictures_of(d)})
            aloud = ""
            continue
        if d.get("type") != "assistant":
            continue
        for b in d.get("message", {}).get("content") or []:
            if b.get("type") == "tool_use" and b.get("id") not in seen:
                seen.add(b.get("id"))
                i, tool = b.get("input") or {}, b.get("name", "")
                act = {"t": t, "tool": tool, "text": Trace.text(tool, i) or tool, "who": ""}
                if act["text"] in VAGUE and aloud:            # no description of its own: what the agent had just said it would do
                    act["text"] = aloud
                if tool in HELPERS:
                    act["who"] = str(i.get("name") or i.get("subagent_type") or "helper")[:40]
                    out["helpers"].setdefault(act["who"], str(i.get("description") or "")[:200])
                out["acts"].append(act)
            elif b.get("type") == "text" and b.get("text", "").strip():
                out["replies"].append({"t": t, "text": b["text"]})
                aloud = first_sentence(b["text"])
    for k in ("words", "acts", "replies"):
        out[k].sort(key=lambda r: r["t"])
    return out


def parts(text: str) -> list[tuple[str, str]]:
    """A message cut into pieces a map line can hold: [(piece, the spaces before it)]. Joined back, they give the message without its outer spaces."""
    text, out, gap = text.strip(), [], ""
    while len(text) > LINE:
        cut = max((m.start() for m in re.finditer(r"\s+", text[:LINE + 1])), default=0)
        if cut <= LINE // 2:                       # no space in reach: cut in the middle of a word, nothing is lost
            cut = LINE
        piece, rest = text[:cut], text[cut:]
        out.append((piece, gap))
        gap = rest[:len(rest) - len(rest.lstrip())]
        text = rest.lstrip()
    if text:
        out.append((text, gap))
    return out


def said_ops(word: dict) -> list[dict]:
    pieces = parts(word["text"]) or [("", "")]
    ops = []
    for i, (piece, gap) in enumerate(pieces):
        o = {"op": "said", "text": piece, "who": PERSON}
        if len(pieces) > 1:
            o["part"] = [i + 1, len(pieces)]
            if gap:
                o["gap"] = gap
        ops.append(o)
    if word.get("pictures"):
        ops[-1]["pictures"] = word["pictures"]
    return [o for o in ops if re.search(r"\w", o["text"])]


@contextlib.contextmanager
def elsewhere():
    """A draft home for the planner: what it draws lands there first, and is copied to the real map at the times it belongs to."""
    real = board.HOME
    with tempfile.TemporaryDirectory(prefix="oldtalk-") as d:
        if (real / "settings.json").is_file():
            shutil.copy(real / "settings.json", Path(d) / "settings.json")
        board.HOME = Path(d)
        try:
            yield real
        finally:
            board.HOME = real


def standing(b: board.Board) -> str:
    return "\n".join(json.dumps({k: p[k] for k in ("id", "title", "do", "state") if p.get(k)}, ensure_ascii=False) for p in b.places.values())


def assign(b: board.Board, last_words: str, acts: list[dict], reply: str) -> list[dict]:
    """[{id, acts: [indexes], end, text}] for one stretch of work, from the planner's model. Unknown places and actions are left out."""
    listed = "\n".join(f"[{i + 1}] {a['tool']}: {a['text']}" + (f" (by the helper {a['who']})" if a["who"] else "") for i, a in enumerate(acts))
    ask = f"The map:\n{standing(b)}\n\nThe person's latest message:\n{last_words[:3000]}\n\nThe actions:\n{listed}\n\nThe last thing the agent said:\n{reply[-2500:]}"
    out, taken = [], set()
    for o in planner.stream([{"role": "system", "content": ASSIGN}, {"role": "user", "content": ask}]):
        pid = str(o.get("id") or "")
        if pid not in b.places:
            continue
        mine = sorted({n - 1 for n in o.get("acts") or [] if isinstance(n, int) and 0 < n <= len(acts)} - taken)
        if not mine:
            continue
        taken |= set(mine)
        out.append({"id": pid, "acts": mine, "end": o.get("end") if o.get("end") in ("arrive", "block") else "on", "text": str(o.get("text") or "")[:400]})
    return out


def drive_ops(b: board.Board, work: list[dict], acts: list[dict], agent: str, t_end: float) -> list[tuple[float, str, dict]]:
    """The driving of one stretch, at the times it happened: the first action on a place is the drive there, each next one a step, and the end is
    the arrival or the closed road, said after the last action."""
    out = []
    for w in work:
        state = b.places[w["id"]]["state"]
        for k, i in enumerate(w["acts"]):
            a = acts[i]
            op = "drive" if k == 0 and state in ("open", "waiting", "blocked") else "step"
            out.append((a["t"], a["who"] or agent, {"op": op, "id": w["id"], "text": a["text"], "who": a["who"] or agent}))
        if w["end"] in ("arrive", "block"):
            last = acts[w["acts"][-1]]["t"]
            out.append((max(last + .001, min(last + 1, t_end - .01)), agent, {"op": w["end"], "id": w["id"], "text": w["text"] or "Done, by the record.", "who": agent}))
    return sorted(out, key=lambda r: r[0])


def free_id(want: str) -> str:
    mid, i = want, 2
    while board.file_of(mid).exists():
        mid, i = f"{want}-{i}", i + 1
    return mid


def build(path: Path, mid: str = "", words: int = 0, dry: bool = False, say=print) -> dict:
    """The whole conversation, as a map. Returns what was written and what was refused."""
    talk = read(path)
    said = talk["words"][:words] if words else talk["words"]
    if not said:
        raise board.Refused("this conversation has no words of the person in it")
    sid, agent = talk["session"], (talk["agent"] or talk["title"] or "claude")[:30]
    t0 = said[0]["t"]
    t_last = said[-1]["t"]
    stop = talk["words"][len(said)]["t"] if len(said) < len(talk["words"]) else float("inf")
    acts = [a for a in talk["acts"] if t0 <= a["t"] < stop]
    t_end = max([t_last] + [a["t"] for a in acts] + [r["t"] for r in talk["replies"] if r["t"] < stop]) + 1
    day = datetime.fromtimestamp(t0).strftime("%Y-%m-%d %H:%M")
    final: list[tuple[float, str, dict]] = [
        (t0 - .003, "old-talk", {"op": "note", "text": f"A replay of a past conversation ({day}, session {sid[:8]}). The words are exactly as they were typed; the places were drawn "
                                                         "afterwards by the planner, one message after the other; the steps are the agent's real actions at their real times."}),
        (t0 - .002, "old-talk", {"op": "crew", "name": agent, "does": f"the agent of that conversation ({talk['cwd'] or 'Claude Code'})", "record": sid}),
    ]
    refused, made = [], 0
    with elsewhere() as real:
        draft = "draft"
        board.put(draft, "old-talk", [final[-1][2]])
        for k, w in enumerate(said):
            ops = said_ops(w)
            if not ops:
                continue
            board.put(draft, PERSON, ops)
            final += [(w["t"] + i * .0001, PERSON, o) for i, o in enumerate(ops)]
            n0 = board.read(draft)[-1]["n"]
            got = planner.plan(draft, by="planner")
            refused += got["refused"]
            new = board.read(draft, n0)
            final += [(w["t"] + .001 + i * .0005, e["by"], e["o"]) for i, e in enumerate(new)]
            nxt = said[k + 1]["t"] if k + 1 < len(said) else stop
            mine = [a for a in acts if w["t"] <= a["t"] < nxt]
            reply = "\n".join(r["text"] for r in talk["replies"] if w["t"] <= r["t"] < nxt)
            say(f"message {k + 1}/{len(said)}: {got['places']} places, {len(new)} lines drawn, {len(mine)} actions")
            if mine:
                b = board.Board(board.read(draft))
                stretch = drive_ops(b, assign(b, w["text"], mine, reply), mine, agent, min(nxt, t_end))
                for t, by, o in stretch:
                    refused += [x for x in board.put(draft, by, [o], strict=False)[1] if "was meant to wait" not in x]
                for name, does in talk["helpers"].items():
                    if any(o.get("who") == name for _, _, o in stretch) and not any(o.get("op") == "crew" and o.get("name") == name for _, _, o in final):
                        first = min(t for t, _, o in stretch if o.get("who") == name)
                        final.append((first - .001, "old-talk", {"op": "crew", "name": name, "does": does or "a helper of the agent", "record": sid}))
                final += stretch
        final.append((t_end, "old-talk", {"op": "map", "replay": {"session": sid, "file": str(path), "from": t0, "to": t_end, "words": len(said), "actions": len(acts)}}))
    final.sort(key=lambda r: r[0])
    if dry:
        return {"id": "", "lines": len(final), "refused": refused}
    mid = free_id(mid or f"old-{sid[:8]}")
    for t, by, o in final:
        ev, told = board.put(mid, by, [{k: v for k, v in o.items() if k != "phrases"}], t=t, strict=False)
        made += len(ev)
        refused += [f"{o.get('op')} {o.get('id', '')}: {x}" for x in told if "was meant to wait" not in x]
    missing = check(path, mid, words)
    return {"id": mid, "lines": made, "refused": refused, "words": len(said), "actions": len(acts), "missing": missing, "from": t0, "to": t_end}


def check(path: Path, mid: str, words: int = 0) -> list[int]:
    """Numbers of the person's messages that are not on the map exactly as they were typed, in order. Empty: every word is there."""
    want = [w["text"].strip() for w in read(path)["words"]]
    want = [x for x in (want[:words] if words else want) if re.search(r"\w", x)]
    got, cur = [], None
    for e in board.read(mid):
        o = e["o"]
        if o["op"] != "said":
            continue
        if o.get("part") and o["part"][0] > 1 and cur is not None:
            cur += o.get("gap", "") + o["text"]
        else:
            if cur is not None:
                got.append(cur)
            cur = o["text"]
    if cur is not None:
        got.append(cur)
    return [i + 1 for i, x in enumerate(want) if i >= len(got) or got[i] != x] + list(range(len(want) + 1, len(got) + 1))


def recent(n: int = 20) -> list[dict]:
    out = []
    for f in sorted(crew.HOME.glob("projects/*/*.jsonl"), key=lambda f: -f.stat().st_mtime)[: n * 4]:
        if f.stat().st_size > 60_000_000:
            continue
        t = read(f)
        if t["words"]:
            out.append({"file": str(f), "words": len(t["words"]), "actions": len(t["acts"]), "title": t["title"] or t["agent"], "first": t["words"][0]["text"][:70]})
        if len(out) >= n:
            break
    return out


def main(args: list[str]) -> str:
    if args[:1] == ["--list"]:
        return "\n".join(f"{r['words']:>4} words {r['actions']:>5} actions  {r['title'][:24]:<24} {r['file']}\n      {r['first']!r}" for r in recent(int(args[1]) if len(args) > 1 else 20))
    if args[:1] == ["--check"]:
        miss = check(Path(args[1]), args[2])
        return "every word is there, in order" if not miss else f"not there exactly: messages {miss}"
    from .cli import flag
    mid, words, dry = flag(args, "--id"), int(flag(args, "--words", "0")), "--dry" in args
    path = Path(next(a for a in args if not a.startswith("--")))
    t = time.time()
    got = build(path, mid, words, dry, say=lambda s: print(s, file=sys.stderr))
    return json.dumps({**got, "seconds": round(time.time() - t, 1)}, ensure_ascii=False)


if __name__ == "__main__":
    try:
        print(main(sys.argv[1:]))
    except (board.Refused, planner.Off) as why:
        sys.exit(f"oldtalk: {why}")
