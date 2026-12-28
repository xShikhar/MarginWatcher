import { digest } from './exchange.mjs'
import { day, isTranscriptUrl, readRemote } from './signal-store.mjs'
import { exchangeDate } from './nse.mjs'
import { pdfPages } from './guidance.mjs'
import { identify } from './call-review.mjs'
import { materials } from './inputs.mjs'
import { inference } from './inference.mjs'

const raw = [
  ...materials,
  [/\bsteel\b/i, 'steel'],
  [/\bpet(?:roleum)? coke\b/i, 'petroleum coke'],
  [/\bpolypropylene\b/i, 'polypropylene'],
  [/\bpolyethylene\b/i, 'polyethylene'],
  [/\bmilk\b/i, 'milk'],
  [/\bwood pulp\b/i, 'wood pulp'],
  [/\bdiesel\b/i, 'diesel'],
  [/\bsugarcane\b/i, 'sugarcane'],
  [/\bviscose\b/i, 'viscose'],
  [/\btitanium dioxide\b/i, 'titanium dioxide'],
  [/\bsynthetic rubber\b/i, 'synthetic rubber'],
  [/\bsoda ash\b/i, 'soda ash'],
  [/\bcaustic soda\b/i, 'caustic soda'],
]
const canon = (s) =>
  String(s || '')
    .toLowerCase()
    .replaceAll('&', 'and')
    .replace(/\b(?:ltd|limited)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
export const issuerEqual = (s, t) => canon(s).length >= 3 && canon(s) === canon(t)
const origin = 'https://www.nseindia.in/api/annual-reports?index=equities&symbol='
export const reportLink = (url, symbol) =>
  /^https:\/\/nsearchives\.nseindia\.(?:in|com)\/annual_reports\/AR_\d+_[\w.%&()+,-]+\.pdf$/i.test(
    url,
  ) &&
  String(url)
    .toUpperCase()
    .replace(/%26/g, '&')
    .includes('_' + symbol.toUpperCase() + '_')
export function annualItems(list, target, now = Date.now()) {
  const found = []
  for (const v of list) {
    const at = v.disseminationDateTime || v.broadcast_dttm
    const stamp = Date.parse(exchangeDate(at))
    if (
      !/\d\d:\d\d:\d\d$/.test(at) ||
      !Number.isFinite(stamp) ||
      stamp > now ||
      stamp < now - 6 * 366 * day ||
      v.submission_type !== 'New' ||
      !issuerEqual(v.companyName, target.issuer) ||
      !reportLink(v.fileName, target.ticker)
    )
      continue
    found.push({
      ticker: target.ticker,
      name: v.companyName,
      isin: '',
      kind: 'annual',
      stamp,
      link: v.fileName,
    })
  }
  return found.sort((a, b) => b.stamp - a.stamp || a.link.localeCompare(b.link))
}
export function exposureTables(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS annual45(ticker TEXT PRIMARY KEY, checked INTEGER, count INTEGER, reason TEXT); CREATE TABLE IF NOT EXISTS docs45(link TEXT PRIMARY KEY,ticker TEXT, name TEXT, isin TEXT, kind TEXT, stamp INTEGER, state TEXT, checked INTEGER, retry INTEGER DEFAULT 0, attempts INTEGER DEFAULT 0, hash TEXT, pages INTEGER, payload TEXT, reason TEXT);CREATE INDEX IF NOT EXISTS docs45_lookup ON docs45(ticker,stamp);CREATE INDEX IF NOT EXISTS docs45_queue ON docs45(state,retry)',
  )
}
export function queueSource(db, v) {
  if (
    v.kind === 'annual'
      ? !reportLink(v.link, v.ticker)
      : v.kind !== 'call' || !isTranscriptUrl(v.link)
  )
    return
  db.prepare(
    'INSERT OR IGNORE INTO docs45(link,ticker,name,isin,kind,stamp) VALUES(?,?,?,?,?,?)',
  ).run(v.link, v.ticker, v.name, v.isin, v.kind, v.stamp)
}
async function request(url, limit, timeout) {
  const res = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
    headers: { 'User-Agent': 'MarginWatch research data/4.5' },
  })
  if (!res.ok || Number(res.headers.get('content-length')) > limit) {
    await res.body?.cancel()
    throw Error(!res.ok ? 'HTTP ' + res.status : 'Size limit exceeded')
  }
  let n = 0
  const parts = []
  for await (const chunk of res.body) {
    n += chunk.length
    if (n > limit) throw Error('Size limit exceeded')
    parts.push(chunk)
  }
  return Buffer.concat(parts)
}
export async function indexAnnual(db, target, now = Date.now()) {
  const symbol = target.ticker
  if (!/^[A-Z0-9&._-]{1,30}$/.test(symbol) || !target.issuer) return
  const save = db.prepare('INSERT OR REPLACE INTO annual45 VALUES(?,?,?,?)')
  try {
    const content = await request(origin + encodeURIComponent(symbol), 1e6, 20000)
    const list = JSON.parse(content.toString().replace(/^\ufeff/, '')).data
    if (!Array.isArray(list)) throw Error('No annual index')
    const docs = annualItems(list, target, now)
    for (const item of docs) queueSource(db, item)
    save.run(symbol, now, docs.length, null)
    return docs
  } catch (e) {
    save.run(symbol, now, 0, String(e.message).slice(0, 128))
    throw e
  }
}

