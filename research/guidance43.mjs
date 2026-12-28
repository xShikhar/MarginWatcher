import { signalDB, day, dateIST } from '../server/signal-store.mjs'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { readRecords } from '../server/panel.mjs'
import { cohorts, firstReports } from '../server/indian-model.mjs'
import { quoteQueue, collectQuote } from '../server/guidance.mjs'
import { setTimeout as wait } from 'node:timers/promises'
const db = signalDB('var/signals43.sqlite')
const dev = new DatabaseSync('var/research-v43-train.sqlite', { readOnly: true })
const records = readRecords({ db: dev })
dev.close()
const held = new Set(JSON.parse(readFileSync('var/v43-split.json')).selection.map((x) => x.symbol))
const ranges = Map.groupBy(cohorts(firstReports(records)), (r) => r.past[0].ticker)
let done = 0,
  empty = 0
const devOnly = process.argv.includes('--dev')
const cap = Number(process.env.MW_DOCS) || (devOnly ? 440 : 650)
try {
  while (done < cap && empty < 5) {
    const list = quoteQueue(db).filter(
      (x) =>
        (held.has(x.symbol) && dateIST(x.stamp) >= '2024-01-01') ||
        (ranges
          .get(x.symbol)
          ?.some(
            (r) =>
              r.cutoff >= x.stamp &&
              x.stamp >= Date.parse(r.past[0].published) &&
              x.isin === r.past[0].isin,
          ) &&
          (x.id[0] < '3' || (dateIST(x.stamp) >= '2026-10-01' && x.id[0] < '8'))),
    )
    if (devOnly)
      for (let k = list.length - 1; k >= 0; k--) if (held.has(list[k].symbol)) list.splice(k, 1)
    list.sort(
      (a, b) => Number(held.has(b.symbol)) - Number(held.has(a.symbol)) || a.id.localeCompare(b.id),
    )
    if (!list.length) {
      empty++
      await wait(10000)
      continue
    }
    empty = 0
    for (const row of list.slice(0, 32)) {
      if (done >= cap) break
      try {
        await collectQuote(db, row)
      } catch (e) {
        console.log('Paused', e.message)
        done = cap
        break
      }
      if (++done % 50 === 0) console.log('Checked', done)
      await wait(devOnly ? 650 : 850)
    }
  }
} finally {
  db.close()
}
