import { day, dateIST } from './signal-store.mjs'
import { priceUrl } from './market-signal.mjs'
import { iso } from './nse.mjs'
const med = (a) => {
  const b = [...a].sort((a, b) => a - b)
  return b.length ? (b[Math.floor(b.length / 2)] + b[Math.floor((b.length - 1) / 2)]) / 2 : null
}
export const bound = (x, n = 3) => Math.max(-n, Math.min(n, x))
const basket = [
  [/tyres/i, 'rubber, tsr20'],
  [/textiles? - cotton|textile products/i, 'cotton'],
  [/cement|power|ceramic/i, 'coal, australia'],
  [
    /plastic|packaging|shipping|travel and transport|synthetic|paints|chemicals - organic|refiner/i,
    'crude oil, brent',
  ],
  [/oil exploration/i, 'crude oil, brent', -1],
  [/aluminium/i, 'aluminum', -1],
  [/^sugar$/i, 'sugar, world', -1],
  [/electrical equipment|electronic/i, 'copper'],
  [/steel and steel|castings/i, 'iron ore'],
  [/personal care|food and food/i, 'palm oil'],
  [/fertiliser/i, 'liquefied natural gas, japan'],
  [/jewellery/i, 'gold'],
]
export function proxyFor(sector, sheets, cutoff) {
  const match = basket.find(([re]) => re.test(sector || ''))
  if (!match) return null
  const [, name, sign = 1] = match
  const sheet = sheets.find((p) => p.stamp <= cutoff && p.stamp >= cutoff - 58 * day && p.products[name])
  if (!sheet) return null
  return {
    ...sheet.products[name],
    sign,
    date: sheet.date,
    stamp: sheet.stamp,
    month: sheet.month,
    link: sheet.url,
  }
}
function cost(r) {
  const f = r.facts,
    share = (key) => (Number.isFinite(f[key]) ? (100 * f[key]) / f.sales : null)
  const inputs = ['materials', 'purchases', 'inventory'].map(share)
  return {
    staff: share('staff'),
    inputs: inputs.some((x) => x !== null) ? inputs.reduce((a, v) => a + (v ?? 0), 0) : null,
  }
}
export function peersFor(r, peers) {
  const others = peers.filter((x) => x.code !== r.code && x.past[0].isin !== r.past[0].isin)
  if (others.length < 3) return null
  const metric = (k) => {
    const changes = others
      .filter((x) => x.cost[k] != null && x.yearCost[k] != null)
      .map((x) => x.cost[k] - x.yearCost[k])
    return changes.length >= 3 ? med(changes) : null
  }
  return {
    n: others.length,
    staff: metric('staff'),
    inputs: metric('inputs'),
    margin: med(others.map((x) => -x.repeat)),
    growth: med(others.map((x) => 100 * (x.past[0].facts.sales / x.past[4].facts.sales - 1))),
    members: others.map((x) => x.past[0].ticker).sort(),
    stamp: Math.max(
      ...others.map((x) =>
        Math.max(Date.parse(x.past[0].published), Date.parse(x.past[4].published), x.sector?.stamp || 0),
      ),
    ),
  }
}
export function priceFacts(rows, cutoff, reported) {
  const a = rows.filter((x) => Date.parse(x.day) + day <= cutoff)
  if (a.length < 4 || cutoff - Date.parse(a.at(-1).day) > 14 * day) return null
  const first = a[0],
    last = a.at(-1)
  if (Date.parse(last.day) - Date.parse(first.day) < 28 * day) return null
  let total = 0,
    post = 0,
    count = 0
  for (let i = 1; i < a.length; i++) {
    const step = Math.log(a[i].close / a[i - 1].close)
    if (
      !Number.isFinite(step) ||
      Math.abs(step) > 0.27 ||
      Date.parse(a[i].day) - Date.parse(a[i - 1].day) > 22 * day
    )
      return null
    total += step
    if (Date.parse(a[i - 1].day) >= reported) {
      post += step
      count++
    }
  }
  const base = med(a.slice(0, -2).map((p) => p.turnover))
  return {
    from: first.day,
    to: last.day,
    stamp: Date.parse(last.day) + day,
    move: 100 * Math.expm1(total),
    after: count >= 2 ? 100 * Math.expm1(post) : null,
    activity: base > 0 ? med(a.slice(-2).map((p) => p.turnover)) / base : null,
    link: priceUrl(last.day),
    startLink: priceUrl(first.day),
  }
}
export function factorBank(db) {
  const field = db.prepare(
    'SELECT sector,stamp,idx FROM sectors WHERE symbol=? AND isin=? AND stamp<=? ORDER BY stamp DESC LIMIT 1',
  )
  const market = db.prepare(
    'SELECT day,close,turnover FROM tape WHERE symbol=? AND day>=? AND day<=? ORDER BY day',
  )
  const events = db.prepare(
    'SELECT s.kind,s.link,s.stamp,s.body,q.payload FROM signals s LEFT JOIN quotes q ON q.id=s.id WHERE s.symbol=? AND s.isin=? AND s.stamp>=? AND s.stamp<=? ORDER BY s.stamp DESC,s.id',
  )
  const sheets = db
    .prepare('SELECT payload FROM pink ORDER BY stamp DESC,url')
    .all()
    .map((x) => JSON.parse(x.payload))
  function setup(r) {
    const c = r.past[0]
    r.cost = cost(c)
    r.yearCost = cost(r.past[4])
    r.sector = field.get(c.ticker, c.isin, r.cutoff)
    return r
  }
  return (dev, batch) => {
    const groups = Map.groupBy(
      dev.map(setup).filter((x) => x.sector),
      (x) => x.sector.sector,
    )
    for (const r of batch) {
      const c = r.past[0],
        cutoff = r.cutoff
      setup(r)
      const sector = r.sector?.sector || null
      const pressure = sector ? peersFor(r, groups.get(sector) || []) : null
      const commodity = proxyFor(sector, sheets, cutoff)
      const reported = Date.parse(c.published)
      const prices = priceFacts(market.all(c.ticker, r.end, dateIST(cutoff)), cutoff, reported)
      const notices = events.all(c.ticker, c.isin, reported, cutoff)
      const news = notices.filter((x) => x.kind !== 'transcript').map(({ payload, ...doc }) => doc)
      const transcripts = notices.filter((x) => x.kind === 'transcript')
      const candidates = transcripts
        .filter((x) => x.payload)
        .flatMap((x) => JSON.parse(x.payload).items.map((k) => ({ ...k, link: x.link, stamp: x.stamp })))
      const outlook = candidates[0] || null
      const guidance = outlook ? { ...outlook, body: outlook.body.slice(0, 510) } : null
      const state = guidance
        ? 'candidate'
        : transcripts.length
          ? transcripts[0].payload
            ? JSON.parse(transcripts[0].payload).state
            : 'pending'
          : 'no transcript'
      const stamp = Math.max(
        reported,
        r.sector?.stamp || 0,
        pressure?.stamp || 0,
        commodity?.stamp || 0,
        prices?.stamp || 0,
        ...notices.map((x) => x.stamp),
      )
      if (stamp > cutoff) throw Error('Future evidence')
      r.factors = {
        sector,
        industrySource: r.sector?.idx,
        pressure,
        commodity,
        prices,
        guidance,
        state,
        count: news.length,
        news: news.slice(0, 10),
        stamp,
      }
      const has = (k) => Number(news.some((n) => n.kind === k))
      const p = pressure
      const exposure = bound((r.cost.inputs ?? 25) / 50, 1)
      const move = commodity
        ? ((commodity.sign * commodity.move) / 15) * (0.5 + 0.5 * Math.max(0, exposure))
        : 0
      const tone = (guidance?.direction || 0) * (guidance?.topic === 'cost' ? -1 : 1)
      r.z = [
        move,
        Number(!!commodity),
        tone,
        Number(!!guidance),
        Number(!!guidance?.numeric),
        Number(guidance?.topic === 'margin'),
        -(p?.margin || 0) / 3,
        (p?.inputs || 0) / 4,
        (p?.staff || 0) / 2,
        (p?.growth || 0) / 20,
        Number(!!p),
        (prices?.move || 0) / 15,
        (prices?.after || 0) / 10,
        prices?.activity ? Math.log(prices.activity) : 0,
        Number(!!prices),
        has('orders'),
        has('capacity'),
        has('disruption'),
        has('legal'),
        has('leadership'),
        has('operations'),
        has('rating'),
        Math.log1p(news.length),
      ].map((x) => bound(x))
    }
  }
}