// Extraction is deliberately conservative. The model ranks only verbatim evidence.
export function costPassages(pages, kind) {
  const options = []
  for (const [n, page] of pages.entries()) {
    for (const sentence of page.split(/(?<=[.?!])\s+|[•●]/)) {
      if (
        !/\b(?:inputs?|raw materials?|purchas\w*|procure\w*|feedstock|sourc(?:e|ed|ing)|consum\w*|costs?|fuel|bought|buy\w*|suppl\w*)\b/i.test(
          sentence,
        )
      )
        continue
      const body = (kind === 'call' ? sentence.split(':').at(-1) : sentence).trim()
      if (
        body.length < 38 ||
        body.length > 530 ||
        /\?|customer|we sell|our products include|selling price|brand|market demand|no exposure|does not|do not|not exposed|not use|no longer|not a (?:key |major )?raw|no purchases|demand for|supply to|exports? of|sale of|industry demand|market size|forward.looking|circular economy|recycl\w* waste|permitted feedstock|cost of handling/i.test(
          body,
        )
      )
        continue
      const keys = raw.filter(([re]) => re.test(body)).map((x) => x[1])
      if (!keys.length || keys.length > 6) continue
      const source = { body, page: n + 1 }
      const who = kind === 'call' ? identify(pages, source) : {}
      if (kind === 'call' && !who.matched) continue
      const strong =
        /\b(?:raw materials?|feedstock|key inputs?|major inputs?|primary inputs?|fuel (?:used|costs?)|cost of materials|purchas(?:e|es|ed|ing)|procure(?:ment|s|d)?|we (?:buy|consume|source|use)|consumption of)\b/i.test(
          body,
        )
      const personal =
        /\b(?:our|we|the company|the group|the plant|the factory|our company)\b/i.test(body)
      if (!strong && (!personal || !/\b(?:costs?|procurement|price volatility)\b/i.test(body)))
        continue
      const caution =
        /hedg|pass.through|pass(?:ed)? on|derivatives?|forward contracts?|futures contract|offset|recoverable/i.test(
          body,
        )
      options.push({ ...source, keys, speaker: who.speaker, strong, personal, caution })
    }
  }
  return options
    .sort(
      (a, b) =>
        Number(b.strong) - Number(a.strong) ||
        Number(b.personal) - Number(a.personal) ||
        a.page - b.page,
    )
    .slice(0, 18)
}
const buy =
  'Our company purchases raw materials, fuel and other production inputs from suppliers. The cost of materials consumed affects our manufacturing expenses and margins.'
