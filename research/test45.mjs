import { DatabaseSync, backup } from 'node:sqlite'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { readRecords } from '../server/panel.mjs'
import { digest } from '../server/exchange.mjs'
import { sourceBook } from '../server/source-book.mjs'
import { walk } from './model45.mjs'
import { csv } from '../src/finance.ts'
const dir = 'var/study45/'
const ro = (f) => new DatabaseSync(f, { readOnly: true, timeout: 10000 })
const sealed = dir + 'frozen45.sqlite'
const checksum = (f) => digest(readFileSync(f))
const train = 'var/research-v43-train.sqlite',
  signals = 'var/sealed-signals43.sqlite',
  sample = dir + 'selection.json'
const pinned = [
  'research/test45.mjs',
  'research/PROTOCOL-45.md',
  'research/sample45.mjs',
  'research/model45.mjs',
  'server/exposure.mjs',
  'server/source-book.mjs',
  'server/brain.mjs',
  'server/inputs.mjs',
  'server/rank43.mjs',
  'server/challenger.mjs',
  'server/factors.mjs',
  'server/review-budget.mjs',
  'server/indian-model.mjs',
  'server/nse.mjs',
  'server/panel.mjs',
  train,
  signals,
  sample,
  sealed,
]
function ids(r) {
  return [
    r.ticker,
    r.isin,
    r.code,
    r.issuer
      ?.toLowerCase()
      .replace(/\b(?:ltd|limited)\b/g, '')
      .replace(/[^a-z0-9]/g, ''),
  ].filter(Boolean)
}
const dev = readRecords({ db: ro(train) })
const smoke = process.argv.includes('--check')
const now = Date.parse('2026-12-28T00:00:00Z')
if (smoke) {
  const set = new Set(
    dev
      .filter((x) => x.end === '2024-03-31')
      .map((x) => x.code)
      .slice(0, 25),
  )
  const { report } = await walk(
    dev.filter((x) => !set.has(x.code)),
    dev.filter((x) => set.has(x.code)),
    ro(signals),
    sourceBook(ro(dir + 'exposures45.sqlite')),
    now,
  )
  if (!report.rows || !report.folds.every((x) => x.latestLabel <= x.cutoff))
    throw Error('Invalid smoke test')
  console.log('Development only', report.rows, 'predictions', report.folds.length, 'windows')
  process.exit(0)
}
const manifest = dir + 'seal.json'
if (process.argv.includes('--freeze')) {
  if (!existsSync(sealed)) await backup(ro(dir + 'exposures45.sqlite'), sealed)
  const signature = {
    frozen: new Date().toISOString(),
    files: Object.fromEntries(pinned.map((f) => [f, checksum(f)])),
  }
  writeFileSync(manifest, JSON.stringify(signature, null, 2), { flag: 'wx' })
  console.log('Locked', pinned.length, checksum(manifest))
  process.exit(0)
}
const sig = JSON.parse(readFileSync(manifest))
for (const f of pinned) if (checksum(f) !== sig.files[f]) throw Error('Changed ' + f)
if (checksum(sample) !== '5791ae93d1fe5a2fb6db08d07dde689cef74450b17e7c10b8e917f48871ab8a5')
  throw Error('Sample changed')
const hold = ro(dir + 'holdout.sqlite')
const records = readRecords({ db: hold })
const chosen = JSON.parse(readFileSync(sample)).selection
const links = new Set(chosen.flatMap((x) => x.urls))
if (!records.every((r) => links.has(r.link))) throw Error('Unexpected source')
const states = hold.prepare('select status,count(*) n from filings group by status').all()
if (
  states.some((r) => !['review', 'ready'].includes(r.status)) ||
  states.reduce((s, r) => s + r.n, 0) !== links.size
)
  throw Error('Collection incomplete ' + JSON.stringify(states))
const seen = new Set(
  [
    ...dev,
    ...['v42', 'v43'].flatMap((k) => readRecords({ db: ro('var/' + k + '-unseen.sqlite') })),
  ].flatMap(ids),
)
const excluded = new Set(records.filter((r) => ids(r).some((k) => seen.has(k))).map((x) => x.code))
const test = records.filter((x) => !excluded.has(x.code))
if (test.some((r) => ids(r).some((k) => seen.has(k)))) throw Error('Issuer overlap')
const { scored, report } = await walk(dev, test, ro(signals), sourceBook(ro(sealed)), now)
if (!report.rows || !report.folds.every((x) => x.latestLabel <= x.cutoff))
  throw Error('Invalid fold')
const output = {
  ...report,
  selected: chosen.length,
  excluded: excluded.size,
  states,
  signature: checksum(manifest),
  archive: checksum(dir + 'holdout.sqlite'),
  tested: new Date().toISOString(),
  snapshot: new Date(now).toISOString(),
}
const out = csv([
  [
    'ticker',
    'code',
    'quarter',
    'cutoff_utc',
    'eligible_rank45',
    'rank43',
    'flat_rank',
    'cost_only_rank',
    'outcome',
    'published',
    'outlook_similarity_gap_scaled',
    'document_move_scaled',
    'input',
    'result',
  ],
  ...scored.map((x) => [
    x.ticker,
    x.code,
    x.target,
    new Date(x.cutoff).toISOString(),
    x.ranks.risk,
    x.ranks.legacy,
    x.ranks.flat,
    x.ranks.repeat,
    x.observed,
    x.observed == null ? '' : new Date(x.labelAt).toISOString(),
    ...x.text,
    x.source,
    x.result,
  ]),
])
writeFileSync(dir + 'unseen.csv', out)
writeFileSync('server/evidence45.json', JSON.stringify(output, null, 2))
console.log(
  'Companies',
  report.companies,
  'rows',
  report.rows,
  'known',
  report.known,
  'quarters',
  report.folds.length,
  'excluded overlaps',
  excluded.size,
  'pass',
  report.pass,
)
for (const [pct, { folds, ...result }] of Object.entries(report.budgets))
  console.log(pct, JSON.stringify(result))
console.log('Availability', report.folds.at(-1))
