import { useState, useEffect, useMemo } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  ChartNoAxesColumn,
  ChevronRight,
  CirclePlay,
  ChevronLeft,
  ArrowUpDown,
  ArrowDown,
  ArrowUp,
  Search,
  Star,
  X,
} from 'lucide-react'
import { Modal, State, useData } from './common'
import { Ribbon } from './Ribbon'
import { clock } from './live'
import { costChange, type Driver } from './costChange'

type Company = {
  code: string
  name: string
  ticker: string
  end: string
  margin: number
  shift: number | null
  growth: number | null
  rank: number | null
  target: string | null
  trend?: (number | null)[]
  sales?: number | null
}
type Quarter = { end: string; margin: number | null }
type Briefing = {
  at?: number
  restoring?: boolean
  companies: Company[]
  lead?: { code: string; quarters: Quarter[]; driver?: Driver }
  focus?: { code: string; quarters: Quarter[]; driver?: Driver }
  health: string | null
}
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})
const when = (end: string) => dateFormat.format(new Date(end))
const compact = (end: string) => when(end).replace(' 20', ' ’')
const decimal = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})
const format = (n: number) => decimal.format(Number(n.toFixed(1)))
const percent = (n: number) => format(n) + '%'
const label = (r: Company) => r.name.replace(/\s+(ltd\.?|limited)$/i, '') || r.ticker
const path = (r: Company) => '#history/' + r.code

// Break the line at every missing quarter. Only endpoints represent observations.
function segments(values: (number | null)[], width: number, height: number) {
  const finite = values.filter((x): x is number => x != null)
  const hi = Math.max(...finite),
    lo = Math.min(...finite)
  const dots = values.map((v, i) =>
    v == null
      ? null
      : {
          x: (width * i) / (values.length - 1),
          y: hi === lo ? height / 2 : (height * (hi - v)) / (hi - lo),
        },
  )
  type Point = { x: number; y: number }
  const runs: Point[][] = []
  dots.forEach((p, k) => {
    if (p) {
      if (!dots[k - 1]) runs.push([])
      runs.at(-1)!.push(p)
    }
  })
  return {
    dots,
    runs: runs.map((group) => ({
      d: group.map(({ x, y }, i) => (i ? 'L' + x + ',' + y : 'M' + x + ',' + y)).join(' '),
      start: group[0].x,
      finish: group.at(-1)!.x,
    })),
  }
}

