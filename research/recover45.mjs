import { readRecords } from '../server/panel.mjs'
import { cohorts, firstReports } from '../server/indian-model.mjs'
import { DatabaseSync } from 'node:sqlite'
import { isTranscriptUrl } from '../server/signal-store.mjs'
const db = new DatabaseSync('var/sealed-signals43.sqlite', { readOnly: true })
const test = readRecords({ db: new DatabaseSync('var/study45/holdout.sqlite', { readOnly: true }) })
const pool = cohorts(firstReports(test), Date.now()).filter((x) => x.target <= '2026-09-30')
const f = db.prepare(
  "SELECT s.id,s.symbol,s.link,s.stamp,s.isin,q.payload from signals s left join quotes q using(id) where s.kind='transcript' and s.symbol=? and s.stamp between ? and ?",
)
const docs = pool.flatMap((x) =>
  f
    .all(x.past[0].ticker, Date.parse(x.past[0].published), x.cutoff)
    .map((y) => ({ ...y, eq: y.isin === x.past[0].isin })),
)
const usable = docs.filter((x) => x.eq && isTranscriptUrl(x.link))
console.log(
  pool.length,
  docs.length,
  usable.length,
  new Set(usable.map((x) => x.symbol)).size,
  usable.filter((x) => x.payload).length,
)
import { backup } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { collectQuote } from '../server/guidance.mjs'
const path = 'var/study45/extra-calls.sqlite'
if (!existsSync(path)) await backup(db, path)
const extra = new DatabaseSync(path, { timeout: 8000 })
const has = extra.prepare('select 1 from quotes where id=?')
const queue = [
  ...new Map(usable.filter((x) => !x.payload && !has.get(x.id)).map((x) => [x.id, x])).values(),
]
let done = 0,
  stop = false
const active = new Set()
console.log('Pending eligible calls', queue.length)
for (const doc of queue) {
  if (active.size >= 2) await Promise.race(active)
  if (stop) break
  const task = collectQuote(extra, doc)
    .then(() => {
      if (++done % 40 === 0) console.log(done)
    })
    .catch((err) => {
      if (/HTTP (429|403|5)|fetch failed/.test(err.message)) stop = true
      console.log('Skipped', doc.symbol, err.message)
    })
    .finally(() => active.delete(task))
  active.add(task)
  await wait(850)
}
await Promise.all(active)
console.log('Processed', done)
extra.close()
db.close()
