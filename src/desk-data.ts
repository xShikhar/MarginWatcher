import { useState } from 'react'
import { csv } from './finance.ts'
export type Price = {
  code: string
  symbol: string
  name: string
  series: string
  isin: string
  close: number
  prev: number
  move: number
  open: number
  low: number
  high: number
  vol: number
  value: number
  trades: number
}
export type Stock = Price & {
  volumeZ: number | null
  relative: number | null
  median: number | null
  observations: number
  spark: number[]
}
export type Market = {
  items: Stock[]
  days: { day: string; count: number; center: number; url: string; hash: string; skipped: number }[]
}
export type Bulletin = {
  id: string
  code: string
  name: string
  link: string
  category: string
  description: string
  seq: number
  published?: string
  seen: string
  imported: boolean
}
export type Wire = { items: Bulletin[]; page: number; total: number; size: number }
export type Holding = { qty: number; cost: number; isin: string }
export type Book = Record<string, Holding>
export type Detail = { prices: (Price & { day: string })[]; news: Wire }
const amountFormat = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const countFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
export const price = (x: number) => '₹' + amountFormat.format(x)
export const number = (x: number) => countFormat.format(x)
export const delta = (x: number, u = '%') => (x > 0 ? '+' : '') + x.toFixed(2) + u
export const shade = (x: number) => (x > 0 ? 'up' : x < 0 ? 'down' : '')
export const dayLabel = (v?: string) =>
  v
    ? new Date(v + 'T00:00:00Z').toLocaleDateString('en-GB', {
        timeZone: 'UTC',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : 'Awaiting first close'
export const volume = (x: Stock) => (x.relative == null ? '—' : x.relative.toFixed(2) + '×')
export const spike = (x: Stock, t = 2) =>
  x.relative != null && x.relative >= t && x.value >= 1e7 && x.trades >= 100
export function writeCSV(name: string, rows: unknown[][]) {
  const url = URL.createObjectURL(new Blob([csv(rows)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'MarginWatch-' + name + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}
import { storageKey } from './owner.ts'
export function useSaved<T>(key: string, fallback: T) {
  key = storageKey(key)
  const [state, set] = useState<T>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback
    } catch {
      return fallback
    }
  })
  const [failed, warn] = useState(false)
  const save = (value: T) => {
    set(value)
    try {
      localStorage.setItem(key, JSON.stringify(value))
      warn(false)
    } catch {
      warn(true)
    }
  }
  return [state, save, failed] as const
}
export function valueBook(book: Book, stocks: Stock[]) {
  const entries = stocks
    .filter((s) => book[s.code]?.isin === s.isin)
    .map((s) => {
      const h = book[s.code]
      return {
        s,
        h,
        value: h.qty * s.close,
        basis: h.qty * h.cost,
        pnl: h.qty * (s.close - h.cost),
        daily: h.qty * (s.close - s.prev),
      }
    })
    .sort((a, b) => b.value - a.value)
  const sum = (k: 'value' | 'pnl' | 'daily' | 'basis') => entries.reduce((a, x) => a + x[k], 0)
  return {
    entries,
    value: sum('value'),
    basis: sum('basis'),
    pnl: sum('pnl'),
    daily: sum('daily'),
    missing: Object.keys(book).filter((code) => !entries.some((x) => x.s.code === code)),
  }
}
