"""Build the portable dashboard from checked filing rows and published aggregate experiments."""
import sqlite3, csv, json
from pathlib import Path
from math import isclose, isfinite
ROOT=Path(__file__).resolve().parent

def compare():
    db=sqlite3.connect(':memory:')
    db.row_factory=sqlite3.Row
    try:
        db.execute('''CREATE TABLE filings(
            company TEXT PRIMARY KEY,industry TEXT NOT NULL,line TEXT NOT NULL,
            unit TEXT CHECK(unit IN ('crore','million')),
            revenue REAL, expenses REAL, finance REAL, cost REAL,
            old_revenue REAL,old_expenses REAL,old_finance REAL,old_cost REAL,
            source TEXT, note TEXT,
            CHECK(revenue>0 AND old_revenue>0 AND finance>=0 AND old_finance>=0),
            CHECK(cost>=0 AND old_cost>=0 AND expenses-finance>=cost AND old_expenses-old_finance>=old_cost))''')
        with (ROOT/'data/india.csv').open(encoding='utf-8',newline='') as f:
            reader=csv.reader(f)
            if next(reader)!=[x[1] for x in db.execute('PRAGMA table_info(filings)')]: raise ValueError('Unexpected columns')
            for row in reader:
                if not all(isfinite(float(x)) for x in row[4:12]) or not row[12].startswith('https://'): raise ValueError(row[0])
                db.execute('INSERT INTO filings VALUES ('+','.join('?' for x in row)+')',row)
        rows=[dict(z) for z in db.execute((ROOT/'bridge.sql').read_text())]
    finally: db.close()
    with (ROOT/'data/june.csv').open(encoding='utf-8',newline='') as f:
        june={z['company']:z for z in csv.DictReader(f)}
    for r in rows:
        j=june[r['company']]
        r['june_margin']=100*(1-(float(j['june_expenses'])-float(j['june_finance']))/float(j['june_revenue']))
        r['june_share']=100*float(j['june_cost'])/float(j['june_revenue'])
        if not isclose(r['selected_pp']+r['remaining_pp'],r['change_pp'],abs_tol=1e-9): raise ValueError('Bad margin bridge')
        if not isclose(r['profit']-r['prev_profit'],r['sales_effect']+r['selected_effect']+r['remaining_effect'],abs_tol=1e-7):
            raise ValueError('Bad profit bridge')
    return rows

def build():
    rows=compare()
    out=ROOT/'results'
    with (out/'india_bridge.csv').open('w',encoding='utf-8',newline='') as f:
        wr=csv.DictWriter(f,list(rows[0]));wr.writeheader()
        wr.writerows([{k:round(v,5) if isinstance(v,float) else v for k,v in r.items()} for r in rows])
    evidence=json.loads((out/'evidence.json').read_text(encoding='utf-8'))
    dates=json.loads((out/'dated.json').read_text(encoding='utf-8'))
    replay=json.loads((out/'replay.json').read_text(encoding='utf-8'))
    if len(replay['data'])!=dates['test']:raise ValueError('Run dated.py to refresh the test sample')
    data=json.dumps(dict(rows=rows,coverage=evidence['india'],dated=dates,replay=replay),allow_nan=False,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
    page=(ROOT/'template.html').read_text(encoding='utf-8')
    js=(ROOT/'logic.js').read_text(encoding='utf-8')+'\n'+(ROOT/'app.js').read_text(encoding='utf-8')
    (ROOT/'MarginWatch.html').write_text(page.replace('/*JS*/',js).replace('/*DATA*/',data),encoding='utf-8')
    print('Checked',len(rows),'firms in',len({r['industry'] for r in rows}),'industries')

if __name__=='__main__':build()
