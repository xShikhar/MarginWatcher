// Offline reconciliation of unresolved rows only. Never writes back to the forecast or source stores.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import { readReport, trusted } from '../server/nse.mjs'
import { usableCode } from '../server/quality.mjs'
import { pathToFileURL } from 'node:url'
const norm = (s) =>
  s
    ?.toUpperCase()
    .replaceAll('LIMITED', 'LTD')
    .replace(/[^A-Z0-9]/g, '')
export function reconcileOne(r, documents, bytes) {
  const { origin: a, base, originMeta, refMeta } = r
  const originalId = a.isin || originMeta.isin
  if (
    !usableCode(a.code) ||
    a.ticker !== r.symbol ||
    base.ticker !== a.ticker ||
    a.code !== base.code ||
    !originalId ||
    originalId !== (base.isin || refMeta.isin) ||
    originalId !== r.origin_isin ||
    a.basis !== 'consolidated' ||
    base.basis !== 'consolidated' ||
    base.end !== String(Number(r.target.slice(0, 4)) - 1) + r.target.slice(4) ||
    !(Date.parse(originMeta.published) <= Date.parse(r.cutoff_utc)) ||
    !(Date.parse(refMeta.published) <= Date.parse(r.cutoff_utc)) ||
    Math.abs(base.margin - 2 - Number(r.next_margin_threshold_pct)) > 0.00001
  )
    return { reason: 'Origin or reference requires review' }
  const docs = documents.filter(
    (d) => d.item.end === r.target && d.item.symbol === a.ticker && !d.item.revised,
  )
  if (docs.length !== 1)
    return { reason: docs.length ? 'Ambiguous target documents' : 'No matching original' }
  const { item, hash } = docs[0]
  if (!trusted(item.link) || !(Date.parse(item.published) > Date.parse(r.cutoff_utc)))
    return { reason: 'Check publication or link' }
  const raw = bytes(item.link)
  if (!raw) return { reason: 'Target XML unavailable' }
  try {
    const result = readReport(raw, item),
      b = result.report
    const source = { url: item.link, hash: result.hash, published: item.published }
    if (hash && result.hash !== hash) return { reason: 'Target document changed' }
    if (
      !a.issuer ||
      norm(a.issuer) !== norm(b.issuer) ||
      a.ticker !== b.ticker ||
      a.code !== b.code ||
      b.basis !== 'consolidated' ||
      b.end !== r.target ||
      b.start !==
        r.target.slice(0, 5) + String(Number(r.target.slice(5, 7)) - 2).padStart(2, '0') + '-01'
    )
      return { ...source, reason: 'Verify identity or reporting period' }
    const id = b.isin || item.isin
    if (!id) return { ...source, reason: 'ISIN unavailable' }
    const observed = b.margin <= base.margin - 2
    if (id !== originalId) {
      const previous = bytes(r.input)
      if (
        !previous ||
        !hash ||
        readReport(previous, originMeta).hash !== r.hash ||
        !/^INE[A-Z0-9]{9}$/.test(originalId) ||
        !/^INE[A-Z0-9]{9}$/.test(id) ||
        originalId.slice(0, 7) !== id.slice(0, 7)
      )
        return { ...source, reason: 'Identifier conflict' }
      return {
        ...source,
        reason: 'ISIN change requires independent confirmation',
        sensitivityOnly: observed,
      }
    }
    return {
      ...source,
      reason: b.facts.finance < 0 ? 'Reconciled finance credit' : 'Verified original',
      observed,
      margin: b.margin,
    }
  } catch (error) {
    return { reason: error.message }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw Error('Pass the private review directory')
  const dir = resolve(process.argv[2]),
    load = (file) => JSON.parse(readFileSync(join(dir, file), 'utf8'))
  const rows = load('unknowns.json'),
    docs = [...load('requests.json'), ...load('extra.json')]
  const bytes = (url) => {
    const path = join(dir, 'private', createHash('sha256').update(url).digest('hex') + '.xml')
    return existsSync(path) ? readFileSync(path) : null
  }
  const audit = rows.map((r) => ({
    panel: r.panel,
    symbol: r.symbol,
    target: r.target,
    role20: r.role20,
    role30: r.role30,
    ...reconcileOne(r, docs, bytes),
  }))
  const counts = Object.fromEntries(
    [...Map.groupBy(audit, (r) => r.reason)].map(([s, g]) => [s, g.length]),
  )
  const report = {
    counts,
    originalUnknowns: audit.length,
    verified: audit.filter((r) => r.observed != null).length,
    additionalHits: {},
  }
  for (const p of [20, 30]) {
    const field = 'role' + p
    const only = (role) => audit.filter((r) => r[field] === role)
    report.additionalHits[p] = Object.fromEntries(
      ['model only', 'rule only'].map((role) => [
        role,
        {
          hits: only(role).filter((r) => r.observed).length,
          remaining: only(role).filter((r) => r.observed == null).length,
        },
      ]),
    )
  }
  writeFileSync(join(dir, 'reconciliation.json'), JSON.stringify({ report, audit }, null, 2))
  console.log(report)
}
