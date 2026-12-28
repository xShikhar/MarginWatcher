import {DatabaseSync} from 'node:sqlite'
import {readFileSync,writeFileSync} from 'node:fs'
import {readRecords} from '../server/panel.mjs'
import {evaluate} from '../server/indian-model.mjs'
import {digest} from '../server/exchange.mjs'
const fixed=Date.parse('2026-12-27T12:36:00Z')
const load=path=>{
 const db=new DatabaseSync('var/'+path+'.sqlite',{readOnly:true})
 try {return readRecords({db}).sort((a,b)=>a.link.localeCompare(b.link))}
 finally{db.close()}
}
const dev=load('research-v42-train')
const hash=o=>digest(JSON.stringify(o))
const paths=['research/PROTOCOL-42.md','research/validate42.mjs','server/indian-model.mjs','server/ensemble.mjs','server/challenger.mjs','server/review-budget.mjs','server/nse.mjs','server/transfer-sample.mjs','var/v42-split.json','var/v42-extra.json']
const fingerprints={archive:hash(dev),files:Object.fromEntries(paths.map(p=>[p,digest(readFileSync(p))]))}
const lock='research/seal42.json'
if(process.argv.includes('--seal')){
 writeFileSync(lock,JSON.stringify({sealed:new Date().toISOString(),fingerprints},null,2),{flag:'wx'})
 console.log('Sealed',hash(fingerprints),dev.length)
 process.exit(0)
}
const sealed=JSON.parse(readFileSync(lock))
if(hash(sealed.fingerprints)!==hash(fingerprints))throw Error('Changed development inputs or scoring protocol')
const manifests=paths.slice(-2).flatMap(p=>JSON.parse(readFileSync(p)).selection)
const links=new Set(manifests.flatMap(m=>m.urls))
const held=[...load('v42-unseen'),...load('v42-extra')]
if(held.some(x=>!links.has(x.link)))throw Error('Unregistered filing')
const identities=r=>[r.code,r.ticker,r.isin].filter(Boolean)
const seen=new Set(dev.flatMap(identities))
const collision=new Set(held.filter(r=>identities(r).some(x=>seen.has(x))).flatMap(identities))
const test=held.filter(r=>!identities(r).some(x=>collision.has(x)))
if(test.some(r=>identities(r).some(x=>seen.has(x))))throw Error('Contaminated transfer')
function study(testRows,label){
 const result=evaluate(dev,fixed,new Map(),testRows)
 const inputs=testRows||dev
 const entities=new Map(inputs.map(r=>[r.link,r.ticker]))
 const audit=result.predictions.map(p=>({ticker:entities.get(p.source),code:p.code,target:p.target,cutoff:new Date(p.cutoff).toISOString(),training:p.training,eligible:p.eligible,rankChallenge:p.rankChallenge,rankModel:p.rankModel,rankFlat:p.rankFlat,rankRepeat:p.rankRepeat,score:p.challengeScore,threshold:p.threshold,drop:p.drop,observed:p.observed,resultPublished:p.resultPublished,source:p.source,reference:p.reference,result:p.result}))
 const quote=x=>'"'+(typeof x==='string'&&/^\s*[=+\-@]/.test(x)?"'":'')+String(x??'').replaceAll('"','""')+'"'
 const csv=[Object.keys(audit[0]).join(','),...audit.map(r=>Object.values(r).map(quote).join(','))].join('\r\n')
 writeFileSync('var/'+label+'-42.csv',csv)
 const budgets={}
 for(const pct of [5,10,20,30]){
   const v=result.trial[pct],a=v.all.summary.risk,b=v.all.summary.flat,d=v.all.paired.flat
   const pctDiff=100*(a.hits/a.reviewed-b.hits/b.reviewed)
   const pass=a.hits>b.hits&&pctDiff>0&&d.wins>d.losses&&d.interval!==null&&d.interval[0]>0
   budgets[pct]={candidate:a,flat:b,original:result.study[pct].all.summary.risk,delta:pctDiff,pass,...d,quarters:v.folds.map(f=>({target:f.target,candidate:f.metrics.risk,flat:f.metrics.flat}))}
   console.log(label,pct,a.hits+'/'+a.reviewed,b.hits+'/'+b.reviewed,pctDiff.toFixed(2),d.interval?.map(n=>n.toFixed(2)),d.wins,d.ties,d.losses,pass)
 }
 return {file:digest(csv),rows:audit.length,n:result.n,events:result.events,quarters:result.folds.length,issuers:new Set(audit.map(x=>x.code)).size,observedIssuers:new Set(audit.filter(r=>r.observed!==null).map(x=>x.code)).size,pass:budgets[20].pass&&budgets[30].pass,budgets}
}
const report={sealed:sealed.sealed,seal:hash(fingerprints),tested:new Date().toISOString(),snapshot:new Date(fixed).toISOString(),selected:manifests.length,requested:links.size,accepted:held.length,overlapRemoved:held.length-test.length,heldHash:hash(test),development:study(null,'development'),transfer:study(test,'transfer')}
writeFileSync('server/evidence42.json',JSON.stringify(report,null,2))
console.log(report.transfer.issuers,report.transfer.n,'observed',report.transfer.events,'events. Qualified:',report.transfer.pass)
