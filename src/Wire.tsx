import { workspaceFetch } from './owner'
import { useState, useEffect, useRef } from 'react'
import { ArrowUpRight, Search, Sparkles, Star, Download, ArrowRight, Radio } from 'lucide-react'
import { useData, Pagination, State } from './common'
import { clock } from './live'
import { type Bulletin, type Wire, type Stock, writeCSV } from './desk-data'

export type OpenStock = (code: string) => void
export function NewsItem({
  b,
  open,
  compact = false,
  watch,
  starred,
  known = true,
}: {
  b: Bulletin
  open?: OpenStock
  compact?: boolean
  watch?: OpenStock
  starred?: boolean
  known?: boolean
}) {
  const badge = ['Risk', 'Earnings', 'Business', 'Leadership', 'Capital', 'Deals'].includes(
    b.category,
  )
    ? b.category
    : 'other'
  return (
    <article className={'wireItem ' + (compact ? 'compact' : '')}>
      <div className="wireTop">
        <span className={'wireBadge ' + badge}>{b.category}</span>
        <small>
          {b.published ? clock(b.published) : 'Seen ' + clock(b.seen)}
          {b.imported ? ' · Archive' : ''}
        </small>
      </div>
      <div className="row spread">
        {open ? (
          <button className="issuerLink" onClick={() => open(b.code)}>
            {b.name}
            <ArrowRight />
          </button>
        ) : (
          <b>{b.name}</b>
        )}
        {watch && (
          <button
            aria-label={(starred ? 'Unfollow ' : 'Follow ') + b.name}
            aria-pressed={!!starred}
            className="star"
            onClick={() => watch(b.code)}
          >
            <Star size={16} />
          </button>
        )}
      </div>
      <p>{b.description || 'See the attached exchange document.'}</p>
      <div className="row spread">
        <a href={b.link} target="_blank" rel="noreferrer">
          BSE {b.code} · Open filing <ArrowUpRight />
        </a>
        {!known && <small>No latest price</small>}
      </div>
    </article>
  )
}
export function Latest({ version, open }: { version: number; open: OpenStock }) {
  const q = useData<Wire>('wire?limit=4&version=' + version),
    data = q.data || q.previous
  return (
    <div className="wireMini panel">
      <div className="row spread">
        <h2>
          <Radio /> Exchange wire
        </h2>
        <a href="#wire">
          View all <ArrowRight />
        </a>
      </div>
      {data ? (
        data.items.length ? (
          data.items.map((b) => <NewsItem b={b} open={open} key={b.id} compact />)
        ) : (
          <p>No announcements recorded yet.</p>
        )
      ) : (
        <State {...q} />
      )}
    </div>
  )
}
export function WirePage({
  checkpoint,
  mark,
  version,
  open,
  watch,
  codes,
  stocks,
}: {
  checkpoint: number
  mark: (n: number) => void
  version: number
  open: OpenStock
  watch: OpenStock
  codes: string[]
  stocks: Map<string, Stock>
}) {
  const [category, group] = useState(''),
    [typed, type] = useState(''),
    [term, find] = useState(''),
    [page, go] = useState(1),
    [only, restrict] = useState(false)
  const [hits, show] = useState<{ items: Bulletin[]; scanned: number }>(),
    [busy, spin] = useState(false),
    [error, fail] = useState(false)
  const stop = useRef<AbortController | null>(null)
  const [recent, limitRecent] = useState(false)
  const after = recent && checkpoint <= version ? checkpoint : 0
  const filters = { category, codes: only ? codes.join(',') || '000000' : '' }
  const q = useData<Wire>(
    'wire?' +
      new URLSearchParams({
        ...filters,
        after: String(after),
        search: term,
        page: String(page),
        limit: '15',
        version: String(version),
      }),
  )
  useEffect(() => {
    const t = setTimeout(() => {
      find(typed)
      go(1)
    }, 200)
    return () => clearTimeout(t)
  }, [typed])
  function reset() {
    stop.current?.abort()
    show(undefined)
    spin(false)
    fail(false)
    go(1)
  }
  useEffect(() => () => stop.current?.abort(), [])
  async function ask() {
    reset()
    spin(true)
    const c = new AbortController()
    stop.current = c
    try {
      const res = await workspaceFetch('/api/v1/wire/search', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...filters, after, q: typed.trim() }),
        signal: AbortSignal.any([c.signal, AbortSignal.timeout(45000)]),
      })
      if (!res.ok) throw Error()
      const result = await res.json()
      if (!c.signal.aborted) show(result)
    } catch {
      if (!c.signal.aborted) fail(true)
    } finally {
      if (!c.signal.aborted) spin(false)
    }
  }
  const data = hits || q.data
  return (
    <div className="wirePage panel">
      <div className="row spread wrap">
        <div>
          <h2>Exchange wire</h2>
          <p>
            All captured BSE notices, grouped by topic. Check the original wording before acting.
          </p>
        </div>
        <button
          className="button small"
          disabled={!data?.items.length}
          onClick={() =>
            writeCSV('disclosures', [
              [
                'issuer',
                'code',
                'category',
                'published',
                'seen',
                'archive',
                'description',
                'source',
              ],
              ...(data?.items || []).map((x) => [
                x.name,
                x.code,
                x.category,
                x.published,
                x.seen,
                x.imported,
                x.description,
                x.link,
              ]),
            ])
          }
        >
          <Download /> Export page
        </button>
      </div>
      <div className="inboxCheckpoint row spread wrap">
        <span>
          {checkpoint > 0 && checkpoint <= version
            ? version - checkpoint + ' new disclosures across the exchange since your last check'
            : 'Set a checkpoint to see what arrives between visits.'}
        </span>
        <div className="row wrap">
          {checkpoint > 0 && checkpoint <= version && (
            <button
              className="button small"
              aria-pressed={recent}
              onClick={() => {
                reset()
                limitRecent(!recent)
              }}
            >
              New only
            </button>
          )}
          <button
            className="text"
            disabled={!version}
            onClick={() => {
              reset()
              limitRecent(false)
              mark(version)
            }}
          >
            Mark current feed as seen
          </button>
        </div>
      </div>
      <div className="wireTools">
        <label className="deskSearch">
          <Search />
          <input
            type="search"
            maxLength={100}
            aria-label="Search disclosures"
            placeholder="Company, BSE code or disclosure text"
            value={typed}
            onChange={(e) => {
              reset()
              type(e.target.value)
            }}
          />
        </label>
        <select
          aria-label="Disclosure topic"
          value={category}
          onChange={(e) => {
            reset()
            group(e.target.value)
          }}
        >
          <option value="">All topics</option>
          {[
            'Business',
            'Capital',
            'Deals',
            'Risk',
            'Leadership',
            'Earnings',
            'Meeting',
            'Routine',
            'Other',
          ].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <button
          onClick={() => {
            reset()
            restrict(!only)
          }}
          aria-pressed={only}
          className="button"
        >
          <Star /> Watchlist
        </button>
        <button className="button primary" disabled={busy || typed.trim().length < 3} onClick={ask}>
          <Sparkles />
          {busy ? 'Ranking…' : 'AI search'}
        </button>
      </div>
      <div className="wireHint">
        {hits ? (
          <>
            <span>
              MiniLM matches from {hits.scanned} recent notices · up to 32 candidates reranked.
              Results stay fixed until you search again.
            </span>
            <button
              className="text"
              onClick={() => {
                reset()
                type('')
              }}
            >
              Clear search
            </button>
          </>
        ) : (
          <span>
            Type keywords for instant filtering or use AI search for questions such as “Which
            companies changed senior management?”
          </span>
        )}
      </div>
      {error && <p role="alert">Local search is unavailable. Try the keyword filter.</p>}
      {data ? (
        <>
          <div className="wireFull">
            {data.items.map((b) => (
              <NewsItem
                key={b.id}
                b={b}
                open={open}
                watch={(c) => {
                  reset()
                  watch(c)
                }}
                starred={codes.includes(b.code)}
                known={stocks.has(b.code)}
              />
            ))}
          </div>
          {!data.items.length && (
            <div className="deskEmpty">
              No matching notices. Try a broader topic or remove the watchlist filter.
            </div>
          )}
          {!hits && q.data && (
            <Pagination
              {...q.data}
              change={(p) => {
                go(p)
                scrollTo({ top: 0 })
              }}
            />
          )}
        </>
      ) : (
        <State {...q} />
      )}
    </div>
  )
}
