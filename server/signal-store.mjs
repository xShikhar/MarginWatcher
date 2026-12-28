import { DatabaseSync } from 'node:sqlite'
import { digest } from './exchange.mjs'
import { exchangeDate, iso } from './nse.mjs'
import { setTimeout as wait } from 'node:timers/promises'
export const day = 86400000
export const dateIST = (ms = Date.now()) => iso(new Date(ms + 19800000))
const dmy = (x) => x.split('-').reverse().join('-')
const prefix = 'https://www.nseindia.in/api/corporate-announcements?index=equities'
export const announcementURL = (start, end) =>
  prefix + '&from_date=' + dmy(start) + '&to_date=' + dmy(end)
export const isTranscriptUrl = (u) =>
  /^https:\/\/nsearchives\.nseindia\.(?:com|in)\/corporate\/[\w().%+&,-]+\.pdf$/i.test(u)
export async function readRemote(link, max = 24e6, timeout = 26000) {
  if (
    !isTranscriptUrl(link) &&
    !link.startsWith(prefix + '&from_date=') &&
    !/^https:\/\/(?:thedocs\.worldbank\.org\/en\/doc\/|www\.worldbank\.org\/en\/research\/commodity-markets|nsearchives\.nseindia\.(?:in|com)\/products\/content\/sec_bhavdata_full_)/.test(
      link,
    )
  )
    throw Error('Unsupported signal URL')
  const res = await fetch(link, {
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
    headers: { 'User-Agent': 'MarginWatch/4.3 (financial research reader)' },
  })
  if (!res.ok) {
    await res.body?.cancel()
    throw Error('HTTP ' + res.status)
  }
  const chunks = []
  let n = 0
  for await (const data of res.body) {
    n += data.length
    if (n > max) throw Error('Size limit exceeded')
    chunks.push(data)
  }
  return Buffer.concat(chunks)
}
export function eventKind(text) {
  if (/transcript/i.test(text) && !/audio recording.*will|schedule.*transcript.*will/i.test(text))
    return 'transcript'
  if (/credit rating|rating action|rating update/i.test(text)) return 'rating'
  if (
    /order.?s?.?(?:received|secured|award)|awarding of order|bagging|receipt of order|wins? (?:a |the )?(?:contract|order)|new order|letter of award|order inflow/i.test(
      text,
    ) &&
    !/tax|penalty|court|litigat/i.test(text)
  )
    return 'orders'
  if (
    /disruption|shut.?down|fire incident|closure of (?:plant|factory|unit)|strike at|suspension of (?:operations|production)|force majeure/i.test(
      text,
    )
  )
    return 'disruption'
  if (
    /capacity addition|commissioning|commencement of (?:operations|production|commercial)|capacity expansion/i.test(
      text,
    )
  )
    return 'capacity'
  if (
    /operational update|business update|monthly sales|volume update|sales (?:figure|volume)|production (?:data|figure)|quarterly update/i.test(
      text,
    )
  )
    return 'operations'
  if (/fraud|default in |penalt(?:y|ies)|litigation|regulatory action/i.test(text)) return 'legal'
  if (/resignation|change in management|cessation of/i.test(text)) return 'leadership'
  if (/guidance|outlook|profit warning/i.test(text)) return 'outlook'
  return null
}
export function signalDB(file) {
  const db = new DatabaseSync(file)
  db.exec(
    'PRAGMA journal_mode=WAL; PRAGMA busy_timeout=10000; CREATE TABLE IF NOT EXISTS ranges(start TEXT,end TEXT,n INTEGER,at INTEGER,PRIMARY KEY(start,end)); CREATE TABLE IF NOT EXISTS signals(id TEXT PRIMARY KEY,symbol TEXT,isin TEXT,stamp INTEGER,kind TEXT,link TEXT,body TEXT,idx TEXT); CREATE INDEX IF NOT EXISTS announced ON signals(symbol,stamp); CREATE INDEX IF NOT EXISTS byKind ON signals(kind,stamp); CREATE TABLE IF NOT EXISTS sectors(symbol TEXT,isin TEXT,stamp INTEGER,sector TEXT,idx TEXT,PRIMARY KEY(symbol,isin,stamp)); CREATE TABLE IF NOT EXISTS quotes(id TEXT PRIMARY KEY,stamp INTEGER,payload TEXT); CREATE TABLE IF NOT EXISTS pink(url TEXT PRIMARY KEY,stamp INTEGER,payload TEXT); CREATE TABLE IF NOT EXISTS tape(day TEXT,symbol TEXT,close REAL,turnover REAL,PRIMARY KEY(day,symbol)); CREATE TABLE IF NOT EXISTS jobs(key TEXT PRIMARY KEY,stamp INTEGER,state TEXT,n INTEGER)',
  )
  db.exec('CREATE INDEX IF NOT EXISTS tape_lookup ON tape(symbol,day)')
  return db
}
export function ingest(db, start, end, rows, now = Date.now()) {
  if (!Array.isArray(rows) || rows.length >= 10000)
    throw Error('Unverified or truncated announcement window')
  const idx = announcementURL(start, end)
  const sector = db.prepare('INSERT OR IGNORE INTO sectors VALUES(?,?,?,?,?)')
  const insert = db.prepare('INSERT OR IGNORE INTO signals VALUES(?,?,?,?,?,?,?,?)')
  const first = new Map()
  let n = 0
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const x of [...rows].reverse()) {
      const symbol = x.symbol?.trim().toUpperCase()
      const stamp = Date.parse(exchangeDate(x.exchdisstime || x.an_dt))
      const isin = x.sm_isin?.trim() || ''
      if (
        !symbol ||
        !Number.isFinite(stamp) ||
        stamp > now ||
        dateIST(stamp) < start ||
        dateIST(stamp) > end
      )
        continue
      const sectorName = x.smIndustry?.trim()
      const key = symbol + '|' + isin
      if (sectorName && !/^(null|na|n\/a|-|not applicable)$/i.test(sectorName) && !first.has(key))
        first.set(key, [symbol, isin, stamp, sectorName, idx])
      const text = ((x.desc || '') + ' · ' + (x.attchmntText || '')).replace(/\s+/g, ' ').slice(0, 450)
      const kind = eventKind(text)
      if (!kind) continue
      const link = isTranscriptUrl(x.attchmntFile) ? x.attchmntFile : idx
      const id = digest(symbol + '|' + (x.seq_id || stamp + '|' + text)).slice(0, 24)
      n += Number(insert.run(id, symbol, isin, stamp, kind, link, text, idx).changes)
    }
    for (const r of first.values()) sector.run(...r)
    db.prepare('INSERT OR REPLACE INTO ranges VALUES(?,?,?,?)').run(start, end, rows.length, now)
    db.exec('COMMIT')
    return n
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
export async function getRange(db, start, end, request = readRemote) {
  const data = await request(announcementURL(start, end))
  const rows = JSON.parse(data.toString().replace(/^\ufeff/, ''))
  if (Array.isArray(rows) && rows.length >= 10000 && start < end) {
    const mid = iso(new Date(Math.floor((Date.parse(start) + Date.parse(end)) / (day * 2)) * day))
    const n = await getRange(db, start, mid, request)
    await wait(1400)
    const count = await getRange(db, iso(new Date(Date.parse(mid) + day)), end, request)
    db.prepare('INSERT OR REPLACE INTO ranges VALUES(?,?,?,?)').run(start, end, n + count, Date.now())
    return n + count
  }
  return ingest(db, start, end, rows)
}
export function pendingRanges(db, now = Date.now()) {
  const done = new Set(
    db
      .prepare('SELECT start,end FROM ranges')
      .all()
      .map((x) => x.start + x.end),
  )
  const out = []
  for (let d = Date.parse('2022-07-01'); d <= Date.parse(dateIST(now)); d += day * 8) {
    const start = iso(new Date(d)),
      end = iso(new Date(Math.min(d + 7 * day, Date.parse(dateIST(now)))))
    if (!done.has(start + end)) out.push([start, end])
  }
  return out.reverse()
}
