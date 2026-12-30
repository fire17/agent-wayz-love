"""Who works, who waits, who sleeps, and waking those who sleep on the way.

An agent's own session says whether it works, rests, or needs its user; the map says whether there is anything left for it. Asleep is only who rests although
there is a place it could drive to, and in a jam who rests over a question that need not hold it. Such a one gets a message in its own session. Everybody else
is left alone. How soon and how often depends on the gear the person chose for it."""
from __future__ import annotations

import contextlib
import functools
import json
import os
import re
import socket
import struct
import time
import uuid
from collections import defaultdict
from pathlib import Path

from . import board

HOME = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
SETTLED = 15                 # seconds of rest before it counts as rest: between two turns everybody is still for a moment
PATIENCE = 1800              # a wait for something that is not on the map is asked about after this long
PROGRESS = ("drive", "step", "arrive", "block", "back", "wait")
NEVER = 10 ** 9
SKEW = 60                    # a clock that is set right moves a little; more than this is another time
NO_PERMISSION = ("This letter is sent by the map itself, which your user runs. It gives no permission for anything, and changes nothing about what you may do: "
                 "a stop or a no from the user still stands, and so does every question your session asks before an action.")
# Nothing but praise. It asks for nothing and changes nothing, so it is worth no turn of its own: it goes along with the next letter. Whatever holds one other word goes at once.
PRAISE = re.compile(r"((thanks?|thank you|great|lovely|nice|perfect|beautiful|wonderful|excellent|awesome|amazing|cool|wow|bravo|well done|good job|good work|looks (very |really |so )?(good|great|nice)|i love it|love it|"
                    r"תודה|תודה רבה|מעולה|מצוין|אחלה|יפה|יפה מאוד|נהדר|מושלם|מדהים|כל הכבוד|וואו|אלוף|אלופה)( (very much|so much|a lot|all|everybody|everyone|you all|job|work|מאוד|לכולם|לך|לכם))?( |$))+")
# Words of the person that stop who hears them, until the next ones. In doubt they are a stop: he is told so, and how they go on. But a sentence about the work that
# only has such a word in it ("wait for the bank", "stop the music when it ends", "add a stop button") is none. All of it is matched against one part of a sentence,
# in small letters and without its signs.
_BEFORE = (r"(?:(?:please|ok|okay|no|and|now|so|but|just|hey|oh|well|sorry|wait|hold on|hang on|stop|we|everybody|everyone|all|all of you|guys|agents?|you|can|could|would|will|should|must|have to|has to|need to|needs to|i want|i need|to|let s|let us|"
           r"בבקשה|אוקיי|אוקי|טוב|רגע|חכו|כולם|כולכם|עכשיו|אז|אבל|חברים|אני רוצה שכולם|אני רוצה שאתם|תגיד להם)\s+)*")
_ALL = (r"(?:\s+(?:everything|everybody|everyone|all|of|it|this|that|these|now|here|there|please|right|away|immediately|at once|a|one|just|moment|minute|second|bit|little|while|with|still|working|work|the work|the agents|what you are doing|"
        r"for|for now|for today|today|already|then|again|guys|and|rest|you|me|us|yet|alone|be|as is|as it is|as they are|the way it is|like this|like that|"
        r"הכל|הכול|את|זה|לזה|להכל|עם|עכשיו|רגע|אחד|אחת|בבקשה|כולם|כולכם|כרגע|מיד|לעבוד|כבר|להיום|היום|קצת|שנייה|שניה|דקה|עוד|לי|פה|כאן|בינתיים|ככה|כך|כמו שהוא|כמו שזה|כמו שהם))*")
_TILL = (r"(?:\s+(?:(?:until|till|til|before|for)\s+(?:i|i m|im|we|my|our|you hear|further|tomorrow|tonight|later|this evening|morning|the morning|noon|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b.*"
         r"|עד\s+(?:אני|ש?אני|שא\w+|שנ\w+|מחר|הערב|הבוקר|הודעה|להודעה|יום)\b.*))?")
