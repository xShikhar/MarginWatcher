import { MessageChannel, Worker, workerData, parentPort } from 'node:worker_threads'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { signalDB, day, dateIST, getRange, pendingRanges } from './signal-store.mjs'
import { quoteQueue } from './guidance.mjs'
import { tapeQueue, tapeDay } from './market-signal.mjs'
import { pinkQueue, sheet } from './pink.mjs'
import { readRecords } from './panel.mjs'
import { period } from './nse.mjs'
import { serveBackground } from './background-model.mjs'
import { firstReports } from './indian-model.mjs'
import { evaluate43, coverage } from './rank43.mjs'
import { proxyFor } from './factors.mjs'
import { speakerQueue } from './speakers.mjs'
import { enrich } from './coverage.mjs'
import { callQueue, callsTable, reviewDocument } from './call-review.mjs'
import { industryStep, industryTables } from './industry.mjs'
import { extendSheet } from './inputs.mjs'
import { deckQueue, readDeck } from './decks.mjs'
import { exposureTables } from './exposure.mjs'

export function book43(db, rows, records, now) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS recorded43(target TEXT PRIMARY KEY,captured INTEGER,body TEXT); CREATE TABLE IF NOT EXISTS observed43(target TEXT,code TEXT,body TEXT,PRIMARY KEY(target,code))',
  )
  const h = rows[0]
  if (
    h &&
    rows.length >= 40 &&
    h.cutoff <= now &&
    now < Date.parse(h.target + 'T00:00:00+05:30') + day &&
    rows.every(
      (r) => r.target === h.target && r.observed === null && r.factors.stamp <= r.cutoff,
    ) &&
    !db.prepare('SELECT 1 FROM recorded43 WHERE target=?').get(h.target)
  ) {
    db.prepare('INSERT OR IGNORE INTO recorded43 VALUES(?,?,?)').run(
      h.target,
      now,
      JSON.stringify(rows),
    )
  }
  const originals = new Map(firstReports(records, now).map((x) => [x.code + '|' + x.end, x]))
  const events = new Map(
    db
      .prepare('SELECT * FROM observed43')
      .all()
      .map((x) => [x.code + '|' + x.target, JSON.parse(x.body)]),
  )
  const save = db.prepare('INSERT OR IGNORE INTO observed43 VALUES(?,?,?)')
  const out = []
  for (const run of db.prepare('SELECT * FROM recorded43 ORDER BY target DESC').all()) {
    for (const x of JSON.parse(run.body)) {
      const key = x.code + '|' + x.target
      const report = originals.get(key)
      let event = events.get(key)
      if (
        !event &&
        report &&
        x.isin === report.isin &&
        x.ticker === report.ticker &&
        Date.parse(report.published) > run.captured
      ) {
        event = {
          observed: report.margin <= x.threshold,
          actual: report.margin,
          result: report.link,
          published: report.published,
        }
        save.run(x.target, x.code, JSON.stringify(event))
      }
      out.push({ ...x, ...event, captured: run.captured })
    }
  }
  return out
}
export function signalCSV(rows) {
  const fields = [
    'code',
    'ticker',
    'target',
    'cutoff',
    'captured',
    'training',
    'eligible',
    'rank43',
    'rank42',
    'rankFlat',
    'trigger',
    'sector',
    'peers',
    'commodity',
    'commodityMovePct',
    'quoteStatus',
    'priceMovePct',
    'developments',
    'observed',
    'actual',
    'published',
    'reference',
    'source',
    'result',
  ]
  const cell = (v) =>
    '"' +
    (typeof v === 'string' && /^\s*[=+\-@]/.test(v) ? "'" : '') +
    String(v ?? '').replaceAll('"', '""') +
    '"'
  return [
    fields.join(','),
    ...rows.map((r) => {
      const f = r.factors
      return [
        r.code,
        r.ticker,
        r.target,
        new Date(r.cutoff).toISOString(),
        new Date(r.captured).toISOString(),
        r.training,
        r.eligible,
        r.ranks.risk,
        r.ranks.legacy,
        r.ranks.flat,
        r.threshold,
        f.sector,
        f.pressure?.n,
        f.commodity?.name,
        f.commodity?.move,
        f.state,
        f.prices?.move,
        f.count,
        r.observed,
        r.actual,
        r.published,
        r.reference,
        r.source,
        r.result,
      ]
        .map(cell)
        .join(',')
    }),
  ].join('\r\n')
}
// book43 records the first eligible cohort and never rewrites its ranks.
// Continue settling and enriching it every cycle. Fit again as soon as the
// next quarter can enter the training window, or whenever no lock exists.
export function currentLock(row, now) {
  if (!row?.captured || row.captured > now || row.cutoff > now || !row.target || !row.end)
    return false
  return row.target === period(row.end, 1) && now < Date.parse(row.target) + 71 * day - 19800000 - 1
}

