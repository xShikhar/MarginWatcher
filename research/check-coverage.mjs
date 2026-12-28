// Read-only live audit. Recompute the evidence intersections without using the worker's counts.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { csv } from '../src/finance.ts'
import { digest } from '../server/exchange.mjs'
const base = (process.env.TEST_URL || 'http://127.0.0.1:4173').replace(/\/$/, '')
async function read(p) {
  const res = await fetch(base + '/api/v1/' + p)
  assert.equal(res.status, 200, p)
  return res
}
let data
for (let attempt = 0; attempt < 30; attempt++) {
  data = await (await read('signals')).json()
  if (data.review && data.rows?.length) break
  await new Promise((ok) => setTimeout(ok, 2000))
}
const { rows, review } = data
assert.ok(review?.rows?.length, JSON.stringify(data.issues))
assert.equal(review.unavailable, 0, 'Some archived reports cannot be reconciled')
assert.equal(rows.length, review.rows.length)
assert.equal(rows.length, new Set(rows.map((x) => x.code)).size)
assert.equal(rows.length, new Set(rows.map((x) => x.ranks.risk)).size)
const flags = (r, prices) => {
  const f = r.factors,
    g = f.guidance,
    p = f.pressure,
    c = f.commodity,
    m = Boolean(prices || f.count)
  const four = Boolean(g && p && c && m),
    matched = r.attribution?.state === 'roster match'
  const industryFour = four && matched && c.tier !== 'upstream'
  return {
    sector: !!f.sector,
    commodity: !!c,
    pressure: !!p,
    guidance: !!g,
    market: m,
    news: !!f.count,
    matched,
    four,
    matchedFour: four && matched,
    industryFour,
    exactFour: industryFour && !r.viaIssuer && !p.issuerPeers && !r.shared?.length,
    shared: Boolean(r.shared?.length),
    costComparison: !!r.comparison,
    watchCost: !!r.comparison?.watch,
    costAndMargin: !!r.comparison?.pressure,
    sourceHits: Boolean(r.sources?.hits.length),
    directHits: Boolean(r.sources?.hits.some((h) => h.direct)),
    reviewedCalls: Boolean(
      r.sources?.documents.some(
        (d) => d.kind === 'call' && ['no match', 'evidence'].includes(d.state),
      ),
    ),
    reviewedReports: Boolean(
      r.sources?.documents.some(
        (d) => d.kind === 'annual' && ['no match', 'evidence'].includes(d.state),
      ),
    ),
    mentioned: c?.tier === 'mentioned',
    indirect: c?.tier === 'upstream',
    quantified: !!r.quantified,
  }
}
const pairs = rows.map((row, i) => {
  const r = review.rows[i],
    f = r.factors,
    c = f.commodity,
    p = f.pressure,
    g = f.guidance
  assert.equal(r.code, row.code)
  assert.ok(row.cutoff <= row.captured)
  for (const v of [
    f,
    f.guidance,
    f.commodity,
    r.classification,
    r.proxyLabel,
    p,
    r.deck,
    r.callSource,
    ...(r.sources?.documents || []),
    ...(r.sources?.hits || []),
    ...(r.sources?.hits.map((h) => h.price) || []),
    r.costPrior,
    ...f.news,
    row.factors,
  ]) {
    if (v)
      assert.ok(
        Number.isFinite(v.stamp) && v.stamp <= row.cutoff,
        row.ticker + ' invalid publication time',
      )
  }
  if(r.sources){
    for (const hit of r.sources.hits){
      const source=r.sources.documents.find(d=>d.link===hit.link && d.stamp===hit.stamp)
      assert.ok(source?.hash && source.kind===hit.kind && hit.page>=1 && hit.page<=source.pages)
      assert.ok(hit.kind!=='call'||hit.speaker)
      assert.ok(!hit.direct || (!hit.caution && hit.keys.length===1 && hit.relevance>=0.04))
      assert.ok(!hit.price || (hit.direct && hit.price.price>0 && hit.price.stamp<=row.cutoff))
    }
  }
  if (p) {
    assert.ok(
      p.n >= 3 && p.members.length === p.n && !p.members.includes(row.ticker),
      row.ticker + ' invalid group',
    )
    assert.equal(new Set(p.members).size, p.n)
  }
  if (g) assert.ok(g.page > 0 && g.link.startsWith('https://'))
  if (r.viaIssuer) assert.ok(r.issuerProof.source && r.issuerProof.isin !== row.isin)
  if (c)
    assert.ok(c.price > 0 && c.previous > 0 && c.base > 0 && c.page > 0 && Number.isFinite(c.move))
  const before = flags(row, row.factors.prices),
    after = flags(r, row.factors.prices)
  const missing = ['commodity', 'guidance', 'pressure', 'market'].filter((k) => !after[k])
  if (r.comparison) {
    const { members, company, peer, gap, watch } = r.comparison
    assert.ok(members.length >= 3 && members.every((k) => p.members.includes(k)))
    assert.ok(Math.abs(company - peer - gap) < 1e-8)
    assert.equal(watch, company > 0 && gap >= 1)
    assert.ok(Math.abs(r.comparison.current - r.comparison.previous - company) < 1e-8)
    assert.equal(r.comparison.pressure, watch && row.repeat >= 2 && -row.repeat < p.margin)
    assert.equal(+r.costPrior.end.slice(0, 4) + 1, +row.end.slice(0, 4))
    assert.equal(r.costPrior.end.slice(4), row.end.slice(4))
  }
  const action = r.shared?.length
    ? 'Check group scope'
    : after.watchCost
      ? 'Inspect rising cost against peers'
      : after.four
        ? !after.matched
          ? 'Check speaker'
          : after.indirect
            ? 'Check indirect benchmark'
            : !after.exactFour
              ? 'Check issuer links'
              : 'Review call and exposure'
        : !after.guidance && r.deck?.lead
          ? 'Check presentation target'
          : !after.guidance && f.state === 'review'
            ? 'Check original transcript'
            : !after.commodity && r.driver
              ? 'Inspect reported cost change'
              : !after.sector
                ? 'Verify industry'
                : !after.pressure
                  ? 'Check peer availability'
                  : !after.guidance
                    ? 'Check company disclosures'
                    : 'Check market evidence'
  const entry = {
    ticker: row.ticker,
    ai_cost_materials: r.sources?.hits.map((h) => h.keys.join(' / ')).join(' | '),
    ai_direct_candidate: after.directHits,
    ai_cost_documents: r.sources?.hits.map((h) => h.link + '#page=' + h.page).join(' | '),
    annual_report: r.sources?.documents.find((d) => d.kind === 'annual')?.link,
    annual_status: r.sources?.documents.find((d) => d.kind === 'annual')?.state,
    bse_code: row.code,
    saved_rank: row.ranks.risk,
    quarter: row.target,
    cutoff_utc: new Date(row.cutoff).toISOString(),
    action,
    saved_four: before.four,
    rechecked_four: after.four,
    speaker_and_four: after.matchedFour,
    strict_four: after.exactFour,
    shared_with: r.shared?.join(' '),
    other_call_url: r.callSource?.link,
    other_call_issuer_match: r.callSource?.viaIssuer,
    missing: missing.join(' | '),
    saved_industry: row.factors.sector,
    industry: f.sector,
    source: r.classification?.type,
    industry_url: f.industrySource,
    industry_conflict: r.conflict,
    saved_proxy: row.factors.commodity?.name,
    proxy: c?.name,
    proxy_basis: c?.tier,
    commodity_industry: r.proxyLabel?.sector,
    proxy_industry_url: r.proxyLabel?.source,
    price_pct: c?.move,
    price_month: c?.month,
    price_url: c?.link,
    price_page: c?.page,
    mention_url: c?.input?.link,
    mention_page: c?.input?.page,
    saved_peers: row.factors.pressure?.n,
    peer_count: p?.n,
    peer_issuer_matches: p?.issuerPeers,
    peer_margin_change_pp: p?.margin,
    peer_inputs_change_pp: p?.inputs,
    peer_staff_change_pp: p?.staff,
    peer_symbols: p?.members.join(' '),
    saved_call: row.factors.state,
    call: f.state,
    topic: g?.topic,
    matched: after.matched,
    speaker: r.attribution?.speaker,
    title: r.attribution?.title,
    dated_number: after.quantified,
    transcript: g?.link,
    page: g?.page,
    slide_status: r.deck?.state,
    presentation: r.deck?.link,
    lead_page: r.deck?.lead?.page,
    slide_issuer_match: r.deck?.viaIssuer,
    prices_through: row.factors.prices?.to,
    price_source: row.factors.prices?.link,
    saved_notices: row.factors.count,
    notices: f.count,
    latest_notice: f.news[0]?.link,
    cost_driver: r.driver?.name,
    cost_effect_pp: r.driver?.pp,
    comparison_line: r.comparison?.label,
    cost_now_per_100: r.comparison?.current,
    cost_prior_per_100: r.comparison?.previous,
    margin_change_pp: -row.repeat,
    cost_up_margin_down: after.costAndMargin,
    expense_change_pp: r.comparison?.company,
    peer_expense_change_pp: r.comparison?.peer,
    cost_gap_pp: r.comparison?.gap,
    rising_above_peers: after.watchCost,
    comparison_members: r.comparison?.members.join(' '),
    isin: row.isin,
    alternate_isin: r.issuerProof?.isin,
    issuer_check: r.issuerProof?.source,
    blocked: r.blocked,
    filing: row.source,
    prior_cost_filing: r.costPrior?.link,
    trigger_reference: row.reference,
    open: base + '/#history/signals/' + row.code,
  }
  return { entry, before, after }
})
const count = (fn) => pairs.filter(fn).length
const changes = {}
for (const key of Object.keys(pairs[0].before)) {
  for (const view of ['before', 'after'])
    assert.equal(
      count((x) => x[view][key]),
      review[view][key],
      view + ' ' + key,
    )
  changes[key] = {
    added: count((x) => x.after[key] && !x.before[key]),
    lost: count((x) => !x.after[key] && x.before[key]),
  }
}
const group = (fn) =>
  Object.fromEntries(
    [...Map.groupBy(pairs, fn)].map(([k, v]) => [k, v.length]).sort((a, b) => b[1] - a[1]),
  )
