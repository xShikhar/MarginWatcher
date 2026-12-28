import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { DatabaseSync, backup } from 'node:sqlite'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildApp } from '../server/api.mjs'
const temp = mkdtempSync(join(tmpdir(), 'mw-signals-test-'))
let browser, app
try {
  let root = process.env.TEST_URL
  if (!root) {
    for (const [dest, src] of [
      ['nse', 'research-v43-train'],
      ['signals43', 'signals43'],
    ]) {
      const db = new DatabaseSync('var/' + src + '.sqlite', { readOnly: true })
      await backup(db, join(temp, dest + '.sqlite'))
      db.close()
    }
    process.env.MW_NSE = 'off'
    app = await buildApp({ live: { dir: temp, start: false, signals: true, history: true } })
    root = await app.listen({ host: '127.0.0.1', port: 0 })
  }
  const get = async (p) => {
    const r = await fetch(root + '/api/v1/' + p)
    assert.equal(r.status, 200)
    return r
  }
  let d
  for (let i = 0; i < 40; i++) {
    d = await (await get('signals')).json()
    if (d.rows.length && d.review) break
    await new Promise((r) => setTimeout(r, 1000))
  }
  console.log('Forecasts', d.coverage, 'status', d.issues)
  assert.ok(d.rows.length > 40)
  assert.ok(d.review, 'Evidence processing failed to initialise')
  assert.equal(new Set(d.rows.map((x) => x.ranks.risk)).size, d.rows.length)
  assert.ok(
    d.rows.every(
      (r) =>
        r.factors.stamp <= r.cutoff &&
        r.captured >= r.cutoff &&
        r.since.every((x) => x.stamp > r.cutoff),
    ),
  )
  assert.ok((await (await get('signals.csv')).text()).includes('rank43'))
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({
    viewport: { width: 1420, height: 1050 },
    reducedMotion: 'reduce',
  })
  const issues = []
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) issues.push(r.status() + ' ' + r.url())
  })
  page.setDefaultTimeout(13000)
  const resize = async (width) => {
    await page.setViewportSize({ width, height: width < 600 ? 800 : 1050 })
    assert.ok(
      (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1,
      'Overflow at ' + width,
    )
  }
  mkdirSync('preview', { recursive: true })
  const snap = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: 'preview/v43-' + name + '.png', animations: 'disabled' })
  }
  await page.goto(root + '/#history/signals')
  await page.locator('.sigGrid').waitFor()
  if (d.review) {
    const panel = page.locator('.coverageBox')
    await panel.waitFor()
    const screen = page.getByLabel('Evidence filter')
    for (const [opt, key] of [
      ['mentioned', 'mentioned'],
      ['aiDirect', 'directHits'],
      ['aiSources', 'sourceHits'],
      ['costCompare', 'costComparison'],
      ['costWatch', 'watchCost'],
      ['costAndMargin', 'costAndMargin'],
      ['quantified', 'quantified'],
      ['quote', 'guidance'],
      ['peers', 'pressure'],
      ['commodity', 'commodity'],
      ['matchedFour', 'matchedFour'],
      ['developments', 'market'],
    ]) {
      await screen.selectOption(opt)
      assert.equal(await page.locator('.sigList button').count(), d.review.after[key], opt)
    }
    if (d.review.after.sourceHits) {
      await screen.selectOption('aiSources')
      const note = page.locator('.sourceNotes article').first()
      await note.waitFor()
      assert.match(await note.locator('a').first().getAttribute('href'), /#page=\d+$/)
      await note.evaluate((el) =>
        window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 235),
      )
      await snap('cost-sources')
      await resize(360)
      await resize(1420)
    }
    await panel.getByText('All four types', { exact: true }).click()
    assert.equal(await page.locator('.sigList button').count(), d.review.after.four)
    await panel.locator('summary').click()
    await panel.getByText('Review this group').click()
    assert.equal(await page.locator('.sigList button').count(), d.review.after.exactFour)
    if (d.review.after.exactFour) {
      const [exported] = await Promise.all([
        page.waitForEvent('download'),
        page.getByText('Evidence CSV', { exact: true }).click(),
      ])
      assert.match(exported.suggestedFilename(), /evidence-review/)
      await exported.delete()
    }
    await screen.selectOption('all')
    await panel.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 100))
    await snap('quality')
    await resize(350)
    await panel.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 70))
    await snap('quality-mobile')
    await resize(1420)
    await panel.getByText('At capture', { exact: true }).click()
    await screen.selectOption('allfour')
    assert.equal(await page.locator('.sigList button').count(), d.review.before.four)
    await screen.selectOption('all')
  }
  await page.getByText(/Prospective results ·/).click()
  assert.match(
    await page.locator('.sigSources').last().innerText(),
    /Only a matching original NSE filing/,
  )
  await page.getByText(/Prospective results ·/).click()
  const richest = [...d.rows].sort((a, b) => weight(b) - weight(a))[0]
  function weight(r) {
    const x = r.factors
    return (
      4 * !!x.commodity +
      4 * !!x.guidance +
      2 * !!x.pressure +
      Number(!!x.prices) +
      Number(!!r.since.length)
    )
  }
  console.log('Example', richest.ticker, richest.code)
  const search = page.getByLabel('Signal company search')
  await search.fill(richest.ticker)
  await page.locator('.sigList button').first().click()
  await page
    .locator('.sigDetail')
    .evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 130))
  await snap('signals')
  await page.locator('.sigWhy summary').click()
  assert.equal(await page.locator('.sigPart').count(), 5)
  await resize(350)
  await snap('mobile')
  await resize(980)
  await resize(1420)
  const cost = d.rows.find((r) => r.factors.commodity?.sign === 1)
  assert.ok(cost)
  await search.fill(cost.ticker)
  await page.locator('.sigList button').first().click()
  await page.getByText('Stress-test the input cost', { exact: true }).click()
  await page.getByLabel('Exposed share').press('ArrowRight')
  assert.match(await page.locator('.sigDetail').innerText(), /resulting margin/)
  await search.clear()
  const filter = page.getByLabel('Evidence filter')
  for (const opt of ['disagree', 'quote', 'new', 'top', 'allfour', 'all']) {
    await filter.selectOption(opt)
    if (opt === 'quote')
      assert.match(await page.locator('.sigDetail').innerText(), /review candidate/)
  }
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByText('Saved ranks', { exact: true }).click(),
  ])
  assert.equal(dl.suggestedFilename(), 'signals-43.csv')
  if (process.env.TEST_URL || d.validation) {
    await page.getByRole('button', { name: 'Unseen test', exact: true }).click()
    await page.locator('.sigCheck table').first().waitFor()
    if (d.study) {
      const trial = page.locator('.expenseStudy')
      assert.equal(await trial.locator('tbody tr').count(), 2)
      if (d.followup) {
        await trial.getByText('Extra calls · same firms').click()
        assert.match(await trial.innerText(), /Follow-up after seeing results/)
        const [quarters] = await Promise.all([
          page.waitForEvent('download'),
          trial.getByText('Quarterly CSV').click(),
        ])
        assert.match(quarters.suggestedFilename(), /additional-calls-quarterly/)
        await quarters.delete()
      }
      await trial.locator('summary').click()
      await trial.evaluate((el) =>
        window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 92),
      )
      await snap('cost-study')
      await resize(350)
      await resize(1420)
      if (d.followup) {
        await trial.getByText('Original test', { exact: true }).click()
        assert.match(await trial.innerText(), /original archive/)
      }
    }
    await page
      .locator('.sigCheck')
      .evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 120))
    await snap('evidence')
    const first = await page.locator('.sigCheck').innerText()
    await page.getByLabel('Signal test set').selectOption('dev')
    assert.notEqual(first, await page.locator('.sigCheck').innerText())
    await resize(340)
  }
  assert.deepEqual(issues, [])
  console.log(
    'PASS signal ledger, cutoffs, cases, filters, responsive widths, cost scenario and ranked CSV',
  )
} finally {
  await browser?.close()
  await app?.close()
  rmSync(temp, { recursive: true, force: true, maxRetries: 5 })
}
