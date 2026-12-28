"""A filing-date-aware stress test of a watchlist. This is a US research panel."""
from pathlib import Path
import sys, json
import pandas as pd
import numpy as np

OUT=Path(__file__).resolve().parent/'results'
FIELDS='cik adsh company_name ticker sic is_financial period_end_date fiscal_quarter filing_date revenue operating_income gross_profit cost_of_revenue'.split()
LAGS=(1,4,5,8,9)
FEATURES=['gap','momentum','prior_cycle','older_momentum','level','growth','size','recent_swing','prior_swing','seasonality','prior_seasonality','risk_scale']
METHODS=['Last margin','Repeat prior YoY change','Logistic model']

def read(folder):
    paths=[folder/('mw_'+s+'_clean.parquet') for s in ('train','validation','test','recent')]
    return pd.concat([pd.read_parquet(p,columns=FIELDS) for p in paths],ignore_index=True)

def panel(f,lead=30,keep_unknown=False):
    g=f[FIELDS].copy()
    g['end']=pd.to_datetime(g.period_end_date)
    g['file']=pd.to_datetime(g.filing_date)
    g=g.loc[g.end.dt.is_quarter_end & g.file.gt(g.end) & g.fiscal_quarter.isin(['Q1','Q2','Q3'])
            & g.sic.notna() & ~g.is_financial & ~g.sic.between(6000,6799)].copy()
    g['q']=g.end.dt.to_period('Q').astype(int)
    g=g.sort_values(['file','adsh']).drop_duplicates(['cik','q'],keep='first')
    g=g[g.revenue.gt(0)&g.operating_income.notna()].copy()
    g['m']=100*g.operating_income/g.revenue
    # Only calendar-aligned second and third fiscal quarters. No annual line used as Q4.
    g=g[g.fiscal_quarter.eq('Q'+g.end.dt.quarter.astype(str))].copy()
    actual=g.loc[g.fiscal_quarter.isin(['Q2','Q3']),['cik','q','end','file','sic','m','adsh']].copy()
    if keep_unknown:
        # Create candidates from the previous quarter, even when no next result exists.
        x=g.loc[g.fiscal_quarter.isin(['Q1','Q2']),['cik','q','end']].copy()
        x['q']+=1
        x['end']=x.end+pd.offsets.QuarterEnd(1)
        x=x.merge(actual,on=['cik','q','end'],how='left',validate='1:1')
    else:
        x=actual
    x['cut']=x.end-pd.to_timedelta(lead,unit='D')
    for lag in LAGS:
        l=g[['cik','q','file','m','revenue','adsh','company_name','ticker']].copy()
        l['q']+=lag
        l.columns=['cik','q',f'file{lag}',f'm{lag}',f'r{lag}',f'adsh{lag}',f'name{lag}',f'ticker{lag}']
        x=x.merge(l,on=['cik','q'],validate='1:1')
        x=x[(x[f'file{lag}']<=x.cut)&x[f'm{lag}'].between(-50,75)&(x[f'r{lag}']>=5e7)]
    x=x.sort_values(['end','cik']).reset_index(drop=True)
    x['year']=x.end.dt.year
    x['drop']=(x.m-x.m4<=-2.0).astype(int)
    if keep_unknown:x.loc[x.m.isna(),'drop']=np.nan
    if not (x.file.isna() | (x.file>x.end)).all():raise ValueError('Invalid target date')
    return x

def design(x):
    gap=x.m1-x.m4
    momentum=x.m1-x.m5
    old=x.m4-x.m8
    earlier=x.m5-x.m9
    results=np.column_stack([gap,momentum,old,earlier,x.m4,np.log(x.r1/x.r5),np.log(x.r1),
                             abs(momentum),abs(old),x.m4-x.m5,x.m8-x.m9,abs(earlier)])
    return results

def fit(x):
    a=design(x)
    mu=a.mean(0)
    sd=a.std(0)
    sd[sd<1e-8]=1
    z=np.column_stack([np.ones(len(x)),np.clip((a-mu)/sd,-4,4)])
    weights=np.zeros(z.shape[1])
    penalty=np.eye(z.shape[1])*5
    penalty[0,0]=0
    for _ in range(60):
        prob=1/(1+np.exp(-np.clip(z@weights,-35,35)))
        h=z.T@((prob*(1-prob))[:,None]*z)+penalty
        update=np.linalg.solve(h,z.T@(prob-x['drop'].to_numpy())+penalty@weights)
        weights-=update
        if max(abs(update))<1e-8:break
    return dict(center=mu.tolist(),scale=sd.tolist(),coefficients=weights.tolist())

def score(x,model):
    z=np.clip((design(x)-model['center'])/model['scale'],-4,4)
    return 1/(1+np.exp(-np.clip(model['coefficients'][0]+z@model['coefficients'][1:],-35,35)))

