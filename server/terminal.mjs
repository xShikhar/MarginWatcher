// Private, read-only price workspace. The client selects BSE codes, never URLs or credentials.
const day = 86400000
export const dateIST = (ms) => new Date(ms + 19800000).toISOString().slice(0, 10)
export const indices = new Map([
  ['NSE_INDEX|Nifty 50', 'NIFTY 50'],
  ['BSE_INDEX|SENSEX', 'SENSEX'],
  ['NSE_INDEX|Nifty Bank', 'BANK NIFTY'],
  ['NSE_INDEX|Nifty IT', 'NIFTY IT'],
  ['NSE_INDEX|India VIX', 'INDIA VIX'],
])
const periods = new Map([
  ['1m', ['minutes', 1, 5]],
  ['5m', ['minutes', 5, 14]],
  ['15m', ['minutes', 15, 26]],
  ['1h', ['minutes', 60, 75]],
  ['1D', ['days', 1, 730]],
  ['1W', ['weeks', 1, 1825]],
])
const positive = (x) => Number.isFinite(x) && x > 0
const numeric = (x) => (Number.isFinite(x) && x >= 0 ? x : null)
const price = (x) => (positive(x) ? x : null)
export function terminalQuote(row) {
  if (!positive(row?.last_price)) return null
  const last = row.last_price
  // At rollover the OHLC close can already be today's final price.
  const previous = Number.isFinite(row.net_change)
    ? price(last - row.net_change)
    : price(row.ohlc?.close)
  const levels = (side) =>
    Array.isArray(side)
      ? side
          .filter((r) => positive(r?.price) && positive(r.quantity))
          .slice(0, 5)
          .map((r) => ({ price: r.price, quantity: r.quantity, orders: numeric(r.orders) }))
      : []
  const at = Number(row.last_trade_time)
  return {
    last,
    previous,
    change: previous ? (last / previous - 1) * 100 : null,
    open: price(row.ohlc?.open),
    high: price(row.ohlc?.high),
    low: price(row.ohlc?.low),
    avg: price(row.average_price),
    volume: numeric(row.volume),
    at: Number.isSafeInteger(at) && at > 0 && at < 8640000000000000 ? at : null,
    lower: price(row.lower_circuit_limit),
    upper: price(row.upper_circuit_limit),
    buy: numeric(row.total_buy_quantity),
    sell: numeric(row.total_sell_quantity),
    bids: levels(row.depth?.buy),
    asks: levels(row.depth?.sell),
  }
}
export function mergeBars(parts, now) {
  const bars = new Map()
  for (const rows of parts)
    for (const row of rows) {
      if (!Array.isArray(row)) continue
      const [stamp, o, h, l, c, v] = row,
        t = Date.parse(stamp)
      if (
        !Number.isFinite(t) ||
        t > now + 5000 ||
        ![o, h, l, c].every(positive) ||
        l > Math.min(o, c) ||
        h < Math.max(o, c) ||
        numeric(v) == null
      )
        continue
      bars.set(t, [t, o, h, l, c, v])
    }
  return [...bars.values()].sort((a, b) => a[0] - b[0]).slice(-2200)
}
export function createTerminal({ credential, lookup, focus, http = fetch, now = Date.now }) {
  const cache = new Map(),
    pending = new Map()
  let previous,
    resume = 0,
    count = 0,
    windowStart = 0
  function ready() {
    const token = credential()
    if (token !== previous) {
      previous = token
      cache.clear()
      pending.clear()
      resume = 0
    }
    if (!token) throw Error('No price feed')
    return token
  }
  async function get(path, ttl, read) {
    const token = ready(),
      time = now()
    const entry = cache.get(path)
    if (entry && time < entry.until) return entry.value
    if (pending.has(path)) return pending.get(path)
    if (time - windowStart >= 60000) {
      windowStart = time
      count = 0
    }
    if (time < resume || pending.size >= 7 || count >= 90) throw Error('Feed busy')
    count++
    const promise = (async () => {
      const res = await http('https://api.upstox.com/' + path, {
        signal: AbortSignal.timeout(9500),
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      })
      if (!res.ok) {
        if ([401, 403, 429].includes(res.status)) resume = now() + 60000
        await res.body?.cancel()
        throw Error('Feed unavailable')
      }
      const json = await res.json()
      if (token !== credential() || !json?.data) throw Error('Feed changed')
      const value = read(json.data)
      if (cache.size >= 48) cache.delete(cache.keys().next().value)
      cache.set(path, { value, until: now() + ttl })
      return value
    })()
    pending.set(path, promise)
    try {
      return await promise
    } finally {
      if (pending.get(path) === promise) pending.delete(path)
    }
  }
  function instrument(code) {
    const isin = lookup(code)
    if (!/^IN[A-Z0-9]{10}$/.test(isin)) return null
    return 'BSE_EQ|' + isin
  }
  return {
    async board(code, list) {
      ready()
      const selected = instrument(code)
      if (!selected) throw Error('Unknown instrument')
      focus(code, list)
      const keys = new Map()
      for (const id of new Set([code, ...list])) {
        const key = instrument(id)
        if (key) keys.set(key, id)
      }
      const statusRequest = get('v2/market/status/BSE', 30000, (d) =>
        d.exchange === 'BSE' && typeof d.status === 'string' ? d.status : 'UNKNOWN',
      ).catch(() => 'UNKNOWN')
      const query = [...keys.keys(), ...indices.keys()].sort().map(encodeURIComponent).join(',')
      const quoteRequest = get('v2/market-quote/quotes?instrument_key=' + query, 4200, (d) => {
        const quotes = {},
          benchmarks = {}
        for (const row of Object.values(d)) {
          const q = terminalQuote(row)
          if (!q) continue
          const key = row.instrument_token
          if (indices.has(key)) benchmarks[indices.get(key)] = { last: q.last, change: q.change }
          if (keys.has(key)) quotes[keys.get(key)] = q
        }
        return { quotes, benchmarks, at: now() }
      })
      const [status, data] = await Promise.all([statusRequest, quoteRequest])
      return {
        status,
        at: data.at,
        quote: data.quotes[code] ?? null,
        indices: [...indices.values()].flatMap((name) =>
          data.benchmarks[name] ? [{ name, ...data.benchmarks[name] }] : [],
        ),
        list: Object.entries(data.quotes).map(([id, q]) => ({
          code: id,
          price: q.last,
          move: q.change,
          at: q.at,
        })),
      }
    },
    async research(code) {
      const key = instrument(code)
      if (!key) throw Error('Unknown instrument')
      const [news, ratios] = await Promise.allSettled([
        get(
          'v2/news?category=instrument_keys&instrument_keys=' + encodeURIComponent(key),
          90000,
          (d) => {
            const articles = []
            for (const item of Array.isArray(d[key]) ? d[key] : []) {
              if (
                typeof item?.heading !== 'string' ||
                !item.heading.trim() ||
                !Number.isSafeInteger(item.published_time) ||
                item.published_time < 1 ||
                item.published_time > now() + 60000
              )
                continue
              let url
              try {
                url = new URL(item.article_link)
              } catch {
                continue
              }
              if (
                url.origin !== 'https://upstox.com' ||
                url.username ||
                url.password ||
                !url.pathname.startsWith('/news/')
              )
                continue
              articles.push({
                headline: item.heading.trim().slice(0, 300),
                url: url.origin + url.pathname,
                at: item.published_time,
              })
            }
            return articles.sort((a, b) => b.at - a.at).slice(0, 6)
          },
        ),
        get('v2/fundamentals/' + key.split('|')[1] + '/key-ratios', 3600000, (d) => {
          if (!Array.isArray(d)) throw Error('Invalid ratios')
          return d
            .filter((x) =>
              [x?.name, x?.company_value, x?.sector_value].every(
                (v) => typeof v === 'string' && v.length <= 48,
              ),
            )
            .slice(0, 12)
            .map((x) => ({ name: x.name, value: x.company_value, sector: x.sector_value }))
        }),
      ])
      return { news: news.value ?? null, ratios: ratios.value ?? null }
    },
    async chart(code, range) {
      const key = instrument(code)
      if (!key || !periods.has(range)) throw Error('Invalid instrument or period')
      const [unit, step, days] = periods.get(range)
      const t = now(),
        today = dateIST(t),
        root = 'v3/historical-candle/'
      const path = encodeURIComponent(key) + '/' + unit + '/' + step
      const read = (d) => {
        if (!Array.isArray(d.candles)) throw Error('Invalid candles')
        return d.candles
      }
      const historical = get(
        root + path + '/' + today + '/' + dateIST(t - days * day),
        600000,
        read,
      )
      // The history service normally ends yesterday. Keep today's actual bars separate.
      const current = get(
        root + 'intraday/' + (unit === 'minutes' ? path : encodeURIComponent(key) + '/minutes/5'),
        24500,
        read,
      )
      const [history, intraday] = await Promise.allSettled([historical, current])
      const past = history.status === 'fulfilled' ? history.value : []
      const recent = intraday.status === 'fulfilled' ? intraday.value : []
      const live = mergeBars([recent], t).filter((b) => dateIST(b[0]) === today)
      let bars = mergeBars([past, unit === 'minutes' ? recent : []], t)
      if (unit !== 'minutes' && live.length) {
        const offset = unit === 'weeks' ? (new Date(today).getUTCDay() + 6) % 7 : 0
        const bucket = Date.parse(today) - offset * day - 19800000
        // Build the current week from daily history to avoid counting today's volume twice.
        let daysOfWeek = []
        if (unit === 'weeks' && offset) {
          const daily = await get(
            root + encodeURIComponent(key) + '/days/1/' + today + '/' + dateIST(bucket),
            600000,
            read,
          ).catch(() => null)
          if (!daily) return { bars, partial: true }
          daysOfWeek = mergeBars([daily], t).filter((b) => b[0] >= bucket && dateIST(b[0]) < today)
        }
        const part = [...daysOfWeek, ...live]
        bars = bars.filter((b) => b[0] < bucket)
        bars.push([
          bucket,
          part[0][1],
          Math.max(...part.map((x) => x[2])),
          Math.min(...part.map((x) => x[3])),
          part.at(-1)[4],
          part.reduce((sum, b) => sum + b[5], 0),
        ])
      }
      if (!bars.length) throw Error('No candles')
      return { bars, partial: history.status === 'rejected' || intraday.status === 'rejected' }
    },
  }
}
export function mountTerminal(app, desk, vault) {
  const code = { type: 'string', pattern: '^[0-9]{6}$' }
  function route(name, field, rule, fetchData) {
    app.get(
      '/api/v1/terminal/' + name,
      {
        schema: {
          querystring: {
            type: 'object',
            additionalProperties: false,
            required: ['code', field],
            properties: { code, [field]: rule },
          },
        },
      },
      async (req, res) => {
        res.header('Cache-Control', 'private, no-store')
        if (!vault.allows(req.account) || !desk.status().broker.enabled)
          return res.code(403).send({ message: 'Private feed unavailable' })
        try {
          return await fetchData(req.query)
        } catch {
          return res.code(503).send({ message: 'Market data unavailable' })
        }
      },
    )
  }
  route('board', 'watch', { type: 'string', pattern: '^(?:[0-9]{6}(?:,[0-9]{6}){0,199})?$' }, (q) =>
    desk.terminal.board(q.code, q.watch ? q.watch.split(',') : []),
  )
  route('research', 'view', { type: 'string', enum: ['company'] }, (q) =>
    desk.terminal.research(q.code),
  )
  route('chart', 'interval', { type: 'string', enum: [...periods.keys()] }, (q) =>
    desk.terminal.chart(q.code, q.interval),
  )
}
