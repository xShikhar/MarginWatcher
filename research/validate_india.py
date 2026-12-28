"""Recompute budget metrics from exported observed outcomes and immutable ranks.

Usage from the project folder with the local app running
    python research/validate_india.py
"""
import argparse
import csv
from collections import defaultdict
from datetime import datetime, timedelta, timezone
import io
import json
from math import ceil, isclose
from pathlib import Path
from urllib.request import urlopen

BASE = 'http://127.0.0.1:4173/api/v1/'
METHODS = {'risk':'rankModel', 'legacy':'rankLegacy', 'flat':'rankFlat', 'repeat':'rankRepeat'}
NAMES = ['Earnings model', 'Original logistic', 'Last margin', 'Repeat annual change']
IST = timezone(timedelta(hours=5,minutes=30))

def fetch(resource):
    with urlopen(BASE + resource, timeout=20) as response:
        return response.read()

def csv_rows(raw):
    return list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))

def require(condition, reason):
    if not condition:
        raise ValueError(reason)

def audit(data, rows):
    e = data['evaluation']
    observed = [r for r in rows if r['observed']]
    groups = defaultdict(list)
    for r in rows:
        groups[r['target']].append(r)
        require(0 <= float(r['risk']) <= 1 and 0 <= float(r['legacyRisk']) <= 1, 'Probability range')
        if r['observed']:
            require(r['resultPublished'] > r['cutoff'], 'An outcome was known by its input cutoff')
            require((float(r['drop']) >= 2) == (r['observed'] == 'true'), 'Event threshold')
            require(r['result'].startswith('https://nsearchives.nseindia.'), 'No result URL')
        else:
            require(not r['drop'] and not r['resultPublished'], 'An unknown label was treated as known')
    require(len(observed) == e['n'] and len(groups) == len(e['folds']), 'Cohort size')
    require(sum(r['observed']=='true' for r in observed) == e['events'], 'Total events')
    for batch in groups.values():
        require(len(set(r['code'] for r in batch)) == len(batch), 'Duplicate company in cohort')
        for name,field in METHODS.items():
            require(sorted(int(r[field]) for r in batch) == list(range(1,len(batch)+1)), 'Invalid rank')
            flag = 'model' if name == 'risk' else name
            for r in batch:
                require(int(r['eligible']) == len(batch), 'Wrong denominator')
                require((int(r[field]) <= ceil(len(batch)/5)) == (r[flag]=='true'), 'Default selection')
    for name,field in [('risk','brier'),('legacyRisk','legacyBrier'),('base','baseBrier')]:
        err = sum((float(r[name]) - int(r['observed']=='true'))**2 for r in observed)/len(observed)
        require(isclose(err, e[field], abs_tol=1e-10), 'Brier score mismatch')
    for pct,study in e['study'].items():
        for window,targets in [('all',sorted(groups)),('recent',sorted(groups)[-4:])]:
            for name,field in METHODS.items():
                selected = [r for t in targets for r in groups[t] if int(r[field]) <= ceil(len(groups[t])*int(pct)/100)]
                matches = [r for r in selected if r['observed']]
                actual = dict(hits=sum(r['observed']=='true' for r in matches), reviewed=len(matches),selected=len(selected))
                require(actual == study[window]['summary'][name], 'Rank or label mismatch')

def table(e, window):
    lines = ['| Review budget | Earnings model | Original logistic | Last margin | Repeat change | Model recall |',
             '|---|---:|---:|---:|---:|---:|']
    for pct,study in e['study'].items():
        score = study[window]
        m = score['summary']
        def precision(a):
            return f"{a['hits']/a['reviewed']:.1%}" if a['reviewed'] else '—'
        recall = f"{m['risk']['hits']/score['events']:.1%}" if score['events'] else '—'
        lines.append('| ' + ' | '.join([pct+'%'] + [precision(m[k]) for k in METHODS] + [recall]) + ' |')
    return lines

