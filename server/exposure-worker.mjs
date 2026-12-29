import { DatabaseSync } from 'node:sqlite'
import { workerData, parentPort } from 'node:worker_threads'
import { setTimeout as delay } from 'node:timers/promises'
import {
  exposureTables,
  indexAnnual,
  queueSource,
  inspectSource,
  costPassages,
  rankPassages,
} from './exposure.mjs'
import { backgroundModel } from './background-model.mjs'
import { day, isTranscriptUrl } from './signal-store.mjs'
import { eligibleDocs } from './source-book.mjs'

// Parse reports off the live collection thread. The shared inference worker
// ranks passages in small batches. Progress survives service restarts.
export function workQueue(db, targets, now = Date.now()) {
  const nextIndex = db.prepare('SELECT * FROM annual45 WHERE ticker=?')
  const reports = db.prepare('SELECT * FROM docs45 WHERE ticker=? AND stamp BETWEEN ? AND ?')
  const calls = db.prepare(
    "SELECT s.link,s.stamp,s.isin FROM signals s WHERE s.kind='transcript' AND s.symbol=? AND s.isin=? AND s.stamp BETWEEN ? AND ? ORDER BY s.stamp DESC LIMIT 2",
  )
  const work = new Map()
  let index
  for (const x of targets) {
    const cut = Math.min(now, x.cutoff)
    const last = nextIndex.get(x.ticker)
    if (!index && (!last || now - last.checked > (last.reason ? day : 7 * day))) index = x
    for (const c of calls.all(x.ticker, x.isin, Date.parse(x.published), cut)) {
      if (isTranscriptUrl(c.link))
        queueSource(db, { ...c, ticker: x.ticker, name: x.issuer, kind: 'call' })
    }
    for (const d of eligibleDocs(reports.all(x.ticker, cut - 455 * day, cut), x, cut)) {
      if (d.state && !(d.state === 'retry' && d.retry <= now)) continue
      if (!work.has(d.link)) work.set(d.link, d)
    }
  }
  const docs = [...work.values()]
  return {
    index,
    annual: docs.filter((d) => d.kind === 'annual'),
    calls: docs.filter((d) => d.kind === 'call'),
  }
}
async function start() {
  const db = new DatabaseSync(workerData.file, { timeout: 10000 })
  exposureTables(db)
  const model = backgroundModel(workerData.port)
  const ai = { analyse: (pages, kind) => rankPassages(costPassages(pages, kind), model) }
  let targets = [],
    n = 0,
    annual = [],
    calls = [],
    lastIndex = 0
  const prior = db.prepare(
    "SELECT json_extract(q.payload,'$.hash') AS hash FROM signals s JOIN quotes q ON q.id=s.id WHERE s.symbol=? AND s.link=? LIMIT 1",
  )
  parentPort.on('message', (rows) => {
    targets = rows
  })
  for (;;) {
    if (!targets.length) {
      await delay(2000)
      continue
    }
    try {
      if (Date.now() - lastIndex > 18000 || (!annual.length && !calls.length)) {
        const queue = workQueue(db, targets)
        annual = queue.annual
        calls = queue.calls
        if (queue.index && Date.now() - lastIndex > 18000) {
          lastIndex = Date.now()
          const found = await indexAnnual(db, queue.index)
          if (found?.length) annual = workQueue(db, targets).annual
          parentPort.postMessage({ step: 'annualIndex', at: Date.now() })
          await delay(2500)
        }
      }
      const next = (n++ % 2 ? annual.shift() : calls.shift()) || annual.shift() || calls.shift()
      if (next) {
        const hash = next.kind === 'call' ? prior.get(next.ticker, next.link)?.hash : null
        await inspectSource(db, next, ai, hash)
        parentPort.postMessage({ step: 'sourceReview', at: Date.now() })
      }
      await delay(next ? 9500 : 19000)
    } catch (error) {
      parentPort.postMessage({ step: 'sourceReview', error: String(error.message).slice(0, 130) })
      await delay(/403|429/.test(error.message) ? 3600000 : 120000)
    }
  }
}
if (workerData?.costSources) await start()
