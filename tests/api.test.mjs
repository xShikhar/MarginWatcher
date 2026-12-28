import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../server/api.mjs'
let api
before(async () => {
  api = await buildApp()
})
after(async () => api.close())
const get = async (url) => {
  const r = await api.inject(url)
  assert.equal(r.statusCode, 200)
  return r
}
const url = '/api/v1/replay?period=2025-09-30'
test('serves client, readiness probe, restricted static root and offline download', async () => {
  const res = await get('/')
  assert.match(res.body, /MarginWatch/)
  assert.ok(res.headers['content-security-policy'])
  assert.equal((await get('/health/ready')).json().status, 'ready')
  assert.equal((await api.inject('/research/results/replay.json')).statusCode, 404)
  assert.match((await get('/api/v1/offline')).headers['content-disposition'], /attachment/)
})
test('snapshot matches original research', async () => {
  const snapshot = (await get('/api/v1/overview')).json()
  assert.equal(snapshot.companies.length, 12)
  assert.equal(snapshot.periods.length, 8)
  assert.equal(
    snapshot.periods.reduce((s, p) => s + p.total, 0),
    8133,
  )
  const d = (await get('/api/v1/evidence')).json()
  assert.deepEqual(
    d.totals.map((x) => x.hits),
    [1174, 1066, 1142],
  )
  assert.deepEqual(
    d.small.map((x) => x.hits),
    [304, 271, 323],
  )
})
test('prior-only API and export stay free of outcome data', async () => {
  const r = (await get(url)).json()
  assert.equal(r.items[0].ticker1, 'CROX')
  assert.equal(r.reviews, 216)
  for (const k of ['summary', 'all', 'curve', 'wins']) assert.ok(!(k in r))
  for (const item of r.items)
    for (const k of ['drop', 'm', 'adsh', 'file', 'bill', 'sales']) assert.ok(!(k in item))
  const c = await get(url.replace('replay', 'replay.csv'))
  assert.equal(c.body.trim().split('\r\n').length, 217)
  assert.doesNotMatch(c.body, /actual_filing|0001334036-25-000101/)
  assert.ok(
    (await get(url.replace('replay', 'replay.csv') + '&reveal=true')).body.includes(
      '0001334036-25-000101',
    ),
  )
})
test('server enforces valid period, method, budget and outcome filters', async () => {
  for (const u of [
    url + '&filter=miss',
    url + '&filter=false',
    url + '&filter=pairs',
    url + '&budget=0',
    url + '&page=-1',
    url + '&method=3',
    url + '&any=1',
    url.replace('2025', '2026'),
  ])
    assert.equal((await api.inject(u)).statusCode, 400, u)
})
test('correct totals and rankings for every period and budget', async () => {
  const d = (await get('/api/v1/overview')).json()
  for (const method of [0, 1, 2])
    for (const budget of d.budgets) {
      let hits = 0,
        reviewed = 0,
        all
      for (const p of d.periods) {
        const r = (
          await get(
            '/api/v1/replay?period=' +
              p.end +
              '&method=' +
              method +
              '&budget=' +
              budget +
              '&reveal=true',
          )
        ).json()
        assert.equal(r.total, Math.ceil((p.total * budget) / 100))
        assert.equal(r.items[0].rank, 1)
        assert.ok(r.items.every((x) => x.file1 <= p.cut && x.file4 <= p.cut && x.file > p.end))
        hits += r.summary.hits
        reviewed += r.total
        all = r.all[method]
      }
      assert.equal(hits, all.hits)
      assert.equal(reviewed, all.reviews)
    }
})
test('filtered pagination and missing outcome drill-down', async () => {
  const r = (await get(url + '&reveal=true&filter=miss&page=2')).json()
  assert.equal(r.total, 175)
  assert.equal(r.page, 2)
  assert.ok(r.items.every((row) => row.drop && !row.chosen))
  const x = (await get(url + '&reveal=true&filter=pairs&search=crox')).json()
  assert.equal(x.total, 1)
  assert.equal(x.items[0].bill, 413.293)
})
