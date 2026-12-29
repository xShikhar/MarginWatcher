// Run against a populated local service. Assert work counts, report timings separately
// because CPU load and display refresh rates vary between machines.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const url = process.env.TEST_URL || 'http://127.0.0.1:4173'
const measureOnly = process.env.PROFILE_ONLY === '1'
const cpu = Number(process.env.CPU_RATE || 1)
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
try {
  const page = await browser.newPage({
    viewport: { width: 1536, height: 850 },
    deviceScaleFactor: 1.5,
  })
  page.setDefaultTimeout(18000)
  const cdp = await page.context().newCDPSession(page)
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
  const errors = [],
    calls = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname
    if (path.startsWith('/api/')) calls.push(path)
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname)
  })
  await page.addInitScript(() => {
    const frames = [],
      tasks = []
    let prev
    function tick(t) {
      if (prev) frames.push([t, Math.round(t - prev)])
      prev = t
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => tasks.push([e.startTime, Math.round(e.duration)])),
    ).observe({ type: 'longtask', buffered: true })
    window.sampleHome = (t) => {
      const times = frames.filter((x) => x[0] >= t).map((x) => x[1])
      const responses = performance
        .getEntriesByType('resource')
        .filter((r) => r.startTime >= t && r.name.includes('/api/'))
      return {
        worstFrameMs: Math.max(0, ...times),
        framesOver50ms: times.filter((ms) => ms > 50).length,
        longTasks: tasks.filter((x) => x[0] >= t).map((x) => x[1]),
        heapMB: Math.round(performance.memory.usedJSHeapSize / 1e6),
        canvasCount: document.querySelectorAll('.ribbon canvas').length,
        apiKB: Math.round(responses.reduce((s, r) => s + r.decodedBodySize, 0) / 1000),
      }
    }
  })
  const now = () => page.evaluate(() => performance.now())
  const link = page.locator('a.marginExample')
  async function check(stage, start) {
    await link.waitFor()
    const readyMs = Math.round((await now()) - start)
    await page.waitForTimeout(3250)
    const metrics = await page.evaluate((t) => window.sampleHome(t), start)
    console.log(JSON.stringify({ stage, cpu, readyMs, ...metrics }))
    if (!measureOnly) assert.equal(metrics.canvasCount, 0)
  }
  await page.goto(url)
  await check('open', 0)
  for (let i = 1; i <= 2; i++) {
    await link.click()
    await page.locator('.chartScrub').waitFor()
    await page.waitForTimeout(350)
    const t = await now()
    await page.locator('.mainNav a[href="#home"]').click()
    await check('return ' + i, t)
  }
  const count = (endpoint) => calls.filter((x) => x === '/api/v1/' + endpoint).length
  console.log('Rankings requests', count('briefing'), 'market reports requests', count('india'))
  if (!measureOnly) {
    assert.equal(count('india'), 0)
    assert.equal(count('market'), 0)
    assert.equal(count('live/events'), 1)
    assert.ok(count('briefing') >= 1)
    // Route changes alone cannot invalidate a snapshot. A live collection can.
    await page.getByRole('link', { name: 'Market', exact: true }).first().click()
    await page.locator('.scanRow').first().waitFor()
    await page.waitForFunction(() =>
      performance.getEntriesByType('resource').some((r) => r.name.endsWith('/api/v1/india')),
    )
    assert.ok(count('india') >= 1)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
