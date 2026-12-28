import { useEffect, useState } from 'react'
import {
  Radio,
  Search,
  ArrowUpRight,
  Bell,
  BellRing,
  ArrowRight,
  Sparkles,
  Building2,
  FileCheck2,
  Clock3,
  CircleAlert,
  FileText,
  Download,
  Check,
  Plus,
} from 'lucide-react'
import { clock, type LinkState } from './live'
import { fmt, pct, money, csv, type Company } from './finance'
import { Modal, Pagination, State, useData } from './common'
type Report = {
  basis: string
  context: string
  start: string
  end: string
  approved: string
  issuer: string
  isin: string
  audit: string
  facts: Record<string, number>
  evidence: Record<string, string>
  margin: number
  profit: number
}
type Doc = {
  id: string
  kind: string
  name: string
  link: string
  xmlURL?: string
  code: string
  stage: string
  revision: number
  published?: string
  seen: string
  report?: Report
  description: string
  reason?: string
  archive?: boolean
  origin?: string
  hash?: string
  clips?: { body: string; page: number }[]
  company?: Company
}
type Page = { items: Doc[]; page: number; size: number; total: number }
const filters = [
  ['all', 'All filings'],
  ['results', 'Financials'],
  ['notices', 'Notices'],
  ['scheduled', 'Meetings'],
  ['review', 'Review'],
]
const titles: Record<string, string> = {
  ready: 'Reconciled',
  review: 'Needs review',
  retry: 'Retrying',
  queued: 'Checking',
  notice: 'Notice',
  scheduled: 'Scheduled',
}
const label = (doc: Doc) =>
  doc.stage === 'notice' && doc.kind === 'commentary'
    ? 'Commentary'
    : titles[doc.stage] || doc.stage
