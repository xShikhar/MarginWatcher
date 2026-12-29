import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { buildApp } from '../server/api.mjs'

// No exchange archive or network credentials required. Exercise the shipped
// bundle against a disposable, authenticated workspace on loopback only.
const password = randomBytes(24).toString('hex')
const app = await buildApp({
  live: false,
  auth: { users: { analyst: password }, required: true, secure: false },
})
let browser
try {
  const url = await app.listen({ host: '127.0.0.1', port: 0 })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  context.setDefaultTimeout(12000)
  const errors = []
  const open = async () => {
    const tab = await context.newPage()
    tab.on('pageerror', (e) => errors.push(e.message))
    await tab.goto(url)
    return tab
  }
  const home = await open()
  const enter = async (page) => {
    await page.getByLabel('Username').fill('analyst')
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  const help = (page) => page.getByRole('button', { name: 'Help', exact: true })
  const login = (page) => page.getByRole('button', { name: 'Sign in', exact: true })
  await enter(home)
  await help(home).waitFor()
  const second = await open()
  await help(second).waitFor()
  await home.bringToFront()
  await help(home).click()
  await home.getByRole('button', { name: 'Sign out', exact: true }).click()
  await Promise.all([login(home).waitFor(), login(second).waitFor()])
  assert.equal(await help(second).count(), 0)
  assert.equal((await context.request.get(url + '/api/v1/overview')).status(), 401)
  await enter(second)
  await help(second).waitFor()
  await help(home).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'PASS · sign-in, two tabs, logout without live services, session revocation and re-entry',
  )
} finally {
  await browser?.close()
  await app.close()
}
