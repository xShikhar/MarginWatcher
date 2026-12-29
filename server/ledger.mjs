import { DatabaseSync } from 'node:sqlite'
import { lines, scrips } from './exchange.mjs'

const stamp = () => new Date().toISOString()
const qIndex = (end) => Number(end.slice(0, 4)) * 4 + Math.floor((Number(end.slice(5, 7)) - 1) / 3)
const asMonth = (end) =>
  new Date(end + 'T00:00:00Z')
    .toLocaleString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    .replace('Sept ', 'Sep ')
const metricKeys = {
  Materials: 'materials',
  'Employee benefits': 'staff',
  'Power and fuel': 'power',
  'Aircraft fuel': 'fuel',
}
export function historic(base) {
  const data = []
  for (const c of base) {
    const code = scrips[c.symbol],
      key = metricKeys[c.line]
    if (!code || !key) continue
    const [js, je, jf, jd] = c.june
    for (const [end, sales, driver, rest] of [
      ['2026-09-30', c.sales, c.driver, c.rest],
      ['2026-06-30', js, jd, je - jf - jd],
      ['2025-09-30', c.prev_sales, c.prev_driver, c.prev_rest],
    ]) {
      const profit = sales - driver - rest
      data.push({
        code,
        basis: 'consolidated',
        end,
        profit,
        margin: (100 * profit) / sales,
        facts: { sales, [key]: driver },
        source: c.source,
      })
    }
  }
  return data
}
function compareQuarter(current, old, key) {
  const sales = current.facts.sales,
    driver = current.facts[key],
    rest = current.facts.expenses - current.facts.finance - driver
  if (!old || !(old.facts[key] >= 0)) return null
  const prev_sales = old.facts.sales,
    prev_driver = old.facts[key],
    prev_rest = prev_sales - old.profit - prev_driver
  const selected_pp = 100 * (prev_driver / prev_sales - driver / sales),
    remaining_pp = 100 * (prev_rest / prev_sales - rest / sales)
  return {
    prev_sales,
    prev_driver,
    prev_rest,
    prev_margin: old.margin,
    prev_profit: old.profit,
    growth: 100 * (sales / prev_sales - 1),
    change_pp: current.margin - old.margin,
    selected_pp,
    remaining_pp,
    sales_effect: ((sales - prev_sales) * old.margin) / 100,
    selected_effect: (sales * selected_pp) / 100,
    remaining_effect: (sales * remaining_pp) / 100,
    priorEnd: old.end,
    priorLabel: asMonth(old.end),
    priorSource: old.source,
  }
}
export function toCompany(record, prior, original) {
  const { report: r, id, link } = record
  const target = original && metricKeys[original.line],
    selected = target && r.available.includes(target) ? target : r.available[0]
  const { sales, expenses, finance } = r.facts,
    driver = r.facts[selected]
  const matching = prior.filter(
    (x) =>
      x.code === r.code &&
      x.basis === r.basis &&
      x.end < r.end &&
      (!x.isin || !r.isin || x.isin === r.isin),
  )
  const find = (delta) =>
    compareQuarter(
      r,
      matching.find((old) => qIndex(r.end) - qIndex(old.end) === delta),
      selected,
    )
  const annual = find(4),
    sequential = find(1)
  const mode = annual ? 'y' : sequential ? 'q' : 'none'
  const line = lines[selected],
    shift = original && line !== original.line
  return {
    symbol: original?.symbol || 'BSE' + r.code + (r.basis === 'standalone' ? 'S' : 'C'),
    company: original?.company || r.issuer,
    industry: original?.industry || 'BSE',
    line,
    sales,
    driver,
    rest: expenses - finance - driver,
    profit: r.profit,
    margin: r.margin,
    ...(annual || sequential || {}),
    mode,
    annual,
    sequential,
    bse: r.code,
    basis: r.basis,
    releaseId: id,
    end: r.end,
    periodLabel: asMonth(r.end),
    source: link,
    note:
      (shift ? 'The previous cost category was not available in this filing. ' : '') +
      line +
      ' uses ' +
      r.evidence[selected] +
      '. ' +
      (mode === 'none' ? 'No matching prior quarter with this expense is available. ' : '') +
      'Amounts in INR converted to crore. This proxy retains depreciation.',
  }
}

