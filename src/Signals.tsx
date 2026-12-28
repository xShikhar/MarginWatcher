import { useState, useEffect } from 'react'
import {
  Activity,
  ArrowUpRight,
  Boxes,
  Building2,
  Download,
  Factory,
  FileText,
  RefreshCw,
  Search,
} from 'lucide-react'
import { State, useData } from './common'
import { clock } from './live'
import { writeCSV } from './desk-data'
import { costChange, type Driver } from './costChange'
import './signals.css'

type Measurement = {
  tier?: 'industry' | 'upstream' | 'mentioned'
  industry?: string
  why?: string
  input?: { body: string; link: string; page: number; speaker: string }
  name: string
  price: number
  unit: string
  move: number
  month: string
  link: string
  page: number
  sign: number
  previous: number
  base: number
}
type Quote = { topic: string; page: number; link: string; body: string; stamp: number }
type Notice = { kind: string; stamp: number; body: string; link: string; quote?: Quote }
type Row = {
  review?: Recheck
  attribution?: { state: string; speaker?: string; title?: string; context?: string }
  origin?: { sales: number; margin: number }
  history: Quote[]
  repeat: number
  parts: Record<string, number>
  code: string
  ticker: string
  threshold: number
  target: string
  cutoff: number
  captured: number
  source: string
  reference: string
  ranks: { risk: number; legacy: number; flat: number }
  eligible: number
  since: Notice[]
  result?: string
  observed: boolean | null
  actual?: number
  latestPrice?: { close: number; day: string }
  currentProxy?: Measurement
  factors: {
    sector?: string
    industrySource?: string
    commodity?: Measurement
    count: number
    guidance?: Quote
    state: string
    pressure?: {
      issuerPeers?: number
      n: number
      staff: number | null
      inputs: number | null
      margin: number
      growth: number
      members: string[]
    }
    prices?: {
      move: number
      from: string
      to: string
      link: string
      startLink: string
      after: number | null
      activity: number | null
    }
    news: Notice[]
  }
}
type Count = { hits: number; reviewed: number; selected: number }
type Pair = { delta: number; interval: number[] | null; wins: number; ties: number; losses: number }
type Budget = {
  candidate: Count
  flat: Count
  seasonal: Count
  metrics: { flat: Pair; legacy: Pair }
}
type Sample = {
  coverage: Record<string, number>
  quarters: number
  events: number
  pass: boolean
  additional: boolean
  budgets: Record<number, Budget>
  sensitivity: Record<string, Count[]>
}
type Source = { sector: string; source: string; type: string; stamp: number; documents?: number }
type DocumentHit = {
  kind: 'annual' | 'call'
  link: string
  stamp: number
  page: number
  body: string
  keys: string[]
  direct: boolean
  caution: boolean
  speaker?: string
  price?: Measurement
}
type CostSources = {
  hits: DocumentHit[]
  documents: { kind: string; link: string; state: string; stamp: number; pages: number }[]
}
type Recheck = {
  sources?: CostSources
  costPrior?: { link: string; end: string }
  comparison?: {
    pressure: boolean
    current: number
    previous: number
    label: string
    company: number
    peer: number
    gap: number
    members: string[]
    watch: boolean
  }
  shared?: string[]
  callSource?: { link: string; stamp: number; viaIssuer: boolean }
  quantified: boolean
  code: string
  factors: Row['factors']
  attribution: Row['attribution']
  classification?: Source
  proxyLabel?: Source
  driver?: Driver
  blocked: number
  viaIssuer: boolean
  conflict: boolean
  issuerProof?: { source: string; isin: string; current: string }
  deck?: {
    link: string
    stamp: number
    state?: string
    lead?: { page: number; body: string }
    viaIssuer?: boolean
  }
}
type Review = {
  rows: (Recheck | null)[]
  before: Record<string, number>
  after: Record<string, number>
  unavailable: number
}
type Feed = {
  study?: Study
  followup?: Followup
  review?: Review
  rows: Row[]
  at: number
  stats: Record<string, number | string>
  times: Record<string, number>
  issues: Record<string, string>
  validation?: { selected: number; development: Sample; transfer: Sample; tested: string }
  latestSheet?: { month: string; url: string; products: Record<string, Measurement> }
}
const num = (v?: number | null, u = '%', n = 1) =>
  v == null ? '—' : (v > 0 ? '+' : '') + v.toFixed(n) + u