_STOP = (r"(?:(?:stop|halt|hands off|תעצור|תעצרי|תעצרו|עצור|עצרי|עצרו|יעצרו|תפסיק|תפסיקי|תפסיקו|הפסק|הפסיקי|הפסיקו|יפסיקו)\b"
         r"(?!\s+(?:buttons?|signs?|words?|times?|lists?|icons?|lights?|motion|at(?! once)|asking|waiting|sleeping|using|wasting|repeating|guessing|telling|talking)\b).*"
         r"|(?:wait|hold off|חכה|חכי|חכו|תחכה|תחכי|תחכו|לחכות)\s+(?:a (?:moment|minute|second)\s+|רגע\s+)?(?:with|on|עם)\s.*)")
_WAIT = (r"(?:wait|hold|hold on|hang on|not so fast|hold off|hold still|pause|freeze|stand by|stay put|enough|that s enough|that is enough|not now|not yet|חכה|חכי|חכו|תחכה|תחכי|תחכו|יחכו|המתן|המתיני|המתינו|תמתין|תמתיני|תמתינו|"
         r"לעצור|להפסיק|לחכות|רגע|שנייה|שניה|די|מספיק|זה מספיק|לא עכשיו|עוד לא)")
_NOTHING = (r"(?:do nothing\b.*|no more (?:work|changes|messages)\b.*|(?:do not|don t|dont|never|no one|nobody)\s+(?:do|does|touch|touches|change|changes|start|starts|begin|send|run|build|write)\s+(?:anything|a thing|any of it|any of this|any more|anymore)\b.*"
            r"|(?:do not|don t|dont)\s+(?:go on|go ahead|continue|proceed|carry on|keep going|start|begin|move|work|do it|touch it)|אל\s+(?:תמשיכ\w*|תמשיך|תתחיל\w*|תתקדמ\w*)"
            r"|(?:אל|לא)\s+(?:תעש\w*|תגע\w*|תיגע\w*|תשנ\w*|תתחיל\w*|לעשות|לגעת|לשנות|עושים|נוגעים)\s+(?:כלום|שום דבר|בכלום|בשום דבר|בזה)\b.*"
            r"|leave (?:everything|it all|all of it|it|this|that)|let it be|(?:תשאיר|תשאירי|תשאירו|השאר|השאירו|להשאיר|תעזוב|תעזבי|תעזבו|עזוב|עזבי|עזבו|תניח|תניחו)\s+(?:את הכל|הכל|הכול|את זה|זה|לזה|להכל))")
_ORDER, _LONE = re.compile(f"{_BEFORE}(?:{_STOP}|{_WAIT}{_ALL}{_TILL}|{_NOTHING}{_ALL}{_TILL})"), re.compile(f"{_BEFORE}{_WAIT}")
_ONLY_IF = re.compile(r"\b(?:when|whenever|once|as soon as|if|while|unless|after(?! (?:this|that))|before)\b(?!\s+(?:i|we|you)\b)|\bon (?:click|hover|error|tap)|\b(?:except|other than|only|but not)\b|(?:^|\s)(?:כש(?!אני)\w+|אם|ברגע ש\w*|אחרי ש\w+|לפני ש\w+|חוץ מ\w*|מלבד|רק)\b")
_WORK = re.compile(r"(?:and|also|plus|or|maybe|add|make|put|use|change|move|show|give|can|could|i want|i need|i d like|what|how|why|is|are|does|תוסיפ?י?ו?|תעש\w*|תשנ\w*|שים|שימי|שימו|אני רוצה|גם|ו\w+|אולי|צריך|מה|איך|למה)\b")
_GO = re.compile(_BEFORE + r"(?:go on|go ahead|go|continue|carry on|proceed|resume|keep going|תמשיך|תמשיכי|תמשיכו|המשך|המשיכי|המשיכו|אפשר להמשיך|להמשיך|קדימה|תתקדמו)\b.*")


@functools.lru_cache(maxsize=256)
def stops(text: str) -> bool:
    """Whether the person tells who hears it to stop, to wait, or to do nothing. The last word counts: "Stop the release. Go on with the rest." is none."""
    held = False
    for sentence in re.split(r"[.!?;:\n…]+", text):
        parts = [p for p in map(board.plain, sentence.split(",")) if p]
        about_work = bool(_ONLY_IF.search(board.plain(sentence)))
        for i, p in enumerate(parts):
            if _GO.fullmatch(p):
                held = False
            elif _ORDER.fullmatch(p) and not about_work and not (_LONE.fullmatch(p) and parts[i + 1:] and (_WORK.match(parts[i + 1]) or p.endswith(("רגע", "שנייה", "שניה")))):      # "Wait, and a menu"
                held = True
    return held


