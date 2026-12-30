"""Instruction layers on a single board. Only the source message creates text.
Derivation runs under the log's existing write lock. Replay never reclassifies it.
"""
from __future__ import annotations

import re
import time

from . import phrases

# Use positive cues. A short task is not automatically a qualification.
TASK = (r"(?:build|make (?:an? |another |new )|create|implement|write|ship|prepare|"
        r"send|publish|delete|deploy|add|produce|record|install|test|print|export|"
        r"design|deliver|draft|fix|review|generate|translate|watch|summari[sz]e|upload|"
        r"transcribe|extract|calculate|תבנה|תכין|תשלח|תיצור|תוסיף|תכתוב|תסכם|תתרגם)\b")
BREAK = re.compile(r"(?<=[.!?;])\s+|\n+|(?:,\s*|\s+)(?:(?:and|then|also|plus)\s+)+(?:please\s+)?"
                   r"|,\s*(?="+TASK+r"|use\b|keep\b|without\b)|\s+(?=ו(?:תכין|תבנה|תוסיף|תכתוב|תיצור))",re.I)
FIX = re.compile(r"^(?:actually|correction|instead|rather|no(?=,)|i meant|בעצם|תיקון|במקום)\b[\s,:-]*",re.I)
METHOD = re.compile(r"^(?:use|using|via|with|do (?:it|this) (?:with|via|using)|switch to|"
                    r"try (?:using|with)|תשתמש(?:י)?|השתמש|להשתמש|דרך)\s+",re.I)
LIMIT = re.compile(r"^(?:without|only|never|no |avoid|do not|don['’]t|must|keep (?:it|this|the)|"
                   r"under|at most|at least|before|after|by (?:\d|tomorrow|monday|friday)|"
                   r"not until|limit (?:it|this|the)|בלי|ללא|רק|אל |עד |לפני|אחרי|לא להשתמש)\b",re.I)
PREF = re.compile(r"^(?:i(?:'d| would)? prefer|prefer|ideally|if possible|preferably|עדיף|מעדיף|מעדיפה)\b",re.I)
REFINE = re.compile(r"^(?:make (?:it|that|this)|change (?:it|the|that)|set (?:it|the)|"
                    r"keep (?:it|the)|in (?:english|hebrew|spanish|french|german|[a-z]+ format)|"
                    r"focus on|specifically|more precisely|בעברית|באנגלית|תשנה את|תעשה את זה)\b",re.I)
RISK = re.compile(r"\b(?:publish|send|pay|delete|spend|post|deploy|approve|transfer|תפרסם|תשלח|תמחק)\b",re.I)
SLOTS = {
    "language":r"\b(?:english|spanish|hebrew|arabic|french|german|עברית|בעברית|באנגלית|אנגלית)\b",
    "format":r"\b(?:pdf|csv|json|html|png|jpeg|webp|svg|markdown|xlsx|docx|mp4)\b",
    "length":r"\b(?:words|pages|minutes|seconds|paragraphs|characters|lines|דקות|מילים)\b",
    "color":r"\b(?:blue|red|orange|purple|green|yellow|color|colour|כחול|אדום)\b",
    "time":r"\b(?:tomorrow|today|tonight|by \d+|before \d+|after \d+|מחר|היום)\b"
}


def classify(raw):
    text = re.sub(r"^(?:(?:please|also|בבקשה)\s+)+","", raw.strip(),flags=re.I)
    if not text or len(text)>480 or "github.com/fire17/agent-wayz" in text.lower():
        return
    body = FIX.sub("",text)
    fix = text!=body or bool(re.search(r"\b(?:instead|rather than|replace|switch to|במקום)\b|,\s*not\s+",text,re.I))
    # Give concrete new deliverables their own plan, even if a tool is specified.
    watching = re.search(r"\bto watch (?:the |this )?video\b",body,re.I)
    if re.match(TASK, body, re.I) or (re.search(r"\bto "+TASK,body,re.I) and not watching):
        return
    if METHOD.match(body):
        kind="Method"
    elif LIMIT.match(body):
        kind="Constraint"
    elif PREF.match(body):
        kind="Preference"
    elif REFINE.match(body):
        kind="Refinement"
    elif fix:
        kind="Correction"
    else:
        return
    if not re.search(r"\w",body):
        return
    slot=next((key for key,rx in SLOTS.items() if re.search(rx,body,re.I)), "")
    if not slot and (kind=="Method" or re.search(r"\btyt\b",body,re.I)):
        slot="method"
    title=re.sub(r"\btyt\b","TYT",body,flags=re.I)
    title=title[:1].upper()+title[1:]
    return dict(category="Correction" if fix else kind,slot=slot,title=title.rstrip(".")[:88],
                text=raw.strip(),corrects=fix)


