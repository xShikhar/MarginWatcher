import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { buildApp } from '../server/api.mjs'
import { ledger } from '../server/ledger.mjs'
import { classify, parseResult, parseFeed, documentUrl, sources } from '../server/exchange.mjs'
import { collector, archive } from '../server/collector.mjs'
import { tembo } from '../server/bootstrap.mjs'

const link = 'https://www.bseindia.com/XBRLFILES/IndAs/Synthetic.html'
const item =
  '<item><title>Sample (544987)</title><description>Standalone</description><link>' +
  link +
  '</link><pubDate>26-Dec-2026 19:16:33</pubDate></item>'
const rss = (body = item) => '<rss><channel><title>Financial results</title>' + body + '</channel></rss>'
const entry = parseFeed(rss(), 'results').entries[0]
const values = {
  RevenueFromOperations: 100,
  Expenses: 90,
  FinanceCosts: 4,
  Income: 102,
  OtherIncome: 2,
  ProfitBeforeExceptionalItemsAndTax: 12,
  CostOfMaterialsConsumed: 50,
}
function xml() {
  return (
    '<xbrl xmlns:x="urn:example"><context id="Q"><period><startDate>2026-07-01</startDate><endDate>2026-09-30</endDate></period></context><unit id="R"><measure>money:INR</measure></unit><x:ScripCode contextRef="Q">544987</x:ScripCode><x:NatureOfReportStandaloneConsolidated contextRef="Q">Standalone</x:NatureOfReportStandaloneConsolidated>' +
    Object.entries(values)
      .map(
        ([key, value]) =>
          '<x:' + key + ' contextRef="Q" unitRef="R">' + value * 1e7 + '</x:' + key + '>',
      )
      .join('') +
    '</xbrl>'
  )
}
test('Exchange feed merges repeated links, reads IST, and rejects unrelated documents', () => {
  const feed = parseFeed(
    rss(item + item + item.replace('www.bseindia.com', 'invalid.example')),
    'results',
  )
  assert.equal(feed.rawCount, 3)
  assert.equal(feed.invalid, 1)
  assert.equal(feed.entries.length, 1)
  assert.equal(entry.published, '2026-12-26T13:46:33.000Z')
  assert.equal(entry.xmlURL, link.replace('.html', '.xml'))
  assert.equal(documentUrl('https://www.bseindia.com/other.xml'), null)
  assert.equal(classify('A meeting is scheduled to consider quarterly financial results'), 'scheduled')
  assert.equal(classify('Closure of trading window for quarterly financial results'), null)
  assert.equal(classify('Investor presentation on the earnings call'), 'commentary')
  assert.equal(classify('Unaudited financial results for the quarter'), 'announcement')
  assert.throws(() => parseFeed('<html>try later</html>', 'results'))
  assert.throws(() => parseFeed('<!DOCTYPE rss>' + rss(), 'results'))
})
test('Only reconciled INR quarters and consistent identifiers can produce financials', () => {
  const doc = xml()
  const report = parseResult(doc, entry)
  assert.equal(report.profit, 14)
  assert.equal(report.facts.materials, 50)
  assert.equal(report.margin, 14)
  assert.throws(
    () => parseResult(doc, { ...entry, description: 'PERIOD END DATE : 31-12-2026' }),
    /Reporting period/,
  )
  assert.throws(() => parseResult(doc.replace('544987', '555111'), entry), /Issuer/)
  assert.throws(() => parseResult(doc.replace('>Standalone<', '>Consolidated<'), entry), /basis/)
  assert.throws(() => parseResult(doc.replace('2026-07', '2026-04'), entry), /three-month/)
  assert.throws(() => parseResult(doc.replace('money:INR', 'money:USD'), entry), /INR/)
  assert.throws(() => parseResult(doc.replace('900000000', '800000000'), entry), /reconciliation/)
  assert.throws(() => parseResult(doc.replace('<period>', '<scenario/><period>'), entry), /three-month/)
  const ytd =
    '<context id="Y"><startDate>2026-04-01</startDate><endDate>2026-12-31</endDate></context><x:RevenueFromOperations contextRef="Y" unitRef="R">4000000000</x:RevenueFromOperations>'
  assert.throws(() => parseResult(doc.replace('</xbrl>', ytd + '</xbrl>'), entry), /three-month/)
})
test('Duplicate content and re-filings survive reopening with correct latest company', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mw-test-'))
  const file = path.join(dir, 'ledger.sqlite')
  let store = ledger(file, [])
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  assert.equal(store.add([entry, entry]), 1)
  store.save(entry.id, tembo.report, tembo.hash)
  assert.equal(store.catalog().stocks[0].mode, 'none')
  const second = { ...entry, id: 'duplicate' }
  store.add([second])
  assert.equal(store.save(second.id, tembo.report, tembo.hash), 'duplicate')
  store.add([{ ...entry, id: 'revision' }])
  const revision = parseResult(xml(), entry)
  store.save('revision', revision, 'new')
  store.close()
  store = ledger(file, [])
  assert.equal(store.add([entry]), 0)
  assert.equal(store.stats().ready, 2)
  assert.equal(store.list().total, 2)
  assert.equal(store.get('revision').revision, 1)
  assert.equal(store.catalog().stocks[0].sales, 100)
  assert.equal(store.get(entry.id).hash, tembo.hash)
})
test('An empty feed, timeouts, retries and unresolved statements leave previous data intact', async (t) => {
  const store = ledger(':memory:', [])
  t.after(() => store.close())
  let body = rss()
  const monitor = collector({
    store,
    notify: () => {},
    request: async () => {
      if (!body) throw Error('timeout')
      return { bytes: Buffer.from(body) }
    },
  })
  await monitor.poll('results')
  body = xml()
  await monitor.processOne(entry)
  body = rss('')
  await monitor.poll('results')
  const prev = monitor.health()[0].success
  body = null
  await monitor.poll('results')
  assert.equal(monitor.health()[0].success, prev)
  assert.equal(monitor.health()[0].failures, 1)
  assert.equal(store.stats().ready, 1)
  const other = archive()[1]
  store.add([other])
  await monitor.processOne(other)
  assert.equal(store.get(other.id).stage, 'retry')
  body = xml().replace('544987', other.code).replace('2026-07', '2026-04')
  await monitor.processOne(other)
  assert.equal(store.get(other.id).stage, 'review')
  assert.equal(store.catalog().stocks.length, 1)
})
test('The live API streams changes, compares only matching reports, and runs the bundled model offline', async (t) => {
  const app = await buildApp({
    serve: false,
    live: {
      start: false,
      dir: ':memory:',
      request: async (url) => ({ bytes: Buffer.from(url === sources.results ? rss() : xml()) }),
    },
  })
  const url = await app.listen({ host: '127.0.0.1', port: 0 })
  t.after(() => app.close())
  const { store, monitor, brain } = app.pulse
  const res = await fetch(url + '/api/v1/live/events', { signal: AbortSignal.timeout(15000) })
  const reader = res.body.getReader()
  try {
    const event = async () =>
      JSON.parse(
        new TextDecoder()
          .decode((await reader.read()).value)
          .split('data: ')[1]
          .trim(),
      )
    assert.equal((await event()).version, 0)
    await monitor.poll('results')
    assert.equal((await event()).stats.review, 1)
    await monitor.processOne(entry)
    assert.equal((await event()).stats.ready, 1)
  } finally {
    await reader.cancel()
  }
  const get = async (route) => (await app.inject({ url: '/api/v1/' + route })).json()
  assert.equal((await get('filings?filter=results&search=544987')).total, 1)
  assert.equal((await get('filings/' + entry.id)).company.mode, 'none')
  assert.equal((await get('india')).stocks[0].sales, 100)
  const newcomer = { ...entry, id: 'apollo', basisHint: 'consolidated', code: '500877' }
  store.add([newcomer])
  store.save(
    'apollo',
    { ...parseResult(xml(), entry), code: '500877', basis: 'consolidated', end: '2026-12-31' },
    'updated',
  )
  const co = (await get('india')).companies.find((c) => c.symbol === 'APOLLOTYRE')
  assert.equal(co.mode, 'q')
  assert.equal(co.priorEnd, '2026-09-30')
  assert.ok(Math.abs(co.remaining_pp + co.selected_pp - co.change_pp) < 1e-5)
  for (let i = 0; i < 200 && !brain.ready; i++) await wait(60)
  assert.equal((await get('live')).ai, true)
  const ask = async (question, symbol = '') =>
    (await app.inject({ method: 'POST', url: '/api/v1/analyst', payload: { question, symbol } })).json()
  assert.match((await ask('Which firms grew sales but lost margin?')).text, /of 11 comparable/)
  const a = await ask('How much revenue did the company report?', 'BSE544987S')
  assert.equal(a.intent, 'revenue')
  assert.match(
    (await ask('How much pricing offsets a 10% cost shock?', 'BSE544987S')).rows[0].text,
    /5.00 crore/,
  )
  assert.equal((await ask('Predict the share price', 'BSE544987S')).rows.length, 0)
  assert.equal((await ask('How much revenue did Apollo Tyres report?')).rows[0].symbol, 'APOLLOTYRE')
  assert.match(a.rows[0].text, /100.00 crore/)
  assert.ok(
    (await ask('What did management say about inflation?', 'BSE544987S')).text.includes('No relevant'),
  )
  const pdf = archive()[4]
  store.add([pdf])
  store.documents(
    pdf.id,
    [
      {
        body: 'Management discussed raw material inflation and the rising cost of rubber in the earnings call.',
        page: 3,
      },
    ],
    'pdf',
  )
  const answer = await ask('What did management say about raw material inflation?', 'APOLLOTYRE')
  assert.equal(answer.clips[0].source, pdf.link + '#page=3')
  assert.equal((await app.inject({ url: '/api/v1/filings?filter=bad' })).statusCode, 400)
  assert.equal((await app.inject({ url: '/api/v1/filings/000000000000000000000000' })).statusCode, 404)
})
