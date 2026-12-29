// Deterministic revision checks with a real local archive. Only this isolated
// browser tab receives simulated stream notifications. No filings are written.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const url = process.env.TEST_URL || 'http://127.0.0.1:4173'
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(12000)
  const api = async (path) => (await page.request.get(url + '/api/v1/' + path)).json()
  const [snapshot, status] = await Promise.all([api('briefing'), api('live')])
  assert.ok(snapshot.at && snapshot.lead, 'Run with a populated local earnings archive')
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    window.EventSource = class {
      constructor() {
        window.events = this
      }
      close() {}
    }
  })
  let count = 0
  let release
  const pending = new Promise((ok) => {
    release = ok
  })
  await page.route('**/api/v1/briefing*', async (route) => {
    count++
    if (count === 1) await pending
    await route.fulfill({
      json: {
        ...snapshot,
        at: snapshot.at + count - 1,
        health: count === 2 ? 'Test interruption' : null,
      },
    })
  })
  const notify = async (offset) => {
    await page.evaluate((data) => window.events.onmessage({ data: JSON.stringify(data) }), {
      ...status,
      at: new Date(Date.now() + offset).toISOString(),
      history: { ...status.history, at: snapshot.at + offset },
    })
  }
  await page.goto(url)
  await page.waitForFunction(() => window.events?.onmessage !== undefined)
  await notify(0)
  release()
  const lead = page.locator('a.marginExample')
  await lead.waitFor()
  await lead.click()
  await page.locator('.chartScrub').waitFor()
  await page.goBack()
  await lead.waitFor()
  await notify(0)
  await page.getByRole('button', { name: 'Find company' }).click()
  await page.getByLabel('Search companies').fill(snapshot.lead.code)
  await page
    .locator('dialog')
    .getByText(/Earnings/i)
    .first()
    .waitFor()
  await page.keyboard.press('Escape')
  assert.equal(count, 1, 'Duplicate cold load, search or history request')
  await notify(1)
  await page.locator('.briefWarning').waitFor()
  assert.equal(count, 2)
  await lead.click()
  await page.locator('.chartScrub').waitFor()
  await notify(2)
  await page.locator('.mainNav a[href="#home"]').click()
  await lead.waitFor()
  await page.locator('.briefWarning').waitFor({ state: 'detached' })
  await page.waitForTimeout(200)
  assert.equal(count, 3, 'Refresh once when returning to an updated archive')
  assert.deepEqual(errors, [])
  console.log('PASS · in-flight event, unchanged archive, Back, search, live and offscreen updates')
} finally {
  await browser.close()
}
