import { cohorts, firstReports } from './indian-model.mjs'
import { challenger } from './challenger.mjs'
import { factorBank, bound } from './factors.mjs'
import { ranks, budgetStudy } from './review-budget.mjs'
import { day } from './signal-store.mjs'

const groups = ['commodity', 'guidance', 'sector', 'market', 'notices']
const blocks = [0, 2, 6, 11, 15, 23]
const groupOf = (i) => blocks.findLastIndex((v) => v <= i)
const dot = (x, w) => x.reduce((n, v, i) => n + v * w[i], 0)
const clipSignal = (x) => Math.asinh(x)
function design(r) {
  return [1, clipSignal(r.base43.score), ...r.z]
}
// Fit a small residual to the prior ranking, using only public outcomes at
// this forecast date. The seasonality score was itself generated out of fold.
export function fitSignal(rows) {
  if (rows.length < 80) return null
  const X = rows.map(design)
  const w = new Float64Array(X[0].length)
  w[1] = 1.4
  for (let step = 0; step < 100; step++) {
    const gradient = new Float64Array(w.length)
    for (let j = 0; j < X.length; j++) {
      const x = X[j],
        err = 1 / (1 + Math.exp(-bound(dot(x, w), 18))) - Number(rows[j].y)
      for (let k = 0; k < w.length; k++) gradient[k] += err * x[k]
    }
    for (let k = 0; k < w.length; k++) {
      const penalty = k === 0 ? 0 : k === 1 ? 0.04 : 0.07
      w[k] -= 0.35 * (gradient[k] / rows.length + penalty * (w[k] - (k === 1 ? 1.4 : 0)))
    }
  }
  return w
}
export function explain(r, w) {
  const parts = Object.fromEntries(groups.map((g) => [g, 0]))
  if (w)
    r.z.forEach((x, i) => {
      parts[groups[groupOf(i)]] += (x * w[i + 2]) / Math.max(0.5, w[1])
    })
  return parts
}
export function evaluate43(dev, db, now = Date.now(), held = null) {
  const training = cohorts(firstReports(dev, now), now)
  const testing = held === null ? training : cohorts(firstReports(held, now), now)
  const byTest = Map.groupBy(testing, (r) => r.cutoff)
  const enrich = factorBank(db)
  const settled = [],
    open = []
  const history = []
  for (const [cutoff, pool] of Map.groupBy(training, (r) => r.cutoff)) {
    if (pool[0].end < '2022-09-30') continue
    const earlier = training.filter((r) => r.cutoff < cutoff && r.labelAt <= cutoff)
    if (earlier.length < 40) continue
    const base = challenger(earlier)
    const batch = byTest.get(cutoff) || []
    const combined = held === null ? pool : [...pool, ...batch]
    enrich(pool, combined)
    for (const r of combined) r.base43 = base(r)
    const labelled = history.filter((r) => r.cutoff < cutoff && r.labelAt <= cutoff)
    const w = fitSignal(labelled)
    history.push(...pool)
    if (!batch.length || !w) continue
    const scored = batch.map((r) => {
      const parts = explain(r, w)
      // Conservative shrinkage chosen on development data, before the issuer test.
      for (const key of groups) parts[key] *= 0.5
      const correction = Object.values(parts).reduce((a, b) => a + b, 0)
      const anchor = clipSignal(r.base43.score)
      return {
        code: r.code,
        ticker: r.past[0].ticker,
        isin: r.past[0].isin,
        end: r.end,
        source: r.source,
        reference: r.reference,
        target: r.target,
        cutoff,
        threshold: r.threshold,
        eligible: batch.length,
        training: labelled.length,
        risk: anchor + correction,
        legacy: r.base43.score,
        flat: r.flat,
        repeat: r.repeat,
        observed: r.y,
        drop: r.drop,
        result: r.result,
        published: r.y === null ? null : new Date(r.labelAt).toISOString(),
        factors: r.factors,
        parts,
        anchor,
        correction,
      }
    })
    const rank = ranks(scored)
    for (const x of scored) x.ranks = rank(x.code)
    if (Date.parse(batch[0].target) + 71 * day - 19800000 > now) open.push(...scored)
    else if (scored.some((x) => x.observed !== null)) settled.push(...scored)
  }
  return { settled, open }
}
export function compare43(rows, weight = 1, omit = null) {
  const items = []
  for (const batch of Map.groupBy(rows, (r) => r.cutoff).values()) {
    const q = batch.map((x) => ({
      ...x,
      risk: x.anchor + weight * (x.correction - (x.parts[omit] || 0)),
    }))
    const rank = ranks(q)
    for (const r of q) items.push({ ...r, ranks: rank(r.code) })
  }
  return budgetStudy(items)
}
export function coverage(rows) {
  const f = (y) => rows.filter((r) => y(r.factors)).length
  return {
    total: rows.length,
    known: rows.filter((r) => r.observed !== null).length,
    issuers: new Set(rows.map((r) => r.code)).size,
    sector: f((v) => v.sector),
    peers: f((v) => v.pressure),
    commodity: f((v) => v.commodity),
    guidance: f((v) => v.guidance),
    market: f((v) => v.prices),
    news: f((v) => v.count > 0),
  }
}
