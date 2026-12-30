import { useEffect, useRef, useState } from 'react'
import { workspaceFetch } from './owner.ts'
import type { Bar, Span } from './TerminalChart'
export type Level = { price: number; quantity: number; orders: number | null }
export type Quote = {
  last: number
  previous: number | null
  change: number | null
  open: number | null
  high: number | null
  low: number | null
  avg: number | null
  volume: number | null
  at: number | null
  lower: number | null
  upper: number | null
  buy: number | null
  sell: number | null
  bids: Level[]
  asks: Level[]
}
export type Tick = { code: string; price: number; move: number | null; at: number | null }
export type Board = {
  at: number
  status: string
  quote: Quote | null
  indices: { name: string; last: number; change: number | null }[]
  list: Tick[]
}
export type Candles = { bars: Bar[]; partial: boolean }

export function useFeed<T>(key: string | null, seconds: number, reload: number) {
  // Component-scoped and bounded. Revalidate on every switch, including a cache hit.
  const warm = useRef(new Map<string, { key: string; data: T; failed: false; until: number }>())
  const [last, set] = useState<{ key: string; data?: T; failed: boolean }>()
  useEffect(() => {
    if (!key) {
      warm.current.clear()
      set(undefined)
      return
    }
    let stop = false,
      busy = false,
      timer: number | undefined
    const abort = new AbortController()
    async function load() {
      if (stop || busy || document.hidden) return
      busy = true
      window.clearTimeout(timer)
      try {
        const r = await workspaceFetch('/api/v1/terminal/' + key, {
          cache: 'no-store',
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(19000)]),
        })
        if (!r.ok) throw Error()
        const data: T = await r.json()
        if (!stop) {
          const item = {
            key: key!,
            data,
            failed: false as const,
            until: Date.now() + Math.min(60000, seconds * 1000),
          }
          warm.current.delete(key!)
          if (warm.current.size >= 6) warm.current.delete(warm.current.keys().next().value!)
          warm.current.set(key!, item)
          set(item)
        }
      } catch {
        if (!stop)
          set((prev) => ({
            key: key!,
            data: prev?.key === key ? prev?.data : undefined,
            failed: true,
          }))
      } finally {
        busy = false
        if (!stop) timer = window.setTimeout(load, seconds * 1000)
      }
    }
    void load()
    document.addEventListener('visibilitychange', load)
    window.addEventListener('online', load)
    return () => {
      stop = true
      abort.abort()
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', load)
      window.removeEventListener('online', load)
    }
  }, [key, seconds, reload])
  const cached = key ? warm.current.get(key) : null
  return last?.key === key ? last : cached && cached.until > Date.now() ? cached : undefined
}

export function priceBar(
  bars: Bar[],
  span: Span,
  at: number,
  last: number,
  book?: LiveBook,
): Bar[] {
  const prev = bars.at(-1)
  if (!prev || !Number.isSafeInteger(at) || !Number.isFinite(last) || last <= 0) return bars
  const date = new Date(at + 19800000)
  const midnight = Date.parse(date.toISOString().slice(0, 10)) - 19800000
  const start = midnight + 555 * 60000
  if (at < start || at >= start + 375 * 60000) return bars
  const interval = span === '1h' ? 60 : parseInt(span)
  const t =
    span === '1D'
      ? midnight
      : span === '1W'
        ? midnight - ((date.getUTCDay() + 6) % 7) * 86400000
        : start + Math.floor((at - start) / (60000 * interval)) * 60000 * interval
  if (t < prev[0]) return bars
  // The feed usually sends the most recently completed minute, even when
  // the last trade belongs to the next minute. Repair only a matching bar.
  const completed = book?.minute
  if (
    span === '1m' &&
    completed &&
    completed[0] === t - 60000 &&
    completed[0] + 60000 <= book!.at
  ) {
    const i = bars.length - (t === prev[0] ? 2 : 1)
    const old = bars[i]
    if (old?.[0] === completed[0] && !completed.every((x, k) => x === old[k])) {
      bars = bars.slice()
      bars[i] = completed
    }
  }
  const feedBar = span === '1m' ? book?.minute : span === '1D' ? book?.day : null
  if (feedBar && feedBar[0] === t && book?.tradeAt === at) {
    const [, o, h, l, , v] = feedBar
    const bar: Bar = [
      t,
      o,
      Math.max(h, last),
      Math.min(l, last),
      last,
      span === '1D' ? (book.volume ?? v) : v,
    ]
    if (t === prev[0] && bar.every((x, i) => prev[i] === x)) return bars
    return [...(t > prev[0] ? bars : bars.slice(0, -1)), bar]
  }
  if (t > prev[0]) return [...bars, [t, last, last, last, last, null]]
  if (prev[4] === last) return bars
  return [
    ...bars.slice(0, -1),
    [t, prev[1], Math.max(prev[2], last), Math.min(prev[3], last), last, prev[5]],
  ]
}

