// Compare the original, pre-reconciliation aggregates against a local replay.
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
// Run from the root of MarginWatch (original archive at b98153d) with Node 24.14+ and private archives.
// No network requests. Source archives are opened read-only.
const { ensemble, featureNames } = await import(
  pathToFileURL(resolve('server/ensemble.mjs')).href
)
import { DatabaseSync } from 'node:sqlite'
const { readRecords } = await import(
  pathToFileURL(resolve('server/panel.mjs')).href
)
const { evaluate, cohorts, firstReports, train } = await import(
  pathToFileURL(resolve('server/indian-model.mjs')).href
)
import { readFileSync } from 'node:fs'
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

// Logistic recalibration on earlier development predictions only.
// logit(p_cal) = a + b * logit(p), penalty toward (0,1).
const logit = (p) => Math.log(p / (1 - p))
const sigmoid = (x) => 1 / (1 + Math.exp(-x))
function fitProbability(history) {
  if (history.length < 200) return (p) => p
  let a = 0,
    b = 1
  for (let s = 0; s < 15; s++) {
    let u = a,
      v = b - 1,
      A = 1,
      B = 0,
      D = 1
    for (const r of history) {
      const x = logit(r.risk),
        p = sigmoid(a + b * x),
        w = p * (1 - p),
        e = p - Number(r.observed)
      u += e
      v += e * x
      A += w
      B += w * x
      D += w * x * x
    }
    const det = A * D - B * B
    a -= (D * u - B * v) / det
    b -= (A * v - B * u) / det
  }
  if (!(b > 0) || !Number.isFinite(a + b)) throw Error('invalid calibration')
  return (p) => sigmoid(a + b * logit(p))
}
const pastStudies = new Map()

const outputs = []
const dev43 = get('research-v43-train'),
  raw42 = get('v42-unseen'),
  raw43 = get('v43-unseen')
for (const v of [42, 43, 45]) {
  const dev = v === 42 ? get('research-v42-train') : dev43
  const raw =
    v === 42
      ? [...raw42, ...get('v42-extra')]
      : v === 43
        ? raw43
        : get('study45/holdout')
  const seen = new Set(
    (v === 45 ? [...dev, ...raw42, ...raw43] : dev).flatMap(
      v === 45 ? names : ids,
    ),
  )
  const bad = new Set(
    raw
      .filter((x) => (v === 45 ? names(x) : ids(x)).some((k) => seen.has(k)))
      .flatMap((x) => (v === 45 ? [x.code] : ids(x))),
  )
  const hold = raw.filter((x) => !ids(x).some((k) => bad.has(k)))
  const now = Date.parse(
    v === 42
      ? '2026-12-27T12:36:00Z'
      : v === 43
        ? '2026-12-27T13:07:00Z'
        : '2026-12-28T00:00:00Z',
  )
  const original = firstReports(hold, now),
    map = new Map(cohorts(original, now).map((r) => [r.source, r]))
  const training = cohorts(firstReports(dev, now), now)
  // Prior development folds only. The holdout never enters this calibrator.
  if (!pastStudies.has(dev))
    pastStudies.set(dev, evaluate(dev, now).predictions)
  const past = pastStudies.get(dev)
  const adjusted = new Map()
  function revised(r) {
    if (!adjusted.has(r.cutoff)) {
      const l = past.filter(
        (t) =>
          t.cutoff < r.cutoff &&
          t.observed !== null &&
          Date.parse(t.resultPublished) <= r.cutoff,
      )
      adjusted.set(r.cutoff, fitProbability(l))
    }
    return +adjusted.get(r.cutoff)(r.risk).toFixed(7)
  }
  const fitted = new Map()
  function trimmed(row, n) {
    return row.features.map((x, i) => ((n === 1 ? i === 3 : i < n) ? x : 0))
  }
  const bin = (x) => Math.max(-5, Math.min(5, Math.floor(x / 2)))
  function calibrate(r) {
    if (!fitted.has(r.cutoff)) {
      const d = training.filter(
        (t) => t.cutoff < r.cutoff && t.labelAt <= r.cutoff,
      )
      if (d.length !== r.training) throw Error('ntrain')
      const logistic = train(
        d.map((t) => ({ x: [t.x[3]], y: t.y })),
        ['seasonal gap'],
      )
      const reduceTo = (n) => {
        const small = d.map((t) => ({ features: trimmed(t, n), y: t.y }))
        const fit = train(
          small.map((t) => ({ x: t.features, y: t.y })),
          featureNames,
        )
        const score = ensemble(small, fit.base, fit)
        return (t) => score(trimmed(t, n)).risk
      }
      const byGap = Map.groupBy(d, (t) => bin(t.x[3]))
      const frequency = (t) => {
        const peers = byGap.get(bin(t.x[3])) || []
        return (
          (peers.filter((g) => g.y).length + 10 * logistic.base) /
          (peers.length + 10)
        )
      }
      const rules = [
        (t) => logistic.score([t.x[3]]).risk,
        reduceTo(1),
        reduceTo(6),
        frequency,
      ]
      fitted.set(r.cutoff, (t) => rules.map((f) => +f(t).toFixed(7)))
    }
    return fitted.get(r.cutoff)(map.get(r.source))
  }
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
      row.rankFlat ===
        Number(r[header.indexOf(v === 45 ? 'flat_rank' : 'rankFlat')]) &&
      String(row.observed ?? '') ===
        r[header.indexOf(v === 45 ? 'outcome' : 'observed')] &&
      (v !== 42 || row.rankModel === Number(r[header.indexOf('rankModel')]))
    )
      verified++
  }
  if (verified !== rows.length || verified !== records.length)
    throw Error('audit mismatch')
  // Dates, ranks, observed label, filters, then model and comparator probabilities.
  outputs.push({
    v,
    rows: rows.map((r) => {
      const [linear, one, six, bins] = calibrate(r)
      return [
        r.target,
        r.rankModel,
        r.rankFlat,
        r.observed,
        +(r.sales >= 500 && r.complete),
        +['111111', '123456', '999999', '000000'].includes(r.code),
        +r.threshold.toFixed(4),
        +r.risk.toFixed(7),
        +r.base.toFixed(7),
        r.rankLegacy,
        r.rankRepeat,
        r.drop == null ? null : +r.drop.toFixed(4),
        linear,
        +r.legacyRisk.toFixed(7),
        one,
        six,
        bins,
        revised(r),
      ]
    }),
  })
}

