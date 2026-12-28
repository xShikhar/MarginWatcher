const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length
const med = (a) => {
  const b = [...a].sort((u, v) => u - v)
  return (b[Math.floor((b.length - 1) / 2)] + b[Math.floor(b.length / 2)]) / 2
}
const clip = (v, n = 4) => Math.max(-n, Math.min(n, v))
const memo = new WeakMap()
function info(r) {
  if (memo.has(r)) return memo.get(r)
  const past = r.past,
    [c, q, t, s, a, , , old, b] = past
  const m = c.margin,
    gap = r.flat - 2
  const ds = (l, h) => clip(Math.log(l.facts.sales / h.facts.sales), 1)
  const mvs = past.filter(Boolean).map((x) => x.margin)
  const moves = [],
    annual = [],
    season = [],
    volume = []
  for (let i = 0; i + 1 < past.length; i++) {
    const x = past[i],
      y = past[i + 1],
      z = past[i + 4]
    if (x && z) annual.push(x.margin - z.margin)
    if (!x || !y) continue
    moves.push(x.margin - y.margin)
    if (i % 4 === 3) {
      season.push(x.margin - y.margin)
      volume.push(ds(x, y))
    }
  }
  const sigma = 1 + med(moves.map(Math.abs))
  const recent = mean([c, q, t].filter(Boolean).map((x) => x.margin))
  const raw = mean(season)
  const yr = old ? old.margin - s.margin : 0
  const diff = m - q.margin,
    delta = m - a.margin
  const scale = (v) => clip(v / sigma)
  const trend = m - recent
  const meanRev = m - med(mvs)
  const seas = med(season)
  const growth = mean(volume)
  const sales = ds(c, q)
  const season2 = season.length > 1 ? mean(season.slice(1)) : 0
  const repeated =
    Math.sign(season[0]) === Math.sign(season2)
      ? Math.sign(season2) * Math.min(Math.abs(season[0]), Math.abs(season2))
      : 0
  const X = [
    1,
    ...[diff, trend, meanRev, delta, season[0], yr, season2, med(annual)].map(scale),
    sales * 4,
    growth * 4,
    ds(c, a) * 3,
    clip((m - 10) / 20),
    Math.log(sigma) - 1,
    Number(r.target.endsWith('03-31')),
  ]
  const out = {
    X,
    m,
    sigma,
    diff,
    trend,
    meanRev,
    seas,
    season2,
    repeated,
    raw,
    growth,
    delta,
    yr,
    gap,
    sales,
  }
  memo.set(r, out)
  return out
}
// Robust standardized next-quarter margin movement. Solve ridge-regularized
// least squares with iterated Huber weights in each expanding training set.
function fit(train) {
  const data = train.map((r) => {
    const { X, sigma } = info(r)
    return { x: X, y: clip((r.flat - r.drop) / sigma, 6) }
  })
  const d = data[0].x.length
  let w = new Float64Array(d)
  const dot = (x) => x.reduce((s, v, i) => s + v * w[i], 0)
  for (let iter = 0; iter < 4; iter++) {
    const g = Array.from({ length: d }, (_, i) => {
      const a = new Float64Array(d + 1)
      a[i] = i ? Math.max(20, data.length * 0.08) : 0.1
      return a
    })
    for (const { x, y } of data) {
      const weight = Math.min(1, 1 / Math.abs(y - dot(x)))
      for (let i = 0; i < d; i++) {
        const v = x[i] * weight
        for (let j = 0; j < d; j++) g[i][j] += v * x[j]
        g[i][d] += v * y
      }
    }
    for (let i = 0; i < d; i++) {
      const div = g[i][i]
      for (let k = i; k <= d; k++) g[i][k] /= div
      for (let j = 0; j < d; j++)
        if (j !== i) {
          const a = g[j][i]
          for (let k = i; k <= d; k++) g[j][k] -= a * g[i][k]
        }
    }
    w = g.map((row) => row[d])
  }
  return (r) => dot(info(r).X) * info(r).sigma
}
export function challenger(train) {
  const predict = fit(train)
  return (r) => {
    const { gap, repeated, sigma } = info(r)
    const seasonal = 0.5 * repeated
    const correction = 0.25 * predict(r)
    return { seasonal, correction, sigma, score: (gap - seasonal - correction) / sigma }
  }
}
export function variants(train) {
  const predict = fit(train)
  return (r) => {
    const { gap, sigma, diff, trend, meanRev, seas, season2, repeated, raw, growth, delta, yr, sales } =
      info(r)
    const corr = predict(r)
    const adj = gap + 0.4 * trend - 0.25 * raw
    const sc = Math.sqrt(sigma)
    return {
      flat: gap,
      scaled: gap / sigma,
      partial: gap / sc,
      revert: gap + 0.45 * diff,
      smooth: gap + 0.5 * trend,
      repeat: gap - 0.5 * repeated,
      repeatedZ: (gap - 0.5 * repeated) / sigma,
      repeatedScale: (gap - 0.5 * repeated) / sc,
      blend: (gap - 0.25 * repeated - 0.5 * corr) / sigma,
      blend2: (gap - 0.25 * repeated - 0.5 * corr) / sc,
      shrinkR: (gap - 0.5 * repeated - 0.25 * corr) / sigma,
      seasonal: gap - 0.3 * raw,
      adj,
      adjScale: adj / sc,
      adjZ: adj / sigma,
      sales: gap - 4 * growth,
      salesRev: gap + 4 * (sales - growth),
      huber: gap - corr,
      huberScale: (gap - corr) / sc,
      huberZ: (gap - corr) / sigma,
      shrink: gap - 0.5 * corr,
      shrinkScale: (gap - 0.5 * corr) / sc,
    }
  }
}
