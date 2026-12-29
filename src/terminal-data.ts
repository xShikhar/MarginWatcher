import { useEffect, useState } from 'react'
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
  const [last, set] = useState<{ key: string; data?: T; failed: boolean }>()
  useEffect(() => {
    if (!key) return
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
        if (!stop) set({ key: key!, data, failed: false })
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
  return last?.key === key ? last : undefined
}

export function priceBar(bars: Bar[], span: Span, at: number, last: number): Bar[] {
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
  if (t > prev[0]) return [...bars, [t, last, last, last, last, null]]
  if (prev[4] === last) return bars
  return [
    ...bars.slice(0, -1),
    [t, prev[1], Math.max(prev[2], last), Math.min(prev[3], last), last, prev[5]],
  ]
}