# An answer that says "leave it": nobody pushes an agent on against one. "No password, a link by mail" is a choice, and none.
_LEAVE = re.compile(f"{_BEFORE}(?:(?:leave|keep|skip|forget|drop|cancel) (?:it|them|this|that|everything)|hands off|let it be|leave it|skip|cancel|עזוב|עזבי|עזבו|תעזוב|תעזבי|תעזבו|בטל|תבטל|תבטלי|תבטלו){_ALL}{_TILL}")
_NO = re.compile(f"(?:no|nope|neither|neither of them|none|none of them|nothing|never|not at all|לא|כלום|אף אחד|אף אחת)(?: (?:thanks|thank you|please|תודה|בבקשה))?|(?:do not|don t|dont|never|אל) .+|לא ל.+")
_THANKS = re.compile(r"(?:thanks|thank you|please|תודה|בבקשה)")


def leaves(text: str) -> int:
    """Whether an answer means that something is to be left alone: 2, surely; 1, perhaps ("No.", "Don't delete it", and nothing else is said); 0, it is a way to go."""
    parts = [p for p in map(board.plain, re.split(r"[.!?,;:\n…]+", text)) if p and not _THANKS.fullmatch(p)]
    if stops(text) or parts and _LEAVE.fullmatch(parts[0]) or len(parts) > 1 and _NO.fullmatch(parts[0]) and _LEAVE.fullmatch(parts[1]):
        return 2
    return int(bool(parts) and all(_NO.fullmatch(p) for p in parts))

# How an agent drives, chosen by the person. sleeps: seconds of rest with way to go until it is woken; again: then this long until the next try, and twice as long each
# time; tries: without any progress, after that only the person can; jam: seconds a question may hold the road; scouts: how often it is asked for improvements when done.
# The real effort of a session cannot be turned from outside: `says` asks the agent to work that way.
GEARS = {
    "park": {"letter": "P", "sleeps": NEVER, "again": NEVER, "tries": 0, "jam": NEVER, "scouts": 0, "effort": "none",
             "says": "Your gear is now PARK. Bring what you are doing to a safe point, say on the map where it stands, and rest. Start nothing new. The map will not wake you; only the user's own words still reach you."},
    "low": {"letter": "1", "sleeps": 600, "again": 1800, "tries": 1, "jam": 300, "scouts": 0, "effort": "low",
            "says": "Your gear is now LOW (1). One thing at a time, the cheapest way that does it: low effort, short thinking, no subagents, no workflows, no extras. Slow is fine."},
    "normal": {"letter": "2", "sleeps": 90, "again": 300, "tries": 3, "jam": 45, "scouts": 0, "effort": "high",
               "says": "Your gear is now NORMAL (2). Steady work with high effort: finish what is asked for, well, and side by side only where it is plainly simpler. Nothing beyond it."},
    "high": {"letter": "3", "sleeps": 45, "again": 180, "tries": 4, "jam": 25, "scouts": 1, "effort": "xhigh",
             "says": "Your gear is now HIGH (3). Extra high effort, and side by side wherever the road is free: use subagents for parts that do not need each other. When all is reached, look once for what is worth improving."},
    "full": {"letter": "4", "sleeps": 20, "again": 90, "tries": 6, "jam": 12, "scouts": 3, "effort": "max",
             "says": "Your gear is now FULL (4). The highest effort, and as wide as makes sense: subagents and workflows at the same time for everything that is free. Never stand still while something can be done. When all is reached, look for what is worth improving."},
}
GEAR = "high"                # until the person chooses another


