import { useState, useEffect, useMemo, lazy } from 'react'
import {
  Activity,
  ArrowRight,
  Bell,
  Bookmark,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  ChevronRight,
  Download,
  FileCheck2,
  Radio,
  Search,
  Sparkles,
  Star,
  TrendingDown,
  ArrowUpRight,
} from 'lucide-react'
import { useData, State, Pagination, Logo } from './common'
import { type Company } from './finance'
import { clock, type LinkState } from './live'
import {
  type Book,
  type Stock,
  type Market,
  delta,
  number,
  price,
  volume,
  shade,
  dayLabel,
  useSaved,
  writeCSV,
  spike,
  valueBook,
} from './desk-data'
import { StockDialog, Spark } from './Stock'
import { WirePage, Latest } from './Wire'
import Results from './Results'
import Home, { type BriefingRequest } from './Home'
import { Alerts } from './Access'
import { storageKey } from './owner'
const History = lazy(() => import('./History').then(({ History }) => ({ default: History })))
type Props = {
  briefing: BriefingRequest
  live: LinkState
  section: string
  select: (id: string) => void
  analyze: (symbol: string) => void
  ask: (symbol: string) => void
}
const sections = [
  ['desk', 'Market', Activity],
  ['wire', 'Disclosures', Radio],
  ['results', 'Results', FileCheck2],
  ['history', 'Earnings lab', ChartNoAxesCombined],
  ['book', 'Holdings', BriefcaseBusiness],
  ['alerts', 'Alerts', Bell],
] as const
const stocksEmpty: Stock[] = []
const key = (s: Company) => s.bse || s.bseCode || ''
const pressure = (c?: Company) => c && c.change_pp < 0 && c.growth > 0 && c.mode !== 'q'
const filters = ['Watchlist', 'All stocks', 'High volume', 'Margin squeeze', 'Big moves']
export const initial = [
  '500877',
  '500820',
  '509480',
  '500825',
  '500800',
  '539448',
  '500209',
  '500228',
  '532500',
  '500331',
  '500325',
  '532538',
]
const profile = (c?: Company) =>
  c
    ? (c.periodLabel || 'Sep 2026') +
      ' · ' +
      (c.basis || 'consolidated') +
      ' · ' +
      (c.mode === 'q' ? 'QoQ' : 'YoY')
    : ''
