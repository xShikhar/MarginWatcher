import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
const base = process.env.TEST_URL || 'http://127.0.0.1:4173'
const br = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  headless: true,
})
const p = await br.newPage({
  viewport: { width: 1440, height: 980 },
  reducedMotion: 'reduce',
  acceptDownloads: true,
})
const errors = [],
  requests = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
})
p.on('request', (r) => requests.push(r.url() + ' ' + r.postData()))
p.setDefaultTimeout(10000)
const btn = (name) => p.getByRole('button', { name, exact: true })
const link = (name) => p.locator('.deskTabs').getByText(name, { exact: true })
const card = (s) => p.locator('.scanStock').filter({ hasText: s }).first()
const snap = async (name) => {
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: 'preview/desk-' + name + '.png', animations: 'disabled' })
}
const width = async (w) => {
  await p.setViewportSize({ width: w, height: w < 650 ? 844 : 980 })
  const diff = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert.ok(diff < 2, p.url() + ' at ' + w + ' overflows by ' + diff)
}
try {
  await mkdir('preview', { recursive: true })
  await p.goto(base)
  await p.locator('.mainNav a[href="#desk"]').click()
  await card('APOLLOTYRE').waitFor()
  await p.locator('.pressureBox').waitFor()
  await p.locator('.wireMini .wireItem').first().waitFor()
  console.log(await p.locator('.deskMetrics').innerText())
  await snap('home')
  await btn('Ask AI').click()
  await btn('Which stocks traded heavily but closed flat?').click()
  await p.locator('.answerRow').first().waitFor()
  await snap('brief')
  assert.match(await p.locator('.answer').innerText(), /below 1%/)
  await p.locator('.answerRow button').first().click()
  await p.locator('.priceChart').waitFor()
  await btn('Close').click()
  await p.waitForURL('**/#desk')
  await p.locator('dialog[open]').waitFor({ state: 'detached' })
  await p.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  )
  await p.keyboard.press('Control+k')
  await p.getByLabel('Search companies').fill('ADANIGREEN')
  await p.locator('.matches button').filter({ hasText: 'ADANIGREEN' }).first().click()
  await p.locator('.priceChart').waitFor()
  await btn('Close').click()
  await p.waitForURL('**/#desk')
  for (const w of [320, 360, 390, 540, 780, 990, 1051, 1280, 1440]) {
    await width(w)
    if (w === 390) await snap('mobile')
  }
  await btn('Use dark theme').click()
  await snap('dark')
  await btn('Use light theme').click()
  await card('APOLLOTYRE').click()
  await p.locator('.priceChart').waitFor()
  await snap('analysis')
  await p.getByLabel('Inspect closing session').press('Home')
  await p.getByLabel('Tracked cost increase').press('End')
  assert.match(await p.locator('.riskBox').first().innerText(), /30%/)
  await btn('Add holding').click()
  await p.getByLabel('Shares', { exact: true }).fill('1753')
  await p.getByLabel('Average cost in ₹').fill('382.7243')
  await btn('Save on this device').click()
  await p.locator('dialog .positionNote').waitFor()
  await width(390)
  await btn('Close').click()
  await link('Holdings').click()
  await p.locator('.bookStats').waitFor()
  await p.reload()
  await p.locator('.bookStats').waitFor()
  await width(360)
  await width(1440)
  const [dl] = await Promise.all([p.waitForEvent('download'), btn('Export holdings').click()])
  const csv = await readFile(await dl.path(), 'utf8')
  assert.match(csv, /382.7243/)
  assert.ok(requests.every((x) => !x.includes('382.7243')))
  await dl.delete()
  await link('Market').click()
  await btn('High volume').click()
  await p.locator('.spiking').first().waitFor()
  await btn('Margin squeeze').click()
  await p.locator('.scanStock').first().waitFor()
  await btn('All stocks').click()
  await p.getByLabel('Search all BSE stocks').fill('544987')
  await card('TEMBO').waitFor()
  await btn('Follow TEMBO').click()
  await btn('Watchlist').click()
  await card('TEMBO').waitFor()
  await card('TEMBO').click()
  await p.locator('.priceChart').waitFor()
  await p.locator('.riskBox').first().waitFor()
  await btn('Close').click()
  await link('Disclosures').click()
  await p.locator('.wireFull .wireItem').first().waitFor()
  await btn('Mark current feed as seen').click()
  await btn('New only').click()
  await p.locator('.deskEmpty').waitFor()
  await p.reload()
  await btn('New only').waitFor()
  await width(390)
  await width(1440)
  await p.getByLabel('Search disclosures').fill('Which companies changed senior management?')
  await btn('AI search').click()
  await p.locator('.wireHint').filter({ hasText: 'MiniLM' }).waitFor({ timeout: 50000 })
  await p.locator('.wireFull .wireItem').first().waitFor()
  console.log((await p.locator('.wireFull').innerText()).slice(0, 230))
  await snap('wire')
  await link('Results').click()
  await p.locator('.feedcard').first().waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Market data, private holdings, CSV, chart, stress test, watchlist, AI wire and responsive layouts passed',
  )
} catch (e) {
  console.log(errors, (await p.locator('body').innerText()).slice(0, 445))
  await snap('error')
  throw e
} finally {
  await br.close()
}
