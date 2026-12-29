import { useEffect, useState, type ReactNode } from 'react'
import { ShieldCheck, BellRing, LogOut, Radio, Inbox, ArrowUpRight } from 'lucide-react'
import { State, useData } from './common'
import { clock, type LiveStatus } from './live'
import { setOwner, privateWorkspace, workspaceFetch } from './owner'
type Session = { enabled: boolean; account: string | null; authenticated: boolean; view?: string }
type Rule = { codes: string[]; move: number; volume: number; saved: number }
type Message = { seq: number; title: string; body: string; at: number; seen: number; code: string }
type Mail = Session & { rules: Rule | null; unread: number; items: Message[] }
const api = (url: string, action: string, body?: unknown, method = 'POST') =>
  workspaceFetch('/api/' + url, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-mw-action': action },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(15000),
  })
export function Access({ children }: { children: ReactNode }) {
  const [state, set] = useState<Session>(),
    [message, note] = useState(''),
    [busy, lock] = useState(false)
  function apply(s: Session) {
    setOwner(s.enabled ? s.account : null, s.view)
    set(s)
  }
  useEffect(() => {
    let active = true
    const refresh = () => {
      if (!active) return
      active = false
      document.documentElement.style.visibility = 'hidden'
      location.reload()
    }
    const read = async () => {
      try {
        const r = await fetch('/api/session', {
          cache: 'no-store',
          signal: AbortSignal.timeout(10000),
        })
        if (!r.ok) throw Error()
        const s: Session = await r.json()
        if (!active) return
        if (state?.authenticated && (s.account !== state.account || s.view !== state.view)) {
          refresh()
          return
        }
        apply(s)
      } catch {
        if (active) note('Unable to contact the workspace.')
      }
    }
    if (!state) void read()
    if (!state?.enabled)
      return () => {
        active = false
      }
    const channel = sessionChannel()
    if (channel) channel.onmessage = () => void read()
    const restored = (e: PageTransitionEvent) => {
      if (e.persisted) void read()
    }
    window.addEventListener('pageshow', restored)
    window.addEventListener('mw-session-ended', refresh)
    const timer = setInterval(read, 30000)
    window.addEventListener('focus', read)
    return () => {
      active = false
      channel?.close()
      window.removeEventListener('pageshow', restored)
      window.removeEventListener('mw-session-ended', refresh)
      clearInterval(timer)
      window.removeEventListener('focus', read)
    }
  }, [state?.account, state?.enabled, state?.view])
  if (state?.authenticated) return children
  return (
    <main className="gate panel">
      <ShieldCheck />
      <h1>MarginWatch</h1>
      {!state ? (
        message ? (
          <button className="button" onClick={() => location.reload()}>
            Retry connection
          </button>
        ) : (
          <p>Opening workspace…</p>
        )
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            note('')
            lock(true)
            try {
              const r = await api('session', 'session', {
                name: data.get('name'),
                password: data.get('password'),
              })
              if (r.ok) {
                apply(await r.json())
                announceSessionChange()
              } else
                note(
                  r.status === 429
                    ? 'Please wait a minute before trying again.'
                    : 'Check your username and password.',
                )
            } catch {
              note('Unable to sign in. Check the connection.')
            } finally {
              lock(false)
            }
          }}
        >
          <p>
            Find Indian companies at risk of a drop in operating margin. Sign in to review the
            rankings and filings.
          </p>
          <label>
            Username
            <input name="name" autoComplete="username" required maxLength={64} />
          </label>
          <label>
            Password
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              required
              maxLength={256}
            />
          </label>
          <button className="button primary" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      )}
      {message && <p role="alert">{message}</p>}
    </main>
  )
}
function sessionChannel() {
  try {
    return new BroadcastChannel('mw-session')
  } catch {
    return null
  }
}
function announceSessionChange() {
  const channel = sessionChannel()
  channel?.postMessage('changed')
  channel?.close()
}
export function SignOut() {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!privateWorkspace()) return null
  async function logout() {
    setBusy(true)
    try {
      const result = await api('session', 'session', {}, 'DELETE')
      if (!result.ok) throw Error()
      announceSessionChange()
      window.dispatchEvent(new Event('mw-session-ended'))
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }
  return (
    <div>
      <button className="button" disabled={busy} onClick={logout}>
        <LogOut /> Sign out
      </button>
      {failed && <p role="alert">Sign-out failed. Check your connection and try again.</p>}
    </div>
  )
}
export function Alerts({
  codes,
  settings,
  live,
  restore,
}: {
  codes: string[]
  settings: { move: number; volume: number }
  live?: LiveStatus
  restore: (r: Rule) => void
}) {
  const [refresh, update] = useState(0),
    [busy, lock] = useState(false),
    [message, note] = useState('')
  const req = useData<Mail>('inbox?version=' + (live?.inbox || 0) + '&refresh=' + refresh)
  const d = req.data || req.previous
  const b = live?.desk?.broker
  if (!d)
    return (
      <>
        <SignOut />
        <State {...req} />
      </>
    )
  async function action(name: string) {
    lock(true)
    note('')
    try {
      const r = await api('v1/inbox', 'inbox', {
        action: name,
        ...(name === 'save' ? { codes, ...settings } : {}),
        through: d?.items[0]?.seq,
      })
      if (!r.ok) throw Error()
      note(
        name === 'save'
          ? 'Rules saved. The latest close has been checked.'
          : name === 'pause'
            ? 'Monitoring paused. Saved rules removed.'
            : 'Read status saved.',
      )
      update((v) => v + 1)
    } catch {
      note('Unable to save. Check your connection and try again.')
    } finally {
      lock(false)
    }
  }
  const changed =
    d.rules &&
    (d.rules.move !== settings.move ||
      d.rules.volume !== settings.volume ||
      d.rules.codes.join() !== codes.join())
  return (
    <section className="lab">
      <div className="labTitle">
        <div>
          <h1>Alert inbox</h1>
          <p>
            {d.enabled ? d.account : 'Local workspace'} · {d.unread} unread · latest 100 shown
          </p>
        </div>
        <SignOut />
      </div>
      <div className="labGrid">
        <section className="panel labSettings">
          <h2>
            <BellRing /> Server monitoring
          </h2>
          <p>
            {d.rules
              ? d.rules.codes.length +
                ' saved stocks · ±' +
                d.rules.move +
                '% move · ' +
                d.rules.volume +
                '× volume · ' +
                clock(d.rules.saved)
              : 'Monitoring is off. Save your watchlist to collect alerts when this tab is closed.'}
          </p>
          <div className="labRules">
            <b>This browser</b>
            <span>{codes.length} stocks</span>
            <span>±{settings.move}% move</span>
            <span>{settings.volume}× volume</span>
          </div>
          <p>
            Save your stock codes and thresholds to this server. Holdings and trade costs stay in
            this browser. <a href="#desk">Edit watchlist and signals</a>
          </p>
          <div className="row wrap">
            <button
              className="button primary"
              disabled={busy || !codes.length}
              onClick={() => action('save')}
            >
              {d.rules ? 'Update rules' : 'Save and scan'}
            </button>
            {changed && (
              <button
                className="button"
                disabled={busy}
                onClick={() => {
                  restore(d.rules!)
                  note('Saved watchlist and thresholds restored to this browser.')
                }}
              >
                Restore saved list
              </button>
            )}
            {d.rules && (
              <button className="button" disabled={busy} onClick={() => action('pause')}>
                Pause
              </button>
            )}
          </div>
          {message && <p role="status">{message}</p>}
        </section>
        <section className="panel labSettings">
          <h2>
            <Radio /> Feed status
          </h2>
          <div className="labSource">
            <span>BSE announcements</span>
            <b>{live?.interval ? 'Every ' + live.interval + ' s' : 'Connecting'}</b>
          </div>
          <div className="labSource">
            <span>Last daily close</span>
            <b>{live?.desk.session || 'Waiting'}</b>
          </div>
          <div className="labSource">
            <span>Upstox V3</span>
            <b>{b?.connected ? 'Connected' : b?.enabled ? 'Standby' : 'Unavailable'}</b>
          </div>
          <p>
            {b?.enabled
              ? (b.streamError || b.error || '') +
                ' ' +
                (b.subscribed || 0) +
                ' subscriptions · ' +
                b.points.length +
                ' recent trades. Regular weekday window 09:15–15:30 IST. Quotes expire after two minutes.'
              : 'No authorised quote feed for this account. Local Docker users can run npm run upstox from the project folder. Hosted workspaces use MW_UPSTOX_TOKEN.'}
          </p>
        </section>
      </div>
      <section className="panel labTest">
        <div className="row spread wrap">
          <h2>
            <Inbox /> Activity
          </h2>
          <button
            className="button small"
            disabled={busy || !d.unread}
            onClick={() => action('read')}
          >
            Mark all read
          </button>
        </div>
        <p>
          New BSE notices and validated results, closing moves and volume spikes, plus the first
          qualifying trade in each direction per day when enabled. Close alerts require ₹1 crore
          turnover and 100 trades. Alerts stay in this inbox.
        </p>
        {d.items.map((m) => (
          <a key={m.seq} className="labMessage" href={'#desk/' + m.code}>
            <div>
              <b>
                {!m.seen && <i />}
                {m.title}
              </b>
              <small>{m.body}</small>
            </div>
            <span>
              {m.code} <ArrowUpRight />
              <small>{clock(m.at)}</small>
            </span>
          </a>
        ))}
        {!d.items.length && (
          <p className="labEmpty">No alerts yet. New matches will appear here automatically.</p>
        )}
      </section>
    </section>
  )
}
