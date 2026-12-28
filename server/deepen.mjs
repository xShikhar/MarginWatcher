import { archiveDb, period, lastEnd } from './nse.mjs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
const db = archiveDb(join(process.env.MW_STATE || 'var/live', 'nse.sqlite'))
const max = Math.min(10000, Number(process.env.MW_HISTORY_LIMIT) || 1600)
const end = lastEnd(),
  after = period(end, -27)
const queue = db.db
  .prepare(
    "SELECT meta,status FROM filings WHERE ((status='queued' AND due<=?) OR (status='review' AND (error='No BSE code in XBRL' OR (period<'2022-06-30' AND error LIKE 'No supported%')) AND attempts=1)) AND revised=0 AND period>=? ORDER BY period DESC,published",
  )
  .all(Date.now(), after)
const history = db.db
  .prepare(
    "SELECT symbol, count(distinct period) n FROM filings WHERE status='ready' AND revised=0 GROUP BY symbol HAVING n>=5 ORDER BY n DESC,symbol",
  )
  .all()
const groups = Map.groupBy(
  queue.map((r) => ({ ...JSON.parse(r.meta), status: r.status })),
  (x) => x.symbol,
)
const list = []
for (const { symbol } of history) {
  const chosen = new Set()
  for (const x of groups.get(symbol) || []) {
    if (chosen.has(x.end) || !db.lookup(symbol, x.isin)) continue
    chosen.add(x.end)
    list.push(x)
  }
}
console.log('Eligible historical filings', list.length)
let n = 0,
  ready = 0,
  paused = false,
  failures = {}
const active = new Set()
try {
  for (const x of list) {
    if (n >= max || paused) break
    if (active.size >= 3) await Promise.race(active)
    if (x.status === 'review') {
      db.db
        .prepare(
          "update filings set status='queued',due=0 where url=? and status='review' and attempts=1",
        )
        .run(x.link)
    }
    if (!db.claim(x)) continue
    n++
    const task = db
      .collect(x)
      .then((result) => {
        if (result === 'ready') ready++
        else failures[result] = (failures[result] || 0) + 1
        if (/HTTP (429|403|5)|timeout|timed out|fetch failed/i.test(result)) paused = true
        if (n % 150 === 0 || n === 10) console.log(n, ready, failures)
      })
      .finally(() => active.delete(task))
    active.add(task)
    await sleep(570)
  }
  await Promise.all(active)
  console.log('Finished', n, ready, failures, db.stats())
} finally {
  db.close()
}
