import { period } from './nse.mjs'
import { createHash } from 'node:crypto'
import { budgetStudy, ranks } from './review-budget.mjs'
import { ensemble, indicators, featureNames } from './ensemble.mjs'
import { challenger } from './challenger.mjs'
const day = 86400000
const clip = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const probability = (x) => 1 / (1 + Math.exp(-clip(x, -30, 30)))
const dot = (w, z) => z.reduce((s, v, j) => s + v * w[j], 0)
const names = [
  'Operating margin',
  'Quarterly change',
  'Annual change',
  'Seasonal gap',
  'Sales growth',
  'Finance cost / sales',
]
export function train(rows, namesOverride = null) {
  const fields = namesOverride || names
  const n = rows.length,
    base = rows.filter((r) => r.y).length / n
  if (n < 40 || base === 0 || base === 1) return null
  // Fixed saturation limits and ridge penalty. Fit all scaling inside the fold.
  const mean = fields.map((_, j) => rows.reduce((v, r) => v + r.x[j], 0) / n)
  const sd = mean.map((m, j) => Math.sqrt(rows.reduce((v, r) => v + (r.x[j] - m) ** 2, 0) / n) || 1)
  const scale = (x) => [1, ...x.map((v, j) => clip((v - mean[j]) / sd[j], -4, 4))]
  const z = rows.map((r) => scale(r.x))
  const w = [Math.log(base / (1 - base)), ...mean.map(() => 0)]
  for (let step = 0; step < 90; step++) {
    const grad = w.map(() => 0)
    for (let i = 0; i < n; i++) {
      const error = probability(dot(w, z[i])) - Number(rows[i].y)
      for (let j = 0; j < w.length; j++) grad[j] += error * z[i][j]
    }
    for (let j = 0; j < w.length; j++)
      w[j] -=
        (namesOverride ? 0.18 : 0.45) * (grad[j] / n + (j ? (namesOverride ? 0.04 : 0.08) * w[j] : 0))
  }
  return {
    base,
    score(x) {
      const v = scale(x)
      const effects = fields
        .map((name, j) => ({ name, effect: v[j + 1] * w[j + 1] }))
        .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect))
      return { risk: probability(dot(w, v)), effects }
    },
  }
}
// First available original only. Every comparison needs the same issuer and fiscal basis.
export function firstReports(records, now = Date.now()) {
  const eligible = records
    .filter(
      (r) =>
        !r.revised &&
        r.basis === 'consolidated' &&
        r.isin &&
        Date.parse(r.published) <= now &&
        Date.parse(r.published) > Date.parse(r.end) &&
        r.facts.sales > 0 &&
        Number.isFinite(r.margin),
    )
    .sort((a, b) => a.published.localeCompare(b.published) || a.link.localeCompare(b.link))
  const picked = new Map()
  for (const r of eligible) {
    const key = r.code + ':' + r.end
    if (!picked.has(key)) picked.set(key, r)
  }
  return [...picked.values()]
}
export function cohorts(originals, now = Date.now()) {
  const data = new Map(originals.map((r) => [r.code + r.end, r]))
  const rows = []
  for (const c of originals) {
    const cutoff = Date.parse(c.end) + 71 * day - 19800000 - 1
    if (cutoff > now) continue
    const get = (n) => data.get(c.code + period(c.end, n))
    const [q, s, a, next] = [-1, -3, -4, 1].map(get)
    if (
      ![c, q, s, a].every(
        (r) => r && r.isin === c.isin && r.ticker === c.ticker && Date.parse(r.published) <= cutoff,
      )
    )
      continue
    const hasNext =
      next?.isin === c.isin &&
      next.ticker === c.ticker &&
      Date.parse(next.published) > cutoff &&
      Date.parse(next.published) <= now
    const delta = c.margin - a.margin,
      season = c.margin - s.margin
    const x = [
      clip(c.margin, -50, 80),
      clip(c.margin - q.margin, -40, 40),
      clip(delta, -40, 40),
      clip(season, -40, 40),
      clip(Math.log(c.facts.sales / a.facts.sales), -1, 1),
      clip((100 * c.facts.finance) / c.facts.sales, 0, 50),
    ]
    if (!x.every(Number.isFinite)) continue
    const history = (k) => {
      const r = get(k)
      return k <= 0 && r?.isin === c.isin && r.ticker === c.ticker && Date.parse(r.published) <= cutoff
        ? r
        : null
    }
    const features = indicators(x, history)
    if (!features.every(Number.isFinite)) continue
    rows.push({
      past: Array.from({ length: 13 }, (_, i) => history(-i)),
      features,
      code: c.code,
      end: c.end,
      cutoff,
      target: period(c.end, 1),
      x,
      flat: -season,
      repeat: -delta,
      threshold: s.margin - 2,
      reference: s.link,
      source: c.link,
      result: hasNext ? next.link : null,
      labelAt: hasNext ? Date.parse(next.published) : Infinity,
      y: hasNext ? next.margin - s.margin <= -2 : null,
      drop: hasNext ? s.margin - next.margin : null,
    })
  }
  return rows.sort((a, b) => a.cutoff - b.cutoff || a.code.localeCompare(b.code))
}
export function evaluate(records, now = Date.now(), cache = new Map(), testRecords = null) {
  const rows = cohorts(firstReports(records, now), now)
  const tests = testRecords === null ? rows : cohorts(firstReports(testRecords, now), now)
  for (const r of tests === rows ? rows : [...rows, ...tests])
    r.inputs = createHash('sha256')
      .update(
        JSON.stringify([
          r.code,
          r.end,
          r.features,
          r.past.map((p) => (p ? [p.margin, p.facts.sales] : null)),
        ]),
      )
      .digest('hex')
  const folds = [],
    predictions = [],
    latest = []
  const methods = ['risk', 'legacy', 'flat', 'repeat']
  const bands = Array.from({ length: 5 }, (_, i) => ({ from: i * 20, n: 0, hits: 0, total: 0 }))
  const summary = Object.fromEntries(methods.map((k) => [k, { hits: 0, reviewed: 0, selected: 0 }]))
  let n = 0,
    events = 0,
    sse = 0,
    naive = 0
  for (const [, batch] of Map.groupBy(tests, (r) => r.cutoff)) {
    const { cutoff, end, target } = batch[0]
    const training = rows.filter((r) => r.cutoff < cutoff && r.labelAt <= cutoff)
    // Cache only fitted outputs, never the joined outcome. A changed input,
    // delayed filing or updated historical label invalidates the affected fold.
    const signature = createHash('sha256')
      .update(training.map((r) => r.inputs + JSON.stringify([r.y, r.drop])).join(''))
      .update('|')
      .update(batch.map((r) => r.inputs).join(''))
      .digest('hex')
    let model = cache.get(cutoff)
    if (model?.signature !== signature) {
      const original = train(training)
      if (!original) continue
      const enhanced = train(
        training.map((r) => ({ x: r.features, y: r.y })),
        featureNames,
      )
      const score = ensemble(training, original.base, enhanced)
      const predict = challenger(training)
      model = {
        signature,
        base: original.base,
        scores: batch.map((r) => ({
          legacy: original.score(r.x).risk,
          ...score(r.features),
          adjustment: predict(r),
        })),
      }
      cache.set(cutoff, model)
    }
    const ranked = batch.map((r, i) => ({ ...r, ...model.scores[i] }))
    const budget = Math.ceil(ranked.length / 5)
    const rank = ranks(ranked)
    for (const r of ranked) r.ranks = rank(r.code)
    ;[...ranked]
      .sort((a, b) => b.adjustment.score - a.adjustment.score || a.code.localeCompare(b.code))
      .forEach((r, i) => {
        r.ranks.challenge = i + 1
      })
    const selected = Object.fromEntries(
      methods.map((k) => [k, new Set(ranked.filter((r) => r.ranks[k] <= budget).map((r) => r.code))]),
    )
    // Rank before observing labels, retain censored rows, allow 70 days for outcomes.
    const matured = Date.parse(target) + 71 * day - 19800000 <= now
    if (!matured) {
      latest.length = 0
      for (const r of ranked)
        latest.push({
          code: r.code,
          end,
          target,
          cutoff,
          risk: r.risk,
          ranks: r.ranks,
          adjustment: r.adjustment,
          originMargin: r.past[0].margin,
          originSales: r.past[0].facts.sales,
          eligible: ranked.length,
          effects: r.effects,
          threshold: r.threshold,
          reference: r.reference,
          source: r.source,
          selected: selected.risk.has(r.code),
          legacyRisk: r.legacy,
          legacyPick: selected.legacy.has(r.code),
          flatPick: selected.flat.has(r.code),
          repeatPick: selected.repeat.has(r.code),
          known: r.y !== null,
          training: training.length,
          base: model.base,
        })
      continue
    }
    const known = ranked.filter((r) => r.y !== null)
    if (!known.length) continue
    n += known.length
    const positive = known.filter((r) => r.y).length
    events += positive
    const fold = {
      end,
      target,
      cutoff,
      training: training.length,
      eligible: ranked.length,
      n: known.length,
      events: positive,
      budget,
      hits: 0,
      reviewed: 0,
      comparison: {},
    }
    for (const key of methods) {
      const matched = known.filter((r) => selected[key].has(r.code))
      const hits = matched.filter((r) => r.y).length
      summary[key].hits += hits
      summary[key].reviewed += matched.length
      summary[key].selected += budget
      fold.comparison[key] = { hits, reviewed: matched.length, selected: budget }
      if (key === 'risk') Object.assign(fold, { hits, reviewed: matched.length })
    }
    for (const r of ranked) {
      if (r.y !== null) {
        const band = bands[Math.min(4, Math.floor(r.risk * 5))]
        band.n++
        band.hits += Number(r.y)
        band.total += r.risk
        sse += (r.risk - Number(r.y)) ** 2
        naive += (model.base - Number(r.y)) ** 2
      }
      predictions.push({
        code: r.code,
        end,
        target,
        cutoff,
        risk: r.risk,
        drop: r.drop,
        ranks: r.ranks,
        eligible: ranked.length,
        rankModel: r.ranks.risk,
        rankChallenge: r.ranks.challenge,
        challengeScore: r.adjustment.score,
        rankLegacy: r.ranks.legacy,
        rankFlat: r.ranks.flat,
        rankRepeat: r.ranks.repeat,
        observed: r.y,
        resultPublished: r.y !== null ? new Date(r.labelAt).toISOString() : null,
        threshold: r.threshold,
        source: r.source,
        reference: r.reference,
        result: r.result,
        base: model.base,
        training: training.length,
        model: selected.risk.has(r.code),
        legacy: selected.legacy.has(r.code),
        legacyRisk: r.legacy,
        flat: selected.flat.has(r.code),
        repeat: selected.repeat.has(r.code),
      })
    }
    folds.push(fold)
  }
  return {
    n,
    events,
    legacyBrier: n
      ? predictions.reduce(
          (t, p) => t + (p.observed === null ? 0 : (p.legacyRisk - Number(p.observed)) ** 2),
          0,
        ) / n
      : null,
    summary,
    folds,
    study: budgetStudy(predictions),
    trial: budgetStudy(predictions.map((p) => ({ ...p, ranks: { ...p.ranks, risk: p.rankChallenge } }))),
    brier: n ? sse / n : null,
    bands: bands.filter((b) => b.n),
    baseBrier: n ? naive / n : null,
    latest,
    predictions,
  }
}
