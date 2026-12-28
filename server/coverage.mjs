import { day } from './signal-store.mjs'
import { period } from './nse.mjs'
import { firstReports } from './indian-model.mjs'
import { peersFor } from './factors.mjs'
import { costBridge } from './monitor42.mjs'
import { sameIssuer, forwardLanguage } from './call-review.mjs'
import { ownInput } from './inputs.mjs'
import { sourceBook } from './source-book.mjs'
import { equityId } from './industry.mjs'

// These are screening hypotheses, not company-specific procurement data.
// Do not use one blanket fuel proxy for utilities or all transport providers.
const rules = [
  [/tyres/i, 'rubber, tsr20', 'Natural rubber is a tyre input.'],
  [/cement/i, 'coal, australia', 'Thermal fuel for kilns. Check fuel mix.'],
  [
    /cables|electrical equipment|electronic|compressors|airconditioners/i,
    'copper',
    'Conductors, wiring or motors.',
  ],
  [/^aluminium$/i, 'aluminum', 'Metal output price, not a cost.', -1],
  [/^sugar$/i, 'sugar, world', 'Sugar output price, not a cost.', -1],
  [/oil exploration/i, 'crude oil, brent', 'Oil exploration industry selling price benchmark.', -1],
  [/refiner|petroleum products|lubricant/i, 'crude oil, brent', 'Refining or lubricant feedstock.'],
  [
    /plastic|synthetic|paints|chemicals - organic/i,
    'crude oil, brent',
    'Petrochemical feedstock benchmark.',
  ],
  [
    /^chemicals & petrochemicals$/i,
    'crude oil, brent',
    'Broad feedstock comparison only. Confirm petrochemical use.',
    1,
    'upstream',
  ],
  [/^shipping$/i, 'crude oil, brent', 'Fuel benchmark. Check the share of shipping operations.'],
  [
    /steel and steel products|^ferrous metals$|castings/i,
    'iron ore',
    'Upstream steel input. Ore prices and purchased steel can diverge.',
    1,
    'upstream',
  ],
  [
    /cotton|textile products|textiles & apparels/i,
    'cotton',
    'Cotton fibre benchmark. Check blend and sourcing.',
  ],
  [
    /^fertili[sz]ers?$/i,
    'liquefied natural gas, japan',
    'Gas feedstock benchmark. Check gas-based production.',
  ],
  [/gems|jewellery/i, 'gold', 'Gold stock replacement cost. Check the share of jewellery.'],
  [/personal care/i, 'palm oil', 'Oil-derived surfactant benchmark.', 1, 'upstream'],
  [
    /^automobiles|construction vehicles|^bearings$/i,
    'iron ore',
    'Upstream steel benchmark for vehicles. Ore is several stages removed from purchased metal.',
    1,
    'upstream',
  ],
  [
    /^construction$/i,
    'iron ore',
    'Upstream structural steel benchmark. Check contract pass-through.',
    1,
    'upstream',
  ],
]
export function benchmark(industry, sheets, cutoff, report) {
  const rule = rules.find(([re]) => re.test(industry || ''))
  if (!rule) return null
  const [, key, why, sign = 1, tier = 'industry'] = rule
  const f = report?.facts
  const spend = (f?.materials || 0) + (f?.purchases || 0)
  if (tier === 'upstream' && !(f?.sales > 0 && spend / f.sales >= 0.15)) return null
  const sheet = sheets.find(
    (s) => s.stamp <= cutoff && s.stamp >= cutoff - 58 * day && s.products[key],
  )
  if (!sheet) return null
  return {
    ...sheet.products[key],
    link: sheet.url,
    month: sheet.month,
    stamp: sheet.stamp,
    sign,
    why,
    tier,
    industry,
  }
}
const canon = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/\b(?:ltd|limited)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
export function aliasOK(report, item, cutoff) {
  const name = canon(report.issuer)
  return (
    equityId(item.isin) &&
    equityId(report.isin) &&
    sameIssuer(report.isin, item.isin) &&
    item.symbol === report.ticker &&
    item.stamp <= cutoff &&
    name.length >= 3 &&
    name === canon(item.name)
  )
}
function peerRow(head, year, sector) {
  const inputs = ['materials', 'purchases', 'inventory'].filter((k) =>
    [head, year].every((v) => Number.isFinite(v.facts[k])),
  )
  const cost = (r) => ({
    inputs: inputs.length
      ? (100 * inputs.reduce((v, k) => v + r.facts[k], 0)) / r.facts.sales
      : null,
    staff: Number.isFinite(r.facts.staff) ? (100 * r.facts.staff) / r.facts.sales : null,
  })
  return {
    code: head.code,
    sector,
    past: [head, null, null, null, year],
    repeat: year.margin - head.margin,
    cost: cost(head),
    yearCost: cost(year),
  }
}
const groupKey = (label) => label.type + '|' + label.sector
// Compare the identical statement line across the same two periods. Do not fill
// absent expense lines with zero, or compare different bundles of input costs.
export function compareCosts(head, prior, others) {
  if (!prior) return null
  const options = []
  for (const [key, label] of Object.entries({
    staff: 'Staff costs',
    materials: 'Materials',
    purchases: 'Purchases for resale',
    depreciation: 'Depreciation',
    other: 'Other expenses',
  })) {
    const move = (x, y) => {
      if (
        ![x, y].every(
          (v) => v?.facts.sales > 0 && Number.isFinite(v.facts[key]) && v.facts[key] >= 0,
        )
      )
        return null
      return 100 * (x.facts[key] / x.facts.sales - y.facts[key] / y.facts.sales)
    }
    const company = move(head, prior)
    if (company === null) continue
    const sample = others
      .filter((v) => v.code !== head.code && v.past[0].isin !== head.isin)
      .map((v) => ({ ticker: v.past[0].ticker, value: move(v.past[0], v.past[4]) }))
      .filter((v) => v.value !== null)
      .sort((a, b) => a.value - b.value)
    const n = sample.length
    if (n < 3) continue
    const peer = (sample[Math.floor((n - 1) / 2)].value + sample[Math.floor(n / 2)].value) / 2
    const gap = company - peer
    options.push({
      key,
      label,
      company,
      peer,
      gap,
      members: sample.map((v) => v.ticker),
      watch: company > 0 && gap >= 1,
    })
  }
  return (
    options.sort(
      (a, b) => Number(b.watch) - Number(a.watch) || Math.abs(b.gap) - Math.abs(a.gap),
    )[0] || null
  )
}
function prepare(db, records, cutoff, end) {
  const index = db.prepare(
    'SELECT isin,symbol,stamp,name,idx FROM issuer44 WHERE symbol=? AND stamp<=? ORDER BY stamp DESC',
  )
  const direct = db.prepare(
    'SELECT sector,stamp,idx,isin FROM sectors WHERE symbol=? AND stamp<=? ORDER BY stamp DESC',
  )
  const funds = db.prepare(
    'SELECT l.sector,p.stamp,l.page,p.link FROM labels44 l JOIN pf44 p USING(link) WHERE l.isin=? AND p.stamp BETWEEN ? AND ? ORDER BY p.stamp DESC,p.link',
  )
  const originals = firstReports(records, cutoff)
  const year = period(end, -4)
  const prior = new Map(originals.filter((r) => r.end === year).map((r) => [r.code, r]))
  const labels = new Map(),
    groups = new Map()
  for (const r of originals) {
    if (r.end !== end) continue
    const aliases = index
      .all(r.ticker, cutoff)
      .filter((a) => a.isin !== r.isin && aliasOK(r, a, cutoff))
    // No ambiguous secondary identifier is accepted.
    const alias = new Set(aliases.map((a) => a.isin)).size === 1 ? aliases[0] : null
    const legacy = direct.all(r.ticker, cutoff).filter((x) => x.stamp >= cutoff - 370 * day)
    const field =
      legacy.find((h) => h.isin === r.isin) || legacy.find((h) => h.isin === alias?.isin)
    const pf = funds.all(r.isin, cutoff - 110 * day, cutoff)
    const conflict = new Set(pf.map((x) => x.sector)).size > 1
    const labelsFor = []
    if (pf.length && !conflict) {
      const { link, sector, page, stamp } = pf[0]
      labelsFor.push({
        type: 'Fund filing',
        sector,
        stamp,
        source: link + '#page=' + page,
        documents: pf.length,
      })
    }
    if (field && !/^(miscellaneous|diversified|trading)$/i.test(field.sector)) {
      labelsFor.push({
        type: 'NSE industry',
        sector: field.sector,
        stamp: field.stamp,
        source: field.idx,
        viaIssuer: field.isin !== r.isin,
      })
    }
    const y = prior.get(r.code)
    const prev = y?.ticker === r.ticker && y?.isin === r.isin ? y : null
    labels.set(r.link, { labelsFor, alias, conflict, r, prev })
    if (!prev) continue
    for (const field of labelsFor) {
      const k = groupKey(field)
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k).push(peerRow(r, prev, field))
    }
  }
  return { labels, groups }
}
const isFour = (f) => Boolean(f.commodity && f.guidance && f.pressure && (f.prices || f.count))
export function quantified(g) {
  const body = g?.body || ''
  return (
    /\b(?:we (?:\w+ ){0,2}(?:expect\w*|target\w*|anticipate\w*|aim\w*|forecast\w*|plan\w*|guide|reiterate\w*)|our (?:\w+ ){0,2}(?:target|outlook|guidance))\b/i.test(
      body,
    ) &&
    /\b(?:FY\s*['’]?(?:20)?\d{2}|(?:next|this|coming) (?:year|quarter)|second half|[QH][1-4]\s*FY)/i.test(
      body,
    ) &&
    /\d[\d,.]*\s*(?:%|percent\b|basis points\b|bps\b|crores?\b)/i.test(body) &&
    !/\?|no guidance|not (?:giving|providing|expecting)|withdraw\w*|do not/i.test(body)
  )
}
export function totals(rows) {
  const n = (check) => rows.filter((r) => check(r.factors, r)).length
  return {
    companies: rows.length,
    sector: n((f) => f.sector),
    commodity: n((f) => f.commodity),
    indirect: n((f) => f.commodity?.tier === 'upstream'),
    guidance: n((f) => f.guidance),
    matched: n((_, r) => r.attribution?.state === 'roster match'),
    quantified: n((_, r) => r.quantified),
    shared: n((_, r) => r.shared?.length),
    pressure: n((f) => f.pressure),
    market: n((f) => f.prices || f.count),
    news: n((f) => f.count),
    four: n(isFour),
    matchedFour: n((f, r) => isFour(f) && r.attribution?.state === 'roster match'),
    industryFour: n(
      (f, r) =>
        isFour(f) && r.attribution?.state === 'roster match' && f.commodity.tier !== 'upstream',
    ),
    exactFour: n(
      (f, r) =>
        isFour(f) &&
        !r.viaIssuer &&
        !r.shared?.length &&
        !f.pressure?.issuerPeers &&
        r.attribution?.state === 'roster match' &&
        f.commodity.tier !== 'upstream',
    ),
    pending: n((f) => f.state === 'pending'),
    noTranscript: n((f) => f.state === 'no transcript'),
    slides: n((_, r) => r.deck),
    slideLeads: n((_, r) => r.deck?.lead),
    mentioned: n((f) => f.commodity?.tier === 'mentioned'),
    drivers: n((_, r) => r.driver),
    sourceHits: n((_, r) => r.sources?.hits?.length),
    directHits: n((_, r) => r.sources?.hits?.some((h) => h.direct)),
    reviewedReports: n((_, r) =>
      r.sources?.documents?.some(
        (d) => d.kind === 'annual' && ['no match', 'evidence'].includes(d.state),
      ),
    ),
    reviewedCalls: n((_, r) =>
      r.sources?.documents?.some(
        (d) => d.kind === 'call' && ['no match', 'evidence'].includes(d.state),
      ),
    ),
    costComparison: n((_, r) => r.comparison),
    watchCost: n((_, r) => r.comparison?.watch),
    costAndMargin: n((_, r) => r.comparison?.pressure),
    issuerLinks: n((_, r) => r.viaIssuer),
    blocked: n((_, r) => r.blocked),
  }
}
const title = (s) =>
  s
    ?.replace(
      /chief(operating|financial|executive|technology|technical)officer/i,
      'Chief $1 officer',
    )
    .replace(/(managing|executive|vice|joint|whole)(director|chairman|president|time)/i, '$1 $2')
export function enrich(db, records, rows, sheets) {
  if (!rows.length || !records.length) return null
  const { cutoff, end } = rows[0]
  const { labels, groups } = prepare(db, records, cutoff, end)
  const lookup = sourceBook(db)
  const decks = db.prepare(
    'SELECT * FROM decks44 WHERE symbol=? AND stamp BETWEEN ? AND ? ORDER BY stamp DESC',
  )
  const find = db.prepare(
    "SELECT s.id,s.isin,s.kind,s.link,s.stamp,s.body,q.payload AS quote,c.state,c.payload,i.payload AS input FROM signals s LEFT JOIN quotes q ON q.id=s.id LEFT JOIN calls44 c ON c.id=s.id LEFT JOIN inputs44 i ON i.id=s.id AND i.hash=json_extract(c.payload,'$.hash') WHERE s.symbol=? AND s.stamp BETWEEN ? AND ? ORDER BY s.stamp DESC,s.id",
  )
  const updated = rows.map((x) => {
    const entry = labels.get(x.source)
    if (
      !entry ||
      entry.r.isin !== x.isin ||
      entry.r.code !== x.code ||
      entry.r.ticker !== x.ticker ||
      x.cutoff !== cutoff ||
      x.end !== end
    )
      return null
    const { r, prev, labelsFor, alias, conflict } = entry
    const published = Date.parse(r.published)
    const documents = find.all(x.ticker, published, cutoff)
    const safe = documents.filter((n) => n.isin === x.isin || n.isin === alias?.isin)
    const news = safe.filter((n) => n.kind !== 'transcript')
    const calls = safe.filter((n) => n.kind === 'transcript')
    const slides = decks
      .all(x.ticker, published, cutoff)
      .filter((s) => s.isin === x.isin || (s.isin === alias?.isin && aliasOK(r, s, cutoff)))
    const slide = slides.find((s) => s.state === 'possible target') || slides[0]
    const deck = slide
      ? {
          link: slide.link,
          isin: slide.isin,
          stamp: slide.stamp,
          state: slide.state,
          lead: JSON.parse(slide.payload || '{}').lead,
          viaIssuer: slide.isin !== x.isin,
        }
      : null
    const choices = calls
      .flatMap((d) => {
        if (d.state === 'changed') return []
        const scan = JSON.parse(d.payload || '{}')
        const q =
          scan.best ||
          (!d.state || d.state === 'retry' ? JSON.parse(d.quote || '{}').items?.[0] : null)
        return q ? [{ ...q, link: d.link, stamp: d.stamp, viaIssuer: d.isin !== x.isin }] : []
      })
      .sort((a, b) => Number(!!b.matched) - Number(!!a.matched) || b.stamp - a.stamp)
    const guidance = choices.find((q) => forwardLanguage(q.body)) || null
    const same =
      guidance &&
      guidance.link === x.factors.guidance?.link &&
      guidance.body === x.factors.guidance.body
    const attribution = guidance?.matched
      ? {
          state: 'roster match',
          speaker: guidance.speaker,
          title: title(guidance.role),
          context: guidance.context,
        }
      : same
        ? x.attribution
        : guidance
          ? { state: 'unverified speaker', speaker: guidance.speaker }
          : null
    const state = guidance
      ? 'candidate'
      : !calls.length
        ? 'no transcript'
        : calls.some((c) => !c.state && !c.quote)
          ? 'pending'
          : calls.some((c) => ['retry', 'unreadable', 'changed'].includes(c.state))
            ? 'review'
            : 'no match'
    let comparison = null,
      pressure = null,
      classification = labelsFor[0],
      commodity = null,
      proxyLabel = null
    for (const l of labelsFor) {
      const peers = groups.get(groupKey(l)) || []
      const target = { code: r.code, past: [r] }
      const exact = peersFor(
        target,
        peers.filter((v) => !v.sector.viaIssuer),
      )
      const p = exact || peersFor(target, peers)
      if (p) {
        p.issuerPeers = exact
          ? 0
          : peers.filter(
              (v) => v.sector.viaIssuer && v.code !== r.code && v.past[0].isin !== r.isin,
            ).length
        pressure = p
        comparison = compareCosts(
          r,
          prev,
          peers.filter((v) => p.members.includes(v.past[0].ticker)),
        )
        if (comparison) {
          const change = r.margin - prev.margin
          comparison.pressure = comparison.watch && change <= -2 && change < p.margin
          comparison.current = (100 * r.facts[comparison.key]) / r.facts.sales
          comparison.previous = (100 * prev.facts[comparison.key]) / prev.facts.sales
        }
        classification = l
        break
      }
    }
    // Prefer a specific exchange classification over a broad fund category.
    for (const l of [...labelsFor].reverse()) {
      if (l.type === 'NSE industry' && labelsFor[0]?.type === 'Fund filing') {
        const recent = labelsFor[0].sector
        if (/^construction$/i.test(l.sector) && recent !== 'Construction') continue
        if (/^shipping$/i.test(l.sector) && recent !== 'Transport Services') continue
        if (/^lubricants?$/i.test(l.sector) && recent !== 'Petroleum Products') continue
        if (/^textile products$/i.test(l.sector) && recent !== 'Textiles & Apparels') continue
      }
      const found = benchmark(l.sector, sheets, cutoff, r)
      if (found) {
        commodity = found
        proxyLabel = l
        break
      }
    }
    for (const doc of calls) {
      const input = JSON.parse(doc.input || 'null')
      if (!input || !ownInput(input.body) || doc.state === 'changed') continue
      const s = sheets.find(
        (s) => s.stamp <= cutoff && s.stamp >= cutoff - 58 * day && s.products[input.key],
      )
      if (!s) continue
      commodity = {
        ...s.products[input.key],
        link: s.url,
        stamp: s.stamp,
        month: s.month,
        sign: 1,
        tier: 'mentioned',
        why: 'Cost-related mention in a speaker-matched call. Check product and geography.',
        input: { ...input, link: doc.link, viaIssuer: doc.isin !== x.isin },
      }
      proxyLabel = null
      break
    }
    const bridge = prev ? costBridge(r, prev) : null
    const sources = lookup(r, cutoff, sheets)
    const item = bridge?.items.find((v) => v.name !== 'Remaining costs' && Math.abs(v.pp) >= 0.01)
    const viaIssuer = Boolean(
      classification?.viaIssuer ||
      proxyLabel?.viaIssuer ||
      commodity?.input?.viaIssuer ||
      guidance?.viaIssuer ||
      news.some((n) => n.isin !== r.isin),
    )
    const stamp = Math.max(
      published,
      classification?.stamp || 0,
      proxyLabel?.stamp || 0,
      commodity?.stamp || 0,
      pressure?.stamp || 0,
      viaIssuer ? alias.stamp : 0,
      ...safe.map((n) => n.stamp),
    )
    if (stamp > cutoff) throw Error('Late recovered evidence')
    return {
      code: x.code,
      sources,
      callSource:
        !guidance && calls[0]
          ? { link: calls[0].link, stamp: calls[0].stamp, viaIssuer: calls[0].isin !== x.isin }
          : undefined,
      quantified: attribution?.state === 'roster match' && quantified(guidance),
      attribution,
      classification,
      costPrior: prev
        ? { link: prev.link, end: prev.end, stamp: Date.parse(prev.published) }
        : undefined,
      comparison,
      conflict,
      proxyLabel,
      viaIssuer,
      deck,
      evidenceIds: {
        report: r.isin,
        call: guidance?.viaIssuer ? alias.isin : guidance ? r.isin : null,
      },
      issuerProof: viaIssuer ? { source: alias.idx, isin: alias.isin, current: x.isin } : undefined,
      driver: item ? { name: item.name, pp: item.pp } : undefined,
      blocked: documents.length - safe.length,
      factors: {
        sector: classification?.sector,
        industrySource: classification?.source,
        commodity,
        pressure,
        guidance,
        state,
        count: news.length,
        news: news.slice(0, 10).map(({ kind, stamp, link, body }) => ({ kind, stamp, link, body })),
        stamp,
      },
    }
  })
  // Joint group calls can be filed by several companies. Avoid presenting one
  // passage as independent company-specific evidence in the strict screen.
  const passages = new Map()
  updated.forEach((r, i) => {
    const quote = r?.factors.guidance?.body
    if (!quote) return
    const key = quote.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (!passages.has(key)) passages.set(key, [])
    passages.get(key).push(i)
  })
  for (const ix of passages.values())
    if (ix.length > 1)
      for (const i of ix) updated[i].shared = ix.filter((j) => i !== j).map((j) => rows[j].ticker)
  const reviewed = updated.map((r, i) =>
    r ? { ...r, factors: { ...r.factors, prices: rows[i].factors.prices } } : rows[i],
  )
  return {
    rows: updated,
    before: totals(rows),
    after: totals(reviewed),
    unavailable: updated.filter((x) => !x).length,
  }
}
