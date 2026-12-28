import { DatabaseSync, backup } from 'node:sqlite'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { digest } from '../server/exchange.mjs'
import { readRecords } from '../server/panel.mjs'
import { evaluate43, coverage, compare43 } from '../server/rank43.mjs'
import { budgetStudy } from '../server/review-budget.mjs'
const now = Date.parse('2026-12-27T13:07:00Z')
const files = [
  'research/PROTOCOL-43.md',
  'research/test43.mjs',
  'var/v43-split.json',
  ...[
    'sample43',
    'indian-model',
    'challenger',
    'review-budget',
    'rank43',
    'signal-store',
    'guidance',
    'factors',
    'market-signal',
    'pink',
    'nse',
    'ensemble',
    'panel',
  ].map((x) => 'server/' + x + '.mjs'),
]
const read = (name) => {
  const db = new DatabaseSync('var/' + name + '.sqlite', { readOnly: true })
  const data = readRecords({ db }).sort((a, b) => a.link.localeCompare(b.link))
  db.close()
  return data
}
const data = read('research-v43-train')
const manifest = JSON.parse(readFileSync('var/v43-split.json'))
const hash = (x) => digest(JSON.stringify(x))
const signature = {
  development: hash(data),
  files: Object.fromEntries(files.map((x) => [x, digest(readFileSync(x))])),
}
const lock = 'research/seal43.json'
if (process.argv.includes('--seal')) {
  writeFileSync(lock, JSON.stringify({ at: new Date().toISOString(), signature }, null, 2), {
    flag: 'wx',
  })
  console.log('Locked', hash(signature), manifest.selection.length)
  process.exit(0)
}
const seal = JSON.parse(readFileSync(lock))
if (hash(signature) !== hash(seal.signature)) throw Error('Protocol or development input changed')
const file = 'var/sealed-signals43.sqlite'
if (!existsSync(file)) {
  const db = new DatabaseSync('var/signals43.sqlite', { readOnly: true })
  await backup(db, file)
  db.close()
}
const s = new DatabaseSync(file, { readOnly: true })
const urls = new Set(manifest.selection.flatMap((x) => x.urls))
const raw = read('v43-unseen')
if (raw.some((x) => !urls.has(x.link))) throw Error('Unregistered test filing')
const ids = (r) => [r.code, r.ticker, r.isin].filter(Boolean)
const used = new Set(data.flatMap(ids))
const collisions = new Set(raw.filter((x) => ids(x).some((v) => used.has(v))).flatMap(ids))
const held = raw.filter((x) => !ids(x).some((v) => collisions.has(v)))
if (held.some((x) => ids(x).some((v) => used.has(v)))) throw Error('Identity overlap')
function study(label, test = null) {
  const { settled: rows } = evaluate43(data, s, now, test)
  if (!rows.length) throw Error('No comparable cohorts')
  const out = budgetStudy(rows),
    budgets = {}
  for (const pct of [5, 10, 20, 30]) {
    const m = out[pct].all,
      a = m.summary.risk
    const metrics = {}
    for (const k of ['flat', 'legacy']) {
      const b = m.summary[k],
        p = m.paired[k],
        delta = 100 * (a.hits / a.reviewed - b.hits / b.reviewed)
      metrics[k] = {
        ...p,
        delta,
        pass: delta > 0 && a.hits > b.hits && p.wins > p.losses && !!p.interval && p.interval[0] > 0,
      }
    }
    budgets[pct] = { candidate: a, flat: m.summary.flat, seasonal: m.summary.legacy, metrics }
    console.log(
      label,
      pct,
      ...[a, m.summary.flat, m.summary.legacy].map((x) => x.hits + '/' + x.reviewed),
      metrics.flat.delta.toFixed(2),
      metrics.flat.interval?.map((n) => n.toFixed(2)),
      metrics.flat.wins,
      metrics.flat.ties,
      metrics.flat.losses,
    )
  }
  const sensitivity = {}
  for (const key of ['commodity', 'guidance', 'sector', 'market', 'notices']) {
    const alt = compare43(rows, 1, key)
    sensitivity[key] = [20, 30].map((p) => alt[p].all.summary.risk)
  }
  const audit = rows.map((r) => ({
    code: r.code,
    ticker: r.ticker,
    target: r.target,
    cutoff: new Date(r.cutoff).toISOString(),
    lastEvidence: new Date(r.factors.stamp).toISOString(),
    training: r.training,
    eligible: r.eligible,
    score: r.risk,
    seasonalScore: r.legacy,
    flatScore: r.flat,
    rank43: r.ranks.risk,
    rank42: r.ranks.legacy,
    rankFlat: r.ranks.flat,
    observed: r.observed,
    drop: r.drop,
    threshold: r.threshold,
    publication: r.published,
    industry: r.factors.sector,
    peerCount: r.factors.pressure?.n,
    proxy: r.factors.commodity?.name,
    priceMove: r.factors.prices?.move,
    quoteStatus: r.factors.state,
    events: r.factors.count,
    ...r.parts,
    source: r.source,
    reference: r.reference,
    result: r.result,
    commoditySource: r.factors.commodity?.link,
    guidanceSource: r.factors.guidance?.link,
    marketSource: r.factors.prices?.link,
  }))
  const cell = (x) =>
    '"' +
    (typeof x === 'string' && /^\s*[=+\-@]/.test(x) ? "'" : '') +
    String(x ?? '').replaceAll('"', '""') +
    '"'
  const csv = [
    Object.keys(audit[0]).join(','),
    ...audit.map((r) => Object.values(r).map(cell).join(',')),
  ].join('\r\n')
  writeFileSync('var/' + label + '-43.csv', csv)
  const pass = (k) => [20, 30].every((p) => budgets[p].metrics[k].pass)
  return {
    file: digest(csv),
    coverage: coverage(rows),
    observedIssuers: new Set(rows.filter((r) => r.observed !== null).map((r) => r.code)).size,
    quarters: out[20].all.quarters,
    events: out[20].all.events,
    budgets,
    pass: pass('flat'),
    additional: pass('legacy'),
    sensitivity,
  }
}
const report = {
  seal: hash(signature),
  at: seal.at,
  tested: new Date().toISOString(),
  archive: hash(held),
  signals: digest(readFileSync(file)),
  requested: urls.size,
  accepted: raw.length,
  removed: raw.length - held.length,
  selected: manifest.selection.length,
  development: study('development'),
  transfer: study('transfer', held),
}
console.log(report.transfer.coverage, report.transfer.pass, report.transfer.additional)
writeFileSync('server/evidence43.json', JSON.stringify(report, null, 2))
s.close()
