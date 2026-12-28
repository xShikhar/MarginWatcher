import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createDesk,
  parseClose,
  validQuotes,
  candidates,
  scoreSession,
  categorize,
} from '../server/market.mjs'
import { parseFeed } from '../server/exchange.mjs'
import { valueBook, spike } from '../src/desk-data.ts'
const header =
  'TradDt,BizDt,Sgmt,Src,FinInstrmTp,FinInstrmId,ISIN,TckrSymb,SctySrs,FinInstrmNm,OpnPric,HghPric,LwPric,ClsPric,LastPric,PrvsClsgPric,TtlTradgVol,TtlTrfVal,TtlNbOfTxsExctd'
const d = '2026-12-24'
const row =
  '2026-12-24,2026-12-24,CM,BSE,STK,500877,INE438A01022,APOLLOTYRE,A,"Sample, Co.",441.50,444.15,436.55,440.00,440.25,439.80,1024382,451285265.00,1221'
const csv = header + '\r\n' + row
const stock = parseClose(csv, d, 1).entries[0]
test('Closing prices are selected by column name, date, currency segment, series and identity', () => {
  assert.equal(stock.close, 440)
  assert.equal(stock.move, 0.05)
  assert.equal(stock.name, 'Sample, Co.')
  assert.throws(() => parseClose(csv, '2026-11-24', 1), /session/)
  assert.throws(() => parseClose(csv + '\n' + row, d, 1), /identity/)
  assert.throws(() => parseClose(csv.replace('436.55', '450'), d, 1), /coverage/)
  assert.throws(() => parseClose(csv.replace('INE', 'INF'), d, 1), /coverage/)
  assert.throws(() => parseClose(csv, d), /coverage/)
  assert.deepEqual(candidates(Date.parse('2026-12-24T15:59:00+05:30')).slice(0, 2), [
    '2026-12-23',
    '2026-12-22',
  ])
  assert.equal(candidates(Date.parse('2026-12-24T16:00:00+05:30'))[0], d)
})
test('Relative volume excludes today and instruments with a changed ISIN', () => {
  const prev = [100000, 120000, 180000, 10000, 9200000, 200000].map((vol) => ({ ...stock, vol }))
  const s = scoreSession(stock, [...prev, { ...stock, isin: 'changed' }])
  assert.equal(s.median, 150000)
  assert.equal(s.relative, 6.83)
  assert.equal(s.volumeZ, null)
  const scores = scoreSession(
    stock,
    Array.from({ length: 20 }, (_, i) => ({ ...stock, vol: 40000 + i * 1000 })),
  )
  assert.ok(scores.volumeZ > 3.5)
  assert.equal(spike(s), true)
  assert.equal(spike({ ...s, trades: 99 }), false)
  assert.equal(scoreSession(stock, prev.slice(0, 4)).relative, null)
})
test('Holdings mark only priced, same-ISIN entries and retain missing positions', () => {
  const h = { qty: 25, cost: 390, isin: stock.isin }
  const v = valueBook({ 500877: h, 500666: h }, [stock])
  assert.equal(v.value, 11000)
  assert.equal(v.pnl, 1250)
  assert.ok(Math.abs(v.daily - 5) < 1e-7)
  assert.deepEqual(v.missing, ['500666'])
  assert.equal(valueBook({ 500877: h }, [{ ...stock, isin: 'changed' }]).value, 0)
})
test('BSE announcements remain visible independently of the earnings-only importer', async (t) => {
  const desk = createDesk(':memory:', { token: '' })
  t.after(() => desk.close())
  const feed = parseFeed(
    '<rss><channel><title>BSE announcements</title><item><title>Example (500877)</title><link>https://www.bseindia.com/xml-data/corpfiling/AttachLive/abc-123.pdf</link><description>Resignation of Chief Financial Officer</description><pubDate>26-Dec-2026 19:16:33</pubDate></item></channel></rss>',
    'notices',
  )
  assert.equal(feed.entries.length, 0)
  assert.equal(desk.add(feed.bulletins), 1)
  assert.equal(desk.add(feed.bulletins), 0)
  assert.equal(desk.wire({ category: 'Leadership', codes: ['500877'] }).total, 1)
  assert.equal(desk.wire({ after: 1 }).items.length, 0)
  assert.equal(desk.wire({ codes: ['500888'] }).total, 0)
  assert.equal(desk.wire({ search: 'chief' }).total, 1)
  assert.equal(categorize({ description: 'Trading window for financial results' }), 'Routine')
  assert.equal(categorize({ description: 'Tax order penalty' }), 'Risk')
})
test('A rejected price file cannot corrupt the previous valid close', async (t) => {
  const desk = createDesk(':memory:', {
    request: async () => ({ bytes: Buffer.from('<html>Maintenance</html>') }),
  })
  t.after(() => desk.close())
  desk.ingest(Buffer.from(csv), d, 1)
  await desk.poll(Date.parse('2026-12-25T17:00:00+05:30'))
  assert.equal(desk.status().session, d)
  assert.equal(desk.history(stock.code)[0].close, 440)
  assert.match(desk.status().lastCheck.error, /Unrecognized/)
})
test('Only fresh eligible broker trades can be labeled intraday', () => {
  const now = Date.now(),
    instrument_token = 'BSE_EQ|' + stock.isin,
    keys = new Map([[instrument_token, stock.code]])
  const q = { instrument_token, ohlc: { close: 100 }, last_price: 105, last_trade_time: now - 60000 }
  const data = {
    valid: q,
    stale: { ...q, last_trade_time: now - 150000 },
    unknown: { ...q, instrument_token: 'invalid' },
    zero: { ...q, last_price: 0 },
  }
  assert.deepEqual(validQuotes({ data }, keys, now), [
    { code: stock.code, price: 105, move: 5, at: now - 60000 },
  ])
})