function Spark({ r }: { r: Company }) {
  if (!r.trend) return <span className="microTrend">—</span>
  const { runs, dots } = segments(r.trend, 86, 22)
  return (
    <span
      className={'microTrend ' + (r.shift == null ? '' : r.shift < 0 ? 'negative' : 'positive')}
    >
      <svg
        viewBox="-3 -3 92 28"
        aria-label={
          'Quarterly margins from oldest to newest, ' +
          r.trend.map((v) => (v == null ? 'missing' : percent(v))).join(', ')
        }
        role="img"
      >
        {runs.map((line) => (
          <path
            key={line.start}
            d={line.d}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
        {dots.map(
          (p, i) =>
            p && <circle key={i} cx={p.x} cy={p.y} r={i === 4 ? 2.6 : 1.3} fill="currentColor" />,
        )}
      </svg>
    </span>
  )
}
function MarginChart({
  company,
  quarters,
  driver,
}: {
  company: Company
  quarters: Quarter[]
  driver?: Driver
}) {
  const [index, set] = useState(4)
  const { runs, dots } = segments(
    quarters.map((q) => q.margin),
    400,
    86,
  )
  const selected = quarters[index]
  return (
    <a
      className="marginExample"
      href={path(company)}
      onBlur={() => set(4)}
      onPointerLeave={() => set(4)}
      onKeyDown={(e) => {
        if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
          e.preventDefault()
          set((i) =>
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? 4
                : Math.min(4, Math.max(0, i + (e.key === 'ArrowLeft' ? -1 : 1))),
          )
        }
      }}
      aria-description="Use the left and right arrow keys to explore reported quarters, or press Enter to open the company."
    >
      <div className="featureName">
        <strong title={company.name}>{label(company)}</strong>
        <ArrowUpRight size={19} />
      </div>
      <div className="chartReading" aria-live="polite">
        <b key={index}>{selected.margin == null ? 'N/A' : percent(selected.margin)}</b>
        <span>
          Operating margin <span>· {compact(selected.end)}</span>
        </span>
      </div>
      <div
        className="horizon"
        role="img"
        aria-label={quarters
          .map((q) => when(q.end) + ' ' + (q.margin == null ? 'missing' : percent(q.margin)))
          .join(', ')}
      >
        <svg viewBox="0 -10 400 111" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="water" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#76dfff" stopOpacity=".37" />
              <stop offset="1" stopColor="#3174ff" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="trace">
              <stop stopColor="#9ccaff" />
              <stop offset="1" stopColor="#6be3ff" />
            </linearGradient>
          </defs>
          {[0, 28.67, 57.33, 86].map((y) => (
            <path key={y} d={'M0 ' + y + 'H400'} stroke="#dae5ff35" strokeDasharray="3 4" />
          ))}
          {runs.map(({ d, start, finish }) => (
            <g key={start}>
              <path className="horizonFill" d={d + 'V101H' + start + 'Z'} fill="url(#water)" />
              <path
                d={d}
                fill="none"
                className="trace"
                pathLength="1"
                stroke="url(#trace)"
                strokeWidth="3"
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </g>
          ))}
        </svg>
        {quarters.map(({ margin: v, end }, i) => {
          const p = dots[i]
          return (
            <div
              key={end}
              className={'reading' + (i === index ? ' readingNow' : '')}
              style={{ left: i * 25 + '%' }}
              onPointerEnter={(e) => {
                if (e.pointerType !== 'touch') set(i)
              }}
            >
              {p && (
                <i style={{ top: ((p.y + 10) / 111) * 100 + '%' }}>
                  <b>{v != null && percent(v)}</b>
                </i>
              )}
              <span>{compact(end)}</span>
            </div>
          )
        })}
      </div>
      <p className="driverText">
        <ChartNoAxesColumn size={18} />
        {driver
          ? costChange(driver)
          : company.shift != null
            ? 'Operating margin ' +
              (company.shift < 0 ? 'fell by ' : company.shift > 0 ? 'rose by ' : 'changed by ') +
              format(Math.abs(company.shift)) +
              ' points from a year earlier. Compare the reported costs.'
            : 'Compare reported costs and sales in the original filings.'}
      </p>
    </a>
  )
}
function Guide({ close }: { close: () => void }) {
  return (
    <Modal title="How MarginWatch works" close={close}>
      <div className="quickGuide">
        <h3>1. Pick a company</h3>
        <p>
          Start at the top of the list or search by name. We use quarterly filings to rank Indian
          companies by the risk of a drop in operating margin. The highest estimated risk comes
          first.
        </p>
        <h3>2. Check the numbers</h3>
        <p>
          Operating margin shows how much operating profit a company makes on every ₹100 of sales.
          We look for a drop of at least 2 percentage points from the same quarter last year. For
          example, a fall from 12% to 10% means ₹2 less operating profit per ₹100 of sales.
        </p>
        <p>
          Open a company to check reported costs and source filings. The model estimates risk. It
          can be wrong, and it does not predict stock prices.
        </p>
        <h3>3. Follow the next result</h3>
        <p>
          Star a company to find it under Following. Save monitoring in <a href="#alerts">Alerts</a>{' '}
          for updates. Use <a href="#history/monitor">Results monitor</a> to compare the next filing
          with the forecast.
        </p>
        <div className="row spread wrap">
          <a href="#history/test">Check past performance</a>
          <button className="button primary" onClick={close}>
            Got it
          </button>
        </div>
      </div>
    </Modal>
  )
}
function Change({ n, unit }: { n: number | null; unit: string }) {
  if (n === null) return <span aria-label="No comparison available">—</span>
  const rounded = Number(n.toFixed(1))
  return (
    <span className={'marginMove ' + (rounded < 0 ? 'negative' : rounded > 0 ? 'positive' : '')}>
      {rounded < 0 ? <ArrowDownRight /> : rounded > 0 ? <ArrowUpRight /> : null}
      {(rounded > 0 ? '+' : '') + format(n) + unit}
    </span>
  )
}
function Entry({
  item: r,
  watched,
  toggle,
}: {
  item: Company
  watched: boolean
  toggle: () => void
}) {
  return (
    <div className="briefRow">
      <a className="briefCols" href={path(r)}>
        <span className="briefRank">{r.rank == null ? '—' : r.rank}</span>
        <span className="briefName">
          <span className={'issuerStamp tint' + (Number(r.code) % 5)} aria-hidden="true">
            {r.ticker.slice(0, 2)}
          </span>
          <b title={r.name}>{label(r)}</b>
          <small>
            {r.ticker} · {when(r.end)}
            {r.rank == null ? ' · Unranked' : ''}
          </small>
        </span>
        <Spark r={r} />
        <span className="briefSales">
          <Change n={r.growth} unit="%" />
        </span>
        <span className="briefMargin">{percent(r.margin)}</span>
        <span>
          <Change n={r.shift} unit=" pts" />
        </span>
        <ChevronRight />
      </a>
      <button
        className="icon"
        aria-pressed={watched}
        aria-label={(watched ? 'Unfollow ' : 'Follow ') + r.ticker}
        title={watched ? 'Unfollow' : 'Follow company'}
        onClick={toggle}
      >
        <Star />
      </button>
    </div>
  )
}

// Share the current archive between Home and search. The first stream event
// often arrives during the request. Compare its revision with the response
// before starting a second download.
export function useBriefing(active: boolean, version: number) {
  const [requested, refresh] = useState<number>()
  const request = useData<Briefing>(
    requested === undefined ? null : 'briefing?v=' + requested,
    true,
  )
  const data = request.data ?? request.previous
  useEffect(() => {
    if (!active && !data?.restoring) return
    if (requested === undefined) refresh(version)
    else if (
      requested !== version &&
      version &&
      (request.error ||
        (request.data && (request.data.restoring || version > (request.data.at ?? 0))))
    )
      refresh(version)
  }, [active, version, requested, request.data, request.error, data?.restoring])
  return { data, error: request.error, retry: request.retry }
}

export type BriefingRequest = ReturnType<typeof useBriefing>

export default function Home({
  request,
  watched,
  toggle,
}: {
  request: BriefingRequest
  watched: Set<string>
  toggle: (code: string) => void
}) {
  const [guide, explain] = useState(false)
  const [restore] = useState(() => window.history.state?.briefing)
  const [selectedCode, selectCode] = useState<string>(restore?.selectedCode || '')
  const [sort, sortBy] = useState<{
    field: 'rank' | 'margin' | 'growth' | 'shift'
    ascending: boolean
  }>(restore?.sort || { field: 'rank', ascending: true })
  const [query, search] = useState<string>(restore?.query || '')
  const [following, filter] = useState<boolean>(restore?.following || false)
  const [wide, expand] = useState<boolean>(restore?.wide || false)
  const [limit, show] = useState<number>(restore?.limit || 5)
  const data = request.data
  const all = data?.companies || []
  const term = query.trim().toLowerCase()
  const ranked = useMemo(() => all.filter((c) => c.rank != null), [all])
  const focused = Boolean(data?.focus) && !wide
  const lead = focused ? data?.focus : data?.lead
  const top = lead && ranked.find((c) => c.code === lead.code)
  const group = useMemo(
    () =>
      focused
        ? ranked.filter((c) => (c.sales ?? 0) >= 500 && c.trend?.every(Number.isFinite))
        : ranked,
    [focused, ranked],
  )
  const picks = useMemo(
    () =>
      top
        ? [
            top,
            ...group
              .filter((c) => c.code !== top.code && c.end === top.end && c.trend?.length === 5)
              .sort((a, b) => a.rank! - b.rank!)
              .slice(0, 4),
          ]
        : [],
    [top, group],
  )
  const active = Math.max(
    0,
    picks.findIndex((c) => c.code === selectedCode),
  )
  const first = picks[active]
  const step = (delta: number) =>
    selectCode(picks[(active + delta + picks.length) % picks.length].code)
  const rows = useMemo(
    () =>
      (term || following || !ranked.length ? all : group)
        .filter(
          (c) =>
            (!following || watched.has(c.code)) &&
            (!term || [c.name, c.code, c.ticker].join(' ').toLowerCase().includes(term)),
        )
        .sort((a, b) => {
          const x = a[sort.field],
            y = b[sort.field]
          if (x == null || y == null)
            return Number(x == null) - Number(y == null) || a.ticker.localeCompare(b.ticker)
          return (sort.ascending ? x - y : y - x) || a.ticker.localeCompare(b.ticker)
        }),
    [term, following, ranked, all, group, watched, sort],
  )
  function order(field: typeof sort.field, title: string, cls = '') {
    const chosen = field === sort.field
    const Icon = chosen ? (sort.ascending ? ArrowUp : ArrowDown) : ArrowUpDown
    return (
      <span className={cls}>
        <button
          className="sortKey"
          aria-pressed={chosen}
          aria-label={
            title +
            (chosen ? (sort.ascending ? ', ascending' : ', descending') : '') +
            '. Sort by ' +
            title
          }
          onClick={() => {
            sortBy({
              field,
              ascending: chosen ? !sort.ascending : field === 'rank' || field === 'shift',
            })
            show(5)
          }}
        >
          {title}
          <Icon size={13} />
        </button>
      </span>
    )
  }
  const count = ranked.length.toLocaleString('en-IN')
  const loaded = Boolean(data)
  useEffect(() => {
    if (!loaded || !restore) return
    const id = requestAnimationFrame(() => window.scrollTo(0, restore.scroll))
    return () => cancelAnimationFrame(id)
  }, [restore, loaded])
  const remember = () =>
    window.history.replaceState(
      {
        ...window.history.state,
        briefing: { query, following, wide, limit, selectedCode, sort, scroll: window.scrollY },
      },
      '',
    )
  return (
    <>
      <section
        className="homeIntro"
        onClickCapture={(e) => {
          if ((e.target as Element).closest('a')) remember()
        }}
      >
        <Ribbon />
        <div className="briefCopy">
          <div className="briefPeriod" role="status">
            <i />
            {data?.restoring
              ? 'Saved rankings · ' + clock(data.at)
              : 'Indian equities · ' +
                (first?.target ? when(first.target) + ' earnings' : 'Quarterly earnings')}
          </div>
          <h1>
            Spot margin risk{' '}
            <em>
              before earnings<span>.</span>
            </em>
          </h1>
          <p>
            See which companies could earn less operating profit per ₹100 of sales. Check the costs
            behind each warning.
          </p>
          <div className="briefActions">
            {first ? (
              <a className="button primary" href={path(first)}>
                Review {first.ticker} <ArrowRight />
              </a>
            ) : (
              <a className="button primary" href="#history">
                Explore earnings <ArrowRight />
              </a>
            )}
            <button onClick={() => explain(true)}>
              <CirclePlay size={19} />
              How it works
            </button>
          </div>
        </div>
        {first && lead ? (
          <div className="feature" role="group" aria-label="Companies to review">
            <div className="featureHead">
              <span className="chartKicker">
                <ChartNoAxesColumn size={16} />
                Company spotlight
              </span>
              {picks.length > 1 && (
                <div className="browse">
                  <span>
                    {active + 1} / {picks.length}
                  </span>
                  <button aria-label="Previous company" onClick={() => step(-1)}>
                    <ChevronLeft size={15} />
                  </button>
                  <button aria-label="Next company" onClick={() => step(1)}>
                    <ChevronRight size={15} />
                  </button>
                </div>
              )}
            </div>
            <MarginChart
              key={first.code}
              company={first}
              quarters={
                active
                  ? lead.quarters.map((q, i) => ({ end: q.end, margin: first.trend![i] }))
                  : lead.quarters
              }
              driver={active ? undefined : lead.driver}
            />
          </div>
        ) : (
          <div className="marginExample briefIdle">
            <strong>What counts as a drop?</strong>
            <p>
              We look for a fall of at least 2 percentage points from the same quarter last year.
              For example, a margin of 12% falling to 10%.
            </p>
          </div>
        )}
      </section>
      <section
        className="briefList panel"
        aria-label="Company rankings"
        onClickCapture={(e) => {
          if ((e.target as Element).closest('a[href]')) remember()
        }}
      >
        <div className="briefTop">
          <div>
            <h2>
              {following
                ? 'Following'
                : term
                  ? 'Search results'
                  : first
                    ? 'Companies to review'
                    : 'Company filings'}
            </h2>
            <p aria-live="polite">
              {following || term
                ? rows.length + (rows.length === 1 ? ' matching company' : ' matching companies')
                : first
                  ? focused
                    ? group.length +
                      ' of ' +
                      count +
                      ' ranked · Five complete quarters and ₹500 cr+ in quarterly sales.'
                    : count + ' companies ranked by risk. Open one to see why.'
                  : 'Browse available quarterly results.'}
            </p>
          </div>
          <div className="briefFilters">
            {data?.focus && !term && !following && (
              <div className="universe" role="group" aria-label="Company universe">
                <button
                  aria-pressed={focused}
                  onClick={() => {
                    expand(false)
                    show(5)
                  }}
                >
                  ₹500 cr+
                </button>
                <button
                  aria-pressed={!focused}
                  onClick={() => {
                    expand(true)
                    show(5)
                  }}
                >
                  All ranks
                </button>
              </div>
            )}
            <label className="briefSearch">
              <Search size={17} />
              <input
                type="search"
                aria-label="Search earnings by company, ticker or code"
                value={query}
                placeholder="Company or ticker"
                onChange={(e) => {
                  search(e.target.value)
                  show(5)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && term && rows.length === 1) {
                    remember()
                    location.hash = path(rows[0])
                  }
                }}
              />
            </label>
            <button
              className="button"
              aria-pressed={following}
              onClick={() => {
                filter(!following)
                show(5)
              }}
            >
              <Star />
              Following
            </button>
          </div>
        </div>
        {data?.restoring && (
          <p role="status" className="briefWarning">
            {request.error || data.health ? 'Updates delayed.' : 'Refreshing the archive.'} Showing
            saved rankings from {clock(data.at)}.
            {request.error && (
              <button className="text" onClick={request.retry}>
                Retry
              </button>
            )}
          </p>
        )}
        {!data?.restoring && !!((request.error && data) || data?.health) && (
          <p role="status" className="briefWarning">
            Updates delayed. Showing the last available rankings.{' '}
            <a href="#history">Check collection status</a>
          </p>
        )}
        {!data ? (
          <State {...request} />
        ) : !all.length ? (
          <div className="briefBlank">
            Waiting for validated quarterly filings. Rankings will appear here automatically.{' '}
            <a href="#analysis/APOLLOTYRE">Explore a reported quarter for Apollo Tyres</a> ·{' '}
            <a href="#results">Browse recent results</a>
          </div>
        ) : !rows.length ? (
          <div className="briefBlank">
            {term
              ? 'No matching companies in this list.'
              : 'No followed companies with quarterly filings yet. Star a company to keep it here.'}
            <button
              className="text"
              onClick={() => {
                search('')
                filter(false)
                show(5)
              }}
            >
              <X size={15} />
              Clear filters
            </button>
          </div>
        ) : (
          <>
            <div className="briefCols briefLabels">
              {order('rank', 'Rank')}
              <span>Company</span>
              <span className="microTrend" title="Last five reported quarterly margins">
                Margin trend
              </span>
              {order('growth', 'Sales growth', 'briefSales')}
              {order('margin', 'Operating margin', 'briefMargin')}
              {order('shift', 'Margin change', 'sortChange')}
            </div>
            {rows.slice(0, limit).map((r) => (
              <Entry
                key={r.code}
                item={r}
                watched={watched.has(r.code)}
                toggle={() => toggle(r.code)}
              />
            ))}
            <div className="briefEnd">
              {rows.length > limit ? (
                <button className="text" onClick={() => show(limit + 10)}>
                  Show {Math.min(rows.length - limit, 10)} more
                </button>
              ) : (
                <span>End of list</span>
              )}
              <a href="#history/review">
                Full review queue <ArrowRight size={15} />
              </a>
            </div>
          </>
        )}
      </section>
      <div className="briefFoot">
        <span>
          Rank is across all open forecasts. Changes are year over year in percentage points (pts)
          for margins. Low sales can produce extreme ratios.
        </span>
        <a href="#history">
          {data?.at ? 'NSE filings · ' + clock(data.at).split(',')[0] : 'NSE filings'}{' '}
          <ChevronRight size={14} />
        </a>
      </div>
      {guide && <Guide close={() => explain(false)} />}
    </>
  )
}
