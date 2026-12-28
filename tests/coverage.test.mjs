import test from 'node:test'
import assert from 'node:assert/strict'
import { signalDB, day } from '../server/signal-store.mjs'
import {
  callsTable,
  callQueue,
  reviewDocument,
  identify,
  reviewCall,
} from '../server/call-review.mjs'
import { portfolioRows, equityId, industryTables, industryJobs } from '../server/industry.mjs'
import { benchmark, enrich, aliasOK, quantified } from '../server/coverage.mjs'
import { findInput, extraPrices } from '../server/inputs.mjs'
import { outlookSlide } from '../server/decks.mjs'

const isin = 'INE089A01031',
  old = 'INE089A01023',
  cutoff = Date.parse('2026-12-09T18:29:59Z'),
  end = '2026-09-30'
const pdf = 'https://nsearchives.nseindia.in/corporate/A_2026.pdf'
const sheets = [
  {
    stamp: cutoff - day,
    products: { 'coal, australia': { name: 'Coal' }, 'iron ore': { name: 'Ore' } },
    url: 'prices',
  },
]
const company = {
  basis: 'consolidated',
  revised: 0,
  ticker: 'A',
  issuer: 'A Industries Ltd.',
  code: '1',
  isin,
  link: 'original',
  published: '2026-10-13T00:00:00Z',
  end,
  margin: 14,
  facts: { sales: 120, staff: 15, materials: 20 },
}
const row = {
  ...company,
  source: company.link,
  cutoff,
  factors: { prices: { move: 0 }, state: 'no transcript' },
}
const body = 'We expect our EBITDA margin to increase to 15% next year.'
const pages = ['Management: Neha Rao - Chief Financial Officer', 'Neha Rao: ' + body]
function fixture(t) {
  const db = signalDB(':memory:')
  industryTables(db)
  callsTable(db)
  t.after(() => db.close())
  const records = []
  for (let i = 0; i < 5; i++) {
    const r = i
      ? { ...company, ticker: 'T' + i, isin: 'peer' + i, code: 'x' + i, link: 'report' + i }
      : company
    if (i === 4) r.published = new Date(cutoff + 1).toISOString()
    records.push(r, {
      ...r,
      end: '2025-09-30',
      published: '2025-11-01',
      margin: 12,
      facts: { sales: 100, staff: 15, materials: 20 },
      link: 'prior' + i,
    })
    db.prepare('insert into sectors values(?,?,?,?,?)').run(
      r.ticker,
      r.isin,
      cutoff - 1,
      'Cement',
      'nse',
    )
  }
  const add = (key, id, stamp) =>
    db
      .prepare('insert into signals values(?,?,?,?,?,?,?,?)')
      .run(key, 'A', id, stamp, 'transcript', pdf, 'call', 'idx')
  const check = () => enrich(db, records, [row], sheets)
  return { db, records, add, check }
}
test('fund rows require an equity checksum, an industry and a unique classification', () => {
  assert.ok(equityId(isin) && equityId(old))
  assert.ok(!equityId('INE089A01032'))
  const lines = [
    isin + ' Company Cement & Cement Products 23,000 49.1 1.2',
    old + ' Other foil 200 29 5',
  ]
  assert.deepEqual(portfolioRows([[], lines]), [
    { isin, sector: 'Cement & Cement Products', page: 2 },
  ])
  assert.deepEqual(portfolioRows([lines, [isin + ' Banks 20 40 2']]), [])
  const match = { symbol: 'A', name: 'A Industries Limited', isin: old, stamp: cutoff }
  assert.ok(aliasOK(company, match, cutoff))
  for (const x of [
    { name: 'Another Ltd' },
    { isin: 'INE280A01028' },
    { symbol: 'AA' },
    { stamp: cutoff + 1 },
  ])
    assert.ok(!aliasOK(company, { ...match, ...x }, cutoff))
})
test('issuer joins need corroboration, use only dated facts and never rewrite a saved row', (t) => {
  const { db, check, add, records } = fixture(t)
  const original = JSON.stringify(row)
  add('old', old, cutoff)
  add('future', isin, cutoff + 1)
  add('earlier', isin, Date.parse(company.published) - 1)
  add('wrong', 'INE280A01028', cutoff - 1)
  const best = reviewCall(pages)
  db.prepare('insert into calls44 values(?,?,?,?,1,0)').run(
    'old',
    cutoff + day,
    'matched',
    JSON.stringify({ best }),
  )
  assert.equal(check().rows[0].blocked, 2)
  assert.equal(check().rows[0].factors.state, 'no transcript')
  db.prepare('insert into issuer44 values(?,?,?,?,?)').run(
    'A',
    old,
    'A Industries Limited',
    cutoff,
    'evidence',
  )
  const result = check(),
    r = result.rows[0]
  assert.equal(r.blocked, 1)
  assert.equal(r.issuerProof.isin, old)
  assert.equal(r.quantified, true)
  assert.equal(result.before.four, 0)
  assert.equal(result.after.matchedFour, 1)
  assert.equal(result.after.exactFour, 0)
  assert.deepEqual(r.factors.pressure.members, ['T1', 'T2', 'T3'])
  assert.equal(r.factors.pressure.margin, 2)
  assert.equal(r.factors.pressure.staff, -2.5)
  assert.equal(r.comparison.gap, 0)
  assert.equal(r.comparison.members.length, 3)
  assert.equal(result.after.watchCost, 0)
  assert.equal(r.factors.stamp, cutoff)
  assert.equal(JSON.stringify(row), original)
  records[0] = { ...company, facts: { ...company.facts, staff: 25 } }
  assert.equal(check().after.watchCost, 1)
  assert.equal(check().rows[0].comparison.key, 'staff')
  records.find((r) => r.link === 'prior2').facts.staff = null
  assert.equal(check().after.watchCost, 0)
  records.find((x) => x.link === 'prior3').revised = 1
  assert.equal(check().after.pressure, 0)
  assert.equal(enrich(db, records, [{ ...row, source: 'revised' }], sheets).unavailable, 1)
})
test('contradictory fund classifications stay excluded, stale prices never fill a gap', (t) => {
  const { db, check } = fixture(t)
  db.exec("delete from sectors where symbol='A'")
  for (const [i, label] of ['Cement & Cement Products', 'Banks'].entries()) {
    db.prepare('insert into pf44(link,stamp) values(?,?)').run('p' + i, cutoff)
    db.prepare('insert into labels44 values(?,?,?,1)').run('p' + i, isin, label)
    assert.equal(check().after.commodity, 1 - i)
  }
  assert.equal(check().rows[0].conflict, true)
  assert.equal(benchmark('Cement', sheets, cutoff + 59 * day), null)
  assert.equal(benchmark('Cement', sheets, cutoff - 2 * day), null)
  for (const x of [
    'Power',
    'Auto Components',
    'Healthcare',
    'Software',
    'Fertilizers & Agrochemicals',
  ])
    assert.equal(benchmark(x, sheets, cutoff, company), null)
  assert.equal(benchmark('Automobiles', sheets, cutoff, company).tier, 'upstream')
  assert.equal(
    benchmark('Automobiles', sheets, cutoff, { facts: { sales: 100, materials: 10 } }),
    null,
  )
})
test('name, title, forward language, quantity and period are separate checks', () => {
  const best = reviewCall(pages)
  assert.equal(best.speaker, 'Neha Rao')
  assert.ok(best.matched && quantified(best))
  assert.ok(!quantified({ body: body.replace('next year', 'going forward') }))
  assert.ok(!identify([pages[0], 'Priya Das: ' + body], best).matched)
  assert.equal(reviewCall(['Analyst: Do you expect next year growth of 20%?']), null)
  assert.equal(reviewCall(['Neha Rao: We are not giving guidance on margins next year.']), null)
  const cost = (line) => findInput([pages[0], 'Neha Rao: ' + line], identify)
  assert.equal(cost('Our main raw material for these plants is copper.').key, 'copper')
  assert.equal(cost('We have no exposure to copper raw material costs.'), null)
  assert.equal(cost('We see India as the main driver of zinc consumption in the region.'), null)
  assert.equal(cost('Maize is a permitted feedstock for the sector in this period.'), null)
  assert.equal(
    reviewCall(['Neha Rao: We see sales this quarter were lower than our expectations.']),
    null,
  )
  assert.equal(cost('Our raw material costs reflect copper and zinc.'), null)
})
test('slides stay separate and supplemental prices require a matching header', () => {
  assert.equal(outlookSlide(['Disclaimer. Our revenue target is 10% in FY28.']), null)
  assert.equal(outlookSlide(['Sales outlook for FY28.']), null)
  assert.equal(outlookSlide(['Cover', 'Our revenue target is 10% in FY28.']).page, 2)
  const prices = [['Sep Oct Nov', 'Lead $/mt 1,400 1,500 1,540']]
  assert.equal(extraPrices(prices, '2026-11').lead.price, 1540)
  assert.deepEqual(extraPrices(prices, '2026-10'), {})
})
test('collectors resume after failures and quarantine changed PDFs', async (t) => {
  const { db, add, check } = fixture(t)
  add('id', isin, cutoff - 1)
  const queue = () => callQueue(db, [row, row], cutoff)
  assert.equal(queue().length, 1)
  const doc = queue()[0]
  assert.equal(
    await reviewDocument(db, doc, async () => {
      throw Error('read error')
    }),
    'retry',
  )
  assert.equal(callQueue(db, [row], Date.now()).length, 0)
  db.exec("insert into quotes values('id',0,'" + JSON.stringify({ hash: 'old' }) + "')")
  assert.equal(await reviewDocument(db, doc, async () => Buffer.from('replacement')), 'changed')
  assert.equal(queue().length, 0)
  assert.equal(check().after.guidance, 0)
  assert.equal(check().rows[0].factors.state, 'review')
})
test('new days reuse closed issuer windows', () => {
  const urls = (now) =>
    industryJobs(now, cutoff)
      .filter((j) => !j.mf)
      .map((j) => j.url)
  const a = urls(cutoff + day * 19)
  assert.ok(urls(cutoff + day * 20).filter((u) => !a.includes(u)).length <= 1)
})
