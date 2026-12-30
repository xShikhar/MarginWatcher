import { memo, useEffect, useMemo, useRef, useState } from 'react'
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  type IChartApi,
  type UTCTimestamp,
} from 'lightweight-charts'
import { Minus, Plus, Scan } from 'lucide-react'
export type Bar = [number, number, number, number, number, number | null]
export type Span = '1m' | '5m' | '15m' | '1h' | '1D' | '1W'
export const spans: Span[] = ['1m', '5m', '15m', '1h', '1D', '1W']
export const ist = (n: number) => new Date(n + 19800000).toISOString().slice(0, 10)
const toTime = (ms: number) => Math.floor(ms / 1000 + 19800) as UTCTimestamp
const clock = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'Asia/Kolkata',
})
const calendar = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
})
const val = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  .format
const up = '#07977e',
  down = '#df5061'
function indicators(bars: Bar[]) {
  let ma = 0,
    turnover = 0,
    total = 0,
    session = ''
  const ema = [],
    vwap = []
  for (let i = 0; i < bars.length; i++) {
    const [t, , h, l, c, v] = bars[i],
      day = ist(t),
      time = toTime(t)
    if (session !== day) {
      turnover = total = 0
      session = day
    }
    if (v) {
      turnover += (v * (h + l + c)) / 3
      total += v
    }
    if (total) vwap.push({ time, value: turnover / total })
    ma = i === 0 ? c : ma + ((c - ma) * 2) / 21
    if (i >= 19) ema.push({ time, value: ma })
  }
  return { ema, vwap }
}
export type Levels = { entry: number; stop: number; target: number }
export const Chart = memo(function Chart({
  bars,
  span,
  dark,
  area,
  ema,
  vwap,
  reference,
  identity,
  plan,
}: {
  bars: Bar[]
  span: Span
  dark: boolean
  area: boolean
  ema: boolean
  vwap: boolean
  reference: number | null
  plan?: Levels
  identity: string
}) {
  const host = useRef<HTMLDivElement>(null),
    chartRef = useRef<IChartApi | null>(null)
  const [cursor, select] = useState<number>()
  const intraday = !span.endsWith('D') && !span.endsWith('W')
  const points = useMemo(
    () => (ema || (intraday && vwap) ? indicators(bars) : { ema: [], vwap: [] }),
    [bars, ema, intraday, vwap],
  )
  const overlayPlan = useRef<((plan?: Levels) => void) | null>(null)
  const latest = bars.at(-1)!
  const row = cursor === undefined ? latest : (bars.find((b) => toTime(b[0]) === cursor) ?? latest)
  const paint = useRef<((rows: Bar[], data: typeof points, prev: number | null) => void) | null>(
    null,
  )
  function zoom(factor: number) {
    const scale = chartRef.current?.timeScale(),
      range = scale?.getVisibleLogicalRange()
    if (!range || !scale) return
    const count = Math.max(12, Math.min(bars.length + 5, (range.to - range.from) * factor))
    scale.setVisibleLogicalRange({ from: range.to - count, to: range.to })
  }
  const reset = useRef<() => void>(() => {})
  useEffect(() => {
    const el = host.current!
    const line = dark ? '#263853' : '#e9eef6',
      text = dark ? '#aabbd5' : '#586984',
      blue = dark ? '#83a7ff' : '#2b60ed'
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: text,
        fontSize: 11,
        fontFamily: 'Inter Variable, sans-serif',
        attributionLogo: true,
      },
      localization: { locale: 'en-IN', dateFormat: 'dd MMM yy', priceFormatter: val },
      grid: { vertLines: { color: line }, horzLines: { color: line } },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { labelBackgroundColor: '#2c4265', color: '#8290ab' },
        horzLine: { labelBackgroundColor: '#2c4265', color: '#8290ab' },
      },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: { top: 0.08, bottom: 0.26 },
        minimumWidth: 68,
      },
      timeScale: {
        timeVisible: intraday,
        secondsVisible: false,
        borderColor: line,
        rightOffset: 4,
        minBarSpacing: 1.4,
        fixLeftEdge: true,
      },
      handleScroll: { vertTouchDrag: false },
    })
    const series = area
      ? chart.addSeries(AreaSeries, {
          lineColor: blue,
          lineWidth: 2,
          topColor: '#4179fb4d',
          bottomColor: '#4179fb03',
        })
      : chart.addSeries(CandlestickSeries, {
          upColor: up,
          downColor: down,
          wickUpColor: up,
          wickDownColor: down,
          borderVisible: false,
        })
    const volume = chart.addSeries(HistogramSeries, {
      priceScaleId: 'volume',
      priceFormat: { type: 'volume' },
      lastValueVisible: false,
      priceLineVisible: false,
    })
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.83, bottom: 0 } })
    const overlay = (color: string) =>
      chart.addSeries(LineSeries, {
        lineWidth: 2,
        color,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      })
    const m = ema ? overlay('#dd9230') : null,
      w = vwap && intraday ? overlay('#9973ec') : null
    let previous: number | null = null,
      guide: ReturnType<typeof series.createPriceLine> | undefined,
      first = true
    let prior: Bar[] | undefined
    const guides: ReturnType<typeof series.createPriceLine>[] = []
    overlayPlan.current = (plan) => {
      for (const g of guides) series.removePriceLine(g)
      guides.length = 0
      if (!plan) return
      for (const [title, value, color] of [
        ['Entry', plan.entry, blue],
        ['Stop', plan.stop, down],
        ['Target', plan.target, up],
      ] as const)
        guides.push(
          series.createPriceLine({
            title,
            price: value,
            color,
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
          }),
        )
    }
    chartRef.current = chart
    chart.subscribeCrosshairMove((p) => select(p.time == null ? undefined : Number(p.time)))
    paint.current = (rows, levels, prev) => {
      const time = chart.timeScale(),
        range = time.getVisibleLogicalRange()
      const n = rows.length
      // Live ticks share the history prefix. Refresh all series only on a new history response.
      const incremental =
        !!prior &&
        (n === prior.length || n === prior.length + 1) &&
        rows[0] === prior[0] &&
        rows[n - 2] === prior[n - 2] &&
        rows[n - 1][0] >= prior[prior.length - 1][0]
      const numeric = ([t, open, high, low, close]: Bar) => ({
        time: toTime(t),
        open,
        high,
        low,
        close,
        value: close,
      })
      const histogram = ([t, o, , , c, v]: Bar) => ({
        time: toTime(t),
        value: v ?? 0,
        color: (c >= o ? up : down) + '70',
      })
      if (incremental) {
        const last = rows[n - 1],
          time = toTime(last[0])
        series.update(numeric(last))
        if (last[5] != null) volume.update(histogram(last))
        if (m && levels.ema.at(-1)?.time === time) m.update(levels.ema.at(-1)!)
        if (w && levels.vwap.at(-1)?.time === time) w.update(levels.vwap.at(-1)!)
      } else {
        series.setData(rows.map(numeric))
        volume.setData(rows.filter((row) => row[5] != null).map(histogram))
        m?.setData(levels.ema)
        w?.setData(levels.vwap)
      }
      prior = rows
      if (prev !== previous) {
        if (guide) series.removePriceLine(guide)
        guide =
          prev && intraday
            ? series.createPriceLine({
                price: prev,
                color: '#8294af',
                lineWidth: 1,
                lineStyle: LineStyle.Dashed,
                axisLabelVisible: false,
                title: 'Prev',
              })
            : undefined
        previous = prev
      }
      reset.current = () => {
        const n = rows.length
        const count =
          span === '5m'
            ? Math.max(
                42,
                Math.min(90, rows.filter((b) => ist(b[0]) === ist(rows[n - 1][0])).length),
              )
            : span === '1W'
              ? 60
              : 95
        time.setVisibleLogicalRange({ from: Math.max(-1, n - count), to: n + 3 })
      }
      if (first) {
        first = false
        reset.current()
      } else if (!incremental && range && range.to < rows.length - 3)
        time.setVisibleLogicalRange(range)
    }
    return () => {
      overlayPlan.current = null
      paint.current = null
      chartRef.current = null
      chart.remove()
    }
  }, [identity, dark, span, area, ema, vwap, intraday])
  useEffect(() => {
    overlayPlan.current?.(plan)
  }, [plan, identity, dark, span, area, ema, vwap])
  useEffect(() => {
    paint.current?.(bars, points, reference)
  }, [bars, points, reference, identity, dark, span, area, ema, vwap])
  return (
    <>
      <div className="ttOHLC">
        <time>{(intraday ? clock : calendar).format(row[0])}</time>
        {['O', 'H', 'L', 'C'].map((label, i) => (
          <span key={label}>
            {label} <b className={row[4] >= row[1] ? 'tUp' : 'tDown'}>{val(row[i + 1]!)}</b>
          </span>
        ))}
        <span>
          Vol <b>{row[5]?.toLocaleString('en-IN') ?? '—'}</b>
        </span>
      </div>
      <div className="ttGraph">
        <div
          className="ttCanvas"
          ref={host}
          role="img"
          aria-label={
            'Price and volume chart. Last bar close ' +
            val(latest[4]) +
            ' rupees. Drag to pan or use the zoom controls.'
          }
        />
        <div className="ttZoom">
          <button title="Zoom out" aria-label="Zoom out" onClick={() => zoom(1.4)}>
            <Minus />
          </button>
          <button title="Reset chart" aria-label="Reset chart" onClick={() => reset.current()}>
            <Scan />
          </button>
          <button title="Zoom in" aria-label="Zoom in" onClick={() => zoom(0.72)}>
            <Plus />
          </button>
        </div>
      </div>
    </>
  )
})
