import { DatabaseSync } from 'node:sqlite'
import { readFileSync, mkdirSync, renameSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const read = (name) =>
  JSON.parse(readFileSync(new URL('../research/results/' + name + '.json', import.meta.url), 'utf8'))
const companies = read('companies')
const { columns, data } = read('replay'),
  dated = read('dated'),
  coverage = read('evidence').india
const version = createHash('sha256')
  .update(readFileSync(new URL(import.meta.url)))
  .update(JSON.stringify([companies, dated, coverage, columns, data]))
  .digest('hex')
  .slice(0, 12)
const path = fileURLToPath(new URL('../var/', import.meta.url))
mkdirSync(path, { recursive: true })
const tmp = path + 'snapshot-' + process.pid + '.sqlite'
const db = new DatabaseSync(tmp)
db.exec('BEGIN')
db.exec('CREATE TABLE resources(key TEXT PRIMARY KEY,value TEXT NOT NULL) STRICT')
db.exec(
  'CREATE TABLE events(period TEXT NOT NULL,cik INTEGER NOT NULL,rank0 INTEGER NOT NULL,rank1 INTEGER NOT NULL,rank2 INTEGER NOT NULL,search TEXT NOT NULL,hit INTEGER NOT NULL,paired INTEGER NOT NULL,prior TEXT NOT NULL,outcome TEXT NOT NULL, PRIMARY KEY(period,cik), UNIQUE(period,rank0), UNIQUE(period,rank1), UNIQUE(period,rank2)) STRICT',
)
const insert = db.prepare('INSERT INTO events VALUES (?,?,?,?,?,?,?,?,?,?)')
const resource = db.prepare('INSERT INTO resources VALUES(?,?)')
const periods = {}
const budgets = [5, 10, 15, 20, 25, 30, 40, 50]
const group = {}
assert.equal(data.length, dated.test)
for (const arr of data) {
  const row = Object.fromEntries(columns.map((k, i) => [k, arr[i]]))
  const { cik, end, cut, ticker1, name1, order0, order1, order2, drop, bill } = row
  assert(row.file1 <= cut && row.file4 <= cut && row.file > end)
  assert.equal(Number(row.m - row.m4 <= -2), drop)
  const project = (keys) =>
    JSON.stringify(Object.fromEntries(keys.split(' ').map((key) => [key, row[key]])))
  const prior = project('cik ticker1 name1 file1 file4 m1 m4 m5 adsh1 adsh4')
  const outcome = project('file m drop adsh sales bill sales4 bill4')
  insert.run(
    end,
    cik,
    order0,
    order1,
    order2,
    [ticker1, name1, cik].join(' ').toLowerCase(),
    drop,
    +(bill != null),
    prior,
    outcome,
  )
  ;(group[end] ??= []).push(row)
  periods[end] = { end, cut, total: group[end].length }
}
for (const r of companies) {
  assert(Number.isFinite(r.sales) && r.sales > 0 && r.source.startsWith('https://'))
  assert(Math.abs(r.selected_pp + r.remaining_pp - r.change_pp) < 1e-7)
  assert.equal(r.june.length, 4)
}
const metrics = {}
for (const b of budgets) {
  const totals = []
  for (const method of [0, 1, 2]) {
    const all = { n: 0, reviews: 0, hits: 0, drops: 0 }
    for (const [period, rows] of Object.entries(group)) {
      const reviews = Math.ceil((rows.length * b) / 100)
      const stats = { n: rows.length, reviews, hits: 0, drops: 0 }
      for (const row of rows) {
        stats.drops += row.drop
        if (row['order' + method] <= reviews) stats.hits += row.drop
      }
      for (const key in stats) all[key] += stats[key]
      metrics[[period, b, method]] = stats
    }
    if (b === 20) assert.equal(all.hits, dated.metrics[method].hits)
    totals.push(all)
  }
  metrics[b] = totals
}
const {
  training,
  training_firms,
  test,
  sectors,
  metrics: experiments,
  sensitivity,
  prior_only,
  cost_pairs,
} = dated
resource.run(
  'overview',
  JSON.stringify({ companies, periods: Object.values(periods).reverse(), budgets, version }),
)
resource.run(
  'evidence',
  JSON.stringify({
    coverage,
    training,
    training_firms,
    test,
    sectors,
    experiments,
    sensitivity,
    prior_only,
    cost_pairs,
    totals: metrics[20],
    small: metrics[5],
  }),
)
resource.run('metrics', JSON.stringify(metrics))
db.exec('COMMIT; ANALYZE; VACUUM')
assert.equal(db.prepare('PRAGMA quick_check').get().quick_check, 'ok')
db.close()
const file = version + '.sqlite'
if (existsSync(path + file)) unlinkSync(tmp)
else renameSync(tmp, path + file)
const pointer = path + 'current-' + process.pid
writeFileSync(pointer, file)
renameSync(pointer, path + 'current')
console.log('Snapshot', version, companies.length, 'companies', data.length, 'replay cases')