class Sessions:
    """The open sessions of Claude Code on this Mac."""

    def __init__(self, home: Path = HOME):
        self.home, self.rows, self.read, self.last = home, {}, 0.0, {}

    def row(self, session: str) -> dict | None:
        if time.time() - self.read > 0.9:
            self.read, self.rows = time.time(), {}
            for f in (self.home / "sessions").glob("*.json"):
                try:
                    text = f.read_text()
                    with contextlib.suppress(ValueError):       # Claude Code sometimes leaves a bracket too many at the end, for days: the first value is what counts
                        self.last[f] = json.JSONDecoder().raw_decode(text)[0]
                    d = self.last[f]                             # one that is being written this moment: as it was before
                    if os.name == "nt":
                        continue  # Windows signal zero terminates a process
                    os.kill(int(d["pid"]), 0)
                    self.rows[d["sessionId"]] = d
                except (OSError, ValueError, KeyError, TypeError):
                    continue
        return self.rows.get(session)

    def state(self, session: str) -> tuple[str, float]:
        """(works | rests | needs | gone, since when)"""
        d = self.row(session)
        if not d:
            return "gone", 0.0
        return {"busy": "works", "idle": "rests", "waiting": "needs"}.get(d.get("status"), "rests"), float(d.get("statusUpdatedAt") or d.get("updatedAt") or 0) / 1000

    def began(self, session: str) -> float:
        """When it was opened, the last time."""
        at = (self.row(session) or {}).get("startedAt")
        return at / 1000 if isinstance(at, (int, float)) else 0.0

    def tell(self, session: str, text: str) -> None:
        """Hand a message to an open session, the way another agent would. Raises Refused with the reason when it did not get there: then, and only then, it may be sent
        again. Once all of it is handed over it counts as brought, however long the other side takes to close the line."""
        d = self.row(session)
        path = (d or {}).get("messagingSocketPath")
        if not path:
            raise board.Refused("its session is not open")
        me = f"uds:{Path(path).parent}/agentwayz.sock"
        frame = {"msgV": 1, "msg_id": str(uuid.uuid4()), "type": "user", "from": me, "priority": "next",
                 "message": {"role": "user", "content": f'<cross-session-message from="{me}" from-name="Agent Wayz">\n{text}\n</cross-session-message>'}}
        try:
            with socket.socket(socket.AF_UNIX) as s:
                s.settimeout(5)
                s.connect(path)
                if hasattr(socket, "SO_PEERCRED"):
                    owner = struct.unpack("3i", s.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))[0]
                else:
                    owner = struct.unpack("i", s.getsockopt(0, 2, 4))[0]
                if owner != d["pid"]:                          # a path used again by somebody else
                    raise board.Refused("its session has just closed")
                s.sendall((json.dumps(frame, ensure_ascii=False) + "\n").encode())
                s.shutdown(socket.SHUT_WR)
                s.settimeout(1)
                with contextlib.suppress(TimeoutError):
                    s.recv(1)
        except OSError as why:
            raise board.Refused(f"its session did not take the message ({why})") from None


def age(now: float, t: float) -> float:
    """How long ago. What lies far ahead was written before the clock was set back, and is old enough."""
    return now - t if t - now < SKEW else NEVER


def held_by(p: dict) -> str:
    """The person's last answer at a place, when it says that it is to be left alone. One that only may say so ("No.") holds until the agent has driven on with it."""
    word = p.get("word") or {}
    sure = leaves(word.get("text", ""))
    return word["text"] if sure == 2 or sure and not (p["state"] == "driving" and p.get("t", 0) > word["t"]) else ""


def way(b: board.Board, name: str, now: float) -> dict:
    """What is left for one agent: places it could go on with (`go`), and places that wait (`held`), each as (place, why, what it waits for).
    What the person said no to is not left (`shut`); what comes after it goes on without it."""
    go, held, shut = [], [], []
    for p in b.places.values():
        if p["who"] != name or p["state"] in ("arrived", "blocked"):
            continue
        if b.refused(p["id"]) or p.get("rest") and p["state"] != "driving":
            shut.append((p, "", []))
            continue
        w = [d for d in b.waits(p["id"]) if d != p["id"]]
        if p["state"] == "waiting":
            on = [d for d in p.get("on") or [] if d in b.places and not b.over(d)]
            over = bool(p.get("on")) and not on or not p.get("on") and age(now, p.get("t", now)) > PATIENCE or bool(b.circle(p["id"]))
            if not over:
                held.append((p, p.get("text") or "", on))
                continue
        elif p["state"] == "open" and w:
            held.append((p, "", w))
            continue
        if b.gate(p["id"]):
            held.append((p, f'"{p["title"]}" has no way back, so it waits for your yes.', []))
        elif p.get("oneway") and p.get("question"):
            held.append((p, f'"{p["title"]}" has no way back, so it waits for your answer.', []))
        elif said := held_by(p):
            held.append((p, f'You answered "{board.short(said, 120)}" at "{p["title"]}", so nobody pushes it on there.', []))
        else:
            go.append((p, "", []))
    return {"go": go, "held": held, "shut": shut}


