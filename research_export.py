"""Refresh the curated Indian statement snapshot after rerunning research/build.py."""
from pathlib import Path
import csv, json, sys
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root/'research'))
from build import compare
tickers={'Apollo Tyres':'APOLLOTYRE','Asian Paints':'ASIANPAINT','Berger Paints India':'BERGEPAINT',
         'Britannia Industries':'BRITANNIA','Tata Consumer Products':'TATACONSUM','IndiGo':'INDIGO',
         'Infosys':'INFY','JSW Steel':'JSWSTEEL','Maruti Suzuki India':'MARUTI','Pidilite Industries':'PIDILITIND',
         'Reliance Industries':'RELIANCE','UltraTech Cement':'ULTRACEMCO'}
def read(src):
    with (root/'research/data'/src).open(encoding='utf-8') as fp:
        return {r['company']:r for r in csv.DictReader(fp)}
india,june=read('india.csv'),read('june.csv')
rows=compare()
for r in rows:
    company=r['company']
    r['symbol']=tickers[company]
    scale=10 if india[company]['unit']=='million' else 1
    r['june']=[float(june[company]['june_'+k])/scale for k in ('revenue','expenses','finance','cost')]
(root/'research/results/companies.json').write_text(json.dumps(rows,indent=2,allow_nan=False),encoding='utf-8')
