import { checkedPanel, retrySignedFinance } from './quality.mjs'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { archiveDb, discover, lastEnd, period } from './nse.mjs'
import { evaluate, firstReports } from './indian-model.mjs'
import { digest } from './exchange.mjs'
import { forwardBook, forwardCSV } from './forward.mjs'
import { costBridge } from './monitor42.mjs'
import { existsSync, readFileSync } from 'node:fs'
const evidencePath = new URL('./evidence42.json', import.meta.url)
import { setTimeout as wait } from 'node:timers/promises'
export function readRecords(archive) {
  const records = archive.db
    .prepare("SELECT report,meta,url,published,hash,revised FROM filings WHERE status='ready'")
    .all()
    .map((x) => {
      const report = JSON.parse(x.report),
        meta = JSON.parse(x.meta)
      // The old INDAS template lacks ISIN. The NSE results index carries it on the
      // same URL, symbol and date, already checked against the statement on import.
      if (
        !report.isin &&
        /^IN[A-Z0-9]{10}$/.test(meta.isin) &&
        meta.link === x.url &&
        report.ticker === meta.symbol &&
        report.end === meta.end
      ) {
        report.isin = meta.isin
        report.isinSource = 'NSE index'
      }
      return {
        ...report,
        published: x.published,
        hash: x.hash,
        link: x.url,
        revised: x.revised,
        id: digest(x.url).slice(0, 24),
      }
    })
  return records
}
export function readPanel(archive, now = Date.now(), cache) {
  const { accepted: records, counts: held } = checkedPanel(readRecords(archive))
  const counts = archive.db
    .prepare(
      "SELECT count(*) AS [indexed],sum(status='queued') pending,sum(status='review') review FROM filings",
    )
    .get()
  const checked = archive.db.prepare('SELECT max(checked) t FROM batches').get().t
  return {
    records,
    counts: {
      ...counts,
      ...archive.stats(),
      reports: records.length,
      issuers: new Set(records.map((r) => r.code)).size,
      review: (counts.review || 0) + held.invalidCode + held.duplicateIdentity,
      held,
      checked,
      at: now,
    },
    model: evaluate(records, now, cache),
  }
}
export function organize({
  records,
  counts,
  model,
  forward = { rows: [], summary: [] },
  shadow = { rows: [] },
}) {
  const { latest, predictions, ...evaluation } = model
  const scores = new Map(latest.map((x) => [x.code, x]))
  const tests = Map.groupBy(predictions, (r) => r.code)
  const folders = new Map(),
    catalog = new Map(),
    summary = []
  const originals = new Set(firstReports(records).map((r) => r.id))
  const byCompany = Map.groupBy(
    records.sort((a, b) => b.end.localeCompare(a.end) || b.published.localeCompare(a.published)),
    (r) => r.code,
  )
  for (const [code, history] of byCompany) {
    const head = history[0]
    const data = history.map((report) => {
      const {
        id,
        issuer: name,
        link,
        published,
        revised,
        hash,
        end,
        ticker,
        margin,
        facts,
        profit,
      } = report
      catalog.set(id, {
        id,
        name,
        code,
        report,
        description: ticker + ' · ' + end + ' · Consolidated',
        stage: 'ready',
        archive: true,
        origin: 'NSE',
        kind: 'result',
        link,
        hash,
        published,
        seen: published,
        revision: revised,
      })
      return {
        id,
        link,
        published,
        revised,
        hash,
        end,
        margin,
        profit,
        sales: facts.sales,
        original: originals.has(id),
      }
    })
    const previous = history.find(
      (r) => r.end === period(head.end, -4) && r.isin === head.isin && r.ticker === head.ticker,
    )
    const candidate = scores.get(code)
    const origin = candidate && history.find((r) => r.link === candidate.source)
    const score =
      origin && head.ticker === origin.ticker && head.isin === origin.isin ? candidate : null
    const item = {
      code,
      ticker: head.ticker,
      name: head.issuer,
      end: head.end,
      margin: head.margin,
      sales: head.facts.sales,
      quarters: new Set(data.map((r) => r.end)).size,
      shift: previous ? head.margin - previous.margin : null,
      growth: previous ? 100 * (head.facts.sales / previous.facts.sales - 1) : null,
      score,
    }
    summary.push(item)
    folders.set(code, {
      ...item,
      data,
      bridge: costBridge(head, previous),
      tests: tests.get(code) || [],
    })
  }
  return {
    index: { counts, evaluation: { ...evaluation, forward: forward.summary }, summary },
    folders,
    catalog,
    predictions,
    locked: forward.rows,
    shadow: shadow.rows,
  }
}
// New filings and missing inputs for the next forecast take precedence over deep
// backfills. Reserve slots for older history even with a long recent backlog.
export function collectionBatch(pending, symbols, end, now = Date.now()) {
  const rank = new Map(symbols.map((s, i) => [s, i]))
  const base = now < Date.parse(end) + 71 * 86400000 - 19800000 ? period(end, -1) : end
  const needed = new Set([0, -1, -3, -4].map((k) => period(base, k)))
  const compare = (a, b) =>
    (rank.get(a.symbol) ?? Infinity) - (rank.get(b.symbol) ?? Infinity) ||
    b.end.localeCompare(a.end) ||
    a.published.localeCompare(b.published)
  const fresh = [],
    inputs = [],
    history = []
  for (const item of pending) {
    if (item.end === end && Date.parse(item.published) >= now - 86400000) fresh.push(item)
    else if (!item.revised && needed.has(item.end)) inputs.push(item)
    else history.push(item)
  }
  fresh.sort(compare)
  inputs.sort(compare)
  history.sort(compare)
  return [...fresh, ...inputs.slice(0, 120), ...history, ...inputs.slice(120)].slice(0, 180)
}
async function runWorker() {
  const archive = archiveDb(workerData.file)
  if (workerData.sync) retrySignedFinance(archive.db, period(lastEnd(), -4))
  const cache = new Map()
  let externalVersion = archive.db.prepare('PRAGMA data_version').get().data_version
  let nextScan = 0,
    queue = [],
    symbols = [],
    health = null,
    pause = 0,
    nextPublish = 0,
    dirty = true,
    previousDay = ''
  parentPort.on('message', (list) => {
    symbols = list
    queue = []
  })
  function publish() {
    const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10)
    const observed = archive.db.prepare('PRAGMA data_version').get().data_version
    if (!dirty && today === previousDay && observed === externalVersion) {
      nextPublish = Date.now() + 90000
      return
    }
    const data = readPanel(archive, Date.now(), cache)
    data.forward = forwardBook(archive.db, data.records, data.model.latest)
    data.shadow = forwardBook(archive.db, data.records, data.model.latest, Date.now(), true)
    parentPort.postMessage({ data, health })
    previousDay = today
    externalVersion = observed
    dirty = false
    nextPublish = Date.now() + 90000
  }
  publish()
  const depth = Math.max(6, Math.min(40, Number(process.env.MW_QUARTERS) || 28))
  while (true) {
    try {
      if (Date.now() > nextPublish) publish()
      if (!workerData.sync) {
        await wait(90000)
        continue
      }
      if (Date.now() < pause) {
        await wait(10000)
        continue
      }
      const end = lastEnd()
      if (nextScan < Date.now()) {
        const periodToFetch = Array.from({ length: depth }, (_, i) => period(end, -i)).find(
          (q, i) => {
            const row = archive.db.prepare('SELECT checked FROM batches WHERE period=?').get(q)
            return (
              !row ||
              Date.now() - row.checked > (i === 0 ? 900000 : i === 1 ? 21600000 : 30 * 86400000)
            )
          },
        )
        if (periodToFetch) {
          const items = await discover(periodToFetch)
          archive.insert(periodToFetch, items)
          dirty = true
          health = null
          queue = []
          await wait(2400)
          continue
        }
        nextScan = Date.now() + 60000
      }
      if (!queue.length) {
        queue = collectionBatch(archive.pending(), symbols, end)
      }
      const item = queue.shift()
      if (item && archive.claim(item)) {
        const result = await archive.collect(item)
        dirty = true
        if (/HTTP (403|429|5)|timeout|timed out|fetch failed/i.test(result)) throw Error(result)
        if (result === 'ready') {
          health = null
          if (item.end === end && Date.parse(item.published) >= Date.now() - 86400000)
            nextPublish = Math.min(nextPublish, Date.now() + 5000)
        }
      }
      await wait(item ? 1050 : 30000)
    } catch (e) {
      health = String(e.message).slice(0, 100)
      pause = Date.now() + (/429|403/.test(health) ? 3600000 : 180000)
      parentPort.postMessage({ health })
      await wait(5000)
    }
  }
}
if (!isMainThread && workerData?.panel) await runWorker()
export function mountPanel(app, file, enabled, symbols, onChange, onResult = () => {}) {
  let data = organize({ records: [], counts: {}, model: evaluate([]) }),
    health = null,
    worker,
    restart,
    closed = false
  function start() {
    worker = new Worker(new URL(import.meta.url), {
      workerData: { panel: true, file, sync: process.env.MW_NSE !== 'off' },
    })
    worker.on('message', (msg) => {
      health = msg.health
      if (msg.data) {
        const old = data.index.counts,
          previous = data.catalog
        data = organize(msg.data)
        if (old.at)
          for (const [id, doc] of data.catalog)
            if (!previous.has(id)) {
              const entry = data.locked.find((r) => r.result === doc.link && r.code === doc.code)
              onResult(doc.report, id, doc.published, entry)
            }
        onChange(old.reports !== data.index.counts.reports)
      }
    })
    worker.on('error', (e) => {
      health = 'History worker interrupted'
      console.warn('NSE worker:', e.message)
    })
    worker.on('exit', () => {
      if (!closed) restart = setTimeout(start, 30000)
    })
    worker.postMessage(symbols())
  }
  if (enabled) start()
  const refresh = () => worker?.postMessage(symbols())
  const newRank = setInterval(refresh, 3600000)
  newRank.unref()
  app.get('/api/v1/history', async (_, reply) =>
    reply.header('cache-control', 'no-store').send({ ...data.index, health }),
  )
  app.get('/api/v1/history/:code', async (req, reply) => {
    const item = data.folders.get(req.params.code)
    if (!item)
      return reply.code(404).send({ message: 'No validated quarters for this security yet.' })
    return reply.header('cache-control', 'no-store').send(item)
  })
  const evidence = existsSync(evidencePath) ? JSON.parse(readFileSync(evidencePath, 'utf8')) : null
  const casesPath = new URL('./transfer42.json', import.meta.url)
  const cases = existsSync(casesPath) ? JSON.parse(readFileSync(casesPath, 'utf8')) : null
  app.get('/api/v1/transfer-cases', async (_, reply) =>
    reply
      .header('cache-control', 'private, max-age=300')
      .send({ rows: cases && evidence?.transfer.file === cases.file ? cases.cases : [] }),
  )
  app.get('/api/v1/model-evidence', async (_, reply) =>
    reply.header('cache-control', 'no-store').send({ evidence }),
  )
  app.get('/api/v1/challenge.csv', async (_, reply) =>
    reply
      .type('text/csv')
      .header('cache-control', 'no-store')
      .header('content-disposition', 'attachment; filename="india-challenge.csv"')
      .send(forwardCSV(data.shadow, true)),
  )
  app.get('/api/v1/forward.csv', async (_, reply) =>
    reply
      .type('text/csv')
      .header('cache-control', 'no-store')
      .header('content-disposition', 'attachment; filename="india-forward.csv"')
      .send(forwardCSV(data.locked)),
  )
  app.get('/api/v1/india-model.csv', async (_, reply) => {
    const cols = [
      'code',
      'end',
      'target',
      'cutoff',
      'training',
      'risk',
      'base',
      'model',
      'legacy',
      'legacyRisk',
      'eligible',
      'rankModel',
      'rankChallenge',
      'challengeScore',
      'rankLegacy',
      'rankFlat',
      'rankRepeat',
      'flat',
      'repeat',
      'observed',
      'drop',
      'resultPublished',
      'threshold',
      'source',
      'reference',
      'result',
    ]
    const rows = data.predictions.map((p) =>
      cols.map((k) => (k === 'cutoff' ? new Date(p.cutoff).toISOString() : p[k])).join(','),
    )
    return reply
      .type('text/csv')
      .header('cache-control', 'no-store')
      .header('content-disposition', 'attachment; filename="india-walk-forward.csv"')
      .send([cols.join(','), ...rows].join('\r\n'))
  })
  return {
    refresh,
    top: () =>
      data.index.summary
        .filter((f) => f.score?.selected && !f.score.known)
        .sort((a, b) => b.score.risk - a.score.risk)
        .slice(0, 5),
    folder: (code) => data.folders.get(code),
    locked: () => data.locked,
    shadow: () => data.shadow,
    records: () => data.catalog,
    status: () => ({ ...data.index.counts, health }),
    async close() {
      closed = true
      clearInterval(newRank)
      clearTimeout(restart)
      await worker?.terminate()
    },
  }
}
