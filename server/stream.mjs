import protobuf from 'protobufjs'
import { randomUUID } from 'node:crypto'
// Wire-compatible V3 subset. Only the focused equities need depth.
const { root } = protobuf.parse(`
syntax="proto3";
message LTPC {double ltp=1;int64 ltt=2;int64 ltq=3;double cp=4;}
message Quote {int64 bidQ=1;double bidP=2;int64 askQ=3;double askP=4;}
message MarketLevel {repeated Quote bidAskQuote=1;}
message OHLC {string interval=1;double open=2;double high=3;double low=4;double close=5;int64 vol=6;int64 ts=7;}
message MarketOHLC {repeated OHLC ohlc=1;}
message MarketFullFeed {LTPC ltpc=1;MarketLevel marketLevel=2;MarketOHLC marketOHLC=4;double atp=5;int64 vtt=6;double tbq=9;double tsq=10;}
message IndexFullFeed {LTPC ltpc=1;MarketOHLC marketOHLC=2;}
message FullFeed {MarketFullFeed marketFF=1;IndexFullFeed indexFF=2;}
message Feed {LTPC ltpc=1;FullFeed fullFeed=2;}
message Response {int32 type=1;map<string,Feed> feeds=2;int64 currentTs=3;}
`)
export const feedType = root.lookupType('Response')
const positive = (x) => Number.isFinite(x) && x > 0
const qty = (x) => (Number.isSafeInteger(Number(x)) && Number(x) >= 0 ? Number(x) : null)
function details(m, code, at) {
  const levels = m.marketLevel?.bidAskQuote?.slice(0, 5) ?? []
  const side = (prefix) =>
    levels.flatMap((r) => {
      const price = r[prefix + 'P'],
        quantity = qty(r[prefix + 'Q'])
      return positive(price) && quantity ? [{ price, quantity, orders: null }] : []
    })
  const candle = (id) => {
    const row = m.marketOHLC?.ohlc.find((x) => x.interval === id)
    if (!row) return null
    const { open: o, high: h, low: l, close: c } = row,
      t = Number(row.ts)
    if (
      ![o, h, l, c].every(positive) ||
      l > Math.min(o, c) ||
      h < Math.max(o, c) ||
      !Number.isSafeInteger(t) ||
      t <= 0 ||
      t > at + 5000
    )
      return null
    return [t, o, h, l, c, qty(row.vol)]
  }
  return {
    code,
    at,
    bids: side('bid'),
    asks: side('ask'),
    buy: qty(m.tbq),
    sell: qty(m.tsq),
    avg: positive(m.atp) ? m.atp : null,
    volume: qty(m.vtt),
    day: candle('1d'),
    minute: candle('I1'),
    tradeAt: qty(m.ltpc?.ltt),
    quantity: qty(m.ltpc?.ltq),
    previous: positive(m.ltpc?.cp) ? m.ltpc.cp : null,
  }
}
export function decodeFrame(bytes, keys, now = Date.now()) {
  if (!bytes.byteLength || bytes.byteLength > 2e6) throw Error('Invalid quote frame')
  const { feeds, currentTs } = feedType.decode(new Uint8Array(bytes))
  const points = [],
    books = [],
    stamp = Number(currentTs)
  for (const [id, v] of Object.entries(feeds || {})) {
    const code = keys.get(id)
    if (!code) continue
    const m = v.fullFeed?.marketFF,
      q = v.ltpc ?? m?.ltpc ?? v.fullFeed?.indexFF?.ltpc,
      at = Number(q?.ltt)
    if (m?.marketLevel && Number.isSafeInteger(stamp) && stamp > now - 15000 && stamp <= now + 5000)
      books.push(details(m, code, stamp))
    // Index feeds may have no last-trade clock. Never use that fallback for stocks.
    const time = code.startsWith('@') && !at ? stamp : at
    if (
      !positive(q?.ltp) ||
      !positive(q.cp) ||
      !Number.isSafeInteger(time) ||
      time < now - 120000 ||
      time > now + 5000
    )
      continue
    points.push({
      code,
      at: time,
      price: q.ltp,
      move: Math.round(10000 * (q.ltp / q.cp - 1)) / 100,
    })
  }
  return { points, books }
}
export const trades = (bytes, keys, now) => decodeFrame(bytes, keys, now).points

