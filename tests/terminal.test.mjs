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

test('One socket changes modes in place, drops removed instruments and retains reconnect protection', async () => {
  const { streamFeed } = await import('../server/stream.mjs')
  let opens = 0,
    ws
  const sent = []
  const a = 'BSE_EQ|INE123A01011',
    b = 'BSE_EQ|INE123A01012',
    c = 'BSE_EQ|INE123A01013'
  const feed = streamFeed({
    token: 'test',
    now: () => now,
    update() {},
    http: async () =>
      Response.json({ data: { authorized_redirect_uri: 'wss://ws.upstox.com/v3/test' } }),
    socket: () => {
      opens++
      return (ws = {
        close() {},
        send(bytes) {
          assert.ok(Buffer.isBuffer(bytes))
          const { method, data } = JSON.parse(bytes)
          sent.push([method, data.mode, ...data.instrumentKeys])
        },
      })
    },
  })
  await feed.ensure(
    new Map([
      [a, '500001'],
      [b, '500002'],
    ]),
    new Set([a]),
  )
  ws.onopen()
  assert.deepEqual(sent.splice(0), [
    ['sub', 'ltpc', b],
    ['sub', 'full', a],
  ])
  const next = new Map([
    [a, '500001'],
    [b, '500002'],
    [c, '500003'],
  ])
  await feed.ensure(next, new Set([b]))
  assert.deepEqual(sent.splice(0), [
    ['change_mode', 'ltpc', a],
    ['sub', 'ltpc', c],
    ['change_mode', 'full', b],
  ])
  await feed.ensure(next, new Set([b]))
  assert.equal(sent.length, 0)
  next.delete(c)
  await feed.ensure(next, new Set([b]))
  assert.deepEqual(sent, [['unsub', 'ltpc', c]])
  assert.equal(opens, 1)
  assert.equal(feed.status().subscribed, 2)
  feed.close()
})

test('Full depth, completed bars and sampled trades stay bound to the right stock and time', async () => {
  const { decodeFrame, feedType } = await import('../server/stream.mjs')
  const { priceBar, applyPacket } = await import('../src/terminal-data.ts')
  const id = sample.instrument_token,
    keys = new Map([
      [id, '500001'],
      ['NSE_INDEX|Nifty 50', '@NIFTY 50'],
    ])
  const minute = now - 40000
  const m = {
    ltpc: { ltp: 110, ltt: now, ltq: 30, cp: 100 },
    marketLevel: {
      bidAskQuote: [
        { bidQ: 6, bidP: 109.9, askQ: 13, askP: 110.1 },
        { bidP: 10, bidQ: -5, askQ: 0, askP: 1 },
      ],
    },
    marketOHLC: {
      ohlc: [
        { interval: 'I1', ts: minute - 60000, open: 100, high: 112, low: 98, close: 109, vol: 800 },
      ],
    },
    atp: 108,
    vtt: 5000,
    tbq: 240,
    tsq: 600,
  }
  const msg = feedType
    .encode({
      currentTs: now,
      feeds: {
        [id]: { fullFeed: { marketFF: m } },
        other: { fullFeed: { marketFF: m } },
        'NSE_INDEX|Nifty 50': { ltpc: { ltp: 120, cp: 100 } },
      },
    })
    .finish()
  const packet = { ...decodeFrame(msg, keys, now), at: now }
  assert.equal(packet.points.length, 2)
  assert.equal(packet.books.length, 1)
  const [book] = packet.books
  assert.deepEqual(book.bids, [{ price: 109.9, quantity: 6, orders: null }])
  assert.deepEqual(book.asks, [{ price: 110.1, quantity: 13, orders: null }])
  assert.equal(book.volume, 5000)
  assert.equal(book.quantity, 30)
  assert.equal(book.minute[5], 800)
  assert.deepEqual(decodeFrame(msg, keys, now + 121000), { points: [], books: [] })
  assert.equal(decodeFrame(msg, keys, now + 16000).books.length, 0)
  const first = applyPacket(undefined, packet, '500001')
  const repeat = applyPacket(first, packet, '500001')
  assert.equal(repeat.tape.length, 1)
  assert.equal(repeat.tape[0].quantity, 30)
  const other = applyPacket(repeat, packet, '500002')
  assert.equal(other.tape.length, 0)
  assert.equal(other.book, undefined)
  const initial = [[minute - 60000, 100, 110, 100, 109, 350]]
  const next = priceBar(initial, '1m', now, 110, book)
  assert.deepEqual(next[0], book.minute)
  assert.deepEqual(next[1], [minute, 110, 110, 110, 110, null])
  assert.equal(initial[0][5], 350)
  const update = priceBar(next, '1m', now, 111, {
    ...book,
    minute: [minute, 109, 110, 108, 109, 32],
  })
  assert.deepEqual(update[1], [minute, 109, 111, 108, 111, 32])
})

test('Position planner uses integer paise and limits size by both cash and per-share risk', async () => {
  const { sizePlan } = await import('../src/terminal-data.ts')
  assert.deepEqual(sizePlan(100, 95, 110, 350, 10000, false), {
    quantity: 70,
    risk: 350,
    reward: 700,
    outlay: 7000,
    multiple: 2,
  })
  assert.equal(sizePlan(100, 105, 95, 350, 1000, true).quantity, 10)
  assert.equal(sizePlan(100, 99.95, 100.15, 1, 5000, false).quantity, 20)
  assert.equal(sizePlan(100, 95, 110, 50, 50, false).quantity, 0)
  assert.equal(sizePlan(100, 95, 110, 50, 500, true), null)
  assert.equal(sizePlan(100, 100, 110, 50, 500, false), null)
  assert.equal(sizePlan(100, 95, Infinity, 50, 500, false), null)
})

test('Research accepts only relevant news links and sector values, with independent failures', async () => {
  const key = sample.instrument_token
  const terminal = createTerminal({
    credential: () => 'test',
    lookup: () => key.split('|')[1],
    now: () => now,
    focus() {},
    http: async (url) => {
      if (url.includes('fundamentals'))
        return Response.json({
          data: [{ name: 'ROE', company_value: '14%', sector_value: '11%', extra: 'private' }],
        })
      const news = [
        'https://upstox.com/news/topic/story/?x=1',
        'https://upstox.com.example.org/news/fake',
        'javascript:alert(1)',
        'https://upstox.com/login',
      ].map((article_link) => ({ heading: 'Story', article_link, published_time: now - 10 }))
      return Response.json({ data: { [key]: news } })
    },
  })
  const out = await terminal.research('500001')
  assert.deepEqual(out.news, [
    { headline: 'Story', url: 'https://upstox.com/news/topic/story/', at: now - 10 },
  ])
  assert.deepEqual(out.ratios, [{ name: 'ROE', value: '14%', sector: '11%' }])
  const partial = createTerminal({
    credential: () => 'test',
    lookup: () => key.split('|')[1],
    now: () => now,
    focus() {},
    http: async (url) =>
      url.includes('news?') ? new Response(null, { status: 503 }) : Response.json({ data: [] }),
  })
  assert.deepEqual(await partial.research('500001'), { news: null, ratios: [] })
})
