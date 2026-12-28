// Use only with a local instance with a populated earnings archive. Saves local checks in preview/.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const url = process.env.TEST_URL || 'http://127.0.0.1:4173'
if (new URL(url).hostname !== '127.0.0.1') throw Error('Local archive required')
const prefix = process.env.AUDIT_LABEL || 'audit'
if (!/^[a-zA-Z0-9_-]+$/.test(prefix)) throw Error('Use a simple label for audit files')
const routes = {
  home: 'a.marginExample',
  history: '.labMetrics',
  'history/review': '.labMetrics',
  'history/watch': '.labMetrics',
  'history/monitor': '.mwItem',
  'history/signals': '.coverageCounts',
  'history/test': '.labTest',
  'history/validation': '.mwEvidence',
  desk: '.scanRow',
  wire: '.wireFull',
  results: '.feedcard, .feed .empty',
  book: '.holdings',
  alerts: '.labSettings',
  analysis: '.flow',
  pricing: '.matrix',
  replay: '.replayTable',
  research: '.research',
}
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
const report = []
mkdirSync('preview', { recursive: true })
const issues = []
try {
  const page = await browser.newPage({
    bypassCSP: true,
    viewport: { width: 1440, height: 970 },
    reducedMotion: 'reduce',
  })
  page.on('pageerror', (e) => issues.push(e.message))
  page.setDefaultTimeout(16000)
  await page.goto(url + '/#home')
  await page.locator('a.marginExample').waitFor()
  const company = (await page.locator('a.marginExample').getAttribute('href')).slice(1)
  routes[company] = '.labChart'
  await page.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') })
  for (const mode of ['light', 'dark']) {
    const width = (mode === 'light') !== (process.env.INVERT_WIDTH === '1') ? 1440 : 390
    await page.setViewportSize({ width, height: width === 390 ? 844 : 970 })
    if (mode === 'dark') await page.getByRole('button', { name: 'Use dark theme' }).click()
    async function audit(name) {
      await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      })
      const errors = await page.evaluate(async () => {
        const results = await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          resultTypes: ['violations'],
        })
        return {
          width: document.documentElement.scrollWidth,
          checks: results.passes.length,
          violations: results.violations.map(({ id, nodes }) => ({
            id,
            count: nodes.length,
            examples: nodes
              .slice(0, 7)
              .map((n) => [n.target.join(' '), n.failureSummary?.slice(0, 245)]),
          })),
        }
      })
      const row = { mode, name, width, ...errors, overflow: errors.width - width }
      report.push(row)
      if (row.violations.length || row.overflow > 1)
        console.log(
          mode,
          name,
          row.violations.map((v) => v.id + '(' + v.count + ')').join(', '),
          row.overflow,
        )
      writeFileSync('preview/' + prefix + '.json', JSON.stringify(report, null, 2))
      await page.screenshot({
        path: 'preview/' + prefix + '-' + mode + '-' + name.replaceAll('/', '-') + '.png',
        animations: 'disabled',
      })
    }
    for (const [route, selector] of Object.entries(routes)) {
      await page.goto(url + '/#' + route)
      await page.locator(selector).first().waitFor()
      await page.evaluate(() => window.scrollTo(0, 0))
      await audit(route)
    }
    await page.goto(url + '/#home')
    await page.locator('a.marginExample').waitFor()
    for (const [name, button] of Object.entries({
      tools: 'Tools',
      help: 'Help',
      guide: 'How it works',
      search: 'Find company',
    })) {
      await page.getByRole('button', { name: button, exact: true }).click()
      await page.locator('dialog[open]').first().waitFor()
      await audit(name)
      await page.keyboard.press('Escape')
      await page.locator('dialog[open]').waitFor({ state: 'detached' })
    }
  }
  const total = report.reduce((a, r) => a + r.violations.reduce((s, v) => s + v.count, 0), 0)
  console.log(report.length, 'views', total, 'violations', issues)
  if (total || issues.length || report.some((r) => r.overflow > 1)) process.exitCode = 1
} finally {
  await browser.close()
}