export function ledger(file, base, external = () => new Map()) {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000; PRAGMA synchronous=FULL')
  db.exec(
    'CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, code TEXT,kind TEXT,created TEXT, changed TEXT, due INTEGER,attempts INTEGER,item TEXT,stage TEXT,reason TEXT,report TEXT,period TEXT,basis TEXT,hash TEXT,revision INTEGER DEFAULT 0);CREATE INDEX IF NOT EXISTS by_date ON jobs(changed DESC);CREATE INDEX IF NOT EXISTS queued ON jobs(stage,due);CREATE INDEX IF NOT EXISTS company ON jobs(code,basis,period);CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,val TEXT);CREATE TABLE IF NOT EXISTS clips(id TEXT, seq INTEGER, page INTEGER, body TEXT,PRIMARY KEY(id,seq))',
  )
  const meta = (k) => JSON.parse(db.prepare('SELECT val FROM meta WHERE k=?').get(k)?.val || 'null')
  const put = (k, v) =>
    db.prepare('INSERT OR REPLACE INTO meta VALUES(?,?)').run(k, JSON.stringify(v))
  const inc = () => put('version', (meta('version') || 0) + 1)
  const seed = historic(base)
  const transaction = (fn) => {
    db.exec('BEGIN IMMEDIATE')
    try {
      const v = fn()
      db.exec('COMMIT')
      return v
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  function add(items) {
    const insert = db.prepare(
      'INSERT OR IGNORE INTO jobs(id,code,kind,created,changed,due,attempts,item,stage) VALUES(?,?,?,?,?,?,0,?,?)',
    )
    const now = stamp()
    return transaction(() => {
      let n = 0
      for (const item of [...items].reverse()) {
        const stage =
          item.kind === 'scheduled' ? 'scheduled' : item.kind === 'result' ? 'queued' : 'notice'
        n += Number(
          insert.run(
            item.id,
            item.code,
            item.kind,
            now,
            now,
            stage === 'scheduled' ? null : Date.now(),
            JSON.stringify(item),
            stage,
          ).changes,
        )
      }
      if (n) inc()
      return n
    })
  }
  function unpack(row) {
    return {
      ...JSON.parse(row.item),
      seen: row.created,
      changed: row.changed,
      stage: row.stage,
      reason: row.reason,
      report: JSON.parse(row.report),
      hash: row.hash,
      revision: row.revision,
    }
  }
  function get(id) {
    const row = db.prepare('SELECT * FROM jobs WHERE id=?').get(id)
    return row ? unpack(row) : external().get(id)
  }
  function save(id, report, hash) {
    return transaction(() => {
      const prev = db
        .prepare(
          "SELECT * FROM jobs WHERE code=? AND basis=? AND period=? AND stage='ready' AND id<>? ORDER BY created DESC,rowid DESC LIMIT 1",
        )
        .get(report.code, report.basis, report.end, id)
      const stage = prev?.hash === hash ? 'duplicate' : 'ready'
      db.prepare(
        'UPDATE jobs SET stage=?,changed=?,report=?,period=?,basis=?,reason=NULL,hash=?,revision=?,due=NULL WHERE id=?',
      ).run(
        stage,
        stamp(),
        JSON.stringify(report),
        report.end,
        report.basis,
        hash,
        (prev?.revision ?? -1) + 1,
        id,
      )
      inc()
      return stage
    })
  }
  function documents(id, clips, hash) {
    transaction(() => {
      const insert = db.prepare('INSERT OR REPLACE INTO clips VALUES(?,?,?,?)')
      clips.forEach(({ page, body }, i) => insert.run(id, i, page, body))
      db.prepare(
        "UPDATE jobs SET stage='notice',changed=?,hash=?,reason=?,due=NULL WHERE id=?",
      ).run(
        stamp(),
        hash,
        clips.length ? null : 'No readable financial passages found. Check the original PDF.',
        id,
      )
      inc()
    })
  }
  function fail(id, message, retry) {
    const { kind, attempts } = db.prepare('SELECT attempts,kind FROM jobs WHERE id=?').get(id)
    const later = retry && attempts < 5
    db.prepare('UPDATE jobs SET stage=?,reason=?,attempts=?,due=?,changed=? WHERE id=?').run(
      kind === 'result' ? (later ? 'retry' : 'review') : 'notice',
      message.slice(0, 170),
      attempts + 1,
      later ? Date.now() + Math.min(3600000, 60000 * 3 ** attempts) : null,
      stamp(),
      id,
    )
    inc()
  }
  // Distinct links for one period are ordered by first observation, then feed order.
  const latest = () =>
    db
      .prepare(
        "SELECT * FROM jobs WHERE stage='ready' ORDER BY period DESC, created DESC,rowid DESC",
      )
      .all()
      .map(unpack)
  const known = Object.fromEntries(base.map((c) => [scrips[c.symbol], c]))
  let cached,
    ver = -1
  // A single document only needs reports for that issuer and basis. Rebuild
  // its short comparison list instead of pinning all periods in the cache.
  function priorFor(report) {
    const matches = (r) => r.code === report.code && r.basis === report.basis
    const rows = latest().filter((x) => matches(x.report))
    for (const x of external().values()) if (matches(x.report)) rows.push(x)
    rows.sort((a, b) => b.report.end.localeCompare(a.report.end))
    return [...rows.map((x) => ({ ...x.report, source: x.link })), ...seed.filter(matches)]
  }
  function catalog() {
    const v = meta('version') || 0
    if (cached && v === ver) return cached
    const records = [...latest(), ...external().values()].sort((a, b) =>
        b.report.end.localeCompare(a.report.end),
      ),
      prior = [...records.map((x) => ({ ...x.report, source: x.link })), ...seed]
    const stocks = new Map(),
      updated = new Map()
    const histories = Map.groupBy(prior, (x) => x.code + '-' + x.basis)
    for (const rec of records) {
      const { report: r } = rec
      const key = r.code + '-' + r.basis
      if (stocks.has(key)) continue
      const original = r.basis === 'consolidated' ? known[r.code] : null
      const company = toCompany(rec, histories.get(key), original)
      stocks.set(key, company)
      if (original && (r.end > seed[0]?.end || (r.end === seed[0]?.end && rec.origin !== 'NSE')))
        updated.set(original.symbol, company)
    }
    const companies = base.map((c) => updated.get(c.symbol) ?? { ...c, bseCode: scrips[c.symbol] })
    cached = { companies, stocks: [...stocks.values()].filter((x) => x.symbol.startsWith('BSE')) }
    ver = v
    return cached
  }
  function list(filter = 'all', search = '', page = 1) {
    const cond = {
      all: "stage!='duplicate'",
      results: "stage='ready'",
      review: "stage IN ('queued','review','retry')",
      notices: "stage='notice'",
      scheduled: "stage='scheduled'",
    }[filter]
    if (!cond) throw Error('Unrecognized view')
    const where =
      ' FROM jobs WHERE ' +
      cond +
      " AND (instr(lower(json_extract(item,'$.name')),?)>0 OR instr(code,?)>0 OR instr(lower(coalesce(json_extract(report,'$.ticker'),'')),?)>0)"
    const args = Array(3).fill(search.trim().toLowerCase())
    const total = db.prepare('SELECT count(*) n' + where).get(...args).n
    const size = 12
    page = Math.max(1, Math.min(page, Math.ceil(total / size)))
    return {
      items: db
        .prepare('SELECT *' + where + ' ORDER BY created DESC,rowid DESC LIMIT 12 OFFSET ?')
        .all(...args, (page - 1) * size)
        .map(unpack),
      total,
      page,
      size,
    }
  }
  const stats = () =>
    db
      .prepare(
        "SELECT count(*) total,sum(stage='ready') ready,sum(stage='ready' AND json_extract(item,'$.archive') IS NULL) published,sum(stage='notice') notices,sum(stage='scheduled') scheduled,sum(stage IN ('review','retry','queued')) review FROM jobs WHERE stage!='duplicate'",
      )
      .get()
  const next = () =>
    db
      .prepare(
        "SELECT item FROM jobs WHERE due IS NOT NULL AND due<=? ORDER BY CASE WHEN kind='result' THEN 0 ELSE 1 END, due,rowid DESC LIMIT 1",
      )
      .get(Date.now())?.item
  const passages = (id) => db.prepare('SELECT page,body FROM clips WHERE id=? ORDER BY seq').all(id)
  const findDocs = (code) =>
    db
      .prepare(
        "SELECT id FROM jobs WHERE code=? AND stage='notice' AND hash IS NOT NULL ORDER BY changed DESC LIMIT 5",
      )
      .all(code)
      .map(({ id }) => ({ ...get(id), clips: passages(id) }))
  function detail(id) {
    const item = get(id)
    if (!item) return null
    return {
      ...item,
      clips: passages(id),
      company:
        item.stage === 'ready'
          ? toCompany(
              item,
              priorFor(item.report),
              item.report.basis === 'consolidated' ? known[item.code] : null,
            )
          : null,
    }
  }
  return {
    meta,
    put,
    add,
    save,
    documents,
    fail,
    stats,
    next,
    catalog,
    list,
    detail,
    get,
    findDocs,
    originals: (end) =>
      db
        .prepare(
          "SELECT * FROM jobs WHERE period=? AND basis='consolidated' AND stage='ready' AND revision=0 ORDER BY created",
        )
        .all(end)
        .map(unpack),
    close: () => db.close(),
  }
}
