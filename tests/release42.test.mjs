import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { forwardBook, forwardCSV } from '../server/forward.mjs'
import { matchesLocked, triggerText, costBridge, resultBoard } from '../server/monitor42.mjs'
import { evaluate } from '../server/indian-model.mjs'
import { period } from '../server/nse.mjs'
import { collectionBatch } from '../server/panel.mjs'
test('New filings outrank forecast inputs and historical collection keeps capacity', () => {
  const now = Date.parse('2026-12-15'),
    end = '2026-09-30'
  const older = { symbol: 'A', published: '2022-04-20', end: '2022-03-31' }
  const recent = { symbol: 'Z', published: '2026-12-14T15:00:00Z', end }
  const batch = collectionBatch(
    [
      older,
      ...Array.from({ length: 300 }, (_, i) => ({
        symbol: 'B' + i,
        end: '2025-12-31',
        published: '2026-01-30',
      })),
      recent,
    ],
    ['A', 'B2'],
    end,
    now,
  )
  assert.equal(batch.length, 180)
  assert.equal(batch[0], recent)
  assert.equal(batch[1].symbol, 'B2')
  assert.ok(batch.includes(older))
})
const at = Date.parse('2024-03-19')
function records(first, count) {
  const rows = []
  for (let i = first; i < first + count; i++)
    for (let j = 0; j < 16; j++) {
      const end = period('2020-03-31', j)
      rows.push({
        code: String(i),
        end,
        isin: 'ISIN' + i,
        ticker: 'TEST' + i,
        link: 'exchange/' + i + '/' + end,
        published: new Date(Date.parse(end) + 25 * 864e5).toISOString(),
        facts: { sales: 100 + j, finance: 1, staff: 20 },
        margin: 12 + Math.sin(i + j) * 4,
        basis: 'consolidated',
        revised: false,
      })
    }
  return rows
}
test('Transfer predictions train exclusively on earlier labels from the development panel', () => {
  const dev = records(500001, 25),
    held = records(600001, 15)
  const cache = new Map()
  const a = evaluate(dev, at, cache, held)
  assert.ok(a.n > 40)
  assert.equal(a.latest.length, 15)
  for (const r of a.predictions) {
    assert.ok(r.code.startsWith('6'))
    assert.ok(Number.isFinite(r.challengeScore))
    assert.ok(r.rankChallenge <= 15)
  }
  const changed = held.map((r) => (r.end === '2023-12-31' ? { ...r, margin: r.margin + 30 } : r))
  const b = evaluate(dev, at, cache, changed)
  assert.deepEqual(
    a.predictions.map((p) => p.challengeScore),
    b.predictions.map((p) => p.challengeScore),
  )
  assert.notDeepEqual(
    a.predictions.map((p) => p.observed),
    b.predictions.map((p) => p.observed),
  )
  assert.deepEqual(b, evaluate(dev, at, new Map(), changed))
  for (const pct of [20, 30]) {
    const m = a.trial[pct].all.summary
    assert.equal(m.risk.selected, m.flat.selected)
    assert.equal(m.risk.selected, a.folds.length * Math.ceil((15 * pct) / 100))
  }
})
test('Robust fit cache tracks continuous training changes even when binary labels stay fixed', () => {
  const dev = records(500001, 15),
    held = records(600001, 9),
    cache = new Map()
  const a = evaluate(dev, at, cache, held)
  const last = dev.map((r) => (r.end === '2023-12-31' ? { ...r, margin: r.margin + 0.001 } : r))
  const b = evaluate(last, at, cache, held)
  assert.deepEqual(b, evaluate(last, at, new Map(), held))
  assert.notDeepEqual(
    a.latest.map((r) => r.adjustment.correction),
    b.latest.map((r) => r.adjustment.correction),
  )
})
test('Shadow capture cannot change the original ledger and ignores provisional exchange outcomes', () => {
  const db = new DatabaseSync(':memory:')
  try {
    const dev = records(500001, 42)
    const { latest } = evaluate(dev, at)
    const saved = forwardCSV(forwardBook(db, dev, latest, at).rows)
    const shadow = forwardBook(db, dev, latest, at, true)
    assert.equal(shadow.rows.length, 42)
    const entry = shadow.rows[0]
    assert.match(forwardCSV(shadow.rows, true), /rankChallenge/)
    assert.equal(entry.rankChallenge, latest[0].ranks.challenge)
    const report = {
      ...dev.find((x) => x.code === entry.code),
      end: entry.target,
      margin: entry.threshold,
    }
    const bse = { report, published: '2024-04-19T00:00:00Z', stage: 'ready', link: 'early' }
    const later = Date.parse('2024-05-20')
    assert.ok(matchesLocked(entry, bse, later))
    assert.match(triggerText(entry, report), /trigger reached/)
    for (const change of [
      { basis: 'standalone' },
      { isin: 'bad' },
      { ticker: 'wrong' },
      { code: 'x' },
      { end: '2024-06-30' },
      { margin: Infinity },
    ])
      assert.ok(!matchesLocked(entry, { ...bse, report: { ...report, ...change } }, later))
    for (const change of [
      { revision: 1 },
      { description: 'Revised filing' },
      { archive: true },
      { published: entry.captured },
      { published: '2025-01-01' },
      { stage: 'review' },
    ])
      assert.ok(!matchesLocked(entry, { ...bse, ...change }, later))
    const pending = resultBoard(shadow.rows, () => [bse], later)
    assert.equal(pending.rows[0].provisional.result, 'early')
    assert.equal(pending.rows[0].observed, undefined)
    assert.equal(pending.study[20].all.n, 0)
    const confirmed = forwardBook(
      db,
      [...dev, { ...report, link: 'confirmed', published: '2024-04-22T00:00:00Z' }],
      [],
      later,
      true,
    )
    assert.equal(confirmed.rows[0].observed, true)
    assert.equal(confirmed.rows[0].result, 'confirmed')
    assert.equal(resultBoard(confirmed.rows, () => [bse], later).study[20].all.events, 1)
    assert.equal(forwardCSV(forwardBook(db, dev, [], later).rows), saved)
  } finally {
    db.close()
  }
})
test('Year-over-year cost bridge reconciles to the profit change and rejects changed securities', () => {
  const x = {
    ...records(500001, 1)[0],
    margin: 20,
    facts: { sales: 100, staff: 20, materials: 10, other: 30 },
  }
  const y = { ...x, margin: 15, facts: { sales: 200, staff: 55, materials: 12, inventory: 5 } }
  const b = costBridge(y, x)
  assert.ok(Math.abs(b.items.reduce((v, i) => v + i.pp, 0) + 5) < 1e-9)
  assert.ok(Math.abs(b.items.reduce((v, i) => v + i.crore, 0) + b.salesEffect - 10) < 1e-9)
  assert.equal(costBridge(y, { ...x, isin: 'wrong' }), null)
  assert.equal(costBridge(y, null), null)
})
