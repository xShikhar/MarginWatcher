import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  X,
  AlertCircle,
  Info,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { fmt, tone, type Company, type Stats, methods, pct } from './finance'
export function useData<T>(endpoint: string | null, keepOnError = false) {
  const [cache, set] = useState<{ endpoint: string; data?: T; prior?: T; error?: boolean }>({
    endpoint: '',
  })
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!endpoint) return
    const c = new AbortController()
    fetch('/api/v1/' + endpoint, {
      signal: AbortSignal.any([c.signal, AbortSignal.timeout(15000)]),
    })
      .then(async (r) => {
        if (!r.ok) throw Error()
        const data = await r.json()
        if (!c.signal.aborted) set({ endpoint, data })
      })
      .catch(() => {
        if (!c.signal.aborted)
          set((old) => ({
            endpoint,
            error: true,
            prior:
              keepOnError && old.endpoint.split('?')[0] === endpoint.split('?')[0]
                ? (old.data ?? old.prior)
                : undefined,
          }))
      })
    return () => c.abort()
  }, [endpoint, attempt, keepOnError])
  return {
    ...(cache.endpoint === endpoint ? cache : {}),
    previous: cache.data ?? cache.prior,
    retry: () => {
      set({ endpoint: '' })
      retry((v) => v + 1)
    },
  }
}
export function State({ error, retry }: { error?: boolean; retry: () => void }) {
  return (
    <div className="status" role="status">
      {error ? (
        <>
          <AlertCircle />
          Unable to load this snapshot.{' '}
          <button className="button" onClick={retry}>
            Try again
          </button>
        </>
      ) : (
        <>
          <LoaderCircle className="spinner" />
          Loading analysis…
        </>
      )}
    </div>
  )
}
export function Logo({
  r,
  large = false,
}: {
  r: Pick<Company, 'symbol' | 'company' | 'custom'>
  large?: boolean
}) {
  return (
    <div
      className={'logo tint' + (r.symbol.charCodeAt(0) % 5) + (large ? ' big' : '')}
      aria-hidden="true"
    >
      {r.company.slice(0, 2).toUpperCase()}
    </div>
  )
}
export function Change({
  v,
  unit = '%',
  invert = false,
}: {
  v: number | null
  unit?: string
  invert?: boolean
}) {
  if (v === null) return <span className="faint">No positive base</span>
  return (
    <span className={'change ' + tone(invert ? -v : v)}>
      {v > 0 ? <ArrowUpRight /> : v < 0 ? <ArrowDownRight /> : null}
      {fmt(Math.abs(v))}
      {unit}
    </span>
  )
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    const prior = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = prior
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      className={wide ? 'wide' : ''}
    >
      <div className="dialog-body">
        <div className="row spread dialog-head">
          <h2>{title}</h2>
          <button aria-label="Close" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Segments({
  items,
  index,
  onChange,
  label,
}: {
  items: string[]
  index: number
  onChange: (i: number) => void
  label: string
}) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {items.map((s, i) => (
        <button key={s} onClick={() => onChange(i)} aria-pressed={i === index}>
          {i === index && (
            <motion.span
              layoutId={label}
              className="pill-bg"
              transition={{ type: 'spring', stiffness: 470, damping: 40 }}
            />
          )}
          <span>{s}</span>
        </button>
      ))}
    </div>
  )
}
export function Select({
  label,
  children,
  value,
  onChange,
  icon,
}: {
  label: string
  children: ReactNode
  value: string | number
  onChange: (v: string) => void
  icon?: ReactNode
}) {
  return (
    <div className={'select ' + (icon ? 'withIcon' : '')}>
      {icon}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
      <ChevronDown />
    </div>
  )
}
export function Help({ text }: { text: string }) {
  return (
    <span className="tip" tabIndex={0} role="note" aria-label={text}>
      <Info size={15} />
      <span>{text}</span>
    </span>
  )
}
export function Moving({ children, step = 0 }: { children: ReactNode; step?: number }) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className="motionwrap"
      initial={reduce ? false : { opacity: 0.45, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.29, delay: step * 0.04, ease: [0.2, 0.8, 0.25, 1] }}
    >
      {children}
    </motion.div>
  )
}
export function Pagination({
  page,
  total,
  size,
  change,
}: {
  page: number
  total: number
  size: number
  change: (p: number) => void
}) {
  return (
    <div className="row spread pager">
      <small>
        {total
          ? (page - 1) * size + 1 + '–' + Math.min(size * page, total) + ' of ' + fmt(total, 0)
          : 'No matching companies'}
      </small>
      <div className="row">
        <button className="button small" disabled={page <= 1} onClick={() => change(page - 1)}>
          <ChevronLeft /> Previous
        </button>
        <button
          className="button small"
          disabled={page * size >= total}
          onClick={() => change(page + 1)}
        >
          Next <ChevronRight />
        </button>
      </div>
    </div>
  )
}
export function Comparison({ rows }: { rows: Stats[] }) {
  const best = Math.max(...rows.map((x) => x.hits))
  return (
    <div className="scroll" tabIndex={0} role="region" aria-label="Comparison table">
      <table>
        <thead>
          <tr>
            {['Method', 'Reviews', 'Caught', 'Precision', 'Recall', 'False alerts', 'Missed'].map(
              (x) => (
                <th key={x}>{x}</th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={r.hits === best ? 'best' : ''}>
              <td>{methods[i]}</td>
              <td>{fmt(r.reviews, 0)}</td>
              <td>{fmt(r.hits, 0)}</td>
              <td>{pct((100 * r.hits) / r.reviews, 1)}</td>
              <td>{pct((100 * r.hits) / r.drops, 1)}</td>
              <td>{fmt(r.reviews - r.hits, 0)}</td>
              <td>{fmt(r.drops - r.hits, 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
