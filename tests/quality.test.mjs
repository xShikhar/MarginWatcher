import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { checkedPanel, checkFinance, retrySignedFinance } from '../server/quality.mjs'
import { citationCheck } from '../server/citation.mjs'
import { resultBoard } from '../server/monitor42.mjs'
import { forwardBook } from '../server/forward.mjs'
import { archiveDb } from '../server/nse.mjs'
test('Finance credits require an independently reconciled expense bridge', () => {
  const row = {
    materials: 50,
    purchases: 3,
    staff: 10,
    inventory: -4,
    finance: -2,
    depreciation: 8,
    other: 5,
    expenses: 70,
  }
  assert.ok(checkFinance(row))
  for (const update of [
    { finance: undefined },
    { staff: null },
    { inventory: 0 },
    { expenses: 71 },
    { depreciation: NaN },
  ])
    assert.equal(checkFinance({ ...row, ...update }), false)
  assert.ok(checkFinance({ finance: 0 }))
})
test('Reserved codes and conflicting identities cannot pool unrelated firms', () => {
  const base = { ticker: 'ABCD', isin: 'INE123456789', code: '500001', end: '2025-03-31' }
  const prior = { ...base, end: '2024-12-31' }
  const rows = [
    base,
    prior,
    { ...base, ticker: 'DEFG' },
    { ...base, code: '000000' },
    { ...prior, code: '123456' },
  ]
  const audit = checkedPanel(rows)
  assert.deepEqual(audit.accepted, [prior])
  assert.deepEqual(audit.counts, { invalidCode: 2, duplicateIdentity: 2 })
  assert.equal(rows.length, 5)
})
test('One-time retry only touches recent eligible review failures', () => {
  const a = archiveDb(':memory:')
  try {
    const put = a.db.prepare(
      'INSERT INTO filings(url,period,status,revised,error) VALUES(?,?,?,?,?)',
    )
    for (const [id, date, state, rev, error] of [
      [1, '2026', 'review', 0],
      [2, '2026', 'ready', 0],
      [3, '2026', 'review', 1],
      [4, '2024', 'review', 0],
      [5, '2026', 'review', 0, 'different'],
    ])
      put.run('f' + id, date, state, rev, error || 'Incomplete quarterly operating statement')
    assert.equal(retrySignedFinance(a.db, '2025'), 1)
    assert.deepEqual(
      a.db
        .prepare("SELECT url FROM filings WHERE status='queued'")
        .all()
        .map((r) => r.url),
      ['f1'],
    )
    a.db.exec("UPDATE filings SET status='review' WHERE url='f1'")
    assert.equal(retrySignedFinance(a.db, '2025'), 0)
  } finally {
    a.close()
  }
})
test('An authenticated workspace cannot inherit a private market token', async () => {
  const { buildApp } = await import('../server/api.mjs')
  const { randomUUID } = await import('node:crypto')
  const password = randomUUID()
  const app = await buildApp({
    serve: false,
    live: { dir: ':memory:', start: false, token: 'test-only' },
    auth: { required: true, secure: false, users: { tester: password }, quoteUser: 'tester' },
  })
  try {
    const login = await app.inject({
      method: 'POST',
      url: '/api/session',
      headers: { 'x-mw-action': 'session' },
      payload: { name: 'tester', password },
    })
    assert.equal(login.statusCode, 200)
    const cookie = login.headers['set-cookie'].split(';')[0]
    const read = await app.inject({ url: '/api/v1/live', headers: { cookie } })
    assert.equal(read.statusCode, 200)
    assert.equal(read.json().desk.broker.enabled, false)
    assert.deepEqual(read.json().desk.broker.points, [])
  } finally {
    await app.close()
  }
})
test('Require support inside the returned quote, including places and quantities', () => {
  const q = citationCheck('What did management say about revenue from Kenya?')
  assert.ok(q('We expect higher sales in Kenya.'))
  assert.ok(!q('Sales increased in Ghana.'))
  assert.ok(!q('Analyst: Revenue from Kenya was high.'))
  assert.ok(!q('Did sales in Kenya increase?'))
  assert.ok(!q('Revenue ' + 'continued '.repeat(39) + 'in Kenya.'))
  assert.ok(!citationCheck('Management revenue growth of 20%')('Revenue growth of 12%.'))
})
test('Outcomes uses frozen default ranks when the seasonal experiment disagrees', () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({
    code: String(i),
    target: '2025-03-31',
    rankModel: i + 1,
    rankChallenge: 10 - i,
    rankLegacy: 10 - i,
    rankFlat: 10 - i,
    rankRepeat: i + 1,
    observed: i < 2,
  }))
  const board = resultBoard(rows, () => [])
  assert.equal(board.study[20].all.summary.risk.hits, 2)
  assert.equal(board.study[20].all.summary.flat.hits, 0)
})
test('Duplicate codes, invalid probabilities and mixed cutoffs cannot be frozen', () => {
  const db = new DatabaseSync(':memory:')
  try {
    const cohort = Array.from({ length: 40 }, (_, i) => ({
      code: String(i),
      target: '2026-12-31',
      cutoff: 1,
      risk: 0.3,
      threshold: 4,
    }))
    for (const issue of [
      { code: '1' },
      { risk: NaN },
      { risk: 1.1 },
      { threshold: Infinity },
      { cutoff: 0 },
    ]) {
      const result = forwardBook(db, [], [{ ...cohort[0], ...issue }, ...cohort.slice(1)], 100)
      assert.deepEqual(result.rows, [])
    }
  } finally {
    db.close()
  }
})
