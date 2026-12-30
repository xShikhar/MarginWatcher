import { useState } from 'react'
import { Signals } from './Signals'
import { Monitor, PlanCard, BridgeCard, EvidenceCard, type Bridge } from './ResultsMonitor'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Download,
  Search,
  Star,
  ChartNoAxesCombined,
  Table2,
  Building2,
  Files,
  Radar,
  ListChecks,
  RefreshCw,
} from 'lucide-react'
import { motion, MotionConfig, useReducedMotion } from 'motion/react'
import { costChange } from './costChange'
import { State, Pagination, useData } from './common'
import { clock } from './live'
import { writeCSV } from './desk-data'
type Score = {
  source: string
  originSales: number
  originMargin: number
  adjustment: { seasonal: number; correction: number; sigma: number }
  ranks: Record<string, number>
  eligible: number
  legacyRisk: number
  end: string
  target: string
  threshold: number
  reference: string
  cutoff: number
  risk: number
  base: number
  training: number
  known: boolean
  selected: boolean
  flatPick: boolean
  repeatPick: boolean
  effects: { name: string; effect: number }[]
}
type Trial = {
  target: string
  risk: number
  observed: boolean | null
  drop: number | null
  model: boolean
}
type Firm = {
  name: string
  ticker: string
  code: string
  end: string
  margin: number
  growth: number | null
  shift: number | null
  quarters: number
  sales: number
  score: Score | null
}
type Row = {
  id: string
  link: string
  hash: string
  end: string
  published: string
  revised: number
  sales: number
  profit: number
  margin: number
  original: boolean
}
type Compare = { hits: number; reviewed: number; selected: number }
type WindowResult = {
  summary: Record<string, Compare>
  n: number
  events: number
  quarters: number
  paired: Record<string, { wins: number; ties: number; losses: number; interval: number[] | null }>
}
type Budget = {
  all: WindowResult
  recent: WindowResult
  folds: { target: string; metrics: Record<string, Compare> }[]
}
type Fold = {
  end: string
  target: string
  cutoff: number
  training: number
  eligible: number
  n: number
  events: number
  budget: number
  hits: number
  reviewed: number
}
type Test = {
  forward: {
    at: number
    target: string
    eligible: number
    known: number
    hits: number
    reviewed: number
    events: number
    budget: number
  }[]
  study: Record<number, Budget>
  trial: Record<number, Budget>
  legacyBrier: number | null
  n: number
  events: number
  summary: Record<string, Compare>
  folds: Fold[]
  brier: number | null
  baseBrier: number | null
  bands: { from: number; n: number; hits: number; total: number }[]
}
type Index = {
  counts: {
    reports: number
    issuers: number
    earliest: string
    latest: string
    review: number
    indexed: number
    pending: number
    checked: number
    at: number
  }
  evaluation: Test
  summary: Firm[]
  health: string | null
}
type Props = {
  feedVersion: number
  section: string
  version: number
  watch: (code: string) => void
  watched: Set<string>
  select: (id: string) => void
  ask: (symbol: string) => void
}
const fmt = (v: number, d = 0) =>
  v.toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d })
const pct = (v: number | null) => (v == null ? '—' : fmt(v, 1) + '%')
const rate = (v: number, n: number) => (n ? pct((100 * v) / n) : '—')
const when = (end: string) =>
  new Date(end).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const change = (v: number | null) => (v == null ? '—' : (v > 0 ? '+' : '') + fmt(v, 1) + ' pp')
const byScore = (a: Firm, b: Firm) =>
  (b.score?.risk ?? -1) - (a.score?.risk ?? -1) ||
  b.quarters - a.quarters ||
  a.ticker.localeCompare(b.ticker)
const labels = {
  risk: 'Earnings model',
  legacy: 'Original logistic',
  flat: 'Last margin',
  repeat: 'Repeat annual change',
}
const selected = (s: Score | null, key: string, budget: number) =>
  s ? s.ranks[key] <= Math.ceil((s.eligible * budget) / 100) : false