def runs(x):
    train=x[(x.year>=2012)&(x.year<=2019)&(x.file<'2021-01-01')].copy()
    test=x[x.year.between(2022,2025)].copy()
    assert train.file.max()<test.cut.min()
    model=fit(train)
    test['Last margin']=test.m4-test.m1
    test['Repeat prior YoY change']=test.m5-test.m1
    test['Logistic model']=score(test,model)
    n_all=len(test)
    hits=[]
    for group,t in [('All',test),('New issuers',test[~test.cik.isin(train.cik)]),*[(str(yr),test[test.year==yr]) for yr in range(2022,2026)]]:
        if len(t)<1:continue
        for method in METHODS:
            z=t.sort_values(['q',method,'cik'],ascending=[True,False,True])
            top=z.groupby('q').cumcount()<np.ceil(z.groupby('q').q.transform('size')*.20)
            tp=int(z.loc[top,'drop'].sum())
            n=int(top.sum())
            total=int(z['drop'].sum())
            hits.append(dict(sample=group,method=method,n=len(z),firms=z.cik.nunique(),quarters=z.q.nunique(),
                             squeezed=total,review=n,hits=tp,missed=total-tp,false_alerts=n-tp,
                             base_pct=round(100*total/len(z),3),precision_pct=round(100*tp/n,3),
                             recall_pct=round(100*tp/total,3) if total else None))
    per=[]
    for date,z in test.groupby('end'):
        n=int(np.ceil(.2*len(z)))
        per.append(dict(end=str(date.date()),n=len(z),firms=z.cik.nunique(),review=n,drops=int(z['drop'].sum()),
                    **{method:int(z.sort_values([method,'cik'],ascending=[False,True]).iloc[:n]['drop'].sum()) for method in METHODS}))
    return dict(training=len(train),training_firms=train.cik.nunique(),test=n_all,
                oldest_cutoff=str(test.cut.min().date()),latest_cutoff=str(test.cut.max().date()),
                sectors=(test.sic//100).nunique(),metrics=hits,periods=per,
                features=FEATURES,model=model)

def prior_only(f,model):
    x=panel(f,keep_unknown=True)
    x=x[x.year.between(2022,2025)].copy()
    x[METHODS[0]]=x.m4-x.m1
    x[METHODS[1]]=x.m5-x.m1
    x[METHODS[2]]=score(x,model)
    rows=[]
    for method in METHODS:
        z=x.sort_values(['q',method,'cik'],ascending=[True,False,True])
        a=z[z.groupby('q').cumcount()<np.ceil(z.groupby('q').q.transform('size')*.20)]
        hits=int(a['drop'].sum())
        unknown=int(a.m.isna().sum())
        rows.append(dict(method=method,cases=len(z),missing=int(z.m.isna().sum()),
            reviewed=len(a),hits=hits,unknown=unknown,precision_min=100*hits/len(a),
            precision_max=100*(hits+unknown)/len(a)))
    return rows

def pair_costs(f,test):
    # Drill down only after revealing results. Require a separate gross-profit cross-check.
    c=f.drop_duplicates('adsh').set_index('adsh')
    c=c[(c.revenue>0)&(c.cost_of_revenue>0)&(c.gross_profit>=c.operating_income)&
        (c.gross_profit>=0)&((c.revenue-c.cost_of_revenue-c.gross_profit).abs()<=c.revenue*.0001)]
    for suffix in ('','4'):
        for short,col in [('bill','cost_of_revenue'),('sales','revenue')]:
            test[short+suffix]=test['adsh'+suffix].map(c[col])/1e6
    fields=['sales','bill','sales4','bill4']
    test.loc[test[fields].isna().any(axis=1),fields]=np.nan
    return int(test.bill.notna().sum())

def budget_results(test):
    rows=[]
    for b in (5,10,15,20,25,30,40,50):
        for i,name in enumerate(METHODS):
            ordered=test['order'+str(i)]
            cutoff=np.ceil(test.groupby('end').q.transform('size')*b/100)
            top=test[ordered<=cutoff]
            for key,g in [('All',top),*list(top.groupby('end'))]:
                hits=int(g['drop'].sum())
                total=int((test if key=='All' else test[test.end==key])['drop'].sum())
                rows.append(dict(budget_pct=b,method=name,period='All' if key=='All' else str(key.date()),
                    reviewed=len(g),hits=hits,false_alerts=len(g)-hits,missed=total-hits,
                    precision_pct=100*hits/len(g),recall_pct=100*hits/total))
    pd.DataFrame(rows).to_csv(OUT/'review_budgets.csv',index=False)

def main(folder):
    f=read(folder)
    OUT.mkdir(exist_ok=True)
    d=panel(f)
    result=runs(d)
    result['input_rows']=len(f)
    result['sensitivity']=runs(panel(f,lead=45))['metrics'][:3]
    result['prior_only']=prior_only(f,result['model'])
    pd.DataFrame(result['prior_only']).to_csv(OUT/'prior_only.csv',index=False)
    test=d.loc[d.year.between(2022,2025)].copy()
    result['cost_pairs']=pair_costs(f,test)
    print('Cost comparisons:',result['cost_pairs'])
    (OUT/'dated.json').write_text(json.dumps(result,indent=2,allow_nan=False))
    test['model']=score(test,result['model'])
    test['moved']=test.m5-test.m1
    test['gap']=test.m4-test.m1
    for j,col in enumerate(['gap','moved','model']):
        test[f'order{j}']=test.groupby('q')[col].rank(method='first',ascending=False).astype(int)
    budget_results(test)
    for name in ('cut','end','file','file1','file4'):test[name]=test[name].dt.strftime('%Y-%m-%d')
    cols='cik ticker1 name1 end cut file1 file4 file m1 m4 m5 m drop order0 order1 order2 adsh1 adsh4 adsh sales bill sales4 bill4'.split()
    test[cols].to_json(OUT/'replay.json',orient='split',index=False,double_precision=6)
    pd.DataFrame(result['metrics']).to_csv(OUT/'dated_metrics.csv',index=False)
    pd.DataFrame(result['periods']).to_csv(OUT/'by_quarter.csv',index=False)
    print(pd.DataFrame(result['metrics'][:6]).to_string(index=False))
    print(pd.DataFrame(result['sensitivity']).to_string(index=False))
    print('Training rows:',result['training'],'SIC groups:',result['sectors'])

if __name__=='__main__':main(Path(sys.argv[1]))
