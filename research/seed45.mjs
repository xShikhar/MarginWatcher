// Import only public source references and ranked excerpts into the local worker.
// Never import user accounts, scores, or changes to existing company filings.
import { DatabaseSync } from 'node:sqlite'
import { execFileSync } from 'node:child_process'
import { digest } from '../server/exchange.mjs'
const db = new DatabaseSync('var/study45/exposures45.sqlite', { readOnly: true, timeout: 10000 })
const data = Buffer.from(
  JSON.stringify({
    annual: db.prepare('select * from annual45').all(),
    docs: db.prepare('select * from docs45').all(),
  }),
)
db.close()
const code = [
  "import {DatabaseSync} from 'node:sqlite'",
  "import {readFileSync} from 'node:fs'",
  "import {digest} from './server/exchange.mjs'",
  "import {exposureTables,reportLink} from './server/exposure.mjs'",
  "import {isTranscriptUrl} from './server/signal-store.mjs'",
  "const input=readFileSync(0); if(digest(input)!==process.argv[1])throw Error('Digest mismatch')",
  "const {annual,docs}=JSON.parse(input); const db=new DatabaseSync('/data/signals43.sqlite',{timeout:10000});exposureTables(db)",
  "const insert=db.prepare('INSERT INTO docs45 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(link) DO UPDATE SET state=excluded.state,checked=excluded.checked,retry=excluded.retry,attempts=excluded.attempts,hash=excluded.hash,pages=excluded.pages,payload=excluded.payload,reason=excluded.reason WHERE docs45.state IS NULL AND excluded.state IS NOT NULL AND docs45.ticker=excluded.ticker AND docs45.stamp=excluded.stamp')",
  "db.exec('BEGIN IMMEDIATE')",
  "for(const r of docs){ if(!(r.kind==='annual'?reportLink(r.link,r.ticker):r.kind==='call'&&isTranscriptUrl(r.link)) || r.stamp>Date.now())throw Error('Invalid filing');insert.run(r.link,r.ticker,r.name,r.isin,r.kind,r.stamp,r.state,r.checked,r.retry,r.attempts,r.hash,r.pages,r.payload,r.reason)}",
  "const add=db.prepare('INSERT OR IGNORE INTO annual45 VALUES(?,?,?,?)');for (const r of annual)add.run(r.ticker,r.checked,r.count,r.reason)",
  "db.exec('COMMIT');db.close();console.log('Seed documents',docs.length,'annual queries',annual.length)",
].join('\n')
console.log(
  execFileSync(
    'docker',
    [
      'compose',
      '-p',
      'marginwatch-app',
      'exec',
      '-T',
      'marginwatch',
      'node',
      '--input-type=module',
      '-e',
      code,
      digest(data),
    ],
    { input: data, encoding: 'utf8' },
  ),
)
