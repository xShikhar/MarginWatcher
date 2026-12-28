import { useId, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import {
  ArrowLeftRight,
  Layers3,
  Maximize2,
  Package,
  Wallet,
  TrendingDown,
  TrendingUp,
  Lightbulb,
} from 'lucide-react'
import { Help, Modal, Segments } from './common'
import { fmt, money, pct, type Company } from './finance'

export const proxy =
  'Operating revenue less total expenses excluding finance costs. Includes depreciation, excludes other income. This profit proxy can differ from reported EBITDA.'
const cubic = (y: number, z: number) => 'M0 ' + y + ' C325 ' + y + ' 245 ' + z + ' 580 ' + z
function Stream({ r, unit, wide = false }: { r: Company; unit: number; wide?: boolean }) {
  const [hover, focus] = useState(-1)
  const id = 's' + useId().replace(/[^a-z0-9]/gi, '')
  const reduced = useReducedMotion()
  const loss = r.profit < 0
  const input = Math.max(r.sales, r.driver + r.rest)
  const height = 137,
    start = 48,
    gap = 52
  const data = [
    {
      name: r.line,
      value: r.driver,
      icon: Package,
      ink: '#2755ed',
      light: '#8daaff',
      end: '#5175ff',
    },
    {
      name: 'Other costs',
      value: r.rest,
      icon: Layers3,
      ink: '#fa813c',
      light: '#ffbd75',
      end: '#ff974d',
    },
    {
      name: loss ? 'Operating loss' : 'Operating profit',
      value: Math.abs(r.profit),
      icon: loss ? TrendingDown : TrendingUp,
      ink: loss ? '#eb5162' : '#12b594',
      light: loss ? '#ef839b' : '#59d9bc',
      end: loss ? '#fa7186' : '#20c6ad',
    },
  ]
  const amount = (v: number) => (unit ? money((100 * v) / r.sales) : money(v) + ' Cr')
  let top = 0
  const paths = data.map((d, i) => {
    const h = (d.value / input) * height
    const a = loss && i === 2 ? start + height - h : start + top
    const b = loss ? (i === 2 ? 243 - h : 11 + top + i * gap) : 5 + top + i * gap
    top += h
    return { ...d, a, b, h }
  })
  const transition = { duration: reduced ? 0 : 0.48, ease: [0.21, 0.72, 0.18, 1] as const }
  return (
    <div
      className={'flow ' + (wide ? 'largeFlow' : '') + (loss ? ' lossFlow' : '')}
      onMouseLeave={() => focus(-1)}
    >
      <div className="sourceNode">
        <span className="flowBadge">
          <Wallet />
        </span>
        <span className="flowName">Revenue</span>
        <b>{amount(r.sales)}</b>
        {loss && <small className="negative">+ {amount(-r.profit)} loss</small>}
      </div>
      <div className="streambox" onMouseLeave={() => focus(-1)}>
        {hover >= 0 && (
          <div className="hoverReadout">
            <b>{paths[hover].name}</b>
            <span>{pct((paths[hover].value * 100) / r.sales)} of revenue</span>
            <span>{money((paths[hover].value / r.sales) * 100)} per ₹100</span>
          </div>
        )}
        <svg
          className="streams"
          viewBox="0 0 580 256"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            {paths.map(({ light, end }, i) => (
              <linearGradient id={id + i} key={i} gradientUnits="userSpaceOnUse" x1="0" x2="580">
                <stop stopColor="#2357ff" stopOpacity=".64" />
                <stop
                  offset=".33"
                  stopColor={i === 0 ? '#779ffc' : i === 1 ? '#ffad69' : '#55c3b4'}
                  stopOpacity=".68"
                />
                <stop offset=".78" stopColor={light} stopOpacity=".83" />
                <stop offset="1" stopColor={end} stopOpacity=".86" />
              </linearGradient>
            ))}
          </defs>
          {paths.map(({ a, b, h, ink }, i) => {
            if (loss && i === 2) return null
            const path =
              cubic(a, b) +
              ' L580 ' +
              (b + h) +
              ' C245 ' +
              (b + h) +
              ' 325 ' +
              (a + h) +
              ' 0 ' +
              (a + h) +
              ' Z'
            const n = h > 40 ? 22 : 7
            return (
              <motion.g
                key={i}
                animate={{ opacity: hover === -1 || hover === i ? 1 : 0.28 }}
                onMouseEnter={() => focus(i)}
                transition={{ duration: 0.16 }}
              >
                <motion.path
                  fill={'url(#' + id + i + ')'}
                  animate={{ d: path }}
                  initial={false}
                  transition={transition}
                />
                {Array.from({ length: n }, (_, j) => {
                  const offset = (h * (j + 1)) / (n + 1)
                  return (
                    <motion.path
                      key={j}
                      animate={{ d: cubic(a + offset, b + offset) }}
                      initial={false}
                      transition={transition}
                      stroke={j % 2 ? 'white' : ink}
                      opacity={j % 2 ? 0.28 : 0.1}
                      strokeWidth=".85"
                      fill="none"
                      pointerEvents="none"
                    />
                  )
                })}
                <motion.path
                  className="glide"
                  initial={false}
                  animate={{ d: cubic(a + h * 0.56, b + h * 0.56) }}
                  transition={transition}
                  stroke="white"
                  strokeOpacity=".66"
                  strokeLinecap="round"
                  strokeWidth="1.5"
                  pathLength="1"
                  strokeDasharray=".045 .955"
                  fill="none"
                  pointerEvents="none"
                />
                <motion.rect
                  initial={false}
                  transition={transition}
                  x="570"
                  width="10"
                  animate={{ y: b, height: Math.max(0.5, h) }}
                  fill={ink}
                  rx={Math.min(2.8, h / 2)}
                />
              </motion.g>
            )
          })}
          <rect x="0" y={start} width="11" height={height} rx="3" fill="#214de1" />
          {loss && (
            <rect
              x="0"
              width="11"
              y={start + (height * r.sales) / input}
              height={(-r.profit / input) * height}
              fill="#eb5162"
            />
          )}
        </svg>
      </div>
      <div className="destinations">
        {paths.map(({ name, value, icon: Icon, b, h }, i) => (
          <div
            tabIndex={0}
            role="group"
            aria-label={name + ' ' + pct((value * 100) / r.sales) + ' of sales'}
            className={'destination color' + i + (hover === i ? ' emphasis' : '')}
            style={{
              top:
                (i === 0
                  ? Math.min(27, Math.max(11, (b + h / 2) / 2.56))
                  : i === 1
                    ? Math.min(62, Math.max(38, (b + h / 2) / 2.56))
                    : Math.min(91, Math.max(79, (b + h / 2) / 2.56))) + '%',
            }}
            key={i}
            onFocus={() => focus(i)}
            onBlur={() => focus(-1)}
            onMouseEnter={() => focus(i)}
            onMouseLeave={() => focus(-1)}
          >
            <span className="flowBadge">
              <Icon />
            </span>
            <div>
              <span className="flowName">{name}</span>
              <div className="flowSum">
                <b>{amount(value)}</b>
                {!unit && <small>{pct((100 * value) / r.sales, 1)}</small>}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
export function Flow({ r, seq }: { r: Company; seq: boolean }) {
  const [unit, setUnit] = useState(0),
    [wide, expand] = useState(false)
  const [past, period] = useState(false)
  const shown = past
    ? { ...r, sales: r.prev_sales, driver: r.prev_driver, rest: r.prev_rest, profit: r.prev_profit }
    : r
  const name = r.periodLabel
    ? past
      ? r.priorLabel
      : r.periodLabel
    : r.custom
      ? past
        ? 'Prior'
        : 'Current'
      : past
        ? seq
          ? 'Jun 2026'
          : 'Sep 2025'
        : 'Sep 2026'
  const other = r.remaining_pp
  const parts = (full: boolean) => (
    <>
      <div className="row spread flowhead">
        <div className="row">
          <h2>Revenue flow</h2>
          <Help text={'Where each rupee goes. ' + proxy} />
        </div>
        <div className="row">
          <Segments
            items={['₹ Crore', 'Per ₹100']}
            label={full ? 'Expanded units' : 'Flow units'}
            index={unit}
            onChange={setUnit}
          />
          {!full && (
            <button
              className="icon"
              title="Expand revenue flow"
              aria-label="Expand revenue flow"
              onClick={() => expand(true)}
            >
              <Maximize2 />
            </button>
          )}
        </div>
      </div>
      <div className="row flowPeriod">
        {name}{' '}
        {r.mode !== 'none' && (
          <>
            <span>·</span>
            <button title="Switch between reporting periods" onClick={() => period(!past)}>
              {past ? 'Show current' : 'Show prior'} <ArrowLeftRight size={13} />
            </button>
          </>
        )}
      </div>
      <Stream r={shown} unit={unit} wide={full} />
      {r.mode === 'none' ? (
        <div className="insight">
          <Lightbulb />
          <p>{r.note}</p>
        </div>
      ) : (
        <div className="insight">
          <span>
            <Lightbulb />
          </span>
          <p>
            <strong>{r.line}</strong>{' '}
            {r.selected_pp === 0 ? (
              'were unchanged'
            ) : (
              <>
                cost{' '}
                <strong>
                  ₹{fmt(Math.abs(r.selected_pp))} {r.selected_pp < 0 ? 'more' : 'less'}
                </strong>
              </>
            )}{' '}
            per ₹100 of sales{' '}
            {r.custom ? 'versus the prior period' : seq ? 'quarter over quarter' : 'year over year'}
            . Other costs{' '}
            {other < 0
              ? 'reduced margin by'
              : other === 0
                ? 'had no effect'
                : r.selected_pp < 0 && r.change_pp <= 0
                  ? 'offset'
                  : 'added'}{' '}
            {other !== 0 && <strong>{fmt(Math.abs(other))} pp</strong>}
            {other > 0 && r.selected_pp < 0 && r.change_pp <= 0
              ? ' of the decline'
              : other > 0
                ? ' to margin'
                : ''}
            .
          </p>
        </div>
      )}
    </>
  )
  return (
    <section className="panel flowPanel">
      {parts(false)}
      {wide && (
        <Modal title={r.company} close={() => expand(false)} wide>
          {parts(true)}
        </Modal>
      )}
    </section>
  )
}
