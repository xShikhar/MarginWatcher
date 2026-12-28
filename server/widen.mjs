import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { archiveDb, period, lastEnd } from './nse.mjs'
const home = process.env.MW_STATE || 'var/live'
const market = new DatabaseSync(join(home, 'desk.sqlite'), { readOnly: true })
const order = market
  .prepare(
    "SELECT symbol FROM prices WHERE day IN (SELECT day FROM sessions ORDER BY day DESC LIMIT 21) GROUP BY symbol ORDER BY sum(json_extract(info,'$.value')) DESC",
  )
  .all()
market.close()
const a = archiveDb(join(home, 'nse.sqlite'))
const known = new Set(
  a.db
    .prepare("SELECT DISTINCT symbol FROM filings WHERE status='ready'")
    .all()
    .map((x) => x.symbol),
)
const rows = a.db
  .prepare(
    "SELECT meta FROM filings WHERE status='queued' AND revised=0 AND period>=? AND due<=? ORDER BY period DESC,published",
  )
  .all(period(lastEnd(), -1), Date.now())
  .map((x) => JSON.parse(x.meta))
const groups = Map.groupBy(rows, (x) => x.symbol)
let tried = 0,
  ready = 0,
  failures = 0
const limit = Math.min(2000, Math.max(1, Number(process.env.MW_HISTORY_LIMIT) || 500))
try {
  for (const { symbol } of order) {
    if (known.has(symbol) || !groups.has(symbol)) continue
    const x = groups.get(symbol)[0]
    if (!a.claim(x)) continue
    tried++
    const result = await a.collect(x)
    if (result === 'ready') {
      known.add(symbol)
      ready++
    }
    if (/HTTP (403|429)|timeout|timed out|fetch failed/i.test(result)) break
    failures = /HTTP 5/.test(result) ? failures + 1 : 0
    if (failures > 2 || tried >= limit) break
    if (tried % 100 === 0) console.log('Tried', tried, 'validated', ready)
    await pause(550)
  }
  console.log('Complete', tried, 'validated', ready, a.stats())
} finally {
  a.close()
}
