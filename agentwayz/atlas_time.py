"""Local calendar dates for Atlas. Count a source once per period, even on a busy drive."""
from __future__ import annotations

from collections import Counter
from datetime import date, timedelta
from functools import lru_cache

ONE=timedelta(days=1)


def day(timestamp):
    if timestamp:
        try:
            return date.fromtimestamp(timestamp).isoformat()
        except (TypeError,ValueError,OSError,OverflowError):
            pass
    return ""


def evidence(days, timestamp, *fields):
    if stamp:=day(timestamp):
        counts=days.setdefault(stamp,{})
        for field in fields:
            counts[field]=counts.get(field,0)+1


def marks(source, live, basis):
    """Use the scan and pin snapshots. Never probe from a query."""
    if basis=="created":
        stamp=live.get("created",source.created)
        return {stamp:{}} if stamp else {}
    if (source.kind=="Drive" or source.members) and live.get("days"):
        return live["days"]
    days=dict(live.get("days",{}))
    for stamp in source.workdays:
        days[stamp]={**days.get(stamp,{}),"committed":1}
    for stamp in source.drive_days:
        days[stamp]={**days.get(stamp,{}),"linked":1}
    for stamp in source.edit_days:
        days[stamp]={**days.get(stamp,{}),"indexed":1}
    stamp=live.get("modified",source.modified)
    if stamp:
        days.setdefault(stamp,{"log" if source.kind=="Drive" else "folder":1})
    for d in live.get("observed",[]):
        days[d]={**days.get(d,{}),"observed":1}
    return days


@lru_cache(maxsize=8192)
def boundaries(stamp, unit):
    d=date.fromisoformat(stamp)
    if unit=="day":
        return stamp,stamp
    if unit=="week":
        start=d-timedelta(days=d.weekday())
        end=start+timedelta(days=min(6,(date.max-start).days))
    else:
        width={"month":1,"quarter":3,"year":12}[unit]
        start=d.replace(month=1+(d.month-1)//width*width,day=1)
        month=start.month+width
        end=(start.replace(month=month)-ONE if month<=12 else start.replace(month=12,day=31))
    return start.isoformat(),end.isoformat()


def parsed(value):
    if not value:
        return ""
    return date.fromisoformat(value).isoformat()


def bucket():
    return dict(total=0,Project=0,Product=0,Drive=0)


def count(b,kind):
    b["total"]+=1
    b[kind]+=1


def summarize(rows, start, end, unit, labels):
    stamps=[stamp for _,dates in rows for stamp in dates]
    start=start or min(stamps,default="")
    end=end or max(stamps,default="")
    origin=date.fromisoformat(start) if start and end else None
    span=(date.fromisoformat(end)-origin).days+1 if origin else 0
    if unit not in ("day","week","month","quarter","year"):
        unit=("day" if span<=18 else "week" if span<=120 else "month" if span<=620 else
              "quarter" if span<=1500 else "year")
    # Equally spaced bars include empty stretches. The list below them uses
    # calendar boundaries and skips empty periods, even for a very wide archive.
    width=max(1,(span+59)//60)
    bars=[dict(bucket(),start=(origin+i*ONE).isoformat(),end=(origin+min(span-1,i+width-1)*ONE).isoformat())
          for i in range(0,span,width)]
    periods={}
    unknown=bucket()
    for s,dates in rows:
        if not dates:
            count(unknown,s.kind)
            continue
        groups,indices=set(),set()
        for stamp,fields in dates.items():
            a,b=boundaries(stamp,unit)
            if a not in periods:
                periods[a]=dict(bucket(),start=max(a,start),end=min(b,end),key=a,metrics=Counter(),examples=[])
            entry=periods[a]
            if a not in groups:
                count(entry,s.kind)
                groups.add(a)
                if len(entry["examples"])<3 and len(periods)<=100:
                    example=labels.get(s.key,s.name)[:48]
                    if example not in entry["examples"]:
                        entry["examples"].append(example)
            entry["metrics"].update(fields)
            index=(date.fromisoformat(stamp)-origin).days//width
            if index not in indices:
                count(bars[index],s.kind)
                indices.add(index)
    return dict(unit=unit,bars=bars,periods=[periods[k] for k in sorted(periods,reverse=True)],
                unknown=unknown["total"],start=start,end=end)


def window(items, live, q, limit, labels):
    basis=q.get("basis","created")
    if basis not in ("created","activity"):
        raise ValueError
    start,end=parsed(q.get("start")),parsed(q.get("end"))
    if start and end and start>end:
        raise ValueError
    group=q.get("group")
    unknown=q.get("unknown")=="1"
    previous=None
    if start and end and q.get("epochs"):
        first=date.fromisoformat(start)
        length=date.fromisoformat(end)-first+ONE
        if first-date.min>=length:
            previous=dict(start=(first-length).isoformat(),end=(first-ONE).isoformat(),total=0)
    rows=[]
    groups=Counter()
    for s in items:
        dates=marks(s,live.get(s.key,{}),basis)
        if previous and (not group or group==s.group) and any(previous["start"]<=d<start for d in dates):
            previous["total"]+=1
        if unknown:
            if dates:
                continue
        elif start or end:
            dates={k:v for k,v in dates.items() if (not start or start<=k) and (not end or k<=end)}
            if not dates:
                continue
        groups[s.group]+=1
        if not group or group==s.group:
            rows.append((s,dates))
    # Stable tie breaking keeps pages deterministic across requests.
    rows.sort(key=lambda r:(labels.get(r[0].key,r[0].name).casefold(),r[0].path))
    order=q.get("order","new")
    if order!="name":
        rows.sort(key=lambda r:r[0].ownership not in ("Linked Wayz drive","Included by you"))
        rows.sort(key=lambda r:r[0].nested)
        if order=="old":
            rows.sort(key=lambda r:min(r[1],default="~"))
        else:
            rows.sort(key=lambda r:max(r[1],default=""),reverse=True)
    offset=max(0,int(q.get("offset","0")))
    size=max(1,min(limit,int(q.get("limit",limit))))
    result=[]
    for s,dates in rows[offset:offset+size]:
        totals=Counter()
        for counts in dates.values():
            totals.update(counts)
        result.append(dict(s.card(),name=labels.get(s.key,s.name),stamp=(min if order=="old" else max)(dates,default=""),
                           metrics=totals,activeDays=len(dates),days=sorted(dates) if q.get("epochs")=="project" else []))
    out=dict(groups=groups,total=len(rows),rows=result)
    if q.get("epochs") and not offset:
        out["timeline"]=summarize(rows,start,end,q["epochs"],labels)
        out["timeline"]["previous"]=previous
    return out
