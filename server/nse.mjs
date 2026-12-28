import { DatabaseSync } from 'node:sqlite'
import { parseResult, digest } from './exchange.mjs'
import { setTimeout as pause } from 'node:timers/promises'
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const iso = (d) => d.toISOString().slice(0, 10)
export function period(end, offset = 0) {
  const d = new Date(end)
  return iso(
    new Date(Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3 + 3 + 3 * offset, 0)),
  )
}
export function lastEnd(now = Date.now()) {
  const here = iso(new Date(now + 19800000))
  return period(here, -1)
}
export function exchangeDate(raw) {
  const m = raw?.match(/^(\d{2})-([A-Za-z]{3})-(\d{4})(?: (\d\d:\d\d:\d\d))?$/)
  if (!m) return null
  const n = months.findIndex((x) => x.toLowerCase() === m[2].toLowerCase()) + 1
  const day = m[3] + '-' + String(n).padStart(2, '0') + '-' + m[1]
  if (!n || !Number.isFinite(Date.parse(day)) || iso(new Date(day)) !== day) return null
  if (!m[4]) return day
  const at = Date.parse(day + 'T' + m[4] + '+05:30')
  return Number.isFinite(at) ? new Date(at).toISOString() : null
}
const dmy = (d) => d.split('-').reverse().join('-')
const base = 'https://www.nseindia.in/api/'
export function indexUrl(end, page = 1) {
  if (end >= '2025-03-31')
    return (
      base +
      'integrated-filing-results?type=Integrated+Filing-+Financials&page=' +
      page +
      '&size=6000&period_ended=' +
      end.slice(-2) +
      '-' +
      months[Number(end.slice(5, 7)) - 1] +
      '-' +
      end.slice(0, 4)
    )
  const after = iso(new Date(Date.parse(end) + 864e5))
  return (
    base +
    'corporates-financial-results?index=equities&period=Quarterly&from_date=' +
    dmy(after) +
    '&to_date=' +
    dmy(period(end, 1))
  )
}
export const trusted = (url) =>
  /^https:\/\/nsearchives\.nseindia\.(?:in|com)\/corporate\/xbrl\/(?:INTEGRATED_FILING_)?INDAS_[\w.-]+\.xml$/i.test(
    url,
  )
