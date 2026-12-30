import { workspaceFetch } from './owner'
import { useEffect, useState } from 'react'
import { storageKey, liveEventsUrl } from './owner'
import type { Company } from './finance'
export type Feed = {
  id: string
  url: string
  checked?: string
  success?: string
  newest?: string
  lastPopulated?: string
  duration?: number
  retried?: boolean
  error?: string
  next?: number
  rawCount?: number
  matched?: number
  invalid?: number
  outside?: number
}
export type LiveStatus = {
  inbox: number
  history?: { at?: number; reports?: number; health?: string }
  desk: {
    version: string
    wire: number
    bulletins: number
    latest?: string
    count: number
    sessions: number
    session: string | null
    broker: {
      source?: string
      connected?: boolean
      subscribed?: number
      streamError?: string
      enabled: boolean
      points: { code: string; price: number; at: number; move: number; source?: string }[]
      error?: string
    }
    lastCheck?: { day: string; at: string; error: string | null }
  }
  ai: boolean
  version: number
  interval: number
  feeds: Feed[]
  stats: Record<string, number>
  at: string
}
type Catalog = { companies: Company[]; stocks: Company[]; version: number }
export const clock = (time?: string | number) =>
  time
    ? new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(new Date(time)) + ' IST'
    : 'Awaiting check'
export function readList() {
  try {
    const items = JSON.parse(localStorage.getItem(storageKey('mw-pins')) || '[]')
    return Array.isArray(items) ? (items as string[]) : []
  } catch {
    return []
  }
}
export function useLive(enabled: boolean, needCatalog: boolean) {
  const [catalog, set] = useState<Catalog>()
  const [catalogError, failCatalog] = useState(false)
  const [attempt, retry] = useState(0)
  const [status, update] = useState<LiveStatus>()
  const [online, connect] = useState(false)
  const [message, announce] = useState('')
  const [pinned, pin] = useState(readList)
  const [alerts, alert] = useState(false)
  const [wireAlert, wireMessage] = useState('')
  // Only consumers of full financial statements need this multi-MB response.
  // Keep the event stream alive independently while a user changes workspace.
  // A first response already carries its revision. Don't abort and restart
  // that multi-MB download when the first event arrives on a direct link.
  const revision = catalog ? status?.version : undefined
  useEffect(() => {
    if (
      !enabled ||
      !needCatalog ||
      (catalog && (revision === undefined || catalog.version >= revision))
    )
      return
    const controller = new AbortController()
    failCatalog(false)
    workspaceFetch('/api/v1/india', {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    })
      .then(async (response) => {
        if (!response.ok) throw Error('Unable to load company reports')
        const next: Catalog = await response.json()
        if (!controller.signal.aborted) set(next)
      })
      .catch(() => {
        if (!controller.signal.aborted) failCatalog(true)
      })
    return () => controller.abort()
  }, [enabled, needCatalog, revision, catalog?.version, attempt])

  function follow(symbol: string, on: boolean) {
    const ids = on ? [...new Set([...pinned, symbol])] : pinned.filter((s) => s !== symbol)
    pin(ids)
    try {
      localStorage.setItem(storageKey('mw-pins'), JSON.stringify(ids))
      const code = symbol.match(/^BSE(\d{6})[CS]$/)?.[1]
      const tracked = JSON.parse(localStorage.getItem(storageKey('mw-desk-watch')) || '[]')
      if (code && on && Array.isArray(tracked) && !tracked.includes(code) && tracked.length < 200) {
        localStorage.setItem(storageKey('mw-desk-watch'), JSON.stringify([code, ...tracked]))
        window.dispatchEvent(new Event('mw-tracked'))
      }
    } catch {}
  }
  useEffect(() => {
    if (!enabled) return
    let disposed = false,
      seen = 0,
      tally = -1,
      wire = -1
    const handler = async (x: LiveStatus) => {
      if (disposed || Date.parse(x.at) < seen) return
      seen = Date.parse(x.at)
      update(x)
      connect(true)
      const count = Number(x.stats.published || 0)
      if (tally >= 0 && count > tally) {
        const msg = 'New BSE result checked. Open Results to review.'
        announce(msg)
        if (alerts && 'Notification' in window && Notification.permission === 'granted') {
          try {
            new Notification('MarginWatch', { body: msg, tag: 'mw-results' })
          } catch {}
        }
      }
      tally = count
      const n = x.desk.wire
      if (wire >= 0 && n > wire) {
        const after = wire
        try {
          const watched = JSON.parse(localStorage.getItem(storageKey('mw-desk-watch')) || '[]')
          if (Array.isArray(watched) && watched.length) {
            const codes = watched
              .filter((c) => /^\d{6}$/.test(c))
              .slice(0, 200)
              .join(',')
            if (codes)
              workspaceFetch(
                '/api/v1/wire?limit=1&after=' + after + '&codes=' + encodeURIComponent(codes),
              )
                .then((r) => r.json())
                .then((data) => {
                  const item = data.items?.[0]
                  if (!disposed && item) {
                    const msg =
                      item.name +
                      ' · ' +
                      item.category +
                      ' disclosure' +
                      (data.total > 1 ? ' and ' + (data.total - 1) + ' more' : '')
                    wireMessage(msg)
                    if (alerts && 'Notification' in window && Notification.permission === 'granted')
                      new Notification('MarginWatch', { body: msg, tag: 'mw-wire' })
                  }
                })
                .catch(() => {})
          }
        } catch {}
      }
      wire = n
    }
    const stream = new EventSource(liveEventsUrl())
    stream.addEventListener?.('terminal', (e: MessageEvent) => {
      if (!disposed && !document.hidden && location.hash.startsWith('#terminal'))
        window.dispatchEvent(new CustomEvent('mw-terminal', { detail: JSON.parse(e.data) }))
    })
    stream.onmessage = (e) => void handler(JSON.parse(e.data))
    stream.onerror = () => connect(false)
    const sync = async () => {
      try {
        const response = await workspaceFetch('/api/v1/live', { signal: AbortSignal.timeout(8000) })
        if (!response.ok) throw Error()
        await handler(await response.json())
      } catch {
        if (!disposed) connect(false)
      }
    }
    const timer = setInterval(sync, 30000)
    const init = setTimeout(() => {
      if (!seen) void sync()
    }, 1900)
    window.addEventListener('online', sync)
    return () => {
      disposed = true
      stream.close()
      clearInterval(timer)
      clearTimeout(init)
      window.removeEventListener('online', sync)
    }
  }, [enabled, alerts])
  const healthy =
    online &&
    status &&
    status.feeds.every(
      (x) =>
        x.success &&
        !x.error &&
        Date.parse(status.at) - Date.parse(x.success) < (status.interval * 2 + 45) * 1000,
    )
  return {
    catalog,
    catalogError,
    retryCatalog: () => retry((n) => n + 1),
    status,
    healthy,
    online,
    message,
    wireAlert,
    clearWire: () => wireMessage(''),
    dismiss: () => announce(''),
    pinned,
    follow,
    alerts,
    alert,
  }
}
export type LinkState = ReturnType<typeof useLive>
