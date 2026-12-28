export type Company = {
  symbol: string
  company: string
  industry: string
  line: string
  source: string
  note: string
  custom?: boolean
  sales: number
  prev_sales: number
  driver: number
  prev_driver: number
  rest: number
  prev_rest: number
  profit: number
  prev_profit: number
  growth: number
  margin: number
  prev_margin: number
  selected_pp: number
  remaining_pp: number
  change_pp: number
  sales_effect: number
  selected_effect: number
  remaining_effect: number
  june?: number[]
  mode?: 'y' | 'q' | 'none'
  bse?: string
  bseCode?: string
  basis?: string
  releaseId?: string
  periodLabel?: string
  priorLabel?: string
  priorSource?: string
  annual?: Partial<Company>
  sequential?: Partial<Company>
}
export type Period = { cut: string; end: string; total: number }
export type Snapshot = {
  companies: Company[]
  periods: Period[]
  budgets: number[]
  version: string
  monitoring?: boolean
}
export type Stats = { n: number; reviews: number; hits: number; drops: number }
export const methods = ['Last margin', 'Repeat YoY change', 'Logistic regression']
export const defaults = [5, 100, 1, 3]
export function project(r: Company, [shock, exposure, lag, price]: number[]) {
  const cost = r.driver * (shock / 100) * (exposure / 100),
    active = (3 - lag) / 3
  const collected = r.sales * (price / 100) * active,
    delta = collected - cost
  const need = (base: number) =>
    cost === 0 ? 0 : active === 0 || base <= 0 ? null : (100 * cost) / (base * active)
  const margin = (100 * (r.profit + delta)) / (r.sales + collected)
  return {
    cost,
    collected,
    delta,
    keepProfit: need(r.sales),
    keepMargin: need(r.driver + r.rest),
    margin,
    change: margin - r.margin,
  }
}
export function compare(values: number[], name = 'My company', line = 'Selected cost'): Company {
  if (values.length !== 8 || values.some((x) => !Number.isFinite(x) || x < 0 || x > 1e12))
    throw Error('Use eight nonnegative figures, each at most 10¹² crore.')
  const [s, e, f, d, t, g, h, k] = values
  if (s < 1e-6 || t < 1e-6 || e - f < d - 1e-8 || g - h < k - 1e-8)
    throw Error(
      'Enter positive revenue. Total expenses must include finance costs and the selected line.',
    )
  const rest = Math.max(e - f - d, 0),
    prevRest = Math.max(g - h - k, 0)
  const margin = 100 * (1 - (d + rest) / s),
    prev = 100 * (1 - (k + prevRest) / t)
  const selected = 100 * (k / t - d / s),
    remaining = 100 * (prevRest / t - rest / s)
  return {
    symbol: 'PRIVATE',
    company: name.trim() || 'My company',
    industry: 'Private entry',
    source: '',
    line: line.trim() || 'Selected cost',
    custom: true,
    sales: s,
    prev_sales: t,
    driver: d,
    prev_driver: k,
    rest,
    prev_rest: prevRest,
    profit: s - d - rest,
    prev_profit: t - k - prevRest,
    growth: 100 * (s / t - 1),
    margin,
    prev_margin: prev,
    selected_pp: selected,
    remaining_pp: remaining,
    change_pp: margin - prev,
    sales_effect: ((s - t) * prev) / 100,
    selected_effect: (selected * s) / 100,
    remaining_effect: (remaining * s) / 100,
    note: 'Private comparison in ₹ crore. Check that the periods, units and reporting basis match.',
  }
}
export function sequential(r: Company) {
  if (r.sequential) return { ...r, ...r.sequential, mode: 'q' as const }
  if (!r.june) return r
  const q = compare([r.sales, r.rest + r.driver, 0, r.driver, ...r.june])
  return {
    ...r,
    prev_sales: q.prev_sales,
    prev_driver: q.prev_driver,
    prev_rest: q.prev_rest,
    prev_profit: q.prev_profit,
    growth: q.growth,
    prev_margin: q.prev_margin,
    change_pp: q.change_pp,
    selected_pp: q.selected_pp,
    remaining_pp: q.remaining_pp,
    sales_effect: q.sales_effect,
    selected_effect: q.selected_effect,
    remaining_effect: q.remaining_effect,
  }
}
export const fmt = (x: number, n = 2) =>
  x.toLocaleString('en-IN', { minimumFractionDigits: n, maximumFractionDigits: n })
export const pct = (x: number | null, n = 2) => (x === null ? 'Unavailable' : fmt(x, n) + '%')
export const signed = (x: number, n = 2) => (x > 0 ? '+' : x < 0 ? '−' : '') + fmt(Math.abs(x), n)
export const pp = (x: number) => signed(x) + ' pp'
export const money = (x: number, n = 2) => (x < 0 ? '−' : '') + '₹' + fmt(Math.abs(x), n)
export const tone = (x: number) => (x > 1e-7 ? 'positive' : x < -1e-7 ? 'negative' : '')
export const ratio = (x: number, y: number) => (y > 0 ? 100 * (x / y - 1) : null)
export function csv(rows: unknown[][]) {
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((v) => {
            const s = String(v ?? '')
            return (
              '"' +
              (typeof v === 'string' && /^\s*[=+@\-\t\r]/.test(s) ? "'" : '') +
              s.replaceAll('"', '""') +
              '"'
            )
          })
          .join(','),
      )
      .join('\r\n')
  )
}
export function exportReview(r: Company, settings: number[], period: string) {
  const out = [
    ['field', 'value'],
    ['comparison', period],
    ['units', 'INR crore, %, pp'],
    ...Object.entries(r).filter(([k]) => !['june', 'annual', 'sequential'].includes(k)),
    ...['shock_pct', 'exposure_pct', 'delay_months', 'price_pct'].map((s, i) => [s, settings[i]]),
    ...Object.entries(project(r, settings)),
    ['definition', 'Profit proxy = operating revenue - total expenses + finance costs'],
    [
      'assumptions',
      'Constant volume, mix and other costs. Full quarter shock. Even sales. Blank rate means no time to raise prices.',
    ],
  ]
  const url = URL.createObjectURL(new Blob([csv(out)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'MarginWatch-' + r.symbol + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}
