// Post-evaluation sensitivity only. Reuse the sealed design, same companies,
// same target dates and denominators after reading missing historical calls.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { digest } from '../server/exchange.mjs'
import { readRecords } from '../server/panel.mjs'
import { sourceBook } from '../server/source-book.mjs'
import { walk } from './model45.mjs'
import { csv } from '../src/finance.ts'
const dir = 'var/study45/'
const file = (f) => readFileSync(f)
const json = (f) => JSON.parse(file(f))
const ro = (f) => new DatabaseSync(f, { readOnly: true })
const initial = json('server/evidence45.json')
assert.equal(digest(file(dir + 'seal.json')), initial.signature)
for (const [f, h] of Object.entries(json(dir + 'seal.json').files))
  assert.equal(digest(file(f)), h, f)
assert.equal(digest(file(dir + 'holdout.sqlite')), initial.archive)
const dev = readRecords({ db: ro('var/research-v43-train.sqlite') })
const ids = (r) =>
  [
    r.ticker,
    r.isin,
    r.code,
    r.issuer
      ?.toLowerCase()
      .replace(/\b(?:ltd|limited)\b/g, '')
      .replace(/[^a-z0-9]/g, ''),
  ].filter(Boolean)
const seen = new Set(
  [
    ...dev,
    ...['v42', 'v43'].flatMap((v) => readRecords({ db: ro('var/' + v + '-unseen.sqlite') })),
  ].flatMap(ids),
)
const held = readRecords({ db: ro(dir + 'holdout.sqlite') })
const excluded = new Set(held.filter((r) => ids(r).some((k) => seen.has(k))).map((r) => r.code))
const test = held.filter((r) => !excluded.has(r.code))
const db = ro(dir + 'extra-calls.sqlite')
const original = ro('var/sealed-signals43.sqlite')
const all = db.prepare('select id,payload from quotes').all()
const before = new Map(
  original
    .prepare('select id,payload from quotes')
    .all()
    .map((r) => [r.id, r.payload]),
)
const next = new Map(all.map((r) => [r.id, r.payload]))
for (const [id, data] of before) assert.equal(next.get(id), data)
const newIds = all.filter((x) => !before.has(x.id))
const { scored, report } = await walk(
  dev,
  test,
  db,
  sourceBook(ro(dir + 'frozen45.sqlite')),
  Date.parse(initial.snapshot),
)
for (const k of ['companies', 'rows', 'known']) assert.equal(report[k], initial[k])
assert.deepEqual(
  report.folds.map(({ testWithEvidence, ...f }) => f),
  initial.folds.map(({ testWithEvidence, ...f }) => f),
)
for (const pct of [20, 30])
  assert.deepEqual(report.budgets[pct].lastMargin, initial.budgets[pct].lastMargin)
const base = file(dir + 'unseen.csv')
  .toString()
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((line) => line.slice(1, -1).split('","'))
let changed = 0
const transitions = Object.fromEntries(
  [20, 30].map((p) => [p, { differentFromOriginal: 0, differentFromCostOnly: 0 }]),
)
for (const [i, x] of scored.entries()) {
  const ref = base[i]
  assert.equal(String(x.code), ref[1])
  assert.equal(x.target, ref[2])
  assert.equal(x.ranks.flat, Number(ref[6]))
  assert.equal(String(x.observed ?? ''), ref[8])
  if (x.ranks.risk !== Number(ref[4])) changed++
  for (const p of [20, 30]) {
    const cap = Math.ceil((report.folds.find((f) => f.target === x.target).eligible * p) / 100)
    if (x.ranks.risk <= cap !== Number(ref[4]) <= cap) transitions[p].differentFromOriginal++
    if (x.ranks.risk <= cap !== x.ranks.repeat <= cap) transitions[p].differentFromCostOnly++
  }
}
const result = {
  kind: 'Post-evaluation sensitivity on the same firms',
  checked: new Date().toISOString(),
  original: initial.signature,
  source: digest(file(dir + 'extra-calls.sqlite')),
  newDocuments: newIds.length,
  documentsWithText: newIds.filter((r) => JSON.parse(r.payload).items?.length).length,
  changed,
  transitions,
  ...report,
}
writeFileSync('server/followup45.json', JSON.stringify(result, null, 2))
writeFileSync(
  dir + 'followup.csv',
  csv([
    [
      'ticker',
      'code',
      'quarter',
      'rank_at_first_test',
      'rank_after_recovery',
      'rank_without_new_text_feature',
      'rank43',
      'rank_last_margin',
      'outcome',
      'language_score',
      'filing',
      'result',
    ],
    ...scored.map((r, i) => [
      r.ticker,
      r.code,
      r.target,
      Number(base[i][4]),
      r.ranks.risk,
      r.ranks.repeat,
      r.ranks.legacy,
      r.ranks.flat,
      r.observed,
      r.text[0],
      r.source,
      r.result,
    ]),
  ]),
)
console.log(
  'New PDFs',
  newIds.length,
  'with passages',
  result.documentsWithText,
  'changed ranks',
  changed,
  'eligible text',
  report.folds.reduce((s, f) => s + f.testWithEvidence[0], 0),
  transitions,
)
for (const [key, { folds, ...b }] of Object.entries(report.budgets))
  console.log(key, JSON.stringify(b))
