import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { buildApp } from '../server/api.mjs'
import { configuredOrigin, requestBudget } from '../server/protection.mjs'

test('Deployment accepts only an HTTPS origin and isolates per-account budgets', () => {
  assert.equal(configuredOrigin('https://desk.example/').origin, 'https://desk.example')
  for (const invalid of [
    'http://desk.example',
    'https://desk.example/other',
    'https://desk.example/?token=test',
    'https://me@desk.example',
    'https://desk.example/path/..',
    'https://desk.example/?',
    'invalid',
  ])
    assert.throws(() => configuredOrigin(invalid))
  let t = 10000
  const allow = requestBudget(() => t)
  const ai = '/api/v1/analyst'
  for (let i = 0; i < 12; i++) assert.ok(allow('one', ai))
  assert.equal(allow('one', ai), false)
  assert.equal(allow('one', '/api/v1/wire/search'), false)
  assert.equal(allow('two', ai), true)
  assert.equal(allow('one', '/api/v1/history'), true)
  t += 3000
  assert.equal(allow('one', ai), true)
})
test('Local access accepts loopback addresses and keeps other origins outside the API', async () => {
  const app = await buildApp({ serve: false, auth: { users: {}, required: false } })
  try {
    const read = (headers) => app.inject({ url: '/api/session', headers })
    const home = await read({ host: '127.0.0.1:4173', origin: 'http://127.0.0.1:4173' })
    assert.equal(home.statusCode, 200)
    assert.match(home.headers['permissions-policy'], /camera=\(\)/)
    assert.match(home.headers['content-security-policy'], /connect-src 'self'/)
    assert.equal(home.headers['referrer-policy'], 'no-referrer')
    assert.equal((await read({ host: 'desk.example' })).statusCode, 403)
    assert.equal(
      (await read({ host: 'localhost', origin: 'https://desk.example' })).statusCode,
      403,
    )
    assert.equal(
      (await read({ host: 'localhost', 'sec-fetch-site': 'cross-site' })).statusCode,
      403,
    )
  } finally {
    await app.close()
  }
})

test('Signing out closes an active private event stream', async () => {
  const secret = randomBytes(22).toString('hex')
  const app = await buildApp({
    serve: false,
    live: { dir: ':memory:', start: false },
    auth: { required: true, secure: false, users: { person: secret } },
  })
  const controller = new AbortController()
  try {
    const url = await app.listen({ host: '127.0.0.1', port: 0 })
    const headers = { origin: url, 'content-type': 'application/json', 'x-mw-action': 'session' }
    const login = await fetch(url + '/api/session', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'person', password: secret }),
    })
    assert.equal(login.status, 200)
    const cookie = login.headers.get('set-cookie').split(';')[0]
    const { view } = await login.json()
    const denied = await fetch(url + '/api/v1/live/events?view=stale', {
      headers: { cookie },
      signal: AbortSignal.timeout(5000),
    })
    assert.equal(denied.status, 401)
    await denied.json()
    const events = await fetch(url + '/api/v1/live/events?view=' + view, {
      headers: { cookie },
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
    })
    assert.equal(events.status, 200)
    assert.match(events.headers.get('cache-control'), /private, no-store/)
    const reader = events.body.getReader()
    assert.equal((await reader.read()).done, false)
    const logout = await fetch(url + '/api/session', {
      method: 'DELETE',
      headers: { ...headers, cookie },
      body: '{}',
    })
    assert.equal(logout.status, 200)
    await logout.json()
    while (!(await reader.read()).done) {} // drain events already sent before logout
  } finally {
    controller.abort()
    await app.close()
  }
})
test('A pinned public origin requires a secure sign-in and never caches private data', async () => {
  const secret = randomBytes(26).toString('hex')
  const app = await buildApp({
    serve: false,
    auth: { users: { demo: secret }, required: true, publicOrigin: 'https://desk.example' },
  })
  try {
    const headers = {
      host: 'desk.example',
      origin: 'https://desk.example',
      'x-mw-action': 'session',
    }
    const get = (extra = {}) =>
      app.inject({ url: '/api/v1/overview', headers: { ...headers, ...extra } })
    assert.equal((await get()).statusCode, 401)
    const login = await app.inject({
      method: 'POST',
      url: '/api/session',
      headers,
      payload: { name: 'demo', password: secret },
    })
    assert.equal(login.statusCode, 200)
    assert.match(login.headers['set-cookie'], /HttpOnly; SameSite=Strict; Secure/)
    const cookie = login.headers['set-cookie'].split(';')[0]
    const read = await get({ cookie })
    assert.equal(read.statusCode, 200)
    assert.match(read.headers['cache-control'], /private, no-store/)
    assert.equal((await get({ cookie, host: 'other.example' })).statusCode, 403)
    assert.equal((await get({ cookie, origin: 'http://desk.example' })).statusCode, 403)
    const logout = await app.inject({
      method: 'DELETE',
      url: '/api/session',
      headers: { ...headers, cookie },
    })
    assert.equal(logout.statusCode, 200)
    assert.equal((await get({ cookie })).statusCode, 401)
  } finally {
    await app.close()
  }
})

test('A stale tab cannot change or read another login, and a view alone grants no access', async () => {
  const users = { casey: randomBytes(22).toString('hex'), cam: randomBytes(22).toString('hex') }
  const app = await buildApp({
    serve: false,
    auth: { users, required: true, secure: false },
  })
  const login = async (name, cookie = '') => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/session',
      headers: { cookie, 'x-mw-action': 'session' },
      payload: { name, password: users[name] },
    })
    assert.equal(r.statusCode, 200)
    return { cookie: r.headers['set-cookie'].split(';')[0], view: r.json().view }
  }
  try {
    const first = await login('casey')
    const second = await login('cam', first.cookie)
    assert.match(second.view, /^[a-f0-9]{32}$/)
    assert.notEqual(first.view, second.view)
    const stale = { cookie: second.cookie, 'x-mw-view': first.view }
    const inbox = '/api/v1/inbox'
    const read = (headers) => app.inject({ url: inbox, headers })
    assert.equal((await read(stale)).statusCode, 401)
    assert.equal((await read({ cookie: first.cookie })).statusCode, 401)
    assert.equal((await read({ 'x-mw-view': second.view })).statusCode, 401)
    const save = await app.inject({
      method: 'POST',
      url: inbox,
      headers: { ...stale, 'x-mw-action': 'inbox' },
      payload: { action: 'save', codes: ['500011'], move: 2, volume: 2 },
    })
    assert.equal(save.statusCode, 401)
    const logout = await app.inject({
      method: 'DELETE',
      url: '/api/session',
      headers: { ...stale, 'x-mw-action': 'session' },
    })
    assert.equal(logout.statusCode, 401)
    const result = await read({ cookie: second.cookie, 'x-mw-view': second.view })
    assert.equal(result.statusCode, 200)
    assert.equal(result.json().account, 'cam')
    assert.equal(result.json().rules, null)
    const session = await app.inject({ url: '/api/session', headers: { cookie: second.cookie } })
    assert.equal(session.json().view, second.view)
    assert.match(session.headers['cache-control'], /private, no-store/)
  } finally {
    await app.close()
  }
})
