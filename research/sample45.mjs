import { DatabaseSync } from 'node:sqlite'
import { archiveDb } from '../server/nse.mjs'
import { digest } from '../server/exchange.mjs'
import { readRecords } from '../server/panel.mjs'
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { setTimeout as pause } from 'node:timers/promises'
const base = 'var/study45/'
mkdirSync(base, { recursive: true })
const seen = new Set()
for (const n of ['v42-split', 'v42-extra', 'v43-split'])
  for (const x of JSON.parse(readFileSync('var/' + n + '.json')).selection) seen.add(x.symbol)
const index = new DatabaseSync('var/research-v43-train.sqlite', { readOnly: true })
for (const db of [
  index,
  new DatabaseSync('var/v42-unseen.sqlite', { readOnly: true }),
  new DatabaseSync('var/v43-unseen.sqlite', { readOnly: true }),
]) {
  for (const r of readRecords({ db }))
    for (const id of [r.isin, r.ticker, r.code]) if (id) seen.add(id)
  if (db !== index) db.close()
}
const items = index
  .prepare(
    "select meta from filings where revised=0 and period between '2022-12-31' and '2026-09-30' order by period,published,url",
  )
  .all()
  .map((r) => JSON.parse(r.meta))
index.close()
const good = []
for (const [symbol, all] of Map.groupBy(items, (x) => x.symbol)) {
  if (seen.has(symbol) || all.some((x) => x.isin && seen.has(x.isin))) continue
  const group = [...Map.groupBy(all, (x) => x.end).values()].map((r) => r[0])
  if (group.filter((x) => x.end <= '2023-12-31').length !== 5) continue
  good.push({ symbol, key: digest('MW-cost45|' + symbol), group })
}
const sample = good.sort((a, b) => a.key.localeCompare(b.key)).slice(0, 90)
const manifest = JSON.stringify(
  {
    eligible: good.length,
    selection: sample.map(({ symbol, key, group }) => ({
      symbol,
      key,
      urls: group.map((x) => x.link),
    })),
  },
  null,
  2,
)
const file = base + 'selection.json'
if (!existsSync(file)) writeFileSync(file, manifest, { flag: 'wx' })
if (readFileSync(file, 'utf8') !== manifest) throw Error('Different population')
const target = archiveDb(base + 'holdout.sqlite')
const selected = sample.flatMap((x) => x.group)
for (const [end, list] of Map.groupBy(selected, (r) => r.end)) target.insert(end, list)
const queue = target.pending().sort((a, b) => a.end.localeCompare(b.end))
console.log(
  'Eligible',
  good.length,
  'sample',
  sample.length,
  'waiting',
  queue.length,
  'manifest',
  digest(manifest),
)
let n = 0,
  stop = false
const active = new Set()
for (const x of queue) {
  if (active.size >= 3) await Promise.race(active)
  if (stop) break
  if (!target.claim(x)) continue
  const task = target
    .collect(x)
    .then((result) => {
      if (/HTTP (429|403|5)|fetch failed/i.test(result)) {
        stop = true
        console.log(result)
      }
      if (++n % 150 === 0) console.log(n)
    })
    .finally(() => active.delete(task))
  active.add(task)
  await pause(535)
}
await Promise.all(active)
console.log('Processed', n)
target.close()
