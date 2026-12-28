import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { speakerFor } from '../server/speakers.mjs'
test('Attribution requires an exact speaker label and a matching company title', () => {
  const quote = { page: 2, body: 'We expect a higher operating margin next quarter.' }
  const roster = 'Management team. Ms. Anna Brown, Chief Financial Officer.'
  const check = (line) => speakerFor([roster, line + quote.body], quote)
  assert.equal(check('Anna Brown: ').state, 'roster match')
  assert.equal(check('Alex Brown: ').state, 'unverified speaker')
  assert.notEqual(check('Anna Brown: Prior remarks. Analyst: ').state, 'roster match')
  assert.equal(check('No named label. ').state, 'unresolved')
  assert.equal(speakerFor([roster, 'Later document'], quote).state, 'text mismatch')
})
import { signalDB, ingest, eventKind, isTranscriptUrl, day } from '../server/signal-store.mjs'
import { book43, signalCSV } from '../server/signal-agent.mjs'
import { extractGuidance } from '../server/guidance.mjs'
import { importTape } from '../server/market-signal.mjs'
import { parseSheet } from '../server/pink.mjs'
import { priceFacts, peersFor, proxyFor, factorBank } from '../server/factors.mjs'
import { evaluate43, coverage } from '../server/rank43.mjs'
import { period } from '../server/nse.mjs'
const at = Date.parse('2026-12-18T12:00:00Z')
test('NSE records are dated, idempotent, reject future events and restrict transcript URLs', () => {
  const db = signalDB(':memory:')
  const m = {
    symbol: 'ABC',
    sm_isin: 'INE123456789',
    seq_id: 'a1',
    exchdisstime: '10-Nov-2025 23:56:00',
    attchmntText: 'Transcript of call',
    smIndustry: 'Tyres',
  }
  const add = () =>
    ingest(
      db,
      '2025-11-10',
      '2025-11-11',
      [m, { ...m, seq_id: 'b2', exchdisstime: '11-Nov-2025 16:00:00' }],
      Date.parse('2025-11-11T01:00:00Z'),
    )
  try {
    assert.equal(add(), 1)
    assert.equal(add(), 0)
    assert.equal(db.prepare('select count(*) n from sectors').get().n, 1)
    assert.equal(db.prepare('select stamp from signals').get().stamp, Date.parse('2025-11-10T18:26:00Z'))
    assert.equal(isTranscriptUrl('https://nsearchives.nseindia.in/corporate/call.pdf'), true)
    assert.equal(isTranscriptUrl('https://nsearchives.nseindia.in.evil.com/corporate/call.pdf'), false)
    assert.equal(eventKind('Fire incident, disruption of production'), 'disruption')
    assert.notEqual(eventKind('Income Tax penalty order received'), 'orders')
  } finally {
    db.close()
  }
})
test('Guidance is a review candidate with topic and page, questions and disclaimers are excluded', () => {
  const x = extractGuidance([
    'Do you expect a 40% margin next year? Our outlook disclaimer covers margin uncertainty.',
    'We expect operating margins to improve to 8% next year.',
  ])
  assert.equal(x.length, 1)
  assert.equal(x[0].page, 2)
  assert.equal(x[0].topic, 'margin')
  assert.equal(x[0].numeric, true)
  assert.equal(x[0].direction, 1)
})
test('Monthly release lag excludes lookahead, revision dates and stale proxies', () => {
  const titles = ['Cotton', 'Copper', 'Rubber, TSR20', 'Gold', 'Iron ore']
  const page = [
    'World Bank Commodities Price Data (The Pink Sheet)',
    'Jan-Dec Apr-Jun Sep Oct Nov',
    '2-Dec-2026',
    ...titles.map((k) => k + ' $/mt 10 11 90 100 108'),
  ]
  const sheet = parseSheet([page], 'sample')
  assert.equal(sheet.month, '2026-11')
  assert.equal(sheet.stamp, Date.parse('2026-12-03T00:00:00Z'))
  assert.equal(proxyFor('Tyres', [sheet], sheet.stamp - 1), null)
  assert.equal(proxyFor('Tyres', [sheet], sheet.stamp + 60 * day), null)
  assert.equal(proxyFor('Software', [sheet], sheet.stamp), null)
  assert.ok(Math.abs(proxyFor('Tyres', [sheet], sheet.stamp).move - 20) < 1e-8)
  assert.throws(() => parseSheet([page.slice(1)], 'fake'))
})
test('Price windows skip implausible jumps, incomplete archive dates and late observations', () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({
    day: new Date(Date.parse('2026-10-02') + 7 * i * day).toISOString().slice(0, 10),
    close: 100 + i,
    turnover: 200,
  }))
  const time = Date.parse(rows.at(-1).day)
  assert.equal(priceFacts(rows, time, 0).to, rows.at(-2).day)
  rows[2].close = 4
  assert.equal(priceFacts(rows, time, 0), null)
  const db = signalDB(':memory:')
  try {
    assert.throws(
      () =>
        importTape(
          db,
          '2026-12-25',
          'SYMBOL, SERIES, DATE1, CLOSE_PRICE, TURNOVER_LACS\nABC, EQ, 24-Dec-2026, 9, 1, 1, 1, 1, 1, 12, 100, 100',
        ),
      /Incomplete/,
    )
    assert.equal(db.prepare('select count(*) n from tape').get().n, 0)
  } finally {
    db.close()
  }
})
test('Sector pressure excludes the issuer and requires three peers', () => {
  const row = (i) => ({
    code: String(i),
    repeat: i,
    cost: { inputs: i, staff: i },
    yearCost: { inputs: 0, staff: 0 },
    past: [
      { isin: String(i), ticker: 'C' + i, published: '2025-11-01', facts: { sales: 100 } },
      null,
      null,
      null,
      { published: '2024-11-01', facts: { sales: 80 } },
    ],
  })
  const rows = [1, 2, 3, 200].map(row)
  assert.equal(peersFor(row(200), rows.slice(1)), null)
  const p = peersFor(row(200), rows)
  assert.deepEqual(p.members, ['C1', 'C2', 'C3'])
  assert.equal(p.margin, -2)
  assert.equal(p.inputs, 2)
})
function reports(first, count) {
  const rows = []
  for (let i = first; i < first + count; i++)
    for (let j = 0; j < 21; j++) {
      const end = period('2021-09-30', j)
      rows.push({
        code: String(i),
        ticker: 'C' + i,
        isin: 'INE' + i + '111',
        basis: 'consolidated',
        end,
        margin: 14 + Math.cos(i + j) * 4,
        facts: { sales: 100 + j, finance: 1, staff: 10 },
        link: 'exchange/' + i + '/' + end,
        published: new Date(Date.parse(end) + day * 26).toISOString(),
      })
    }
  return rows
}
test('Changing held outcomes and adding future announcements cannot influence earlier predictions', () => {
  const db = signalDB(':memory:')
  try {
    const train = reports(500000, 16),
      held = reports(600000, 9)
    const a = evaluate43(train, db, at, held)
    assert.ok(a.settled.length > 20)
    const changed = held.map((r) => (r.end === '2026-09-30' ? { ...r, margin: r.margin + 40 } : r))
    ingest(
      db,
      '2026-12-15',
      '2026-12-15',
      [
        {
          symbol: 'C600000',
          sm_isin: 'INE600000111',
          an_dt: '15-Dec-2026 15:00:00',
          desc: 'capacity addition',
        },
      ],
      at,
    )
    const b = evaluate43(train, db, at, changed)
    assert.deepEqual(
      a.settled.map((r) => r.risk),
      b.settled.map((r) => r.risk),
    )
    assert.notDeepEqual(
      a.settled.map((r) => r.observed),
      b.settled.map((r) => r.observed),
    )
    assert.equal(coverage(b.open).news, 0)
  } finally {
    db.close()
  }
})
test('4.3 ledger captures once and never replaces a released original', () => {
  const db = new DatabaseSync(':memory:')
  const rows = Array.from({ length: 41 }, (_, i) => ({
    code: String(i),
    ticker: 'S' + i,
    isin: 'I' + i,
    cutoff: at - day,
    observed: null,
    target: '2026-12-31',
    threshold: 10,
    ranks: { risk: i + 1 },
    factors: { stamp: at - day },
  }))
  try {
    const first = book43(db, rows, [], at)
    const x = {
      ...rows[0],
      margin: 9,
      end: rows[0].target,
      basis: 'consolidated',
      published: '2027-01-24T12:00:00Z',
      link: 'reported',
      facts: { sales: 200 },
    }
    const later = Date.parse('2027-02-14')
    assert.equal(book43(db, [], [{ ...x, revised: true }], later)[0].observed, null)
    assert.equal(book43(db, [], [{ ...x, isin: 'mismatch' }], later)[0].observed, null)
    const a = book43(
      db,
      rows.map((r) => ({ ...r, threshold: 1 })),
      [x],
      later,
    )
    assert.equal(a[0].observed, true)
    assert.equal(a[0].threshold, first[0].threshold)
    // On a cold restart the archive reader can be blocked by a writer.
    // Reopening only the signal ledger must recover pending and settled cases.
    assert.equal(signalCSV(book43(db, [], [], later)), signalCSV(a))
    assert.equal(book43(db, [], [{ ...x, margin: 20 }], later)[0].actual, 9)
    assert.match(signalCSV(a), /reported/)
  } finally {
    db.close()
  }
})
