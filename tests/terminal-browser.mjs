import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

// Opt-in test for a populated local workspace. Never save price data, tokens,
// download contents or screenshots in the repository.
const base = process.env.TEST_URL || 'http://127.0.0.1:4173'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    reducedMotion: 'reduce',
  })
  const errors = []
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(new URL(r.url()).pathname + ' ' + r.status())
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const graph = page.locator('.ttCanvas canvas').first()
  await page.addInitScript(() => {
    window.terminalMetrics = { packets: 0, books: 0, indices: 0 }
    window.addEventListener('mw-terminal', ({ detail }) => {
      const m = window.terminalMetrics
      m.packets++
      m.books += detail.books.length
      m.indices += detail.points.filter((x) => x.code.startsWith('@')).length
    })
  })
  await page.goto(base + '/#terminal')
  await graph.waitFor()
  await page.locator('.ttTape').waitFor()
  await page
    .locator('.ttBottom')
    .getByText(/5m bars/)
    .waitFor()
  const watch = page.locator('.ttSelect')
  assert.ok((await watch.count()) > 0)
  assert.ok((await page.locator('.ttTape strong').count()) > 0)
  assert.equal((await page.locator('body').innerText()).toLowerCase().includes('upstox'), false)
  const first = await page.locator('.ttName h2').innerText()
  if ((await watch.count()) > 1) {
    await page.locator('.ttWatchItem[aria-current=false] .ttSelect').first().click()
    await page.waitForFunction(
      (symbol) => document.querySelector('.ttName h2')?.textContent !== symbol,
      first,
    )
    await graph.waitFor()
  }
  const search = page.getByLabel('Search BSE stocks')
  await search.fill(first)
  await search.press('Enter')
  await page.waitForFunction(
    (symbol) => document.querySelector('.ttName h2')?.textContent === symbol,
    first,
  )
  await graph.waitFor()
  await page
    .locator('.ttBottom')
    .getByText(/5m bars/)
    .waitFor()
  await button('Plan').click()
  const fields = page.locator('.ttFields input')
  for (const [i, value] of ['100', '95', '110', '350', '10000'].entries())
    await fields.nth(i).fill(value)
  assert.match(await page.locator('.ttSizing').innerText(), /70 shares/)
  await button('Short').click()
  assert.equal(await page.locator('.ttSizing').count(), 0)
  await button('Close planner').click()
  await button('Trades').click()
  await page.locator('.ttPrints').waitFor()
  await button('Depth').click()
  const company = page.waitForResponse((r) => r.url().includes('/terminal/research?') && r.ok())
  await button('Ratios').click()
  await company
  await button('News').click()
  await button('Filings').click()
  assert.ok(await page.locator('.ttCompany .coMark').count())
  if (process.env.TEST_OPEN_SESSION === '1') {
    await page.waitForFunction(
      () => window.terminalMetrics.books > 0 && window.terminalMetrics.indices > 0,
    )
    assert.ok(await page.locator('.coMark img.ready').count())
    console.log('PASS trading session · received private depth and index updates')
  }
  await page.keyboard.press('/')
  await page.waitForFunction(
    () => document.activeElement === document.querySelector('.ttSearch input'),
  )
  await search.blur()
  await button('Remove from watchlist').click()
  await button('Add to watchlist').click()
  await button('EMA 20').click()
  await button('VWAP').click()
  await button('Area chart').click()
  await button('Zoom in').click()
  await button('Reset chart').click()
  await button('Expand chart').click()
  await button('Exit focus mode').waitFor()
  await page.keyboard.press('Escape')
  await button('Candlesticks').click()
  for (const step of ['1m', '15m', '1h', '1D', '1W', '5m']) {
    const done = page.waitForResponse(
      (r) => r.url().includes('/terminal/chart?') && r.url().includes('interval=' + step) && r.ok(),
    )
    await button(step).click()
    await done
    await page
      .locator('.ttBottom')
      .getByText(new RegExp(step + ' bars'))
      .waitFor()
    await graph.waitFor()
  }
  const event = page.waitForEvent('download')
  await button('Export chart as CSV').click()
  const file = await event
  assert.ok(file.suggestedFilename().endsWith('-5m.csv'))
  await file.delete()
  await button('Use dark theme').click()
  await graph.waitFor()
  for (const width of [1440, 1180, 1024, 820, 790, 580, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await page.waitForTimeout(150)
    const bounds = await page.evaluate(() => [
      document.documentElement.scrollWidth - innerWidth,
      ...['.ttWatch', '.ttMain', '.ttDepth'].map((k) =>
        Math.round(document.querySelector(k).getBoundingClientRect().top),
      ),
    ])
    assert.ok(bounds[0] <= 1, 'Overflow at ' + width)
    if (width > 1140) assert.equal(Math.max(...bounds.slice(1)) - Math.min(...bounds.slice(1)), 0)
  }
  await page.locator('.mainNav a[href="#home"]').click()
  await page.locator('.ttRoot').waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
  console.log(
    'PASS terminal · chart, intervals, symbol changes, search, watchlist, zoom, overlays, focus, CSV, planning, research, trades, icons, dark mode and responsive layouts',
  )
} finally {
  await browser.close()
}
