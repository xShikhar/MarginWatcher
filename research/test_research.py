import json
from pathlib import Path
import unittest
import numpy as np
import pandas as pd
import build, dated

ROOT=Path(__file__).resolve().parent
class Accounting(unittest.TestCase):
    def test_cost_and_profit_reconcile(self):
        z=build.compare()
        self.assertEqual(len(z),12)
        self.assertEqual(len({r['industry'] for r in z}),10)
        self.assertEqual(sum(r['growth']>0 and r['change_pp']<0 for r in z),7)
        self.assertEqual(sum(r['change_pp']<=-2 for r in z),3)
        for r in z:
            self.assertAlmostEqual(r['margin'],100*r['profit']/r['sales'])
            self.assertAlmostEqual(r['change_pp'],r['selected_pp']+r['remaining_pp'])
            self.assertAlmostEqual(r['profit']-r['prev_profit'],sum(r[k+'_effect'] for k in ['sales','selected','remaining']))
            self.assertTrue(0<=r['june_share']<=100)
    def test_apollo_units(self):
        a=next(x for x in build.compare() if x['company']=='Apollo Tyres')
        self.assertAlmostEqual(a['sales'],7968.15)
        self.assertAlmostEqual(a['profit'],474.734)
        self.assertAlmostEqual(a['change_pp'],-3.37212,places=5)
        self.assertAlmostEqual(a['june_share'],100*40895.95/73977.90)

def synthetic():
    end=pd.Timestamp('2025-09-30')
    rows=[]
    for i in (0,*dated.LAGS):
        dt=end-pd.offsets.QuarterEnd(i)
        rows.append(dict(cik=123,adsh=str(i),company_name='Test',ticker='T',period_end_date=dt,
             filing_date=dt+pd.Timedelta(days=35),sic=2300,is_financial=False,fiscal_quarter='Q'+str(dt.quarter),
             revenue=100e6,operating_income=(4 if i==0 else 6)*1e6,gross_profit=40e6,cost_of_revenue=60e6))
    return pd.DataFrame(rows)

class Timing(unittest.TestCase):
    def test_exact_boundary(self):
        x=synthetic()
        y=dated.panel(x)
        self.assertEqual(y['drop'].to_list(),[1])
        for lag in dated.LAGS:
            ix=x.adsh==str(lag)
            x.loc[ix,'filing_date']=y.cut.iloc[0]
            self.assertEqual(len(dated.panel(x)),1)
            x.loc[ix,'filing_date']+=pd.Timedelta(days=1)
            self.assertTrue(dated.panel(x).empty)
            x=synthetic()
    def test_future_values_do_not_affect_features(self):
        f=synthetic()
        x=dated.panel(f)
        f.loc[0,'operating_income']=50e6
        y=dated.panel(f)
        self.assertNotEqual(x['drop'].iloc[0],y['drop'].iloc[0])
        np.testing.assert_array_equal(dated.design(x),dated.design(y))
    def test_prior_only_keeps_missing(self):
        f=synthetic().iloc[1:]
        self.assertTrue(dated.panel(f).empty)
        x=dated.panel(f,keep_unknown=True)
        self.assertEqual(len(x),1)
        self.assertTrue(x['drop'].isna().all())
    def test_amendment(self):
        f=synthetic()
        amendment=f.iloc[[1]].copy()
        amendment['filing_date']+=pd.Timedelta(days=2)
        amendment['operating_income']=99e6
        a=dated.panel(pd.concat([amendment,f],ignore_index=True))
        self.assertEqual(a.m1.iloc[0],6)
    def test_unreconciled_cost_hidden(self):
        f=synthetic()
        a=dated.panel(f)
        self.assertEqual(dated.pair_costs(f,a),1)
        f.loc[0,'gross_profit']+=1e6
        self.assertEqual(dated.pair_costs(f,a),0)
        self.assertTrue(a.bill.isna().all())

class Published(unittest.TestCase):
    def test_results(self):
        d=json.loads((ROOT/'results/dated.json').read_text())
        t=pd.read_json(ROOT/'results/replay.json',orient='split')
        self.assertEqual(len(t),8133)
        self.assertEqual(t.cik.nunique(),1386)
        self.assertEqual(t.bill.notna().sum(),3743)
        self.assertEqual(t.end.nunique(),8)
        self.assertFalse(t.duplicated(['end','cik']).any())
        self.assertTrue(((t.file>t.end)&(t.file1<=t.cut)&(t.file4<=t.cut)).all())
        self.assertEqual(t['drop'].sum(),2695)
        self.assertTrue(((t.m-t.m4<=-2)==t['drop']).all())
        for i,total in enumerate([1174,1066,1142]):
            key='order'+str(i)
            hits=reviews=0
            for _,z in t.groupby('end'):
                self.assertEqual(sorted(z[key]),list(range(1,len(z)+1)))
                top=z[z[key]<=np.ceil(len(z)*.20)]
                hits+=int(top['drop'].sum())
                reviews+=len(top)
            self.assertEqual((hits,reviews),(total,1630))
            self.assertEqual(hits,d['metrics'][i]['hits'])
        p=d['prior_only'][0]
        self.assertEqual(p['cases']-p['missing'],len(t))
        self.assertTrue(70<p['precision_min']<p['precision_max']<73)

if __name__=='__main__':unittest.main()