type Props = {
  live: LinkState
  select: (id: string) => void
  analyze: (symbol: string) => void
  ask: (symbol: string) => void
}
function Source({ doc }: { doc: Doc }) {
  return (
    <a href={doc.link} rel="noreferrer" target="_blank" className="button small">
      Open filing <ArrowUpRight />
    </a>
  )
}
function Pill({ doc }: { doc: Doc }) {
  return <span className={'stage ' + doc.stage}>{label(doc)}</span>
}
function NoticeIcon({ stage }: { stage: string }) {
  const Icon =
    stage === 'ready'
      ? FileCheck2
      : stage === 'scheduled'
        ? Clock3
        : stage === 'notice'
          ? FileText
          : CircleAlert
  return (
    <span className={'seal ' + stage}>
      <Icon size={20} />
    </span>
  )
}
export function FilingModal({
  id,
  close,
  live,
  analyze,
  ask,
}: { id: string; close: () => void } & Omit<Props, 'select'>) {
  const query = useData<Doc>('filings/' + id + '?v=' + (live.status?.version || 0)),
    doc = query.data
  const r = doc?.report,
    c = doc?.company,
    stock = live.catalog?.stocks.find((x) => x.symbol === c?.symbol),
    current = stock || live.catalog?.companies.find((x) => x.symbol === c?.symbol),
    pinned = stock && live.pinned.includes(stock.symbol)
  const company =
    live.catalog?.companies.find((x) => (x.bse || x.bseCode) === doc?.code) ||
    live.catalog?.stocks.find((x) => x.bse === doc?.code)
  function download() {
    if (!r || !doc) return
    const rows = [
      [
        'issuer',
        'bse',
        'basis',
        'start',
        'end',
        'context',
        'field',
        'INR crore',
        'source',
        'sha256',
      ],
      ...Object.entries(r.facts).map(([k, v]) => [
        r.issuer,
        doc.code,
        r.basis,
        r.start,
        r.end,
        r.context,
        r.evidence[k],
        v,
        doc.xmlURL,
        doc.hash,
      ]),
    ]
    const u = URL.createObjectURL(new Blob([csv(rows)], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.download = 'BSE-' + doc.code + '-' + r.end + '.csv'
    a.href = u
    a.click()
    setTimeout(() => URL.revokeObjectURL(u), 2000)
  }
  return (
    <Modal title={doc?.name || 'Filing details'} close={close}>
      {!doc ? (
        <State {...query} />
      ) : (
        <div className="releaseDetail">
          <div className="row wrap">
            <Pill doc={doc} />
            <small>
              BSE {doc.code}
              {doc.archive ? ' · Archive import' : ''}
            </small>
          </div>
          <p>{doc.description}</p>
          {doc.reason && <div className="hold">{doc.reason}</div>}
          {r && (
            <>
              <div className="line">
                Reporting period{' '}
                <b>
                  {r.start} – {r.end}
                </b>
              </div>
              <div className="line">
                Basis{' '}
                <b>
                  {r.basis} · {r.audit}
                </b>
              </div>
              {r.approved && (
                <div className="line">
                  Board approval <b>{r.approved}</b>
                </div>
              )}
              <div className="line">
                Profit proxy{' '}
                <b>
                  {money(r.profit)} Cr · {pct(r.margin)}
                </b>
              </div>
              <p className="note">
                Revenue plus other income reconciles to income. Income less expenses reconciles to
                profit before exceptional items and tax. Comparison uses only matching reporting
                bases.
              </p>
              <div className="row wrap">
                {c && (
                  <button className="button primary" onClick={() => analyze(c.symbol)}>
                    {current && current.releaseId !== doc.id
                      ? 'Open latest analysis'
                      : 'Analyze company'}
                    <ArrowRight />
                  </button>
                )}
                {stock && (
                  <button className="button" onClick={() => live.follow(stock.symbol, !pinned)}>
                    {pinned ? <Check /> : <Plus />}
                    {pinned ? 'Following' : 'Follow'}
                  </button>
                )}
                {c && (
                  <button className="button askTrigger" onClick={() => ask(c.symbol)}>
                    <Sparkles />
                    Ask AI
                  </button>
                )}
              </div>
              <h3>Reported values</h3>
              <small>₹ crore · XBRL context {r.context} · displayed to four decimals</small>
              <div className="scroll">
                <table>
                  <tbody>
                    {Object.entries(r.facts).map(([k, v]) => (
                      <tr key={k}>
                        <td className="rawtag">{r.evidence[k]}</td>
                        <td>{fmt(v, 4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {!r && doc.stage === 'notice' && (
            <>
              <p>
                Document alert only. Financial statements update separately once the structured
                filing passes validation.
              </p>
              {company && (
                <button className="button askTrigger" onClick={() => ask(company.symbol)}>
                  <Sparkles />
                  Search this issuer
                </button>
              )}
            </>
          )}
          {doc.clips?.slice(0, 2).map((x, i) => (
            <div key={i} className="clip">
              <a href={doc.link + '#page=' + x.page} target="_blank" rel="noreferrer">
                PDF · page {x.page} ↗
              </a>
              <p>
                {x.body.slice(0, 235)}
                {x.body.length > 235 ? '…' : ''}
              </p>
            </div>
          ))}
          <h3>Provenance</h3>
          <p>
            {doc.origin === 'NSE'
              ? 'Source · NSE consolidated XBRL'
              : 'First seen here · ' + clock(doc.seen)}
            {doc.published && (
              <>
                <br />
                Published · {clock(doc.published)}
              </>
            )}
            {doc.archive && doc.origin !== 'NSE' && (
              <>
                <br />
                Historical source import from the December 2026 collection.
              </>
            )}
            {doc.revision > 0 && (
              <>
                <br />
                Additional filing for this period · version {doc.revision + 1}
              </>
            )}
          </p>
          {doc.hash && <small className="hash">SHA-256 · {doc.hash}</small>}
          <div className="row wrap">
            <Source doc={doc} />
            {doc.xmlURL && (
              <a className="button small" href={doc.xmlURL} target="_blank" rel="noreferrer">
                XBRL <ArrowUpRight />
              </a>
            )}
            {r && (
              <button className="button small" onClick={download}>
                <Download />
                CSV
              </button>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
export default function Results({ live, select, ask }: Props) {
  const [filter, view] = useState('all'),
    [page, go] = useState(1),
    [term, type] = useState(''),
    [search, find] = useState('')
  const [feedback, hint] = useState('')
  const health = live.status
  const state = useData<Page>(
    'filings?' +
      new URLSearchParams({
        filter,
        page: String(page),
        search,
        version: String(health?.version || 0),
      }),
  )
  useEffect(() => {
    const t = setTimeout(() => {
      find(term)
      go(1)
    }, 240)
    return () => clearTimeout(t)
  }, [term])
  const stats = health?.stats
  async function enable() {
    if (live.alerts) {
      live.alert(false)
      hint('')
      return
    }
    try {
      if ('Notification' in window && (await Notification.requestPermission()) === 'granted') {
        live.alert(true)
        hint(
          'Browser notifications are on for new checked results and disclosures on your market watchlist while this tab is open.',
        )
        return
      }
    } catch {}
    hint('Desktop notifications are unavailable or blocked. In-app updates remain active.')
  }
  return (
    <div className="report pulse">
      <div className="eyebrow">
        <Radio /> India · Exchange filings
      </div>
      <div className="row spread wrap">
        <h1>Results monitor</h1>
        <div className="row wrap">
          <button className="button" onClick={enable}>
            {live.alerts ? <BellRing /> : <Bell />}
            {live.alerts ? 'Alerts on' : 'Enable alerts'}
          </button>
          <button className="button primary" onClick={() => ask('')}>
            <Sparkles /> Ask AI
          </button>
        </div>
      </div>
      <p>
        New releases from BSE, with the reporting period and statement basis checked before numbers
        reach your analysis.
      </p>
      {feedback && (
        <div role="status" className="note">
          {feedback}
        </div>
      )}
      <div className="pulsegrid">
        <div className="panel feed">
          <div className="row spread wrap">
            <div className="row">
              <h2>Filing inbox</h2>
              <span className="count">{stats?.total || 0}</span>
            </div>
            <label className="searchline">
              <Search />
              <input
                type="search"
                placeholder="Company or BSE code"
                aria-label="Search filings"
                value={term}
                maxLength={80}
                onChange={(e) => type(e.target.value)}
              />
            </label>
          </div>
          <div className="feedfilters">
            {filters.map(([key, name]) => (
              <button
                key={key}
                aria-pressed={filter === key}
                onClick={() => {
                  view(key)
                  go(1)
                }}
              >
                {name}
              </button>
            ))}
          </div>
          {state.data ? (
            <>
              {state.data.items.map((doc) => (
                <button className="feedcard" key={doc.id} onClick={() => select(doc.id)}>
                  <NoticeIcon stage={doc.stage} />
                  <div className="feedcopy">
                    <div className="row spread wrap">
                      <h3>{doc.name}</h3>
                      <Pill doc={doc} />
                    </div>
                    <small>
                      BSE {doc.code} ·{' '}
                      {doc.archive
                        ? 'Archive · Dec 2026'
                        : doc.published
                          ? clock(doc.published)
                          : 'Seen ' + clock(doc.seen)}
                      {doc.revision > 0 ? ' · Additional filing' : ''}
                    </small>
                    {doc.report ? (
                      <div className="reportfact">
                        <b>{money(doc.report.facts.sales)} Cr</b> revenue <span>·</span>{' '}
                        <b>{pct(doc.report.margin)}</b> margin <span>·</span> {doc.report.basis} ·{' '}
                        {doc.report.end}
                      </div>
                    ) : (
                      <p>{doc.reason || doc.description}</p>
                    )}
                  </div>
                  <ArrowRight size={17} />
                </button>
              ))}
              {!state.data.total && (
                <div className="empty">
                  <Building2 />
                  No matching releases in the archive yet.
                </div>
              )}
              <Pagination {...state.data} change={go} />
            </>
          ) : (
            <State {...state} />
          )}
        </div>
        <div className="feedside">
          <div className="panel signal">
            <div className="row spread">
              <h2>Source health</h2>
              <span className={'signalTag ' + (live.healthy ? 'good' : '')}>
                <i />
                {live.healthy
                  ? 'Connected'
                  : !live.online
                    ? 'Reconnecting'
                    : health?.feeds.some((x) => x.error)
                      ? 'Delayed'
                      : 'Checking'}
              </span>
            </div>
            <p>Checking every {health?.interval || 90} seconds while the server is running.</p>
            {health?.feeds.map((f) => (
              <div className="sourceRow" key={f.id}>
                <a href={f.url} target="_blank" rel="noreferrer">
                  {f.id === 'results' ? 'Financial results' : 'Announcements'}{' '}
                  <ArrowUpRight size={14} />
                </a>
                <span>
                  {f.rawCount ?? '—'} feed items · {f.matched ?? '—'} relevant
                </span>
                <small>Last success · {clock(f.success)}</small>
                {f.rawCount === 0 && (
                  <small>
                    Exchange returned an empty feed. Saved filings remain available.
                    {f.lastPopulated && ' Last non-empty check · ' + clock(f.lastPopulated)}
                  </small>
                )}
                {f.newest && <small>Newest dated item · {clock(f.newest)}</small>}
                {f.duration != null && (
                  <small>
                    Last refresh took {(f.duration / 1000).toFixed(1)}s
                    {f.retried ? ' after one retry' : ''}
                  </small>
                )}
                {Boolean(f.outside) && (
                  <small>{f.outside} outside the six-digit company universe</small>
                )}
                {Boolean(f.invalid) && <small>{f.invalid} unsupported links or issuer codes</small>}
                {f.error && (
                  <small className="negative">
                    {f.error} · retry {clock(f.next)}
                  </small>
                )}
              </div>
            ))}
            <div className="sourceRow">
              <b>Local AI</b>
              <small>
                {health?.ai ? 'MiniLM ready · on-device inference' : 'Loading local model'}
              </small>
            </div>
          </div>
          <div className="panel feedGuide">
            <h2>What gets updated?</h2>
            <p>
              <b>Notices</b> flag likely earnings releases and calls. A scheduled meeting has no new
              results yet.
            </p>
            <p>
              <b>Reconciled</b> means the quarter, currency and totals passed automated checks.
              Standalone and consolidated reports stay separate.
            </p>
            <p>
              <b>Review</b> keeps unsupported formats and unresolved numbers out of the charts.
            </p>
            <small>
              BSE can publish the structured filing later than the announcement. Feed windows can
              expire while the app is offline. Archive entries are labeled.
            </small>
          </div>
        </div>
      </div>
    </div>
  )
}
