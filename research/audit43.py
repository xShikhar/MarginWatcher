"""Verify company separation, release dates, scores and fixed-capacity selections."""
import csv, hashlib, json, math, random, sqlite3
from pathlib import Path
from datetime import datetime, timedelta
from collections import defaultdict

root=Path(__file__).resolve().parents[1]
base=root/'var'
proof=json.loads((root/'server/evidence43.json').read_text())
def stamp(x):
    return datetime.fromisoformat(x.replace('Z','+00:00'))
def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()
for path,expected in json.loads((root/'research/seal43.json').read_text())['signature']['files'].items():
    assert sha(root/path)==expected,path
assert sha(base/'sealed-signals43.sqlite')==proof['signals']
seen=set()
sensitivity={}
for name,path in [('development','research-v43-train'),('transfer','v43-unseen')]:
    db=sqlite3.connect((base/(path+'.sqlite')).as_uri()+'?mode=ro',uri=True)
    docs={}
    for url,pub,meta,doc,rev in db.execute("select url,published,meta,report,revised from filings where status='ready'"):
        x=json.loads(doc)
        ids=(x['code'],x['ticker'],x.get('isin') or json.loads(meta).get('isin'))
        if name=='development':seen.update(v for v in ids if v)
        f=x['facts']
        margin=100*(f['sales']-f['expenses']+f['finance'])/f['sales']
        assert abs(margin-x['margin'])<1e-7
        docs[url]=(ids,stamp(pub),x['end'],margin,rev)
    db.close()
    source=base/(name+'-43.csv')
    assert sha(source)==proof[name]['file']
    rows=list(csv.DictReader(source.open(encoding='utf8')))
    batches=defaultdict(list)
    for r in rows:
        ids,pub,end,c,rev=docs[r['source']]
        identity,prior,then,m,amended=docs[r['reference']]
        assert ids==identity and ids[0]==r['code'] and ids[2] and not rev and not amended
        if name=='transfer':assert not seen.intersection(ids)
        cutoff=stamp(r['cutoff'])
        assert cutoff==stamp(end+'T00:00:00+05:30')+timedelta(days=71,milliseconds=-1)
        assert max(pub,prior,stamp(r['lastEvidence']))<=cutoff
        assert abs(m-2-float(r['threshold']))<1e-7
        assert abs(m-c-float(r['flatScore']))<1e-7
        score=math.asinh(float(r['seasonalScore']))+sum(float(r[k]) for k in ['commodity','guidance','sector','market','notices'])
        assert abs(score-float(r['score']))<1e-9
        if r['result']:
            company,released,target,actual,revision=docs[r['result']]
            assert target==r['target'] and released>cutoff and not revision and company==ids
            assert abs(m-actual-float(r['drop']))<1e-7
            assert (r['observed']=='true')==(float(r['drop'])>=2)
        else:assert not r['observed']
        batches[r['target']].append(r)
    for b in batches.values():
        for field,value in [('rank43','score'),('rankFlat','flatScore'),('rank42','seasonalScore')]:
            for i,r in enumerate(sorted(b,key=lambda row:(-float(row[value]),row['code'])),1):
                assert len(b)==int(r['eligible']) and i==int(r[field])
    for p in [5,10,20,30]:
        book=proof[name]['budgets'][str(p)]
        counts={r['code']:[0,0,0,0] for r in rows}
        for i,(field,method) in enumerate([('rank43','candidate'),('rankFlat','flat'),('rank42','seasonal')]):
            selected=[r for r in rows if int(r[field])<=math.ceil(int(r['eligible'])*p/100)]
            known=[r for r in selected if r['observed']]
            hits=sum(r['observed']=='true' for r in known)
            assert book[method]==dict(selected=len(selected),reviewed=len(known),hits=hits)
            if i<2:
                for r in known:
                    counts[r['code']][i*2]+=int(r['observed']=='true')
                    counts[r['code']][i*2+1]+=1
        if p in [20,30]:
            cluster=list(counts.values())
            rng=random.Random(202643)
            diffs=[]
            for _ in range(2000):
                h,n,a,b=map(sum,zip(*rng.choices(cluster,k=len(cluster))))
                if n*b:diffs.append(100*(h/n-a/b))
            diffs.sort()
            sensitivity[name+str(p)]=[round(diffs[int(len(diffs)*k)],2) for k in [.025,.975]]
    print(name,len(batches),'quarters',len(rows),'rows verified')
print('Resampling issuers, pp',sensitivity)
(base/'sensitivity43.json').write_text(json.dumps(sensitivity))