const sell =
  'Industry demand and market growth increased. We sell manufactured products to customers. Our selling prices and sales revenue grew.'
export async function rankPassages(options, model) {
  if (!options.length) return []
  const docs = options.map((x, key) => ({ key, body: x.body }))
  const rank = async (q) =>
    new Map((await model.run({ q, docs })).passages.map((x) => [x.key, x.score]))
  const yes = await rank(buy),
    no = await rank(sell)
  const ranked = options
    .map((v, i) => {
      const relevance = yes.get(i) - no.get(i)
      if (!Number.isFinite(relevance)) throw Error('Embedding results incomplete')
      const direct =
        v.strong &&
        v.personal &&
        v.keys.length === 1 &&
        !v.caution &&
        relevance > 0.04 &&
        !/\b(?:product portfolio|price realisation|our production of|output of|manufactures?|produces?|manufacturing of|we make|revenue|employee|dealer|downstream)\b/i.test(
          v.body,
        )
      return { ...v, relevance: Number(relevance.toFixed(4)), direct }
    })
    .filter((v) => v.relevance > 0)
    .sort(
      (a, b) => Number(b.direct) - Number(a.direct) || b.relevance - a.relevance || a.page - b.page,
    )
  const seen = new Set()
  return ranked
    .filter((v) => {
      const sig = v.keys.join('|')
      if (seen.has(sig)) return false
      seen.add(sig)
      return true
    })
    .slice(0, 3)
}
export function analyser() {
  let model
  return {
    async analyse(pages, kind) {
      const candidates = costPassages(pages, kind)
      if (!candidates.length) return []
      model ??= inference()
      return rankPassages(candidates, model)
    },
    async close() {
      await model?.close()
    },
  }
}
export async function inspectSource(db, doc, ai, priorHash = null) {
  const annual = doc.kind === 'annual'
  if (annual ? !reportLink(doc.link, doc.ticker) : !isTranscriptUrl(doc.link))
    throw Error('Unapproved source')
  const save = db.prepare(
    'UPDATE docs45 SET state=?,checked=?,retry=?,attempts=attempts+1,hash=?,pages=?,payload=?,reason=? WHERE link=?',
  )
  try {
    const bytes = annual
      ? await request(doc.link, 32e6, 55000)
      : await readRemote(doc.link, 18e6, 35000)
    const hash = digest(bytes)
    if (priorHash && priorHash !== hash) {
      save.run('changed', Date.now(), 0, hash, 0, '[]', 'Original call digest differs', doc.link)
      return 'changed'
    }
    const pages = await pdfPages(bytes, annual ? 400 : 48)
    if (
      annual &&
      (pages.length < 30 ||
        !/(?:annual report|integrated report)/i.test(pages.slice(0, 24).join(' ')) ||
        !/financial statements?|balance sheet/i.test(pages.join(' ')))
    ) {
      save.run(
        'manual',
        Date.now(),
        0,
        hash,
        pages.length,
        '[]',
        'Could not confirm annual report text',
        doc.link,
      )
      return 'manual'
    }
    const hits = await ai.analyse(pages, doc.kind)
    const state = hits.length ? 'evidence' : pages.join('').length < 500 ? 'manual' : 'no match'
    save.run(state, Date.now(), 0, hash, pages.length, JSON.stringify(hits), null, doc.link)
    return state
  } catch (e) {
    const why = String(e.message).slice(0, 120)
    const state =
      /Size limit|Not a PDF|HTTP 404/.test(why) || doc.attempts >= 3 ? 'manual' : 'retry'
    save.run(state, Date.now(), Date.now() + 3600000, null, 0, '[]', why, doc.link)
    if (/HTTP (403|429|5)/.test(why)) throw e
    return state
  }
}
