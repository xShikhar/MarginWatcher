import {
  Activity,
  House,
  ChartNoAxesCombined,
  Bell,
  LayoutGrid,
  ChevronRight,
  LayoutDashboard,
  SlidersHorizontal,
  History,
  BookOpen,
  Radio,
  FileCheck2,
  BriefcaseBusiness,
  Sparkles,
  ListChecks,
  ScanSearch,
  Star,
  Telescope,
} from 'lucide-react'
import { Modal } from './common'
import { motion, useReducedMotion } from 'motion/react'

const destinations = [
  ['home', 'Home', House],
  ['history', 'Earnings', ChartNoAxesCombined],
  ['desk', 'Market', Activity],
  ['alerts', 'Alerts', Bell],
] as const

export function MainNav({ section, open }: { section: string; open: () => void }) {
  const page = section.split('/')[0].slice(1) || 'home'
  const current = ['wire', 'results', 'book'].includes(page) ? 'desk' : page
  const reduced = useReducedMotion()
  const marker = (
    <motion.span
      aria-hidden="true"
      className="activePage"
      layoutId={reduced ? undefined : 'activePage'}
      transition={{ type: 'spring', stiffness: 440, damping: 39 }}
    />
  )
  return (
    <nav className="mainNav" aria-label="Main">
      {destinations.map(([id, name, Icon]) => (
        <a key={id} href={'#' + id} aria-current={current === id ? 'page' : undefined}>
          {current === id && marker}
          <Icon />
          {name}
        </a>
      ))}
      <button
        onClick={open}
        aria-haspopup="dialog"
        aria-current={destinations.some(([id]) => id === current) ? undefined : 'page'}
      >
        {!destinations.some(([id]) => id === current) && marker}
        <LayoutGrid />
        Tools
      </button>
    </nav>
  )
}

const groups = [
  [
    'Earnings research',
    [
      ['Review queue', 'Filter and export the priority list', 'history/review', ListChecks],
      ['Following', 'Companies you follow', 'history/watch', Star],
      ['Results monitor', 'Compare forecasts with results', 'history/monitor', FileCheck2],
      ['Signals', 'Costs, peers and earnings calls', 'history/signals', Telescope],
    ],
  ],
  [
    'Market and filings',
    [
      ['Company analysis', 'Break down costs or add a company', 'analysis', LayoutDashboard],
      ['Pricing simulator', 'Test changes in costs and prices', 'pricing', SlidersHorizontal],
      ['Disclosures', 'Search company announcements', 'wire', Radio],
      ['Results', 'Latest filings and source health', 'results', FileCheck2],
      ['Holdings', 'Track your portfolio', 'book', BriefcaseBusiness],
      ['Ask AI', 'Search public financial evidence', 'ask', Sparkles],
    ],
  ],
  [
    'Model and methods',
    [
      ['Backtest', 'Compare historical predictions', 'history/test', History],
      ['Model evidence', 'Check accuracy and limitations', 'history/validation', ScanSearch],
      ['Earnings replay', 'Practise on past US earnings', 'replay', History],
      ['Research', 'Data and methodology', 'research', BookOpen],
    ],
  ],
] as const

export function Tools({
  close,
  go,
  ask,
}: {
  close: () => void
  go: (index: number) => void
  ask: () => void
}) {
  return (
    <Modal title="All tools" close={close} wide>
      <div className="toolDirectory">
        {groups.map(([title, items]) => (
          <section key={title}>
            <h3>{title}</h3>
            {items.map(([label, desc, route, Icon]) => {
              const content = (
                <>
                  <Icon />
                  <span>
                    {label}
                    <small>{desc}</small>
                  </span>
                  <ChevronRight />
                </>
              )
              if (route === 'ask')
                return (
                  <button key={route} onClick={ask}>
                    {content}
                  </button>
                )
              if (route === 'analysis' || route === 'pricing')
                return (
                  <button key={route} onClick={() => go(route === 'analysis' ? 0 : 1)}>
                    {content}
                  </button>
                )
              return (
                <a key={route} href={'#' + route} onClick={close}>
                  {content}
                </a>
              )
            })}
          </section>
        ))}
      </div>
    </Modal>
  )
}
