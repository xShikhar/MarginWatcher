import { CompanyMark } from './CompanyMark'
import { useState, useId } from 'react'
import { ArrowRight, ArrowUpRight, Star, Download } from 'lucide-react'
import { Modal, State, useData } from './common'
import {
  delta,
  price,
  number,
  volume,
  shade,
  dayLabel,
  writeCSV,
  type Book,
  type Stock,
  type Detail,
  type Price,
  type Market,
} from './desk-data'
import { NewsItem } from './Wire'
import { type Company } from './finance'
type Props = {
  ask: (symbol: string) => void
  code: string
  stock?: Stock
  reports: Company[]
  market?: Market
  version: number
  follow: () => void
  followed: boolean
  close: () => void
  analyze: (s: string) => void
  book: Book
  save: (b: Book) => void
}
export function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return <small>—</small>
  const min = Math.min(...values),
    range = Math.max(...values) - min || 1
  const path = values
    .map(
      (v, i) =>
        (i ? 'L' : 'M') +
        (1 + (i * 84) / (values.length - 1)) +
        ' ' +
        (27 - (22 * (v - min)) / range),
    )
    .join(' ')
  return (
    <svg
      className={'spark ' + shade(values.at(-1)! - values[0])}
      viewBox="0 0 86 32"
      aria-hidden="true"
    >
      <path d={path + 'V31H1Z'} opacity=".09" fill="currentColor" />
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}
type History = (Price & { day: string })[]
function Chart({ history }: { history: History }) {
  const [index, select] = useState(-1),
    id = useId()
  const data = history.slice(-21)
  const latest = data.at(-1)!,
    cur = data[index] || latest
  const min = Math.min(...data.map((x) => x.close)),
    max = Math.max(...data.map((x) => x.close)),
    vol = Math.max(...data.map((x) => x.vol))
  const x = (i: number) => 12 + (616 * i) / Math.max(1, data.length - 1),
    y = (p: Price) => 135 - (115 * (p.close - min)) / (max - min || 1)
  const path = data.map((p, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(p)).join(' ')
  const pos = index >= 0 && index < data.length ? index : data.length - 1
  return (
    <div className="priceChart">
      <div className="row spread wrap">
        <b>
          {price(cur.close)} <span className={shade(cur.move)}>{delta(cur.move)}</span>
        </b>
        <small>
          {dayLabel(cur.day)} · {number(cur.vol)} shares
        </small>
      </div>
      <svg
        viewBox="0 0 640 203"
        role="img"
        aria-label={'Closing prices with daily volumes, ' + data.length + ' observations'}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          select(
            Math.max(
              0,
              Math.min(
                data.length - 1,
                Math.round(
                  ((((e.clientX - rect.left) / rect.width) * 640 - 12) / 616) * (data.length - 1),
                ),
              ),
            ),
          )
        }}
        onPointerLeave={() => select(-1)}
      >
        <defs>
          <linearGradient id={id} x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".22" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
          </linearGradient>
        </defs>
        {[20, 80, 140].map((v) => (
          <path d={'M0 ' + v + 'H640'} stroke="var(--line)" strokeDasharray="4 4" key={v} />
        ))}
        <path d={path + 'L' + x(data.length - 1) + ' 145H12Z'} fill={'url(#' + id + ')'} />
        <path d={path} stroke="currentColor" strokeWidth="3" fill="none" strokeLinejoin="round" />
        {data.map((p, i) => (
          <rect
            key={p.day}
            x={x(i) - 7}
            width="14"
            rx="2"
            height={(42 * p.vol) / vol}
            y={200 - (42 * p.vol) / vol}
            fill={p.move >= 0 ? 'var(--green)' : 'var(--red)'}
            opacity={i === pos ? 1 : 0.37}
          />
        ))}
        <path
          d={'M' + x(pos) + ' 6V200'}
          stroke="currentColor"
          opacity=".4"
          strokeDasharray="4 3"
        />
        <circle
          cx={x(pos)}
          cy={y(cur)}
          r={5}
          stroke="var(--surface)"
          strokeWidth="2"
          fill="currentColor"
        />
      </svg>
      <input
        className="scrubber"
        type="range"
        min={0}
        max={data.length - 1}
        value={pos}
        aria-label="Inspect closing session"
        onChange={(e) => select(+e.target.value)}
      />
      <div className="row spread">
        <small>{dayLabel(data[0].day)}</small>
        <small>Unadjusted closes · BSE volume</small>
        <small>{dayLabel(latest.day)}</small>
      </div>
    </div>
  )
}
export function StockDialog({
  ask,
  code,
  stock: s,
  reports,
  market,
  version,
  follow,
  followed,
  close,
  analyze,
  book,
  save,
}: Props) {
  const q = useData<Detail>(
    'market/' +
      code +
      '?v=' +
      version +
      '&days=' +
      (market?.days.length || 0) +
      '&session=' +
      (market?.days[0]?.day || ''),
  )
  const data = q.data || q.previous
  const h = book[code]
  const [qty, amount] = useState(h ? String(h.qty) : ''),
    [cost, paid] = useState(h ? String(h.cost) : ''),
    [editing, edit] = useState(false)
  const [shock, bump] = useState(5)
  const latest = market?.days[0]
  const history = (data?.prices || []).filter((x) => !s || s.isin === x.isin)
  const info = data?.news.items[0]
  const remove = () => {
    const next = { ...book }
    delete next[code]
    save(next)
    amount('')
    paid('')
    edit(false)
  }
  const eligible = info?.published ? new Date(info.published).getTime() : null
  const subsequent = eligible
    ? history.find((x) => Date.parse(x.day + 'T09:15:00+05:30') > eligible)
    : null
  return (
    <Modal wide title={s?.name || info?.name || 'BSE ' + code} close={close}>
      <div className="stockDialog">
        <div className="row spread wrap">
          <div className="row">
            {s && <CompanyMark symbol={s.symbol} isin={s.isin} />}
            <span className="mcode">
              BSE {code}
              {s ? ' · ' + s.symbol + ' · ' + s.isin : ''}
            </span>
          </div>
          <div className="row wrap">
            {s && (
              <button className="button small" onClick={() => edit(!editing)}>
                {editing ? 'Cancel' : h ? 'Edit holding' : 'Add holding'}
              </button>
            )}
            {s && (
              <a className="button small" href={'#terminal/' + code}>
                Open terminal
              </a>
            )}
            <a className="button small" href={'#history/' + code}>
              Quarter history
            </a>
            <button className="button small" onClick={follow} aria-pressed={followed}>
              <Star />
              {followed ? 'Following' : 'Follow'}
            </button>
          </div>
        </div>
        {editing && s && (
          <form
            className="holdingEdit"
            onSubmit={(e) => {
              e.preventDefault()
              if (Number.isSafeInteger(+qty) && +qty > 0 && +cost > 0) {
                save({ ...book, [code]: { qty: +qty, cost: +cost, isin: s.isin } })
                if (!followed) follow()
                edit(false)
              }
            }}
          >
            <label>
              Shares
              <input
                required
                inputMode="numeric"
                type="number"
                min="1"
                max="1000000000"
                step="1"
                value={qty}
                onChange={(e) => amount(e.target.value)}
              />
            </label>
            <label>
              Average cost in ₹
              <input
                required
                type="number"
                inputMode="decimal"
                min=".0001"
                max="100000000"
                step=".0001"
                value={cost}
                onChange={(e) => paid(e.target.value)}
              />
            </label>
            <button className="button primary">Save on this device</button>
            {h && (
              <button type="button" className="button" onClick={remove}>
                Remove holding
              </button>
            )}
            <small>
              Stored in this browser without encryption. Quantities and costs stay on this device.
            </small>
          </form>
        )}
        {h && !editing && s && s.isin === h.isin && (
          <p className="positionNote">
            {number(h.qty)} shares · {price(h.qty * s.close)} at close ·{' '}
            <span className={shade(s.close - h.cost)}>
              {price((s.close - h.cost) * h.qty)} unrealized
            </span>
          </p>
        )}
        {!data ? (
          <State {...q} />
        ) : (
          <div className="stockGrid">
            <div>
              {s && latest ? (
                <>
                  <div className="row spread wrap">
                    <h3>Price and volume</h3>
                    <a href={latest.url} target="_blank" rel="noreferrer">
                      BSE daily file <ArrowUpRight />
                    </a>
                  </div>
                  {history.length > 0 && <Chart history={history} />}
                  <div className="stockStats">
                    {[
                      ['Last close', price(s.close)],
                      ['Previous', price(s.prev)],
                      ['Day low', price(s.low)],
                      ['Day high', price(s.high)],
                      ['Shares', number(s.vol)],
                      ['Relative volume', volume(s)],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <small>{k}</small>
                        <b>{v}</b>
                      </div>
                    ))}
                  </div>
                  <p>
                    Volume uses {s.observations} prior traded sessions.{' '}
                    {s.median
                      ? 'Median ' + number(s.median) + ' shares.'
                      : 'Five observations required.'}{' '}
                    The session median return was {delta(latest.center)}. {s.symbol} differed by{' '}
                    {delta(s.move - latest.center, ' pp')}.
                  </p>
                  <button
                    className="text"
                    onClick={() =>
                      writeCSV(s.symbol + '-sessions', [
                        [
                          'session',
                          'code',
                          'isin',
                          'open',
                          'high',
                          'low',
                          'close',
                          'previous',
                          'move_pct',
                          'volume',
                          'value_INR',
                          'trades',
                        ],
                        ...history.map((x) => [
                          x.day,
                          x.code,
                          x.isin,
                          x.open,
                          x.high,
                          x.low,
                          x.close,
                          x.prev,
                          x.move,
                          x.vol,
                          x.value,
                          x.trades,
                        ]),
                      ])
                    }
                  >
                    <Download /> Export price history
                  </button>
                </>
              ) : (
                <p>No eligible closing record in the latest file. No price is assumed.</p>
              )}
              <h3>Financial exposure</h3>
              {reports.length ? (
                <>
                  <label className="shockInput">
                    Tracked cost increase <b>{shock}%</b>
                    <input
                      aria-label="Tracked cost increase"
                      type="range"
                      min={0}
                      max={30}
                      value={shock}
                      onChange={(e) => bump(+e.target.value)}
                    />
                  </label>
                  {reports.map((c) => (
                    <div key={c.symbol} className="riskBox">
                      <small>
                        {c.periodLabel || 'Sep 2026'} · {c.basis || 'consolidated'} · {c.line}
                      </small>
                      <p>
                        With prices and volumes fixed, a {shock}% rise in this cost would reduce the
                        profit proxy by <b>{price((c.driver * shock) / 100)} Cr</b> and move margin
                        from {c.margin.toFixed(2)}% to{' '}
                        <b>{(c.margin - (shock * c.driver) / c.sales).toFixed(2)}%</b>.
                      </p>
                      <button className="text" onClick={() => analyze(c.symbol)}>
                        Analyze company <ArrowRight />
                      </button>
                    </div>
                  ))}
                </>
              ) : (
                <p>
                  No supported quarterly report is indexed for this company yet. A matching
                  reconciled result will appear automatically.
                </p>
              )}
            </div>
            <div>
              {s && latest && (
                <div className="volumeReview">
                  <small>SESSION REVIEW · {dayLabel(latest.day)}</small>
                  <h3>
                    {s.relative != null && s.relative >= 2
                      ? Math.abs(s.move) < 1
                        ? 'High volume, small price move'
                        : 'Elevated trading volume'
                      : Math.abs(s.move) >= 3
                        ? 'Large price move'
                        : 'Trading activity'}
                  </h3>
                  <p>
                    {s.relative != null ? volume(s) + ' the recent median volume. ' : ''}The stock
                    closed {delta(s.move)}, {delta(s.move - latest.center, ' pp')} relative to the
                    session median.
                  </p>
                  {s.volumeZ != null && (
                    <details>
                      <summary>Robust volume score · {s.volumeZ.toFixed(2)}</summary>
                      <p>
                        We compare log volume against the median of {s.observations} previous
                        observations, scaling the difference by 0.67449 divided by their median
                        absolute deviation. This describes an unusual session and cannot establish a
                        cause or predict returns.
                      </p>
                    </details>
                  )}
                  <button className="button small" onClick={() => ask('SC:' + s.code)}>
                    Ask AI about {s.symbol} <ArrowRight />
                  </button>
                </div>
              )}
              {reports.length > 0 && (
                <div className="quarterSummary">
                  <h3>Latest financials</h3>
                  {reports.map((c) => (
                    <div key={c.symbol}>
                      <small>
                        {c.periodLabel || 'Sep 2026'} · {c.basis || 'consolidated'}
                      </small>
                      <p>
                        {price(c.sales)} Cr revenue · {c.margin.toFixed(2)}% margin proxy
                        {c.change_pp != null
                          ? ' · ' + delta(c.change_pp, ' pp') + (c.mode === 'q' ? ' QoQ' : ' YoY')
                          : ''}
                      </p>
                      <button className="text" onClick={() => analyze(c.symbol)}>
                        Open financial analysis <ArrowRight />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <h3>Company disclosures</h3>
              {info && eligible && (
                <div className="eventNote">
                  <b>First full session after the latest notice</b>
                  <p>
                    {subsequent &&
                    history.some((x) => Date.parse(x.day + 'T09:15:00+05:30') <= eligible)
                      ? dayLabel(subsequent.day) +
                        ' · ' +
                        delta(subsequent.move) +
                        ' versus the previous close. Timing alone does not establish cause.'
                      : 'No surrounding full sessions captured yet.'}
                  </p>
                </div>
              )}
              {data.news.items.length ? (
                data.news.items.map((b) => <NewsItem b={b} key={b.id} />)
              ) : (
                <p>No announcements captured for BSE {code} in the local archive.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
