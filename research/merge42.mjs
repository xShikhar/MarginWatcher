import {DatabaseSync} from 'node:sqlite'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
// Run locally only once the independent evaluation is complete. No model
// snapshots, credentials, pending jobs or forward ledgers are copied.
const digest=x=>createHash('sha256').update(x).digest('hex')
if(process.argv[2]==='export'){
 const check=JSON.parse(readFileSync('server/evidence42.json'))
 if(digest(readFileSync('var/transfer-42.csv'))!==check.transfer.file)throw Error('Unknown audit file')
 const rows=[]
 for(const name of ['unseen','extra']){
  const db=new DatabaseSync('var/v42-'+name+'.sqlite',{readOnly:true})
  rows.push(...db.prepare("SELECT url,meta,code,report,hash FROM filings WHERE status='ready' AND revised=0").all())
  db.close()
 }
 if(rows.length!==check.accepted)throw Error('Archive changed')
 const body=JSON.stringify(rows)
 writeFileSync('var/verified-42.json',body)
 console.log(digest(body))
}else if(process.argv[2]==='apply'){
 const body=readFileSync(0)
 if(!process.argv[3]||digest(body)!==process.argv[3])throw Error('Checksum mismatch')
 const db=new DatabaseSync('/data/nse.sqlite')
 db.exec('PRAGMA busy_timeout=6000')
 const update=db.prepare("UPDATE filings SET status='ready',code=?,report=?,hash=?,error=NULL WHERE url=? AND meta=? AND status='queued' AND due<=? AND revised=0")
 let changed=0
 db.exec('BEGIN IMMEDIATE')
 try{
  for(const row of JSON.parse(body)){
   const doc=JSON.parse(row.report),meta=JSON.parse(row.meta)
   if(doc.code!==row.code||doc.ticker.toUpperCase()!==meta.symbol||doc.end!==meta.end||doc.basis!=='consolidated'||meta.link!==row.url||!/^[a-f0-9]{64}$/.test(row.hash))throw Error('Invalid filing identity')
   changed+=Number(update.run(row.code,row.report,row.hash,row.url,row.meta,Date.now()).changes)
  }
  db.exec('COMMIT')
  console.log({added:changed})
 }catch(e){db.exec('ROLLBACK');throw e}finally{db.close()}
}else throw Error('Choose export or apply')