def groups(text):
    """Return source ranges. Split conjunctions only when the instruction changes role."""
    spans=[]
    heading=re.search(r"(?m)^\s*#{1,5}\s+",text)
    for a,b in zip([0]+[m.end() for m in BREAK.finditer(text)],
                   [m.start() for m in BREAK.finditer(text)]+[len(text)]):
        if not re.search(r"\w",text[a:b]):
            continue
        fragment=text[a:b].strip()
        if spans and spans[-1][2] is None and text[spans[-1][0]:a].strip().lower() in ("no,","actually,","instead,","בעצם,"):
            a=spans.pop()[0]
            fragment=text[a:b].strip()
        detail=classify(fragment) if not heading or a<heading.start() else None
        if spans and spans[-1][2] and not detail and not re.match(TASK,fragment,re.I) and not re.search(r"[.!?;\n]",text[spans[-1][1]-1:a]):
            left=spans.pop()[0]
            spans.append((left,b,classify(text[left:b])))
        else:
            spans.append((a,b,detail))
    return spans


def cuts(b,text):
    if b.places and len(text)<=4096:
        parts=groups(text)
        if any(detail for _,_,detail in parts):
            # Keep conjunctions in the displayed message, outside the clickable text.
            return [(a+i,a+j) for a,z,_ in parts for i,j in phrases.cut(text[a:z])]
    return phrases.cut(text)


def target(b,text):
    explicit=[pid for pid in b.places if re.search(r"(?<!\w)(?:#|waypoint |stop )"+re.escape(pid)+r"(?!\w)",text,re.I)]
    if explicit:
        return explicit[0] if len(explicit)==1 else ""
    if re.search(r"(?:#|\bwaypoint |\bstop )[\w-]+",text,re.I):
        return ""
    if len(b.places)==1:
        return next(iter(b.places))
    # Semantic hints for tools that name their input domain.
    tokens=lambda s:set(re.findall(r"\w{3,}",s.casefold()))
    words=tokens(text)-set("the with and use this that for only instead please from keep make".split())
    video=bool(re.search(r"\b(?:tyt|youtube|video|סרטון|הסרטון|וידאו)\b",text,re.I))
    match=[]
    for pid,p in b.places.items():
        description=p["title"]+" "+str(p.get("do",""))
        if (video and re.search(r"(?:\bvideo\b|watch|youtu\.?be|סרטון|וידאו)",description,re.I)
                or not video and words & tokens(description)):
            match.append(pid)
    if RISK.search(text):
        return ""
    if match or video:
        return match[0] if len(match)==1 else ""
    current=[pid for pid,p in b.places.items() if p["state"]=="driving"]
    if len(current)==1 and not RISK.search(text) and not b.places[current[0]].get("oneway"):
        return current[0]
    return ""


def derive(b,said,origin):
    """Produce only derived operations. Do not alter the original message or a place."""
    if not b.places or len(said["text"])>4096:
        return
    for a,z,detail in groups(said["text"]):
        if not detail:
            continue
        nums=[p["n"] for p in said["phrases"] if a<=p["a"]<z]
        if not nums:
            continue
        pid=target(b,detail["text"])
        yield attach(b,dict(op="layer",key="L"+str(nums[0]),message=b.messages,origin=origin,
                            refs=nums,who=said.get("who",""),**detail),pid)


def attach(b,detail,pid):
    p=b.places.get(pid,{})
    item={**detail,"id":pid,"rework":p.get("state")=="arrived"}
    return item


