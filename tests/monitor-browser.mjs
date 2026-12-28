import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const root = process.env.TEST_URL || 'http://127.0.0.1:4173'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1400, height: 1030 }, reducedMotion: 'reduce' })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
})
page.setDefaultTimeout(16000)
const width = async (w) => {
  await page.setViewportSize({ width: w, height: w < 600 ? 843 : 1030 })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert.ok(overflow <= 1, 'horizontal overflow at ' + w + 'px: ' + overflow)
}
const shot = async (name) => {
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'preview/v4-' + name + '.png', animations: 'disabled' })
}
const click = (name) => page.getByRole('button', { name, exact: true }).click()
mkdirSync('preview', { recursive: true })
try {
  await page.goto(root + '/#history/monitor')
  await page.locator('.mwItem').first().waitFor()
  await shot('monitor')
  const first = page.locator('.mwItem .mwRef').first()
  const label = (await first.innerText()).trim()
  await page.getByLabel('Search monitored companies').fill(label)
  assert.ok((await page.locator('.mwItem').count()) >= 1)
  await page.getByLabel('Search monitored companies').clear()
  await page.getByLabel('Result status').selectOption('difference')
  await page.getByLabel('Review budget').selectOption('30')
  await page.getByLabel('Result status').selectOption('all')
  await width(360)
  await shot('monitor-mobile')
  await width(1400)
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByText('Frozen ranks', { exact: true }).click(),
  ])
  assert.match(dl.suggestedFilename(), /india-challenge/)
  await click('Model evidence')
  await page.locator('.mwEvidence .mwTiles').waitFor()
  await page.locator('.mwCases tbody tr').first().waitFor()
  const decisions=page.getByLabel('Historical decisions',{exact:true})
  await decisions.selectOption('missed')
  assert.match(await page.locator('.mwCases tbody').innerText(), /Triggered/)
  await decisions.selectOption('false')
  assert.match(await page.locator('.mwCases tbody').innerText(), /Above/)
  await decisions.selectOption('disagree')
  await page.locator('.mwCases').scrollIntoViewIfNeeded()
  await shot('cases')
  await page.locator('.mwEvidence').evaluate((el) => el.scrollIntoView())
  await shot('validation')
  const transfer = await page.locator('.mwTiles').innerText()
  await page.getByLabel('Validation sample').selectOption('development')
  assert.notEqual(await page.locator('.mwTiles').innerText(), transfer)
  await page.getByLabel('Validation sample').selectOption('transfer')
  await width(350)
  await shot('valid-mobile')
  await width(1400)
  await click('Backtest')
  await page.getByLabel('Backtest ranking').selectOption('challenge')
  assert.match(await page.locator('.labBars').innerText(), /Seasonal/)
  await click('Review queue')
  await page.getByLabel('Shortlist method').selectOption('challenge')
  await page.locator('.labFirm').first().click()
  const slider = page.getByLabel('Sales assumption')
  await slider.waitFor()
  const before = await page.locator('.mwPair').innerText()
  await slider.press('ArrowRight')
  assert.notEqual(await page.locator('.mwPair').innerText(), before)
  await click('Reset')
  assert.equal(await page.locator('.mwPair').innerText(), before)
  await page.locator('.mwPlan').scrollIntoViewIfNeeded()
  await page.locator('.mwPlan summary').click()
  await page.locator('.mwBridge').waitFor()
  await shot('bridge')
  await width(340)
  await width(810)
  await width(1260)
  assert.deepEqual(errors, [])
  console.log(
    'PASS monitor, download, both samples, experimental ranking, slider, cost bridge, mobile and desktop',
  )
} finally {
  await browser.close()
}
