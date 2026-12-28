// Read-only check of the local application. No exchange requests or user data.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'

const url = 'http://127.0.0.1:4173/api/v1/'
const read = async (path) => {
  const r = await fetch(url + path, { signal: AbortSignal.timeout(20000), redirect: 'error' })
  assert.ok(r.ok, path + ' HTTP ' + r.status)
  return r.json()
}
let brief, history
for (let attempt = 0; attempt < 3; attempt++) {
  ;[brief, history] = await Promise.all([read('briefing'), read('history')])
  if (brief.at === history.counts.at) break
}
assert.ok(brief.at, 'Earnings archive is starting. Retry after indexing.')
assert.equal(brief.at, history.counts.at, 'Archive refreshed mid-check. Retry.')
const firms = new Map(history.summary.map((f) => [f.code, f]))
assert.equal(brief.companies.length, firms.size)
assert.equal(new Set(brief.companies.map((f) => f.code)).size, firms.size)
for (const r of brief.companies) {
  const f = firms.get(r.code)
  assert.ok(f)
  for (const k of ['ticker', 'end', 'margin', 'growth', 'shift'])
    assert.equal(r[k], f[k], r.code + ' ' + k)
  assert.equal(r.rank, f.score && !f.score.known ? f.score.ranks.risk : null)
}
const open = brief.companies.filter((r) => r.rank != null).sort((a, b) => a.rank - b.rank)
assert.equal(open[0]?.code, brief.lead?.code)
const s = await read('signals'),
  rows = s.rows
assert.ok(rows.length, 'No captured cohort available. Do not score an empty list.')
const target = rows[0].target
const n = rows.length
const count = (fn) => rows.filter(fn).length
assert.equal(new Set(rows.map((r) => r.code)).size, n)
for (const r of rows) {
  assert.equal(r.target, target)
  assert.equal(r.eligible, n)
  assert.ok(r.factors.stamp <= r.cutoff && r.cutoff <= r.captured)
  assert.ok(r.captured < Date.parse(target + 'T00:00:00+05:30') + 86400000)
  if (r.observed != null) {
    assert.ok(r.result && Number.isFinite(r.actual) && Date.parse(r.published) > r.captured)
    assert.equal(r.observed, r.actual <= r.threshold)
  }
}
const observed = count((r) => r.observed != null)
const comparison = []
for (const [rank, method] of [
  ['flat', 'Last margin'],
  ['legacy', 'Seasonal'],
  ['risk', 'Signals'],
]) {
  const unique = new Set(rows.map((r) => r.ranks[rank]))
  assert.equal(unique.size, n)
  assert.ok([...unique].every((v) => Number.isInteger(v) && v >= 1 && v <= n))
  for (const budget of [20, 30]) {
    const slots = Math.ceil((n * budget) / 100)
    const known = rows.filter((r) => r.ranks[rank] <= slots && r.observed != null)
    const hits = known.filter((r) => r.observed).length
    comparison.push({
      method,
      budget,
      slots,
      observed: known.length,
      pending: slots - known.length,
      hits,
      precision: known.length ? hits / known.length : null,
    })
  }
}
const report = {
  checked: new Date().toISOString(),
  homepage: {
    companies: firms.size,
    open: open.length,
    first: open[0]?.ticker,
    historyMatches: true,
    missingAnnualComparison: brief.companies.filter((r) => r.shift == null).length,
    delay: brief.health,
  },
  forward: { target, recorded: n, observed, pending: n - observed, comparison },
  coverage: {
    ...s.coverage,
    allFour: count(
      ({ factors: f }) => f.commodity && f.guidance && f.pressure && (f.prices || f.count),
    ),
    matchedSpeakers: count((r) => r.attribution?.state === 'roster match'),
  },
  delays: s.issues,
}
const json = JSON.stringify(report, null, 2) + '\n'
if (process.argv[2]) writeFileSync(process.argv[2], json)
console.log(json)