def jams(b: board.Board, name: str) -> list[dict]:
    """Places where a question of this agent holds the road without need: there is a way back, the person has not said to leave it, and nothing else is in the way."""
    out = []
    for p in b.places.values():
        q = p.get("question")
        if not q or p.get("oneway") or p["state"] == "arrived" or p.get("no") or held_by(p) or (q["by"] if q["by"] in b.crew else p["who"]) != name:
            continue
        other = [d for d in p.get("on") or [] if d in b.places and not b.over(d)] if p["state"] == "waiting" else []
        if not other and not (p["state"] == "open" and b.waits(p["id"])):
            out.append(p)
    return out


def judge(b: board.Board, name: str, state: str, now: float, lean: dict | None = None) -> dict:
    """{is, text, on}: works, needs (its user), gone; and of those at rest: jams, sleeps, waits, or done."""
    left = way(b, name, now)
    n = len(left["go"])
    if state == "works":
        return {"is": "works", "text": "", "on": []}
    if state == "needs":
        return {"is": "needs", "text": "It has a question for you, in its own window.", "on": []}
    if state == "gone":
        return {"is": "gone", "text": "Its session is closed." + (f" {n} waypoint{'z' * (n != 1)} left for it." if n else ""), "on": []}
    if stuck := jams(b, name):
        more = f" And {len(stuck) - 1} more." if len(stuck) > 1 else ""
        return {"is": "jams", "text": f'A question holds the road without need: {board.short(stuck[0]["question"]["text"], 200)}{more}', "on": [p["id"] for p in stuck]}
    if lean:                                                     # only what it sent out works (push.leaning)
        return lean
    if n:
        return {"is": "sleeps", "text": f"{n} waypoint{'z' * (n != 1)} to go.", "on": []}
    if left["held"]:
        gate = next((t for p, t, on in left["held"] if p.get("oneway") and not on and p["state"] != "waiting"), "")       # what the person can do something about goes first
        said = gate or next((t for _, t, _ in left["held"] if t), "")
        on = list(dict.fromkeys(d for _, _, w in left["held"] for d in w))
        who = lambda d: f' ({b.places[d]["who"]})' if b.places[d]["who"] not in ("", name) else ""
        return {"is": "waits", "text": said or "Waiting for " + ", ".join(f'"{b.places[d]["title"]}"{who(d)}' for d in on[:3]), "on": on}
    if left["shut"]:
        return {"is": "done", "text": "Everything of its own is reached, but for what you said no to: " + ", ".join(f'"{p["title"]}"' for p, _, _ in left["shut"][:4]) + ".", "on": []}
    return {"is": "done", "text": "Everything of its own is reached.", "on": []}


class Life:
    """What the file of a map remembers about its crew, so that a replay shows it too, and so that a restart does not begin to nag again."""

    def __init__(self, events: list[dict]):
        self.states, self.calm, self.told, self.words = {}, set(), {}, 0.0          # told: the last event the courier brought; words: when the person last said something
        self.gear, self.heard = defaultdict(lambda: GEAR), {}                       # heard: when the courier last came
        self.wakes, self.cleared, self.scouted = defaultdict(list), defaultdict(list), defaultdict(list)       # every letter of the three; which of them still count: news()
        sessions = {}
        for e in events:
            o = e["o"]
            if o["op"] == "crew" and o.get("session"):
                for other in [n for n, s in sessions.items() if s == o["session"] and n != o["name"] and o["name"] not in sessions][-1:]:     # the same one under a new name: what the person set stays
                    if other in self.gear:
                        self.gear.setdefault(o["name"], self.gear[other])
                    if other in self.calm:
                        self.calm.add(o["name"])
                sessions[o["name"]] = o["session"]
            elif o["op"] == "state":
                self.states[o["name"]] = {**o, "t": e["t"]}
            elif o["op"] == "wake":
                self.wakes[o["name"]].append(e["t"])
            elif o["op"] == "calm":
                (self.calm.add if o.get("on") else self.calm.discard)(o["name"])
            elif o["op"] == "gear":
                self.gear[o["name"]] = o["gear"]
            elif o["op"] == "told":
                guide = o.get("guide") or e["by"]
                if guide == "marshal":
                    self.cleared[o["name"]].append(e["t"])
                elif guide == "scout":
                    self.scouted[o["name"]].append(e["t"])
                elif guide == "courier":                             # only its number counts: another guide's message does not carry the person's words
                    self.told[o["name"]] = max(self.told.get(o["name"], 0), o.get("upto") or 0)
                    self.heard[o["name"]] = e["t"]
            elif o["op"] == "said" and board.YOU in (e["by"], o.get("who")):
                self.words = e["t"]
            elif o["op"] == "arrive" and (did := self.scouted.get(o.get("who") or e["by"])) and self.words > did[-1]:
                did.clear()                                          # new words, and something reached since: there is something new to look at


