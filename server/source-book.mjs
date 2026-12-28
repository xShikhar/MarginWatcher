import { day, isTranscriptUrl } from './signal-store.mjs'
import { issuerEqual, reportLink } from './exposure.mjs'

export function classifyHit(h) {
  if (!h?.body || !Array.isArray(h.keys) || !Number.isFinite(h.relevance) || !(h.page > 0))
    return null
  // Loan collateral, supplier names, derivatives and product demand can mention
  // the same commodity without establishing a purchase by this issuer.
  if (
    /\b(?:suppliers? (?:like|includ|such)|packaging circularity|scrap usage|waste recycled|market share|industry demand|customers?|recycled material)\b/i.test(
      h.body,
    ) ||
    /suppliers? includ|membership fees|safely disposed|recycled waste|waste from|scrap usage|units \(kwh|supplier code of conduct/i.test(
      h.body,
    )
  )
    return null
  const caution =
    h.caution ||
    /\b(?:borrowing|loan|loans|interest cost|collateral|bank guarantee|derivatives?|hedges?|hedged|hedging|pass.through|forward contracts?|offset|liabilit\w*|receivables?)\b/i.test(
      h.body,
    )
  const direction =
    /\b(?:our (?:\w+ ){0,3}(?:purchases?|procurement|consumption|raw materials?|input costs?)|(?:company|group|we) (?:\w+ ){0,3}(?:procures?|purchases?|buys?|use[sd]?|consumes?|sourc(?:es?|ed))|raw materials? (?:used|consumed|purchased|procured)|(?:primary|key|major|principal|main) raw materials?|consumption of|procurement of|cost of materials consumed)\b/i.test(
      h.body,
    )
  return {
    ...h,
    caution,
    direct: Boolean(h.direct && direction && h.keys.length === 1 && !caution),
  }
}
export function eligibleDocs(items, r, cutoff) {
  const published = Date.parse(r.published)
  const docs = items
    .filter(
      (d) =>
        d.ticker === r.ticker &&
        d.stamp <= cutoff &&
        d.stamp >= cutoff - 455 * day &&
        (d.kind === 'annual'
          ? issuerEqual(r.issuer, d.name) && reportLink(d.link, d.ticker)
          : d.kind === 'call' &&
            d.isin === r.isin &&
            d.stamp >= published &&
            isTranscriptUrl(d.link)),
    )
    .sort((a, b) => b.stamp - a.stamp || a.link.localeCompare(b.link))
  const newest = docs.find((d) => d.kind === 'annual')
  return docs.filter((d) => d.kind === 'call' || d === newest)
}
export function sourceBook(db) {
  if (!db?.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='docs45'").get())
    return () => null
  const q = db.prepare(
    'SELECT link,ticker,name,isin,kind,stamp,state,pages,payload,hash FROM docs45 WHERE ticker=? AND stamp BETWEEN ? AND ? ORDER BY stamp DESC',
  )
  return (report, cutoff, sheets = []) => {
    const eligible = eligibleDocs(q.all(report.ticker, cutoff - 455 * day, cutoff), report, cutoff)
    if (!eligible.length) return null
    const documents = eligible.map((d) => ({
      link: d.link,
      kind: d.kind,
      stamp: d.stamp,
      state: d.state || 'queued',
      pages: d.pages,
      hash: d.hash,
    }))
    const hits = []
    for (const d of eligible) {
      if (d.state !== 'evidence' || !d.hash) continue
      for (const item of JSON.parse(d.payload || '[]')) {
        const h = classifyHit(item)
        if (!h || h.page > d.pages || (d.kind === 'call' && !h.speaker)) continue
        const sheet =
          h.direct &&
          sheets.find(
            (s) => s.stamp <= cutoff && s.stamp >= cutoff - 58 * day && s.products[h.keys[0]],
          )
        const price = sheet
          ? {
              ...sheet.products[h.keys[0]],
              month: sheet.month,
              stamp: sheet.stamp,
              link: sheet.url,
            }
          : null
        hits.push({ ...h, kind: d.kind, stamp: d.stamp, link: d.link, price })
      }
    }
    hits.sort(
      (a, b) =>
        Number(b.direct) - Number(a.direct) ||
        Number(a.caution) - Number(b.caution) ||
        b.stamp - a.stamp ||
        b.relevance - a.relevance,
    )
    return { documents, hits: hits.slice(0, 5) }
  }
}