const audit = {
  at: new Date(data.at).toISOString(),
  target: rows[0].target,
  cutoff: new Date(rows[0].cutoff).toISOString(),
  lockedCSV: digest(await (await read('signals.csv')).text()),
  before: review.before,
  after: review.after,
  changes,
  callsAtCapture: group((x) => x.entry.saved_call),
  callsNow: group((x) => x.entry.call),
  gaps: group((x) => x.entry.missing || 'complete'),
  sources: group((x) => x.entry.source || 'unavailable'),
  commodityBasis: group((x) => x.entry.proxy_basis || 'unavailable'),
  matchedWithFourAndFigure: count((x) => x.after.four && x.after.quantified),
  strictWithFigure: count((x) => x.after.exactFour && x.after.quantified),
  peersWithCost: count(
    (x) => x.entry.peer_staff_change_pp != null || x.entry.peer_inputs_change_pp != null,
  ),
  blockedDocuments: pairs.reduce((s, x) => s + x.entry.blocked, 0),
  noProxyWithCostComparison: count((x) => !x.after.commodity && x.after.costComparison),
  noProxyWithCostAlert: count((x) => !x.after.commodity && x.after.watchCost),
  categoryConflicts: count((x) => x.entry.industry_conflict),
  collectorIssues: data.issues,
}
console.log(JSON.stringify(audit))
if (process.argv[2]) {
  const out = process.argv[2]
  mkdirSync(out, { recursive: true })
  const keys = Object.keys(pairs[0].entry)
  writeFileSync(
    join(out, 'MarginWatch-Coverage.csv'),
    csv([
      keys,
      ...pairs
        .sort((a, b) => a.entry.saved_rank - b.entry.saved_rank)
        .map((x) => keys.map((k) => x.entry[k])),
    ]),
  )
  writeFileSync(join(out, 'MarginWatch-Coverage.json'), JSON.stringify(audit, null, 2) + '\n')
}
