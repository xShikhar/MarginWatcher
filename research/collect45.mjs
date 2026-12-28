// Stage a limited initial sample locally. The service continues after installation.
import {
  analyser,
  exposureTables,
  indexAnnual,
  inspectSource,
  queueSource,
} from '../server/exposure.mjs'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as pause } from 'node:timers/promises'
const dir = 'var/study45/'
const ledger = new DatabaseSync(dir + 'exposures45.sqlite')
ledger.exec('PRAGMA busy_timeout=8000;PRAGMA journal_mode=WAL')
exposureTables(ledger)
const list = JSON.parse(readFileSync(dir + 'filings.json'))
const bySource = new Map(list.map((x) => [x.link, x]))
const data = await (
  await fetch((process.env.TEST_URL || 'http://127.0.0.1:4173') + '/api/v1/signals')
).json()
const universe = data.rows
  .map((x, i) => {
    const t = bySource.get(x.source),
      r = data.review.rows[i]
    if (!t || !r) return
    const industry = r.proxyLabel?.sector || r.classification?.sector || ''
    const score =
      (/(?:tyres|cables|textile|cotton|plastic|cement|gems|electrical|fertil|paints|personal|food|auto components)/i.test(
        industry,
      )
        ? 3
        : 0) +
      (r.factors.guidance?.matched ? 1 : 0) +
      Math.min(0.95, (t.facts.materials || 0) / t.facts.sales)
    return { ...t, score, industry, cutoff: x.cutoff }
  })
  .filter(Boolean)
  .sort((a, b) => b.score - a.score || a.ticker.localeCompare(b.ticker))
const group = Map.groupBy(universe, (x) => x.industry)
const queue = [...group.values()]
  .flatMap((a) => a.map((x, i) => ({ ...x, order: i })))
  .sort((a, b) => a.order - b.order || b.score - a.score)
const signals = new DatabaseSync('var/sealed-signals43.sqlite', { readOnly: true })
const call = signals.prepare(
  "select s.*,json_extract(q.payload,'$.hash') hash from signals s left join quotes q on s.id=q.id where s.kind='transcript' and s.symbol=? and s.isin=? and s.stamp<=? order by s.stamp desc",
)
const ai = analyser()
const seen = ledger.prepare('SELECT checked FROM annual45 WHERE ticker=?')
const find = ledger.prepare('SELECT * FROM docs45 WHERE link=? AND state IS NULL')
let done = 0
try {
  for (const target of queue.slice(0, Number(process.argv[2] || 40))) {
    if (!seen.get(target.ticker)) {
      await indexAnnual(ledger, target)
      await pause(950)
    }
    const reports = ledger
      .prepare(
        "select * from docs45 where ticker=? and kind='annual' and stamp<=? order by stamp desc",
      )
      .all(target.ticker, target.cutoff)
    const calls = call
      .all(target.ticker, target.isin, target.cutoff)
      .filter((x) => /\.pdf$/i.test(x.link))
    const thisCall = calls.find((x) => x.stamp >= Date.parse(target.published))
    for (const c of [thisCall, calls.find((x) => x.stamp < Date.parse('2025-08-01'))].filter(
      Boolean,
    ))
      queueSource(ledger, { ...c, ticker: target.ticker, name: target.issuer, kind: 'call' })
    const list = process.argv.includes('--previous')
      ? reports.slice(1, 3)
      : [
          reports[0],
          thisCall,
          reports[2] || reports[1],
          calls.find((x) => x.stamp < Date.parse('2025-08-01')),
        ]
    for (const x of list.filter(Boolean)) {
      const doc = find.get(x.link)
      if (!doc) continue
      const state = await inspectSource(ledger, doc, ai, x.hash)
      console.log(++done, target.ticker, doc.kind, new Date(doc.stamp).getUTCFullYear(), state)
      await pause(1150)
    }
  }
} finally {
  await ai.close()
  signals.close()
  ledger.close()
}
