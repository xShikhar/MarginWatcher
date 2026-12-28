import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { configure, brokerSecret, verifyToken } from '../server/upstox-setup.mjs'
import { forwardBook, forwardCSV } from '../server/forward.mjs'
import { readReport, period } from '../server/nse.mjs'
import { evaluate } from '../server/indian-model.mjs'
import { budgets } from '../server/review-budget.mjs'
test('Local token is checked before saving, failed rotation preserves authorization and never echoes input', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mw-token-test-')),
    token = randomBytes(32).toString('hex')
  const accept = async (url, options) => {
    assert.equal(new URL(url).host, 'api.upstox.com')
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.Authorization, 'Bearer ' + token)
    return {
      ok: true,
      status: 200,
      json: async () => ({ data: { authorized_redirect_uri: 'wss://ws.upstox.com/feed?x=one-time' } }),
    }
  }
  try {
    assert.equal(brokerSecret(dir), '')
    const message = await configure(dir, 'connect', token, accept)
    assert.ok(!message.includes(token))
    assert.equal(brokerSecret(dir), token)
    await assert.rejects(
      configure(dir, 'connect', token + 'x', async () => ({ status: 401, ok: false })),
      /401/,
    )
    assert.equal(brokerSecret(dir), token)
    await assert.rejects(
      verifyToken(token, async () => {
        throw new Error(token)
      }),
      (e) => !e.message.includes(token),
    )
    await assert.rejects(
      verifyToken(token, async () => ({
        ok: true,
        status: 200,
        json: async () => ({ data: { authorized_redirect_uri: 'wss://invalid.test/' } }),
      })),
      /validate/,
    )
    await configure(dir, 'disconnect')
    assert.equal(brokerSecret(dir), '')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
test('NSE legacy identity fallback requires an exact ticker, matched ISIN, INR and explicit quarter dates', () => {
  const item = { name: 'Test', symbol: 'TEST', isin: 'INE000A01001', end: '2021-03-31' }
  const lookup = (symbol, isin) => (symbol === 'TEST' && isin === item.isin ? '500001' : null)
  const source = (change = {}) =>
    Buffer.from(
      '<xbrl xmlns:x="urn:test"><unit id="r"><measure>currency:INR</measure></unit>' +
        Object.entries({
          Symbol: 'TEST',
          DescriptionOfPresentationCurrency: 'INR',
          DateOfStartOfReportingPeriod: '2021-01-01',
          DateOfEndOfReportingPeriod: '2021-03-31',
          NatureOfReportStandaloneConsolidated: 'Consolidated',
          FinanceCosts: 3,
          RevenueFromOperations: 100,
          Expenses: 85,
          Income: 101,
          OtherIncome: 1,
          ProfitBeforeExceptionalItemsAndTax: 16,
          EmployeeBenefitExpense: 34,
          ...change,
        })
          .map(
            ([k, v]) =>
              '<x:' +
              k +
              ' contextRef="OneD" unitRef="r">' +
              (typeof v === 'number' ? v * 1e7 : v) +
              '</x:' +
              k +
              '>',
          )
          .join('') +
        '</xbrl>',
    )
  assert.throws(() => readReport(source(), item), /No BSE code/)
  const ok = readReport(source(), item, lookup)
  assert.equal(ok.report.margin, 18)
  assert.ok(ok.report.periodSource)
  for (const change of [
    { Symbol: 'OTHER' },
    { DescriptionOfPresentationCurrency: 'USD' },
    { DateOfStartOfReportingPeriod: '2020-04-01' },
    { NatureOfReportStandaloneConsolidated: 'Standalone' },
    { DateOfEndOfReportingPeriod: '2021-03-30' },
  ])
    assert.throws(() => readReport(source(change), item, lookup))
})
function fixture() {
  const rows = []
  for (let i = 0; i < 52; i++)
    for (let j = 0; j < 16; j++) {
      const end = period('2020-03-31', j),
        code = String(500000 + i)
      rows.push({
        code,
        end,
        isin: 'isin' + i,
        ticker: 'TICK' + i,
        link: code + '-' + end,
        published: new Date(Date.parse(end) + 35 * 864e5).toISOString(),
        facts: { sales: 50 + i, finance: 1 },
        margin: 15 + Math.sin(i + j) * 6,
        basis: 'consolidated',
        revised: false,
      })
    }
  return rows
}
test('Cached scoring is identical, revised data invalidates fitted windows and budgets use only input ranks', () => {
  const records = fixture(),
    now = Date.parse('2024-03-19'),
    cache = new Map()
  const a = evaluate(records, now, cache)
  assert.ok(cache.size > 4)
  assert.deepEqual(evaluate(records, now, cache), a)
  assert.deepEqual(a.study[20].all.summary, a.summary)
  for (const b of budgets) {
    const s = a.study[b].all
    assert.equal(
      s.summary.risk.selected,
      a.folds.reduce((v, r) => v + Math.ceil((r.eligible * b) / 100), 0),
    )
    assert.equal(s.summary.risk.selected, s.summary.legacy.selected)
    assert.equal(s.summary.flat.selected, s.summary.repeat.selected)
    assert.ok(s.paired.flat.interval)
  }
  const edited = records.map((r) => (r.end === '2022-12-31' ? { ...r, margin: r.margin - 12 } : r))
  const changed = evaluate(edited, now, cache)
  assert.deepEqual(changed, evaluate(edited, now))
  assert.notEqual(changed.brier, a.brier)
  assert.deepEqual(
    changed.predictions.filter((p) => p.target === '2022-12-31').map((p) => p.risk),
    a.predictions.filter((p) => p.target === '2022-12-31').map((p) => p.risk),
  )
})
test('Forward runs freeze before the result, reject late capture and only match subsequent original results', () => {
  const db = new DatabaseSync(':memory:')
  try {
    const records = fixture(),
      at = Date.parse('2024-03-19'),
      later = Date.parse('2024-06-01')
    const { latest } = evaluate(records, at)
    assert.equal(latest.length, 52)
    assert.equal(forwardBook(db, records, latest, later).rows.length, 0)
    const first = forwardBook(db, records, latest, at)
    assert.equal(first.summary[0].known, 0)
    const outcomes = records
      .filter((r) => r.end === '2023-12-31')
      .map((r, i) => ({
        ...r,
        end: '2024-03-31',
        link: r.link + '-next',
        margin: -20,
        published: '2024-05-07T00:00:00Z',
        revised: i === 0,
        isin: i === 1 ? 'wrong' : r.isin,
      }))
    const second = forwardBook(
      db,
      records.concat(outcomes),
      latest.map((r) => ({ ...r, risk: 0 })),
      later,
    )
    assert.equal(second.rows[0].risk, first.rows[0].risk)
    assert.equal(second.summary[0].known, 50)
    assert.equal(second.summary[0].events, 50)
    assert.equal(forwardBook(db, records, [], later).summary[0].known, 50)
    assert.match(forwardCSV(second.rows), /captured/)
  } finally {
    db.close()
  }
})