export function reviewArchive(records, locked) {
  if (!locked.length) return []
  const end = locked[0].end,
    prior = period(end, -4)
  return records.filter((r) => r.end === end || r.end === prior)
}

async function daemon() {
  const db = signalDB(join(workerData.home, 'signals43.sqlite'))
  const roster = speakerQueue(db)
  callsTable(db)
  industryTables(db)
  exposureTables(db)
  let extractor
  let archiveRows = [],
    targets = [],
    slideTargets = [],
    presentations = []
  const path = join(workerData.home, 'nse.sqlite')
  const pending = new Map(),
    issues = {},
    times = {},
    next = {}
  let statements = new Map()
  const priorGuidance = db.prepare(
    "SELECT s.stamp,s.link,q.payload FROM signals s JOIN quotes q ON q.id=s.id WHERE s.symbol=? AND s.isin=? AND s.stamp<=? AND json_extract(q.payload,'$.state')='candidate' ORDER BY s.stamp DESC LIMIT 4",
  )
  let hasCurrent = false,
    tapes = [],
    reports = [],
    docs = [],
    dates = [],
    covered = new Set(),
    archive,
    // Restore saved forecasts and settled outcomes independently of the NSE
    // collector. A busy or unavailable filings archive must not empty the ledger.
    locked = book43(db, [], [], Date.now())
  const one = (sql) => Object.values(db.prepare(sql).get())[0]
  const eventQuery = db.prepare(
    'SELECT s.kind,s.link,s.body,s.stamp,q.payload FROM signals s LEFT JOIN quotes q ON s.id=q.id WHERE s.symbol=? AND s.isin=? AND s.stamp>? AND s.stamp<=? ORDER BY s.stamp DESC LIMIT 8',
  )
  const latestPrice = db.prepare(
    'SELECT day,close FROM tape WHERE symbol=? AND day<=? ORDER BY day DESC LIMIT 1',
  )
  function display() {
    const now = Date.now()
    const list = locked.length ? locked.filter((x) => x.target === locked[0].target) : []
    const sheets = db
      .prepare(
        'SELECT p.payload,a.payload extra FROM pink p LEFT JOIN products44 a ON p.url=a.url ORDER BY p.stamp DESC,p.url',
      )
      .all()
      .map((x) => {
        const sheet = JSON.parse(x.payload)
        if (x.extra) Object.assign(sheet.products, JSON.parse(x.extra))
        return sheet
      })
    const latestSheet = sheets.find((s) => s.stamp <= now)
    const rows = list.map((x) => {
      const expiry = Math.min(now, x.published ? Date.parse(x.published) : now)
      const since = eventQuery.all(x.ticker, x.isin, x.cutoff, expiry).map(({ payload, ...e }) => ({
        ...e,
        quote: payload ? JSON.parse(payload).items[0] : null,
      }))
      const history = priorGuidance
        .all(x.ticker, x.isin, expiry)
        .filter((t) => t.link !== x.factors.guidance?.link)
        .map((t) => ({ ...JSON.parse(t.payload).items[0], stamp: t.stamp, link: t.link }))
      const origin = statements.get(x.source)
      return {
        ...x,
        attribution: roster.lookup(x.factors.guidance),
        origin,
        history,
        since,
        latestPrice: latestPrice.get(x.ticker, dateIST(expiry - day)),
        currentProxy: proxyFor(x.factors.sector, sheets, expiry),
      }
    })
    const stats = {
      reports: one('SELECT count(*) FROM pink'),
      transcripts: one('SELECT count(*) FROM quotes'),
      events: one('SELECT count(*) FROM signals'),
      sessions: one('SELECT count(distinct day) FROM tape'),
      lastPrice: one('SELECT max(day) FROM tape'),
      lastRelease: one('SELECT max(stamp) FROM signals'),
    }
    let review = null
    try {
      review = enrich(db, archiveRows, rows, sheets)
      if (review) {
        const byCode = new Map(targets.filter((r) => r.captured).map((t) => [t.code, t]))
        slideTargets = review.rows
          .filter((r) => r?.deck && !r.factors.guidance && byCode.has(r.code))
          .map((r) => ({
            ...byCode.get(r.code),
            alias: r.deck.viaIssuer ? r.deck.isin : null,
          }))
          .sort(
            (a, b) =>
              Number(a.factors.state !== 'no transcript') -
              Number(b.factors.state !== 'no transcript'),
          )
      }
      delete issues.coverage
    } catch (error) {
      issues.coverage = String(error.message).slice(0, 140)
    }
    parentPort.postMessage({
      rows,
      review,
      coverage: coverage(rows),
      stats,
      locked,
      issues,
      times,
      at: now,
      latestSheet,
    })
  }
  function publish() {
    if (!existsSync(path)) return
    archive ??= new DatabaseSync(path, { readOnly: true, timeout: 6000 })
    if (!archive.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='filings'").get())
      return
    const records = readRecords({ db: archive }),
      now = Date.now()
    covered = new Set(records.map((x) => x.ticker))
    const enough =
      one('SELECT count(*) FROM tape') > 0 &&
      one('SELECT count(*) FROM pink') > 0 &&
      one('SELECT count(*) FROM quotes') > 0 &&
      one('SELECT count(*) FROM ranges') >= 5
    if (enough) {
      const frozen = currentLock(locked[0], now)
      const current = frozen ? [] : evaluate43(records, db, now).open
      locked = book43(db, current, records, now)
      hasCurrent = frozen || current.length > 0
    }
    // Enrichment only compares the locked quarter with the same period
    // a year ago. The full records array is still used for outcome settlement.
    archiveRows = reviewArchive(records, locked)
    const wanted = new Set(locked.map((r) => r.source))
    statements = new Map()
    const release = new Map()
    for (const r of records)
      if (wanted.has(r.link)) {
        statements.set(r.link, { sales: r.facts.sales, margin: r.margin })
        release.set(r.link, Date.parse(r.published))
      }
    if (!workerData.offline && process.env.MW_EXPOSURES !== 'off') {
      if (!extractor) {
        const { port1, port2 } = new MessageChannel()
        parentPort.postMessage({ costChannel: port1 }, [port1])
        extractor = new Worker(new URL('./exposure-worker.mjs', import.meta.url), {
          workerData: {
            costSources: true,
            file: join(workerData.home, 'signals43.sqlite'),
            port: port2,
          },
          transferList: [port2],
          resourceLimits: { maxOldGenerationSizeMb: 510 },
        })
        extractor.on('message', (v) => {
          if (v.error) issues[v.step] = v.error
          else {
            times[v.step] = v.at
            delete issues[v.step]
          }
        })
        extractor.on('error', (e) => {
          issues.sourceReview = e.message.slice(0, 100)
        })
        extractor.on('exit', () => {
          extractor = null
        })
      }
      const byLink = new Map(records.map((r) => [r.link, r]))
      const sources = []
      function consider(f, cutoff, base) {
        if (!f?.ticker || !f.issuer || !f.isin || Date.parse(f.published) > cutoff) return
        const priority = base + Math.min(1, (f.facts.materials || 0) / Math.max(f.facts.sales, 1))
        sources.push({
          ticker: f.ticker,
          isin: f.isin,
          issuer: f.issuer,
          published: f.published,
          cutoff,
          priority,
        })
      }
      for (const r of locked)
        if (r.target === locked[0]?.target) consider(byLink.get(r.source), r.cutoff, 2)
      for (const r of firstReports(records, now))
        if (
          Date.parse(r.published) > now - 80 * day &&
          Date.parse(r.end) + 71 * day - 19800000 > now
        )
          consider(r, now, 3)
      extractor.postMessage(sources.sort((a, b) => b.priority - a.priority))
    }
    targets = locked
      .filter((r) => r.target === locked[0]?.target && release.has(r.source))
      .map((r) => ({ ...r, reported: release.get(r.source), priority: 20 }))
    // Prepare the next quarter as filings arrive, before rankings can be captured.
    for (const f of records) {
      const reported = Date.parse(f.published)
      if (!f.revised && reported <= now && reported > now - 85 * day && f.isin) {
        const cutoff = Math.min(now, Date.parse(f.end) + 71 * day - 19800000 - 1)
        if (cutoff > reported && !targets.some((t) => t.source === f.link))
          targets.push({
            ticker: f.ticker,
            isin: f.isin,
            reported,
            cutoff,
            priority: cutoff === now ? 45 : 0,
          })
      }
    }
  }
  async function run(label, period, fn) {
    if (pending.has(label) || Date.now() < (next[label] || 0)) return
    const p = Promise.resolve()
      .then(fn)
      .then((delay) => {
        next[label] = Date.now() + (delay ?? period)
        times[label] = Date.now()
        delete issues[label]
        if (label === 'scoring') display()
      })
      .catch((e) => {
        issues[label] = String(e.message).slice(0, 120)
        const busy = /database is (?:locked|busy)/i.test(e.message)
        next[label] = Date.now() + (busy ? 3500 : /429|403/.test(e.message) ? 3600000 : 180000)
      })
      .finally(() => pending.delete(label))
    pending.set(label, p)
  }
  if (locked.length) display()
  while (true) {
    await run('scoring', 180000, () => {
      publish()
      if (!hasCurrent) return 30000
    })
    if (workerData.offline) {
      await wait(120000)
      continue
    }
    await run('disclosures', 300000, async () => {
      await getRange(db, dateIST(Date.now() - day), dateIST())
      display()
    })
    await run('history', 6500, async () => {
      if (!dates.length) dates = pendingRanges(db)
      if (!dates.length) return 3600000
      const range = dates[0]
      await getRange(db, ...range)
      dates.shift()
    })
    await run('prices', 4500, async () => {
      if (!tapes.length) tapes = tapeQueue(db)
      if (!tapes.length) return 3600000
      await tapeDay(db, tapes[0])
      tapes.shift()
    })
    await run('commodities', 5000, async () => {
      if (!reports.length) reports = await pinkQueue(db, one('SELECT count(*) FROM pink') < 55)
      if (!reports.length) return 6 * 3600000
      const url = reports.shift()
      await sheet(db, url)
    })
    await run('industry', 7000, async () => {
      if (!(await industryStep(db, locked[0]?.cutoff))) return 3 * 3600000
    })
    await run('extraPrices', 12000, async () => {
      if (
        !(await extendSheet(db, locked[0]?.cutoff || Date.now())) &&
        !(await extendSheet(db, Date.now()))
      )
        return 6 * 3600000
    })
    await run('guidance', 2000, async () => {
      if (!docs.length) docs = callQueue(db, targets).slice(0, 20)
      if (!docs.length) {
        const extra = db
          .prepare(
            "SELECT s.id,s.symbol,s.link FROM calls44 c JOIN signals s USING(id) LEFT JOIN inputs44 i USING(id) WHERE i.id IS NULL AND c.state IN ('matched','candidate','no outlook') ORDER BY c.stamp LIMIT 12",
          )
          .all()
        const paused = db.prepare(
          'SELECT 1 FROM calls44 WHERE id=? AND (state<>? OR retry>? OR attempts>=4)',
        )
        const queue = quoteQueue(db)
          .filter((r) => covered.has(r.symbol) && !paused.get(r.id, 'retry', Date.now()))
          .slice(0, 24)
        docs = [...queue.slice(0, 4), ...extra, ...queue.slice(4)]
      }
      if (!docs.length) return 60000
      await reviewDocument(db, docs.shift())
    })
    await run('presentations', 11000, async () => {
      if (!presentations.length) presentations = deckQueue(db, slideTargets).slice(0, 12)
      if (!presentations.length) return 90000
      await readDeck(db, presentations.shift())
    })
    await run('speakers', 2100, async () => {
      if (!locked.length) return 30000
      const active = await roster.next(locked.filter((x) => x.target === locked[0].target))
      if (!active) return 180000
    })
    await run('status', 60000, display)
    await wait(1100)
  }
}
if (workerData?.signalAgent) await daemon()
export function mountSignals(app, home, enabled, onUpdates = () => {}, offline = false, model) {
  let snapshot = { rows: [], locked: [], issues: {}, stats: {}, times: {} },
    worker,
    restart,
    closed = false
  const file = new URL('./evidence43.json', import.meta.url)
  const validation = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
  const studyPath = new URL('./evidence45.json', import.meta.url)
  const study = existsSync(studyPath) ? JSON.parse(readFileSync(studyPath, 'utf8')) : undefined
  const supplement = new URL('./followup45.json', import.meta.url)
  const extra = existsSync(supplement) ? JSON.parse(readFileSync(supplement, 'utf8')) : null
  const followup = study && extra?.original === study.signature ? extra : undefined
  function start() {
    worker = new Worker(new URL(import.meta.url), {
      workerData: { home, signalAgent: true, offline },
    })
    worker.on('message', (v) => {
      if (v.costChannel) return serveBackground(v.costChannel, model)
      snapshot = v
      if (!closed) onUpdates(v.rows)
    })
    worker.on('error', (e) => {
      console.warn('Signals:', e.message)
      snapshot.issues.worker = 'Signal worker interrupted'
    })
    worker.on('exit', () => {
      if (!closed) restart = setTimeout(start, 30000)
    })
  }
  if (enabled && home !== ':memory:' && process.env.MW_SIGNALS !== 'off') start()
  app.get('/api/v1/signals', async (_, reply) => {
    const { locked, ...data } = snapshot
    return reply.header('cache-control', 'no-store').send({ ...data, validation, study, followup })
  })
  app.get('/api/v1/signals.csv', async (_, reply) =>
    reply
      .header('cache-control', 'no-store')
      .header('content-disposition', 'attachment; filename="signals-43.csv"')
      .type('text/csv')
      .send(signalCSV(snapshot.locked)),
  )
  app.addHook('onClose', async () => {
    closed = true
    clearTimeout(restart)
    await worker?.terminate()
  })
}
