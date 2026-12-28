const clip = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const sigmoid = (x) => 1 / (1 + Math.exp(-clip(x, -24, 24)))
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length
const median = (a) => {
  const b = [...a].sort((u, v) => u - v)
  return (b[Math.floor((b.length - 1) / 2)] + b[Math.floor(b.length / 2)]) / 2
}
export const featureNames = [
  'Operating margin',
  'Quarterly change',
  'Annual change',
  'Seasonal gap',
  'Sales growth',
  'Finance cost / sales',
  'Distance to threshold',
  'Three-quarter trend vs threshold',
  'Typical margin vs threshold',
  'Margin variability',
  'Annual pressure vs variability',
  'Prior annual pressure',
  'Seasonal adjustment',
  'Two-year seasonal gap',
  'Staff costs / sales',
  'Materials / sales',
  'Change in staff burden',
  'Change in input burden',
  'Sales momentum',
  'Depreciation / sales',
  'Historical compression frequency',
  'Sales scale',
  'Previous quarter vs threshold',
  'Prior seasonal spike',
]
export function indicators(basic, get) {
  const [c, q, two, s, a] = [0, -1, -2, -3, -4].map(get)
  const before = [c, q, two, s, a, get(-5), get(-6), get(-7), get(-8)]
  const recent = [c, q, two].filter(Boolean)
  const margins = before.filter(Boolean).map((r) => r.margin)
  const normal = median(margins)
  const spread = 1 + 1.4826 * median(margins.map((v) => Math.abs(v - normal)))
  const threshold = s.margin - 2
  const distance = (v) => clip((threshold - v) / spread, -5, 5)
  const diff = (x, y) => clip((y.margin - x.margin) / spread, -5, 5)
  const share = (r, keys) => (100 * keys.reduce((a, k) => a + (r.facts[k] ?? 0), 0)) / r.facts.sales
  const staff = (r) => clip(share(r, ['staff']), 0, 100)
  const inputs = (r) => clip(share(r, ['materials', 'purchases', 'inventory']), -10, 130)
  const pair = before
    .slice(1, 5)
    .map((x, i) => [x, before[i + 5]])
    .filter(([l, r]) => l && r)
  const oldSeason = get(-7)
  const prior = pair.length ? mean(pair.map(([x, y]) => diff(x, y))) : 0
  const yoy = (r, b) => clip(Math.log(r.facts.sales / b.facts.sales), -1, 1)
  // All observations must have been published at the feature cutoff. Missing
  // secondary comparisons contribute neutral changes; no forward interpolation.
  return [
    ...basic,
    distance(c.margin),
    distance(mean(recent.map((r) => r.margin))),
    distance(normal),
    Math.log(spread),
    diff(c, a),
    prior,
    oldSeason && get(-8)
      ? clip((s.margin - a.margin + (oldSeason.margin - get(-8).margin)) / spread, -5, 5)
      : diff(a, s),
    oldSeason ? diff(oldSeason, s) : 0,
    staff(c),
    inputs(c),
    clip(staff(c) - staff(a), -20, 20),
    clip(inputs(c) - inputs(a), -30, 30),
    get(-5) ? yoy(c, a) - yoy(q, get(-5)) : 0,
    clip(share(c, ['depreciation']), 0, 50),
    pair.length ? mean(pair.map(([x, y]) => Number(y.margin - x.margin >= 2))) : 0.5,
    Math.log(c.facts.sales),
    distance(q.margin),
    clip((s.margin - mean([a.margin, two?.margin ?? a.margin])) / spread, -5, 5),
  ]
}
// Fit shared quantile bins once per training window. Every leaf uses
// regularized Newton updates for log loss with a minimum observation count.
export function boost(rows, base) {
  const n = rows.length,
    d = featureNames.length
  const bins = Array.from({ length: d }, (_, j) => {
    const sorted = rows.map((r) => r.features[j]).sort((a, b) => a - b)
    const cuts = [
      ...new Set(Array.from({ length: 15 }, (_, b) => sorted[Math.floor(((b + 1) * n) / 16)])),
    ]
    const codes = new Uint8Array(n)
    for (let i = 0; i < n; i++) {
      let k = 0
      while (k < cuts.length && rows[i].features[j] > cuts[k]) k++
      codes[i] = k
    }
    return { cuts, codes }
  })
  const initial = Math.log(base / (1 - base))
  const raw = new Float64Array(n).fill(initial),
    grad = new Float64Array(n),
    hess = new Float64Array(n)
  const leafMin = Math.max(12, Math.ceil(n * 0.017)),
    lambda = 3
  const gain = (g, h) => (g * g) / (h + lambda)
  const fit = (idx, depth) => {
    let G = 0,
      H = 0
    for (const i of idx) {
      G += grad[i]
      H += hess[i]
    }
    const leaf = () => {
      const value = 0.12 * clip(G / (H + lambda), -2, 2)
      for (const i of idx) raw[i] += value
      return { value }
    }
    if (depth === 2 || idx.length < 2 * leafMin) return leaf()
    let best = 0.25,
      split = -1,
      bin = -1
    const totals = new Float64Array(16),
      weights = new Float64Array(16),
      count = new Uint32Array(16)
    for (let j = 0; j < d; j++) {
      totals.fill(0)
      weights.fill(0)
      count.fill(0)
      const { cuts, codes } = bins[j]
      for (const i of idx) {
        const b = codes[i]
        totals[b] += grad[i]
        weights[b] += hess[i]
        count[b]++
      }
      let g = 0,
        h = 0,
        m = 0
      for (let b = 0; b < cuts.length; b++) {
        g += totals[b]
        h += weights[b]
        m += count[b]
        if (m < leafMin || idx.length - m < leafMin) continue
        const v = gain(g, h) + gain(G - g, H - h) - gain(G, H)
        if (v > best) {
          best = v
          split = j
          bin = b
        }
      }
    }
    if (split < 0) return leaf()
    const l = [],
      r = []
    for (const i of idx) (bins[split].codes[i] <= bin ? l : r).push(i)
    const left = fit(l, depth + 1),
      right = fit(r, depth + 1)
    return {
      split,
      cut: bins[split].cuts[bin],
      left,
      right,
      value: (l.length * left.value + r.length * right.value) / idx.length,
    }
  }
  const indices = Array.from({ length: n }, (_, i) => i),
    trees = []
  for (let t = 0; t < 36; t++) {
    for (let i = 0; i < n; i++) {
      const p = sigmoid(raw[i])
      grad[i] = Number(rows[i].y) - p
      hess[i] = p * (1 - p)
    }
    trees.push(fit(indices, 0))
  }
  return (x) => {
    let raw = initial
    const effects = new Float64Array(d)
    for (let node of trees) {
      while (node.split !== undefined) {
        const next = x[node.split] <= node.cut ? node.left : node.right
        effects[node.split] += next.value - node.value
        node = next
      }
      raw += node.value
    }
    return { raw, effects }
  }
}
export function ensemble(rows, base, linear) {
  const tree = boost(rows, base)
  return (x) => {
    const a = linear.score(x),
      b = tree(x)
    const effects = a.effects
      .map(({ name, effect }) => ({
        name,
        effect: (effect + b.effects[featureNames.indexOf(name)]) / 2,
      }))
      .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect))
    const risk = sigmoid((Math.log(a.risk / (1 - a.risk)) + b.raw) / 2)
    return { risk, effects }
  }
}