function Portfolio({
  book,
  save,
  stocks,
  open,
  day,
}: {
  book: Book
  save: (b: Book) => void
  stocks: Stock[]
  open: (code: string) => void
  day: string
}) {
  const { entries, missing, value, pnl, daily, basis } = valueBook(book, stocks)
  return (
    <div className="panel holdings">
      <div className="row spread wrap">
        <div>
          <h2>My holdings</h2>
          <p>At the {dayLabel(day)} BSE close · local to this browser</p>
        </div>
        <button
          className="button small"
          disabled={!entries.length}
          onClick={() =>
            writeCSV('holdings-' + day, [
              [
                'as_of',
                'symbol',
                'isin',
                'shares',
                'avg_cost',
                'close',
                'market_value',
                'session_pnl',
                'unrealized',
                'weight_pct',
              ],
              ...entries.map(({ s, h, value: v, daily: d, pnl: p }) => [
                day,
                s.symbol,
                s.isin,
                h.qty,
                h.cost,
                s.close,
                v,
                d,
                p,
                (100 * v) / value,
              ]),
            ])
          }
        >
          <Download /> Export holdings
        </button>
      </div>
      {entries.length ? (
        <>
          <div className="bookStats">
            {[
              ['Market value', value],
              ['Capital invested', basis],
              ['Session P&L', daily],
              ['Unrealized P&L', pnl],
            ].map(([k, v], i) => (
              <div key={k}>
                <small>{k}</small>
                <strong className={i > 1 ? shade(+v) : ''}>{price(+v)}</strong>
              </div>
            ))}
          </div>
          <div className="allocation" aria-label="Portfolio weights">
            {entries.map(({ s, value: v }, i) => (
              <span
                key={s.code}
                style={{
                  width: (100 * v) / value + '%',
                  background: 'hsl(' + ((255 + i * 41) % 360) + ' 70% 57%)',
                }}
                title={s.symbol + ' ' + ((v / value) * 100).toFixed(1) + '%'}
              />
            ))}
          </div>
          <div className="bookTable">
            <table>
              <thead>
                <tr>
                  {[
                    'Stock',
                    'Shares',
                    'Avg cost',
                    'Close',
                    'Weight',
                    'Market value',
                    'Session P&L',
                    'Unrealized',
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {entries.map(({ s, h, value: v, pnl: p, daily: d }) => (
                  <tr key={s.code}>
                    <td>
                      <button className="text" onClick={() => open(s.code)}>
                        {s.symbol} <ChevronRight />
                      </button>
                    </td>
                    <td>{number(h.qty)}</td>
                    <td>{price(h.cost)}</td>
                    <td>{price(s.close)}</td>
                    <td>{((v / value) * 100).toFixed(1)}%</td>
                    <td>{price(v)}</td>
                    <td className={shade(d)}>{price(d)}</td>
                    <td className={shade(p)}>{price(p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="deskFine">
            Session P&L assumes the same quantities at the previous close. Totals cover priced
            holdings only. Taxes, fees, dividends and corporate actions are excluded. Adjust
            positions manually after a split or other change.
          </p>
        </>
      ) : (
        <div className="deskEmpty newBook">
          <BriefcaseBusiness size={26} />
          <strong>Track your first holding</strong>
          <p>
            Open a stock in Market and choose <b>Add holding</b>. Quantities and purchase costs stay
            in this browser.
          </p>
        </div>
      )}
      {missing.map((code) => (
        <div key={code} className="row spread wrap positionNote">
          <span>
            {code} · {book[code].qty} shares excluded. No matching instrument at this close.
          </span>
          <button
            className="text"
            onClick={() => {
              const b = { ...book }
              delete b[code]
              save(b)
            }}
          >
            Remove {code}
          </button>
        </div>
      ))}
      <a className="button small" href="#desk">
        Browse stocks <ArrowRight />
      </a>
    </div>
  )
}
export default function Desk(props: Props) {
  const { live, section, ask } = props,
    desk = live.status?.desk
  const active = sections.find(([key]) => section.split('/')[0] === '#' + key)?.[0] || 'home'
  const marketSection = active !== 'history' && active !== 'alerts' && active !== 'home'
  const needsMarket = marketSection && active !== 'results'
  const market = useData<Market>(needsMarket ? 'market?set=' + (desk?.version || '') : null),
    data = needsMarket ? market.data || market.previous : undefined,
    stocks = data?.items || stocksEmpty,
    day = data?.days[0]
  const [codes, saveCodes, watchError] = useSaved<string[]>('mw-desk-watch', initial)
  const [checkpoint, mark, markError] = useSaved('mw-wire-seen', 0)
  const [book, save, bookError] = useSaved<Book>('mw-holdings', {})
  const [settings, configure] = useSaved('mw-thresholds', { volume: 2, move: 3 })
  const [warn, warning] = useState(''),
    [page, go] = useState(1),
    [query, type] = useState(''),
    [filter, view] = useState(0),
    [sort, order] = useState('default'),
    [code, open] = useState(''),
    [showRules, rules] = useState(false)
  const [now, time] = useState(Date.now())
  useEffect(() => {
    const m = section.match(/^#desk\/(\d{6})$/)
    if (m) open(m[1])
    else open('')
  }, [section])
  useEffect(() => {
    if (!needsMarket) return
    const t = setInterval(() => time(Date.now()), 15000)
    return () => clearInterval(t)
  }, [needsMarket])
  useEffect(() => {
    try {
      if (!localStorage.getItem(storageKey('mw-desk-watch'))) saveCodes(codes)
    } catch {}
    const loadWatch = () => {
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey('mw-desk-watch')) || '[]')
        if (Array.isArray(saved)) saveCodes(saved)
      } catch {}
    }
    window.addEventListener('mw-tracked', loadWatch)
    return () => window.removeEventListener('mw-tracked', loadWatch)
  }, [])
  const watched = useMemo(() => new Set(codes), [codes])
  function toggle(id: string) {
    if (!watched.has(id) && codes.length >= 200) {
      warning('Your market watchlist holds up to 200 stocks. Unfollow one to add a new one.')
      return
    }
    warning('')
    saveCodes(watched.has(id) ? codes.filter((x) => x !== id) : [id, ...codes])
  }
  const { reporters, financials } = useMemo(() => {
    const reporters = needsMarket
      ? [...(live.catalog?.companies || []), ...(live.catalog?.stocks || [])]
      : []
    const financials = new Map<string, Company>()
    for (const c of reporters)
      if (!financials.has(key(c)) || c.basis === 'consolidated') financials.set(key(c), c)
    return { reporters, financials }
  }, [live.catalog, needsMarket])
  const byCode = useMemo(() => new Map(stocks.map((x) => [x.code, x])), [stocks])
  const tickTime = Math.max(now, Date.now())
  const latestQuotes = new Map(
    (desk?.broker.points || [])
      .filter((x) => tickTime - x.at < 120000 && tickTime >= x.at - 5000)
      .map((x) => [x.code, x]),
  )
  const rises = stocks.filter((x) => x.move > 0).length,
    falls = stocks.filter((x) => x.move < 0).length
  const high = (s: Stock) => spike(s, settings.volume)
  const large = (s: Stock) => Math.abs(s.move) >= settings.move && s.value >= 1e7 && s.trades >= 100
  const focus = (s: Stock) => !!pressure(financials.get(s.code))
  const candidates = stocks.filter((s) => watched.has(s.code))
  const flagged = candidates.filter((s) => large(s) || high(s) || focus(s))
  const under = stocks
    .filter(focus)
    .sort((a, b) => financials.get(a.code)!.change_pp - financials.get(b.code)!.change_pp)
  const spikeCount = stocks.filter(high).length
  const term = query.trim().toLowerCase()
  const rows = (
    filter === 0
      ? candidates
      : filter === 1
        ? stocks
        : filter === 2
          ? stocks.filter(high)
          : filter === 3
            ? under
            : stocks.filter(large)
  ).filter(
    (s) => !term || [s.name, s.code, s.symbol, s.isin].join(' ').toLowerCase().includes(term),
  )
  const orderBy = sort === 'default' ? ['watch', 'turn', 'vol', 'risk', 'abs'][filter] : sort
  rows.sort((a, b) =>
    orderBy === 'watch'
      ? codes.indexOf(a.code) - codes.indexOf(b.code)
      : orderBy === 'vol'
        ? (b.relative ?? -1) - (a.relative ?? -1)
        : orderBy === 'risk'
          ? (financials.get(a.code)?.change_pp ?? 1e9) - (financials.get(b.code)?.change_pp ?? 1e9)
          : orderBy === 'up'
            ? b.move - a.move
            : orderBy === 'down'
              ? a.move - b.move
              : orderBy === 'abs'
                ? Math.abs(b.move) - Math.abs(a.move)
                : b.value - a.value,
  )
  const size = 12,
    current = Math.max(1, Math.min(page, Math.ceil(rows.length / size)))
  function tab(i: number) {
    view(i)
    order('default')
    type('')
    go(1)
  }
  function exportScan() {
    writeCSV('scan-' + day?.day, [
      [
        'session',
        'bse',
        'symbol',
        'name',
        'isin',
        'close',
        'change_pct',
        'turnover_inr',
        'volume',
        'median_volume',
        'prior_sessions',
        'relative_volume',
        'financial_basis',
        'quarter',
        'margin_proxy_pct',
        'margin_change_pp',
        'financial_source',
        'price_source',
      ],
      ...rows.map((s) => {
        const c = financials.get(s.code)
        return [
          day?.day,
          s.code,
          s.symbol,
          s.name,
          s.isin,
          s.close,
          s.move,
          s.value,
          s.vol,
          s.median,
          s.observations,
          s.relative,
          c && (c.basis || 'consolidated'),
          c && (c.periodLabel || 'Sep 2026'),
          c?.margin,
          c?.change_pp,
          c?.source,
          day?.url,
        ]
      }),
    ])
  }
  const version = desk?.wire || 0
  const first = under[0],
    priority = first && financials.get(first.code)
  const status = live.healthy ? 'Feeds connected' : live.online ? 'Checking feeds' : 'Reconnecting'
  return (
    <div className={active === 'home' ? 'overview' : 'report desk'}>
      {marketSection && (
        <div className="deskHead">
          <div className="deskTabs" role="navigation" aria-label="Desk sections">
            {sections
              .filter(([k]) => k !== 'history' && k !== 'alerts')
              .map(([k, name, I]) => (
                <a href={'#' + k} key={k} aria-current={active === k ? 'page' : undefined}>
                  <I />
                  {name}
                </a>
              ))}
          </div>
          <a
            className={'deskStatus ' + (live.healthy ? 'ok' : '')}
            href="#results"
            title="View source health"
          >
            <i />
            {status}
            <ChevronRight />
          </a>
        </div>
      )}
      {(watchError || bookError || markError || warn) && (
        <div role="alert" className="positionNote">
          {warn || 'Browser storage unavailable. Changes last only for this tab.'}
        </div>
      )}
      {active === 'home' ? (
        <Home watched={watched} toggle={toggle} request={props.briefing} />
      ) : active === 'history' && props.briefing.data?.restoring && !live.status?.history?.at ? (
        <section className="lab">
          <p role="status">Restoring company history. Reports will appear here automatically.</p>
          <a className="button small" href="#home">
            Back to saved rankings
          </a>
        </section>
      ) : active === 'history' ? (
        <History
          feedVersion={live.status?.version || 0}
          ask={ask}
          section={section}
          version={live.status?.history?.at || 0}
          watch={toggle}
          watched={watched}
          select={props.select}
        />
      ) : active === 'alerts' ? (
        <Alerts
          live={live.status}
          codes={codes}
          settings={settings}
          restore={(r) => {
            saveCodes(r.codes)
            configure({ move: r.move, volume: r.volume })
          }}
        />
      ) : active === 'results' ? (
        <Results {...props} />
      ) : (
        <>
          <div className="deskTitle row spread wrap">
            <div>
              <h1>
                {active === 'wire'
                  ? 'Company disclosures'
                  : active === 'book'
                    ? 'Portfolio'
                    : 'Market desk'}
              </h1>
              <p>
                {active === 'wire'
                  ? number(desk?.bulletins || 0) +
                    ' documents · Last checked ' +
                    clock(live.status?.feeds.find((x) => x.id === 'notices')?.success)
                  : 'BSE close · ' +
                    dayLabel(day?.day) +
                    ' · ' +
                    (data?.days.length || 0) +
                    ' sessions loaded'}
              </p>
            </div>
            <div className="row wrap">
              {active === 'desk' && (
                <button
                  className="button"
                  aria-expanded={showRules}
                  onClick={() => rules(!showRules)}
                >
                  <Bell /> Signals{' '}
                  {flagged.length > 0 && <span className="signalCount">{flagged.length}</span>}
                </button>
              )}
              <button className="button primary" onClick={() => ask('MARKET')}>
                <Sparkles /> Ask AI
              </button>
            </div>
          </div>
          {active === 'wire' ? (
            <WirePage
              {...{ version, open, codes, checkpoint, mark }}
              watch={toggle}
              stocks={byCode}
            />
          ) : !data ? (
            <State {...market} />
          ) : active === 'book' ? (
            <Portfolio book={book} save={save} stocks={stocks} open={open} day={day?.day || ''} />
          ) : !day ? (
            <div className="deskEmpty">
              Waiting for the first verified closing file. {desk?.lastCheck?.error}{' '}
              <a href="#wire">Read disclosures</a>
            </div>
          ) : (
            <>
              {(market.error || now - Date.parse(day.day + 'T15:30:00+05:30') > 4 * 86400000) && (
                <div className="positionNote">
                  Prices may be stale. Last confirmed session {dayLabel(day.day)}. Verify the latest
                  BSE file before using these values.
                </div>
              )}
              {desk?.broker.enabled && (
                <div className="positionNote">
                  <a href="#terminal">Open terminal</a> ·{' '}
                  {desk.broker.connected ? 'WebSocket connected' : desk.broker.source || 'Standby'}{' '}
                  ·{' '}
                  {latestQuotes.size
                    ? latestQuotes.size + ' recent trade quotes shown separately below.'
                    : desk.broker.error || 'No recent quotes. Showing daily closes only.'}
                </div>
              )}
              {showRules && (
                <div className="panel signalRules">
                  <h2>Watchlist signals</h2>
                  <p>
                    Match a prior-volume multiple, an absolute closing move, or annual margin
                    compression despite revenue growth. Price and volume rules require ₹1 Cr
                    turnover and 100 trades.
                  </p>
                  <div className="row wrap">
                    <label>
                      Volume ≥{' '}
                      <select
                        value={settings.volume}
                        aria-label="Volume threshold"
                        onChange={(e) => configure({ ...settings, volume: +e.target.value })}
                      >
                        {[1.25, 1.5, 2, 3, 5, 10].map((v) => (
                          <option key={v} value={v}>
                            {v}×
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Move ≥{' '}
                      <select
                        value={settings.move}
                        aria-label="Move threshold"
                        onChange={(e) => configure({ ...settings, move: +e.target.value })}
                      >
                        {[1, 2, 3, 5, 8, 10].map((v) => (
                          <option key={v} value={v}>
                            {v}%
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="signalList">
                    {flagged.map((s) => (
                      <button key={s.code} onClick={() => open(s.code)}>
                        {s.symbol} ·{' '}
                        {[
                          large(s) ? delta(s.move) : '',
                          high(s) ? volume(s) + ' volume' : '',
                          focus(s) ? 'Margin squeeze' : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}{' '}
                        <ChevronRight />
                      </button>
                    ))}
                    {!flagged.length && <small>No matches at the current thresholds.</small>}
                  </div>
                  <small>
                    Calculated on each new closing report or verified statement. Enable browser
                    notices in <a href="#results">Results</a> for new checked results and followed
                    disclosures.
                  </small>
                </div>
              )}
              <div className="deskMetrics">
                <button onClick={() => tab(1)}>
                  <span>
                    <ChartNoAxesCombined /> Market breadth
                  </span>
                  <b>
                    {number(rises)} <em>up</em> <span> / </span>
                    {number(falls)} <em>down</em>
                  </b>
                  <div className="breadth">
                    <i style={{ width: (100 * rises) / stocks.length + '%' }} />
                    <i style={{ width: (100 * falls) / stocks.length + '%' }} />
                  </div>
                  <small>
                    {number(stocks.length)} traded · {stocks.length - rises - falls} flat
                  </small>
                </button>
                <button onClick={() => tab(2)}>
                  <span>
                    <Activity /> High volume
                  </span>
                  <b>
                    {number(spikeCount)} <em>stocks</em>
                  </b>
                  <small>≥ {settings.volume}× typical volume</small>
                </button>
                <button onClick={() => tab(3)}>
                  <span>
                    <TrendingDown /> Margin squeeze
                  </span>
                  <b>
                    {under.length}{' '}
                    <em>
                      of{' '}
                      {
                        stocks.filter((s) => {
                          const c = financials.get(s.code)
                          return c?.change_pp != null && c.mode !== 'q'
                        }).length
                      }{' '}
                      comparable
                    </em>
                  </b>
                  <small>Sales up, margin down YoY</small>
                </button>
                <a href="#wire">
                  <span>
                    <Radio /> Disclosures
                  </span>
                  <b>
                    {number(desk?.bulletins || 0)}{' '}
                    <em>
                      {checkpoint > 0 && checkpoint <= version
                        ? version - checkpoint + ' new'
                        : 'saved'}
                    </em>
                  </b>
                  <small>
                    {desk?.latest
                      ? 'Latest · ' + clock(desk.latest).replace(/,? \d{4},?/, '')
                      : 'Waiting for feed'}
                  </small>
                </a>
              </div>
              <div className="deskGrid">
                <div className="panel scanner">
                  <div className="row spread wrap scannerHead">
                    <h2>Stock scanner</h2>
                    <div className="row wrap">
                      <label className="deskSearch">
                        <Search />
                        <input
                          type="search"
                          aria-label="Search all BSE stocks"
                          placeholder="Search all stocks"
                          value={query}
                          onChange={(e) => {
                            if (e.target.value && filter === 0) {
                              view(1)
                              order('default')
                            }
                            type(e.target.value)
                            go(1)
                          }}
                        />
                      </label>
                      <button
                        className="icon"
                        title="Export matched rows"
                        aria-label="Export matched rows"
                        disabled={!rows.length}
                        onClick={exportScan}
                      >
                        <Download />
                      </button>
                    </div>
                  </div>
                  <div className="scanTabs">
                    {filters.map((x, i) => (
                      <button key={x} aria-pressed={filter === i} onClick={() => tab(i)}>
                        {x}
                      </button>
                    ))}
                  </div>
                  <div className="scanOpts row spread wrap">
                    <small>
                      {number(rows.length)} stocks
                      {filter === 0 && codes.length > rows.length
                        ? ' · ' + (codes.length - rows.length) + ' without current price'
                        : ''}
                    </small>
                    <select
                      aria-label="Sort stocks"
                      value={sort}
                      onChange={(e) => {
                        order(e.target.value)
                        go(1)
                      }}
                    >
                      <option value="default">Default order</option>
                      <option value="turn">Highest turnover</option>
                      <option value="up">Top gainers</option>
                      <option value="down">Top losers</option>
                      <option value="abs">Biggest move</option>
                      <option value="vol">Relative volume</option>
                      <option value="risk">Margin decline</option>
                    </select>
                  </div>
                  <div className="scanCols scanLabel">
                    <span>Company</span>
                    <span>Trend</span>
                    <span>Close · 1D</span>
                    <span>Rel. vol.</span>
                    <span>Margin Δ</span>
                  </div>
                  {rows.slice((current - 1) * size, current * size).map((s) => {
                    const c = financials.get(s.code),
                      quote = latestQuotes.get(s.code)
                    return (
                      <div className="scanRow" key={s.code}>
                        <button
                          className="star"
                          aria-pressed={watched.has(s.code)}
                          aria-label={(watched.has(s.code) ? 'Unfollow ' : 'Follow ') + s.symbol}
                          onClick={() => toggle(s.code)}
                        >
                          <Star />
                        </button>
                        <button onClick={() => open(s.code)} className="scanCols scanStock">
                          <div className="row stockName">
                            {c ? (
                              <Logo r={c} />
                            ) : (
                              <span className="monogram">{s.symbol.slice(0, 2)}</span>
                            )}
                            <div>
                              <b>{s.symbol}</b>
                              <small>{c?.company || s.name}</small>
                            </div>
                          </div>
                          <Spark values={s.spark} />
                          <div>
                            <b>{price(s.close)}</b>
                            <small className={shade(s.move)}>{delta(s.move)}</small>
                            {quote && (
                              <small className="trade">
                                {quote.source || 'Trade'} {price(quote.price)} ·{' '}
                                {clock(quote.at).split(', ')[1]}
                              </small>
                            )}
                          </div>
                          <div
                            title={'Median of ' + s.observations + ' preceding sessions'}
                            className={high(s) ? 'spiking' : ''}
                          >
                            {volume(s)}
                          </div>
                          <div title={profile(c)}>
                            {c?.change_pp != null ? (
                              <>
                                <b className={shade(c.change_pp)}>{delta(c.change_pp, ' pp')}</b>
                                <small>{c.mode === 'q' ? 'QoQ' : 'YoY'}</small>
                              </>
                            ) : (
                              '—'
                            )}
                          </div>
                        </button>
                      </div>
                    )
                  })}
                  {!rows.length && (
                    <div className="deskEmpty">
                      No matching stocks.{' '}
                      <button className="text" onClick={() => tab(1)}>
                        Show all stocks
                      </button>
                    </div>
                  )}
                  <Pagination
                    total={rows.length}
                    page={current}
                    size={size}
                    change={(p) => {
                      go(p)
                      document.querySelector('.scanner')?.scrollIntoView({ block: 'start' })
                    }}
                  />
                  <div className="scanFoot">
                    Trend uses up to ten unadjusted closes. Relative volume uses the preceding{' '}
                    {Math.min(20, data.days.length - 1)} sessions where available. High volume and
                    big moves require ₹1 Cr turnover and 100 trades. Margin Δ uses the latest
                    comparable statement in the local archive.{' '}
                    <a href={day.url} target="_blank" rel="noreferrer">
                      Source CSV <ArrowUpRight />
                    </a>
                  </div>
                </div>
                <div className="sideDesk">
                  {priority && (
                    <div className="pressureBox">
                      <div className="row spread">
                        <span>
                          <Bookmark /> Largest squeeze
                        </span>
                        <small>{priority.periodLabel || 'Sep 2026'} · YoY</small>
                      </div>
                      <h2>{priority.company}</h2>
                      <p>
                        Revenue grew{' '}
                        {priority.growth.toLocaleString('en-IN', {
                          minimumFractionDigits: 1,
                          maximumFractionDigits: 1,
                        })}
                        % while the margin proxy fell {Math.abs(priority.change_pp).toFixed(2)} pp.
                      </p>
                      {priority.growth >= 1000 && (
                        <div className="baseNote">
                          Extreme growth ratio. Check the prior sales figure before comparing.
                        </div>
                      )}
                      <button onClick={() => props.analyze(priority.symbol)}>
                        Inspect costs <ArrowRight />
                      </button>
                    </div>
                  )}
                  <Latest version={version} open={open} />
                </div>
              </div>
              <details className="panel deskFiles">
                <summary>Data coverage and daily sources</summary>
                <p>
                  BSE cash equities in selected series with valid INE identifiers, positive turnover
                  and comparable prior closes. Excludes funds, debt series and invalid rows. Daily
                  closing files update after publication.{' '}
                  {desk?.broker.enabled
                    ? 'Recent eligible trades appear beside closes.'
                    : 'Intraday quotes require a connected private price feed.'}{' '}
                  Latest file check {clock(desk?.lastCheck?.at)}{' '}
                  {desk?.lastCheck?.error
                    ? ' · ' + desk.lastCheck.day + ' · ' + desk.lastCheck.error
                    : ''}
                </p>
                {data.days.map((d) => (
                  <div key={d.day} className="row spread wrap">
                    <a href={d.url} target="_blank" rel="noreferrer">
                      {dayLabel(d.day)} ↗
                    </a>
                    <small>
                      {number(d.count)} rows · {d.skipped} rejected · SHA-256 {d.hash.slice(0, 12)}
                    </small>
                  </div>
                ))}
              </details>
            </>
          )}
        </>
      )}
      {code && (
        <StockDialog
          key={code}
          {...{ code, book, save, version }}
          stock={byCode.get(code)}
          reports={reporters.filter((c) => key(c) === code)}
          market={data}
          follow={() => toggle(code)}
          followed={watched.has(code)}
          ask={(symbol) => {
            open('')
            if (section.startsWith('#desk/')) history.replaceState(null, '', '#desk')
            ask(symbol)
          }}
          close={() => {
            open('')
            if (section.startsWith('#desk/')) location.hash = 'desk'
          }}
          analyze={props.analyze}
        />
      )}
    </div>
  )
}
