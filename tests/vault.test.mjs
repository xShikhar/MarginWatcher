import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomBytes } from 'node:crypto'
import Fastify from 'fastify'
import { mountVault } from '../server/vault.mjs'
const code = '500011'
const sampleDay = '2025-04-01'
const desk = {
  status: () => ({ session: sampleDay }),
  snapshot: () => ({
    items: [{ code, symbol: 'SAMPLE', move: 4, value: 12500000, trades: 101, relative: 2.1 }],
  }),
}
const rule = { action: 'save', codes: [code], move: 3, volume: 2 }
const call = (app, method, path, owner, payload, action = 'inbox') =>
  app.inject({
    method,
    url: '/api/' + path,
    headers: { cookie: owner, 'x-mw-action': action },
    payload,
  })
test('Public deployment requires accounts even before data files exist', async () => {
  const app = Fastify()
  await assert.rejects(
    mountVault(app, ':memory:', { required: true, users: {} }),
    /requires MW_USERS_JSON/,
  )
  await app.close()
})
test('Private accounts isolate signals and sign-out revokes access', async () => {
  const app = Fastify()
  const users = { sam: randomBytes(20).toString('hex'), lee: randomBytes(20).toString('hex') }
  const vault = await mountVault(app, ':memory:', { users, required: true, quoteUser: 'sam' })
  vault.attach(desk, () => {})
  const login = async (name) => {
    const result = await call(
      app,
      'POST',
      'session',
      '',
      { name, password: users[name] },
      'session',
    )
    assert.equal(result.statusCode, 200)
    const cookie = result.headers['set-cookie']
    assert.match(cookie, /HttpOnly; SameSite=Strict; Secure/)
    return cookie.split(';')[0]
  }
  try {
    assert.equal((await call(app, 'GET', 'v1/inbox', '')).statusCode, 401)
    assert.equal(
      (await call(app, 'POST', 'session', '', { name: 'sam', password: 'bad' }, 'session'))
        .statusCode,
      401,
    )
    const sam = await login('sam'),
      lee = await login('lee')
    assert.equal(vault.allows('lee'), false)
    assert.equal((await call(app, 'POST', 'v1/inbox', sam, rule, '')).statusCode, 403)
    assert.equal(
      (await call(app, 'POST', 'v1/inbox', sam, { ...rule, codes: ['wrong'] })).statusCode,
      400,
    )
    assert.equal((await call(app, 'POST', 'v1/inbox', sam, rule)).json().unread, 2)
    const stamp = Date.now() + 50
    const p = { code, price: 104, at: stamp, move: 4 }
    vault.trades([p, p])
    const item = {
      code,
      id: 'same',
      name: 'SAMPLE',
      category: 'Earnings',
      description: 'New filing',
      published: new Date(stamp).toISOString(),
    }
    vault.bulletins([item, item])
    vault.result(
      { code, ticker: 'SAMPLE', margin: 15, basis: 'consolidated', end: sampleDay },
      'abc',
    )
    assert.deepEqual(vault.watch(), [code])
    const inbox = (await call(app, 'GET', 'v1/inbox', sam)).json()
    assert.equal(inbox.unread, 5)
    const signal = {
      code,
      ticker: 'SAMPLE',
      cutoff: stamp - 10000,
      since: [
        { kind: 'capacity', stamp, link: 'filing', body: 'New capacity' },
        { kind: 'legal', stamp: 1, body: 'Before monitoring' },
      ],
      currentProxy: { name: 'Brent', month: '2026-11', stamp, move: 11 },
    }
    vault.signalUpdates([signal, signal])
    const fresh = (await call(app, 'GET', 'v1/inbox', sam)).json()
    assert.equal(fresh.unread, 7)
    assert.equal((await call(app, 'GET', 'v1/inbox', lee)).json().items.length, 0)
    assert.equal(
      (
        await call(app, 'POST', 'v1/inbox', sam, { action: 'read', through: fresh.items[0].seq })
      ).json().unread,
      0,
    )
    const otherVersion = vault.version('lee')
    const beforeRead = vault.version('sam')
    await call(app, 'POST', 'v1/inbox', sam, { action: 'read', through: fresh.items[0].seq })
    const afterRead = vault.version('sam')
    assert.ok(afterRead > beforeRead)
    await call(app, 'POST', 'v1/inbox', sam, { action: 'pause' })
    assert.ok(vault.version('sam') > afterRead)
    assert.equal(vault.version('lee'), otherVersion)
    await call(app, 'DELETE', 'session', sam, {}, 'session')
    assert.equal((await call(app, 'GET', 'v1/inbox', sam)).statusCode, 401)
  } finally {
    await app.close()
  }
})
test('Alert rules, deduplicated closes and read state survive a full server restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mw-private-test-'))
  try {
    for (let i = 0; i < 2; i++) {
      const app = Fastify()
      try {
        const vault = await mountVault(app, dir, { users: {}, required: false })
        vault.attach(desk, () => {})
        if (!i) {
          const data = (await call(app, 'POST', 'v1/inbox', '', rule)).json()
          await call(app, 'POST', 'v1/inbox', '', { action: 'read', through: data.items[0].seq })
        } else {
          const data = (await call(app, 'GET', 'v1/inbox', '')).json()
          assert.equal(data.unread, 0)
          assert.equal(data.items.length, 2)
          assert.deepEqual(data.rules.codes, [code])
          await call(app, 'POST', 'v1/inbox', '', { action: 'pause' })
          assert.deepEqual(vault.watch(), [])
        }
      } finally {
        await app.close()
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
