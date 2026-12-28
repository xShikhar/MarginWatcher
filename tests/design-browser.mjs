import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const url = process.env.TEST_URL || 'http://127.0.0.1:4173'
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
const failures = []
try {
  mkdirSync('preview', { recursive: true })
  const page = await browser.newPage({
    viewport: { width: 1440, height: 970 },
    reducedMotion: 'no-preference',
  })
  page.setDefaultTimeout(14000)
  page.on('pageerror', (e) => failures.push(e.message))
  const shot = (name) =>
    page.screenshot({ path: 'preview/edition-' + name + '.png', animations: 'disabled' })
  const go = async (route, sel) => {
    await page.goto(url + '/#' + route)
    await page.locator(sel).first().waitFor()
    await page.evaluate(() => document.fonts.ready)
  }
  await go('home', 'a.marginExample')
  const link = page.locator('a.marginExample')
  const focused = await link.getAttribute('href')
  await link.focus()
  await page.keyboard.press('ArrowLeft')
  assert.equal(
    await page.locator('.readingNow').innerText(),
    await page.locator('.reading').nth(3).innerText(),
  )
  await page.keyboard.press('End')
  if (await page.getByText('All ranks', { exact: true }).count()) {
    await page.getByText('All ranks', { exact: true }).click()
    assert.equal(
      await page.locator('.briefCols[href]').first().getAttribute('href'),
      await link.getAttribute('href'),
    )
    await page.getByRole('button', { name: '₹500 cr+', exact: true }).click()
    assert.equal(await link.getAttribute('href'), focused)
  }
  await page.mouse.click(1, 145)
  const active = await page.evaluate(() =>
    document
      .getAnimations()
      .map((x) => x.animationName)
      .filter(Boolean),
  )
  console.log('Motion enabled', [...new Set(active)])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  await link.waitFor()
  assert.equal(
    await link.getAttribute('href'),
    focused,
    'A filter click must not save the former screen to browser history',
  )
  assert.equal(
    await page.evaluate(
      () => document.getAnimations().filter((a) => a.animationName?.startsWith('mw')).length,
    ),
    0,
  )
  const routes = {
    home: 'a.marginExample',
    history: '.labMetrics',
    'history/review': '.labMetrics',
    'history/monitor': '.mwMonitor',
    'history/signals': '.coverageCounts',
    'history/test': '.labTest',
    'history/validation': '.mwEvidence',
    desk: '.deskMetrics',
    wire: '.wirePage',
    results: '.feedside',
    book: '.holdings',
    alerts: '.labSettings',
    analysis: '.flow',
    pricing: '.matrix',
    replay: '.replayTable',
    research: '.research',
  }
  for (const [route, selector] of Object.entries(routes)) {
    console.log('Inspect', route)
    await go(route, selector)
    for (const width of [1440, 960, 390, 320]) {
      await page.setViewportSize({ width, height: width > 600 ? 970 : 844 })
      const layout = await page.evaluate(() => {
        const nav = document.querySelector('.mainNav').getBoundingClientRect()
        const brand = document.querySelector('.brand').getBoundingClientRect()
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          navTop: nav.top,
          navRight: nav.right,
          brand: brand.bottom,
        }
      })
      if (
        layout.overflow > 1 ||
        layout.navRight > width + 1 ||
        (width < 600 && layout.navTop < layout.brand)
      )
        failures.push([route, width, layout])
      if (width === 1440 || width === 390) await shot(route.replace('/', '-') + '-' + width)
    }
  }
  assert.deepEqual(failures, [])
  console.log(
    'PASS',
    Object.keys(routes).length * 4,
    'route/width checks, filters, quarter selection, motion preference',
  )
} finally {
  await browser.close()
}