const full = outputs.flatMap((g) => g.rows)
const choices = ['all']
const cohortsByFilter = {
  all: () => true,
  home: (r) => r[4],
  sensitivity: (r) => !r[5] && Math.abs(r[6]) <= 100,
}
const cases = (g, filter) =>
  [...Map.groupBy(g.rows.filter(cohortsByFilter[filter]), (r) => r[0])].sort(
    ([a], [b]) => a.localeCompare(b),
  )
const ranking = [
  [
    'sample',
    'archive',
    'target',
    'budget',
    'n',
    'slots',
    'shared',
    'shared_hits',
    'shared_unknown',
    'unique_each',
    'model_unique_hits',
    'rule_unique_hits',
    'model_unique_unknown',
    'rule_unique_unknown',
    'net_known_hits',
    'worst_net',
    'best_net',
  ],
]
const sum = (a, f) => a.reduce((s, v) => s + f(v), 0)
const hits = (a) => sum(a, (v) => Number(v[3]))
const missing = (a) => sum(a, (v) => +(v[3] == null))
for (const filter of choices)
  for (const g of outputs)
    for (const [q, l] of cases(g, filter))
      for (const p of [20, 30]) {
        const k = Math.ceil((l.length * p) / 100)
        const take = (i) =>
          new Set([...l].sort((a, b) => a[i] - b[i]).slice(0, k))
        const m = take(1),
          b = take(2)
        const shared = [...m].filter((r) => b.has(r)),
          a = [...m].filter((r) => !b.has(r)),
          c = [...b].filter((r) => !m.has(r))
        if (a.length !== c.length) throw Error('unequal lists')
        const d = hits(a) - hits(c)
        ranking.push([
          filter,
          g.v,
          q,
          p,
          l.length,
          k,
          shared.length,
          hits(shared),
          missing(shared),
          a.length,
          hits(a),
          hits(c),
          missing(a),
          missing(c),
          d,
          d - missing(c),
          d + missing(a),
        ])
      }
const round = (x) => Number(x.toFixed(7))
const mean = (a, f) => (a.length ? round(sum(a, f) / a.length) : '')
const methods = {
  ensemble24: 7,
  frequency: 16,
  ensemble6: 15,
  ensemble1: 14,
  ridge1: 12,
  legacy6: 13,
  base: 8,
  recalibrated: 17,
}
const probability = [
  [
    'sample',
    'target',
    'method',
    'known',
    'unknown',
    'events',
    'mean_p',
    'event_rate',
    'brier',
    'log_loss',
    'worst_gain_all',
    'best_gain_all',
  ],
]
for (const filter of choices) {
  const g = full.filter(cohortsByFilter[filter])
  for (const [q, l] of [['all', g], ...cases({ rows: g }, 'all')]) {
    const obs = l.filter((r) => r[3] != null)
    for (const [key, i] of Object.entries(methods)) {
      const gain = (r, y) => (r[i] - y) ** 2 - (r[7] - y) ** 2
      const bound = (f) =>
        mean(l, (r) =>
          r[3] == null ? f(gain(r, 0), gain(r, 1)) : gain(r, +r[3]),
        )
      probability.push([
        filter,
        q,
        key,
        obs.length,
        missing(l),
        hits(obs),
        mean(obs, (r) => r[i]),
        mean(obs, (r) => +r[3]),
        mean(obs, (r) => (r[i] - r[3]) ** 2),
        mean(obs, (r) => -Math.log(Math.max(1e-12, r[3] ? r[i] : 1 - r[i]))),
        bound(Math.min),
        bound(Math.max),
      ])
    }
  }
}
const calibration = [
  [
    'sample',
    'method',
    'low_inclusive',
    'high_exclusive',
    'known',
    'unknown',
    'events',
    'mean_p',
    'event_rate',
  ],
]
for (const f of choices)
  for (const j of [7, 17])
    for (let i = 0; i < 5; i++) {
      const g = full.filter(
        (r) => cohortsByFilter[f](r) && Math.min(Math.floor(5 * r[j]), 4) === i,
      )
      const s = g.filter((r) => r[3] != null)
      calibration.push([
        f,
        j === 7 ? 'ensemble24' : 'recalibrated',
        i / 5,
        (i + 1) / 5,
        s.length,
        missing(g),
        hits(s),
        mean(s, (r) => r[j]),
        mean(s, (r) => +r[3]),
      ])
    }

for (const [name, rows] of Object.entries({ ranking, probabilities: probability, calibration })) {
  const body = rows.map((r) => r.join(',')).join('\n')
  const expected = readFileSync(new URL('./results/india-411/' + name + '.csv', import.meta.url), 'utf8')
  const same = body === expected.replaceAll('\r', '').trim()
  console.log(name, rows.length - 1, same ? 'matched' : 'DIFFERS')
  if (!same) process.exitCode = 1
}
