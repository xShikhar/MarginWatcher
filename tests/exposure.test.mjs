import { test } from 'node:test'
import assert from 'node:assert/strict'
import { signalDB, day } from '../server/signal-store.mjs'
import {
  exposureTables,
  indexAnnual,
  queueSource,
  annualItems,
  costPassages,
  rankPassages,
  reportLink,
} from '../server/exposure.mjs'
import { sourceBook, eligibleDocs, classifyHit } from '../server/source-book.mjs'
import { workQueue } from '../server/exposure-worker.mjs'
import { enabled, costProfile, costFeatures } from '../research/model45.mjs'
const target = {
  ticker: 'ABC',
  issuer: 'ABC Industries Limited',
  isin: 'INE089A01031',
  published: '2026-10-25',
  cutoff: Date.parse('2026-12-09T18:29:59.999Z'),
}
const url = 'https://nsearchives.nseindia.in/annual_reports/AR_12000_ABC_2025_2026_A_111222.pdf'
const row = {
  companyName: 'ABC Industries Ltd.',
  submission_type: 'New',
  disseminationDateTime: '14-JUL-2026 18:28:48',
  fileName: url,
}
const annual = annualItems([row], target, target.cutoff)[0]
const call = {
  link: 'https://nsearchives.nseindia.in/corporate/ABC_Call.pdf',
  kind: 'call',
  ticker: 'ABC',
  name: target.issuer,
  isin: target.isin,
  stamp: target.cutoff - 1,
}
const evidence = 'We procure natural rubber as our main raw material from certified growers.'
test('annual report identity, original status, date, domain and filename must agree', () => {
  assert.equal(annual.stamp, Date.parse('2026-07-14T12:58:48Z'))
  for (const patch of [
    { companyName: 'Different Issuer' },
    { submission_type: 'Revised' },
    { fileName: url.replace('ABC', 'ABCD') },
    { disseminationDateTime: '14-JUL-2026' },
    { disseminationDateTime: '10-DEC-2026 00:00:00' },
  ])
    assert.equal(annualItems([{ ...row, ...patch }], target, target.cutoff).length, 0)
  assert.ok(!reportLink(url.replace('nseindia.in', 'nseindia.in.example.com'), 'ABC'))
  assert.ok(!reportLink(url.replace('.pdf', '.zip'), 'ABC'))
})
test('future reports, stale sources, older superseded reports and unmatched calls are excluded', () => {
  const docs = [
    annual,
    call,
    { ...annual, stamp: annual.stamp - 3 * day },
    { ...annual, stamp: target.cutoff + 1 },
    { ...call, isin: 'different' },
    { ...call, stamp: Date.parse(target.published) - 1 },
  ]
  assert.deepEqual(eligibleDocs(docs, target, target.cutoff), [call, annual])
  assert.deepEqual(eligibleDocs([annual], target, annual.stamp + 456 * day), [])
})
test('only roster matches can provide call evidence and context cannot establish a purchase', async () => {
  assert.equal(costPassages(['Asha Raman: ' + evidence], 'call').length, 0)
  const passages = costPassages(
    ['Asha Raman - Chief Financial Officer', 'Asha Raman: ' + evidence],
    'call',
  )
  assert.equal(passages[0].speaker, 'Asha Raman')
  assert.equal(
    costPassages(['Our customers purchase natural rubber as a raw material for tyres.'], 'annual')
      .length,
    0,
  )
  const model = {
    run: async ({ q, docs }) => ({
      passages: docs.map((x) => ({ key: x.key, score: q.startsWith('Our company') ? 0.8 : 0.25 })),
    }),
  }
  const [best] = await rankPassages(passages, model)
  const [mixed] = await rankPassages(
    [
      {
        ...passages[0],
        body: 'We procure natural rubber as our main raw material for the manufacture of tyres.',
      },
    ],
    model,
  )
  assert.equal(
    mixed.direct,
    false,
    'A sentence also describing production remains visible as context',
  )
  assert.equal(best.body, evidence)
  assert.equal(classifyHit(best).direct, true)
  for (const text of [
    'Our procurement of gold is through a loan from a bank.',
    'We procure gold for a hedged contract.',
    'Some of our staff work in a local gold market.',
  ])
    assert.equal(classifyHit({ ...best, body: text }).direct, false)
  assert.equal(classifyHit({ ...best, keys: ['gold', 'copper'] }).direct, false)
  assert.equal(
    classifyHit({
      ...best,
      body: 'This amount relates to membership fees for our steel suppliers.',
    }),
    null,
  )
  assert.deepEqual(
    await rankPassages(passages, { run: async () => ({ passages: [{ key: 0, score: 0.12 }] }) }),
    [],
  )
})
test('document worker resumes the eligible queue, keeps retries bounded and exposes source pages', (t) => {
  const db = signalDB(':memory:')
  exposureTables(db)
  t.after(() => db.close())
  queueSource(db, annual)
  queueSource(db, annual)
  db.prepare('insert into signals values(?,?,?,?,?,?,?,?)').run(
    'doc',
    call.ticker,
    call.isin,
    call.stamp,
    'transcript',
    call.link,
    'call',
    'index',
  )
  const work = workQueue(db, [target], target.cutoff)
  assert.equal(work.calls.length, 1)
  assert.equal(work.annual.length, 1)
  db.prepare('update docs45 set state=?,pages=120,payload=?,hash=? where link=?').run(
    'evidence',
    JSON.stringify([
      { body: evidence, keys: ['rubber, tsr20'], direct: true, relevance: 0.25, page: 44 },
    ]),
    'h',
    url,
  )
  db.prepare("update docs45 set state='retry',retry=? where kind='call'").run(target.cutoff + day)
  assert.equal(workQueue(db, [target], target.cutoff).calls.length, 0)
  assert.equal(workQueue(db, [target], target.cutoff + day).calls.length, 1)
  const latest = sourceBook(db)
  const price = {
    stamp: target.cutoff - day,
    products: { 'rubber, tsr20': { price: 200, move: 1 } },
    url: 'sheet',
  }
  assert.equal(latest(target, target.cutoff, [price]).hits[0].price.move, 1)
  assert.equal(
    latest(target, target.cutoff, [{ ...price, stamp: target.cutoff + 1 }]).hits[0].price,
    null,
  )
  assert.equal(latest(target, target.cutoff).hits[0].page, 44)
})
test('AI feature requires enough earlier issuers and reports and cost peers cannot include self', () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({ text: [0, null], code: String(i % 12) }))
  assert.ok(enabled(rows, 0))
  assert.ok(
    !enabled(rows.slice(1), 0) &&
      !enabled(rows, 1) &&
      !enabled(
        rows.map((x) => ({ ...x, code: 'A' })),
        0,
      ),
  )
  const report = (staff) => ({
    isin: 'ABC',
    facts: { staff, materials: 32, sales: 100, other: 10 },
  })
  const r = costProfile({ code: 'A', past: [report(16), report(13), null, report(12), report(11)] })
  const peers = Array.from({ length: 5 }, (_, i) => ({
    ...r,
    isin: String(i),
    code: String(i),
    change: [0, null, null, 1, null, 0],
  }))
  assert.equal(costFeatures(r, peers)[21], 2)
  assert.equal(costFeatures(r, [...peers.slice(0, 4), r])[21], 0)
  assert.ok(costFeatures(r, []).every(Number.isFinite))
})
