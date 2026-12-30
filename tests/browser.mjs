import { chromium } from 'playwright-core'
import { buildApp } from '../server/api.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const url = process.env.TEST_URL
const server = url ? null : await buildApp()
const origin = url || (await server.listen({ port: 0 }))
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  headless: true,
})
const p = await browser.newPage({
  viewport: { width: 1366, height: 850 },
  acceptDownloads: true,
  reducedMotion: 'reduce',
})
const errors = [],
  requests = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (c) => {
  if (c.type() === 'error') errors.push(c.text().slice(0, 200))
})
p.on('request', (req) => requests.push({ url: req.url(), body: req.postData() }))
p.on('response', (res) => {
  if (res.status() >= 400) errors.push(res.url() + ' ' + res.status())
})
p.setDefaultTimeout(5000)
const btn = (name) => p.getByRole('button', { name, exact: true })
const nav = async (i) => {
  if (!(await p.locator('.mainNav').count())) return p.locator('nav button').nth(i).click()
  if (i === 0) {
    await btn('More').click()
    await p.locator('.toolDirectory button').filter({ hasText: 'Company analysis' }).click()
  } else
    await p.evaluate((hash) => {
      location.hash = hash
    }, ['analysis', 'pricing', 'replay', 'research'][i])
}
const shown = async (loc, t) => {
  await loc.filter({ hasText: t }).waitFor()
  assert.match(await loc.innerText(), t)
}
const checkWidth = async (name) =>
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    name + ' overflows',
  )
async function download(locator) {
  const [dl] = await Promise.all([p.waitForEvent('download'), locator.click()])
  const content = await readFile(await dl.path(), 'utf8')
  await dl.delete()
  return content
}
try {
  await p.goto(origin + '/#analysis/APOLLOTYRE')
  await shown(p.locator('h1'), /Apollo Tyres/)
  assert.equal(await p.locator('.watchrow').count(), 12)
  await p.locator('select[aria-label="Comparison period"]').selectOption('q')
  await shown(p.locator('.kpis'), /QoQ/)
  await btn('Per ₹100').click()
  await shown(p.locator('.destination').first(), /53.23/)
  await p.getByText('Show prior').click()
  await shown(p.locator('.destination').first(), /55.28/)
  await p.getByText('Show current').click()
  await btn('Expand revenue flow').click()
  await p.locator('dialog').waitFor()
  await p.keyboard.press('Escape')
  await btn('Details').click()
  await shown(p.locator('dialog'), /June|Jun ’26/)
  await btn('Close').click()
  await p.locator('summary').click()
  await shown(p.locator('details'), /Per ₹100/)
  await p.locator('summary').click()
  await nav(1)
  await shown(p.locator('.estimates'), /4.25%/)
  await p.locator('.matrix button').first().click()
  await shown(p.locator('.estimates'), /No shock/)
  await btn('Reset').click()
  await p.getByRole('slider', { name: 'Delay before price change' }).press('End')
  await shown(p.locator('.estimates'), /Unavailable/)
  await btn('Reset').click()
  await p.keyboard.press('Control+k')
  await p.getByLabel('Search companies').fill('airlines')
  await p.getByLabel('Search companies').press('Enter')
  await shown(p.locator('h1'), /IndiGo/)
  await shown(p.locator('.estimates'), /negative/)
  await nav(0)
  await shown(p.locator('.lossFlow'), /Operating loss/)
  await btn('Use dark theme').click()
  assert.equal(await p.locator('html').getAttribute('data-mode'), 'dark')
  await btn('Use light theme').click()
  await btn('Add company').click()
  await p.getByLabel('Company name').fill('Private 923404')
  for (const [i, n] of [110, 105, 5, 120, 100, 90, 2, 50].entries())
    await p.locator('input[name="v' + i + '"]').fill(String(n))
  await btn('Analyze figures').click()
  await shown(p.getByRole('alert'), /Total expenses/)
  await p.locator('input[name="v3"]').fill('60')
  await btn('Analyze figures').click()
  await shown(p.locator('h1'), /Private 923404/)
  await shown(p.locator('.kpis'), /9.09%/)
  const csv = await download(btn('Export'))
  assert.match(csv, /Private 923404/)
  assert.ok(requests.every((r) => !JSON.stringify(r).includes('923404')))
  await p.reload()
  await shown(p.locator('h1'), /Apollo Tyres/)
  console.log(
    'Company comparison, charts, simulation, search, private entry and offline CSV passed',
  )
  await nav(2)
  await shown(p.locator('.list'), /CROX/)
  const before = await download(p.getByText('Export list'))
  assert.doesNotMatch(before, /actual_filing/)
  await btn('Reveal results').click()
  await shown(p.locator('.evaluation'), /1,174/)
  await btn('Recall').click()
  await btn('Set review budget to 5 percent').click()
  await shown(p.locator('.evaluation'), /323/)
  await p.getByLabel('Review budget', { exact: true }).selectOption('20')
  await shown(p.locator('.evaluation'), /1,174/)
  await btn('Inspect costs').first().click()
  await shown(p.locator('dialog'), /737 million/)
  await btn('Close').click()
  await p.getByLabel('Result filter').selectOption('miss')
  await shown(p.locator('.pager'), /175/)
  await btn('Next').click()
  await shown(p.locator('.pager'), /13–24/)
  await p.getByLabel('Ranking method').selectOption('2')
  await p.getByLabel('Result filter').selectOption('pairs')
  await p.getByLabel('Filter companies').fill('CROX')
  await shown(p.locator('.pager').filter({ hasText: '1–1 of 1' }), /1–1 of 1/)
  const after = await download(p.getByText('Export list'))
  assert.match(after, /0001334036-25-000101/)
  await p.getByLabel('Quarter ending').selectOption('2024-06-30')
  await btn('Reveal results').waitFor()
  assert.equal(await p.locator('.evaluation').count(), 0)
  console.log(
    'Historical reveal, cost details, classifier and budgets, CSV, filters and paging passed',
  )
  await nav(3)
  await shown(p.locator('.research'), /70.6%/)
  await p.setViewportSize({ width: 390, height: 844 })
  await checkWidth('Research')
  await nav(2)
  await btn('Reveal results').click()
  await p.locator('.plot').waitFor()
  await checkWidth('Replay')
  await nav(1)
  await p.locator('.matrix').waitFor()
  await checkWidth('Simulation')
  await nav(0)
  await p.locator('.flow').waitFor()
  for (const width of [320, 360, 390, 540, 768, 800, 900, 1051, 1110, 1280, 1400, 1920]) {
    await p.setViewportSize({ width, height: 860 })
    await checkWidth('Analysis ' + width)
  }
  assert.deepEqual(errors, [])
  console.log('Research, responsive shell, console and HTTP checks passed')
} finally {
  await browser.close()
  await server?.close()
}