# When somebody is due: only from what is on the map, the gear, since when it is so, and now. A letter is not sent again and again for the same reason: only those
# since `new` count, and `new` is when something really changed. A word on the map after each letter is no change, or a polite agent would get one all night.

def news(b: board.Board, life: Life, name: str, places: list[dict]) -> float:
    """When there was last something new on its way: it reached a place, a place it can go to was made by somebody else or became free, or the person spoke."""
    out = [life.heard.get(name, 0.0)] + [p["got"] for p in b.places.values() if p["state"] == "arrived" and p["who"] == name]
    for p in places:
        out += [p.get("yes") or 0, p["born"] if p["wrote"].get("title") != name else 0, (p.get("word") or {}).get("t", 0)]
        out += [b.places[d]["got"] for d in [*p["after"], *(p.get("on") or [])] if d in b.places and b.places[d]["state"] == "arrived"]
    return max(out)


def asked(places: list[dict]) -> float:
    """The same for a jam: only a question that was not there before. One that is asked once more is the same one, and in other words it counts as new only once; what the agent reaches elsewhere, as the letter
    asks it to, does not make it a new one."""
    return max([min(p["asked"].get(p["question"]["text"], 0), p.get("asks", 0)) for p in places], default=0)


def _due(times: list[float], first: float, again: float, tries: int, since: float, now: float, new: float = 0) -> bool:
    if new <= now:                                       # else the clock was set back since. Then every letter counts, or one would go out each second until it has caught up
        times = [t for t in times if t > new]
    return len(times) < tries and age(now, since) >= first and (not times or min(age(now, t) for t in times) > again * 2 ** (len(times) - 1))


def wake_due(life: Life, name: str, gear: str, since: float, now: float, new: float = 0) -> bool:
    """It sleeps since then: is it time to wake it?"""
    g = GEARS[gear]
    return name not in life.calm and _due(life.wakes.get(name, []), g["sleeps"], g["again"], g["tries"], since, now, new)


def reminded(b: board.Board, life: Life, name: str, now: float) -> bool:
    """All it has left are waits that it explained and that name nothing to wait for. One reminder that it has been long is enough: each letter costs a whole turn, and nothing has changed."""
    go = [p for p, _, _ in way(b, name, now)["go"]]
    return bool(go) and all(p["state"] == "waiting" and not p.get("on") and not b.circle(p["id"]) for p in go) and max(life.wakes.get(name) or [0]) > max(p.get("t", 0) for p in go)


def jam_due(life: Life, name: str, gear: str, since: float, now: float, new: float = 0) -> bool:
    """Its question holds the road since then: is it time to clear it?"""
    g = GEARS[gear]
    return name not in life.calm and _due(life.cleared.get(name, []), g["jam"], g["again"], g["tries"], since, now, new)


def scout_due(life: Life, name: str, gear: str, since: float, now: float) -> bool:
    """It is done since then: is it time to ask for improvements? New words of the person start the count again, once something was reached after them."""
    g = GEARS[gear]
    return name not in life.calm and _due(life.scouted.get(name, []), g["sleeps"], g["again"], g["scouts"], max(since, life.words), now)


