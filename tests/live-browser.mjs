import { chromium } from 'playwright-core'
import { mkdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const origin = process.env.TEST_URL || 'http://127.0.0.1:4173'
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  headless: true,
})
const p = await browser.newPage({
  viewport: { width: 1440, height: 960 },
  reducedMotion: 'reduce',
  acceptDownloads: true,
})
const issues = []
p.on('pageerror', (e) => issues.push(e.message))
p.on('response', (res) => {
  if (res.status() >= 400) issues.push(res.status() + ' ' + res.url())
})
p.setDefaultTimeout(11000)
const btn = (name) => p.getByRole('button', { name, exact: true })
const card = (name) => p.locator('.feedcard').filter({ hasText: name }).first()
const text = async (sel, re) => p.locator(sel).filter({ hasText: re }).first().waitFor()
const width = async (size) => {
  await p.setViewportSize({ width: size, height: size < 600 ? 844 : 960 })
  const diff = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert.ok(diff <= 1, 'Page overflow by ' + diff + ' at ' + size + ' on ' + p.url())
}
const shot = async (name) => {
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: 'preview/' + name + '.png', animations: 'disabled' })
}
try {
  await mkdir('preview', { recursive: true })
  await p.goto(origin + '/#results')
  await text('.sourceRow', /MiniLM ready/)
  // New announcements move the reference reports off page one.
  const search = p.getByLabel('Search filings')
  await p.locator('.feedcard').first().waitFor()
  await shot('live')
  for (const w of [320, 360, 390, 520, 768, 980, 1051, 1190, 1366, 1440]) {
    await width(w)
    if (w === 390) await shot('live-mobile')
  }
  await btn('Review').click()
  await search.fill('544498')
  await card('Oval').waitFor()
  await btn('Financials').click()
  await search.fill('544987')
  await text('.reportfact', /170\.76/)
  await card('Tembo').click()
  await text('dialog', /RevenueFromOperations/)
  const [dl] = await Promise.all([p.waitForEvent('download'), btn('CSV').click()])
  const data = await readFile(await dl.path(), 'utf8')
  await dl.delete()
  assert.match(data, /170.7615/)
  assert.match(data, /Standalone/i)
  await btn('Follow').click()
  await btn('Following').waitFor()
  await btn('Analyze company').click()
  await text('h1', /Tembo/)
  await text('.kpis', /14.93/)
  assert.doesNotMatch(await p.locator('body').innerText(), /undefined|NaN|Infinity/)
  await shot('live-quarter')
  await width(390)
  await p.reload()
  await text('h1', /Tembo/)
  await text('.watchrow', /Tembo/)
  await width(1440)
  await btn('Tools').click()
  await p.locator('.toolDirectory button').filter({ hasText: 'Pricing simulator' }).click()
  await p.locator('.matrix').waitFor()
  assert.doesNotMatch(await p.locator('body').innerText(), /undefined|NaN|Infinity/)
  await p.goto(origin + '/#results')
  await btn('Ask AI').click()
  await btn('Which firms grew revenue but lost margin?').click()
  await text('.answer', /comparable watchlist/)
  console.log(await p.locator('.answer b').first().innerText())
  await p.getByLabel('Analyst scope').selectOption('APOLLOTYRE')
  await btn('What did management say about raw material inflation?').click()
  await p.locator('.answer').waitFor({ timeout: 45000 })
  console.log((await p.locator('.answer').innerText()).slice(0, 380))
  if (process.env.REQUIRE_TRANSCRIPT === '1')
    await p.locator('.answer a[href*="#page="]').first().waitFor()
  await shot('live-ai')
  await width(390)
  await btn('Close').click()
  await width(1440)
  await p.goto(origin + '/#analysis/APOLLOTYRE')
  await text('h1', /Apollo/)
  await p.locator('.flow').waitFor()
  await shot('live-home')
  await btn('Use dark theme').click()
  await p.goto(origin + '/#results')
  await search.fill('544987')
  await card('Tembo').waitFor()
  await shot('live-dark')
  assert.deepEqual(issues, [])
  console.log(
    'Results inbox, mobile layouts, follow, XBRL export, single-period scenario, retrieval and deep links passed',
  )
} catch (err) {
  await shot('live-error')
  console.error(issues, (await p.locator('body').innerText()).slice(0, 450))
  throw err
} finally {
  await browser.close()
}
