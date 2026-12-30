import { useState, useRef } from 'react'
import {
  ChartCandlestick,
  Search,
  X,
  ChartNoAxesCombined,
  Bell,
  LayoutGrid,
  ChevronRight,
  LayoutDashboard,
  History,
  Radio,
  FileCheck2,
  ListChecks,
  ScanSearch,
  Star,
  Telescope,
} from 'lucide-react'
import { Modal } from './common'

const destinations = [
  ['home', 'Review', ListChecks],
  ['history', 'Companies', ChartNoAxesCombined],
  ['history/monitor', 'Outcomes', FileCheck2],
] as const

export function MainNav({ section, open }: { section: string; open: () => void }) {
  const page = section.split('/')[0].slice(1) || 'home'
  const current =
    section === '#history/monitor' ? 'history/monitor' : page === 'analysis' ? 'history' : page
  const marker = <span aria-hidden="true" className="activePage" />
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
        More
      </button>
    </nav>
  )
}

const navigation = [
  [
    'Workspace',
    [
      ['Review budget', 'Set shortlist size and compare methods', 'history/review', ListChecks],
      ['Following', 'Saved companies', 'history/watch', Star],
      ['Alerts', 'Monitoring and inbox', 'alerts', Bell],
    ],
  ],
  [
    'Source documents',
    [
      ['Results', 'Recent filings and source health', 'results', FileCheck2],
      ['Disclosures', 'Company announcements', 'wire', Radio],
      ['Signals', 'Review the supporting evidence', 'history/signals', Telescope],
    ],
  ],
  [
    'Research',
    [
      ['Company analysis', 'Compare costs per ₹100 of sales', 'analysis', LayoutDashboard],
      ['Backtest', 'Check both methods at the same budget', 'history/test', History],
      ['Model evidence', 'Limitations and validation', 'history/validation', ScanSearch],
    ],
  ],
] as const

export function Tools({
  close,
  go,
  privateFeed,
}: {
  close: () => void
  go: (index: number) => void
  privateFeed: boolean
}) {
  const groups = privateFeed
    ? [
        ...navigation,
        [
          'Personal use',
          [['Terminal', 'Your private quote feed', 'terminal', ChartCandlestick]],
        ] as const,
      ]
    : navigation
  const [query, type] = useState('')
  const tools = useRef<HTMLDivElement>(null)
  const words = query.toLowerCase().trim().split(/\s+/)
  const matches = (label: string, desc: string) =>
    words.every((q) => (label + ' ' + desc).toLowerCase().includes(q))
  const count = groups.reduce(
    (n, [, items]) => n + items.filter(([label, desc]) => matches(label, desc)).length,
    0,
  )
  return (
    <Modal title="Research workspace" close={close} wide>
      <div className="findTool">
        <Search size={18} />
        <input
          aria-label="Search tools"
          value={query}
          onChange={(e) => type(e.target.value)}
          placeholder="Find a tool by name or task"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && count)
              tools.current?.querySelector<HTMLElement>('a, button')?.click()
          }}
        />
        <span role="status">
          {count} {count === 1 ? 'tool' : 'tools'}
        </span>
        {query && (
          <button aria-label="Clear tool search" onClick={() => type('')}>
            <X size={16} />
          </button>
        )}
      </div>
      {!count && <p className="toolEmpty">No tools found. Try “costs”, “alerts” or “filings”.</p>}
      <div ref={tools} className="toolDirectory">
        {groups.map(([title, items]) => (
          <section key={title} hidden={!items.some(([label, desc]) => matches(label, desc))}>
            <h3>{title}</h3>
            {items.map(([label, desc, route, Icon]) => {
              if (!matches(label, desc)) return null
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
              if (route === 'analysis')
                return (
                  <button key={route} onClick={() => go(0)}>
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
