import { DatabaseSync } from 'node:sqlite'
import { archiveDb } from './nse.mjs'
import { digest } from './exchange.mjs'
import { setTimeout as sleep } from 'node:timers/promises'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const db = new DatabaseSync('var/research-v42-train.sqlite', { readOnly: true })
const seen = new Set()
for (const x of db.prepare("SELECT symbol,meta,report FROM filings WHERE status='ready'").all()) {
  seen.add(x.symbol)
  seen.add(JSON.parse(x.meta).isin)
  seen.add(JSON.parse(x.report).isin)
}
const rows = db
  .prepare(
    "SELECT meta FROM filings WHERE period BETWEEN '2022-12-31' AND '2026-09-30' AND revised=0 ORDER BY period,published,url",
  )
  .all()
  .map((r) => JSON.parse(r.meta))
db.close()
const eligible = []
const extra = []
for (const [symbol, group] of Map.groupBy(rows, (r) => r.symbol)) {
  if (seen.has(symbol) || group.some((x) => x.isin && seen.has(x.isin))) continue
  const items = Array.from(Map.groupBy(group, (r) => r.end).values(), (arr) => arr[0])
  const pool = group.some((x) => !/^IN[A-Z0-9]{10}$/.test(x.isin)) ? extra : eligible
  if (items.filter((r) => r.end <= '2023-12-31').length === 5)
    pool.push({ symbol, items, key: digest('mw-4.2-unseen|' + symbol) })
}
const supplement = process.argv.includes('--supplement')
if (supplement) eligible.splice(0, eligible.length, ...extra)
eligible.sort((a, b) => a.key.localeCompare(b.key))
const chosen = eligible.slice(0, 96)
const manifest = supplement ? 'var/v42-extra.json' : 'var/v42-split.json'
const selection = JSON.stringify(
  {
    eligible: eligible.length,
    selection: chosen.map((x) => ({ symbol: x.symbol, key: x.key, urls: x.items.map((y) => y.link) })),
  },
  null,
  2,
)
if (existsSync(manifest)) {
  if (readFileSync(manifest, 'utf8') !== selection) throw Error('Sample changed')
} else writeFileSync(manifest, selection, { flag: 'wx' })
const test = archiveDb(supplement ? 'var/v42-extra.sqlite' : 'var/v42-unseen.sqlite')
for (const [end, items] of Map.groupBy(
  chosen.flatMap((r) => r.items),
  (x) => x.end,
))
  test.insert(end, items)
const active = new Set()
let stop = false,
  done = 0
try {
  const queue = test.pending()
  console.log({
    eligible: eligible.length,
    selected: chosen.length,
    queue: queue.length,
    hash: digest(selection),
  })
  for (const item of queue) {
    if (active.size >= 3) await Promise.race(active)
    if (stop) break
    if (!test.claim(item)) continue
    const p = test
      .collect(item)
      .then((result) => {
        if (/HTTP (429|403|5)|timeout|timed out|fetch failed/i.test(result)) {
          stop = true
          console.log(result)
        }
        if (++done % 150 === 0) console.log('processed', done)
      })
      .finally(() => active.delete(p))
    active.add(p)
    await sleep(540)
  }
  await Promise.all(active)
  console.log({ done, stop, stats: test.stats() })
} finally {
  test.close()
}
