import { readRemote, isTranscriptUrl } from './signal-store.mjs'
import { pdfPages, extractGuidance } from './guidance.mjs'
import { digest } from './exchange.mjs'
import { findInput } from './inputs.mjs'

const compact = (s) => s.toLowerCase().replace(/[^a-z]/g, '')
const job =
  /^(?:the)?(?:group|joint|deputy|additional|whole|non|senior|vice|executive|managing|wholeTime|and|co|founder|global|time){0,4}(chief(?:executive|financial|operating|technology|technical)officer|managingdirector|executivedirector|chairperson|chairman|director|president|ceo|cfo|coo|jmd|md)/i
export function identify(pages, quote) {
  const page = pages[quote.page - 1] || ''
  const at = page.indexOf(quote.body)
  if (at < 0) return {}
  const pre = (pages[quote.page - 2] || '').slice(-2100) + ' | ' + page.slice(0, at)
  const tail = pre.slice(-2300)
  const last = [
    ...tail.matchAll(/(?:^|[\s.?!])((?:[A-Z][A-Za-z'.’-]*\s+){0,4}[A-Z][A-Za-z'.’-]*)\s*:/g),
  ].at(-1)
  if (!last || /[:?]/.test(tail.slice(last.index + last[0].length)) || /[:?]/.test(quote.body))
    return {}
  const speaker = last[1].replace(/^(?:Mr|Mrs|Ms|Dr|Shri)\.?\s+/i, '').trim()
  const key = compact(speaker)
  if (
    key.length < 6 ||
    !speaker.includes(' ') ||
    /moderator|operator|analyst|participant/i.test(speaker)
  )
    return {}
  for (const p of pages.slice(0, 4)) {
    const intro = compact(p.slice(0, 4200))
    for (let i = intro.indexOf(key); i >= 0; i = intro.indexOf(key, i + 1)) {
      const role = job.exec(intro.slice(i + key.length, i + key.length + 64))
      if (!role) continue
      const context = tail.slice(last.index, last.index + last[0].length + 100).trim()
      return { speaker, role: role[0], matched: true, context }
    }
  }
  return { speaker }
}

export function forwardLanguage(body) {
  if (
    !body ||
    /\?|not (?:giving|providing|sharing|issuing) (?:any )?guidance|(?:won't|cannot|don't) (?:give|provide) (?:any )?guidance|(?:lower|higher|ahead|below|above|short) (?:than |of )?our expectations/i.test(
      body,
    )
  )
    return false
  // A historical year or a comparison with prior expectations is insufficient.
  return /\b(?:we (?:\w+ ){0,2}(?:expect(?:ing)?|anticipat\w*|target(?:ing)?|guid(?:e|ing)|forecast\w*|aim\w*|plan(?:ning)? to|project(?:ing)?)|our (?:\w+ ){0,3}(?:guidance|outlook|target)|going forward|next (?:year|quarter|fiscal)|coming (?:year|quarter)|will (?:\w+ ){0,2}(?:be|remain|see|grow|continue|improve|shift|increase|decrease|maintain|sustain|deliver|reach|expand|decline|rise|fall|spend|generate|achieve|add|start|stabilise|recover|gain|reduce|come|move|cross|touch|go)|(?:expect|expecting|targeting|plan) to|continue to expect)\b/i.test(
    body,
  )
}
export function reviewCall(pages) {
  const proposals = []
  for (const [i, page] of pages.entries()) {
    // Isolate turns first, keeping an exact, locatable source excerpt.
    const turns = page.split(/(?:[A-Z][A-Za-z'.’-]*\s+){0,4}[A-Z][A-Za-z'.’-]*\s*:\s*/)
    for (const turn of turns) {
      for (const x of extractGuidance([turn])) {
        if (
          /(?:can you|would you|your guidance|you (?:said|mentioned)|is it fair|my question|we (?:are )?not (?:giving|guiding)|don.t (?:give|provide) guidance)/i.test(
            x.body,
          )
        )
          continue
        if (
          !x.horizon &&
          !/\b(?:will|next|expect\w*|target\w*|outlook|guidance|aim\w*|going forward|plan\w*|anticipate\w*|projected|forecast)\b/i.test(
            x.body,
          )
        )
          continue
        if (!forwardLanguage(x.body)) continue
        const quote = { ...x, page: i + 1 }
        const by = identify(pages, quote)
        proposals.push({ ...quote, ...by })
      }
    }
  }
  return (
    proposals.sort(
      (a, b) => Number(!!b.matched) - Number(!!a.matched) || b.score - a.score || a.page - b.page,
    )[0] || null
  )
}

export function callsTable(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS products44(url TEXT PRIMARY KEY,payload TEXT);CREATE TABLE IF NOT EXISTS inputs44(id TEXT PRIMARY KEY,payload TEXT,hash TEXT)',
  )
  db.exec(
    'CREATE TABLE IF NOT EXISTS calls44(id TEXT PRIMARY KEY, stamp INTEGER, state TEXT, payload TEXT, attempts INTEGER DEFAULT 0, retry INTEGER DEFAULT 0)',
  )
}
export async function reviewDocument(db, row, request = readRemote) {
  if (!isTranscriptUrl(row.link)) return 'invalid'
  const data = db.prepare('SELECT payload FROM quotes WHERE id=?')
  const write = db.prepare(
    'INSERT INTO calls44 VALUES(?,?,?,?,1,?) ON CONFLICT(id) DO UPDATE SET stamp=excluded.stamp,state=excluded.state,payload=excluded.payload,attempts=attempts+1,retry=excluded.retry',
  )
  try {
    const retry = db
      .prepare("SELECT attempts FROM calls44 WHERE id=? AND state='retry'")
      .get(row.id)
    const bytes = await request(row.link, retry ? 24e6 : 12e6, retry ? 60000 : 30000)
    const hash = digest(bytes)
    const prior = JSON.parse(data.get(row.id)?.payload || '{}')
    if (prior.hash && hash !== prior.hash) {
      write.run(row.id, Date.now(), 'changed', JSON.stringify({ hash }), 0)
      return 'changed'
    }
    const pages = await pdfPages(bytes, 48)
    const items = extractGuidance(pages.slice(0, 32))
    const best = reviewCall(pages)
    const input = findInput(pages, identify)
    db.prepare('INSERT OR REPLACE INTO inputs44 VALUES(?,?,?)').run(
      row.id,
      JSON.stringify(input),
      hash,
    )
    const state = best?.matched
      ? 'matched'
      : best
        ? 'candidate'
        : pages.join('').length < 300
          ? 'unreadable'
          : 'no outlook'
    db.prepare('INSERT OR IGNORE INTO quotes VALUES(?,?,?)').run(
      row.id,
      Date.now(),
      JSON.stringify({ hash, state: items.length ? 'candidate' : 'no match', items }),
    )
    write.run(row.id, Date.now(), state, JSON.stringify({ hash, best, pages: pages.length }), 0)
    return state
  } catch (e) {
    const reason = String(e.message).slice(0, 130)
    write.run(
      row.id,
      Date.now(),
      'retry',
      JSON.stringify({ reason }),
      Date.now() + (/HTTP (403|429)/.test(reason) ? 3600000 : 900000),
    )
    if (/HTTP (403|429|5)|fetch failed/.test(reason)) throw e
    return 'retry'
  }
}

// Require the same ticker plus an exact ISIN or an unchanged Indian issuer
// component. The latter is used only to prioritise retrieval, never as proof.
export function sameIssuer(a, b) {
  return /^INE[A-Z0-9]{9}$/.test(a) && /^INE[A-Z0-9]{9}$/.test(b) && a.slice(0, 7) === b.slice(0, 7)
}
export function callQueue(db, targets, now = Date.now()) {
  const find = db.prepare(
    "SELECT s.id,s.symbol,s.isin,s.link,s.stamp,c.state,c.retry,c.attempts FROM signals s LEFT JOIN calls44 c ON c.id=s.id WHERE s.kind='transcript' AND s.symbol=? AND s.stamp BETWEEN ? AND ? ORDER BY s.stamp DESC",
  )
  const out = new Map()
  for (const r of targets) {
    const docs = find
      .all(r.ticker, r.reported ?? Date.parse(r.end), Math.min(r.cutoff, now))
      .filter((d) => isTranscriptUrl(d.link) && (d.isin === r.isin || sameIssuer(d.isin, r.isin)))
    if (docs.some((d) => d.state === 'matched')) continue
    const next = docs.find(
      (d) => !d.state || (d.state === 'retry' && d.retry <= now && d.attempts < 4),
    )
    if (next && !out.has(next.id))
      out.set(next.id, {
        ...next,
        priority:
          (r.priority || 0) +
          (r.factors?.commodity ? 10 : 0) +
          (r.factors?.pressure ? 3 : 0) +
          (r.factors?.guidance ? 0 : 2),
      })
  }
  return [...out.values()].sort(
    (a, b) => b.priority - a.priority || b.stamp - a.stamp || a.id.localeCompare(b.id),
  )
}
