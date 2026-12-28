import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
try {
  mkdirSync('preview', { recursive: true })
  const page = await browser.newPage({ offline: true, viewport: { width: 1366, height: 870 } })
  const failures = []
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) failures.push(r.url())
  })
  await page.goto(new URL('../docs/tour.html', import.meta.url).href)
  const click = (s) => page.locator(s).click()
  const text = (s) => page.locator(s).innerText()
  for (const width of [1366, 390, 320]) {
    await page.setViewportSize({ width, height: width === 1366 ? 870 : 844 })
    for (let step = 1; step <= 4; step++) {
      assert.equal(await text('#step'), step + ' of 4')
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      if (width === 1366 && [1, 4].includes(step))
        await page.screenshot({ path: 'preview/tour-' + step + '.png', animations: 'disabled' })
      if (step < 4) {
        await click('section:visible .zoom')
        await page.locator('dialog img').evaluate((i) => i.decode())
        await page.keyboard.press('Escape')
      }
      if (step === 2) {
        await page.locator('#margin').fill('27.72')
        assert.match(await text('#out'), /Meets/)
        await page.keyboard.press('ArrowRight')
        assert.match(await text('#out'), /27.73%.*Above/)
      }
      if (step === 4) {
        await click('[data-budget="30"]')
        assert.match(await text('#bars'), /117 \/ 187/)
        await click('[data-budget="20"]')
        assert.match(await text('#bars'), /83 \/ 124/)
      }
      await click('#next')
    }
  }
  assert.deepEqual(failures, [])
  console.log(
    'PASS · Offline walkthrough, no outbound requests, three widths, threshold boundary, budgets and image zoom',
  )
} finally {
  await browser.close()
}
