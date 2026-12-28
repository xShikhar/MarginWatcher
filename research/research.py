"""Screen Indian sample availability and replay US margin forecasts. No cross-country pooling."""
from pathlib import Path
import sys,json
import pandas as pd
import numpy as np

ROOT=Path(__file__).resolve().parent
OUT=ROOT/'results'

def coverage(inc):
    valid=inc.loc[(inc.revenue_inr>0) & inc.ebitda_inr.notna()].copy()
    c=valid.loc[valid.basis.eq('consolidated')].copy()
    c['q']=pd.PeriodIndex(c.quarter_end,freq='Q').astype(int)
    if c.duplicated(['company_name','q']).any(): raise ValueError('Check duplicates')
    def size(z):
        return {'rows':len(z),'names':int(z.company_name.nunique())}
    ys=c.merge(c.assign(q=c.q+4),on=['company_name','q'],suffixes=('','_old'))
    same=c.loc[pd.to_datetime(c.report_date)<=pd.to_datetime(c.quarter_end)]
    return dict(raw=size(inc),positive_sales_with_EBITDA=size(valid),consolidated=size(c),
                same_or_earlier_report_date=size(same),year_comparisons=size(ys),
                eight_or_more=int((c.groupby('company_name').size()>=8).sum()),
                continuous_eight=sum(all((x,q-i) in setkeys for i in range(8))
                     for setkeys in [set(zip(c.company_name,c.q))] for x,q in setkeys))

def eligible(frame,lag):
    # Retain regular calendar quarter ends only. Avoid 52/53-week stub alignment problems.
    f=frame.copy()
    f['end']=pd.to_datetime(f.period_end)
    f['q']=f.end.dt.to_period('Q').astype(int)
    f=f.loc[f.end.dt.is_quarter_end & (f.revenue_usd>0) & f.operating_income_usd.notna()
            & f.sic.notna() & ~f.sic.between(6000,6799) & f.sector.ne('')
            & ~f.sector.isin(['Banks','Credit & lending','Blank-check (SPAC)','Insurance','REITs','Securities & brokerage'])].copy()
    f['m']=100*f.operating_income_usd/f.revenue_usd
    if f.duplicated(['cik','q']).any():raise ValueError('Issuer repeated')
    rows=f[['cik','q','end','sector','m','q4_derived']].copy()
    for k in range(lag,9):
        z=f[['cik','q','m','revenue_usd']].copy()
        z['q']+=k
        z=z.rename(columns={'m':f'm{k}','revenue_usd':f'r{k}'})
        rows=rows.merge(z,on=['cik','q'],how='inner',validate='1:1')
        # Eligibility uses lagged values only. Keep negative profits.
        rows=rows.loc[(rows[f'r{k}']>=50e6) & rows[f'm{k}'].between(-50,75)]
    return rows.sort_values(['end','cik']).reset_index(drop=True)

def features(d,lag):
    latest=d[f'm{lag}'].to_numpy()
    yr=d.m4.to_numpy()
    four=d[[f'm{i}' for i in range(lag,lag+4)]].to_numpy()
    avg=four.mean(1)
    changes=np.column_stack([d[f'm{i}']-d[f'm{i+4}'] for i in range(lag,5)])
    x=np.column_stack([np.ones(len(d)),latest-yr,avg-yr,d.m8-yr,changes.mean(1),
                       changes[:,0],np.log(d[f'r{lag}']/d[f'r{lag+4}']),four.std(1)])
    return x,{'Last observed':latest,'Same quarter last year':yr,
              'Four-quarter average':avg,'Equal blend':.5*(latest+yr)}

def forecasts(d,lag):
    x,p=features(d,lag)
    train=(d.end.dt.year<=2022).to_numpy()
    if not train.any():raise ValueError('Missing training history')
    y=(d.m-d.m4).to_numpy()
    # Limit extreme training changes. The error on unseen outcomes remains uncapped.
    coef=np.linalg.lstsq(x[train],np.clip(y[train],-15,15),rcond=None)[0]
    p['Pooled regression']=d.m4.to_numpy()+x@coef
    return p,coef

def compare(frame,lag):
    d=eligible(frame,lag)
    pred,coef=forecasts(d,lag)
    for key,val in pred.items():d[key]=val
    train=d.loc[d.end.dt.year<=2022]
    test=d.loc[d.end.dt.year.between(2024,2025)].copy()
    test['fall']=test.m-test.m4<=-2
    tab=[]
    for label,t in [('All',test),('2024',test.loc[test.end.dt.year==2024]),
                    ('2025',test.loc[test.end.dt.year==2025]),('Excluding derived Q4 targets',test.loc[~test.q4_derived]),
                    ('Unseen issuers',test.loc[~test.cik.isin(train.cik)])]:
        if t.empty:continue
        for key in pred:
            e=(t[key]-t.m).abs()
            review=hits=None
            if key!='Same quarter last year':
                ranked=t.assign(projected=t[key]-t.m4).sort_values(['q','projected','cik'])
                take=ranked.groupby('q').cumcount() < np.ceil(ranked.groupby('q').q.transform('size')*.2)
                review=int(take.sum())
                hits=int(ranked.loc[take,'fall'].sum())
            tab.append(dict(lag=lag,sample=label,method=key,observations=len(t),issuers=t.cik.nunique(),
                sectors=t.sector.nunique(),quarters=t.q.nunique(),mae_pp=round(float(e.mean()),4),
                median_error_pp=round(float(e.median()),4),all_drops=int(t.fall.sum()),
                review=review,hits=hits,precision_pct=round(100*hits/review,3) if review else None))
    return dict(lag=lag,training_rows=len(train),training_issuers=train.cik.nunique(),coefficients=coef.tolist(),
                tests=tab,sectors=sorted(test.sector.unique().tolist()))

def build(folder):
    inc=pd.read_parquet(folder/'mw_quarters.parquet')
    us=pd.read_parquet(folder/'mw_us.parquet')
    study=dict(india=coverage(inc),us=[compare(us,k) for k in (1,2)])
    OUT.mkdir(exist_ok=True)
    (OUT/'evidence.json').write_text(json.dumps(study,indent=2,allow_nan=False))
    df=pd.DataFrame([t for group in study['us'] for t in group['tests']])
    df.to_csv(OUT/'benchmarks.csv',index=False)
    print(study['india'])
    print(df.loc[df['sample']=='All'].to_string(index=False))

if __name__=='__main__':
    build(Path(sys.argv[1]))
