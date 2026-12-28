import { announcementURL, readRemote, day, dateIST, isTranscriptUrl } from './signal-store.mjs'
import { pdfPages } from './guidance.mjs'
import { exchangeDate } from './nse.mjs'
import { digest } from './exchange.mjs'

const labels =
  'Aerospace & Defense|Agricultural Food & other Products|Agricultural, Commercial & Construction Vehicles|Auto Components|Automobiles|Banks|Beverages|Capital Markets|Cement & Cement Products|Chemicals & Petrochemicals|Cigarettes & Tobacco Products|Commercial Services & Supplies|Construction|Consumable Fuels|Consumer Durables|Diversified|Diversified FMCG|Diversified Metals|Electrical Equipment|Engineering Services|Entertainment|Ferrous Metals|Fertilizers & Agrochemicals|Finance|Financial Technology (Fintech)|Food Products|Gas|Healthcare Equipment & Supplies|Healthcare Services|Household Products|IT - Hardware|IT - Services|IT - Software|Industrial Manufacturing|Industrial Products|Insurance|Leisure Services|Metals & Minerals Trading|Minerals & Mining|Non - Ferrous Metals|Oil|Other Consumer Services|Other Utilities|Paper, Forest & Jute Products|Personal Products|Petroleum Products|Pharmaceuticals & Biotechnology|Power|Realty|Retailing|Telecom - Equipment & Accessories|Telecom - Services|Textiles & Apparels|Transport Infrastructure|Transport Services'
    .split('|')
    .sort((a, b) => b.length - a.length)
const norm = (s) => s.toLowerCase().replace(/\s+/g, '')
const options = labels.map((x) => [norm(x), x])
export function equityId(isin) {
  if (!/^INE[A-Z0-9]{4}01[A-Z0-9]{2}\d$/.test(isin)) return false
  const digits = isin.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55))
  return (
    [...digits].reverse().reduce((t, x, i) => {
      const n = Number(x) * (1 + (i % 2))
      return t + n - (n > 9 ? 9 : 0)
    }, 0) %
      10 ===
    0
  )
}
export function portfolioRows(pages) {
  const rows = new Map()
  for (const [index, page] of pages.entries()) {
    for (const text of page) {
      const parts = text.match(
        /\b(INE[A-Z0-9]{9})\s+(.+?)\s+[\d,]+(?:\.\d+)?\s+(?:[\d,.]+|-)\s+[-$#\d.]/,
      )
      if (!parts || !equityId(parts[1])) continue
      const [, isin, tail] = parts
      // Some formats put the name before ISIN, others between ISIN and industry.
      const sector = options.find(
        ([k]) =>
          norm(tail).endsWith(k) &&
          (k.length > 5 || new RegExp('(?:^|\\s)' + k + '$', 'i').test(tail)),
      )?.[1]
      if (!sector) continue
      if (!rows.has(isin)) rows.set(isin, { isin, sector, page: index + 1 })
      else if (rows.get(isin)?.sector !== sector) rows.set(isin, null)
    }
  }
  return [...rows.values()].filter(Boolean)
}

export function industryTables(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS decks44(link TEXT PRIMARY KEY, stamp INTEGER, symbol TEXT, isin TEXT, name TEXT, idx TEXT, state TEXT, checked INTEGER, payload TEXT);CREATE INDEX IF NOT EXISTS decksIssuer ON decks44(symbol,stamp)',
  )
  db.exec(
    'CREATE TABLE IF NOT EXISTS pf44(link TEXT PRIMARY KEY,idx TEXT,stamp INTEGER,hash TEXT,n INTEGER,checked INTEGER,reason TEXT); CREATE TABLE IF NOT EXISTS labels44(link TEXT, isin TEXT, sector TEXT, page INTEGER, PRIMARY KEY(link,isin)); CREATE INDEX IF NOT EXISTS fundISIN ON labels44(isin); CREATE TABLE IF NOT EXISTS issuer44(symbol TEXT, isin TEXT, name TEXT, stamp INTEGER, idx TEXT, PRIMARY KEY(symbol,isin,name,idx));CREATE TABLE IF NOT EXISTS index44(url TEXT PRIMARY KEY, through TEXT, checked INTEGER, n INTEGER)',
  )
}
const asof = (x) => Date.parse(exchangeDate(x.exchdisstime || x.an_dt))
const allowed = (link) =>
  isTranscriptUrl(link) &&
  /\/(?:MIRAEAMC|NIPPONAMC|HDFCAMC|AXISAMC|JIOBLACKROCKAMC|KOTAKAMC|SBIMF|UTIAMC|ICICIAMC|ICICIPRAMC)_.*monthly.*portfolio/i.test(
    link,
  )
