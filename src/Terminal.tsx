import { useState, useEffect, useMemo, useRef } from 'react'
import {
  ArrowUpRight,
  ArrowDownRight,
  Search,
  Star,
  ChartCandlestick,
  ChartNoAxesCombined,
  Maximize2,
  Minimize2,
  Download,
  RefreshCw,
  ChevronRight,
  ArrowRight,
  Activity,
  Radio,
  Newspaper,
  SlidersHorizontal,
  X,
  Sparkles,
  BookOpen,
  ArrowUpDown,
  WifiOff,
} from 'lucide-react'
import { useData, State } from './common'
import { initial } from './Desk'
import {
  type Market,
  type Stock,
  type Detail,
  type Book,
  price,
  delta,
  number,
  useSaved,
  writeCSV,
  dayLabel,
} from './desk-data'
import { type LiveStatus, clock } from './live'
import { Chart, type Bar, type Span, spans, ist } from './TerminalChart'
import {
  type Board,
  type Candles,
  type Quote,
  type Level,
  type Tick,
  useFeed,
  priceBar,
} from './terminal-data'
import './terminal.css'

const format = (x?: number | null) =>
  x == null
    ? '—'
    : x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const compact = (x?: number | null) =>
  x == null
    ? '—'
    : x >= 1e7
      ? (x / 1e7).toFixed(2) + ' Cr'
      : x >= 1e5
        ? (x / 1e5).toFixed(2) + ' L'
        : x >= 1000
          ? (x / 1e3).toFixed(1) + 'k'
          : number(x)
const color = (x?: number | null) => (x == null || x === 0 ? '' : x > 0 ? 'tUp' : 'tDown')
const pct = (x?: number | null) => (x == null ? '—' : delta(x))
const recent = (t: number | null | undefined, now: number) =>
  !!t && t <= now + 5000 && now - t <= 120000
const timeOnly = (t: number) => new Date(t + 19800000).toISOString().slice(11, 19)
const sessionDate = (t: number) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(t)
const go = (code: string) => {
  location.hash = 'terminal/' + code
}
function Trace({ stock }: { stock: Stock }) {
  const data = stock.spark
  if (!data?.length) return null
  const min = Math.min(...data),
    spread = Math.max(...data) - min
  const points = data
    .map((x, i) =>
      [(i * 66) / Math.max(1, data.length - 1), spread ? 22 - (20 * (x - min)) / spread : 12].join(
        ',',
      ),
    )
    .join(' ')
  return (
    <svg
      className={'ttTrace ' + color(data.at(-1)! - data[0])}
      viewBox="0 0 66 24"
      aria-label={data.length + ' closing prices'}
    >
      <polyline
        points={points}
        stroke="currentColor"
        strokeWidth="1.6"
        fill="none"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  )
}

