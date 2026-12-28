// An isolated filing-day rehearsal. No outbound request and no access to the live ledger.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { buildApp } from '../server/api.mjs'
import { sources } from '../server/exchange.mjs'

let version = 1
function mockResponse(url) {
  if (url === sources.notices)
    return (
      '<rss><channel><title>Latest corporate announcements</title><item><title>Test issuer (500877)</title><link>https://www.bseindia.com/xml-data/corpfiling/AttachLive/demo-' +
      version +
      '.pdf</link><description>Appointment of director ' +
      version +
      '</description><pubDate>26-Dec-2026 19:16:33</pubDate></item></channel></rss>'
    )
  const item =
    '<item><title>Test issuer (500877)</title><description>Consolidated | PERIOD END DATE : 31-12-2026</description><link>https://www.bseindia.com/XBRLFILES/Test/Simulated' +
    version +
    '.html</link></item>'
  if (url === sources.results)
    return '<rss><channel><title>Financial results</title>' + item + item + '</channel></rss>'
  const values = {
    RevenueFromOperations: 8400,
    Expenses: 8050,
    Income: 8500,
    OtherIncome: 100,
    ProfitBeforeExceptionalItemsAndTax: version === 3 ? 400 : 450,
    FinanceCosts: version === 2 ? 154 : 70,
    CostOfMaterialsConsumed: 4300,
  }
  const facts = Object.entries(values)
    .map(([k, v]) => '<' + k + ' unitRef="u" contextRef="q">' + v * 1e7 + '</' + k + '>')
    .join('')
  return (
    '<xbrl><unit id="u"><measure>INR</measure></unit><context id="q"><period><startDate>2026-10-01</startDate><endDate>2026-12-31</endDate></period></context><ScripCode contextRef="q">500877</ScripCode><NatureOfReportStandaloneConsolidated contextRef="q">Consolidated</NatureOfReportStandaloneConsolidated>' +
    facts +
    '</xbrl>'
  )
}
const server = await buildApp({
  live: {
    start: false,
    dir: ':memory:',
    request: async (url) => ({ bytes: Buffer.from(mockResponse(url)) }),
  },
})
const origin = await server.listen({ port: 0, host: '127.0.0.1' })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  headless: true,
})
try {
  const errors = []
  const p = await browser.newPage({ viewport: { width: 1350, height: 940 }, reducedMotion: 'reduce' })
  p.on('pageerror', (e) => errors.push(e.message))
  let loads = 0
  p.on('load', () => loads++)
  p.setDefaultTimeout(8000)
  const stream = p.waitForResponse((res) => res.url() === origin + '/api/v1/live/events')
  await p.goto(origin + '/#analysis/APOLLOTYRE')
  await stream
  const showing = async (re) => p.locator('.kpis').filter({ hasText: re }).waitFor()
  await showing(/5\.96%/)
  const { monitor, store } = server.pulse
  const processFiling = async () => {
    await monitor.poll('results')
    assert.equal(store.list('review').total, 1)
    await monitor.processOne(JSON.parse(store.next()))
    assert.ok(!store.next())
  }
  await processFiling()
  await p.locator('.alertBar').waitFor()
  await showing(/5\.00%/)
  assert.equal(await p.getByLabel('Comparison period').inputValue(), 'q')
  await monitor.poll('results')
  assert.equal(store.stats().ready, 1)
  version = 2
  await processFiling()
  await showing(/6\.00%/)
  assert.equal(store.stats().ready, 2)
  version = 3
  await processFiling()
  assert.equal(store.stats().review, 1)
  await p.locator('.alertBar button').first().click()
  await p.locator('.feedcard').filter({ hasText: 'Needs review' }).waitFor()
  assert.equal(await p.locator('.feedcard').count(), 3)
  assert.equal(store.catalog().companies.find((x) => x.symbol === 'APOLLOTYRE').margin, 6)
  await p.locator('.deskTabs a[href="#wire"]').click()
  await monitor.poll('notices')
  await p.locator('.wireItem').filter({ hasText: 'director 3' }).waitFor()
  await p.getByText('Mark current feed as seen').click()
  await p.getByText('New only', { exact: true }).click()
  await p.locator('.deskEmpty').waitFor()
  version = 4
  await monitor.poll('notices')
  await p.locator('.wireItem').filter({ hasText: 'director 4' }).waitFor()
  assert.equal(await p.locator('.wireItem').count(), 1)
  await monitor.poll('notices')
  assert.equal(server.pulse.desk.status().wire, 2)
  console.log('Live disclosure, new-only checkpoint and duplicate suppression passed')
  assert.equal(loads, 1)
  assert.deepEqual(errors, [])
  console.log(
    'Simulated BSE release and correction updated the open Chrome dashboard via SSE. Duplicate ignored, third filing held for review. One page load.',
  )
} finally {
  await browser.close()
  await server.close()
}
