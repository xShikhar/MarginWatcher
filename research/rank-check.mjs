// Historical diagnostic. Run from the repository root. No fitting on evaluation issuers.
import { resolve, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { readRecords } from '../server/panel.mjs'
import { evaluate, cohorts, firstReports } from '../server/indian-model.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
const dir = resolve(process.argv[2])
const updates = JSON.parse(readFileSync(join(dir, 'reconciliation.json'), 'utf8')).audit
const match = (panel, symbol, target) => [panel, symbol, target].join('|')
const byId = new Map(updates.map((r) => [match(r.panel, r.symbol, r.target), r]))
const budgets = [20, 30]
const weights = [0, 0.25, 0.5, 0.75, 1]
function chosen(rows, p, w) {
  const rank = (r) => w * r.rankModel + (1 - w) * r.rankFlat
  return [...rows]
    .sort((a, b) => rank(a) - rank(b) || a.code.localeCompare(b.code))
    .slice(0, Math.ceil((rows.length * p) / 100))
}
function fit(past, cutoff) {
  // Rank full past panels before looking at outcome availability.
  const groups = [
    ...Map.groupBy(
      past.filter((r) => Date.parse(r.target) + 71 * 86400000 <= cutoff),
      (r) => r.target,
    ).values(),
  ]
  let best = 0,
    utility = -1
  for (const w of weights) {
    let value = 0
    for (const p of budgets) {
      let hits = 0,
        n = 0
      for (const g of groups) {
        const list = chosen(g, p, w)
        n += list.length
        hits += list.filter(
          (r) => r.observed === true && Date.parse(r.resultPublished) <= cutoff,
        ).length
      }
      value += hits / (n || 1)
    }
    if (value > utility) {
      utility = value
      best = w
    }
  }
  return best
}
const get = (f) => {
  const db = new DatabaseSync('var/' + f + '.sqlite', { readOnly: true })
  try {
    return readRecords({ db }).sort((a, b) => a.link.localeCompare(b.link))
  } finally {
    db.close()
  }
}
const ids = (r) => [r.code, r.ticker, r.isin].filter(Boolean)
const names = (r) =>
  [
    ...ids(r),
    r.issuer
      ?.toLowerCase()
      .replace(/\b(?:ltd|limited)\b/g, '')
      .replace(/[^a-z0-9]/g, ''),
  ].filter(Boolean)

const pastStudies = new Map()

const outputs = []
const dev43 = get('research-v43-train'),
  raw42 = get('v42-unseen'),
  raw43 = get('v43-unseen')
for (const v of [42, 43, 45]) {
  const dev = v === 42 ? get('research-v42-train') : dev43
  const raw = v === 42 ? [...raw42, ...get('v42-extra')] : v === 43 ? raw43 : get('study45/holdout')
  const seen = new Set(
    (v === 45 ? [...dev, ...raw42, ...raw43] : dev).flatMap(v === 45 ? names : ids),
  )
  const bad = new Set(
    raw
      .filter((x) => (v === 45 ? names(x) : ids(x)).some((k) => seen.has(k)))
      .flatMap((x) => (v === 45 ? [x.code] : ids(x))),
  )
  const hold = raw.filter((x) => !ids(x).some((k) => bad.has(k)))
  const now = Date.parse(
    v === 42 ? '2026-12-27T12:36:00Z' : v === 43 ? '2026-12-27T13:07:00Z' : '2026-12-28T00:00:00Z',
  )
  const original = firstReports(hold, now),
    map = new Map(cohorts(original, now).map((r) => [r.source, r]))
  const training = cohorts(firstReports(dev, now), now)
  // Prior development folds only. The holdout never enters this calibrator.
  if (!pastStudies.has(dev)) pastStudies.set(dev, evaluate(dev, now).predictions)
  const past = pastStudies.get(dev)
  const study = evaluate(dev, now, new Map(), hold)
  const rows = study.predictions
    .filter((r) => r.target >= '2024-03-31' && r.target <= '2026-09-30')
    .map((x) => ({
      ...x,
      ...{
        sales: map.get(x.source).past[0].facts.sales,
        complete: map.get(x.source).past.slice(0, 5).every(Boolean),
        past: map.get(x.source).past,
      },
    }))
  const by = new Map(rows.map((r) => [r.source, r]))
  const [header, ...records] = readFileSync(
    v === 45 ? 'var/study45/unseen.csv' : 'var/transfer-' + v + '.csv',
    'utf8',
  )
    .trim()
    .split(/\r?\n/)
    .map((s) => (s[0] === '"' ? s.slice(1, -1).split('","') : s.split(',')))
  let verified = 0
  for (const r of records) {
    const row = by.get(r[header.indexOf(v === 45 ? 'input' : 'source')])
    if (
      row &&
      row.rankFlat === Number(r[header.indexOf(v === 45 ? 'flat_rank' : 'rankFlat')]) &&
      String(row.observed ?? '') === r[header.indexOf(v === 45 ? 'outcome' : 'observed')] &&
      (v !== 42 || row.rankModel === Number(r[header.indexOf('rankModel')]))
    )
      verified++
  }
  if (verified !== rows.length || verified !== records.length) throw Error('audit mismatch')

  for (const [target, batch] of Map.groupBy(rows, (r) => r.target)) {
    const weight = fit(past, batch[0].cutoff)
    for (const r of batch) {
      const u = byId.get(match(v, r.past[0].ticker, target))
      if ((r.observed == null) !== Boolean(u)) throw Error('Incomplete reconciliation')
      r.corrected = r.observed ?? u.observed ?? null
    }
    for (const p of budgets) {
      const x = { v, target, p, weight, slots: Math.ceil((batch.length * p) / 100) }
      for (const [label, w] of [
        ['model', 1],
        ['baseline', 0],
        ['adaptive', weight],
      ]) {
        const list = chosen(batch, p, w)
        x[label] = {
          original: list.filter((r) => r.observed).length,
          hits: list.filter((r) => r.corrected).length,
          unknown: list.filter((r) => r.corrected == null).length,
        }
      }
      outputs.push(x)
    }
  }
}
const summary = budgets.map((p) => {
  const list = outputs.filter((r) => r.p === p)
  const sum = (f) => list.reduce((s, r) => s + f(r), 0)
  return {
    p,
    slots: sum((r) => r.slots),
    ...Object.fromEntries(
      ['model', 'baseline', 'adaptive'].map((name) => [
        name,
        Object.fromEntries(['original', 'hits', 'unknown'].map((k) => [k, sum((r) => r[name][k])])),
      ]),
    ),
  }
})
console.log(JSON.stringify(summary))
writeFileSync(join(dir, 'ranking-check.json'), JSON.stringify({ summary, outputs }, null, 2))
