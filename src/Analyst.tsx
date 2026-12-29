import { workspaceFetch } from './owner'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Sparkles, ArrowUp, ArrowUpRight, ArrowRight, LoaderCircle } from 'lucide-react'
import { Modal, Select } from './common'
import type { Company } from './finance'
type Answer = {
  text: string
  model: string
  rows: {
    symbol: string
    company: string
    period: string
    text: string
    basis: string
    source: string
    prior?: string
    id?: string
    financial?: string
  }[]
  clips: { body: string; page: number; source: string; description: string }[]
}
export default function Analyst({
  companies,
  symbol,
  close,
  open,
  ready,
}: {
  companies: Company[]
  symbol: string
  close: () => void
  open: (ticker: string) => void
  ready?: boolean
}) {
  const [ticker, choose] = useState(symbol),
    [draft, edit] = useState(''),
    [busy, load] = useState(false),
    [result, set] = useState<Answer>(),
    [error, show] = useState('')
  const ctrl = useRef<AbortController | null>(null)
  useEffect(() => () => ctrl.current?.abort(), [])
  const list = companies.filter((c) => !c.custom)
  const prompts =
    ticker === 'MARKET'
      ? [
          'Which stocks traded heavily but closed flat?',
          'Show high volume and margin pressure together',
          'Which companies changed management?',
          'Show highest margin risk',
        ]
      : ticker.startsWith('SC:')
        ? [
            'Summarize price and volume',
            'Explain the margin risk',
            'What disclosures were filed?',
            'What drove the change in margin?',
          ]
        : ticker
          ? [
              'What drove the change in margin?',
              'How much pricing offsets a 5% cost shock?',
              ticker === 'APOLLOTYRE'
                ? 'What did management say about raw material inflation?'
                : 'Which costs absorb sales?',
            ]
          : [
              'Which firms grew revenue but lost margin?',
              'Rank companies by profit margin',
              'Show revenue by company',
            ]
  async function submit(q: string) {
    if (!q.trim() || busy) return
    const c = new AbortController()
    ctrl.current = c
    edit(q)
    set(undefined)
    load(true)
    show('')
    try {
      const response = await workspaceFetch('/api/v1/analyst', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, symbol: ticker }),
        signal: AbortSignal.any([c.signal, AbortSignal.timeout(45000)]),
      })
      if (!response.ok) throw Error()
      const answer = await response.json()
      if (!c.signal.aborted) set(answer)
    } catch {
      if (!c.signal.aborted)
        show('Analysis is unavailable. Check model status in Results and try again.')
    } finally {
      load(false)
    }
  }
  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void submit(draft)
  }
  return (
    <Modal title="Ask MarginWatch" close={close}>
      <div className="assistantBox">
        <div className="aiTitle">
          <Sparkles />
          <div>
            <b>
              {ticker === 'MARKET' || ticker.startsWith('SC:')
                ? 'Market analyst'
                : 'Filing analyst'}
            </b>
            <small>{result?.model || 'Local MiniLM'} · source-linked answers</small>
          </div>
        </div>
        <Select
          label="Analyst scope"
          value={ticker}
          onChange={(v) => {
            ctrl.current?.abort()
            choose(v)
            set(undefined)
            edit('')
            show('')
          }}
        >
          <option value="">Original watchlist · 12 companies</option>
          <option value="MARKET">BSE market · closing prices and disclosures</option>
          {ticker.startsWith('SC:') && (
            <option value={ticker}>BSE {ticker.slice(3)} · Stock review</option>
          )}
          {list.map((r) => (
            <option key={r.symbol} value={r.symbol}>
              {r.company}
              {r.basis ? ' · ' + r.basis : ''}
            </option>
          ))}
        </Select>
        <form className="question" onSubmit={onSubmit}>
          <textarea
            aria-label="Question"
            autoFocus
            minLength={3}
            maxLength={240}
            placeholder={
              ticker === 'MARKET'
                ? 'Try a ticker, market breadth, unusual volume or company news…'
                : 'Ask about margin, costs or a company filing…'
            }
            value={draft}
            onChange={(e) => edit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void submit(draft)
              }
            }}
          />
          <button
            className="button primary"
            aria-label="Ask question"
            disabled={busy || draft.trim().length < 3 || ready === false}
          >
            <ArrowUp />
          </button>
        </form>
        <div className="ideas">
          {prompts.map((t) => (
            <button key={t} disabled={busy || ready === false} onClick={() => submit(t)}>
              {t}
              <ArrowRight />
            </button>
          ))}
        </div>
        {busy && (
          <div className="row waiting" role="status">
            <LoaderCircle className="spinner" /> Reviewing local evidence…
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        {ready === false && <p>Local model is starting up.</p>}
        {result && (
          <div className="answer" aria-live="polite">
            <p>
              <b>{result.text}</b>
            </p>
            {result.clips.map((clip, i) => (
              <div className="clip" key={i}>
                <a href={clip.source} target="_blank" rel="noreferrer">
                  PDF · page {clip.page} ↗
                </a>
                <p>“{clip.body}”</p>
                <small>{clip.description}</small>
              </div>
            ))}
            {result.rows.map((r) => (
              <div className="answerRow" key={r.id || r.symbol}>
                <div className="row spread">
                  <button className="text" onClick={() => open(r.symbol)}>
                    {r.company}
                    <ArrowRight />
                  </button>
                  <a className="file" href={r.source} target="_blank" rel="noreferrer">
                    Source <ArrowUpRight />
                  </a>
                </div>
                <small>
                  {r.period} · {r.basis}
                </small>
                <p>{r.text}</p>
                {r.financial && (
                  <a href={r.financial} target="_blank" rel="noreferrer">
                    Financial statement ↗
                  </a>
                )}
                {r.prior && (
                  <a href={r.prior} target="_blank" rel="noreferrer">
                    Prior statement ↗
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
        <small>
          The model matches questions to supported calculations and relevant passages. Amounts come
          from indexed statements. Verify context in the original document. Only public companies
          are available here.
        </small>
      </div>
    </Modal>
  )
}
