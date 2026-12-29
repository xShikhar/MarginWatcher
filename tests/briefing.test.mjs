import { test } from 'node:test'
import assert from 'node:assert/strict'
import { briefing, mountBriefing } from '../server/briefing.mjs'
import { costChange } from '../src/costChange.ts'

function sample() {
  const records = new Map()
  const folders = new Map()
  const put = (code, rank, known) => {
    const ticker = 'F' + code
    const company = {
      code,
      ticker,
      name: ticker,
      end: '2026-09-30',
      margin: 7,
      shift: -3,
      growth: 2,
      score: rank
        ? { target: '2026-12-31', known, ranks: { risk: rank }, effects: ['internal details'] }
        : null,
      data: [],
      bridge: {
        items: [
          { name: 'Remaining costs', pp: 12 },
          { name: 'Employees', pp: -2.5 },
        ],
      },
    }
    for (const [end, margin, isin] of [
      ['2026-09-30', 7, code],
      ['2026-09-30', 4, code],
      ['2026-06-30', 0, code],
      ['2026-03-31', 32, 'other'],
      ['2025-09-30', 10, code],
    ]) {
      const id = records.size
      records.set(id, { code, report: { ticker, end, isin, basis: 'consolidated' } })
      company.data.push({ id, end, margin })
    }
    folders.set(code, company)
  }
  put('500000', 1, true)
  put('500001', 4, false)
  put('500002', 2, false)
  put('500003', null, false)
  return {
    records: () => records,
    folder: (c) => folders.get(c),
    status: () => ({ at: 1, health: null }),
  }
}

test('Homepage preserves ranks, excludes filed outcomes and withholds model internals', () => {
  const result = briefing(sample())
  assert.deepEqual(
    result.companies.map((r) => r.rank),
    [null, 4, 2, null],
  )
  assert.equal(result.lead.code, '500002')
  assert.ok(!JSON.stringify(result).includes('internal details'))
  assert.deepEqual(result.lead.driver, { name: 'Employees', pp: -2.5 })
  assert.match(costChange(result.lead.driver), /Staff costs rose by ₹2.50 per ₹100/)
  assert.match(costChange({ name: 'Depreciation', pp: 3 }), /fell by ₹3.00/)
})
test('Default view requires five comparable quarters and ₹500 cr sales, retaining full ranks', () => {
  const panel = sample(),
    records = panel.records()
  for (const code of ['500001', '500002']) {
    const { data, ticker } = panel.folder(code)
    records.get(data[0].id).report.facts = { sales: code === '500001' ? 500 : 499.99 }
    records.get(data[3].id).report.isin = code
    const id = records.size
    records.set(id, {
      code,
      report: { ticker, end: '2025-12-31', isin: code, basis: 'consolidated' },
    })
    data.push({ id, end: '2025-12-31', margin: 0 })
  }
  const { focus, lead, companies } = briefing(panel)
  assert.equal(lead.code, '500002')
  assert.equal(focus.code, '500001')
  assert.equal(companies.find((c) => c.code === focus.code).rank, 4)
  assert.deepEqual(
    focus.quarters.map((q) => q.margin),
    [10, 0, 32, 0, 7],
  )
})
test('Homepage uses the latest revision, honours true zeroes and leaves missing or mismatched periods blank', () => {
  const { lead } = briefing(sample())
  assert.deepEqual(
    lead.quarters.map((q) => q.margin),
    [10, null, null, 0, 7],
  )
  assert.deepEqual(briefing({ records: () => new Map() }), { companies: [] })
})
test('Briefing refreshes on archive replacement and reports delays even before new data arrives', async () => {
  let panel = sample(),
    route
  const reply = {
    header: (k, v) => {
      assert.equal(v, 'no-store')
      return reply
    },
    send: (x) => x,
  }
  mountBriefing(
    {
      get: (path, fn) => {
        assert.equal(path, '/api/v1/briefing')
        route = fn
      },
    },
    {
      records: () => panel.records(),
      folder: (k) => panel.folder(k),
      status: () => panel.status(),
    },
  )
  const initial = await route(null, reply)
  panel.status = () => ({ health: 'delayed' })
  const stale = await route(null, reply)
  assert.equal(stale.health, 'delayed')
  assert.equal(initial.companies, stale.companies)
  panel = sample()
  panel.folder('500002').score.known = true
  assert.equal((await route(null, reply)).lead.code, '500001')
})

test('A restart can serve one recent public briefing only until the archive publishes', async () => {
  const values = new Map()
  const store = { meta: (key) => values.get(key), put: (key, value) => values.set(key, value) }
  const reply = { header: () => reply, send: (x) => x }
  let route,
    now = 1
  const mount = (panel, cache = store) =>
    mountBriefing(
      {
        get: (_, fn) => {
          route = fn
        },
        log: { warn: () => {} },
      },
      panel,
      cache,
      () => now,
    )
  const records = new Map()
  const empty = { records: () => records, status: () => ({ health: null }) }
  mount(sample())
  const before = await route(null, reply)
  assert.equal(values.size, 1)
  mount(empty)
  now = 10000
  const cold = await route(null, reply)
  assert.equal(cold.restoring, true)
  assert.equal(cold.at, before.at)
  assert.deepEqual(cold.companies, before.companies)
  assert.ok(!JSON.stringify(cold).includes('internal details'))
  now = 37 * 3600000
  assert.deepEqual((await route(null, reply)).companies, [])
  now = 0
  assert.deepEqual((await route(null, reply)).companies, [])
  now = 20000
  mount({ ...empty, status: () => ({ at: now, health: null }) })
  assert.deepEqual((await route(null, reply)).companies, [])
  mount(empty)
  assert.equal((await route(null, reply)).restoring, undefined)
  mount(sample(), {
    put: () => {
      throw Error('storage unavailable')
    },
  })
  assert.deepEqual((await route(null, reply)).companies, before.companies)
})
