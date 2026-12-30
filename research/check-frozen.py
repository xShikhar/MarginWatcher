"""Read-only independent check of a saved earnings forecast cohort."""
import datetime as dt
import hashlib
import json
import math
from pathlib import Path
import sqlite3
import sys

TARGET = "2026-12-31"
EXPECTED = "e9c20783a18c9cd785f2b9ae7cde1048052b494c03de9ec27169577aaae40835"
UTC = dt.timezone.utc
IST = dt.timezone(dt.timedelta(hours=5,minutes=30))
CLOSE = dt.datetime.fromisoformat(TARGET).replace(tzinfo=IST) + dt.timedelta(days=1)
READOUT = CLOSE + dt.timedelta(days=70)

def ensure(test, reason):
    if not test:
        raise ValueError(reason)

def verify(file):
    with sqlite3.connect(file.resolve().as_uri()+"?mode=ro", uri=True) as db:
        data=db.execute("SELECT at,body FROM forward_runs WHERE target=?",(TARGET,)).fetchone()
        ensure(data is not None,"No saved cohort")
        at,body=data
        ensure(hashlib.sha256(body.encode()).hexdigest()==EXPECTED,"Cohort differs from the archived capture. Do not pool.")
        stamp=dt.datetime.fromtimestamp(at/1000,UTC)
        rows=json.loads(body)
        ensure(stamp < CLOSE and len(rows)==199,"Check capture time and size")
        ensure(len({r['code'] for r in rows})==len(rows),"Repeated company")
        for key in ["rankModel","rankFlat"]:
            ensure(sorted(r[key] for r in rows)==list(range(1,len(rows)+1)),"Malformed ranks")
        for r in rows:
            ensure(r["target"]==TARGET and dt.datetime.fromisoformat(r["captured"].replace("Z","+00:00"))==stamp,"Capture mismatch")
            ensure(dt.datetime.fromisoformat(r["cutoff"].replace("Z","+00:00"))<=stamp,"Future input cutoff")
            ensure(0<=r["risk"]<=1 and math.isfinite(r["threshold"]),"Invalid estimate")
        print(file.name,TARGET,len(rows),"frozen forecasts",stamp.isoformat())
        matched={}
        late=0
        for code,text in db.execute("SELECT code,body FROM forward_outcomes WHERE target=?",(TARGET,)):
            outcome=json.loads(text)
            published=dt.datetime.fromisoformat(outcome["published"].replace("Z","+00:00"))
            ensure(stamp<published<=dt.datetime.now(UTC),"Invalid publication time")
            captured=outcome.get("collectedAt")
            if not captured:
                late+=1
                continue
            collected=dt.datetime.fromisoformat(captured.replace("Z","+00:00"))
            ensure(collected>=published,"Outcome imported before publication")
            if collected < READOUT:
                matched[code]=outcome
            else:
                late+=1
        print("Late or missing receipt time",late)
        print("Confirmed by the cutoff so far",len(matched),"readout",READOUT.isoformat())
        if dt.datetime.now(UTC)<READOUT:
            print("Pending. No performance verdict.")
            return
        print("Only outcomes recorded by the readout are counted.")
        for percent in (20,30):
            k=math.ceil(len(rows)*percent/100)
            for key in ("rankModel","rankFlat"):
                subset=[r for r in rows if r[key]<=k and r['code'] in matched]
                hits=sum(matched[r["code"]]["margin"]<=r["threshold"] for r in subset)
                print(percent,key,"hits",hits,"known",len(subset),"slots",k)

if __name__=="__main__":
    for file in (sys.argv[1:] or ["var/research-v43-train.sqlite","var/research-v42-train.sqlite"]):
        verify(Path(file))