function Watch({
  stocks,
  watch,
  active,
  quotes,
  toggle,
  issue,
}: {
  stocks: Stock[]
  watch: string[]
  active: string
  quotes: Map<string, Tick>
  toggle: (code: string) => void
  issue: string
}) {
  const [query, change] = useState(''),
    [order, sort] = useState(0)
  const saved = useMemo(() => new Set(watch), [watch])
  const q = query.trim().toLowerCase()
  const rows = useMemo(() => {
    if (q)
      return stocks
        .filter((s) => [s.name, s.symbol, s.code].some((v) => v.toLowerCase().includes(q)))
        .sort(
          (a, b) =>
            Number(b.symbol.toLowerCase().startsWith(q)) -
              Number(a.symbol.toLowerCase().startsWith(q)) || b.value - a.value,
        )
        .slice(0, 40)
    return stocks
      .filter((s) => saved.has(s.code))
      .sort((a, b) => watch.indexOf(a.code) - watch.indexOf(b.code))
  }, [q, stocks, saved, watch])
  const ranked =
    order && !q
      ? [...rows].sort(
          (a, b) =>
            ((quotes.get(b.code)?.move ?? b.move) - (quotes.get(a.code)?.move ?? a.move)) *
            (order === 1 ? 1 : -1),
        )
      : rows
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0
  }, [query, order])
  useEffect(() => {
    const el = scroll.current?.querySelector<HTMLElement>('[aria-current="true"]')
    if (el && scroll.current)
      scroll.current.scrollTop = Math.max(0, el.offsetTop - scroll.current.clientHeight / 2 + 24)
  }, [active, q])
  return (
    <section className="ttCard ttWatch">
      <div className="ttSection">
        <h2>
          Watchlist <small>{watch.length}</small>
        </h2>
        <a href="#alerts" title="Edit monitoring rules" aria-label="Edit monitoring rules">
          <SlidersHorizontal />
        </a>
      </div>
      <label className="ttSearch">
        <Search />
        <input
          placeholder="Find a stock…"
          value={query}
          aria-label="Search BSE stocks"
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') change('')
            if (e.key === 'Enter' && ranked[0]) {
              go(ranked[0].code)
              change('')
            }
          }}
        />
        {query && (
          <button type="button" onClick={() => change('')} aria-label="Clear search">
            <X />
          </button>
        )}
      </label>
      <div className="ttLabels">
        <span>{q ? 'Matches' : 'Symbol'}</span>
        <span>Last ₹</span>
        <button onClick={() => sort((order + 1) % 3)} title="Sort by daily change">
          {order === 1 ? 'High' : order === 2 ? 'Low' : 'Chg %'} <ArrowUpDown />
        </button>
      </div>
      <div ref={scroll} className="ttScroll">
        {ranked.map((s) => {
          const v = quotes.get(s.code),
            move = v?.move ?? s.move
          return (
            <div className="ttWatchItem" key={s.code} aria-current={active === s.code}>
              <button
                className="ttSelect"
                onClick={() => {
                  go(s.code)
                  change('')
                }}
                title={s.name}
              >
                <span>{s.symbol}</span>
                {q ? <small>{s.code}</small> : <Trace stock={s} />}
                <span>{format(v?.price ?? s.close)}</span>
                <b className={color(move)}>{pct(move)}</b>
              </button>
              {q && (
                <button
                  aria-label={(saved.has(s.code) ? 'Remove ' : 'Watch ') + s.symbol}
                  onClick={() => toggle(s.code)}
                  className={'ttPin ' + (saved.has(s.code) ? 'isSaved' : '')}
                >
                  <Star />
                </button>
              )}
            </div>
          )
        })}
        {!ranked.length && (
          <p className="ttNotice">
            {q
              ? 'No matches for this search.'
              : 'Find a company and star it to build your watchlist.'}
          </p>
        )}
      </div>
      <div className="ttWatchFoot">
        {issue ||
          (q ? 'Choose a stock or use ★ to follow it.' : 'Trends show up to 10 BSE closes.')}
      </div>
    </section>
  )
}

