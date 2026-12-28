import protobuf from 'protobufjs'
import { randomUUID } from 'node:crypto'
// Wire-compatible subset of Upstox MarketDataFeed V3 for LTPC subscriptions.
const { root } = protobuf.parse(
  'syntax="proto3"; message LTPC {double ltp=1; int64 ltt=2; int64 ltq=3; double cp=4;} message Feed { LTPC ltpc=1; } message Response { map<string,Feed> feeds=2; int64 currentTs=3; }',
)
export const feedType = root.lookupType('Response')
export function trades(bytes, keys, now = Date.now()) {
  if (!bytes.byteLength || bytes.byteLength > 2e6) throw Error('Invalid quote frame')
  const { feeds } = feedType.decode(new Uint8Array(bytes))
  const out = []
  for (const [id, v] of Object.entries(feeds || {})) {
    const q = v.ltpc,
      code = keys.get(id),
      at = Number(q?.ltt)
    if (
      !code ||
      !Number.isFinite(q?.ltp) ||
      q.ltp <= 0 ||
      !Number.isFinite(q.cp) ||
      q.cp <= 0 ||
      !Number.isSafeInteger(at) ||
      at < now - 120000 ||
      at > now + 5000
    )
      continue
    out.push({ code, at, price: q.ltp, move: Math.round(10000 * (q.ltp / q.cp - 1)) / 100 })
  }
  return out
}
export function streamFeed({
  token,
  update,
  http = fetch,
  socket = (url) => new WebSocket(url),
  now = Date.now,
}) {
  let conn,
    keys = new Map(),
    signature = '',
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
  async function ensure(selected) {
    const choice = [...selected].sort().join(';')
    if (choice !== signature) {
      reset()
      signature = choice
      keys = new Map(selected)
      after = 0
      attempt = 0
      error = null
    }
    if (!token || !keys.size) return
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
          ws.send(
            Buffer.from(
              JSON.stringify({
                guid: randomUUID(),
                method: 'sub',
                data: { mode: 'ltpc', instrumentKeys: [...keys.keys()] },
              }),
            ),
          )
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
          const rows = trades(e.data, keys, now())
          seen = now()
          attempt = 0
          if (rows.length) update(rows)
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
      signature = ''
      error = null
      after = 0
    },
  }
}