function queueFunds(db, items, idx, start, end, now) {
  const add = db.prepare('INSERT OR IGNORE INTO pf44(link,idx,stamp) VALUES(?,?,?)')
  for (const x of items) {
    const t = asof(x)
    if (
      !allowed(x.attchmntFile) ||
      !Number.isFinite(t) ||
      t > now ||
      dateIST(t) < start ||
      dateIST(t) > end
    )
      continue
    add.run(x.attchmntFile, idx, t)
  }
}
export function indexIssuers(db, items, idx, start, end, now = Date.now()) {
  const add = db.prepare('INSERT OR IGNORE INTO issuer44 VALUES(?,?,?,?,?)')
  const deck = db.prepare(
    'INSERT OR IGNORE INTO decks44(link,stamp,symbol,isin,name,idx) VALUES(?,?,?,?,?,?)',
  )
  for (const x of items) {
    const t = asof(x)
    if (
      !Number.isFinite(t) ||
      t > now ||
      dateIST(t) < start ||
      dateIST(t) > end ||
      !x.sm_name ||
      !x.symbol ||
      !equityId(x.sm_isin)
    )
      continue
    add.run(x.symbol.trim().toUpperCase(), x.sm_isin, x.sm_name.trim(), t, idx)
    const description = [x.desc, x.attchmntText].join(' ')
    if (
      /(?:investor|earnings|quarterly|financial results|analyst|corporate)[\s\-\/]+presentation/i.test(
        description,
      ) &&
      !/cancel|transcript|schedule of analyst|audio recording|intimation of .*(?:call|meet)/i.test(
        description,
      ) &&
      isTranscriptUrl(x.attchmntFile)
    ) {
      deck.run(x.attchmntFile, t, x.symbol.trim().toUpperCase(), x.sm_isin, x.sm_name.trim(), idx)
    }
  }
}
export function savePortfolio(db, link, hash, pages) {
  if (!allowed(link)) throw Error('Unexpected fund document')
  const rows = portfolioRows(pages)
  if (rows.length < 25) throw Error('Not enough recognisable equity rows')
  const add = db.prepare('INSERT INTO labels44 VALUES(?,?,?,?)')
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare('DELETE FROM labels44 WHERE link=?').run(link)
    for (const r of rows) add.run(link, r.isin, r.sector, r.page)
    db.prepare('UPDATE pf44 SET hash=?,n=?,checked=?,reason=NULL WHERE link=?').run(
      hash,
      rows.length,
      Date.now(),
      link,
    )
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  return rows.length
}

async function fetchIndex(url) {
  if (
    !/^https:\/\/www\.nseindia\.in\/api\/corporate-announcements\?index=(mf|equities)&from_date=\d\d-\d\d-\d{4}&to_date=\d\d-\d\d-\d{4}$/.test(
      url,
    )
  )
    throw Error('Invalid announcement index')
  const res = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
    headers: { 'User-Agent': 'MarginWatch/4.4 (financial research reader)' },
  })
  if (!res.ok) throw Error('NSE index HTTP ' + res.status)
  const chunks = []
  let size = 0
  for await (const part of res.body) {
    if ((size += part.length) > 24000000) throw Error('Index size limit')
    chunks.push(part)
  }
  const items = JSON.parse(
    Buffer.concat(chunks)
      .toString()
      .replace(/^\ufeff/, ''),
  )
  if (!Array.isArray(items) || items.length >= 10000) throw Error('Incomplete issuer index')
  return items
}

export function industryJobs(now, cutoff) {
  const jobs = new Map()
  function add(start, end, mf) {
    const url = announcementURL(start, end).replace('equities', mf ? 'mf' : 'equities')
    jobs.set(url, { url, start, end, mf })
  }
  for (const t of new Set([cutoff || now, now])) {
    const d = new Date(dateIST(t))
    for (const i of [0, 1, 2]) {
      const prefix = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1))
        .toISOString()
        .slice(0, 8)
      const end = prefix + '12' > dateIST(now) ? dateIST(now) : prefix + '12'
      add(prefix + '01', end, true)
    }
    // Anchor full windows on the saved cutoff so tomorrow only the partial week changes.
    const offset = cutoff
      ? Math.max(0, Math.round((Date.parse(dateIST(t)) - Date.parse(dateIST(cutoff))) / day)) % 7
      : d.getUTCDay()
    if (offset) add(dateIST(t - (offset - 1) * day), dateIST(t), false)
    for (let i = offset; i < 80; i += 7)
      add(dateIST(t - (i + 6) * day), dateIST(t - i * day), false)
  }
  return [...jobs.values()]
}

// Each run consumes at most one request. Completed historical windows are
// retained and documents with a permanent layout issue do not block the queue.
export async function industryStep(db, cutoff, now = Date.now(), request = fetchIndex) {
  const jobs = industryJobs(now, cutoff)
  const pending = db
    .prepare(
      'SELECT * FROM pf44 WHERE n IS NULL AND (checked IS NULL OR checked<?) ORDER BY stamp DESC',
    )
    .all(now - 7 * day)
  const next = pending
    .filter((p) => allowed(p.link))
    .sort((a, b) => Number(/MIRAE|NIPPON/i.test(b.link)) - Number(/MIRAE|NIPPON/i.test(a.link)))[0]
  if (next) {
    try {
      const b = await readRemote(next.link, 18e6, 55000)
      const n = savePortfolio(db, next.link, digest(b), await pdfPages(b, 220, true))
      return { source: next.link, n }
    } catch (e) {
      db.prepare('UPDATE pf44 SET checked=?,reason=? WHERE link=?').run(
        now,
        String(e.message).slice(0, 150),
        next.link,
      )
      throw e
    }
  }
  const seen = db.prepare('SELECT checked FROM index44 WHERE url=?')
  const job = jobs.find((j) => {
    const hit = seen.get(j.mf ? j.url : j.url + '#decks')
    return !hit || (dateIST(hit.checked) <= j.end && now - hit.checked > 6 * 3600000)
  })
  if (!job) return null
  const { url, start, end, mf } = job
  const items = await request(url)
  db.exec('BEGIN IMMEDIATE')
  try {
    if (mf) queueFunds(db, items, url, start, end, now)
    else indexIssuers(db, items.slice().reverse(), url, start, end, now)
    db.prepare('INSERT OR REPLACE INTO index44 VALUES(?,?,?,?)').run(
      mf ? url : url + '#decks',
      end,
      now,
      items.length,
    )
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  return { source: url, n: items.length }
}
