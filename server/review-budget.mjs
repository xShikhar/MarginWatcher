export const budgets = [5, 10, 20, 30]
export const methods = ['risk', 'legacy', 'flat', 'repeat']
export function ranks(rows) {
  const order = {}
  for (const key of methods) {
    const sorted = [...rows].sort((a, b) => b[key] - a[key] || a.code.localeCompare(b.code))
    order[key] = new Map(sorted.map((r, i) => [r.code, i + 1]))
  }
  return (code) => Object.fromEntries(methods.map((k) => [k, order[k].get(code)]))
}
function byQuarter(batch, pct) {
  const budget = Math.ceil((batch.length * pct) / 100)
  const known = batch.filter((p) => p.observed !== null)
  const count = known.length,
    events = known.filter((p) => p.observed).length
  const metrics = {}
  for (const k of methods) {
    const matched = known.filter((p) => p.ranks[k] <= budget)
    metrics[k] = {
      hits: matched.filter((p) => p.observed).length,
      reviewed: matched.length,
      selected: budget,
    }
  }
  return { target: batch[0].target, count, events, metrics }
}
const precision = (m) => (m.reviewed ? (100 * m.hits) / m.reviewed : null)
// Resample entire paired target quarters to preserve shared earnings shocks.
// This is a sensitivity check, not an independent-firm significance test.
function paired(folds, key) {
  let wins = 0,
    losses = 0,
    ties = 0
  const pairs = []
  for (const { metrics: m } of folds) {
    const risk = precision(m.risk),
      alt = precision(m[key])
    if (risk == null || alt == null) continue
    if (risk > alt) wins++
    else if (risk < alt) losses++
    else ties++
    pairs.push([m.risk, m[key]])
  }
  if (pairs.length < 8) return { wins, losses, ties, interval: null }
  let seed = 79217
  const diffs = []
  for (let i = 0; i < 1200; i++) {
    let h = 0,
      m = 0,
      hb = 0,
      mb = 0
    for (let j = 0; j < pairs.length; j++) {
      seed = (1664525 * seed + 1013904223) >>> 0
      const [a, b] = pairs[Math.floor((pairs.length * seed) / 4294967296)]
      h += a.hits
      m += a.reviewed
      hb += b.hits
      mb += b.reviewed
    }
    diffs.push(100 * (h / m - hb / mb))
  }
  diffs.sort((a, b) => a - b)
  return { wins, losses, ties, interval: [diffs[30], diffs[1169]] }
}
function pooled(folds) {
  const summary = {}
  for (const k of methods) {
    const s = { hits: 0, reviewed: 0, selected: 0 }
    for (const f of folds) for (const field of Object.keys(s)) s[field] += f.metrics[k][field]
    summary[k] = s
  }
  return {
    summary,
    n: folds.reduce((s, f) => s + f.count, 0),
    events: folds.reduce((s, f) => s + f.events, 0),
    quarters: folds.length,
    paired: Object.fromEntries(methods.slice(1).map((k) => [k, paired(folds, k)])),
  }
}
export function budgetStudy(predictions) {
  const groups = [...Map.groupBy(predictions, (p) => p.target).values()]
  return Object.fromEntries(
    budgets.map((pct) => {
      const folds = groups.map((batch) => byQuarter(batch, pct))
      return [pct, { all: pooled(folds), recent: pooled(folds.slice(-4)), folds }]
    }),
  )
}
