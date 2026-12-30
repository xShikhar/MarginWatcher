import { useState } from 'react'
import { ArrowUpRight, Download, Radio, Search, FlaskConical, Scale } from 'lucide-react'
import { State, Pagination, useData } from './common'
import { clock } from './live'
import { writeCSV } from './desk-data'
import './results.css'
import { TransferCases } from './TransferCases'

type Count = { hits: number; reviewed: number; selected: number }
type Metric = {
  candidate: Count
  flat: Count
  original: Count
  delta: number
  interval: number[] | null
  wins: number
  losses: number
  ties: number
  pass: boolean
  quarters: { target: string; candidate: Count; flat: Count }[]
}
type Trial = {
  pass: boolean
  n: number
  issuers: number
  observedIssuers: number
  events: number
  quarters: number
  budgets: Record<number, Metric>
}
type Evidence = {
  tested: string
  sealed: string
  seal: string
  selected: number
  requested: number
  accepted: number
  overlapRemoved: number
  development: Trial
  transfer: Trial
}
type Entry = {
  code: string
  ticker: string
  target: string
  rankFlat: number
  rankLegacy: number
  rankModel: number
  captured: string
  threshold: number
  originSales: number
  originMargin: number
  source: string
  reference: string
  result?: string
  observed?: boolean
  published?: string
  margin?: number
  provisional: { margin: number; result: string; published: string } | null
}
type Board = {
  rows: Entry[]
  targets: string[]
  at: number
  study: Record<number, { folds: { target: string; metrics: Record<string, Count> }[] }>
}
export type Bridge = {
  end: string
  then: string
  source: string
  reference: string
  salesEffect: number
  profitEffect: number
  change: number
  items: { name: string; pp: number; crore: number }[]
}
type Plan = {
  target: string
  originMargin: number
  originSales: number
  reference: string
  source: string
  threshold: number
  known: boolean
  ranks: Record<string, number>
  eligible: number
  adjustment: { seasonal: number; correction: number; sigma: number }
}
const clean = (v: number) => (Math.abs(v) < 0.005 ? 0 : v)
const money = (v: number) =>
  '₹' +
  clean(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
  ' cr'
const pp = (v: number) => (clean(v) > 0 ? '+' : '') + clean(v).toFixed(2) + ' pp'
const when = (end: string) =>
  new Date(end).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const precision = (m: Count) => (m.reviewed ? ((100 * m.hits) / m.reviewed).toFixed(1) + '%' : '—')
const source = (link: string, text: string) => (
  <a className="mwRef" href={link} target="_blank" rel="noreferrer">
    {text} <ArrowUpRight size={13} />
  </a>
)

export function EvidenceCard({ budget }: { budget: number }) {
  const req = useData<{ evidence: Evidence | null }>('model-evidence')
  const [sample, setSample] = useState<'transfer' | 'development'>('transfer')
  if (!req.data) return <State {...req} />
  const e = req.data.evidence
  if (!e)
    return <p className="labHint">No sealed company evaluation is available on this server.</p>
  const t = e[sample],
    m = t.budgets[budget]
  return (
    <section className="panel labTest mwEvidence">
      <div className="row spread wrap">
        <h2>
          <FlaskConical /> Independent company test
        </h2>
        <div className="auditSwitch">
          <label>
            Sample
            <select
              aria-label="Validation sample"
              value={sample}
              onChange={(ev) => setSample(ev.target.value as typeof sample)}
            >
              <option value="transfer">Unseen companies</option>
              <option value="development">Development</option>
            </select>
          </label>
        </div>
      </div>
      <p>
        {sample === 'transfer'
          ? 'These companies never entered the model fit. The calendar quarters overlap development.'
          : 'The team selected the ranking on this sample. Results here are exploratory.'}{' '}
        {t.observedIssuers} of {t.issuers} ranked companies had outcomes · {t.events} drops in {t.n}{' '}
        observed results across {t.quarters} quarters.
      </p>
      <div className="mwTiles">
        {[20, 30].map((p) => {
          const b = t.budgets[p]
          return (
            <div key={p}>
              <small>TOP {p}% · PRECISION</small>
              <strong>
                {precision(b.candidate)} <span>vs {precision(b.flat)}</span>
              </strong>
              <b className={b.delta < 0 ? 'labDown' : 'labUp'}>{pp(b.delta)}</b> vs last margin
              <p>
                {b.candidate.hits} / {b.candidate.reviewed} vs {b.flat.hits} / {b.flat.reviewed}{' '}
                observed · {b.wins} wins, {b.ties} ties, {b.losses} losses
              </p>
              <small>
                {b.interval
                  ? 'Quarter resampling, 95% · ' + pp(b.interval[0]) + ' to ' + pp(b.interval[1])
                  : 'Too few quarters for a range'}
              </small>
            </div>
          )
        })}
      </div>
      <div className="auditDelta">
        <b>
          {e.transfer.pass
            ? 'Both primary budgets cleared the historical test'
            : 'Experimental · consistent advantage unproven'}
        </b>
        <p>
          Each budget needs more hits, higher precision, more winning than losing quarters and a
          positive lower bound over at least eight comparable quarters. Future results are tracked
          separately.
        </p>
      </div>
      <h2>Top {budget}% · same review capacity</h2>
      <div className="labOverflow" tabIndex={0} role="region" aria-label="Scrollable data table">
        <table>
          <thead>
            <tr>
              {['Ranking', 'Precision', 'Hits', 'Observed', 'Missing', 'Per allocated slot'].map(
                (k) => (
                  <th key={k}>{k}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {(
              [
                ['Seasonal adjustment · 4.2', m.candidate],
                ['Last margin', m.flat],
                ['Earnings model · 4.1', m.original],
              ] as const
            ).map(([label, v]) => (
              <tr key={label}>
                <td>{label}</td>
                <td>
                  <b>{precision(v)}</b>
                </td>
                <td>{v.hits}</td>
                <td>{v.reviewed}</td>
                <td>{v.selected - v.reviewed}</td>
                <td>
                  {v.hits} / {v.selected}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sample === 'transfer' && <TransferCases key={budget} budget={budget} />}
      <details>
        <summary>Quarterly results and data checks</summary>
        <p>
          The score adjusts the gap to the trigger for repeated seasonal changes, a robust
          regression forecast and typical volatility. The ranking is separate from the 4.1
          probability estimate.
        </p>
        <div className="labOverflow" tabIndex={0} role="region" aria-label="Scrollable data table">
          <table>
            <thead>
              <tr>
                {['Quarter', '4.2 hits / observed', 'Last margin', 'Slots'].map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {m.quarters.map((q) => (
                <tr key={q.target}>
                  <td>{when(q.target)}</td>
                  <td>
                    {q.candidate.hits} / {q.candidate.reviewed}
                  </td>
                  <td>
                    {q.flat.hits} / {q.flat.reviewed}
                  </td>
                  <td>{q.flat.selected}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Transfer sample · {e.selected} selected tickers · {e.accepted} accepted of {e.requested}{' '}
          requested statements · {e.overlapRemoved} identity overlaps removed. Coverage and
          correlated quarters may affect these estimates.
        </p>
        <small>
          Locked {clock(e.sealed)} · scored {clock(e.tested)} · SHA-256 {e.seal}
        </small>
      </details>
    </section>
  )
}

export function Monitor({
  version,
  budget,
  watched,
}: {
  version: string
  budget: number
  watched: Set<string>
}) {
  const req = useData<Board>('results-monitor?v=' + version)
  const [scope, filter] = useState('all'),
    [q, search] = useState(''),
    [page, go] = useState(1),
    [period, select] = useState('')
  const d = req.data || req.previous
  if (!d) return <State {...req} />
  if (!d.rows.length)
    return (
      <div className="panel labTest">
        <h2>
          <Radio /> Waiting for a forecast cohort
        </h2>
        <p>
          The monitor records at least 40 eligible companies before the target quarter closes.
          Backfilled scores cannot enter this ledger after that date.
        </p>
      </div>
    )
  const target = d.targets.includes(period) ? period : d.targets[0]
  const rows = d.rows.filter((x) => x.target === target)
  const scores = d.study[budget].folds.find((x) => x.target === target)!.metrics
  const n = Math.ceil((rows.length * budget) / 100)
  const difference = (r: Entry) => r.rankModel <= n !== r.rankFlat <= n
  const actual = (x: Entry) => x.margin ?? x.provisional?.margin
  const reported = rows.filter((x) => x.observed != null).length
  const early = rows.filter((x) => x.observed == null && x.provisional).length
  const matches = rows
    .filter(
      (r) =>
        (r.ticker + ' ' + r.code).toLowerCase().includes(q.trim().toLowerCase()) &&
        (scope === 'all' ||
          (scope === 'following' && watched.has(r.code)) ||
          (scope === 'new' && actual(r) != null) ||
          (scope === 'open' && actual(r) == null) ||
          (scope === 'difference' && difference(r)) ||
          (scope === 'queue' && r.rankModel <= n)),
    )
    .sort(
      (a, b) =>
        Number(actual(b) != null) - Number(actual(a) != null) ||
        (b.published || b.provisional?.published || '').localeCompare(
          a.published || a.provisional?.published || '',
        ) ||
        a.rankModel - b.rankModel,
    )
  const current = Math.max(1, Math.min(page, Math.ceil(matches.length / 12)))
  return (
    <section className="panel labTest mwMonitor">
      <div className="row spread wrap">
        <h2>
          <Radio /> Results monitor
        </h2>
        <div className="auditSwitch">
          <label>
            Target
            <select
              aria-label="Monitor quarter"
              value={target}
              onChange={(ev) => {
                select(ev.target.value)
                go(1)
              }}
            >
              {d.targets.map((t) => (
                <option key={t} value={t}>
                  {when(t)}
                </option>
              ))}
            </select>
          </label>
          <a className="button small" href="/api/v1/forward.csv">
            <Download /> Frozen ranks
          </a>
        </div>
      </div>
      <p>
        {rows.length} forecasts recorded {clock(rows[0].captured)}. A margin at or below the trigger
        means a drop of at least 2 pp year over year. Only matched original NSE filings count in the
        scorecard. The Review page updates as filings arrive. Its ranks may differ from this saved
        list.
      </p>
      <div className="mwProgress" role="img" aria-label={reported + ' confirmed of ' + rows.length}>
        <i style={{ width: (100 * reported) / rows.length + '%' }} />
        <i style={{ width: (100 * early) / rows.length + '%' }} />
      </div>
      <div className="row spread wrap">
        <b>
          {reported} confirmed · {early} provisional · {rows.length - reported - early} waiting
        </b>
        <small>Checked {clock(d.at)}</small>
      </div>
      <div className="mwPair">
        {[
          ['risk', 'Earnings model'],
          ['flat', 'Last margin'],
          ['legacy', 'Logistic model'],
        ].map(([k, name]) => (
          <div key={k}>
            <small>
              {name} · top {budget}%
            </small>
            <b>{scores[k].reviewed ? precision(scores[k]) : 'Awaiting results'}</b>
            <small>
              {scores[k].hits} hits · {scores[k].reviewed} of {scores[k].selected} observed
            </small>
          </div>
        ))}
      </div>
      <div className="labToolbar">
        <label className="deskSearch">
          <Search />
          <input
            aria-label="Search monitored companies"
            placeholder="Ticker or BSE code"
            value={q}
            onChange={(ev) => {
              search(ev.target.value)
              go(1)
            }}
          />
        </label>
        <select
          aria-label="Result status"
          value={scope}
          onChange={(ev) => {
            filter(ev.target.value)
            go(1)
          }}
        >
          <option value="all">All forecasts</option>
          <option value="new">Filed results</option>
          <option value="open">Waiting</option>
          <option value="difference">Rankings disagree ({rows.filter(difference).length})</option>
          <option value="queue">Model shortlist</option>
          <option value="following">Following</option>
        </select>
        <button
          className="button small"
          disabled={!matches.length}
          onClick={() =>
            writeCSV('results-' + target, [
              [
                'ticker',
                'code',
                'target',
                'captured',
                'rank_model',
                'rank_flat',
                'rank_logistic',
                'trigger_pct',
                'margin_pct',
                'basis',
                'source',
                'reference',
                'result',
              ],
              ...matches.map((x) => [
                x.ticker,
                x.code,
                x.target,
                x.captured,
                x.rankModel,
                x.rankFlat,
                x.rankLegacy,
                x.threshold,
                actual(x),
                x.result ? 'NSE' : x.provisional ? 'BSE provisional' : 'waiting',
                x.source,
                x.reference,
                x.result || x.provisional?.result,
              ]),
            ])
          }
        >
          <Download /> Export
        </button>
        <button className="button small" onClick={() => req.retry()}>
          Refresh results
        </button>
      </div>
      <div className="mwList">
        {matches.slice((current - 1) * 12, current * 12).map((r) => {
          const m = actual(r),
            delta = m == null ? null : m - r.threshold,
            conflict =
              r.provisional && r.margin != null && Math.abs(r.margin - r.provisional.margin) > 0.01
          return (
            <div key={r.code} className="mwItem">
              <div>
                <a className="mwRef" href={'#history/' + r.code}>
                  {r.ticker} <ArrowUpRight size={14} />
                </a>
                <small>
                  {r.code} {watched.has(r.code) ? ' · Following' : ''}
                </small>
              </div>
              <div>
                <b className={r.rankModel <= n ? 'mwOn' : ''}>#{r.rankModel}</b> / #{r.rankFlat}
                <small>Model / last margin</small>
              </div>
              <div>
                <b>≤ {r.threshold.toFixed(2)}%</b>
                <small>{source(r.reference, 'Year ago')}</small>
              </div>
              <div>
                <b className={delta == null ? '' : delta <= 0 ? 'labDown' : 'labUp'}>
                  {m == null
                    ? 'Waiting'
                    : m.toFixed(2) + '% · ' + (delta! <= 0 ? 'Triggered' : 'Above')}
                </b>
                <small>{delta == null ? 'No matched filing' : pp(delta) + ' vs trigger'}</small>
              </div>
              <div>
                {r.result
                  ? source(r.result, 'NSE original')
                  : r.provisional
                    ? source(r.provisional.result, 'BSE provisional')
                    : source(r.source, 'Prior result')}
                {conflict ? (
                  <small>{source(r.provisional!.result, 'BSE differs · check')}</small>
                ) : (
                  <small>
                    {m != null ? clock(r.published || r.provisional?.published) : 'At capture'}
                  </small>
                )}
              </div>
            </div>
          )
        })}
      </div>
      {!matches.length && <p role="status">No forecasts match this filter.</p>}
      <Pagination page={current} total={matches.length} size={12} change={go} />
      <p>
        Positions in the list are frozen for this cohort. The expanding research queue can change
        when more history arrives. A provisional BSE result never changes a saved NSE outcome.
      </p>
    </section>
  )
}

export function PlanCard({ s, code }: { s: Plan; code: string }) {
  const [growth, setGrowth] = useState(0)
  const sales = s.originSales * (1 + growth / 100),
    limit = (s.threshold * sales) / 100
  const gap = s.originMargin - s.threshold
  const a = s.adjustment
  return (
    <section className="panel labTest mwPlan">
      <div className="row spread wrap">
        <h2>
          <Scale /> {when(s.target)} · {s.known ? 'Recorded trigger' : 'What to check next'}
        </h2>
        <button
          className="button small"
          onClick={() =>
            writeCSV('threshold-' + code, [
              [
                'code',
                'target',
                'assumed_sales_change_pct',
                'sales_cr',
                'trigger_margin_pct',
                'trigger_profit_cr',
                'origin_margin_pct',
                'change_to_trigger_cr',
                'source',
                'reference',
              ],
              [
                code,
                s.target,
                growth,
                sales,
                s.threshold,
                limit,
                s.originMargin,
                (-gap * sales) / 100,
                s.source,
                s.reference,
              ],
            ])
          }
        >
          <Download /> Scenario
        </button>
      </div>
      <p>
        Move the revenue assumption to see how much operating profit would trigger a warning. This
        scenario holds the latest reported margin constant for comparison.
      </p>
      <label className="mwRange">
        Sales vs prior quarter{' '}
        <b>
          {growth > 0 ? '+' : ''}
          {growth}%
        </b>
        <input
          aria-label="Sales assumption"
          type="range"
          min="-40"
          max="40"
          step="1"
          value={growth}
          onChange={(ev) => setGrowth(+ev.target.value)}
        />
        <button className="text" type="button" onClick={() => setGrowth(0)}>
          Reset
        </button>
      </label>
      <div className="mwPair" aria-live="polite">
        <div>
          <small>Assumed sales</small>
          <b>{money(sales)}</b>
          {source(s.source, 'Prior quarter')}
        </div>
        <div>
          <small>Operating profit trigger</small>
          <b>≤ {money(limit)}</b>
          <small>Margin ≤ {s.threshold.toFixed(2)}%</small>
        </div>
        <div>
          <small>{gap > 0 ? 'Headroom at prior margin' : 'Shortfall at prior margin'}</small>
          <b className={gap > 0 ? 'labUp' : 'labDown'}>{money((Math.abs(gap) * sales) / 100)}</b>
          <small>{pp(gap)} vs trigger</small>
        </div>
      </div>
      <details>
        <summary>
          Why the experimental ranking is #{s.ranks.challenge} of {s.eligible}
        </summary>
        <p>
          Carrying forward the prior margin gives rank #{s.ranks.flat}. The seasonal adjustment adds{' '}
          {pp(a.seasonal)} and the robust regression adds {pp(a.correction)} to that margin. The
          ranking divides the remaining gap by a volatility scale of {a.sigma.toFixed(2)} pp. It
          does not change the displayed probability.
        </p>
      </details>
    </section>
  )
}
export function BridgeCard({ b }: { b: Bridge }) {
  const max = Math.max(0.01, ...b.items.map((v) => Math.abs(v.pp)))
  return (
    <section className="panel labTest mwBridge">
      <div className="row wrap spread">
        <h2>What changed the margin?</h2>
        <div className="row wrap">
          {source(b.reference, when(b.then))} → {source(b.source, when(b.end))}
        </div>
      </div>
      <p>
        Operating margin moved {pp(b.change)}. At current sales that accounts for{' '}
        {money(b.profitEffect)} of the profit change. Revenue growth at the earlier margin accounts
        for {money(b.salesEffect)}.
      </p>
      {b.items.map((item) => (
        <div className="mwBar" key={item.name}>
          <span>{item.name}</span>
          <div>
            <i
              style={{
                left: (item.pp < 0 ? 50 - (50 * Math.abs(item.pp)) / max : 50) + '%',
                width: (50 * Math.abs(item.pp)) / max + '%',
                background: item.pp < 0 ? 'var(--red)' : 'var(--green)',
              }}
            />
          </div>
          <b>{pp(item.pp)}</b>
          <span>{money(item.crore)}</span>
        </div>
      ))}
      <small>
        Expense share changes at current revenue. Remaining costs include categories without a
        comparable amount in both filings. The latest statement for each period may include
        revisions.
      </small>
    </section>
  )
}