function TestResults({ evaluation: e, budget }: { evaluation: Test; budget: number }) {
  const [recent, scope] = useState(false)
  const [comparison, benchmark] = useState<'legacy' | 'flat' | 'repeat'>('flat')
  const [experiment, choose] = useState(false)
  const view = (experiment ? e.trial : e.study)[budget]
  const current = recent ? view.recent : view.all
  const ours = current.summary.risk,
    other = current.summary[comparison],
    pair = current.paired[comparison]
  const difference =
    ours.reviewed && other.reviewed
      ? 100 * (ours.hits / ours.reviewed - other.hits / other.reviewed)
      : null
  const folds = e.folds
    .map((f, i) => ({ ...f, ...view.folds[i].metrics.risk }))
    .slice(recent ? -4 : 0)
  return (
    <section className="panel labTest">
      <div className="row spread wrap">
        <h2>What happened next?</h2>
        {e.n > 0 && (
          <a className="button small" href="/api/v1/india-model.csv">
            <Download /> All predictions
          </a>
        )}
      </div>
      {!e.n ? (
        <p>
          Waiting for complete earlier quarters and at least 40 labelled training examples with both
          outcomes.
        </p>
      ) : (
        <>
          <p>
            Each quarter, review the highest ranked {budget}% of eligible companies. A hit means the
            next margin fell by at least 2 percentage points year over year.
          </p>
          <div className="auditSwitch">
            <label>
              Ranking
              <select
                aria-label="Backtest ranking"
                value={experiment ? 'challenge' : 'risk'}
                onChange={(ev) => choose(ev.target.value === 'challenge')}
              >
                <option value="risk">Earnings model · 4.1</option>
                <option value="challenge">Seasonal · 4.2 trial</option>
              </select>
            </label>
            <label>
              Test period
              <select
                aria-label="Test period"
                value={recent ? 'recent' : 'all'}
                onChange={(ev) => scope(ev.target.value === 'recent')}
              >
                <option value="all">All {e.folds.length} quarters</option>
                <option value="recent">Latest {Math.min(4, e.folds.length)} quarters</option>
              </select>
            </label>
            <label>
              Compare against
              <select
                aria-label="Benchmark"
                value={comparison}
                onChange={(ev) => benchmark(ev.target.value as typeof comparison)}
              >
                {(['flat', 'repeat', 'legacy'] as const).map((k) => (
                  <option value={k} key={k}>
                    {labels[k]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="labBars">
            {Object.entries(labels).map(([k, name]) => {
              const m = current.summary[k]
              return (
                <div key={k}>
                  <span>{experiment && k === 'risk' ? 'Seasonal · 4.2' : name}</span>
                  <div>
                    <motion.i
                      initial={{ width: 0 }}
                      animate={{ width: rate(m.hits, m.reviewed) }}
                      transition={{ duration: 0.5 }}
                    />
                  </div>
                  <b>{rate(m.hits, m.reviewed)}</b>
                  <small>
                    {m.hits} / {m.reviewed} with outcomes · {rate(m.hits, current.events)} recall ·{' '}
                    {m.selected - m.reviewed} pending
                  </small>
                </div>
              )
            })}
          </div>
          <div className="auditDelta">
            <b>
              {change(difference)} precision vs {labels[comparison].toLowerCase()}
            </b>
            <p>
              Across {fmt(current.n)} observed results, {rate(current.events, current.n)} qualified.
              The model led in {pair.wins} quarters, tied in {pair.ties} and trailed in{' '}
              {pair.losses}.
            </p>
            <p>
              {pair.interval ? (
                <>
                  Quarter resampling range (95%) runs from {change(pair.interval[0])} to{' '}
                  {change(pair.interval[1])}.{' '}
                  {pair.interval[0] <= 0 && pair.interval[1] >= 0
                    ? 'This sample does not establish a consistent advantage.'
                    : 'This is a historical estimate. Future performance can differ.'}
                </>
              ) : (
                'At least eight comparable quarters are needed for a resampling range.'
              )}
            </p>
          </div>
          <p>
            {experiment ? 'The experimental rank has no probability estimate. ' : ''}Full-history
            probability error across {fmt(e.n)} observed cases (Brier score, lower is better) ·
            Earnings model <b>{e.brier?.toFixed(3)}</b> · Original logistic{' '}
            {e.legacyBrier?.toFixed(3)} · Historical rate {e.baseBrier?.toFixed(3)}.
          </p>
          <details>
            <summary>
              How closely did risk estimates match actual outcomes across all quarters?
            </summary>
            <p>
              For each risk band, compare the average estimate with the share of companies that
              reported a qualifying margin decline. Small groups are especially uncertain.
            </p>
            <div
              className="labOverflow"
              tabIndex={0}
              role="region"
              aria-label="Scrollable data table"
            >
              <table>
                <thead>
                  <tr>
                    {[
                      'Estimated risk',
                      'Cases',
                      'Mean estimate',
                      'Actual rate',
                      'Actual − estimate',
                    ].map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {e.bands.map((b) => (
                    <tr key={b.from}>
                      <td>
                        {b.from} to &lt;{b.from + 20}%
                      </td>
                      <td>{b.n}</td>
                      <td>{rate(b.total, b.n)}</td>
                      <td>{rate(b.hits, b.n)}</td>
                      <td>{change((100 * (b.hits - b.total)) / b.n)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <div
            className="labOverflow"
            tabIndex={0}
            role="region"
            aria-label="Scrollable data table"
          >
            <table>
              <thead>
                <tr>
                  {[
                    'Target',
                    'Cutoff · IST',
                    'Train',
                    'Ranked',
                    'Observed',
                    'Events',
                    'Model hits',
                    'Precision',
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...folds].reverse().map((x) => (
                  <tr key={x.end}>
                    <td>{when(x.target)}</td>
                    <td>{clock(x.cutoff).split(',')[0]}</td>
                    <td>{x.training}</td>
                    <td>{x.eligible}</td>
                    <td>{x.n}</td>
                    <td>{x.events}</td>
                    <td>
                      {x.hits} / {x.reviewed}
                    </td>
                    <td>{rate(x.hits, x.reviewed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <details>
        <summary>Read the methodology and limitations</summary>
        <p>
          Margin is (operating revenue − total expenses + finance costs) / operating revenue.
          Depreciation stays in. Only original consolidated statements with matching security
          identifiers and published timestamps qualify. Revisions appear in company history. The
          model uses no revised rows.
        </p>
        <p>
          At day 70 after each quarter, fit a regularised logistic model and 36 shallow boosted
          trees on earlier outcomes already published. The score averages their log odds. Its 24
          inputs include seasonal differences, volatility, distance to the trigger and cost ratios.
          Missing optional history uses neutral changes or available periods. The original six-input
          logistic model and both simple rules get identical review budgets.
        </p>
        <p>
          The range resamples whole paired quarters 1,200 times and uses the middle 95% of precision
          differences. Adjacent quarters can be correlated. The recent view is a subset of the
          historical test. The export includes ranks for every budget plus default 20% flags.
        </p>
        <p>
          Each ranking is frozen before joining outcomes. Results enter the evaluation 70 days after
          the target period. Unobserved outcomes are excluded from denominators. Eligibility
          requires matching reports for the current, prior, three-quarters-ago and year-ago periods.
          The import prioritises recent trading activity, so selection bias, archive coverage and
          missing filings can affect these retrospective estimates. Results change as files arrive.
          Scores are research estimates for analyst review.
        </p>
      </details>
    </section>
  )
}
function Forward({ runs }: { runs: Test['forward'] }) {
  if (!runs.length) return null
  return (
    <section className="panel labTest">
      <div className="row spread wrap">
        <h2>Forecasts saved before results</h2>
        <a className="button small" href="/api/v1/forward.csv">
          <Download /> Recorded forecasts
        </a>
      </div>
      <p>
        The first eligible run before each quarter closes is saved separately from the backtest.
        Later imports cannot change its ranks. Only matching original results released after capture
        count.
      </p>
      {runs.map((r) => (
        <div key={r.target} className="auditDelta">
          <b>
            {when(r.target)} · {r.eligible} saved forecasts
          </b>
          <p>
            Recorded {clock(r.at)} · {r.known} results observed · {r.eligible - r.known} pending
          </p>
          <small>
            {r.reviewed
              ? r.hits + ' hits in ' + r.reviewed + ' observed results from the original top 20%.'
              : 'Waiting for results from the original top 20%.'}
          </small>
        </div>
      ))}
    </section>
  )
}
function Timeline({ rows }: { rows: Row[] }) {
  const reduced = useReducedMotion()
  const [hover, focus] = useState<number | null>(null)
  const points = [...new Map([...rows].reverse().map((x) => [x.end, x])).values()]
  const i = Math.min(hover ?? points.length - 1, points.length - 1)
  const low = Math.min(...points.map((p) => p.margin)),
    high = Math.max(...points.map((p) => p.margin))
  const pad = Math.max(1, (high - low) * 0.12),
    min = low - pad,
    max = high + pad
  const x = (n: number) =>
    points.length === 1
      ? 365
      : 56 +
        (620 * (Date.parse(points[n].end) - Date.parse(points[0].end))) /
          (Date.parse(points.at(-1)!.end) - Date.parse(points[0].end))
  const y = (v: number) => 165 - (144 * (v - min)) / (max - min)
  const path = points
    .map(
      (p, k) =>
        (!k || Date.parse(p.end) - Date.parse(points[k - 1].end) > 101 * 864e5 ? 'M' : 'L') +
        x(k) +
        ' ' +
        y(p.margin),
    )
    .join(' ')
  const active = points[i]
  const fills = path
    .split('M')
    .slice(1)
    .map((run) => {
      const segments = run.trim().split('L')
      return (
        'M' +
        run +
        'L' +
        segments.at(-1)!.split(' ')[0] +
        ' 165 L' +
        segments[0].split(' ')[0] +
        ' 165 Z'
      )
    })
  return (
    <div className="labChart">
      <div className="row spread wrap">
        <h2>Operating margin</h2>
        <strong>
          {when(active.end)} · {pct(active.margin)}
        </strong>
      </div>
      <div
        className="chartScrub"
        tabIndex={0}
        role="slider"
        aria-label="Reported quarter"
        aria-valuemin={1}
        aria-valuemax={points.length}
        aria-valuenow={i + 1}
        aria-valuetext={when(active.end) + ', operating margin ' + pct(active.margin)}
        onKeyDown={(e) => {
          const k = e.key
          if (!['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'Home', 'End'].includes(k))
            return
          e.preventDefault()
          focus(
            k === 'Home'
              ? 0
              : k === 'End'
                ? points.length - 1
                : Math.max(
                    0,
                    Math.min(
                      points.length - 1,
                      i + (k === 'ArrowRight' || k === 'ArrowUp' ? 1 : -1),
                    ),
                  ),
          )
        }}
      >
        <svg
          viewBox="0 0 700 205"
          role="img"
          aria-label="Operating margin history. Full figures in table below."
          onPointerLeave={() => focus(null)}
        >
          {[0, 1, 2, 3].map((k) => {
            const v = min + ((max - min) * k) / 3
            return (
              <g key={k}>
                <path d={'M52 ' + y(v) + ' H685'} stroke="var(--line)" strokeDasharray="4 4" />
                <text x="43" textAnchor="end" y={y(v) + 4}>
                  {fmt(v, 1)}
                </text>
              </g>
            )
          })}
          <defs>
            <linearGradient id="marginWash" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="var(--violet)" stopOpacity=".22" />
              <stop offset="1" stopColor="var(--violet)" stopOpacity=".01" />
            </linearGradient>
          </defs>
          {fills.map((d, k) => (
            <path key={k} d={d} fill="url(#marginWash)" />
          ))}
          <path
            stroke="var(--violet)"
            opacity=".48"
            strokeDasharray="4 4"
            d={'M' + x(i) + ' 13 V165'}
          />
          <circle cx={x(i)} cy={y(active.margin)} r={12} fill="var(--violet)" opacity=".17" />
          <motion.path
            d={path}
            stroke="var(--violet)"
            strokeWidth="3"
            fill="none"
            initial={reduced ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.65 }}
          />
          {points.map((p, k) => (
            <g key={p.end}>
              <circle
                cx={x(k)}
                cy={y(p.margin)}
                r={k === i ? 6 : 3.5}
                stroke="var(--surface)"
                strokeWidth="1.5"
                fill="var(--violet)"
              />
              {(k === 0 || k === points.length - 1) && (
                <text x={x(k)} y="194" textAnchor={k ? 'end' : 'start'}>
                  {when(p.end)}
                </text>
              )}
              <rect
                x={x(k) - 20}
                width="40"
                y="0"
                height="174"
                fill="transparent"
                onPointerEnter={() => focus(k)}
                onClick={() => focus(k)}
              />
            </g>
          ))}
        </svg>
      </div>
      <small>Latest available statement per period · gaps mark missing quarters</small>
    </div>
  )
}
function Detail({ code, version, watch, watched, select, ask }: Props & { code: string }) {
  const request = useData<Firm & { data: Row[]; tests: Trial[]; bridge: Bridge | null }>(
    'history/' + code + '?v=' + version,
  )
  const f = request.data || request.previous
  const back = (
    <a className="button small" href="#history">
      <ArrowLeft /> All companies
    </a>
  )
  if (!f)
    return (
      <section className="lab">
        {back}
        {request.error ? (
          <p>
            Quarter history is unavailable for BSE {code}.{' '}
            <button className="text" onClick={request.retry}>
              Try again
            </button>
          </p>
        ) : (
          <State {...request} />
        )}
      </section>
    )
  const s = f.score
  const driver = f.bridge?.items.find((i) => i.name !== 'Remaining costs' && Math.abs(i.pp) >= 0.01)
  return (
    <section className="lab">
      {back}
      <div className="labTitle">
        <div>
          <h1>{f.ticker}</h1>
          <p>
            {f.name} · BSE {code} · Consolidated
          </p>
        </div>
        <div className="row wrap">
          <button className="button" aria-pressed={watched.has(code)} onClick={() => watch(code)}>
            <Star />
            {watched.has(code) ? 'Following' : 'Follow'}
          </button>
          <a className="button primary" href={'#desk/' + code}>
            Market details <ArrowRight />
          </a>
        </div>
      </div>
      <div className="labGrid">
        <div className="panel">
          <Timeline rows={f.data} />
        </div>
        <div className="panel labRisk">
          <small>
            {s
              ? (s.known ? 'RESULT FILED · ' : 'FORECAST · ') + when(s.target).toUpperCase()
              : 'NEXT RESULT'}
          </small>
          {s ? (
            <>
              <h2 className="riskHeadline">
                <strong>{pct(100 * s.risk)}</strong> estimated risk of a margin drop
              </h2>
              <p className="labHint">
                The highest estimates have overstated observed declines. Check the source statements
                before using this rank.
              </p>
              <div className="riskMeter" aria-hidden="true">
                <i style={{ width: s.risk * 100 + '%' }} />
              </div>
              <p>
                {s.known ? 'The warning threshold was' : 'Watch for'} an operating margin of{' '}
                <b>{fmt(s.threshold, 2)}% or lower</b> in {when(s.target)}. That would be at least 2
                percentage points below{' '}
                <a target="_blank" rel="noreferrer" href={s.reference}>
                  the same quarter last year
                </a>
                .
              </p>
              {f.shift != null && (
                <p>
                  In {when(f.end)}, the margin was <b>{pct(f.margin)}</b>,{' '}
                  {Math.abs(f.shift) < 0.005
                    ? 'unchanged from'
                    : fmt(Math.abs(f.shift), 2) +
                      ' percentage points ' +
                      (f.shift < 0 ? 'lower than' : 'higher than')}{' '}
                  a year earlier. {driver && costChange(driver)}{' '}
                  <a href={f.data[0]?.link} target="_blank" rel="noreferrer">
                    Latest filing ↗
                  </a>
                </p>
              )}
              <details className="reviewMath">
                <summary>How the model estimated this risk</summary>
                <p>
                  Training rate {pct(s.base * 100)} across {s.training} outcomes.
                </p>
                {s.effects.slice(0, 3).map((v) => (
                  <div key={v.name} className="row spread">
                    <span>{v.name}</span>
                    <b className={v.effect > 0 ? 'labDown' : 'labUp'}>
                      {v.effect > 0 ? '↑' : '↓'} {Math.abs(v.effect).toFixed(2)}
                    </b>
                  </div>
                ))}
                <small>
                  Largest contributions to log odds vs the training baseline. Cutoff{' '}
                  {clock(s.cutoff)}.{' '}
                  {s.known
                    ? 'Result already filed.'
                    : s.selected
                      ? 'In the default top 20%.'
                      : 'Outside the model’s top 20%.'}
                </small>
                <small>
                  Also checked by the two simple rules.{' '}
                  {s.flatPick && s.repeatPick
                    ? 'Both flagged this company.'
                    : s.flatPick
                      ? 'Only last margin flagged it.'
                      : s.repeatPick
                        ? 'Only repeat annual change flagged it.'
                        : 'Neither flagged it.'}
                </small>
              </details>
            </>
          ) : (
            <>
              <h2>Insufficient history</h2>
              <p>
                No current forecast meets all timing and comparison checks. Historical statements
                remain available below.
              </p>
            </>
          )}
          <button className="text" style={{ marginTop: 12 }} onClick={() => ask('SC:' + code)}>
            Ask about this company <ArrowRight />
          </button>
        </div>
      </div>
      {f.bridge && <BridgeCard b={f.bridge} />}
      {s && (
        <>
          <PlanCard s={s} code={code} />
          <a className="button small" style={{ marginTop: 12 }} href={'#history/signals/' + code}>
            Check signal coverage <ArrowRight />
          </a>
        </>
      )}
      {f.tests.length > 0 && (
        <details className="panel labTest">
          <summary>
            Past estimates for {f.ticker} · {f.tests.length} quarters
          </summary>
          <p>
            Reconstructed from original statements available at the cutoff. A hit means the model
            flagged the company and margin fell at least 2 pp year over year.
          </p>
          <div
            className="labOverflow"
            tabIndex={0}
            role="region"
            aria-label="Scrollable data table"
          >
            <table>
              <thead>
                <tr>
                  {['Target', 'Estimated risk', 'Review queue', 'Actual annual Δ', 'Outcome'].map(
                    (h) => (
                      <th key={h}>{h}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {[...f.tests].reverse().map((r) => (
                  <tr key={r.target}>
                    <td>{when(r.target)}</td>
                    <td>{pct(r.risk * 100)}</td>
                    <td>{r.model ? 'Yes' : 'No'}</td>
                    <td>{r.drop === null ? '—' : change(-r.drop)}</td>
                    <td>
                      {r.observed === null
                        ? 'No result'
                        : r.model
                          ? r.observed
                            ? 'Hit'
                            : 'False alarm'
                          : r.observed
                            ? 'Missed'
                            : 'Correct exclusion'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      <section className="panel labTest">
        <div className="row spread wrap">
          <h2>Quarterly statements</h2>
          <button
            className="button small"
            onClick={() =>
              writeCSV('quarters-' + code, [
                [
                  'BSE',
                  'end',
                  'published',
                  'sales_cr',
                  'profit_cr',
                  'margin_pct',
                  'model_original',
                  'source',
                  'sha256',
                ],
                ...f.data.map((x) => [
                  code,
                  x.end,
                  x.published,
                  x.sales,
                  x.profit,
                  x.margin,
                  x.original,
                  x.link,
                  x.hash,
                ]),
              ])
            }
          >
            <Download /> Export
          </button>
        </div>
        <p>Amounts in ₹ crore · Select a period to audit the underlying line items.</p>
        <div className="labOverflow" tabIndex={0} role="region" aria-label="Scrollable data table">
          <table>
            <thead>
              <tr>
                {['Quarter', 'Revenue', 'Operating profit', 'Margin', 'Filed · IST', 'Source'].map(
                  (k) => (
                    <th key={k}>{k}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {f.data.map((x) => (
                <tr key={x.id}>
                  <td>
                    <button className="text" onClick={() => select(x.id)}>
                      {when(x.end)}
                      {x.revised ? ' · Revised' : ''}
                    </button>
                  </td>
                  <td>{fmt(x.sales, 2)}</td>
                  <td>{fmt(x.profit, 2)}</td>
                  <td>{pct(x.margin)}</td>
                  <td>{clock(x.published).replace(' IST', '')}</td>
                  <td>
                    <a href={x.link} target="_blank" rel="noreferrer">
                      XBRL <ArrowUpRight />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  )
}
export function History(props: Props) {
  return (
    <MotionConfig reducedMotion="user">
      <HistoryContent {...props} />
    </MotionConfig>
  )
}

function HistoryContent(props: Props) {
  const code = props.section.match(/^#history\/(\d{6})$/)?.[1]
  return code ? <Detail key={code} {...props} code={code} /> : <Universe {...props} />
}
function Universe({ version, watched, feedVersion, section }: Props) {
  const request = useData<Index>('history?v=' + version)
  const [q, search] = useState(''),
    [page, go] = useState(1),
    [sort, order] = useState('risk'),
    [method, chooseMethod] = useState('model'),
    [budget, setBudget] = useState(20)
  const mode = section.split('/')[1] || 'all'
  const filter = (mode: string) => {
    location.hash = mode === 'all' ? '#history' : '#history/' + mode
  }
  const d = request.data || request.previous
  if (!d) return <State {...request} />
  const { counts: c, evaluation: e, summary } = d
  const scores = summary.filter((x) => x.score && !x.score.known)
  const reviewed = scores.filter(({ score: s }) =>
    method === 'all'
      ? ['risk', 'flat', 'repeat'].every((k) => selected(s, k, budget))
      : selected(s, method === 'model' ? 'risk' : method, budget),
  )
  const pinned = summary.filter((x) => watched.has(x.code))
  const matches = (mode === 'review' ? reviewed : mode === 'watch' ? pinned : summary).filter((x) =>
    [x.ticker, x.name, x.code].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  )
  matches.sort(
    sort === 'risk' && mode === 'review' && method !== 'model' && method !== 'all'
      ? (a, b) => a.score!.ranks[method] - b.score!.ranks[method]
      : sort === 'change'
        ? (a, b) => (a.shift ?? Infinity) - (b.shift ?? Infinity)
        : sort === 'depth'
          ? (a, b) => b.quarters - a.quarters || byScore(a, b)
          : sort === 'name'
            ? (a, b) => a.ticker.localeCompare(b.ticker)
            : byScore,
  )
  const size = 12,
    current = Math.max(1, Math.min(page, Math.ceil(matches.length / size)))
  const controls = [
    ['all', 'Companies'],
    ['review', 'Review queue'],
    ['watch', 'Following'],
    ['monitor', 'Outcomes'],
    ['signals', 'Signals'],
    ['test', 'Backtest'],
    ['validation', 'Model evidence'],
  ]
  return (
    <section className="lab">
      <div className="labTitle">
        <div>
          <h1>
            {mode === 'all'
              ? 'Company earnings'
              : controls.find(([key]) => key === mode)?.[1] || 'Company earnings'}
          </h1>
          <p>
            {c.earliest ? when(c.earliest) + ' – ' + when(c.latest) : 'Indexing filings'} · NSE
            consolidated results · ₹ crore
          </p>
        </div>
        <div className="auditSwitch">
          <label>
            Review group
            <select
              aria-label="Review budget"
              value={budget}
              onChange={(ev) => {
                setBudget(+ev.target.value)
                go(1)
              }}
            >
              {[5, 10, 20, 30].map((v) => (
                <option key={v} value={v}>
                  Top {v}%
                </option>
              ))}
            </select>
          </label>
          <button className="button" onClick={() => request.retry()}>
            <RefreshCw size={14} />
            {request.data ? 'Refresh' : 'Updating…'}
          </button>
        </div>
      </div>
      <div className="panel labMetrics">
        {[
          ['Companies', fmt(summary.length), 'With validated filings'],
          ['Statements', fmt(c.reports || 0), fmt(c.review || 0) + ' held for review'],
          [
            'Open forecasts',
            fmt(scores.length),
            scores[0]?.score
              ? 'Target ' + when(scores[0].score.target)
              : 'Awaiting eligible cohort',
          ],
          [
            'Review queue',
            fmt(reviewed.length),
            method === 'all'
              ? 'All three methods agree'
              : (method === 'challenge'
                  ? 'Seasonal · 4.2'
                  : method === 'flat'
                    ? 'Last margin'
                    : method === 'repeat'
                      ? 'Repeat change'
                      : method === 'legacy'
                        ? 'Original logistic'
                        : 'Earnings model') +
                ' · top ' +
                budget +
                '%',
          ],
        ].map(([name, value, caption], i) => {
          const Glyph = [Building2, Files, Radar, ListChecks][i]
          return (
            <div key={name}>
              <span>
                <Glyph size={16} />
                {name}
              </span>
              <strong>{value}</strong>
              <small>{caption}</small>
            </div>
          )
        })}
      </div>
      <details className="labSources">
        <summary>
          {d.health ? 'Collection paused · check source' : fmt(c.pending || 0) + ' files queued'} ·{' '}
          {clock(c.at)}
        </summary>
        <p>
          {d.health || 'The collector prioritises active BSE securities.'} {fmt(c.indexed || 0)}{' '}
          indexed files include pending, reviewed and validated statements. Latest index check{' '}
          {clock(c.checked)}. The BSE disclosures stream runs separately.
        </p>
      </details>
      <div className="panel labBody">
        <nav className="scanTabs">
          {controls
            .filter(([k]) => ['all', 'watch', 'review', 'monitor', mode].includes(k))
            .map(([k, label]) => (
              <button
                key={k}
                aria-pressed={mode === k}
                onClick={() => {
                  filter(k)
                  go(1)
                }}
              >
                {label}
              </button>
            ))}
        </nav>
        {mode === 'signals' ? (
          <Signals key={section} section={section} budget={budget} watched={watched} />
        ) : mode === 'monitor' ? (
          <Monitor budget={budget} watched={watched} version={version + '-' + feedVersion} />
        ) : mode === 'validation' ? (
          <EvidenceCard budget={budget} />
        ) : mode === 'test' ? (
          <TestResults evaluation={e} budget={budget} />
        ) : (
          <>
            <div className="labToolbar">
              <label className="deskSearch">
                <Search />
                <input
                  aria-label="Filter earnings"
                  placeholder="Company, ticker or BSE code"
                  value={q}
                  onChange={(e) => {
                    search(e.target.value)
                    go(1)
                  }}
                />
              </label>
              {mode === 'review' && (
                <select
                  value={method}
                  aria-label="Shortlist method"
                  onChange={(e) => {
                    chooseMethod(e.target.value)
                    go(1)
                  }}
                >
                  <option value="model">Earnings model</option>
                  <option value="challenge">Seasonal · 4.2 trial</option>
                  <option value="legacy">Original logistic</option>
                  <option value="flat">Last margin</option>
                  <option value="repeat">Repeat annual change</option>
                  <option value="all">All three agree</option>
                </select>
              )}
              <select
                aria-label="Rank companies"
                value={sort}
                onChange={(e) => {
                  order(e.target.value)
                  go(1)
                }}
              >
                <option value="risk">
                  {mode === 'review' ? 'Shortlist rank' : 'Highest risk'}
                </option>
                <option value="change">Largest margin drop</option>
                <option value="depth">Longest history</option>
                <option value="name">Ticker A–Z</option>
              </select>
              <button
                className="button small"
                disabled={!matches.length}
                onClick={() =>
                  writeCSV('india-screen', [
                    [
                      'code',
                      'ticker',
                      'quarter',
                      'quarters',
                      'sales_cr',
                      'margin_pct',
                      'annual_delta_pp',
                      'target',
                      'risk',
                      'cutoff_utc',
                      'budget_pct',
                      'legacy_risk',
                      'selected_legacy',
                      'selected_model',
                      'selected_last_margin',
                      'selected_repeat_change',
                      'rank_challenge',
                      'rank_flat',
                      'selected_challenge',
                      'trigger_margin_pct',
                      'trigger_profit_at_prior_sales_cr',
                    ],
                    ...matches.map((f) => [
                      f.code,
                      f.ticker,
                      f.end,
                      f.quarters,
                      f.sales,
                      f.margin,
                      f.shift,
                      f.score?.target,
                      f.score?.risk,
                      f.score ? new Date(f.score.cutoff).toISOString() : '',
                      budget,
                      f.score?.legacyRisk,
                      selected(f.score, 'legacy', budget),
                      selected(f.score, 'risk', budget),
                      selected(f.score, 'flat', budget),
                      selected(f.score, 'repeat', budget),
                      f.score?.ranks.challenge,
                      f.score?.ranks.flat,
                      selected(f.score, 'challenge', budget),
                      f.score?.threshold,
                      f.score ? (f.score.threshold * f.score.originSales) / 100 : null,
                    ]),
                  ])
                }
              >
                <Download /> Export
              </button>
            </div>
            <p className="labHint">
              {mode === 'review'
                ? 'The shortlist uses the selected method. Risk always comes from the earnings model. '
                : ''}
              Risk estimates a margin decline of at least 2 percentage points year over year next
              quarter.{' '}
              <button className="text" onClick={() => filter('test')}>
                Check the model
              </button>
            </p>
            {matches.slice((current - 1) * size, current * size).map((f) => (
              <a className="labFirm" href={'#history/' + f.code} key={f.code}>
                <div>
                  <b>{f.ticker}</b>
                  <small>{f.name}</small>
                </div>
                <div>
                  <b>{when(f.end)}</b>
                  <small>{f.quarters} quarters</small>
                </div>
                <div>
                  <b>{f.sales > 0 && f.sales < 0.1 ? '<0.1' : fmt(f.sales, 1)}</b>
                  <small>{f.sales > 0 && f.sales < 1 ? 'Revenue · low base' : 'Revenue'}</small>
                </div>
                <div>
                  <b>{pct(f.margin)}</b>
                  <small>Margin</small>
                </div>
                <div>
                  <b className={f.shift == null ? '' : f.shift < 0 ? 'labDown' : 'labUp'}>
                    {change(f.shift)}
                  </b>
                  <small>Annual Δ</small>
                </div>
                <div>
                  <b className={selected(f.score, 'risk', budget) ? 'labDown' : ''}>
                    {f.score ? pct(100 * f.score.risk) : '—'}
                  </b>
                  {f.score && (
                    <span className="rankBar" aria-hidden="true">
                      <i style={{ width: f.score.risk * 100 + '%' }} />
                    </span>
                  )}
                  <small>
                    {f.score?.known
                      ? 'Result filed'
                      : mode === 'review' && method === 'challenge'
                        ? 'Risk · trial #' + f.score?.ranks.challenge
                        : 'Risk'}
                  </small>
                </div>
                <ArrowRight />
              </a>
            ))}
            {!matches.length && (
              <p className="labHint">
                {mode === 'watch'
                  ? 'Follow a covered company to see it here.'
                  : summary.length
                    ? 'No matching companies in this group.'
                    : 'Validated filings will appear automatically as they arrive.'}
              </p>
            )}
            <Pagination page={current} total={matches.length} size={size} change={go} />
          </>
        )}
      </div>
      {mode === 'test' && <Forward runs={e.forward} />}
      <footer className="labHint">
        <ChartNoAxesCombined /> Margin proxy includes depreciation. <Table2 /> A dash means the
        comparison or score is unavailable.
      </footer>
    </section>
  )
}
