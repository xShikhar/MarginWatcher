import { chromium } from 'playwright-core'
import { DatabaseSync, backup } from 'node:sqlite'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildApp } from '../server/api.mjs'

const temp = mkdtempSync(join(tmpdir(), 'marginwatch-home-'))
let app, browser
try {
  let url = process.env.TEST_URL
  if (!url) {
    process.env.MW_NSE = 'off'
    const db = new DatabaseSync(process.env.TEST_ARCHIVE || 'var/research-v43-train.sqlite', {
      readOnly: true,
    })
    await backup(db, join(temp, 'nse.sqlite'))
    db.close()
    app = await buildApp({ live: { dir: temp, start: false, history: true } })
    url = await app.listen({ host: '127.0.0.1', port: 0 })
  }
  let data
  for (let i = 0; i < 40; i++) {
    data = await (await fetch(url + '/api/v1/briefing')).json()
    if (data.lead) break
    await new Promise((r) => setTimeout(r, 600))
  }
  const ranked = data.companies.filter((x) => x.rank != null).sort((a, b) => a.rank - b.rank)
  const first = ranked[0]
  assert.ok(first, 'Use an archive with pending forecasts')
  assert.equal(data.lead.code, first.code)
  assert.equal(data.lead.quarters.at(-1).margin, first.margin)
  assert.equal(data.lead.quarters.length, 5)
  assert.ok(!('effects' in first))
  console.log('Open forecasts', ranked.length, first.ticker, first.rank)
  const errors = []
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    headless: true,
  })
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const top = (name) => page.locator('.mainNav').getByRole('link', { name, exact: true })
  const width = async (w) => {
    await page.setViewportSize({ width: w, height: w < 760 ? 844 : 930 })
    await page.evaluate(() => document.fonts.ready)
    const diff = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.ok(diff <= 1, 'Overflow ' + diff + ' at ' + w + ' on ' + page.url())
  }
  mkdirSync('preview', { recursive: true })
  const shot = async (label) =>
    page.screenshot({ path: 'preview/home-' + label + '.png', animations: 'disabled' })
  await page.goto(url)
  await page.locator('a.marginExample').waitFor()
  await width(1366)
  await shot('desktop')
  assert.equal(
    await page.locator('.briefCols[href]').first().getAttribute('href'),
    await page.locator('.briefActions a').getAttribute('href'),
  )
  assert.equal(
    await page.locator('a.marginExample').getAttribute('href'),
    await page.locator('.briefActions a').getAttribute('href'),
  )
  assert.equal(await page.locator('.briefRow').count(), Math.min(5, ranked.length))
  for (const w of [320, 360, 390, 460, 610, 768, 791, 850, 930, 1060, 1231, 1366]) {
    await width(w)
    if (w === 390) await shot('mobile')
  }
  await button('Use dark theme').click()
  await shot('dark')
  await button('Use light theme').click()
  await button('How it works').click()
  await page.getByText('2. Check the numbers').waitFor()
  await page.keyboard.press('Escape')
  const row = page.locator('.briefRow').first()
  const follow = row.getByRole('button')
  if ((await follow.getAttribute('aria-pressed')) === 'false') await follow.click()
  const destination = await row.locator('a').getAttribute('href')
  await button('Following').click()
  assert.equal(await row.locator('a').getAttribute('href'), destination)
  await button('Following').click()
  const search = page.getByRole('searchbox')
  await search.fill('NONEXISTENT-COMPANY-XXX')
  await button('Clear filters').click()
  await search.fill(destination.split('/')[1])
  assert.equal(await page.locator('.briefRow').count(), 1)
  await search.press('Enter')
  await page.locator('.labChart').waitFor()
  await page.locator('.reviewMath summary').waitFor()
  await button('Following').waitFor()
  await shot('company')
  await page.locator('.reviewMath summary').click()
  await page.getByText(/Largest contributions/).waitFor()
  await page.goBack()
  await page.locator('a.marginExample').waitFor()
  assert.equal(await search.inputValue(), destination.split('/')[1])
  await search.fill('')
  await page.locator('.briefActions a').click()
  await page.locator('.labChart').waitFor()
  await width(360)
  await top('Review').click()
  await page.locator('.briefRow').first().waitFor()
  await button('More').click()
  await width(320)
  await width(1366)
  await shot('tools')
  await page.locator('.toolDirectory a[href="#history/signals"]').click()
  await page.locator('.sig').waitFor()
  await page.goto(url + '/#history/signals/000000')
  await page
    .getByText(/No saved signal forecast/)
    .or(page.getByText(/Collecting eligible original/))
    .waitFor()
  assert.equal(await page.locator('.sigDetail').count(), 0)
  await top('Review').click()
  await page.locator('a.marginExample').waitFor()
  await page.keyboard.press('Control+k')
  await page.getByLabel('Search companies').fill(destination.split('/')[1])
  await page.locator('.matches button').filter({ hasText: '· Earnings' }).first().click()
  await page.locator('.labChart').waitFor()
  assert.ok(page.url().endsWith(destination))
  await top('Outcomes').click()
  await page.locator('.mwMonitor').waitFor()
  await top('Companies').click()
  await page.locator('.labMetrics').waitFor()
  await page.goto(url + '/#desk')
  await page.locator('.deskTitle').waitFor()
  await button('More').click()
  await page.locator('.toolDirectory button').filter({ hasText: 'Company analysis' }).click()
  await page.locator('.flow').waitFor()
  await page.goto(url + '/#pricing')
  await page.locator('.matrix').waitFor()
  await top('Review').click()
  await page.locator('.briefRow').first().waitFor()
  await page.route('**/api/v1/briefing*', (r) =>
    r.fulfill({ json: { companies: [], health: null } }),
  )
  await page.reload()
  await page.getByText(/Waiting for validated quarterly/).waitFor()
  assert.equal(await page.locator('.marginBars').count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS · home, chart, company, filters, mobile, dark, tools, pricing, pending filings')
} finally {
  await browser?.close()
  await app?.close()
  rmSync(temp, { recursive: true, force: true })
}