def report(data,rows):
    e,c = data['evaluation'],data['counts']
    stamp = datetime.fromtimestamp(c['at']/1000, IST).strftime('%d %b %Y, %H:%M IST')
    delta = (1-e['brier']/e['legacyBrier'])*100
    lines = ['# MarginWatch 4.1 · Validation of Indian margin forecasts','',stamp+' · Local research snapshot','',
        f"{c['reports']:,} consolidated statements passed validation across {c['issuers']:,} companies. The earliest quarter ended {c['earliest']} and the latest ended {c['latest']}. Another {c['review']:,} files require review and {c['pending']:,} remain queued.",
        '', '## What is being measured?', '',
        'A company qualifies when operating margin falls by at least two percentage points from the same quarter a year earlier. For each target quarter, each method ranks the same eligible population before the later results are joined. The review budget rounds up to whole companies. Precision is the share of shortlisted companies with observed results that qualified. Recall is the share of all observed events found.',
        '',f"Across {len(e['folds'])} target quarters, {len(rows):,} company-quarter predictions had {e['n']:,} observed outcomes and {len(rows)-e['n']:,} missing outcomes. {e['events']:,} companies and quarters qualified ({e['events']/e['n']:.1%}). Missing outcomes stay outside observed denominators.",
        '', '## All retrospective quarters','', *table(e,'all'), '', '## Latest four retrospective quarters','', *table(e,'recent'),
        '', '## Probability error and uncertainty','',
        f"The earnings model scored {e['brier']:.4f} on Brier loss versus {e['legacyBrier']:.4f} for the earlier logistic model and {e['baseBrier']:.4f} for the expanding historical event rate. Relative error reduction versus the old logistic model was {delta:.1f}%.",
        '', '| Budget | Observed hits / reviewed | Unobserved picks | Gap vs last margin | Paired quarter range | Wins / ties / losses |',
        '|---|---:|---:|---:|---:|---:|']
    for pct,study in e['study'].items():
        metric=study['all']
        a,b=metric['summary']['risk'],metric['summary']['flat']
        p=metric['paired']['flat']
        low,high=p['interval'] or (float('nan'),float('nan'))
        gap=100*(a['hits']/a['reviewed']-b['hits']/b['reviewed']) if a['reviewed'] and b['reviewed'] else float('nan')
        lines.append(f"| {pct}% | {a['hits']} / {a['reviewed']} | {a['selected']-a['reviewed']} | {gap:+.2f} pp | {low:+.1f} to {high:+.1f} pp | {p['wins']} / {p['ties']} / {p['losses']} |")
    lines.extend(['','The 95% range uses 1,200 resamples of paired target quarters. It describes sensitivity to the mix of periods. An interval spanning zero is compatible with a tie. Consecutive quarters can be correlated. A narrow budget raises selectivity and can miss many actual declines.','',
      '## Recorded forecasts', ''])
    for r in e['forward']:
        lines.append(f"- The cohort for {r['target']} contains {r['eligible']} forecasts saved on {datetime.fromtimestamp(r['at']/1000, IST):%d %b %Y at %H:%M IST}. {r['known']} outcomes are available.")
    lines.extend(['','## Limits and reproducibility','',
      'Trading activity affects collection priority. Missing originals, changed identifiers, missing outcomes and survivorship can bias the sample. Historical performance is reconstructed as coverage grows. No future advantage is guaranteed. Forward outcomes are tracked separately and remain pending until qualifying statements arrive.','',
      'The independent Python check verifies rank permutations, the review budget, subsequent-result timing, event labels, hits, counts and Brier scores. It does not audit every source statement or prove historical data availability.',
      '', '[Walk-forward CSV](MarginWatch-v4.1-predictions.csv) · [Recorded forecasts CSV](MarginWatch-v4.1-forward.csv) · [Local dashboard](http://127.0.0.1:4173/#history)'])
    return '\n'.join(lines)+'\n'

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,default=Path('var/audits'))
    dest=parser.parse_args().out
    dest.mkdir(exist_ok=True,parents=True)
    for _ in range(4):
        data=json.loads(fetch('history'))
        raw=fetch('india-model.csv')
        saved=fetch('forward.csv')
        if data['counts'].get('at')==json.loads(fetch('history'))['counts'].get('at'):
            break
    else:
        raise RuntimeError('Archive changed during export')
    rows=csv_rows(raw)
    require(rows,'No predictions are ready')
    audit(data,rows)
    forward=csv_rows(saved)
    require(len(forward)==sum(r['eligible'] for r in data['evaluation']['forward']),'Forward cohort count')
    require(all(not r['published'] or r['published']>r['captured'] for r in forward),'Forward timing')
    text=report(data,rows)
    (dest/'MarginWatch-v4.1-validation.md').write_text(text,encoding='utf-8')
    (dest/'MarginWatch-v4.1-predictions.csv').write_bytes(raw)
    (dest/'MarginWatch-v4.1-forward.csv').write_bytes(saved)
    (dest/'MarginWatch-v4.1-evaluation.json').write_text(json.dumps({'counts':data['counts'],'evaluation':data['evaluation']},indent=2),encoding='utf-8')
    print('Verified',len(rows),'retrospective rows and',len(forward),'recorded forecasts')

if __name__=='__main__':
    main()
