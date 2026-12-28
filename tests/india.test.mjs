import test from 'node:test'
import assert from 'node:assert/strict'
import {
  archiveDb,
  discover,
  exchangeDate,
  period,
  readReport,
  lastEnd,
  trusted,
} from '../server/nse.mjs'
import { cohorts, evaluate, firstReports } from '../server/indian-model.mjs'
import { readPanel, organize } from '../server/panel.mjs'
import { feedType, trades, streamFeed } from '../server/stream.mjs'
const seed = '2021-03-31',
  day = 864e5
test('NSE clock, index selection, source allowlist and reporting rollover', async () => {
  assert.equal(exchangeDate('31-Mar-2024 00:00:01'), '2024-03-30T18:30:01.000Z')
  assert.equal(exchangeDate('31-Feb-2025'), null)
  assert.equal(lastEnd(Date.parse('2026-03-31T18:30Z')), '2026-03-31')
  assert.equal(period('2023-12-31', 1), '2024-03-31')
  assert.ok(!trusted('https://nsearchives.nseindia.in.evil.test/corporate/xbrl/INDAS_000.xml'))
  const x = {
    symbol: 'NAME',
    xbrl: 'https://nsearchives.nseindia.in/corporate/xbrl/INDAS_12.xml',
    toDate: '31-Mar-2021',
    consolidated: 'Consolidated',
    exchdisstime: '21-May-2021 12:00:00',
  }
  const items = await discover(seed, async (url) => {
    assert.ok(url.includes('corporates-financial-results'))
    return Buffer.from(
      JSON.stringify([x, { ...x, consolidated: 'Standalone' }, { ...x, toDate: '30-Jun-2021' }]),
    )
  })
  assert.equal(items.length, 1)
  assert.equal(items[0].published, '2021-05-21T06:30:00.000Z')
})
test('Legacy cumulative contexts are excluded, true conflicts are held, index ISIN is traceable', async () => {
  const item = {
    symbol: 'SAMPLE',
    end: '2024-09-30',
    name: 'Sample',
    published: '2024-11-10T11:00:00.000Z',
    revised: false,
    link: 'https://nsearchives.nseindia.in/corporate/xbrl/INDAS_12.xml',
    isin: 'INE000A01001',
  }
  const context = (id, start) =>
    '<context id="' +
    id +
    '"><period><startDate>2024-07-01</startDate><endDate>2024-09-30</endDate></period></context>' +
    Object.entries({
      NatureOfReportStandaloneConsolidated: 'Consolidated',
      DateOfStartOfReportingPeriod: start,
      DateOfEndOfReportingPeriod: '2024-09-30',
      Symbol: 'SAMPLE',
      ScripCode: '510000',
      FinanceCosts: 1,
      RevenueFromOperations: 100,
      Expenses: 80,
      Income: 101,
      OtherIncome: 1,
      ProfitBeforeExceptionalItemsAndTax: 21,
      EmployeeBenefitExpense: 45,
    })
      .map(
        ([k, v]) =>
          '<x:' +
          k +
          ' contextRef="' +
          id +
          '" unitRef="r">' +
          (typeof v === 'number' ? v * 1e7 : v) +
          '</x:' +
          k +
          '>',
      )
      .join('')
  const source = (start) =>
    Buffer.from(
      '<xbrl xmlns:x="urn:example"><unit id="r"><measure>money:INR</measure></unit>' +
        context('Quarter', '2024-07-01') +
        context('Half', start) +
        '</xbrl>',
    )
  assert.throws(() => readReport(source('2024-07-01'), item), /Multiple/)
  assert.throws(() => readReport(source('2024-04-01'), { ...item, symbol: 'OTHER' }), /mismatch/)
  const archive = archiveDb(':memory:')
  try {
    assert.equal(archive.insert(item.end, [item, item]), 1)
    assert.equal(await archive.collect(item, async () => source('2024-04-01')), 'ready')
    const panel = readPanel(archive)
    const row = panel.records[0]
    assert.equal(row.isinSource, 'NSE index')
    assert.equal(row.context, 'Quarter')
    assert.equal(row.margin, 21)
    assert.equal(organize(panel).folders.get('510000').data[0].hash, row.hash)
  } finally {
    archive.close()
  }
})
function sample() {
  const rows = []
  for (let i = 0; i < 60; i++)
    for (let j = 0; j < 13; j++) {
      const end = period(seed, j),
        code = String(500000 + i)
      rows.push({
        end,
        code,
        published: new Date(Date.parse(end) + day * 40).toISOString(),
        isin: 'security' + code,
        ticker: 'SEC' + i,
        margin: 10 + Math.sin(i + j) * 4,
        basis: 'consolidated',
        facts: { sales: 100 + i, finance: i % 9 },
        link: code + '-' + end,
      })
    }
  return rows
}
test('Walk-forward features reject late, revised, identifier-mismatched and unavailable filings', () => {
  const now = Date.parse('2024-06-16')
  const a = sample()
  const specific = (r) => r.code === '500000' && r.end === period(seed, 4)
  const only = (rows) => cohorts(firstReports(rows, now), now).find(specific)
  assert.ok(only(a))
  for (const change of [
    { revised: true },
    { isin: 'OTHER' },
    { published: '2022-06-30T00:00:00Z' },
    { basis: 'standalone' },
  ])
    assert.equal(only(a.map((r) => (specific(r) ? { ...r, ...change } : r))), undefined)
  const b = a.map((r) => (r.end === period(seed, 6) ? { ...r, margin: r.margin - 20 } : r))
  const original = evaluate(a, now),
    modified = evaluate(b, now)
  assert.ok(original.folds.length >= 5)
  assert.equal(original.folds[0].training, 60)
  assert.equal(original.folds[0].budget, 12)
  assert.equal(original.predictions[0].risk, modified.predictions[0].risk)
  assert.notDeepEqual(
    original.predictions.slice(0, 60).map((p) => p.observed),
    modified.predictions.slice(0, 60).map((p) => p.observed),
  )
  const missing = evaluate(
    a.filter((r) => !(r.end === period(seed, 6) && r.code === '500000')),
    now,
  )
  assert.deepEqual(
    missing.predictions.slice(0, 60).map((p) => p.model),
    original.predictions.slice(0, 60).map((p) => p.model),
  )
  assert.equal(missing.folds[0].n, 59)
  assert.ok(original.brier >= 0 && original.brier < 1)
  assert.equal(
    original.bands.reduce((n, b) => n + b.n, 0),
    original.n,
  )
  assert.equal(
    original.bands.reduce((n, b) => n + b.hits, 0),
    original.events,
  )
  assert.ok(original.predictions.every((x) => Date.parse(x.resultPublished) > x.cutoff))
})
test('V3 LTPC validates trade time and ID, binary subscriptions, reconnects and closes', async () => {
  let now = 1770000000000,
    ws,
    sent,
    updates = [],
    opens = 0
  const id = 'BSE_EQ|INE000A01001',
    keys = new Map([[id, '500001']])
  const bytes = feedType.encode({ feeds: { [id]: { ltpc: { ltp: 104, cp: 100, ltt: now } } } }).finish()
  assert.deepEqual(trades(bytes, keys, now), [{ code: '500001', price: 104, move: 4, at: now }])
  assert.deepEqual(trades(bytes, keys, now + 121000), [])
  assert.deepEqual(trades(bytes, keys, now - 6000), [])
  assert.deepEqual(trades(bytes, new Map(), now), [])
  const config = {
    token: 'test',
    update: (points) => updates.push(...points),
    now: () => now,
    http: async () => ({
      ok: true,
      json: async () => ({
        data: { authorized_redirect_uri: 'wss://ws.upstox.com/market-data-feeder/v3/test' },
      }),
    }),
    socket: () => {
      opens++
      ws = { send: (d) => (sent = d), close() {} }
      return ws
    },
  }
  const s = streamFeed(config)
  await s.ensure(keys)
  ws.onopen()
  assert.ok(Buffer.isBuffer(sent))
  assert.deepEqual(JSON.parse(sent).data, { mode: 'ltpc', instrumentKeys: [id] })
  ws.onmessage({ data: bytes })
  assert.equal(updates.length, 1)
  ws.onerror()
  await s.ensure(keys)
  assert.equal(opens, 1)
  now += 5100
  await s.ensure(keys)
  assert.equal(opens, 2)
  ws.onopen()
  assert.equal(s.status().connected, true)
  now += 91000
  await s.ensure(keys)
  assert.equal(s.status().connected, false)
  s.close()
  const invalid = streamFeed({
    ...config,
    http: async () => ({
      ok: true,
      json: async () => ({ data: { authorized_redirect_uri: 'wss://example.org' } }),
    }),
  })
  await invalid.ensure(keys)
  assert.equal(opens, 2)
  assert.equal(invalid.status().connected, false)
})
