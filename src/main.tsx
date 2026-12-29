import { workspaceFetch } from './owner'
import { createRoot } from 'react-dom/client'
import { lazy, Suspense, useState, useEffect, useMemo } from 'react'
import {
  LayoutDashboard,
  SlidersHorizontal,
  History,
  Radio,
  BookOpen,
  Sun,
  Moon,
  Search,
  Plus,
  ArrowDownUp,
  ArrowDown,
  ArrowUp,
  ArrowRight,
  CircleHelp,
  Download,
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/dm-sans'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './styles.css'
import './lab.css'
import './monitor.css'
import { useLive } from './live'
import { useBriefing, type BriefingRequest } from './Home'
import { FilingModal } from './Results'
import Desk from './Desk'
import './desk.css'
import { MainNav, Tools } from './Navigation'
import './home.css'
import './edition.css'
import { Access, SignOut } from './Access'
import Analyst from './Analyst'
import { defaults, sequential, signed, tone, type Company, type Snapshot } from './finance'
import { Logo, State, Modal, useData } from './common'
const Terminal = lazy(() => import('./Terminal'))
const Replay = lazy(() => import('./Replay'))
const Research = lazy(() => import('./Research'))
const Analysis = lazy(() => import('./Analysis'))
const Entry = lazy(() => import('./Analysis').then((m) => ({ default: m.Entry })))
const views = [
  { title: 'Company analysis', short: 'Analysis', icon: LayoutDashboard, id: 'analysis' },
  { title: 'Pricing simulator', short: 'Pricing', icon: SlidersHorizontal, id: 'pricing' },
  { title: 'Earnings replay', short: 'Replay', icon: History, id: 'replay' },
  { title: 'Research', short: 'Research', icon: BookOpen, id: 'research' },
  { title: 'Live desk', short: 'Live', icon: Radio, id: 'desk' },
]
const route = () =>
  [
    '',
    '#',
    '#home',
    '#wire',
    '#book',
    '#results',
    '#desk',
    '#history',
    '#terminal',
    '#alerts',
  ].includes(location.hash.split('/')[0])
    ? 4
    : Math.max(
        0,
        views.findIndex((v) => v.id === location.hash.slice(1).split('/')[0]),
      )
function Directory({
  live,
  results,
  companies,
  pick,
  close,
  add,
}: {
  live: boolean
  results?: BriefingRequest
  companies: Company[]
  pick: (s: string) => void
  close: () => void
  add: () => void
}) {
  const [q, query] = useState(''),
    [sel, highlight] = useState(0)
  const [stocks, index] = useState<{ code: string; symbol: string; name: string }[]>([])
  useEffect(() => {
    if (!live) return
    const c = new AbortController()
    workspaceFetch('/api/v1/directory', { signal: c.signal })
      .then((r) => r.json())
      .then((rows) => {
        if (!c.signal.aborted && Array.isArray(rows)) index(rows)
      })
      .catch(() => {})
    return () => c.abort()
  }, [live])
  const term = q.toLowerCase().trim()
  const marketMatches =
    term.length >= 2
      ? stocks
          .filter((x) => [x.code, x.name, x.symbol].join(' ').toLowerCase().includes(term))
          .sort(
            (a, b) =>
              Number(b.symbol.toLowerCase() === term) - Number(a.symbol.toLowerCase() === term),
          )
          .slice(0, 30)
          .map((x) => ({
            symbol: 'SC:' + x.code,
            company: x.name,
            industry: x.symbol + ' · BSE ' + x.code + ' · Market',
          }))
      : []
  const matches = [
    ...(term.length >= 2
      ? (results?.data?.companies || [])
          .filter((r) => [r.name, r.code, r.ticker].join(' ').toLowerCase().includes(term))
          .sort(
            (a, b) =>
              Number(b.ticker.toLowerCase() === term) - Number(a.ticker.toLowerCase() === term) ||
              (a.rank ?? Infinity) - (b.rank ?? Infinity),
          )
          .slice(0, 8)
          .map((r) => ({
            symbol: 'ER:' + r.code,
            company: r.name,
            industry: r.ticker + ' · Earnings' + (r.rank ? ' · Review rank #' + r.rank : ''),
          }))
      : []),
    ...companies
      .filter((r) =>
        [r.company, r.symbol, r.industry, r.line, r.bse, r.bseCode]
          .join(' ')
          .toLowerCase()
          .includes(term),
      )
      .slice(0, 35),
    ...marketMatches,
  ]
  function move(n: number) {
    highlight(n)
    document.getElementById('match-' + n)?.scrollIntoView({ block: 'nearest' })
  }
  return (
    <Modal title="Find a company" close={close}>
      <label className="searchline">
        <Search />
        <input
          autoFocus
          placeholder="Company, symbol, industry or cost"
          aria-label="Search companies"
          value={q}
          onChange={(e) => {
            query(e.target.value)
            move(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              move(Math.max(0, Math.min(matches.length - 1, sel + (e.key === 'ArrowUp' ? -1 : 1))))
            }
            if (e.key === 'Enter' && matches[sel]) pick(matches[sel].symbol)
          }}
        />
      </label>
      <div className="matches">
        {matches.map((r, i) => (
          <button
            id={'match-' + i}
            key={r.symbol}
            className={'row ' + (sel === i ? 'selected' : '')}
            onClick={() => pick(r.symbol)}
          >
            {'line' in r ? (
              <Logo r={r} />
            ) : (
              <span className="monogram">{r.company.slice(0, 2)}</span>
            )}
            <span>
              {r.company}
              <small>{'line' in r ? r.symbol + ' · ' + r.industry : r.industry}</small>
            </span>
            <ArrowRight />
          </button>
        ))}
        {!matches.length && <p>No company matches. Try another term or enter your own figures.</p>}
      </div>
      <button className="button full" onClick={add}>
        <Plus /> {companies.some((r) => r.custom) ? 'Edit private company' : 'Add company'}
      </button>
    </Modal>
  )
}
function Watch({
  companies,
  symbol,
  pick,
  seq,
  add,
}: {
  companies: Company[]
  symbol: string
  pick: (s: string) => void
  seq: boolean
  add: () => void
}) {
  const [sort, order] = useState(0)
  const sorted = [...companies].sort((a, b) =>
    sort === 0
      ? a.company.localeCompare(b.company)
      : a.change_pp == null
        ? 1
        : b.change_pp == null
          ? -1
          : (a.change_pp - b.change_pp) * (sort === 1 ? 1 : -1),
  )
  return (
    <aside>
      <div className="watchhead row spread">
        <div className="row">
          <h2>Watchlist</h2>
          <small>{companies.length}</small>
        </div>
        <button
          className="icon"
          title="Change sort order"
          aria-label="Change sort order"
          onClick={() => order((sort + 1) % 3)}
        >
          <ArrowDownUp />
        </button>
      </div>
      <div className="watchlabel row spread">
        <button onClick={() => order(0)}>Company{sort === 0 && <ArrowDown />}</button>
        <button onClick={() => order(sort === 1 ? 2 : 1)}>
          Margin Δ {seq ? 'QoQ' : 'YoY'}
          {sort === 1 ? <ArrowDown /> : sort === 2 ? <ArrowUp /> : null}
        </button>
      </div>
      <div className="watchscroll">
        {sorted.map((r) => (
          <button
            className={'watchrow row ' + (r.symbol === symbol ? 'active' : '')}
            aria-pressed={r.symbol === symbol}
            onClick={() => pick(r.symbol)}
            key={r.symbol}
          >
            <Logo r={r} />
            <span className="companyname">
              <strong>{r.company}</strong>
              <small>{r.bse ? r.bse + ' · ' + r.basis : r.symbol}</small>
            </span>
            <b className={tone(r.change_pp)}>
              {r.change_pp == null ? (
                '—'
              ) : (
                <>
                  {signed(r.change_pp)}
                  <span>
                    {' '}
                    pp
                    {r.mode && (r.mode === 'q') !== seq
                      ? ' ' + (r.mode === 'q' ? 'QoQ' : 'YoY')
                      : ''}
                  </span>
                </>
              )}
            </b>
          </button>
        ))}
      </div>
      <div className="asidebottom">
        <button onClick={add} className="button full">
          <Plus />
          {sorted.some((r) => r.custom) ? 'Edit private company' : 'Add company'}
        </button>
      </div>
    </aside>
  )
}
function App() {
  const state = useData<Snapshot>('overview')
  const [doc, focus] = useState(''),
    [scope, chooseScope] = useState('')
  const [section, changeSection] = useState(location.hash)
  const [selectedView, show] = useState(route),
    [symbol, choose] = useState(location.hash.split('/')[1] || 'APOLLOTYRE')
  const [user, save] = useState<{ r: Company; values: number[] }>()
  const [popup, setPopup] = useState(''),
    [seq, setSeq] = useState(false)
  const [s, configure] = useState<Record<string, number[]>>({})
  const [dark, toggle] = useState(document.documentElement.dataset.mode === 'dark')
  const monitoring = Boolean(state.data?.monitoring)
  const earnings = selectedView === 4 && (!section || /^#(home|history)(\/|$)/.test(section))
  const needsCatalog =
    selectedView < 2 ||
    /^#(desk|wire|book)(\/|$)/.test(section) ||
    ['search', 'release', 'ask'].includes(popup)
  const live = useLive(monitoring, needsCatalog)
  const briefing = useBriefing(
    monitoring && earnings && (!section.startsWith('#history') || popup === 'search'),
    live.status?.history?.at ?? 0,
  )
  const all = useMemo(
    () => [
      ...(live.catalog?.companies ?? state.data?.companies ?? []),
      ...(live.catalog?.stocks ?? []),
    ],
    [live.catalog, state.data],
  )
  const base = useMemo(
    () => [
      ...(user ? [user.r] : []),
      ...all.filter(
        (x) => !x.symbol.startsWith('BSE') || x.symbol === symbol || live.pinned.includes(x.symbol),
      ),
    ],
    [user, all, symbol, live.pinned],
  )
  const search = () => setPopup('search'),
    close = () => setPopup(''),
    add = () => setPopup('add')
  useEffect(() => {
    const routeChange = () => {
      show(route())
      changeSection(location.hash)
      if (route() < 2 && location.hash.split('/')[1]) choose(location.hash.split('/')[1])
      close()
      scrollTo({ top: 0 })
    }
    const keyboard = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!document.querySelector('dialog[open]')) search()
      }
    }
    window.addEventListener('hashchange', routeChange)
    window.addEventListener('keydown', keyboard)
    return () => {
      window.removeEventListener('hashchange', routeChange)
      window.removeEventListener('keydown', keyboard)
    }
  }, [])
  useEffect(() => {
    document.documentElement.dataset.mode = dark ? 'dark' : 'light'
    try {
      localStorage.setItem('mw-appearance', dark ? 'dark' : 'light')
    } catch {}
  }, [dark])
  const view = selectedView === 4 && !state.data?.monitoring ? 0 : selectedView
  useEffect(() => {
    const tab = section.split('/')[0].slice(1)
    const labels: Record<string, string> = {
      desk: 'Market',
      terminal: 'Trading terminal',
      book: 'Holdings',
      results: 'Results',
      alerts: 'Alerts',
      wire: 'Disclosures',
      history: 'Earnings',
    }
    document.title =
      'MarginWatch — ' + (view === 4 ? labels[tab] || 'Margin risk overview' : views[view].title)
  }, [view, section])
  if (!state.data)
    return (
      <>
        {state.error && <SignOut />}
        <State {...state} />
      </>
    )
  const data = state.data
  const ask = (value: string) => {
    chooseScope(value)
    setPopup('ask')
  }
  const inspect = (value: string) => {
    focus(value)
    setPopup('release')
  }
  const list = seq && view < 2 ? base.map(sequential) : base
  const r = list.find((c) => c.symbol === symbol) ?? list.find((c) => c.symbol === 'APOLLOTYRE')!
  function go(i: number, ticker = r.symbol) {
    close()
    location.hash = views[i].id + (i < 2 && !ticker.startsWith('PRIVATE') ? '/' + ticker : '')
    show(i)
    choose(ticker)
    scrollTo({ top: 0 })
  }
  const pick = (ticker: string) => {
    if (ticker.startsWith('ER:')) {
      close()
      location.hash = 'history/' + ticker.slice(3)
      return
    }
    if (ticker.startsWith('SC:')) {
      close()
      const h = (section.startsWith('#terminal') ? '#terminal/' : '#desk/') + ticker.slice(3)
      if (section === h && h.startsWith('#desk/')) changeSection('#desk')
      location.hash = h
      return
    }
    go(view === 1 ? 1 : 0, ticker)
  }
  return (
    <>
      <header>
        <div className="top">
          <button
            className="brand"
            onClick={() => (data.monitoring ? (location.hash = 'home') : go(0, 'APOLLOTYRE'))}
          >
            <img src="/mw.svg" alt="" />
            MarginWatch
          </button>
          {data.monitoring ? (
            <MainNav section={section} open={() => setPopup('tools')} />
          ) : (
            <nav aria-label="Main">
              {views.slice(0, 4).map(({ title, icon: Icon, short, id }, i) => (
                <button
                  aria-current={i === view ? 'page' : undefined}
                  key={id}
                  onClick={() => go(i)}
                >
                  <Icon />
                  <span>{title}</span>
                  <span className="mobile">{short}</span>
                  {i === view && <i />}
                </button>
              ))}
            </nav>
          )}
          <div className="row util">
            <button className="globalSearch row" onClick={search} aria-label="Find company">
              <Search />
              <span>Find company</span>
              <kbd
                aria-hidden="true"
                data-shortcut={navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K'}
              />
            </button>
            <button
              className="icon"
              aria-label={dark ? 'Use light theme' : 'Use dark theme'}
              title="Switch theme"
              onClick={() => toggle(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <button className="icon" aria-label="Help" onClick={() => setPopup('help')}>
              <CircleHelp />
            </button>
          </div>
        </div>
      </header>
      <div className={'layout ' + (view < 2 ? 'withList' : '')}>
        {view < 2 && <Watch companies={list} pick={pick} add={add} symbol={r.symbol} seq={seq} />}
        <main data-section={section}>
          {needsCatalog &&
            live.catalogError &&
            !(view < 2 && !live.catalog && symbol.startsWith('BSE')) && (
              <p className="note" role="status">
                Company reports could not refresh. Some financial details may be missing or out of
                date.{' '}
                <button className="text" onClick={live.retryCatalog}>
                  Retry reports
                </button>
              </p>
            )}
          <Suspense fallback={<State retry={() => location.reload()} />}>
            {view < 2 && monitoring && !live.catalog && symbol.startsWith('BSE') ? (
              <State error={live.catalogError} retry={live.retryCatalog} />
            ) : view < 2 ? (
              <Analysis
                companies={base}
                r={r}
                search={search}
                seq={r.mode ? r.mode === 'q' : seq}
                ask={data.monitoring ? () => ask(r.symbol) : undefined}
                feed={r.releaseId ? () => inspect(r.releaseId!) : undefined}
                setSeq={setSeq}
                settings={s[r.symbol] || defaults}
                setSettings={(v) => configure({ ...s, [r.symbol]: v })}
                edit={add}
                pricing={view === 1}
                openPricing={() => go(1)}
              />
            ) : view === 4 && data.monitoring && section.split('/')[0] === '#terminal' ? (
              <Terminal live={live.status} code={section.split('/')[1]} dark={dark} ask={ask} />
            ) : view === 4 && data.monitoring ? (
              <Desk
                briefing={briefing}
                live={live}
                section={section}
                select={inspect}
                analyze={pick}
                ask={ask}
              />
            ) : view === 2 ? (
              <Replay snapshot={data} />
            ) : (
              <Research snapshot={data} />
            )}
          </Suspense>
          <footer>
            <span>
              MarginWatch ·{' '}
              {data.monitoring ? 'BSE monitor + research snapshot' : 'Research snapshot'}
            </span>
            <button className="text" onClick={() => go(3)}>
              Data & methodology <ArrowRight />
            </button>
          </footer>
        </main>
      </div>
      {!live.message && live.wireAlert && (
        <div role="status" className="alertBar">
          <button
            onClick={() => {
              location.hash = 'wire'
              live.clearWire()
            }}
          >
            {live.wireAlert}
          </button>
          <button aria-label="Dismiss alert" onClick={live.clearWire}>
            ×
          </button>
        </div>
      )}
      {live.message && (
        <div role="status" className="alertBar">
          <button
            onClick={() => {
              location.hash = 'results'
              live.dismiss()
            }}
          >
            {live.message}
          </button>
          <button aria-label="Dismiss alert" onClick={live.dismiss}>
            ×
          </button>
        </div>
      )}
      {popup === 'release' && (
        <FilingModal id={doc} live={live} close={close} analyze={pick} ask={ask} />
      )}
      {popup === 'ask' && (
        <Analyst companies={all} symbol={scope} close={close} open={pick} ready={live.status?.ai} />
      )}
      {popup === 'search' && (
        <Directory
          live={Boolean(data.monitoring)}
          results={earnings ? briefing : undefined}
          {...{ companies: [...(user ? [user.r] : []), ...all], pick, add, close }}
        />
      )}
      {popup === 'add' && (
        <Suspense fallback={<State retry={() => location.reload()} />}>
          <Entry
            initial={user && { values: user.values, name: user.r.company, line: user.r.line }}
            close={close}
            save={(r, values) => {
              save({ r, values })
              pick(r.symbol)
            }}
          />
        </Suspense>
      )}
      {popup === 'tools' && <Tools close={close} go={go} ask={() => ask('MARKET')} />}
      {popup === 'help' && (
        <Modal title="Using MarginWatch" close={close}>
          <SignOut />
          {data.monitoring && (
            <>
              <h3>Where to start</h3>
              <p>
                On{' '}
                <a href="#home" onClick={close}>
                  Home
                </a>
                , open a ranked company to see how its operating margin has changed. Follow it to
                keep it on your list, then save monitoring in{' '}
                <a href="#alerts" onClick={close}>
                  Alerts
                </a>
                .
              </p>
              <p>
                Use Earnings for quarterly filings and forecasts, Market for prices and disclosures,
                and{' '}
                <button className="text" onClick={() => setPopup('tools')}>
                  Tools
                </button>{' '}
                for simulations, AI and model tests.
              </p>
            </>
          )}
          <h3>Company analysis</h3>
          <p>
            Search with <kbd>Ctrl K</kbd> or <kbd>⌘ K</kbd> to switch company or enter private
            figures. Select YoY or QoQ when the matching period is available. Margin changes use
            percentage points (pp).
          </p>
          <h3>Pricing simulator</h3>
          <p>
            Adjust costs, exposure, timing and price. Each company retains its own inputs until you
            reload this tab. Export saves the current comparison and scenario.
          </p>
          {data.monitoring && (
            <>
              <h3>Results and AI</h3>
              <p>
                Results monitors BSE releases while the server is running. Follow newly analyzed
                issuers to keep them in this browser. Ask AI searches public filings and financial
                evidence locally. Private entries stay in your tab.
              </p>
            </>
          )}
          <h3>Earnings replay</h3>
          <p>
            Choose your review capacity and model, then reveal outcomes from historical filings. The
            US study is separate from the Indian cost examples.
          </p>
          <a className="button" href="/api/v1/offline" download>
            <Download /> Download classic offline dashboard
          </a>
        </Modal>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(
  <Access>
    <App />
  </Access>,
)
