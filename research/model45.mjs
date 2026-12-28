import { cohorts, firstReports } from '../server/indian-model.mjs'
import { challenger } from '../server/challenger.mjs'
import { factorBank, bound } from '../server/factors.mjs'
import { fitSignal } from '../server/rank43.mjs'
import { ranks, budgetStudy } from '../server/review-budget.mjs'
import { inference } from '../server/inference.mjs'
import { day } from '../server/signal-store.mjs'

const fields = ['materials', 'purchases', 'inventory', 'staff', 'depreciation', 'other']
function mix(r) {
  if (!r || !(r.facts.sales > 0)) return fields.map(() => null)
  return fields.map((k) =>
    Number.isFinite(r.facts[k]) ? (100 * r.facts[k]) / r.facts.sales : null,
  )
}
function subtract(a, b) {
  return a.map((x, i) => (x == null || b[i] == null ? null : x - b[i]))
}
export function costProfile(row) {
  const [now, q, , trigger, last] = [0, 1, 2, 3, 4].map((i) => mix(row.past[i]))
  return {
    code: row.code,
    isin: row.past[0].isin,
    prior: last,
    change: subtract(now, last),
    short: subtract(now, q),
    hurdle: subtract(now, trigger),
  }
}
function dist(x, y) {
  const available = subtract(x.prior, y.prior).filter((v) => v !== null)
  return available.length < 3
    ? Infinity
    : available.reduce((a, v) => a + Math.min(Math.abs(v), 50), 0) / available.length +
        3 * (fields.length - available.length)
}
export function costFeatures(x, dev) {
  const peers = dev
    .filter((r) => r.code !== x.code && r.isin !== x.isin)
    .map((p) => [p, dist(x, p)])
    .filter(([, d]) => Number.isFinite(d))
    .sort((a, b) => a[1] - b[1] || a[0].code.localeCompare(b[0].code))
    .slice(0, 15)
  const relative = x.change.map((v, i) => {
    const a = peers
      .map(([p]) => p.change[i])
      .filter((v) => v != null)
      .sort((l, r) => l - r)
    return v === null || a.length < 5
      ? null
      : v - (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2
  })
  const scale = (a) => a.map((v, i) => (v === null ? 0 : bound(v / [6, 6, 5, 2, 1, 4][i])))
  return [
    ...scale(x.change),
    ...scale(x.short),
    ...scale(x.hurdle),
    ...scale(relative),
    ...x.change.map((v) => Number(v !== null)),
  ]
}
const stress =
  'We expect higher production costs and weaker demand to squeeze margins. Inflation in input and employee costs will reduce profitability.'
const relief =
  'We expect falling raw material costs, stronger demand and better pricing to improve our profit margins.'
export async function scoreText(texts, model) {
  const scores = new Map()
  const list = [...new Set(texts.filter(Boolean))]
  for (let i = 0; i < list.length; i += 14) {
    const docs = list.slice(i, i + 14).map((body, key) => ({ body, key }))
    const query = async (q) =>
      new Map((await model.run({ q, docs })).passages.map((x) => [x.key, x.score]))
    const a = await query(stress),
      b = await query(relief)
    for (const x of docs) {
      const value = bound(6 * (a.get(x.key) - b.get(x.key)))
      if (!Number.isFinite(value)) throw Error('Missing text score')
      scores.set(x.body, value)
    }
  }
  return scores
}
export function enabled(rows, i) {
  const eligible = rows.filter((r) => r.text[i] != null)
  return eligible.length >= 40 && new Set(eligible.map((r) => r.code)).size >= 12
}
function columns(r, cost, mask) {
  return [
    ...r.z,
    ...(cost ? r.add : []),
    ...r.text.flatMap((v, i) => (mask[i] ? [v ?? 0, Number(v != null)] : [])),
  ]
}
function learner(fit, cost, mask) {
  const w = fitSignal(fit.map((r) => ({ ...r, z: columns(r, cost, mask) })))
  if (!w) return null
  return (r) => {
    const change =
      columns(r, cost, mask).reduce((s, x, i) => s + x * w[i + 2], 0) / Math.max(0.5, w[1])
    return Math.asinh(r.base43.score) + 0.5 * change
  }
}
export async function walk(dev, test, db, lookup, now) {
  const train = cohorts(firstReports(dev, now), now)
  const held = cohorts(firstReports(test, now), now)
  const byDate = Map.groupBy(held, (x) => x.cutoff)
  const enrich = factorBank(db),
    past = [],
    scored = [],
    folds = []
  const sheets = db
    .prepare('SELECT payload FROM pink ORDER BY stamp DESC,url')
    .all()
    .map((x) => JSON.parse(x.payload))
  const ai = inference()
  try {
    for (const [cutoff, pool] of Map.groupBy(train, (x) => x.cutoff)) {
      if (
        pool[0].end < '2022-09-30' ||
        pool[0].target > '2026-09-30' ||
        Date.parse(pool[0].target) + 71 * day - 19800000 > now
      )
        continue
      const prior = train.filter((r) => r.cutoff < cutoff && r.labelAt <= cutoff)
      if (prior.length < 40) continue
      const anchor = challenger(prior)
      const batch = byDate.get(cutoff) || [],
        all = [...pool, ...batch]
      enrich(pool, all)
      const mix = pool.map(costProfile)
      const texts = await scoreText(
        all.map((r) => r.factors.guidance?.body),
        ai,
      )
      for (const r of all) {
        if (r.factors.stamp > cutoff) throw Error('Late factor')
        r.base43 = anchor(r)
        r.add = costFeatures(costProfile(r), mix)
        const hits =
          lookup(r.past[0], cutoff, sheets)?.hits.filter((h) => h.direct && h.price) || []
        const price =
          hits.length && new Set(hits.map((h) => h.keys[0])).size === 1 ? hits[0].price : null
        r.text = [
          texts.get(r.factors.guidance?.body) ?? null,
          price ? bound(price.move / 15) : null,
        ]
      }
      const fit = past.filter((r) => r.cutoff < cutoff && r.labelAt <= cutoff)
      past.push(...pool)
      if (!batch.length || fit.length < 80) continue
      const mask = [enabled(fit, 0), enabled(fit, 1)]
      const baseline = learner(fit, false, []),
        costOnly = learner(fit, true, []),
        candidate = mask.some(Boolean) ? learner(fit, true, mask) : costOnly
      const bag = batch.map((x) => ({
        ticker: x.past[0].ticker,
        code: x.code,
        target: x.target,
        cutoff,
        risk: candidate(x),
        legacy: baseline(x),
        flat: x.flat,
        repeat: costOnly(x),
        text: x.text,
        observed: x.y,
        labelAt: x.labelAt,
        source: x.source,
        result: x.result,
      }))
      if (!bag.every((r) => [r.risk, r.flat, r.legacy, r.repeat].every(Number.isFinite)))
        throw Error('Non-finite score')
      const rank = ranks(bag)
      for (const row of bag) row.ranks = rank(row.code)
      scored.push(...bag)
      folds.push({
        target: batch[0].target,
        cutoff,
        latestLabel: Math.max(...fit.map((x) => x.labelAt)),
        train: fit.length,
        eligible: batch.length,
        available: mask.map((_, i) => fit.filter((x) => x.text[i] != null).length),
        enabled: mask,
        testWithEvidence: mask.map((_, i) => batch.filter((x) => x.text[i] != null).length),
      })
    }
  } finally {
    await ai.close()
  }
  const metrics = budgetStudy(scored)
  const budgets = {}
  let pass = true
  for (const pct of [20, 30]) {
    const { all, folds } = metrics[pct]
    const { risk, legacy, flat, repeat } = all.summary
    const compare = (k) => {
      const x = all.summary[k],
        result = all.paired[k]
      const delta = 100 * (risk.hits / risk.reviewed - x.hits / x.reviewed)
      const ok =
        delta > 0 && risk.hits > x.hits && result.wins > result.losses && result.interval?.[0] > 0
      if (k !== 'repeat' && !ok) pass = false
      return { ...result, delta, ok: Boolean(ok) }
    }
    budgets[pct] = {
      candidate: risk,
      model43: legacy,
      lastMargin: flat,
      costOnly: repeat,
      vs43: compare('legacy'),
      vsFlat: compare('flat'),
      vsCost: compare('repeat'),
      folds,
    }
  }
  return {
    scored,
    report: {
      folds,
      budgets,
      pass,
      companies: new Set(scored.map((x) => x.code)).size,
      rows: scored.length,
      known: scored.filter((x) => x.observed !== null).length,
    },
  }
}
