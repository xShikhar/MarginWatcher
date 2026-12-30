import { chromium } from 'playwright-core'
import { DatabaseSync, backup } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { buildApp } from '../server/api.mjs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const dir = mkdtempSync(join(tmpdir(), 'marginwatch-lab-test-'))
const secret = randomBytes(20).toString('hex')
const publicUrl = process.env.TEST_URL
process.env.MW_NSE = 'off'
let app, browser
try {
  if (!publicUrl) {
    for (const [file, src] of [
      ['nse', process.env.TEST_ARCHIVE || 'var/nse-stage/nse.sqlite'],
      ['desk', 'var/desk-v3.sqlite'],
    ]) {
      const db = new DatabaseSync(src, { readOnly: true })
      await backup(db, join(dir, file + '.sqlite'))
      db.close()
    }
    app = await buildApp({
      live: { dir, start: false, history: true },
      auth: { users: { tester: secret }, required: true, secure: false },
    })
  }
  const base = publicUrl || (await app.listen({ host: '127.0.0.1', port: 0 }))
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({
    viewport: { width: 1380, height: 946 },
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  const issues = []
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) issues.push(r.status() + ' ' + r.url())
  })
  page.setDefaultTimeout(12500)
  mkdirSync('preview', { recursive: true })
  const snap = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: 'preview/v4-' + name + '.png', animations: 'disabled' })
  }
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const width = async (w) => {
    await page.setViewportSize({ width: w, height: w < 600 ? 812 : 946 })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.ok(overflow <= 1, 'Overflow ' + overflow + ' at ' + w + ' on ' + page.url())
  }
  await page.goto(base + '/#history')
  if (!publicUrl) {
    await page.getByLabel('Username').fill('tester')
    await page.getByLabel('Password').fill(secret)
    await btn('Sign in').click()
  }
  await page.locator('.labFirm').first().waitFor()
  console.log('Lab', await page.locator('.labMetrics').innerText())
  await snap('lab')
  await btn('More').click()
  await page.locator('.toolDirectory a[href="#history/test"]').click()
  await page.locator('.labBars').waitFor()
  assert.equal(await page.locator('.labBars>div').count(), 4)
  const budget = page.getByLabel('Review budget')
  const initial = await page.locator('.labMetrics strong').last().innerText()
  await budget.selectOption('10')
  const smaller = await page.locator('.labMetrics strong').last().innerText()
  assert.ok(Number(smaller) < Number(initial))
  await page.getByLabel('Test period').selectOption('recent')
  assert.equal(await page.locator('.labTest .labOverflow').last().locator('tbody tr').count(), 4)
  await page.getByLabel('Benchmark').selectOption('legacy')
  assert.match(await page.locator('.labBody .auditDelta').innerText(), /original logistic/)
  const locked = page.getByText('Recorded forecasts', { exact: true })
  if (await locked.count()) {
    const [saved] = await Promise.all([page.waitForEvent('download'), locked.click()])
    assert.equal(saved.suggestedFilename(), 'india-forward.csv')
  }
  await page.getByLabel('Benchmark').selectOption('flat')
  await page.getByLabel('Test period').selectOption('all')
  await page.waitForTimeout(600)
  await snap('budget')
  await budget.selectOption('20')
  await page.waitForTimeout(600)
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByText('All predictions', { exact: true }).click(),
  ])
  assert.match(dl.suggestedFilename(), /walk-forward/)
  await snap('performance')
  for (const w of [880, 390, 340, 1380]) await width(w)
  await btn('Review queue').click()
  const choice = page.getByLabel('Shortlist method')
  await choice.selectOption('flat')
  await page.locator('.labFirm').first().waitFor()
  await choice.selectOption('all')
  await width(360)
  await choice.selectOption('model')
  await width(1380)
  const first = page.locator('.labFirm').first()
  const symbol = await first.locator('b').first().innerText()
  await page.getByLabel('Filter earnings').fill(symbol)
  await first.click()
  await page.locator('.labChart').waitFor()
  await page.waitForTimeout(850)
  await snap('detail')
  await btn('Ask about this company').click()
  await btn('Explain the margin risk').click()
  await page.locator('.answerRow').first().waitFor()
  assert.match(await page.locator('.answerRow').first().innerText(), /estimated risk/)
  await page.keyboard.press('Escape')
  await page.locator('.labTest tbody button').first().click()
  await page.getByText('Reported values', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await width(390)
  await snap('mobile')
  await btn('More').click()
  await page.locator('.toolDirectory a[href="#alerts"]').click()
  await page.getByText('Server monitoring', { exact: true }).waitFor()
  await width(1380)
  if (!publicUrl) {
    await btn('Save and scan').click()
    await btn('Update rules').waitFor()
    await page.reload()
    await btn('Update rules').waitFor()
    await snap('inbox')
    const peer = await context.newPage()
    peer.setDefaultTimeout(12000)
    await peer.goto(base + '/#alerts')
    await peer.getByRole('button', { name: 'Update rules', exact: true }).waitFor()
    await btn('Pause').click()
    await btn('Save and scan').waitFor()
    await peer.getByRole('button', { name: 'Save and scan', exact: true }).waitFor()
    await peer.close()
    await btn('Sign out').click()
    await btn('Sign in').waitFor()
  }
  assert.deepEqual(issues, [])
  console.log(
    'PASS · desktop, mobile, forecasts, export, statement inspection' +
      (publicUrl ? '' : ', account, rule persistence, sign-out'),
  )
} finally {
  await browser?.close()
  await app?.close()
  rmSync(dir, { recursive: true, force: true })
}
