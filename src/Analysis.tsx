import { useState, type FormEvent } from 'react'
import { motion, MotionConfig } from 'motion/react'
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  Download,
  Package,
  Percent,
  ReceiptText,
  RotateCcw,
  SlidersHorizontal,
  Wallet,
  LockKeyhole,
  Pencil,
  Sparkles,
} from 'lucide-react'
import { Change, Help, Logo, Modal, Moving, Select } from './common'
import {
  compare,
  defaults,
  exportReview,
  fmt,
  money,
  pct,
  pp,
  project,
  ratio,
  signed,
  tone,
  type Company,
} from './finance'
import { Flow, proxy } from './Flow'
export type WorkspaceProps = {
  r: Company
  companies: Company[]
  seq: boolean
  setSeq: (v: boolean) => void
  settings: number[]
  setSettings: (v: number[]) => void
  search: () => void
  edit: () => void
  openPricing: () => void
  pricing: boolean
  ask?: () => void
  feed?: () => void
}
function Kpis({ r, label }: { r: Company; label: string }) {
  const cards = [
    { icon: Wallet, name: 'Revenue', val: money(r.sales), v: r.growth },
    {
      icon: Package,
      name: r.line + ' cost',
      val: money(r.driver),
      v: ratio(r.driver, r.prev_driver),
      invert: true,
    },
    {
      icon: ChartNoAxesCombined,
      name: 'Operating profit',
      val: money(r.profit),
      v: ratio(r.profit, r.prev_profit),
      help: proxy,
    },
    {
      icon: Percent,
      name: 'Profit margin',
      val: pct(r.margin),
      v: r.change_pp,
      help: 'Profit proxy divided by operating revenue. Changes are in percentage points (pp).',
    },
  ]
  return (
    <div className="kpis">
      {cards.map(({ icon: Icon, name, val, v, help, invert }, i) => (
        <div className="kpi" key={i}>
          <div className="row">
            <Icon />
            <span>{i === 1 && r.line.toLowerCase().endsWith('cost') ? r.line : name}</span>
            {help && <Help text={help} />}
          </div>
          <motion.strong key={val} initial={{ opacity: 0.4 }} animate={{ opacity: 1 }}>
            {val}
            {i !== 3 && <small>Cr</small>}
          </motion.strong>
          {r.mode === 'none' ? (
            <small>{r.periodLabel}</small>
          ) : (
            <div className="row delta">
              <Change v={v} unit={i === 3 ? ' pp' : '%'} invert={invert} />
              <small>{label}</small>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
function Bridge({ r, old }: { r: Company; old: string }) {
  const [open, set] = useState(false)
  const peak = r.prev_margin + r.selected_pp
  const items: [string, number, number][] = [
    [old, 0, r.prev_margin],
    [r.line, r.prev_margin, peak],
    ['Other costs', peak, r.margin],
    [r.periodLabel || (r.custom ? 'Current' : 'Sep ’26'), 0, r.margin],
  ]
  const min = Math.min(0, peak, r.prev_margin, r.margin),
    range = Math.max(1, Math.max(0, peak, r.prev_margin, r.margin) - min)
  return (
    <div className="panel bridge">
      <div className="row spread">
        <div className="row">
          <h2>Margin bridge</h2>
          <Help text="How changes in the cost of each ₹100 of sales affected margin. The dotted line carries the last total forward." />
        </div>
        <button className="text" onClick={() => set(true)}>
          Details <ArrowUpRight />
        </button>
      </div>
      <div className="waterfall">
        <div className="zero" style={{ bottom: (-min / range) * 100 + '%' }} />
        {items.map(([label, a, b], i) => {
          const val = b - a,
            total = i === 0 || i === 3
          const color = total ? 'total' : val < 0 ? 'minus' : 'plus'
          return (
            <div className="column" key={i}>
              <motion.div
                className={'bar ' + color}
                initial={false}
                transition={{ type: 'spring', bounce: 0, duration: 0.4 }}
                animate={{
                  bottom: (100 * (Math.min(a, b) - min)) / range + '%',
                  height: (Math.abs(val) * 100) / range + '%',
                }}
              >
                <strong>{total ? pct(b) : pp(val)}</strong>
              </motion.div>
              {i < 3 && (
                <div className="carry" style={{ bottom: ((b - min) / range) * 100 + '%' }} />
              )}
              <span>{label}</span>
            </div>
          )
        })}
      </div>
      <div className="bridgeFoot">
        <span>Net margin change</span>
        <b className={tone(r.change_pp)}>{pp(r.change_pp)}</b>
      </div>
      {open && (
        <Modal title="Margin reconciliation" close={() => set(false)}>
          <Accounting r={r} old={old} />
        </Modal>
      )}
    </div>
  )
}
function Accounting({ r, old }: { r: Company; old: string }) {
  const curr = r.periodLabel || (r.custom ? 'Current' : 'Sep ’26')
  const cell = (a: number, b: number, c: string) => [c, money(a), money(b)]
  const rows = [
    cell(r.prev_sales, r.sales, 'Revenue'),
    cell(r.prev_driver, r.driver, r.line),
    cell(r.prev_rest, r.rest, 'Other costs'),
    cell(r.prev_profit, r.profit, 'Profit proxy'),
    ['Margin', pct(r.prev_margin), pct(r.margin)],
  ]
  return (
    <>
      <p>{proxy}</p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>₹ crore</th>
              <th>{old}</th>
              <th>{curr}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {row.map((x, j) => (
                  <td key={j}>{x}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Change in profit · ₹ crore</h3>
      {[
        ['Sales at prior margin', r.sales_effect],
        [r.line, r.selected_effect],
        ['Other costs', r.remaining_effect],
        ['Total change', r.profit - r.prev_profit],
      ].map(([t, v], i) => (
        <div className="line" key={i}>
          {t}
          <b className={tone(+v)}>{signed(+v)}</b>
        </div>
      ))}
      <p>
        Apply the old margin to incremental revenue, then apply each change in expense share to
        current revenue. Small differences can arise from rounding.
      </p>
      <p className="note">{r.note}</p>
    </>
  )
}
function Slider({
  title,
  value,
  update,
  min = 0,
  max,
  step,
  unit,
}: {
  title: string
  value: number
  update: (v: number) => void
  min?: number
  max: number
  step: number
  unit: string
}) {
  return (
    <label className="slider">
      <div className="row spread">
        {title}
        <output>
          {fmt(value, unit === '%' && step < 1 ? 2 : 0)}
          {unit}
          {unit === ' month' && value !== 1 ? 's' : ''}
        </output>
      </div>
      <input
        type="range"
        aria-label={title}
        aria-valuetext={value + unit}
        min={min}
        max={max}
        value={value}
        style={{
          background:
            'linear-gradient(to right,var(--violet) ' +
            ((value - min) / (max - min)) * 100 +
            '%,var(--track) 0%)',
        }}
        step={step}
        onChange={(e) => update(+e.target.value)}
      />
    </label>
  )
}
function Simulator({ r, settings: s, setSettings, openPricing, pricing }: WorkspaceProps) {
  const z = project(r, s)
  const change = (index: number, value: number) =>
    setSettings(s.map((x, i) => (index === i ? value : x)))
  const timing = [0, 1, 2].map((k) => project(r, [s[0], s[1], k, s[3]]))
  const last = timing.findLastIndex((t) => t.change >= -1e-7)
  const sliders = [
    { title: r.custom ? 'Selected cost increase' : r.line + ' increase', max: 30, step: 0.5 },
    { title: 'Share of bill affected', max: 100, step: 5 },
    { title: 'Delay before price change', max: 3, step: 1 },
    { title: 'Selling price increase', max: 30, step: 0.25 },
  ]
  const slider = (i: number) => (
    <Slider
      key={i}
      {...sliders[i]}
      value={s[i]}
      update={(v) => change(i, v)}
      unit={i === 2 ? ' month' : '%'}
    />
  )
  if (!pricing)
    return (
      <div className="panel preview">
        <div className="row spread">
          <h2>Pricing simulator</h2>
          <button className="text" onClick={openPricing}>
            Open <ArrowUpRight />
          </button>
        </div>
        {slider(0)}
        {slider(3)}
        <div className="bridgeFoot">
          <span>
            Projected margin{' '}
            <Help
              text={
                'Assumes ' +
                s[1] +
                '% exposure and ' +
                s[2] +
                ' month(s) of delay. Open the simulator to change these inputs.'
              }
            />
          </span>
          <b>
            {pct(z.margin)} <span className={tone(z.change)}>{pp(z.change)}</span>
          </b>
        </div>
      </div>
    )
  return (
    <div className="simgrid">
      <div className="panel inputs">
        <div className="row spread">
          <h2>Scenario inputs</h2>
          <button className="text" onClick={() => setSettings([...defaults])}>
            <RotateCcw /> Reset
          </button>
        </div>
        {sliders.map((_, i) => slider(i))}
      </div>
      <div className="panel estimates" aria-live="polite">
        <div className="row">
          <SlidersHorizontal /> Projected profit margin
        </div>
        <div className="estimate">
          {pct(z.margin)} <Change v={z.change} unit=" pp" />
        </div>
        <div className="recovery">
          <span>Cost recovered</span>
          <b>{z.cost ? pct((100 * z.collected) / z.cost, 1) : 'No shock'}</b>
        </div>
        <div className="scenarioTrack">
          <span
            style={{ width: (z.cost ? Math.min(100, (100 * z.collected) / z.cost) : 0) + '%' }}
          />
        </div>
        <div className="line">
          Additional cost<b>{money(z.cost)} Cr</b>
        </div>
        <div className="line">
          Revenue recovered<b>{money(z.collected)} Cr</b>
        </div>
        <div className="line">
          Change in profit<b className={tone(z.delta)}>{money(z.delta)} Cr</b>
        </div>
        <div className="targets">
          <div>
            <small>To preserve profit</small>
            <b>{pct(z.keepProfit)}</b>
          </div>
          <div>
            <small>To preserve margin</small>
            <b>{pct(z.keepMargin)}</b>
          </div>
        </div>
        <small>
          Required selling price increases on remaining sales.{' '}
          {z.keepProfit === null ? 'The whole quarter has elapsed. ' : ''}
          {r.profit < 0
            ? 'Maintaining a negative margin can deepen the loss. Neither target is break-even.'
            : ''}
        </small>
      </div>
      <div className="panel span matrix">
        <div className="row spread">
          <h2>Margin sensitivity</h2>
          <Help text="Each cell recalculates profit margin using your exposure and pricing delay. Select one to apply that pair." />
        </div>
        <p>
          Choose a cost increase down the left and a selling price increase across the top. Select a
          projected margin to apply it.
        </p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Cost ↓ / Price →</th>
                {[0, 1, 2, 3, 4, 5, 10].map((p) => (
                  <th key={p}>{p}%</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[0, 2.5, 5, 7.5, 10, 15, 20].map((cost) => (
                <tr key={cost}>
                  <th>{cost}%</th>
                  {[0, 1, 2, 3, 4, 5, 10].map((price) => {
                    const a = [cost, s[1], s[2], price],
                      t = project(r, a)
                    return (
                      <td key={price}>
                        <button
                          aria-label={
                            'Cost ' + cost + '%, price ' + price + '%, margin ' + pct(t.margin)
                          }
                          aria-pressed={cost === s[0] && price === s[3]}
                          onClick={() => setSettings(a)}
                          style={{
                            background:
                              'color-mix(in srgb, var(--' +
                              (t.change < 0 ? 'red' : 'green') +
                              ') ' +
                              Math.min(36, Math.abs(t.change) * 4) +
                              '%, var(--soft))',
                          }}
                        >
                          {pct(t.margin)}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row key">
          <span className="positive">● Above current margin</span>
          <span className="negative">● Below current margin</span>
        </div>
      </div>
      <div className="panel span">
        <h2>When do prices need to change?</h2>
        <p>
          {z.cost === 0
            ? 'No additional cost at these settings.'
            : last === -1
              ? 'Even an immediate increase falls short of the margin target.'
              : 'At the proposed price, start by month ' +
                (last + 1) +
                ' to maintain the original margin.'}
        </p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Price starts</th>
                <th>Month 1</th>
                <th>Month 2</th>
                <th>Month 3</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>To preserve margin</td>
                {timing.map((x, i) => (
                  <td key={i}>{pct(x.keepMargin)}</td>
                ))}
              </tr>
              <tr>
                <td>At proposed price</td>
                {timing.map((x, i) => (
                  <td className={tone(x.change)} key={i}>
                    {pct(x.margin)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="note">
          The cost shock lasts all quarter. The price change applies after the delay, with even
          monthly sales and unchanged volumes, mix and other costs. Check customer contracts and
          demand before acting.
        </p>
      </div>
    </div>
  )
}
export default function Analysis(props: WorkspaceProps) {
  return (
    <MotionConfig reducedMotion="user">
      <Workspace {...props} />
    </MotionConfig>
  )
}

function Workspace(props: WorkspaceProps) {
  const { r, seq, setSeq, settings, pricing, search, edit } = props
  const old = r.priorLabel || (r.custom ? 'Prior' : seq ? 'Jun ’26' : 'Sep ’25')
  const [show, toggle] = useState(false)
  return (
    <div className="workspace">
      <div className="companyHead row spread">
        <div className="row identity">
          <Logo r={r} large />
          <div className="titleblock">
            <h1>
              <button onClick={search} title="Switch company">
                {r.company} <ChevronDown />
              </button>
            </h1>
            <div className="meta row">
              {r.custom ? (
                <button onClick={edit}>
                  <Pencil size={13} /> Edit private figures
                </button>
              ) : (
                <>
                  <span>{r.bse ? 'BSE: ' + r.bse : 'NSE: ' + r.symbol}</span>
                  <i />
                  {r.basis || r.industry}
                  <i />
                  <a href={r.source} target="_blank" rel="noreferrer">
                    View filing <ArrowUpRight />
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="row actions">
          {!r.custom && props.ask && (
            <button className="button askTrigger" onClick={props.ask}>
              <Sparkles /> Ask AI
            </button>
          )}
          {!r.custom && r.mode !== 'none' && (
            <Select
              label="Comparison period"
              value={seq ? 'q' : 'y'}
              onChange={(v) => setSeq(v === 'q')}
              icon={<CalendarDays />}
            >
              {(!r.bse || r.annual) && (
                <option value="y">{r.periodLabel || 'Sep 2026'} · YoY</option>
              )}
              {(!r.bse || r.sequential) && (
                <option value="q">{r.periodLabel || 'Sep 2026'} · QoQ</option>
              )}
            </Select>
          )}
          <button
            className="button primary"
            onClick={() =>
              exportReview(
                r,
                settings,
                r.periodLabel
                  ? r.periodLabel + (r.priorLabel ? ' vs ' + r.priorLabel : '')
                  : r.custom
                    ? 'Custom'
                    : seq
                      ? 'Sep 2026 vs Jun 2026'
                      : 'Sep 2026 vs Sep 2025',
              )
            }
          >
            <Download /> Export
          </button>
        </div>
      </div>
      <Moving>
        <Kpis r={r} label={r.custom ? 'vs prior' : seq ? 'QoQ' : 'YoY'} />
      </Moving>
      {pricing ? (
        <Moving step={1}>
          <Simulator {...props} />
        </Moving>
      ) : (
        <>
          <Moving step={1}>
            <Flow key={r.releaseId || 'original'} r={r} seq={seq} />
          </Moving>
          <Moving step={2}>
            <div className="lower">
              {r.mode === 'none' ? (
                <section className="panel">
                  <h2>Single-quarter view</h2>
                  <p>
                    {r.periodLabel} · {r.basis}
                  </p>
                  <p>
                    Margin comparisons will appear once another matching quarter is available.
                    Explore pricing with the current filing in the meantime.
                  </p>
                  <button className="text" onClick={props.feed}>
                    View filing <ArrowUpRight />
                  </button>
                </section>
              ) : (
                <Bridge r={r} old={old} />
              )}
              <Simulator {...props} />
            </div>
          </Moving>
          <details
            className="panel details"
            open={show}
            onToggle={(e) => toggle(e.currentTarget.open)}
          >
            <summary>
              <span className="row">
                <ReceiptText /> Financial statements & calculations
              </span>
              <ChevronDown />
            </summary>
            {show && (
              <>
                {r.mode === 'none' ? (
                  <>
                    <p>{proxy}</p>
                    <p>{r.note}</p>
                    <button className="text" onClick={props.feed}>
                      Review source facts
                    </button>
                  </>
                ) : (
                  <Accounting r={r} old={old} />
                )}
                {r.priorSource && (
                  <a href={r.priorSource} target="_blank" rel="noreferrer">
                    Comparison statement ↗
                  </a>
                )}
                {r.june && (
                  <>
                    <h3>Per ₹100 of revenue</h3>
                    <div className="scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Component</th>
                            <th>Sep ’25</th>
                            <th>Jun ’26</th>
                            <th>Sep ’26</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(['driver', 'rest', 'profit'] as const).map((k, i) => {
                            const c = props.companies.find((x) => x.symbol === r.symbol)!,
                              j = c.june!,
                              v = [j[3], j[1] - j[2] - j[3], j[0] - j[1] + j[2]][i]
                            return (
                              <tr key={k}>
                                <td>{[r.line, 'Other costs', 'Profit proxy'][i]}</td>
                                <td>
                                  {fmt((100 * c[('prev_' + k) as 'prev_driver']) / c.prev_sales)}
                                </td>
                                <td>{fmt((100 * v) / j[0])}</td>
                                <td>{fmt((100 * c[k]) / c.sales)}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </>
            )}
          </details>
        </>
      )}
    </div>
  )
}
export function Entry({
  initial,
  save,
  close,
}: {
  initial?: { values: number[]; name: string; line: string }
  save: (c: Company, v: number[]) => void
  close: () => void
}) {
  const [error, setError] = useState('')
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const values = Array.from({ length: 8 }, (_, i) => Number(data.get('v' + i)))
    try {
      save(compare(values, String(data.get('name')), String(data.get('line'))), values)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Modal title={initial ? 'Edit your figures' : 'Add a company'} close={close}>
      <form onSubmit={submit}>
        <p className="row">
          <LockKeyhole />
          These figures stay in this tab and clear on reload.
        </p>
        <div className="names">
          <label>
            Company name
            <input
              name="name"
              autoFocus
              placeholder="My company"
              maxLength={42}
              defaultValue={initial?.name}
            />
          </label>
          <label>
            Expense to track
            <input
              name="line"
              placeholder="Materials"
              maxLength={24}
              defaultValue={initial?.line}
            />
          </label>
        </div>
        <p>
          Use comparable quarters and ₹ crore. Include finance costs and the expense you track in
          total expenses.
        </p>
        <div className="entry">
          <b>₹ crore</b>
          <b>Prior</b>
          <b>Current</b>
          {['Operating revenue', 'Total expenses', 'Finance costs', 'Tracked expense'].flatMap(
            (name, i) => [
              <span key={name}>{name}</span>,
              ...[4, 0].map((k) => (
                <input
                  key={i + k}
                  required
                  type="number"
                  name={'v' + (i + k)}
                  defaultValue={initial?.values[i + k]}
                  min={i ? 0 : 0.000001}
                  max="1000000000000"
                  step="any"
                  aria-label={(k ? 'Prior ' : 'Current ') + name}
                />
              )),
            ],
          )}
        </div>
        <p role="alert" className="negative">
          {error}
        </p>
        <div className="row end">
          <button type="button" className="button" onClick={close}>
            Cancel
          </button>
          <button className="button primary">
            Analyze figures <ArrowRight />
          </button>
        </div>
      </form>
    </Modal>
  )
}