export async function get(url) {
  if (
    !trusted(url) &&
    !url.startsWith(base + 'integrated-filing-results?') &&
    !url.startsWith(base + 'corporates-financial-results?')
  )
    throw Error('Unsupported NSE URL')
  const res = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(17000),
    headers: { 'user-agent': 'MarginWatch/4 (research reader)' },
  }).catch((e) => {
    throw Error(e.cause?.message || e.message)
  })
  if (!res.ok) {
    await res.body?.cancel()
    throw Error('NSE HTTP ' + res.status)
  }
  const chunks = []
  let size = 0
  for await (const block of res.body) {
    size += block.length
    if (size > (trusted(url) ? 6e6 : 16e6)) throw Error('NSE response too large')
    chunks.push(block)
  }
  return Buffer.concat(chunks)
}
export function normalize(x, end) {
  const link = x.xbrl,
    symbol = x.symbol?.trim().toUpperCase(),
    day = exchangeDate(x.qe_Date || x.toDate)
  const published = exchangeDate(
    x.creation_Date || x.exchdisstime || x.broadCastDate || x.broadcast_Date,
  )
  if (
    !symbol ||
    !trusted(link) ||
    x.consolidated !== 'Consolidated' ||
    day !== end ||
    !published ||
    published.length <= 10 ||
    Date.parse(published) <= Date.parse(end)
  )
    return null
  return {
    symbol,
    end,
    name: x.cmName || x.companyName || symbol,
    link,
    published,
    revised: Boolean(x.revised_Date || /revis/i.test(x.type_Sub || '')),
    isin: x.isin || null,
  }
}
export async function discover(end, request = get) {
  let all = []
  for (let page = 1; page <= 8; page++) {
    const r = JSON.parse((await request(indexUrl(end, page))).toString('utf8').replace(/^\uFEFF/, ''))
    const a = Array.isArray(r) ? r : r.data
    if (!Array.isArray(a)) throw Error('NSE index unavailable')
    all = all.concat(a.map((x) => normalize(x, end)).filter(Boolean))
    if (!r.totalCount || !a.length || page * r.size >= r.totalCount) break
    if (page === 8) throw Error('NSE index pagination limit')
    await pause(1200)
  }
  return all
}
export function readReport(bytes, item, lookup) {
  const raw = bytes.toString('utf8')
  const direct = raw.match(/<(?:[\w.-]+:)?ScripCode\b[^>]*>\s*(\d{6})\s*</)?.[1]
  const mapped =
    !direct && !/<(?:[\w.-]+:)?ScripCode\b/.test(raw) && /^IN[A-Z0-9]{10}$/.test(item.isin)
      ? lookup?.(item.symbol, item.isin)
      : null
  const code = direct || mapped
  if (!code) throw Error('No BSE code in XBRL')
  const r = parseResult(raw, {
    code,
    basisHint: 'consolidated',
    name: item.name,
    nseIdentity: mapped ? { code, symbol: item.symbol, end: item.end } : null,
  })
  if (r.end !== item.end || r.ticker?.toUpperCase() !== item.symbol)
    throw Error('NSE symbol or quarter mismatch')
  if (item.isin && r.isin && r.isin !== item.isin) throw Error('ISIN mismatch')
  if (mapped) r.codeSource = 'NSE symbol + ISIN matched to a filing with BSE code'
  return { report: r, hash: digest(bytes) }
}
export function archiveDb(file) {
  const db = new DatabaseSync(file)
  db.exec(
    "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=6000;CREATE TABLE IF NOT EXISTS filings(url TEXT PRIMARY KEY,symbol TEXT,period TEXT,published TEXT,revised INTEGER,meta TEXT,status TEXT DEFAULT 'queued',code TEXT,report TEXT,hash TEXT,error TEXT,due INTEGER DEFAULT 0,attempts INTEGER DEFAULT 0);CREATE INDEX IF NOT EXISTS cohort ON filings(symbol,period);CREATE INDEX IF NOT EXISTS accepted ON filings(status,code,period);CREATE TABLE IF NOT EXISTS batches(period TEXT PRIMARY KEY,checked INTEGER,count INTEGER);",
  )
  function insert(end, items) {
    const stmt = db.prepare(
      'INSERT OR IGNORE INTO filings(url,symbol,period,published,revised,meta) VALUES(?,?,?,?,?,?)',
    )
    db.exec('BEGIN IMMEDIATE')
    try {
      let added = 0
      for (const x of items)
        added += Number(
          stmt.run(x.link, x.symbol, x.end, x.published, Number(x.revised), JSON.stringify(x)).changes,
        )
      db.prepare('INSERT OR REPLACE INTO batches VALUES(?,?,?)').run(end, Date.now(), items.length)
      db.exec('COMMIT')
      return added
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  const mapping = db.prepare(
    "SELECT DISTINCT code FROM filings WHERE symbol=? AND status='ready' AND json_extract(report,'$.codeSource') IS NULL AND coalesce(nullif(json_extract(report,'$.isin'),''),json_extract(meta,'$.isin'))=? LIMIT 2",
  )
  function lookup(symbol, isin) {
    const candidates = mapping.all(symbol, isin)
    return candidates.length === 1 ? candidates[0].code : null
  }
  async function collect(item, request = get) {
    let bytes
    try {
      bytes = await request(item.link)
      if (!bytes.toString('utf8', 0, 1200).includes('xbrl')) {
        bytes = null
        throw Error('No XBRL body')
      }
      const { report, hash } = readReport(bytes, item, lookup)
      db.prepare("UPDATE filings SET status='ready',report=?,code=?,hash=?,error=NULL WHERE url=?").run(
        JSON.stringify(report),
        report.code,
        hash,
        item.link,
      )
      return 'ready'
    } catch (e) {
      const tries = db.prepare('SELECT attempts FROM filings WHERE url=?').get(item.link)?.attempts || 0
      const reason = String(e.message).slice(0, 100)
      db.prepare('UPDATE filings SET status=?,error=?,attempts=attempts+1,due=? WHERE url=?').run(
        bytes || tries >= 4 ? 'review' : 'queued',
        reason,
        Date.now() + 60000 * 3 ** tries,
        item.link,
      )
      return reason
    }
  }
  const stats = () =>
    db
      .prepare(
        "SELECT count(*) reports,count(distinct code) issuers,min(period) earliest,max(period) latest FROM filings WHERE status='ready'",
      )
      .get()
  const pending = () =>
    db
      .prepare(
        "SELECT meta FROM filings WHERE status='queued' AND due<=? ORDER BY period DESC, revised, published",
      )
      .all(Date.now())
      .map((x) => JSON.parse(x.meta))
  function claim(item) {
    const now = Date.now()
    return (
      db
        .prepare("UPDATE filings SET due=? WHERE url=? AND status='queued' AND due<=?")
        .run(now + 90000, item.link, now).changes === 1
    )
  }
  return { db, insert, collect, stats, pending, lookup, claim, close: () => db.close() }
}
