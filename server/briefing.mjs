import { period } from './nse.mjs'

// Project the earnings archive onto the fields needed by the home page. Use the
// existing risk ranks, even if some higher-ranked companies have already filed.
export function briefing(panel) {
  const records = panel.records()
  const seen = new Set()
  const companies = []
  let first
  const series = new Map()
  for (const { code } of records.values()) {
    if (seen.has(code)) continue
    seen.add(code)
    const f = panel.folder(code)
    if (!f) continue
    const { ticker, name, end, margin, shift, growth, score } = f
    const pending = score && !score.known
    const rank = pending ? score.ranks.risk : null
    const head = records.get(f.data[0]?.id)?.report
    const sales = head?.facts?.sales
    const detail = rank != null && head ? profile(f, records) : null
    if (detail) series.set(code, detail)
    companies.push({
      code,
      ticker,
      name,
      end,
      margin,
      shift,
      growth,
      rank,
      sales: Number.isFinite(sales) ? sales : null,
      trend: detail?.quarters.map((q) => q.margin),
      target: pending ? score.target : null,
    })
    if (rank !== null && (!first || rank < first.score.ranks.risk)) first = f
  }
  if (!first) return { companies }
  const leaders = companies
    .filter((c) => c.rank != null && c.sales >= 500 && c.trend?.every(Number.isFinite))
    .sort((a, b) => a.rank - b.rank)
  return { companies, lead: series.get(first.code), focus: series.get(leaders[0]?.code) }
}
function profile(first, records) {
  const head = records.get(first.data[0].id).report
  const quarters = [-4, -3, -2, -1, 0].map((offset) => {
    const end = period(head.end, offset)
    // Folders store the most recent revision first. A missing period remains
    // missing, even if a different security once traded under this code.
    const row = first.data.find((d) => {
      if (d.end !== end) return false
      const filing = records.get(d.id).report
      return (
        filing.ticker === head.ticker && filing.isin === head.isin && filing.basis === head.basis
      )
    })
    return { end, margin: row?.margin ?? null }
  })
  const item = first.bridge?.items.find(
    (i) => i.name !== 'Remaining costs' && Math.abs(i.pp) >= 0.01,
  )
  const driver = item && { name: item.name, pp: item.pp }
  return { code: first.code, quarters, driver }
}

// Keep one projection of public results in the same SQLite volume as the
// archive. Never persist watchlists, personal data or the underlying reports.
const savedKey = 'home-briefing-v1'
const maxAge = 36 * 60 * 60 * 1000

export function mountBriefing(app, panel, store, now = Date.now) {
  let snapshot, source
  app.get('/api/v1/briefing', async (_, reply) => {
    const { at, health } = panel.status()
    reply.header('cache-control', 'no-store')
    // Only a worker that hasn't published its first snapshot can fall back.
    // An empty but completed archive is authoritative.
    if (!at && store && !panel.records().size) {
      try {
        const saved = store.meta(savedKey)
        const age = now() - saved?.at
        if (saved?.companies?.length && age >= 0 && age <= maxAge)
          return reply.send({ ...saved, health, restoring: true })
      } catch {
        app.log.warn('Could not read the saved home briefing')
      }
    }
    // A collector refresh replaces the archive in one operation.
    if (source?.deref() !== panel.records()) {
      snapshot = briefing(panel)
      // Keeping a strong reference here pinned every superseded company
      // statement until the next visit to Home.
      source = new WeakRef(panel.records())
      if (store && at) {
        try {
          store.put(savedKey, snapshot.companies.length ? { ...snapshot, at } : null)
        } catch {
          app.log.warn('Could not save the home briefing')
        }
      }
    }
    return reply.send({ ...snapshot, at, health })
  })
}