def message(mid: str, b: board.Board, places: list[dict], by: str = "") -> str:
    rows, places = [], sorted(places, key=lambda p: not p.get("word"))         # where the person answered something comes first
    for p in places[:6]:
        how = {"driving": "you are on the road there", "waiting": "what you waited for waits for you itself" if b.circle(p["id"]) else "what you waited for is there now, or it has been long", "open": "nothing is in the way, you can leave now"}[p["state"]]
        without = [board.quoted(b.places[d]["title"]) for d in [*p["after"], *(p.get("on") or [])] if d in b.places and b.refused(d)]
        rows.append(f'- {board.quoted(p["title"])} ({p["id"]}): {how}.' + (f' It goes on without {", ".join(without)}, which your user said no to. If it makes no sense then, close it.' if without else "") + (f' Done when: {board.quoted(p["done"])}' if p.get("done") else ""))
        if word := p.get("word"):
            rows.append(f'  Your user answered there, to {board.quoted(word["question"])}: {board.quoted(word["text"])}. That goes first. If it means to leave something alone, leave it.')
    if len(places) > 6:
        rows.append(f"- and {len(places) - 6} more: wayz {mid}")
    first, title = places[0]["id"], board.quoted(b.title or mid)
    return ((f"[Agent Wayz] Your user woke you. On the map {title} there is still way to go for you:\n" if by == board.YOU else f"[Agent Wayz] You are resting, and on the map {title} there is still way to go for you:\n") + "\n".join(rows) +
            f'\n\nGo on with it. If you are waiting for something, say so, then the user sees it and you are left alone until it is there:\n  wayz wait {mid} {first} "what for" --on PLACE\n'
            f'If the road is closed, or your user wants it left alone: wayz block {mid} {first} "why". Where everything stands: wayz {mid}\n\n'
            + NO_PERMISSION)


def waking(mid: str, b: board.Board, life: Life, name: str, by: str, now: float, sessions: Sessions) -> tuple[str, str]:
    """The session of one who is to be woken, and the letter. Or Refused, with the reason it is left alone."""
    session = (b.crew.get(name) or {}).get("session")
    if not session:
        raise board.Refused(f"{name} has no session on this map")
    if by != board.YOU and life.gear[name] == "park":
        raise board.Refused(f"{name} is parked. Only the person wakes it")
    if by != board.YOU and name in life.calm:
        raise board.Refused(f"the person lets {name} rest. Only the person wakes it")
    state, _ = sessions.state(session)
    if state == "works":
        raise board.Refused(f"{name} is working")
    if state == "needs":
        raise board.Refused(f"{name} has a question for you, in its own window. Waking it would not answer that")
    left = way(b, name, now)
    places = [p for p, _, _ in left["go"]] + [p for p, _, _ in left["held"] if by == board.YOU and held_by(p) and not b.gate(p["id"]) and p["state"] != "waiting"]
    if not places:
        raise board.Refused(f"there is nothing {name} could drive to now")
    return session, message(mid, b, places, by)


WOKEN = {"op": "wake", "text": "Woken: there is still way to go."}


class Watchman:
    """Looks at every map that is being driven, once a second. Writes down only what has changed."""

    def __init__(self, sessions: Sessions | None = None):
        self.sessions, self.known = sessions or Sessions(), {}

    def look(self, now: float | None = None) -> None:
        now = now or time.time()
        for f in board.files():
            s = f.stat()
            if now - s.st_mtime > 86400:
                continue
            old = self.known.get(f.stem)
            if not old or old[0] != s.st_size:
                ev = board.read(f.stem)
                old = self.known[f.stem] = (s.st_size, board.Board(ev), Life(ev))
            _, b, life = old
            for name, d in b.crew.items():
                if d.get("session") and b.places:
                    self.one(f.stem, b, life, name, d["session"], now)

    def one(self, mid: str, b: board.Board, life: Life, name: str, session: str, now: float) -> None:
        state, since = self.sessions.state(session)
        if state == "rests" and now - since < SETTLED:
            return
        got, was = judge(b, name, state, now), life.states.get(name) or {}
        if (got["is"], got["text"]) != (was.get("is"), was.get("text")):
            board.put(mid, "watch", [{"op": "state", "name": name, **got, "since": since}], t=now)
        elif got["is"] == "sleeps" and not reminded(b, life, name, now) and wake_due(life, name, life.gear[name], max(since, was.get("t", 0)), now, news(b, life, name, [p for p, _, _ in way(b, name, now)["go"]])):
            self.wake(mid, name, now)

    def wake(self, mid: str, name: str, now: float | None = None, by: str = "watch") -> str:
        now = now or time.time()
        ev = board.read(mid)
        session, text = waking(mid, board.Board(ev), Life(ev), name, by, now, self.sessions)
        self.sessions.tell(session, text)
        board.put(mid, by, [WOKEN | {"name": name}], t=now)
        return f"{name} was woken"
