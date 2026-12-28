import { useState } from 'react'
import { Download, Search } from 'lucide-react'
import { Pagination, State, useData } from './common'
import { writeCSV } from './desk-data'
type Case = {
  ticker: string
  code: string
  target: string
  eligible: number
  trial: number
  flat: number
  threshold: number
  drop: number | null
  reference: string
  source: string
  result: string
  cutoff: string
  published: string
}
export function TransferCases({ budget }: { budget: number }) {
  const req = useData<{ rows: Case[] }>('transfer-cases')
  const [filter, choose] = useState('disagree'),
    [q, query] = useState(''),
    [page, go] = useState(1)
  if (!req.data) return <State {...req} />
  const list = req.data.rows
  if (!list.length) return <p>No matching case archive for this release.</p>
  const label = (r: Case) => {
    const k = Math.ceil((r.eligible * budget) / 100)
    return r.trial <= k
      ? r.flat <= k
        ? 'Both'
        : '4.2 only'
      : r.flat <= k
        ? 'Last margin only'
        : 'Neither'
  }
  const trial = list.filter((r) => label(r) === '4.2 only')
  const flat = list.filter((r) => label(r) === 'Last margin only')
  const hits = (rs: Case[]) => rs.filter((r) => r.drop !== null && r.drop >= 2).length
  const observed = (rs: Case[]) => rs.filter((r) => r.drop !== null).length
  const matches = list
    .filter(
      (r) =>
        (r.ticker + ' ' + r.code + ' ' + r.target).toLowerCase().includes(q.trim().toLowerCase()) &&
        (filter === 'all' ||
          (filter === 'disagree' && label(r).includes('only')) ||
          filter === label(r) ||
          (filter === 'missed' &&
            r.drop != null &&
            r.drop >= 2 &&
            r.trial > Math.ceil((r.eligible * budget) / 100)) ||
          (filter === 'false' &&
            r.drop != null &&
            r.drop < 2 &&
            r.trial <= Math.ceil((r.eligible * budget) / 100))),
    )
    .sort((a, b) => b.target.localeCompare(a.target) || a.trial - b.trial)
  const current = Math.max(1, Math.min(page, Math.ceil(matches.length / 8)))
  return (
    <div className="mwCases">
      <h2>Which decisions changed?</h2>
      <p>
        Both methods selected {list.filter((r) => label(r) === 'Both').length} of the same
        company-quarters. Each chose {trial.length} different ones. Of those, 4.2 caught{' '}
        {hits(trial)} drops in {observed(trial)} observed results. Last margin caught {hits(flat)}{' '}
        in {observed(flat)}.
      </p>
      <div className="labToolbar">
        <label className="deskSearch">
          <Search />
          <input
            aria-label="Search historical decisions"
            placeholder="Ticker, code or quarter"
            value={q}
            onChange={(ev) => {
              query(ev.target.value)
              go(1)
            }}
          />
        </label>
        <select
          aria-label="Historical decisions"
          value={filter}
          onChange={(ev) => {
            choose(ev.target.value)
            go(1)
          }}
        >
          <option value="disagree">Disagreements</option>
          <option>4.2 only</option>
          <option>Last margin only</option>
          <option>Both</option>
          <option value="missed">4.2 missed drops</option>
          <option value="false">4.2 false alarms</option>
          <option value="all">All cases</option>
        </select>
        <button
          className="button small"
          disabled={!matches.length}
          onClick={() =>
            writeCSV('transfer-top-' + budget, [
              [
                'ticker',
                'code',
                'target',
                'cutoff',
                'budget_pct',
                'eligible',
                'rank_42',
                'rank_flat',
                'trigger_pct',
                'actual_yoy_drop_pp',
                'published',
                'source',
                'year_ago',
                'result',
              ],
              ...matches.map((x) => [
                x.ticker,
                x.code,
                x.target,
                x.cutoff,
                budget,
                x.eligible,
                x.trial,
                x.flat,
                x.threshold,
                x.drop,
                x.published,
                x.source,
                x.reference,
                x.result,
              ]),
            ])
          }
        >
          <Download /> Cases
        </button>
      </div>
      <div className="labOverflow" tabIndex={0} role="region" aria-label="Scrollable data table">
        <table>
          <thead>
            <tr>
              {[
                'Company',
                'Target',
                'Selected by',
                '4.2 / flat rank',
                'Trigger',
                'Outcome',
                'Original filings',
              ].map((name) => (
                <th key={name}>{name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matches.slice((current - 1) * 8, current * 8).map((r) => (
              <tr key={r.target + r.code}>
                <td>
                  <a className="mwRef" href={'#history/' + r.code}>
                    {r.ticker}
                  </a>
                </td>
                <td>{r.target}</td>
                <td>{label(r)}</td>
                <td>
                  #{r.trial} / #{r.flat}
                </td>
                <td>≤ {r.threshold.toFixed(2)}%</td>
                <td>
                  {r.drop == null ? (
                    'Unobserved'
                  ) : (
                    <span className={r.drop >= 2 ? 'labDown' : 'labUp'}>
                      {(r.threshold + 2 - r.drop).toFixed(2)}% ·{' '}
                      {r.drop >= 2 ? 'Triggered' : 'Above'}
                    </span>
                  )}
                </td>
                <td>
                  <a className="mwRef" target="_blank" rel="noreferrer" href={r.reference}>
                    Year ago
                  </a>{' '}
                  ·{' '}
                  <a className="mwRef" target="_blank" rel="noreferrer" href={r.source}>
                    Input
                  </a>
                  {r.result && (
                    <>
                      {' '}
                      ·{' '}
                      <a className="mwRef" target="_blank" rel="noreferrer" href={r.result}>
                        Result
                      </a>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!matches.length && <p>No decisions match these filters.</p>}
      </div>
      <Pagination page={current} total={matches.length} size={8} change={go} />
    </div>
  )
}