function Depth({
  quote,
  stamp,
  active,
}: {
  quote?: Quote | null
  stamp?: number
  active: boolean
}) {
  const bids = quote?.bids ?? [],
    asks = quote?.asks ?? []
  const max = Math.max(1, ...[...bids, ...asks].map((x) => x.quantity))
  const buy = quote?.buy,
    sell = quote?.sell
  const ratio = buy != null && sell != null && buy + sell > 0 ? (100 * buy) / (buy + sell) : null
  const spread = asks[0] && bids[0] ? asks[0].price - bids[0].price : null
  const level = (x: Level | undefined, side: string) => (
    <div
      className={'ttLevel ' + side}
      title={x ? number(x.quantity) + ' shares · ' + (x.orders ?? '—') + ' orders' : undefined}
    >
      {x && <i style={{ width: (x.quantity / max) * 100 + '%' }} />}
      <span>{x ? number(x.quantity) : '—'}</span>
      <b>{format(x?.price)}</b>
    </div>
  )
  return (
    <section className="ttCard ttDepth">
      <div className="ttSection">
        <h2>Market depth</h2>
        <span>{active ? 'Snapshot · 6 s' : 'Last snapshot'}</span>
      </div>
      {bids.length || asks.length ? (
        <>
          <div className="ttSideLabels">
            <span>Qty</span>
            <b className="tUp">Bid</b>
            <b className="tDown">Ask</b>
            <span>Qty</span>
          </div>
          {Array.from({ length: Math.max(bids.length, asks.length) }, (_, i) => (
            <div className="ttLevelRow" key={i}>
              {level(bids[i], 'tUp')}
              {level(asks[i], 'tDown')}
            </div>
          ))}
          {Math.min(bids.length, asks.length) < 5 && (
            <p className="ttThin">
              {!active ? 'Last reported book. ' : ''}Only {bids.length} bid and {asks.length} ask
              levels were reported.
            </p>
          )}
          <div className="ttSpread">
            <span>Spread</span>
            <b>{spread != null && spread >= 0 ? price(spread) : '—'}</b>
          </div>
        </>
      ) : (
        <p className="ttNotice">No standing bid or ask levels were supplied for this instrument.</p>
      )}
      {ratio != null && (
        <div className="ttFlow">
          <div>
            <b className="tUp">Buy {ratio.toFixed(1)}%</b>
            <b className="tDown">Sell {(100 - ratio).toFixed(1)}%</b>
          </div>
          <div className="ttBar">
            <i style={{ width: ratio + '%' }} />
          </div>
          <div>
            <span>{compact(buy)} shares</span>
            <span>{compact(sell)} shares</span>
          </div>
        </div>
      )}
      <small>{stamp ? 'Retrieved ' + clock(stamp) : 'Waiting for a quote snapshot'}</small>
    </section>
  )
}

function Range({
  low,
  high,
  value,
  label,
}: {
  low: number
  high: number
  value: number
  label: string
}) {
  const marker = high > low ? Math.max(0, Math.min(100, (100 * (value - low)) / (high - low))) : 50
  return (
    <div className="ttRange">
      <div>
        <b>{format(low)}</b>
        <span>{label}</span>
        <b>{format(high)}</b>
      </div>
      <div className="ttBar">
        <i style={{ left: marker + '%' }} />
      </div>
    </div>
  )
}