export type LiveBook = Pick<
  Quote,
  'bids' | 'asks' | 'buy' | 'sell' | 'avg' | 'volume' | 'previous'
> & {
  code: string
  at: number
  tradeAt: number | null
  quantity: number | null
  minute: Bar | null
  day: Bar | null
}
export type Print = { price: number; at: number; quantity: number }
type Packet = { points: Tick[]; books: LiveBook[]; at: number }
type StreamState = { prices: Map<string, Tick>; book?: LiveBook; tape: Print[]; code: string }
export function applyPacket(prev: StreamState | undefined, packet: Packet, code: string) {
  const same = prev?.code === code
  const prices = new Map(prev?.prices)
  for (const item of packet.points) {
    if (!item.at || item.at < (prices.get(item.code)?.at ?? 0)) continue
    prices.set(item.code, item)
  }
  for (const [key, item] of prices) {
    if (!item.at || packet.at - item.at > 120000 || prices.size > 400) prices.delete(key)
  }
  let book = same ? prev.book : undefined,
    tape = same ? prev.tape : []
  const next = packet.books.find((b) => b.code === code)
  if (next && next.at >= (book?.at ?? 0)) {
    book = next
    const tick = prices.get(code),
      last = tape[0]
    if (
      tick?.at &&
      tick.at === book.tradeAt &&
      book.quantity &&
      (!last || tick.at > last.at || tick.price !== last.price || book.quantity !== last.quantity)
    ) {
      tape = [{ at: tick.at, price: tick.price, quantity: book.quantity }, ...tape.slice(0, 11)]
    }
  }
  return { prices, book, tape, code }
}
export function useStream(code: string, enabled: boolean) {
  const [state, set] = useState<StreamState>()
  useEffect(() => {
    if (!enabled) {
      set(undefined)
      return
    }
    const listener = (e: Event) => {
      const packet = (e as CustomEvent<Packet>).detail
      const age = Date.now() - packet.at
      if (age > 15000 || age < -5000) return
      set((prev) => applyPacket(prev, packet, code))
    }
    window.addEventListener('mw-terminal', listener)
    return () => window.removeEventListener('mw-terminal', listener)
  }, [code, enabled])
  return enabled ? state : undefined
}

export function sizePlan(
  entry: number,
  stop: number,
  target: number,
  budget: number,
  capital: number,
  short: boolean,
) {
  if (
    ![entry, stop, target, budget, capital].every((x) => Number.isFinite(x) && x > 0 && x <= 1e10)
  )
    return null
  const [start, exit, goal, risk, cash] = [entry, stop, target, budget, capital].map((v) =>
    Math.round(v * 100),
  )
  const loss = (start - exit) * (short ? -1 : 1),
    gain = (goal - start) * (short ? -1 : 1)
  if (loss <= 0 || gain <= 0 || !start || !exit || !goal) return null
  const quantity = Math.min(Math.floor(risk / loss), Math.floor(cash / start))
  return {
    quantity,
    risk: (quantity * loss) / 100,
    reward: (quantity * gain) / 100,
    outlay: (quantity * start) / 100,
    multiple: gain / loss,
  }
}