const rate = (x: Count) => (x.reviewed ? ((100 * x.hits) / x.reviewed).toFixed(1) + '%' : '—')
const link = (href: string, name: string) => (
  <a href={href} target="_blank" rel="noreferrer" className="mwRef">
    {name}
    <ArrowUpRight size={13} />
  </a>
)
const fmt = (s: string) =>
  new Date(s).toLocaleString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const explain: Record<string, string> = {
  commodity: 'Commodity proxy',
  guidance: 'Outlook',
  sector: 'Sector costs',
  market: 'Market activity',
  notices: 'Disclosures',
}
type Study = {
  selected: number
  companies: number
  rows: number
  known: number
  pass: boolean
  folds: { enabled: boolean[]; target: string; testWithEvidence: number[]; available: number[] }[]
  budgets: Record<
    number,
    {
      candidate: Count
      model43: Count
      lastMargin: Count
      costOnly: Count
      vsFlat: Pair
      vs43: Pair
      folds: { target: string; count: number; events: number; metrics: Record<string, Count> }[]
    }
  >
}
type Followup = Study & {
  newDocuments: number
  documentsWithText: number
  changed: number
  transitions: Record<number, { differentFromCostOnly: number }>
}
function ExpenseStudy({ original, followup }: { original: Study; followup?: Followup }) {
  const [expanded, show] = useState(false)
  const extra = expanded ? followup : undefined
  const data = extra || original
  function download() {
    writeCSV(extra ? 'additional-calls-quarterly' : 'original-expense-study-quarterly', [
      [
        'sample',
        'target',
        'budget',
        'method',
        'selected',
        'observed',
        'hits',
        'precision_pct',
        'text_rows',
        'input_price_rows',
      ],
      ...[20, 30].flatMap((p) =>
        data.budgets[p].folds.flatMap((f, i) =>
          Object.entries({
            risk: 'Expense experiment',
            legacy: 'Signals 4.3',
            flat: 'Last margin',
            repeat: 'Without added language feature',
          }).map(([k, name]) => {
            const m = f.metrics[k]
            return [
              extra ? 'same firms plus calls' : 'first test',
              f.target,
              p,
              name,
              m.selected,
              m.reviewed,
              m.hits,
              m.reviewed ? (100 * m.hits) / m.reviewed : null,
              ...data.folds[i].testWithEvidence,
            ]
          }),
        ),
      ),
    ])
  }
  const active = (i: number) => data.folds.filter((f) => f.enabled[i]).length
  const textRows = data.folds.reduce((s, f) => s + (f.enabled[0] ? f.testWithEvidence[0] : 0), 0)
  return (
    <section className="expenseStudy">
      <div className="row spread wrap">
        <h2>Expense changes and call language</h2>
        <button className="button small" onClick={download}>
          <Download size={14} />
          Quarterly CSV
        </button>
      </div>
      {followup && (
        <div className="row wrap studyTabs">
          <button className="button small" aria-pressed={!expanded} onClick={() => show(false)}>
            Original test
          </button>
          <button className="button small" aria-pressed={expanded} onClick={() => show(true)}>
            Extra calls · same firms
          </button>
        </div>
      )}
      <p>
        {data.companies} of {original.selected} selected companies qualified across{' '}
        {data.folds.length} historical quarters. {data.known} of {data.rows} predictions have a
        reported outcome. Each model ranked the same firms before matching results. Cells show
        precision and hits per observed case.
      </p>
      <p className="trialNote">
        {extra ? (
          <>
            Follow-up after seeing results · {extra.newDocuments} additional documents yielded
            eligible passages for {textRows} predictions. {extra.changed} ranks changed. This
            comparison reuses the same outcomes.
          </>
        ) : textRows === 0 ? (
          'No call passages were available for these companies in the original archive. This test cannot establish whether the language feature helps.'
        ) : (
          <>Call passages were available for {textRows} predictions.</>
        )}
      </p>
      <div className="labOverflow" tabIndex={0} role="region" aria-label="Scrollable data table">
        <table>
          <thead>
            <tr>
              <th>Review</th>
              <th>Experiment</th>
              <th>Without new text¹</th>
              <th>Signals 4.3</th>
              <th>Last margin</th>
              <th>vs last margin</th>
            </tr>
          </thead>
          <tbody>
            {[20, 30].map((p) => {
              const b = data.budgets[p]
              return (
                <tr key={p}>
                  <th>Top {p}%</th>
                  {[b.candidate, b.costOnly, b.model43, b.lastMargin].map((c, i) => (
                    <td key={i}>
                      {rate(c)}
                      <small>
                        {c.hits} / {c.reviewed}
                      </small>
                    </td>
                  ))}
                  <td>
                    {num(b.vsFlat.delta, ' pp', 2)}
                    <small>
                      {b.vsFlat.wins} wins · {b.vsFlat.losses} losses
                    </small>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <b>
        {extra
          ? 'Exploratory comparison · original ranks retained'
          : data.pass
            ? 'Historical criteria met · prospective test still required'
            : 'Consistent improvement unproven · original ranks retained'}
      </b>
      <details>
        <summary>What did the AI contribute?</summary>
        <p>
          ¹ This version adds expense changes to Signals 4.3 and leaves out the new language
          feature. The experiment also compares dated call passages to descriptions of cost pressure
          and relief. This feature qualified in {active(0)} quarters and was available for{' '}
          {textRows} test rows. Direct input prices qualified in {active(1)} quarters. Each text
          feature requires 40 earlier examples across 12 issuers.
        </p>
        {extra && (
          <p>
            Compared with the version without the new language feature,{' '}
            {extra.transitions[20].differentFromCostOnly} rows changed selection at 20% and{' '}
            {extra.transitions[30].differentFromCostOnly} at 30%. All versions use the original data
            available to Signals 4.3 in this comparison.
          </p>
        )}
        <p>
          Holding out firms tests new issuers during familiar dates. The industry tags and filing
          history are reconstructed. The intervals below resample entire quarters and may be wide.
        </p>
        {[20, 30].map((p) => {
          const b = data.budgets[p]
          const interval = (x: Pair) =>
            x.interval
              ? x.interval.map((v) => num(v, '', 2)).join(' to ') + ' pp'
              : 'Insufficient quarters'
          return (
            <p key={p}>
              Top {p}% · 95% range vs last margin {interval(b.vsFlat)} · vs 4.3 {interval(b.vs43)}
            </p>
          )
        })}
      </details>
    </section>
  )
}
function EvidenceNotes({ sources }: { sources: CostSources }) {
  const { hits, documents } = sources
  const name = (k: string) => (k === 'annual' ? 'Annual report' : 'Earnings call')
  return (
    <details className="sourceNotes" open={!!hits.length}>
      <summary>
        {hits.length
          ? 'AI cost review · ' + hits.length + ' source passage' + (hits.length === 1 ? '' : 's')
          : 'Cost documents · ' + documents.length}
      </summary>
      {hits.length > 0 && (
        <small>
          MiniLM ranked these passages. Confirm who buys the material and whether the cost is
          hedged. These notes have no effect on the saved forecast.
        </small>
      )}
      {hits.map((h) => (
        <article key={h.link + h.page + h.keys.join()}>
          <div className="row spread wrap">
            <b>{h.keys.join(' · ')}</b>
            <small>
              {h.caution
                ? 'Check context or hedging'
                : h.direct
                  ? 'Possible input purchase'
                  : 'Context only'}
            </small>
          </div>
          <p>“{h.body}”</p>
          <div className="row wrap">
            {link(h.link + '#page=' + h.page, name(h.kind) + ' · page ' + h.page)}
            <small>
              {h.speaker && h.speaker + ' · '}
              {clock(h.stamp)}
            </small>
          </div>
          {h.price && (
            <small>
              {link(
                h.price.link + '#page=' + h.price.page,
                h.price.name + ' · ' + num(h.price.move),
              )}{' '}
              over three monthly prices. Currency, sourcing and contract terms may differ.
            </small>
          )}
        </article>
      ))}
      {documents
        .filter((d) => !hits.some((h) => h.link === d.link))
        .map((d) => (
          <p key={d.link}>
            {link(d.link, name(d.kind) + ' · ' + fmt(new Date(d.stamp).toISOString()))} ·{' '}
            {d.state === 'no match' || d.state === 'evidence'
              ? 'No retained input passage'
              : d.state === 'manual'
                ? 'Manual check needed'
                : d.state === 'changed'
                  ? 'Document changed · excluded'
                  : d.state === 'retry'
                    ? 'Retry scheduled'
                    : 'Waiting for review'}
          </p>
        ))}
    </details>
  )
}
function Checks({ v }: { v: NonNullable<Feed['validation']> }) {
  const [dev, setDev] = useState(false)
  const t = dev ? v.development : v.transfer,
    c = t.coverage
  return (
    <div className="sigCheck">
      <div className="row spread wrap">
        <h2>Did the extra information help?</h2>
        <div className="auditSwitch">
          <label>
            Sample
            <select
              aria-label="Signal test set"
              value={dev ? 'dev' : 'held'}
              onChange={(e) => setDev(e.target.value === 'dev')}
            >
              <option value="held">Fresh companies</option>
              <option value="dev">Development</option>
            </select>
          </label>
        </div>
      </div>
      <p>
        {dev
          ? 'Used for model design.'
          : 'Excluded from fitting and model selection. Dates overlap development.'}{' '}
        {c.issuers} ranked companies · {c.known} observed of {c.total} forecasts · {t.events} drops
        · {t.quarters} quarters.
      </p>
      <div className="labOverflow" tabIndex={0} role="region" aria-label="Scrollable data table">
        <table>
          <thead>
            <tr>
              {[
                'Review',
                '4.3 signals',
                '4.2 seasonal',
                'Last margin',
                '4.3 vs flat',
                '95% range vs flat',
                'Win / tie / loss',
              ].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[20, 30, 5, 10].map((p) => {
              const b = t.budgets[p],
                d = b.metrics.flat
              return (
                <tr key={p}>
                  <td>
                    Top {p}%{p < 20 ? ' · secondary' : ''}
                  </td>
                  {[b.candidate, b.seasonal, b.flat].map((x, i) => (
                    <td key={i}>
                      <b>{rate(x)}</b>
                      <small>
                        {x.hits} / {x.reviewed}
                      </small>
                    </td>
                  ))}
                  <td>{num(d.delta, ' pp', 2)}</td>
                  <td>
                    {d.interval
                      ? d.interval.map((v) => num(v, '', 2)).join(' to ') + ' pp'
                      : 'Insufficient quarters'}
                  </td>
                  <td>
                    {d.wins} / {d.ties} / {d.losses}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="auditDelta">
        <b>
          {v.transfer.pass && v.transfer.additional
            ? 'Historical criteria met · prospective results pending'
            : 'Experimental ranking · consistent advantage unproven'}
        </b>
        <p>
          At both 20% and 30%, the trial requires more hits, higher precision, more winning quarters
          than losses and a positive lower bound against each reference. Missing results stay
          outside the precision denominator. The intervals resample whole quarters.
        </p>
      </div>
      <h2>Evidence available at prediction time</h2>
      <div className="sigCoverage">
        {Object.entries({
          commodity: 'Commodity',
          guidance: 'Outlook candidate',
          peers: 'Sector peers',
          market: 'Prices',
          news: 'Announcements',
        }).map(([k, title]) => (
          <div key={k}>
            <span>{title}</span>
            <b>
              {c[k]} / {c.total}
            </b>
            <div>
              <i style={{ width: (100 * c[k]) / c.total + '%' }} />
            </div>
          </div>
        ))}
      </div>
      <details>
        <summary>Remove one input group at a time</summary>
        <p>
          Change in caught drops when each group is removed from the fitted ranking. A negative
          value means fewer hits without that group. This is a sensitivity check with fixed weights.
        </p>
        <div className="labOverflow" tabIndex={0} role="region" aria-label="Scrollable data table">
          <table>
            <thead>
              <tr>
                <th>Group omitted</th>
                <th>Top 20%</th>
                <th>Top 30%</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(t.sensitivity).map(([k, a]) => (
                <tr key={k}>
                  <td>{explain[k]}</td>
                  {a.map((r, i) => (
                    <td key={i}>{num(r.hits - t.budgets[i ? 30 : 20].candidate.hits, '', 0)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <small>
        Sealed historical evaluation · {clock(v.tested)} · reconstructed from published records.
        Later revisions to exchange metadata may affect the comparison.
      </small>
    </div>
  )
}
function Notices({ list }: { list: Notice[] }) {
  return (
    <div>
      {list.map((x, i) => (
        <div className="sigNews" key={i}>
          <small>
            {clock(x.stamp)} · {x.kind}
          </small>
          {link(x.link, x.body.slice(0, 178))}
          {x.quote && (
            <p>
              Outlook candidate · page {x.quote.page} · {x.quote.body}
            </p>
          )}
        </div>
      ))}
    </div>
  )
}
function Stress({ r, c }: { r: Row; c: Measurement }) {
  const [share, set] = useState(0)
  if (!r.origin || c.sign !== 1) return null
  const costChange = (share * c.move) / 100
  const after = r.origin.margin - costChange
  return (
    <details>
      <summary>Stress-test the input cost</summary>
      <label className="sigSlide">
        Exposed spend as % of sales · {share}%
        <input
          type="range"
          aria-label="Exposed share"
          min={0}
          max={90}
          step={1}
          value={share}
          onChange={(e) => set(+e.target.value)}
        />
      </label>
      <p aria-live="polite">
        {share ? (
          <>
            At unchanged sales, the price move changes expense by{' '}
            {num((r.origin.sales * costChange) / 100, ' crore', 2)} INR. The resulting margin is{' '}
            <b>{after.toFixed(2)}%</b>, {num(after - r.threshold, ' pp', 2)} vs trigger.
          </>
        ) : (
          'Choose an assumed unhedged cost share.'
        )}
      </p>
      <small>
        Illustration using the prior quarter, full cost transmission and no currency or volume
        change. Does not change the forecast.
      </small>
    </details>
  )
}
function ForwardScore({ rows, budget }: { rows: Row[]; budget: number }) {
  const known = rows.filter((r) => r.observed != null)
  const capacity = Math.ceil((rows.length * budget) / 100)
  const stats = (key: keyof Row['ranks']) => {
    const selected = known.filter((r) => r.ranks[key] <= capacity)
    return {
      selected: capacity,
      reviewed: selected.length,
      hits: selected.filter((r) => r.observed).length,
    }
  }
  return (
    <details className="sigSources">
      <summary>
        Prospective results · {known.length} of {rows.length} confirmed · top {budget}%
      </summary>
      <p>
        Saved before quarter close. Each list has {capacity} review slots. Only a matching original
        NSE filing published after capture counts. Open cases can change the result.
      </p>
      <div className="labOverflow" tabIndex={0} role="region" aria-label="Scrollable data table">
        <table>
          <thead>
            <tr>
              <th>Method</th>
              <th>Hits</th>
              <th>Observed</th>
              <th>Waiting</th>
              <th>Precision</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ['risk', 'Signals · 4.3'],
                ['legacy', 'Seasonal · 4.2'],
                ['flat', 'Last margin'],
              ] as const
            ).map(([k, name]) => {
              const a = stats(k)
              return (
                <tr key={k}>
                  <td>{name}</td>
                  <td>{a.hits}</td>
                  <td>{a.reviewed}</td>
                  <td>{capacity - a.reviewed}</td>
                  <td>{rate(a)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <small>
        All methods here share the 4.3 capture. Earlier cohorts are available in Results monitor.
      </small>
    </details>
  )
}
const complete = (r: Row) =>
  Boolean(
    r.factors.pressure &&
    r.factors.commodity &&
    r.factors.guidance &&
    (r.factors.prices || r.factors.count),
  )
const attributed = (r: Row) => r.attribution?.state === 'roster match'
function exportCoverage(rows: Row[]) {
  writeCSV('evidence-review', [
    [
      'ticker',
      'bse_code',
      'target',
      'rank_at_capture',
      'evidence_cutoff',
      'view',
      'four_types',
      'industry',
      'source',
      'industry_document',
      'peer_count',
      'peer_median_change_pp',
      'commodity',
      'basis',
      'price_change_pct',
      'price_document',
      'outlook_status',
      'speaker',
      'roster_match',
      'transcript',
      'page',
      'market_window',
      'notices',
      'issuer_link_used',
      'presentation',
      'slide',
      'blocked_records',
      'dated_number_candidate',
      'peers_by_issuer',
      'input_mention',
      'input_page',
      'commodity_industry_source',
      'identifier_evidence',
      'same_passage_also_filed_by',
      'other_call_url',
      'ai_source_count',
      'ai_materials',
      'ai_direct_candidate',
      'ai_sources_with_pages',
      'input_filing',
      'prior_cost_filing',
      'trigger_reference',
      'cost_up_margin_down',
      'cost_line',
      'cost_change_pp',
      'peer_median_cost_change_pp',
      'cost_gap_pp',
      'comparison_members',
    ],
    ...rows.map((r) => {
      const f = r.factors,
        a = r.review
      return [
        r.ticker,
        r.code,
        r.target,
        r.ranks.risk,
        new Date(r.cutoff).toISOString(),
        a ? 'rechecked' : 'saved',
        complete(r),
        f.sector,
        a?.classification?.type,
        f.industrySource,
        f.pressure?.n,
        f.pressure?.margin,
        f.commodity?.name,
        f.commodity?.tier,
        f.commodity?.move,
        f.commodity?.link,
        f.state,
        r.attribution?.speaker,
        attributed(r),
        f.guidance?.link,
        f.guidance?.page,
        f.prices?.to,
        f.count,
        a?.viaIssuer,
        a?.deck?.link,
        a?.deck?.lead?.page,
        a?.blocked,
        a?.quantified,
        f.pressure?.issuerPeers,
        f.commodity?.input?.link,
        f.commodity?.input?.page,
        a?.proxyLabel?.source,
        a?.issuerProof?.source,
        a?.shared?.join(' '),
        a?.callSource?.link,
        a?.sources?.hits.length,
        a?.sources?.hits.map((x) => x.keys.join(' / ')).join(' | '),
        a?.sources?.hits.some((x) => x.direct),
        a?.sources?.hits.map((x) => x.link + '#page=' + x.page).join(' | '),
        r.source,
        a?.costPrior?.link,
        r.reference,
        a?.comparison?.pressure,
        a?.comparison?.label,
        a?.comparison?.company,
        a?.comparison?.peer,
        a?.comparison?.gap,
        a?.comparison?.members.join(' '),
      ]
    }),
  ])
}
function Coverage({
  review,
  live,
  toggle,
  choose,
}: {
  review: Review
  live: boolean
  toggle: (x: boolean) => void
  choose: (v: string) => void
}) {
  const a = review.before,
    b = review.after
  return (
    <section className="coverageBox">
      <div className="row spread wrap">
        <h2>Evidence coverage</h2>
        <div className="row wrap">
          <button className="button small" aria-pressed={live} onClick={() => toggle(true)}>
            Rechecked
          </button>
          <button className="button small" aria-pressed={!live} onClick={() => toggle(false)}>
            At capture
          </button>
        </div>
      </div>
      <p>
        {live
          ? 'Later checks use documents published by the original cutoff. Saved ranks stay fixed.'
          : 'Showing the original model inputs. Speaker annotations were checked later.'}
      </p>
      <div className="coverageCounts">
        {(
          [
            ['All four types', 'four', 'allfour'],
            ['Speaker matched, all four', 'matchedFour', 'matchedFour'],
            ['Commodity proxies', 'commodity', 'commodity'],
            ['Outlook candidates', 'guidance', 'quote'],
            ['Sector peers', 'pressure', 'peers'],
            ['Prices or notices', 'market', 'developments'],
          ] as const
        ).map(([name, k, key]) => (
          <button key={k} onClick={() => choose(key)}>
            <span>{name}</span>
            <b>
              {live ? (
                <>
                  <del>{a[k]}</del> → {b[k]}
                </>
              ) : (
                a[k]
              )}
            </b>
            <span className="coverageTrack" aria-hidden="true">
              <i
                style={{
                  width:
                    Math.min(100, (100 * (live ? b[k] : a[k])) / Math.max(review.rows.length, 1)) +
                    '%',
                }}
              />
            </span>
          </button>
        ))}
      </div>
      {live && b.costComparison > 0 && (
        <p>
          <button className="text" onClick={() => choose('costAndMargin')}>
            {b.costAndMargin} companies with rising costs and falling margins{' '}
            <ArrowUpRight size={14} />
          </button>{' '}
          · A cost rose by at least ₹1 per ₹100 of sales above the peer change. Margin fell at least
          2 points and did worse than peers. {b.costComparison} companies compared.
        </p>
      )}
      {live && b.reviewedReports + b.reviewedCalls > 0 && (
        <p>
          <button className="text" onClick={() => choose('aiSources')}>
            AI cost review · {b.sourceHits} companies <ArrowUpRight size={14} />
          </button>{' '}
          · Checked annual reports for {b.reviewedReports} companies and calls for {b.reviewedCalls}
          . These passages are separate from the four inputs.
        </p>
      )}
      <details>
        <summary>How strong is the evidence?</summary>
        <p>
          Each count is out of {a.companies} companies. A call passage may be an analyst remark.
          Speaker matching checks names against management titles automatically. It cannot verify
          the scope of guidance.
        </p>
        <p>
          After rechecking, {b.indirect} proxies are indirect upstream comparisons. {b.industryFour}{' '}
          companies have all four types with a speaker match and without an upstream proxy.{' '}
          {b.exactFour} of those also avoid alternate identifiers and passages repeated across
          companies.{' '}
          <button
            className="text"
            onClick={() => {
              toggle(true)
              choose('strict')
            }}
          >
            Review this group <ArrowUpRight size={14} />
          </button>
        </p>
        <p>
          {b.quantified} speaker-matched passages mention both a number and a time period. Check
          whether the figure is a target or a past result.{' '}
          <button
            className="text"
            onClick={() => {
              toggle(true)
              choose('quantified')
            }}
          >
            See dated figures <ArrowUpRight size={14} />
          </button>
        </p>
        <p>
          {b.issuerLinks} use corroborated issuer matches. {b.noTranscript} have no matching call
          and {b.pending} are waiting for text. {b.slides} have a presentation. Slide leads and
          reported cost changes are separate from the four types.
        </p>
        {!!review.unavailable && (
          <p role="status">
            {review.unavailable} company records could not be reconciled. Their original inputs are
            shown.
          </p>
        )}
      </details>
    </section>
  )
}
function Facts({ r }: { r: Row }) {
  const f = r.factors,
    p = f.pressure,
    c = f.commodity,
    m = f.prices,
    g = f.guidance
  return (
    <div className="sigDetail" key={r.code}>
      <div className="row spread wrap">
        <h2>
          <a className="mwRef" href={'#history/' + r.code}>
            {r.ticker} <ArrowUpRight size={16} />
          </a>
          {f.sector || 'Industry unavailable'}
        </h2>
        <b>Trigger ≤ {r.threshold.toFixed(2)}%</b>
      </div>
      <p>
        Ranks for {fmt(r.target)} · Signals #{r.ranks.risk} · Seasonal #{r.ranks.legacy} · Last
        margin #{r.ranks.flat} of {r.eligible}. {link(r.source, 'Input filing')} ·{' '}
        {link(r.reference, 'Trigger reference')}
      </p>
      {r.review?.driver && (
        <p className="costObservation">
          <b>From the accounts</b> · {costChange(r.review.driver)}{' '}
          <a href={'#history/' + r.code}>Inspect costs ↗</a>{' '}
          {r.review.costPrior &&
            link(r.review.costPrior.link, 'Compare with ' + fmt(r.review.costPrior.end))}
        </p>
      )}
      {r.review?.comparison && (
        <details className="sigWhy">
          <summary>
            {r.review.comparison.label} · {num(r.review.comparison.gap, ' pp')} vs peers
          </summary>
          <p>
            {r.ticker} spent ₹{r.review.comparison.current.toFixed(2)} per ₹100 of sales, compared
            with ₹{r.review.comparison.previous.toFixed(2)} a year earlier. Change · {r.ticker}{' '}
            {num(r.review.comparison.company, ' pp')} · median of{' '}
            {r.review.comparison.members.length} peers {num(r.review.comparison.peer, ' pp')}. A
            positive gap means this cost took up more of sales relative to peers.
          </p>
          <small>
            Same line in both years. We show the largest gap among rising costs at least one point
            above peers, otherwise the largest absolute difference. Check changes in sales as well
            as expenses.
          </small>
          <p>{r.review.comparison.members.join(' · ')}</p>
        </details>
      )}
      {r.review?.sources && <EvidenceNotes sources={r.review.sources} key={r.code} />}
      {r.review?.issuerProof && (
        <small>
          Issuer match · {r.review.issuerProof.isin} and {r.review.issuerProof.current} share an
          issuer code, company name and ticker.{' '}
          {link(r.review.issuerProof.source, 'NSE identifier record')}
        </small>
      )}
      {!!r.review?.blocked && (
        <small>
          {r.review.blocked} announcement records excluded because the identifiers could not be
          reconciled.
        </small>
      )}
      <details className="sigWhy">
        <summary>
          What moved the ranking? ·{' '}
          {r.ranks.risk === r.ranks.legacy
            ? 'Same position as 4.2'
            : Math.abs(r.ranks.legacy - r.ranks.risk) +
              (Math.abs(r.ranks.legacy - r.ranks.risk) === 1 ? ' place ' : ' places ') +
              (r.ranks.risk < r.ranks.legacy ? 'higher' : 'lower') +
              ' than 4.2'}
        </summary>
        <p>
          This explanation uses the inputs saved at capture. Positive adjustments increase review
          priority. The final rank also depends on how other companies move. The model learns from
          both observed signals and missing coverage.
        </p>
        {Object.entries(r.parts).map(([key, x]) => (
          <div className="sigPart" key={key}>
            <span>{explain[key]}</span>
            <div>
              <i
                style={{
                  width:
                    (Math.abs(x) * 49) / Math.max(0.001, ...Object.values(r.parts).map(Math.abs)) +
                    '%',
                  background: x < 0 ? 'var(--green)' : 'var(--violet)',
                  [x < 0 ? 'right' : 'left']: '50%',
                }}
              />
            </div>
            <b>{num(x, '', 3)}</b>
          </div>
        ))}
      </details>
      <div className="sigGrid">
        <article>
          <h2>
            <Boxes /> Commodity exposure
          </h2>
          {c ? (
            <>
              <strong>
                {c.name} · {num(c.move)}
              </strong>
              <p>
                {c.base} → {c.previous} → {c.price} {c.unit} over three monthly observations ending{' '}
                {fmt(c.month + '-01')}. {c.sign === 1 ? 'Input cost' : 'Producer price'} proxy based
                on {c.tier === 'mentioned' ? 'a cost reference in the call' : 'industry'}.
              </p>
              {link(c.link + '#page=' + c.page, 'World Bank price sheet')}
              {c.why && (
                <small className={c.tier === 'upstream' ? 'sigUnverified' : ''}>
                  {c.tier === 'upstream' ? 'Indirect comparison · ' : ''}
                  {c.why}
                </small>
              )}
              {r.review?.proxyLabel &&
                link(r.review.proxyLabel.source, c.industry + ' · industry source')}
              {c.input && (
                <details>
                  <summary>Read the cost reference</summary>
                  <p>
                    {c.input.speaker} · “{c.input.body}”
                  </p>
                  {link(c.input.link + '#page=' + c.input.page, 'Source page ' + c.input.page)}
                </details>
              )}
              <small>Actual contracts, hedges and currency conversion are unknown.</small>
              {c.tier !== 'upstream' && <Stress r={r} c={c} key={r.code + c.name} />}
            </>
          ) : (
            <p>
              {!f.sector
                ? 'No verified industry or usable commodity reference.'
                : 'No supported commodity for this industry with a recent price. Check the reported cost breakdown instead.'}
            </p>
          )}
        </article>
        <article>
          <h2>
            <FileText /> Management outlook
          </h2>
          {g ? (
            <>
              <strong>{g.topic} · review candidate</strong>
              {r.review?.quantified && <small>Number and time period detected · check scope</small>}
              {r.review?.shared && (
                <small className="sigUnverified">
                  The same passage appears for {r.review.shared.join(', ')}. Check which group
                  company it covers.
                </small>
              )}
              {r.attribution?.state === 'roster match' ? (
                <small className="sigVerified">
                  Speaker matched · {r.attribution.speaker}
                  {r.attribution.title
                    ? ', ' +
                      r.attribution.title.replace(
                        /(executive|joint|deputy|vice|group|senior|global|non|managing|whole|time)(?=[a-z])/gi,
                        '$1 ',
                      )
                    : ''}
                </small>
              ) : (
                <small className="sigUnverified">
                  Unverified speaker{r.attribution?.speaker ? ' · ' + r.attribution.speaker : ''}.
                  This may be an analyst remark.
                </small>
              )}
              <p>“{g.body}”</p>
              {r.attribution?.context && (
                <details>
                  <summary>Read preceding context</summary>
                  <p>{r.attribution.context}</p>
                </details>
              )}
              {link(g.link + '#page=' + g.page, 'Transcript · page ' + g.page)}
              <small>
                Published {clock(g.stamp)}. Check scope and time horizon. Speaker checks were added
                after scoring.
              </small>
            </>
          ) : (
            <p>
              {f.state === 'pending'
                ? 'Transcript awaiting extraction.'
                : f.state === 'review'
                  ? 'Transcript needs manual review.'
                  : f.state === 'no match'
                    ? 'No qualifying forward-looking passage found.'
                    : 'No matching transcript for this window.'}
            </p>
          )}
          {r.review?.callSource && (
            <small>
              {link(r.review.callSource.link, 'Inspect the original call filing')}{' '}
              {r.review.callSource.viaIssuer ? '· Issuer-level match' : ''}
            </small>
          )}
          {r.review?.deck && (
            <details className="deckReview">
              <summary>
                Investor presentation {r.review.deck.lead ? '· possible target' : ''}
              </summary>
              <small>
                {clock(r.review.deck.stamp)} · Separate from call guidance.{' '}
                {r.review.deck.viaIssuer ? 'Issuer-level identifier match.' : ''}
              </small>
              {r.review.deck.lead && <p>…{r.review.deck.lead.body}…</p>}
              {link(
                r.review.deck.link + (r.review.deck.lead ? '#page=' + r.review.deck.lead.page : ''),
                r.review.deck.lead ? 'Check slide ' + r.review.deck.lead.page : 'Open presentation',
              )}
            </details>
          )}
          {r.history.length > 0 && (
            <details>
              <summary>Compare other call passages ({r.history.length})</summary>
              <small>
                Additional evidence from the growing archive. These passages do not change the saved
                score.
              </small>
              {r.history.map((q) => (
                <div className="sigNews" key={q.link + q.stamp}>
                  <small>
                    {clock(q.stamp)} · {q.topic}
                  </small>
                  <p>{q.body}</p>
                  {link(q.link + '#page=' + q.page, 'Page ' + q.page)}
                </div>
              ))}
            </details>
          )}
        </article>
        <article>
          <h2>
            <Factory /> Sector cost pressure
          </h2>
          {p ? (
            <>
              <strong>{num(p.margin, ' pp')} median margin change</strong>
              <p>
                {r.ticker} moved {num(-r.repeat, ' pp')}, {num(-r.repeat - p.margin, ' pp')}{' '}
                relative to peers.
              </p>
              <p>
                {p.n} other companies · year over year. Inputs as a share of sales{' '}
                {num(p.inputs, ' pp')}. Staff costs {num(p.staff, ' pp')}. Sales growth{' '}
                {num(p.growth)}.
              </p>
              <details>
                <summary>Inspect the peer group</summary>
                {!!p.issuerPeers && (
                  <small>{p.issuerPeers} peers use a corroborated issuer match.</small>
                )}
                <p>{p.members.join(' · ')}</p>
              </details>
            </>
          ) : (
            <p>
              Needs a dated industry and three other eligible companies reporting on the same basis.
            </p>
          )}
          {r.review?.conflict && <small>Conflicting portfolio labels were excluded.</small>}
          {f.industrySource &&
            link(
              f.industrySource,
              r.review?.classification?.type === 'Fund filing'
                ? 'Industry from portfolio · ' + r.review.classification.documents + ' filings'
                : 'NSE industry record',
            )}
        </article>
        <article>
          <h2>
            <Activity /> Between filings
          </h2>
          {m ? (
            <>
              <strong>{num(m.move)} market move</strong>
              <p>
                {link(m.startLink, m.from)} → {link(m.link, m.to)}. Post-release move {num(m.after)}{' '}
                · turnover {m.activity == null ? '—' : m.activity.toFixed(2) + '×'} typical.
              </p>
              <small>Sampled NSE closes since quarter end, unadjusted for corporate actions.</small>
            </>
          ) : (
            <p>Insufficient comparable market sessions or an unusually large price gap.</p>
          )}
          <details>
            <summary>{f.count} related developments after the filing</summary>
            <Notices list={f.news} />
            {f.count > 10 && <small>Showing the latest 10</small>}
          </details>
        </article>
      </div>
      <div className="sigAfter">
        <h2>
          <Building2 /> Since the forecast
        </h2>
        <p>
          These updates cannot change the saved ranks.{' '}
          {r.latestPrice
            ? 'Last archived close ₹' +
              r.latestPrice.close.toFixed(2) +
              ' on ' +
              r.latestPrice.day +
              '. '
            : ''}
          {r.currentProxy &&
            (!r.review || r.currentProxy.name === c?.name) &&
            r.currentProxy.month !== c?.month &&
            link(r.currentProxy.link, 'New commodity release')}
          {r.result &&
            link(
              r.result,
              (r.observed ? 'Trigger reached' : 'Above trigger') +
                ' · ' +
                r.actual?.toFixed(2) +
                '%',
            )}
        </p>
        {r.since.length ? (
          <Notices list={r.since} />
        ) : (
          <small>No new matched disclosures in the monitored categories.</small>
        )}
      </div>
    </div>
  )
}
export function Signals({
  section,
  budget,
  watched,
}: {
  section: string
  budget: number
  watched: Set<string>
}) {
  const [tick, reload] = useState(0),
    [query, search] = useState(''),
    [scope, filter] = useState('all'),
    [recheck, toggle] = useState(true),
    [code, pick] = useState(section.split('/')[2] || ''),
    [test, setTest] = useState(false)
  useEffect(() => {
    const timer = setInterval(() => reload((t) => t + 1), 60000)
    return () => clearInterval(timer)
  }, [])
  const req = useData<Feed>('signals?v=' + tick, true),
    d = req.data || req.previous
  if (!d) return <State {...req} />
  const review = d.review
  const ordered = d.rows
    .map((r, i) => {
      const addition = recheck && review?.rows[i]
      if (!addition || addition.code !== r.code) return r
      return {
        ...r,
        review: addition,
        attribution: addition.attribution,
        factors: { ...addition.factors, prices: r.factors.prices },
      }
    })
    .sort((a, b) => a.ranks.risk - b.ranks.risk)
  const rows = ordered.filter((x) => {
    const n = Math.ceil((x.eligible * budget) / 100)
    return (
      (x.ticker + ' ' + x.code + ' ' + (x.factors.sector || ''))
        .toLowerCase()
        .includes(query.toLowerCase().trim()) &&
      (scope === 'all' ||
        (scope === 'top' && x.ranks.risk <= n) ||
        (scope === 'watch' && watched.has(x.code)) ||
        (scope === 'disagree' && x.ranks.risk <= n !== x.ranks.flat <= n) ||
        (scope === 'new' && x.since.length) ||
        (scope === 'confirmed' && x.observed != null) ||
        (scope === 'triggered' && x.observed === true) ||
        (scope === 'quote' && x.factors.guidance) ||
        (scope === 'commodity' && x.factors.commodity) ||
        (scope === 'peers' && x.factors.pressure) ||
        (scope === 'developments' && (x.factors.prices || x.factors.count)) ||
        (scope === 'matchedFour' && complete(x) && attributed(x)) ||
        (scope === 'quantified' && x.review?.quantified) ||
        (scope === 'aiSources' && x.review?.sources?.hits.length) ||
        (scope === 'aiDirect' && x.review?.sources?.hits.some((h) => h.direct)) ||
        (scope === 'annualSources' &&
          x.review?.sources?.documents.some((d) => d.kind === 'annual')) ||
        (scope === 'costWatch' && x.review?.comparison?.watch) ||
        (scope === 'costAndMargin' && x.review?.comparison?.pressure) ||
        (scope === 'costCompare' && x.review?.comparison) ||
        (scope === 'mentioned' && x.factors.commodity?.tier === 'mentioned') ||
        (scope === 'strict' &&
          complete(x) &&
          !x.review?.shared?.length &&
          attributed(x) &&
          !x.factors.pressure?.issuerPeers &&
          x.factors.commodity?.tier !== 'upstream' &&
          !x.review?.viaIssuer) ||
        (scope === 'slide' && x.review?.deck) ||
        (scope === 'missing' && !complete(x)) ||
        (scope === 'unverified' && x.factors.guidance && !attributed(x)) ||
        (scope === 'roster' && x.attribution?.state === 'roster match') ||
        (scope === 'allfour' &&
          x.factors.guidance &&
          x.factors.commodity &&
          x.factors.pressure &&
          (x.factors.prices || x.factors.count)))
    )
  })
  const requested = section.split('/')[2]
  const missing = requested && !ordered.some((x) => x.code === requested)
  const active = rows.find((x) => x.code === code) || rows[0],
    r = ordered[0]
  const issues = Object.entries(d.issues || {})
  return (
    <section className="panel labTest sig">
      <div className="row spread wrap">
        <h2>
          <Activity /> Earnings signals
        </h2>
        <div className="row wrap">
          <button className="button small" aria-pressed={!test} onClick={() => setTest(false)}>
            Company signals
          </button>
          <button className="button small" aria-pressed={test} onClick={() => setTest(true)}>
            Unseen test
          </button>
          <button
            aria-label="Refresh signals"
            className="button small"
            onClick={() => reload((t) => t + 1)}
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </div>
      {req.error && <p role="alert">Refresh failed. Showing the last available snapshot.</p>}
      {missing && r && (
        <p role="status">
          No saved signal forecast for BSE {requested}.{' '}
          <a href={'#history/' + requested}>Return to company earnings</a> or{' '}
          <a href="#history/signals">browse covered companies</a>.
        </p>
      )}
      {test ? (
        d.validation ? (
          <>
            {d.study && <ExpenseStudy original={d.study} followup={d.followup} />}
            <Checks v={d.validation} />
          </>
        ) : (
          <p>Waiting for a sealed company test.</p>
        )
      ) : missing && r ? null : (
        <>
          <p>
            {r
              ? ordered.length +
                ' saved forecasts. This experimental ranking adds costs, earnings calls and market activity to the seasonal model. Ranks can differ from Home.'
              : 'Collecting eligible original filings and dated evidence.'}
          </p>
          {review && (
            <Coverage
              review={review}
              live={recheck}
              toggle={(v) => {
                toggle(v)
                filter('all')
              }}
              choose={(v) => {
                search('')
                filter(v)
              }}
            />
          )}
          <details className="sigSources">
            <summary>
              {issues.length ? issues.length + ' collectors delayed' : 'Collection status'} ·{' '}
              {d.stats.reports || 0} commodity sheets · {d.stats.transcripts || 0} transcripts
              checked · {d.stats.sessions || 0} market sessions · {d.stats.events || 0} classified
              notices
            </summary>
            {r && (
              <p>
                Evidence through {clock(r.cutoff)} · captured {clock(r.captured)}. A drop of at
                least 2 percentage points from a year earlier triggers the warning. Save monitoring
                in <a href="#alerts">Alerts</a> for new NSE notices and industry proxy moves of at
                least 10% across three monthly prices.
              </p>
            )}
            {Object.entries(d.times).map(([k, t]) => (
              <small key={k}>
                {k} · last check {clock(t)}
              </small>
            ))}
            {issues.map(([k, v]) => (
              <p key={k}>
                {k} · {v}
              </p>
            ))}
            {d.latestSheet &&
              link(
                d.latestSheet.url,
                'Latest commodity observations · ' + fmt(d.latestSheet.month + '-01'),
              )}
          </details>
          {r && (
            <>
              <ForwardScore rows={ordered} budget={budget} />
              <div className="labToolbar">
                <label className="deskSearch">
                  <Search />
                  <input
                    aria-label="Signal company search"
                    placeholder="Ticker, industry or code"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                <select
                  aria-label="Evidence filter"
                  value={scope}
                  onChange={(e) => filter(e.target.value)}
                >
                  <option value="all">All companies</option>
                  <option value="top">Top {budget}%</option>
                  <option value="disagree">Differs from last margin</option>
                  <option value="new">New developments</option>
                  <option value="confirmed">Confirmed results</option>
                  <option value="triggered">Triggered</option>
                  <option value="quote">Outlook candidates</option>
                  <option value="roster">Speaker matched</option>
                  <option value="allfour">All four sources</option>
                  <option value="matchedFour">Four + speaker match</option>
                  {recheck && review && <option value="strict">Four · strict matches</option>}
                  {recheck && review && <option value="aiSources">AI cost review</option>}
                  {recheck && review && <option value="aiDirect">Possible input purchases</option>}
                  {recheck && review && <option value="annualSources">Annual reports</option>}
                  {recheck && review && <option value="costWatch">Rising costs above peers</option>}
                  {recheck && review && (
                    <option value="costAndMargin">Costs up · margins down</option>
                  )}
                  {recheck && review && (
                    <option value="costCompare">Same cost line vs peers</option>
                  )}
                  {recheck && review && (
                    <option value="quantified">Dated figures · matched speaker</option>
                  )}
                  {recheck && review && <option value="mentioned">Cost mentioned on call</option>}
                  <option value="commodity">Commodity proxy</option>
                  <option value="peers">Sector peers</option>
                  <option value="developments">Prices or notices</option>
                  <option value="unverified">Check speaker</option>
                  <option value="missing">Missing evidence</option>
                  {recheck && review && <option value="slide">Investor presentation</option>}
                  <option value="watch">Following</option>
                </select>
                <button
                  className="button small"
                  disabled={!rows.length}
                  onClick={() => exportCoverage(rows)}
                >
                  <Download /> Evidence CSV
                </button>
                <a href="/api/v1/signals.csv" className="button small">
                  <Download /> Saved ranks
                </a>
              </div>
              {active ? (
                <div className="sigLayout">
                  <div className="sigList">
                    <small>
                      {rows.length} {rows.length === 1 ? 'company' : 'companies'} · 4.3 rank
                    </small>
                    {rows.map((x) => (
                      <button
                        key={x.code}
                        onClick={() => pick(x.code)}
                        aria-pressed={active.code === x.code}
                      >
                        <b>#{x.ranks.risk}</b>
                        <span>
                          {x.ticker}
                          <small>{x.factors.sector || 'BSE ' + x.code}</small>
                        </span>
                        {x.since.length > 0 && <i title="New disclosure" />}
                      </button>
                    ))}
                  </div>
                  <Facts r={active} />
                </div>
              ) : (
                <p>No matching companies. Try a different evidence filter.</p>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}
