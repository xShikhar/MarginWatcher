// Mechanical rehearsal only. Independent analysts must verify PDFs and usability.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../server/api.mjs'
const tickers = ['APOLLOTYRE', 'BERGEPAINT', 'TATACONSUM', 'BRITANNIA', 'JSWSTEEL', 'PIDILITIND']
const data = readFileSync('research/data/india.csv', 'utf8')
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((x) => x.split(','))
const app = await buildApp({ live: false })
let browser
try {
  const url = await app.listen({ host: '127.0.0.1', port: 0 })
  const { companies } = await (await fetch(url + '/api/v1/overview')).json()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  await page.route(/^https:\/\//, (route) => route.abort())
  const number = (v) => parseFloat(v.replaceAll('−', '-'))
  for (const symbol of tickers) {
    const c = companies.find((c) => c.symbol === symbol)
    const row = data.find((x) => x[0] === c.company)
    const [sales, expenses, finance, cost, oldSales, oldExpenses, oldFinance, oldCost] = row
      .slice(4, 12)
      .map(Number)
    const current = (100 * (sales - expenses + finance)) / sales,
      prior = (100 * (oldSales - oldExpenses + oldFinance)) / oldSales
    const costMovement = 100 * (cost / sales - oldCost / oldSales)
    await page.goto(url + '/#analysis/' + symbol)
    await page.locator('h1').filter({ hasText: c.company }).waitFor({ timeout: 5000 })
    await page
      .locator('.bridgeFoot')
      .filter({ hasText: 'Net margin change' })
      .locator('b')
      .waitFor({ timeout: 5000 })
    const bars = (await page.locator('.column .bar strong').allTextContents()).map(number)
    const net = number(
      await page
        .locator('.bridgeFoot')
        .filter({ hasText: 'Net margin change' })
        .locator('b')
        .innerText(),
    )
    assert.equal(bars.length, 4)
    for (const [actual, expected] of [
      [bars[0], prior],
      [bars[1], -costMovement],
      [bars[3], current],
      [net, current - prior],
    ])
      assert.ok(Math.abs(actual - expected) <= 0.0051, symbol + ' ' + actual + ' vs ' + expected)
    assert.equal(net <= -2, current - prior <= -2)
    assert.equal(
      await page.getByRole('link', { name: 'View filing' }).first().getAttribute('href'),
      row[12],
    )
    console.log('Verified', symbol, net)
  }
} finally {
  await browser?.close()
  await app.close()
}