function Stats({
  quote,
  stock,
  value,
  prev,
  allowClose,
}: {
  quote?: Quote | null
  stock: Stock
  value: number
  prev: number | null
  allowClose: boolean
}) {
  const low = quote?.low ?? (allowClose ? stock.low : null),
    high = quote?.high ?? (allowClose ? stock.high : null)
  const items = [
    ['Open', format(quote?.open ?? (allowClose ? stock.open : null))],
    ['Prev. close', format(prev)],
    ['Volume', compact(quote?.volume ?? (allowClose ? stock.vol : null))],
    [
      'Avg. price',
      format(quote?.avg ?? (allowClose && stock.vol ? stock.value / stock.vol : null)),
    ],
    ['Lower circuit', format(quote?.lower)],
    ['Upper circuit', format(quote?.upper)],
  ]
  return (
    <section className="ttCard ttStats">
      <div className="ttSection">
        <h2>Session stats</h2>
        <span>INR</span>
      </div>
      {low && high ? <Range low={low} high={high} value={value} label="Day range" /> : null}
      <dl>
        {items.map(([label, val]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{val}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
type Props = { live?: LiveStatus; code?: string; dark: boolean; ask: (symbol: string) => void }
export default function Terminal(props: Props) {
  const result = useData<Market>('market?set=' + (props.live?.desk.version || ''), true)
  const data = result.data ?? result.previous
  const [watch, saveWatch, saveError] = useSaved<string[] | null>('mw-desk-watch', null)
  const rules = useData<{ rules: { codes: string[] } | null }>(watch === null ? 'inbox' : null)
  const tracked = watch ?? rules.data?.rules?.codes ?? initial
  const [last, remember] = useSaved<string>('mw-terminal-symbol', '')
  const [message, note] = useState('')
  const list = useMemo(
    () => (Array.isArray(tracked) ? tracked.filter((c) => /^\d{6}$/.test(c)).slice(0, 200) : []),
    [tracked],
  )
  const byCode = useMemo(() => new Map((data?.items || []).map((s) => [s.code, s])), [data])
  const active =
    byCode.get(props.code || last) ??
    list
      .map((c) => byCode.get(c))
      .filter((s): s is Stock => !!s)
      .sort((a, b) => b.value - a.value)[0] ??
    data?.items[0]
  useEffect(() => {
    if (active && active.code !== last && (watch !== null || rules.data || rules.error))
      remember(active.code)
  }, [active?.code, watch, rules.data, rules.error])
  if (watch === null && !rules.data && !rules.error) return <State {...rules} />
  if (!data) return <State {...result} />
  if (!active)
    return (
      <section className="ttCard ttEmpty">
        Waiting for the first official price file. <a href="#results">Check collection</a>
      </section>
    )
  function toggle(code: string) {
    note('')
    if (list.includes(code)) saveWatch(list.filter((c) => c !== code))
    else if (list.length < 200) saveWatch([code, ...list])
    else note('Watchlist full. Remove a stock to add another.')
  }
  return (
    <Workspace
      {...props}
      market={data}
      stock={active}
      watch={list}
      toggle={toggle}
      issue={
        message ||
        (saveError
          ? 'Local storage unavailable.'
          : result.error
            ? 'Showing the last downloaded close.'
            : '')
      }
    />
  )
}

function Workspace({
  live,
  stock,
  market,
  watch,
  toggle,
  dark,
  ask,
  issue,
  code: requested,
}: Props & {
  market: Market
  stock: Stock
  watch: string[]
  toggle: (code: string) => void
  issue: string
}) {
  const { code } = stock,
    broker = live?.desk.broker,
    enabled = !!broker?.enabled,
    closeDay = market.days[0]?.day
  const [span, change] = useState<Span>('5m'),
    [area, setArea] = useState(false),
    [ema, setEma] = useState(false),
    [vw, setVw] = useState(false),
    [expand, focus] = useState(false)
  const [revision, refresh] = useState(0),
    [now, tick] = useState(Date.now)
  const [holdings] = useSaved<Book>('mw-holdings', {})
  const h = holdings?.[code]?.isin === stock.isin ? holdings[code] : undefined
  const [timeFrame, setFrame] = useState(true)
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) tick(Date.now())
    }, 5000)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') focus(false)
    }
    window.addEventListener('keydown', key)
    return () => {
      clearInterval(timer)
      window.removeEventListener('keydown', key)
    }
  }, [])
  const today = ist(now)
  const detail = useData<Detail>(
    'market/' + code + '?session=' + closeDay + '&version=' + (live?.desk.wire || 0),
  )
  const board = useFeed<Board>(
    enabled ? 'board?code=' + code + '&watch=' + watch.join(',') : null,
    timeFrame ? 6 : 45,
    revision,
  )
  const boardData = board?.data
  const marketOpen = boardData?.status === 'NORMAL_OPEN'
  const inHours = marketOpen || boardData?.status === 'UNKNOWN' || (!boardData && enabled)
  useEffect(() => {
    if (boardData) setFrame(inHours)
  }, [inHours, boardData])
  const delayed =
    !!board?.failed ||
    !!(boardData && !boardData.quote) ||
    !!(boardData && now - boardData.at > (marketOpen ? 30000 : 120000))
  const report = useFeed<Candles>(
    enabled ? 'chart?code=' + code + '&interval=' + span : null,
    inHours ? 35 : 180,
    revision,
  )
  const hasBars = !!report?.data?.bars.length
  const fallback = !enabled || (!hasBars && report?.failed)
  const interval = fallback ? '1D' : span
  const quotes = useMemo(() => {
    const data = new Map<string, Tick>()
    for (const item of boardData?.list || []) data.set(item.code, item)
    for (const item of broker?.points || [])
      if (recent(item.at, now) && item.at >= (data.get(item.code)?.at ?? 0))
        data.set(item.code, item)
    return data
  }, [boardData, broker?.points, now])
  const q = boardData?.quote
  const shown = quotes.get(code)
  const current = shown?.price ?? stock.close
  const prev =
    q?.previous ??
    (shown?.move != null && shown.move > -100 ? current / (1 + shown.move / 100) : stock.prev)
  const diff = prev ? current - prev : 0,
    move = prev ? (diff / prev) * 100 : 0
  const isLive = !!(recent(shown?.at, now) && marketOpen && !delayed)
  const exactClose = !q || !!(q.at && ist(q.at) === closeDay)
  const liveLabel = !enabled
    ? 'Daily closes'
    : delayed
      ? 'Last snapshot'
      : !boardData
        ? 'Connecting'
        : isLive
          ? 'Live'
          : marketOpen
            ? 'Market open'
            : boardData.status === 'UNKNOWN'
              ? 'Snapshot'
              : boardData.status.includes('PRE')
                ? 'Pre-open'
                : 'Market closed'
  const saved = watch.includes(code)
  const raw = useMemo<Bar[]>(() => {
    if (fallback)
      return (detail.data?.prices || [])
        .filter((x) => x.isin === stock.isin)
        .map((x) => [Date.parse(x.day) - 19800000, x.open, x.high, x.low, x.close, x.vol])
    const bars = report?.data?.bars ?? []
    if (
      interval === '1D' &&
      bars.length &&
      ist(bars.at(-1)![0]) === closeDay &&
      closeDay === today &&
      !marketOpen
    )
      return [
        ...bars.slice(0, -1),
        [
          Date.parse(closeDay) - 19800000,
          stock.open,
          stock.high,
          stock.low,
          stock.close,
          stock.vol,
        ],
      ]
    return bars
  }, [stock, interval, closeDay, today, marketOpen, report?.data, fallback, detail.data])
  const [painted, draw] = useState<{ source: Bar[]; bars: Bar[] }>()
  useEffect(() => {
    if (!isLive || !shown?.at || !raw.length || fallback) return
    draw((old) => ({
      source: raw,
      bars: priceBar(old?.source === raw ? old.bars : raw, interval, shown.at!, shown.price),
    }))
  }, [raw, interval, shown?.price, shown?.at, isLive, fallback])
  const bars = painted?.source === raw ? painted.bars : raw
  const intraday = interval !== '1D' && interval !== '1W'
  const official = !!(
    closeDay &&
    !marketOpen &&
    exactClose &&
    Math.abs(stock.close - current) < 0.005
  )
  const quoteTime = official ? dayLabel(closeDay) : shown?.at ? clock(shown.at) : dayLabel(closeDay)
  const coverage = boardData?.indices ?? []
  const title = stock.symbol
  const list = useMemo(() => {
    const ids = new Set(watch)
    return market.items.filter((s) => ids.has(s.code))
  }, [market, watch])
  const direction = list.map((s) => quotes.get(s.code)?.move ?? s.move)
  const gains = direction.filter((m) => m > 0).length,
    losses = direction.filter((m) => m < 0).length
  const date = shown?.at ? sessionDate(shown.at) : dayLabel(closeDay)
  const notices = detail.data?.news.items
  function exportData() {
    writeCSV(title + '-' + interval, [
      ['time_ist', 'open', 'high', 'low', 'close', 'volume'],
      ...bars.map(([t, ...a]) => [ist(t) + (intraday ? ' ' + timeOnly(t) : ''), ...a]),
    ])
  }
  return (
    <div className={'ttRoot' + (expand ? ' ttFocus' : '')}>
      <div className="ttCap">
        <div>
          <Activity />
          <h1>Terminal</h1>
          <span className={'ttStatus' + (isLive ? ' streaming' : '')}>
            <i />
            {liveLabel}
          </span>
        </div>
        <div className="ttTime">
          <span title={boardData ? 'Last feed retrieval' : 'BSE closing file'}>
            {boardData
              ? sessionDate(boardData.at) + ' · ' + timeOnly(boardData.at) + ' IST'
              : dayLabel(closeDay)}
          </span>
          <button
            className="ttIcon"
            aria-label="Refresh terminal"
            title="Refresh data"
            onClick={() => {
              refresh((v) => v + 1)
              detail.retry()
              tick(Date.now())
            }}
          >
            <RefreshCw key={revision} />
          </button>
          <a className="ttLink" href="#book">
            Holdings <ArrowUpRight />
          </a>
        </div>
      </div>
      {requested && requested !== code && (
        <p className="ttNotice">That BSE code is unavailable. Showing {title}.</p>
      )}
      {(!enabled || delayed || report?.failed) && (
        <div className="ttNotice ttError">
          <WifiOff />
          {!enabled
            ? 'Daily mode. The private price feed is unavailable for this workspace.'
            : delayed
              ? 'Quote refresh delayed. Prices may be stale.'
              : hasBars
                ? 'Chart update delayed. Showing the last fetched bars.'
                : 'Intraday chart unavailable. Showing official BSE daily bars.'}
          <a href="#alerts">Feed status</a>
        </div>
      )}
      {coverage.length > 0 ? (
        <div className="ttTape">
          {coverage.map((x) => (
            <div key={x.name}>
              <strong>{x.name}</strong>
              <span>{format(x.last)}</span>
              <b className={color(x.change)}>
                {x.change != null && (x.change >= 0 ? <ArrowUpRight /> : <ArrowDownRight />)}
                {pct(x.change)}
              </b>
            </div>
          ))}
        </div>
      ) : null}
      <div className="ttGrid">
        <Watch
          stocks={market.items}
          active={code}
          watch={watch}
          toggle={toggle}
          issue={issue}
          quotes={quotes}
        />
        <div className="ttCard ttMain">
          <div className="ttHero">
            <div className="ttName">
              <span className="ttMark">{title.slice(0, 2)}</span>
              <div>
                <div>
                  <h2>
                    <button
                      title="Find another stock"
                      onClick={() =>
                        document.querySelector<HTMLInputElement>('.ttSearch input')?.focus()
                      }
                    >
                      {title}
                    </button>
                  </h2>
                  <span>BSE</span>
                  <button
                    className={'ttStar ' + (saved ? 'isSaved' : '')}
                    onClick={() => toggle(code)}
                    aria-label={saved ? 'Remove from watchlist' : 'Add to watchlist'}
                    title={saved ? 'Remove from watchlist' : 'Add to watchlist'}
                    aria-pressed={saved}
                  >
                    <Star />
                  </button>
                </div>
                <p title={stock.name}>{stock.name}</p>
              </div>
            </div>
            <div className="ttLast">
              <div>
                {official && <small>Close</small>}
                <b key={current}>{price(current)}</b>
              </div>
              <span className={color(move)}>
                {delta(diff, '')} ({pct(move)})
              </span>
            </div>
          </div>
          <div className="ttToolbar">
            <div className="ttPeriod">
              {spans.map((x) => (
                <button
                  key={x}
                  aria-pressed={interval === x}
                  disabled={!enabled && x !== '1D'}
                  onClick={() => {
                    change(x)
                    if (span === x) refresh((i) => i + 1)
                  }}
                >
                  {x}
                </button>
              ))}
            </div>
            <div className="ttModes">
              <button
                aria-label="Candlesticks"
                title="Candlesticks"
                aria-pressed={!area}
                onClick={() => setArea(false)}
              >
                <ChartCandlestick />
              </button>
              <button
                aria-label="Area chart"
                title="Area chart"
                aria-pressed={area}
                onClick={() => setArea(true)}
              >
                <ChartNoAxesCombined />
              </button>
            </div>
            <div className="ttModes ttExtras">
              <button
                title="Export chart as CSV"
                aria-label="Export chart as CSV"
                disabled={!bars.length}
                onClick={exportData}
              >
                <Download />
              </button>
              <button
                title={expand ? 'Exit focus mode' : 'Expand chart'}
                aria-label={expand ? 'Exit focus mode' : 'Expand chart'}
                onClick={() => focus(!expand)}
              >
                {expand ? <Minimize2 /> : <Maximize2 />}
              </button>
            </div>
          </div>
          {bars.length ? (
            <Chart
              identity={code}
              bars={bars}
              span={interval}
              dark={dark}
              area={area}
              ema={ema}
              vwap={vw}
              reference={prev}
            />
          ) : (
            <div className="ttEmpty">
              {report?.failed || detail.error
                ? 'No price history available for this symbol.'
                : 'Loading price history…'}
            </div>
          )}
          <div className="ttBottom">
            <button
              className="ttToggle"
              aria-pressed={ema}
              onClick={() => setEma(!ema)}
              title="20-bar exponential moving average"
            >
              <i />
              EMA 20
            </button>
            {intraday && (
              <button
                className="ttToggle violet"
                aria-pressed={vw}
                onClick={() => setVw(!vw)}
                title="Volume-weighted average of each session’s typical bar prices"
              >
                <i />
                VWAP
              </button>
            )}
            <span>
              {bars.length ? sessionDate(bars.at(-1)![0]) + ' · ' + interval + ' bars' : ''}
              {report?.data?.partial ? ' · partial' : ''} · IST
            </span>
          </div>
          <div className="ttActions">
            <div>
              <span className={isLive ? 'streaming' : ''}>
                <Radio />
                {official
                  ? 'BSE close'
                  : isLive
                    ? 'Last trade'
                    : shown
                      ? 'Last quote'
                      : 'BSE close'}
              </span>{' '}
              {quoteTime}
            </div>
            <a href={'#desk/' + code}>
              Company <ChevronRight />
            </a>
          </div>
        </div>
        <div className="ttRight">
          <Depth quote={q} stamp={boardData?.at} active={marketOpen && !delayed} />
          <Stats stock={stock} quote={q} value={current} prev={prev} allowClose={exactClose} />
        </div>
      </div>
      <div className="ttLower">
        <section className="ttCard ttBreadth">
          <div className="ttSection">
            <h2>Watchlist breadth</h2>
            <span>{list.length} stocks</span>
          </div>
          <div className="ttBread">
            <b className="tUp">{gains} up</b>
            <span>{list.length - gains - losses} flat</span>
            <b className="tDown">{losses} down</b>
          </div>
          <div className="ttSplit">
            <i style={{ width: (100 * gains) / (list.length || 1) + '%' }} />
            <i style={{ width: (100 * losses) / (list.length || 1) + '%' }} />
          </div>
          <p>
            {watch.length - list.length
              ? watch.length - list.length + ' missing from the latest file. '
              : ''}
            Uses last quotes where available and BSE closes otherwise.
          </p>
          <a className="ttLink" href="#alerts">
            Manage price alerts <ArrowRight />
          </a>
        </section>
        <section className="ttCard ttNews">
          <div className="ttSection">
            <h2>
              <Newspaper />
              Company disclosures
            </h2>
            <a href={'#desk/' + code}>
              All filings <ChevronRight />
            </a>
          </div>
          {notices?.slice(0, 3).map((n) => (
            <a href={n.link} key={n.id} target="_blank" rel="noreferrer">
              <time>{sessionDate(Date.parse(n.published || n.seen))}</time>
              <span title={n.description}>{n.description}</span>
              <ArrowUpRight />
            </a>
          ))}
          {!notices?.length && (
            <p>
              {detail.error
                ? 'Could not load filings.'
                : notices
                  ? 'No recent announcements for this company.'
                  : 'Checking announcements…'}
            </p>
          )}
        </section>
        <section className="ttCard ttMore">
          <div className="ttSection">
            <h2>{h ? 'Your position' : 'Research'}</h2>
            <span>{date}</span>
          </div>
          {h && (
            <a href="#book">
              {h.qty} shares · {price(h.qty * current)}{' '}
              <b className={color(current - h.cost)}>{price((current - h.cost) * h.qty)}</b>
            </a>
          )}
          <button onClick={() => ask('SC:' + code)}>
            <Sparkles />
            Ask about {title}
            <ChevronRight />
          </button>
          <a href={'#history/' + code}>
            <BookOpen />
            Earnings history
            <ChevronRight />
          </a>
          <a href={'#desk/' + code}>
            View stock & holdings
            <ArrowRight />
          </a>
        </section>
      </div>
      <div className="ttCredit">
        Prices in INR · All times IST · Read-only workspace{' '}
        <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">
          TradingView Lightweight Charts™ · Copyright (с) 2025 TradingView, Inc.
        </a>
      </div>
    </div>
  )
}
