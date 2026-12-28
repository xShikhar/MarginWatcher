import { chromium } from 'playwright-core'
import { buildApp } from '../server/api.mjs'
import { mkdirSync } from 'node:fs'
const server = await buildApp()
const address = await server.listen({ port: 0 })
mkdirSync('preview', { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  headless: true,
})
const p = await browser.newPage()
p.on('pageerror', (e) => console.error('ERROR', e.message))
p.on('console', (c) => {
  if (c.type() === 'error') console.error(c.text().slice(0, 120))
})
async function shot(name, width, height, fullPage = false) {
  await p.setViewportSize({ width, height })
  await p.waitForTimeout(650)
  await p.screenshot({ path: 'preview/' + name + '.png', fullPage, animations: 'disabled' })
}
try {
  await p.goto(address)
  await p.waitForSelector('.flow', { timeout: 5000 })
  await p.evaluate(() => document.fonts.ready)
  await shot('analysis', 1440, 960)
  await shot('mobile', 390, 844, true)
  await shot('laptop', 1280, 800)
  await p.locator('.watchrow').filter({ hasText: 'INDIGO' }).click()
  await shot('loss', 1280, 850)
  await p.getByLabel('Use dark theme').click()
  await shot('dark', 1366, 880)
  await p.getByLabel('Use light theme').click()
  await p.locator('nav button').nth(1).click()
  await shot('pricing', 1280, 860)
  await p.locator('nav button').nth(2).click()
  await p.getByText('Reveal results').click()
  await shot('replay', 1280, 940)
} finally {
  await browser.close()
  await server.close()
}
