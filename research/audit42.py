"""Independently verify the sealed JS exports against the dated SQLite filings."""
from pathlib import Path
from hashlib import sha256
import csv
import json
import math
import random
import sqlite3
from collections import defaultdict
from datetime import datetime, timedelta, timezone

root = Path(__file__).resolve().parent.parent
raw = root / 'var'
evidence = json.loads((root / 'server/evidence42.json').read_text())
seal = json.loads((root / 'research/seal42.json').read_text())
for name, expected in seal['fingerprints']['files'].items():
    assert sha256((root / name).read_bytes()).hexdigest() == expected, name


def sources(*paths):
    index = {}
    for path in paths:
        con = sqlite3.connect((raw / (path + '.sqlite')).as_uri() + '?mode=ro', uri=True)
        for url, pub, body, rev, meta in con.execute(
                "SELECT url,published,report,revised,meta FROM filings WHERE status='ready'"):
            f = json.loads(body)
            key = f['code'], f['ticker'], f.get('isin') or json.loads(meta).get('isin')
            money = f['facts']
            margin = 100 * (money['sales'] - money['expenses'] + money['finance']) / money['sales']
            assert math.isclose(f['margin'], margin, abs_tol=1e-7)
            index[url] = key, f['end'], datetime.fromisoformat(pub.replace('Z', '+00:00')), margin, rev
        con.close()
    return index


dev = sources('research-v42-train')
test = sources('v42-unseen', 'v42-extra')
seen = {item for record in dev.values() for item in record[0] if item}
assert not set(dev) & set(test)
report = {}
for sample, source in [('development', dev), ('transfer', test)]:
    path = raw / (sample + '-42.csv')
    trial = evidence[sample]
    assert sha256(path.read_bytes()).hexdigest() == trial['file']
    rows = list(csv.DictReader(path.open(encoding='utf8', newline='')))
    if sample == 'transfer':
        cases = [dict(
            ticker=r['ticker'], code=r['code'], target=r['target'], eligible=int(r['eligible']),
            trial=int(r['rankChallenge']), flat=int(r['rankFlat']), threshold=float(r['threshold']),
            drop=float(r['drop']) if r['drop'] else None, reference=r['reference'], source=r['source'],
            result=r['result'], cutoff=r['cutoff'], published=r['resultPublished']
        ) for r in rows]
    groups = defaultdict(list)
    codes = set()
    for r in rows:
        company, end, date, margin, rev = source[r['source']]
        prior, ref, old, hurdle, revised = source[r['reference']]
        cutoff = datetime.fromisoformat(r['cutoff'].replace('Z', '+00:00'))
        assert cutoff == datetime.fromisoformat(end + 'T00:00:00+05:30') + timedelta(days=71, milliseconds=-1)
        assert date <= cutoff and old <= cutoff and not rev and not revised
        assert prior == company and company[0] == r['code'] and company[2]
        assert int(ref[:4]) == int(r['target'][:4])-1 and ref[4:] == r['target'][4:]
        assert abs(hurdle - 2 - float(r['threshold'])) < 1e-7
        if sample == 'transfer':
            assert not seen.intersection(company)
        if r['result']:
            identity, target, released, actual, amended = source[r['result']]
            assert not amended and identity == company and target == r['target'] and released > cutoff
            assert released == datetime.fromisoformat(r['resultPublished'].replace('Z', '+00:00'))
            assert abs(hurdle - actual - float(r['drop'])) < 1e-7
            assert (r['observed'] == 'true') == (float(r['drop']) >= 2)
        else:
            assert r['observed'] == ''
        r['gap'] = hurdle - margin
        groups[r['target']].append(r)
        codes.add(r['code'])
    assert len(rows) == trial['rows'] and len(codes) == trial['issuers']
    for group in groups.values():
        for key, value in [('rankFlat','gap'),('rankChallenge','score')]:
            for i,r in enumerate(sorted(group,key=lambda row:(-float(row[value]),row['code'])),1):
                assert len(group) == int(r['eligible']) and i == int(r[key])
    for pct in (5,10,20,30):
        method = trial['budgets'][str(pct)]
        counts = defaultdict(lambda:[0,0,0,0])
        for k,(rank, name) in enumerate([('rankChallenge','candidate'),('rankFlat','flat'),('rankModel','original')]):
            chosen = [r for r in rows if int(r[rank]) <= math.ceil(int(r['eligible'])*pct/100)]
            known = [r for r in chosen if r['observed']]
            hits = sum(r['observed']=='true' for r in known)
            assert method[name] == dict(hits=hits,reviewed=len(known),selected=len(chosen))
            if k < 2:
                for r in known:
                    counts[r['code']][2*k] += int(r['observed']=='true')
                    counts[r['code']][2*k+1] += 1
        if pct not in (20,30):
            continue
        # Resample entire company histories with ranks fixed. This checks a different
        # dependence structure from the quarter bootstrap and is descriptive only.
        rng = random.Random(42622)
        cluster = [counts[code] for code in sorted(codes)]
        draws = []
        for _ in range(2000):
            h,n,hb,nb = map(sum,zip(*rng.choices(cluster,k=len(cluster))))
            if n and nb:
                draws.append(100*(h/n-hb/nb))
        draws.sort()
        report[sample+str(pct)] = [round(draws[int(len(draws)*p)],2) for p in (.025,.975)]
    print(sample,len(groups),'quarters',len(rows),'rows verified')
print('Issuer resampling sensitivity (pp)',report)
(raw/'cluster42.json').write_text(json.dumps(report))
(root/'server/transfer42.json').write_text(json.dumps(dict(file=evidence['transfer']['file'],cases=cases),separators=(',',':')),encoding='utf-8')
