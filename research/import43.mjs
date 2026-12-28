import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { spawnSync } from 'node:child_process'
import { digest } from '../server/exchange.mjs'
// Bootstrap the existing local volume after evaluation, without access to user secrets.
const evidence = JSON.parse(readFileSync('server/evidence43.json'))
const signal = readFileSync('var/sealed-signals43.sqlite')
if (
  digest(signal) !== evidence.signals ||
  digest(readFileSync('var/transfer-43.csv')) !== evidence.transfer.file
)
  throw Error('Evaluation fingerprint mismatch')
function apply(code, body) {
  const result = spawnSync(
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
      'import43',
      'apply',
      digest(body),
    ],
    { input: body, stdio: ['pipe', 'inherit', 'inherit'] },
  )
  if (result.status !== 0) throw Error('Local import stopped')
}
const db = new DatabaseSync('var/v43-unseen.sqlite', { readOnly: true })
const rows = db
  .prepare("SELECT url,meta,code,report,hash FROM filings WHERE status='ready' AND revised=0")
  .all()
db.close()
if (rows.length !== evidence.accepted) throw Error('Input archive changed')
apply(
  "import{readFileSync,writeFileSync,existsSync}from'node:fs';import{createHash}from'node:crypto';const path='/data/signals43.sqlite';const input=readFileSync(0);if(createHash('sha256').update(input).digest('hex')!==process.argv[3])throw Error('Invalid data');if(!existsSync(path)){writeFileSync(path,input,{flag:'wx',mode:0o600});console.log('Installed signal history')}else console.log('Keeping existing signal history')",
  signal,
)
apply(readFileSync('research/merge42.mjs', 'utf8'), Buffer.from(JSON.stringify(rows)))
