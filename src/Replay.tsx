import { useState, useEffect, useRef } from 'react'
import {
  Eye,
  EyeOff,
  Download,
  Search,
  History,
  ArrowUpRight,
  CalendarDays,
  TriangleAlert,
} from 'lucide-react'
import { methods, pct, pp, fmt, tone, type Stats, type Snapshot } from './finance'
import { State, Comparison, Modal, Moving, Pagination, Select, useData, Segments } from './common'
type Row = {
  cik: number
  ticker1: string
  name1: string
  file1: string
  file4: string
  m1: number
  m4: number
  m5: number
  adsh1: string
  adsh4: string
  rank: number
  chosen: boolean
  file: string
  m: number
  drop: number
  adsh: string
  sales: number
  bill: number | null
  sales4: number
  bill4: number
}
type Budget = { b: number; stats: Stats[] }
type Results = {
  items: Row[]
  total: number
  page: number
  size: number
  reviews: number
  summary?: Stats
  all?: Stats[]
  wins?: number
  curve?: Budget[]
}
function Tradeoff({
  curve,
  budget,
  update,
  metric,
  choose,
}: {
  curve: Budget[]
  budget: number
  update: (v: number) => void
  metric: number
  choose: (i: number) => void
}) {
  const val = (s: Stats) => (100 * s.hits) / (metric ? s.drops : s.reviews)
  const low = metric ? 0 : 40,
    high = metric ? 90 : 85
  const pos = (b: number) => (100 * (b - 5)) / 45
  const y = (s: Stats) => (100 * (high - val(s))) / (high - low)
  const colors = ['var(--violet)', 'var(--orange)', 'var(--green)']
  return (
    <div className="tradeoff">
      <div className="row spread">
        <h3>What if you reviewed more companies?</h3>
        <Segments label="Metric" items={['Precision', 'Recall']} index={metric} onChange={choose} />
      </div>
      <p>
        Across eight quarters,{' '}
        {metric
          ? 'what share of actual drops did the shortlist catch?'
          : 'what share of alerts proved correct?'}{' '}
        Select a budget on the chart to update the review list.
      </p>
      <div className="plot">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} style={{ top: (i / 3) * 100 + '%' }} className="gridline">
            <span>{high - (i * (high - low)) / 3}%</span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {methods.map((_, i) => (
            <polyline
              key={i}
              fill="none"
              stroke={colors[i]}
              points={curve.map(({ b, stats }) => pos(b) + ',' + y(stats[i])).join(' ')}
              vectorEffect="non-scaling-stroke"
              strokeWidth="2.25"
              strokeLinejoin="round"
            />
          ))}
        </svg>
        {curve.map(({ b, stats }) => (
          <button
            key={b}
            aria-label={'Set review budget to ' + b + ' percent'}
            aria-pressed={b === budget}
            onClick={() => update(b)}
            style={{ left: pos(b) + '%' }}
          >
            <span>{b}%</span>
            {stats.map((s, i) => (
              <i key={i} style={{ top: y(s) + '%', background: colors[i] }} />
            ))}
          </button>
        ))}
      </div>
      <div className="row legend">
        {methods.map((name, i) => (
          <span key={name}>
            <b style={{ background: colors[i] }} />
            {name} <strong>{pct(val(curve.find((v) => v.b === budget)!.stats[i]), 1)}</strong>
          </span>
        ))}
      </div>
    </div>
  )
}
const rules = [
  'Assume the latest filed margin repeats and rank the steepest declines versus the same quarter last year first.',
  'Assume the latest year-over-year change repeats and prioritize the largest falls.',
  'Rank predicted risks from 12 historical margin and revenue features. Scores are computed offline.',
]
function Filing({ r, k }: { r: Row; k: '' | '1' | '4' }) {
  const id = r[('adsh' + k) as 'adsh']
  return (
    <a
      className="file"
      target="_blank"
      rel="noreferrer"
      href={
        'https://www.sec.gov/Archives/edgar/data/' +
        r.cik +
        '/' +
        id.replaceAll('-', '') +
        '/' +
        id +
        '-index.htm'
      }
    >
      {r[('file' + k) as 'file']} <ArrowUpRight />
    </a>
  )
}
function Inspect({ r, end, close }: { r: Row; end: string; close: () => void }) {
  const old = (100 * r.bill4) / r.sales4,
    now = (100 * r.bill!) / r.sales
  return (
    <Modal title={r.name1} close={close}>
      <p>
        Quarter ending {end}. Operating margin moved <b>{pp(r.m - r.m4)}</b> year over year.
      </p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>USD millions</th>
              <th>Year ago</th>
              <th>Reported</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Revenue</td>
              <td>{fmt(r.sales4)}</td>
              <td>{fmt(r.sales)}</td>
            </tr>
            <tr>
              <td>Cost of revenue</td>
              <td>{fmt(r.bill4)}</td>
              <td>{fmt(r.bill!)}</td>
            </tr>
            <tr>
              <td>Filing</td>
              <td>
                <Filing r={r} k="4" />
              </td>
              <td>
                <Filing r={r} k="" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Cost of revenue moved from {pct(old)} to {pct(now)} of sales, contributing {pp(old - now)} to the
        margin change. Other operating items contributed {pp(r.m - r.m4 - old + now)}.
      </p>
      <p>
        At unchanged volumes, a 5% increase on this bill adds {fmt(r.bill! * 0.05)} million dollars or{' '}
        {fmt(0.05 * now)} points of margin pressure.
      </p>
      {r.cik === 1334036 && end === '2025-09-30' && (
        <p className="note">
          June included $737 million in impairments. Repeating that loss would have overstated the
          decline even though this alert was right.{' '}
          <a
            href="https://investors.crocs.com/news-and-events/press-releases/press-release-details/2025/Crocs-Inc--Reports-Solid-Second-Quarter-2025-Results-Led-By-Both-Brands/default.aspx"
            target="_blank"
            rel="noreferrer"
          >
            Crocs Q2 release ↗
          </a>
        </p>
      )}
      <small>
        Both quarters passed a check against gross profit within 0.01% of sales. Review the source
        statements for unusual items.
      </small>
    </Modal>
  )
}
export default function Replay({ snapshot }: { snapshot: Snapshot }) {
  const [q, set] = useState({
    period: snapshot.periods[0].end,
    method: 0,
    budget: 20,
    filter: 'queue',
    page: 1,
    reveal: false,
    search: '',
  })
  const [query, search] = useState(''),
    [inspect, drill] = useState<Row>()
  const table = useRef<HTMLElement>(null)
  const [metric, choose] = useState(0)
  const patch = (changes: Partial<typeof q>) => set((s) => ({ ...s, page: 1, ...changes }))
  useEffect(() => {
    if (q.search === query) return
    const t = setTimeout(() => patch({ search: query }), 220)
    return () => clearTimeout(t)
  }, [query, q.search])
  const params = new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)])).toString()
  const state = useData<Results>('replay?' + params)
  const data = state.data
  const summaryData = q.reveal ? (data ?? state.previous) : undefined
  const stats = summaryData?.summary
  const meta = snapshot.periods.find((p) => p.end === q.period)!
  const show = q.reveal && !!stats
  const winner = summaryData?.all ? summaryData.all[2].hits - summaryData.all[0].hits : 0
  return (
    <div className="report">
      <div className="eyebrow">
        <History /> US earnings · Historical replay
      </div>
      <h1>Earnings replay</h1>
      <p>
        Which companies would you review 30 days before quarter-end? Find operating margin declines of 2
        percentage points or more year over year.
      </p>
      <section className="panel controls">
        <div className="row">
          <label>
            Quarter ending
            <Select
              label="Quarter ending"
              value={q.period}
              icon={<CalendarDays />}
              onChange={(v) => {
                search('')
                patch({ period: v, reveal: false, filter: 'queue', search: '' })
              }}
            >
              {snapshot.periods.map((p) => (
                <option key={p.end}>{p.end}</option>
              ))}
            </Select>
          </label>
          <label>
            Ranking method
            <Select label="Ranking method" value={q.method} onChange={(v) => patch({ method: +v })}>
              {methods.map((s, i) => (
                <option key={i} value={i}>
                  {s}
                </option>
              ))}
            </Select>
          </label>
          <label>
            Review budget
            <Select label="Review budget" value={q.budget} onChange={(v) => patch({ budget: +v })}>
              {snapshot.budgets.map((v) => (
                <option key={v} value={v}>
                  {v}% of companies
                </option>
              ))}
            </Select>
          </label>
          <button
            className="button primary"
            onClick={() => patch({ reveal: !q.reveal, filter: 'queue' })}
          >
            {q.reveal ? (
              <>
                <EyeOff />
                Hide results
              </>
            ) : (
              <>
                <Eye />
                Reveal results
              </>
            )}
          </button>
        </div>
        <p className="note">
          {rules[q.method]} The shortlist covers{' '}
          <b>
            {Math.ceil((meta.total * q.budget) / 100)} of {fmt(meta.total, 0)}
          </b>{' '}
          companies using filings available by {meta.cut}.
        </p>
      </section>
      {stats && summaryData?.all && (
        <Moving>
          <section className="panel evaluation" aria-busy={!data}>
            <div className="row spread">
              <h2>Results · {meta.end}</h2>
              <small>
                {pct((100 * stats.drops) / stats.n, 1)} of eligible companies had a qualifying drop.
              </small>
            </div>
            <div className="kpis">
              {[
                [
                  'Precision',
                  pct((stats.hits / stats.reviews) * 100, 1),
                  stats.hits + ' correct alerts',
                ],
                ['Recall', pct((stats.hits / stats.drops) * 100, 1), stats.drops + ' total declines'],
                ['False alerts', stats.reviews - stats.hits, 'Reviewed without a drop'],
                ['Missed drops', stats.drops - stats.hits, 'Outside the budget'],
              ].map(([label, n, sub]) => (
                <div className="kpi" key={label}>
                  <span>{label}</span>
                  <strong>{n}</strong>
                  <small>{sub}</small>
                </div>
              ))}
            </div>
            {summaryData.curve && (
              <Tradeoff
                metric={metric}
                choose={choose}
                curve={summaryData.curve}
                budget={q.budget}
                update={(budget) => patch({ budget })}
              />
            )}
            <h3>All eight quarters · {q.budget}% budget</h3>
            <Comparison rows={summaryData.all} />
            <p className="note">
              The model found {Math.abs(winner)} {winner < 0 ? 'fewer' : 'more'} declines than the
              last-margin rule. It led in {summaryData.wins} of 8 quarters.{' '}
              {q.budget === 20
                ? 'Try a 5% budget to see the trade-off.'
                : 'The main test used 20%. Other budgets are exploratory.'}
            </p>
          </section>
        </Moving>
      )}
      <section ref={table} className="panel list">
        <div className="row spread">
          <h2>Review list</h2>
          <div className="row filter">
            <Select label="Result filter" value={q.filter} onChange={(v) => patch({ filter: v })}>
              <option value="queue">Shortlisted</option>
              <option value="all">All eligible</option>
              {q.reveal && (
                <>
                  <option value="miss">Missed drops</option>
                  <option value="false">False alerts</option>
                  <option value="pairs">With cost details</option>
                </>
              )}
            </Select>
            <label className="searchline">
              <Search />
              <input
                type="search"
                maxLength={80}
                aria-label="Filter companies"
                placeholder="Company or ticker"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <a
              className="button"
              aria-disabled={!data?.total || query !== q.search}
              href={data?.total && query === q.search ? '/api/v1/replay.csv?' + params : undefined}
              download
            >
              <Download /> Export list
            </a>
          </div>
        </div>
        <p>
          <TriangleAlert size={14} /> Prior year-over-year changes of 15 pp or more warrant a check for
          unusual items. Dates link to SEC filings.
        </p>
        {!data ? (
          <State {...state} />
        ) : (
          <>
            <div className="scroll">
              <table className="replayTable">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Company</th>
                    <th>Latest margin</th>
                    <th>Year-ago margin</th>
                    {q.method === 1 && <th>Latest YoY</th>}
                    {show && (
                      <>
                        <th>Actual margin</th>
                        <th>YoY change</th>
                      </>
                    )}
                    <th>{show ? 'Outcome' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((r) => (
                    <tr key={r.cik}>
                      <td>{r.rank}</td>
                      <td>
                        <b>{r.ticker1 || r.cik}</b>
                        <small>{r.name1}</small>
                        {Math.abs(r.m1 - r.m5) >= 15 && (
                          <small className="negative">Check unusual items · {pp(r.m1 - r.m5)}</small>
                        )}
                        {show && r.bill != null && (
                          <button className="text" onClick={() => drill(r)}>
                            Inspect costs <ArrowUpRight />
                          </button>
                        )}
                      </td>
                      <td>
                        {pct(r.m1)}
                        <Filing r={r} k="1" />
                      </td>
                      <td>
                        {pct(r.m4)}
                        <Filing r={r} k="4" />
                      </td>
                      {q.method === 1 && <td>{pp(r.m1 - r.m5)}</td>}
                      {show && (
                        <>
                          <td>
                            {pct(r.m)}
                            <Filing r={r} k="" />
                          </td>
                          <td className={tone(r.m - r.m4)}>{pp(r.m - r.m4)}</td>
                        </>
                      )}
                      <td>
                        {show ? (
                          r.chosen ? (
                            r.drop ? (
                              <b className="positive">Caught</b>
                            ) : (
                              'False alert'
                            )
                          ) : r.drop ? (
                            <b className="negative">Missed</b>
                          ) : (
                            'No alert'
                          )
                        ) : r.chosen ? (
                          'Review'
                        ) : (
                          'Outside budget'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              {...data}
              change={(page) => {
                patch({ page })
                table.current?.scrollIntoView()
              }}
            />
          </>
        )}
      </section>
      <small>
        Calendar Q2 and Q3, 2022–25. This replay includes only cases with a usable later filing. The
        model was evaluated on US data. See Research for the missing-outcome test and the distinction
        from Indian company examples.
      </small>
      {inspect && <Inspect r={inspect} end={q.period} close={() => drill(undefined)} />}
    </div>
  )
}
