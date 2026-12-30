// Admission checks used by the live model. Historical archives remain immutable.
export const reservedCodes = new Set(['000000', '111111', '123456', '999999'])
// A placeholder shared by unrelated filings is not an issuer key. Keep those
// documents in ingestion storage for reconciliation, outside the live panel.
export function usableCode(code) {
  return /^\d{6}$/.test(code) && !reservedCodes.has(code)
}
export function checkedPanel(records) {
  const accepted = [],
    counts = { invalidCode: 0, duplicateIdentity: 0 }
  const identities = new Map(),
    conflicted = new Set()
  for (const r of records) {
    if (!usableCode(r.code) || r.revised || !r.isin || !r.ticker) continue
    const key = r.code + ':' + r.end
    const id = r.ticker + ':' + r.isin
    if (identities.has(key) && identities.get(key) !== id) conflicted.add(key)
    identities.set(key, id)
  }
  for (const r of records) {
    if (!usableCode(r.code)) counts.invalidCode++
    else if (conflicted.has(r.code + ':' + r.end)) counts.duplicateIdentity++
    else accepted.push(r)
  }
  return { accepted, counts }
}

// Explicit finance income can be signed. Require the complete cost bridge to
// reconcile independently of both income statement identities.
export function checkFinance(facts) {
  if (!Number.isFinite(facts.finance)) return false
  if (facts.finance >= 0) return true
  const keys = ['materials', 'purchases', 'inventory', 'staff', 'finance', 'depreciation', 'other']
  if (!keys.every((k) => Number.isFinite(facts[k]))) return false
  const total = keys.reduce((sum, key) => sum + facts[key], 0)
  const tolerance = Math.min(
    Math.abs(facts.finance) * 0.01,
    Math.max(0.000001, Math.abs(facts.expenses) * 1e-6),
  )
  return facts.expenses >= 0 && Math.abs(total - facts.expenses) <= tolerance
}
// One pass per active collector. Never rewrite ready statements or outcomes.
export function retrySignedFinance(db, since) {
  db.exec('BEGIN IMMEDIATE')
  try {
    db.exec('CREATE TABLE IF NOT EXISTS parser_updates(name TEXT PRIMARY KEY)')
    const first = db
      .prepare('INSERT OR IGNORE INTO parser_updates VALUES(?)')
      .run('signed-finance-v1').changes
    const count = first
      ? db
          .prepare(
            "UPDATE filings SET status='queued',attempts=0,due=0 WHERE status='review' AND revised=0 AND period>=? AND error='Incomplete quarterly operating statement'",
          )
          .run(since).changes
      : 0
    db.exec('COMMIT')
    return Number(count)
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