export function streamFeed({
  token,
  update,
  http = fetch,
  socket = (url) => new WebSocket(url),
  now = Date.now,
}) {
  let conn,
    keys = new Map(),
    full = new Set(),
    attempt = 0,
    after = 0,
    seen = 0,
    error = null,
    connected = false,
    busy = false,
    serial = 0,
    auth
  function reset() {
    serial++
    auth?.abort()
    const ws = conn
    conn = null
    busy = false
    connected = false
    try {
      ws?.close()
    } catch {}
  }
  function fail(id, message) {
    if (id !== serial) return
    reset()
    error = message
    after = now() + Math.min(300000, 5000 * 2 ** Math.min(attempt++, 6))
    if (/401|403|429/.test(message)) after = now() + 300000
  }
  function reconcile(oldKeys, oldFull) {
    const send = (method, mode, instrumentKeys) => {
      if (instrumentKeys.length)
        conn.send(
          Buffer.from(
            JSON.stringify({ guid: randomUUID(), method, data: { mode, instrumentKeys } }),
          ),
        )
    }
    for (const mode of ['ltpc', 'full']) {
      const match = mode === 'full'
      send(
        'unsub',
        mode,
        [...oldKeys.keys()].filter((k) => !keys.has(k) && oldFull.has(k) === match),
      )
    }
    for (const mode of ['ltpc', 'full']) {
      const match = mode === 'full'
      const ids = [...keys.keys()].filter((k) => full.has(k) === match)
      send(
        'change_mode',
        mode,
        ids.filter((k) => oldKeys.has(k) && oldFull.has(k) !== match),
      )
      send(
        'sub',
        mode,
        ids.filter((k) => !oldKeys.has(k)),
      )
    }
  }
  async function ensure(selected, detailed = new Set()) {
    const oldKeys = keys,
      oldFull = full
    keys = new Map(selected)
    full = new Set(detailed)
    if (!token || !keys.size) {
      if (conn || busy) reset()
      return
    }
    if (connected) {
      try {
        reconcile(oldKeys, oldFull)
      } catch {
        return fail(serial, 'Subscription unavailable')
      }
    }
    if (conn && now() - seen > 90000) fail(serial, 'Feed quiet · reconnecting')
    if (conn || busy || now() < after) return
    busy = true
    const id = ++serial
    auth = new AbortController()
    try {
      const res = await http('https://api.upstox.com/v3/feed/market-data-feed/authorize', {
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.any([auth.signal, AbortSignal.timeout(9000)]),
      })
      if (!res.ok) {
        await res.body?.cancel()
        return fail(id, 'Stream authorization HTTP ' + res.status)
      }
      const url = new URL((await res.json()).data.authorized_redirect_uri)
      if (id !== serial) return
      if (
        url.protocol !== 'wss:' ||
        !url.hostname.endsWith('.upstox.com') ||
        url.username ||
        url.password ||
        url.port
      )
        throw Error()
      seen = now()
      const ws = (conn = socket(url.href))
      ws.binaryType = 'arraybuffer'
      ws.onopen = () => {
        if (id !== serial) return
        try {
          reconcile(new Map(), new Set())
          connected = true
          error = null
          seen = now()
        } catch {
          fail(id, 'Subscription unavailable')
        }
      }
      ws.onmessage = (e) => {
        if (id !== serial) return
        try {
          const { points, books } = decodeFrame(e.data, keys, now())
          seen = now()
          attempt = 0
          if (points.length || books.length) update(points, books)
        } catch {
          fail(id, 'Invalid quote frame')
        }
      }
      ws.onclose = ws.onerror = () => fail(id, 'Stream disconnected')
    } catch {
      fail(id, 'Stream unavailable')
    } finally {
      if (id === serial) busy = false
    }
  }
  return {
    ensure,
    status: () => ({
      connected,
      subscribed: connected ? keys.size : 0,
      streamError: error,
      retryAt: error ? after : null,
    }),
    close() {
      reset()
      keys.clear()
      full.clear()
      error = null
      after = 0
    },
  }
}
