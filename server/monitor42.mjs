import { budgetStudy } from './review-budget.mjs'

export function matchesLocked(entry, doc, now = Date.now()) {
  const r = doc?.report
  return Boolean(
    entry &&
    r &&
    doc.stage === 'ready' &&
    !doc.archive &&
    !doc.revision &&
    !r.revised &&
    !/\b(?:revised|revision|corrigendum|restated)\b/i.test(doc.description || '') &&
    entry.code === r.code &&
    entry.ticker === r.ticker &&
    entry.isin &&
    entry.isin === r.isin &&
    entry.target === r.end &&
    r.basis === 'consolidated' &&
    r.facts.sales > 0 &&
    Number.isFinite(r.margin) &&
    Date.parse(doc.published) > Date.parse(entry.captured) &&
    Date.parse(doc.published) <= now,
  )
}
export function triggerText(entry, report) {
  const delta = report.margin - entry.threshold
  return (
    ' · ' +
    (delta <= 0 ? 'trigger reached' : 'above trigger') +
    ' · ' +
    Math.abs(delta).toFixed(2) +
    ' pp ' +
    (delta > 0 ? 'above' : delta < 0 ? 'below' : 'from') +
    ' ' +
    entry.threshold.toFixed(2) +
    '%'
  )
}
export function resultBoard(rows, originals, now = Date.now()) {
  const lookup = new Map(rows.map((r) => [r.target + '|' + r.code, r]))
  const early = new Map()
  const targets = [...new Set(rows.map((r) => r.target))]
  for (const end of targets) {
    for (const doc of originals(end)) {
      const key = end + '|' + doc.report.code
      if (!early.has(key) && matchesLocked(lookup.get(key), doc, now)) early.set(key, doc)
    }
  }
  const display = rows.map((r) => {
    const bse = early.get(r.target + '|' + r.code)
    return {
      ...r,
      provisional: bse
        ? { margin: bse.report.margin, result: bse.link, published: bse.published }
        : null,
    }
  })
  const study = budgetStudy(
    rows.map((r) => ({
      target: r.target,
      observed: r.observed ?? null,
      ranks: { risk: r.rankChallenge, flat: r.rankFlat, repeat: r.rankRepeat, legacy: r.rankModel },
    })),
  )
  return { rows: display, targets, study, at: now }
}
// Reconcile the annual consolidated margin movement, including unitemised
// operating expenses. Only compare components reported by both statements.
export function costBridge(head, prior) {
  if (
    !prior ||
    !head.isin ||
    prior.isin !== head.isin ||
    head.ticker !== prior.ticker ||
    head.code !== prior.code ||
    head.basis !== prior.basis ||
    !head.facts.sales ||
    !prior.facts.sales
  )
    return null
  const list = []
  for (const [name, keys] of [
    ['Inputs and inventory', ['materials', 'purchases', 'inventory']],
    ['Employees', ['staff']],
    ['Depreciation', ['depreciation']],
    ['Other expenses', ['other']],
  ]) {
    const available = keys.filter(
      (k) => Number.isFinite(head.facts[k]) && Number.isFinite(prior.facts[k]),
    )
    if (!available.length) continue
    const share = (r) => (100 * available.reduce((s, k) => s + r.facts[k], 0)) / r.facts.sales
    const pp = share(prior) - share(head)
    list.push({ name, pp })
  }
  const pp = head.margin - prior.margin
  list.push({ name: 'Remaining costs', pp: pp - list.reduce((s, x) => s + x.pp, 0) })
  const scale = head.facts.sales / 100
  const salesEffect = ((head.facts.sales - prior.facts.sales) * prior.margin) / 100
  return {
    end: head.end,
    then: prior.end,
    source: head.link,
    reference: prior.link,
    salesEffect,
    change: pp,
    profitEffect: pp * scale,
    items: list
      .map((x) => ({ ...x, crore: x.pp * scale }))
      .sort((a, b) => Math.abs(b.pp) - Math.abs(a.pp)),
  }
}