def resolve(rows):
    """Recalculate precedence after a move. No superseded text is removed."""
    last={}
    for r in rows:
        r["active"]=True
        r.pop("replaced",None)
        if not r["id"] or not r.get("slot"):
            continue
        pair=r["id"],r["slot"]
        prev=last.get(pair)
        if prev and (r.get("corrects") or r["slot"] in ("language","format","color","time")):
            prev["active"]=False
            prev["replaced"]=r["key"]
        last[pair]=r


def apply(b,o,by,t):
    if o["op"]=="layer_ack":
        r=b.layers.get(o["key"])
        if r and r["id"]==o["id"]:
            r["ack"]=by
        return
    if o["op"]=="layer_move":
        r=b.layers[o["key"]]
        r.update(id=o["id"],rework=o["rework"],ack="",moved=t)
        r.pop("reviewed",None)
    else:
        if o["key"] in b.layers:
            return
        b.layers[o["key"]]={**o,"by":by,"time":t,"ack":o.get("ack","")}
    resolve(b.layers.values())
    for pid in (o.get("from_id"),o["id"]):
        p=b.places.get(pid)
        if p and (p.get("oneway") or p.get("yes")):
            p.update(yes=0,rewritten=True)


def active(b,pid):
    return [r for r in b.layers.values() if r["id"]==pid and r["active"]]


def describe(b,pid):
    return " · ".join(r["text"] for r in active(b,pid))


def lines(b,pid=None,name="",pending=False):
    from . import board
    for r in b.layers.values():
        if not r["active"] or pid is not None and r["id"]!=pid:
            continue
        p=b.places.get(r["id"],{})
        owner=p.get("who")
        if name and owner and name!=owner:
            continue
        ack=r.get("ack") and (not owner or owner==r["ack"])
        if pending and ack:
            continue
        where=(p["id"]+' '+board.quoted(p["title"])) if p else "Choose a waypoint first"
        status="acknowledged by "+r["ack"] if ack else "pending acknowledgment" if p else "unassigned"
        flag=" · rework requested, prior arrival retained" if r.get("rework") and not r.get("reviewed") else ""
        if p.get("no") or p.get("oneway") and not p.get("yes"):
            flag+=" · do not proceed without approval"
        instruction = board.quoted(r["text"])
        if r["title"] != r["text"]:
            instruction = board.quoted(r["title"]) + " · original " + instruction
        yield f'{r["key"]} · {where} · {r["category"]} · {instruction} · message {r["message"]} · {status}{flag}'


def command(mid,args,by):
    from . import board
    with board.alone(mid):
        b=board.Board(board.read(mid))
        if not args:
            return "\n".join(lines(b)) or "No active layers"
        if len(args)!=3 or args[0] not in ("ack","move"):
            raise board.Refused("wayz layers MAP [ack|move LAYER WAYPOINT]")
        action,key,pid=args
        r=b.layers.get(key)
        if not r or pid not in b.places or r.get("projected"):
            raise board.Refused("Choose a layer and waypoint on the original map")
        if action=="ack":
            owner=b.places[pid]["who"]
            if not r["active"] or pid!=r["id"] or owner!=by or by in ("",board.YOU,"someone"):
                raise board.Refused("Only the assigned agent can acknowledge an active layer")
            if r.get("ack")==by:
                return "Already acknowledged"
            op=dict(op="layer_ack",key=key,id=pid)
        else:
            if r["id"]==pid:
                return "Already assigned"
            op=attach(b,dict(op="layer_move",key=key,from_id=r["id"]),pid)
        board._append(board.file_of(mid),[dict(n=b.n+1,t=round(time.time(),3),by=by,o=op)])
    return f"{key} {'acknowledged' if action=='ack' else 'attached'} at {pid}"


def projection(o):
    """Project views have waypoint metadata but no access to the source conversation."""
    title=o["category"]+" clarification"
    method=re.fullmatch(r"(?:please )?use (tyt|ffmpeg|playwright|python|git|node|swift|react|rust|bun|npm|vlc)[.!]?", o["text"],re.I)
    if method:
        title="Use "+method[1].upper()
    return dict(op="layer",title=title,text=title,projected=True,refs=[],
                **{k:o[k] for k in ("category","slot","message","corrects")})
