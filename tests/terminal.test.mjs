import test from 'node:test'
import assert from 'node:assert/strict'
import Fastify from 'fastify'
import { createTerminal, terminalQuote, mergeBars, mountTerminal } from '../server/terminal.mjs'

const now = Date.parse('2026-12-29T11:20:40+05:30')
const today = '2026-12-29T10:30:00+05:30'
const bar = [today, 105, 111, 102, 106, 235]
const sample = {
  instrument_token: 'BSE_EQ|INE123A01011',
  last_price: 106,
  net_change: 6,
  ohlc: { open: 105, high: 111, low: 102, close: 106 },
  depth: {
    buy: [
      { quantity: 0, price: 0 },
      { quantity: 10, price: 105.75, orders: 2 },
    ],
    sell: [],
  },
  last_trade_time: String(now),
}
test('Terminal handles rolled closing prices and excludes invalid depth and candles', () => {
  const q = terminalQuote(sample)
  assert.equal(q.previous, 100)
  assert.equal(Math.round(q.change), 6)
  assert.equal(q.bids.length, 1)
  assert.equal(q.asks.length, 0)
  assert.equal(q.at, now)
  assert.equal(terminalQuote({ last_price: 0 }), null)
  assert.deepEqual(
    mergeBars(
      [
        [bar, ['bad', 1, 1, 1, 1, 1], [today, 1, 2, 1, 3, 0]],
        [
          [today, 105, 111, 103, 108, 339],
          ['2026-12-30', 1, 2, 1, 2, 20],
        ],
      ],
      now,
    ),
    [[Date.parse(today), 105, 111, 103, 108, 339]],
  )
})

test('One quote request serves simultaneous tabs, raw provider fields stay private and rotation invalidates cached data', async () => {
  let token = 'fake-a',
    calls = 0
  const terminal = createTerminal({
    credential: () => token,
    now: () => now,
    lookup: () => 'INE123A01011',
    focus() {},
    http: async (url, opts) => {
      assert.equal(new URL(url).origin, 'https://api.upstox.com')
      assert.equal(opts.redirect, 'error')
      if (url.includes('market/status'))
        return Response.json({ data: { exchange: 'BSE', status: 'NORMAL_OPEN' } })
      calls++
      return Response.json({ data: { r: { ...sample, unused: 'confidential' } } })
    },
  })
  const [one, two] = await Promise.all([
    terminal.board('500001', []),
    terminal.board('500001', ['500001']),
  ])
  assert.equal(calls, 1)
  assert.deepEqual(one, two)
  assert.equal(one.list[0].price, 106)
  assert.ok(!JSON.stringify(one).includes('confidential'))
  token = 'fake-b'
  await terminal.board('500001', [])
  assert.equal(calls, 2)
  token = ''
  await assert.rejects(terminal.board('500001', []))
})

test('Terminal combines history with the current session and explicitly flags partial history', async () => {
  const yesterday = ['2026-12-28T00:00:00+05:30', 99, 105, 97, 100, 123]
  const terminal = createTerminal({
    credential: () => 'test',
    lookup: () => 'INE123A01011',
    now: () => now,
    focus() {},
    http: async (url) => {
      if (url.includes('intraday'))
        return Response.json({
          data: { candles: [bar, ['2026-12-29T09:15:00+05:30', 100, 106, 99, 105, 42]] },
        })
      if (url.includes('/minutes/')) return new Response(null, { status: 502 })
      return Response.json({ data: { candles: [yesterday] } })
    },
  })
  const d = await terminal.chart('500001', '1D')
  assert.equal(d.bars.length, 2)
  assert.deepEqual(d.bars.at(-1).slice(1), [100, 111, 99, 106, 277])
  const w = await terminal.chart('500001', '1W')
  assert.deepEqual(w.bars.at(-1).slice(1), [99, 111, 97, 106, 400])
  const m = await terminal.chart('500001', '5m')
  assert.ok(m.partial)
  assert.equal(m.bars.length, 2)
  await assert.rejects(terminal.chart('500001', 'unknown'))
})

test('Terminal endpoints enforce account entitlement and reject invalid instruments before requesting data', async () => {
  const app = Fastify()
  let allowed = false,
    calls = 0
  mountTerminal(
    app,
    {
      status: () => ({ broker: { enabled: true } }),
      terminal: {
        chart: () => {
          calls++
          return { bars: [] }
        },
      },
    },
    { allows: () => allowed },
  )
  try {
    const url = '/api/v1/terminal/chart?code=500001&interval=5m'
    assert.equal((await app.inject(url)).statusCode, 403)
    allowed = true
    assert.equal((await app.inject(url.replace('500001', 'ABC'))).statusCode, 400)
    assert.equal((await app.inject(url.replace('5m', '9m'))).statusCode, 400)
    assert.equal(calls, 0)
    const response = await app.inject(url)
    assert.equal(response.statusCode, 200)
    assert.match(response.headers['cache-control'], /no-store/)
  } finally {
    await app.close()
  }
})

test('IST ticks update the right candle, retain extrema and never invent volume', async () => {
  const { priceBar } = await import('../src/terminal-data.ts')
  const start = Date.parse('2026-12-29T09:15:00+05:30')
  const original = [[start, 100, 105, 98, 101, 35]]
  const high = priceBar(original, '5m', start + 120000, 108)
  const low = priceBar(high, '5m', start + 180000, 97)
  assert.deepEqual(low[0], [start, 100, 108, 97, 97, 35])
  const next = priceBar(low, '5m', start + 300000, 110)
  assert.deepEqual(next[1], [start + 300000, 110, 110, 110, 110, null])
  assert.equal(priceBar(next, '5m', start, 200), next)
  assert.equal(priceBar(next, '5m', start + 375 * 60000, 200), next)
  assert.equal(priceBar(original, '1h', start + 59 * 60000, 105).length, 1)
  assert.equal(priceBar(original, '1h', start + 60 * 60000, 105).length, 2)
  assert.equal(original[0][4], 101)
})
