import { firstReports } from './indian-model.mjs'
// A single append-only cohort per target quarter. Store the original scores,
// ranks and source identity, not the subsequently reconstructed forecasts.
export function forwardBook(db, records, latest, now = Date.now(), shadow = false) {
  const runsTable = shadow ? 'challenge_runs' : 'forward_runs'
  const outcomesTable = shadow ? 'challenge_outcomes' : 'forward_outcomes'
  db.exec(
    'CREATE TABLE IF NOT EXISTS ' +
      runsTable +
      '(target TEXT PRIMARY KEY,at INTEGER NOT NULL,body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS ' +
      outcomesTable +
      '(target TEXT,code TEXT,body TEXT NOT NULL,PRIMARY KEY(target,code))',
  )
  const head = latest[0]
  if (
    head &&
    latest.length >= 40 &&
    head.cutoff <= now &&
    now < Date.parse(head.target + 'T00:00:00+05:30') + 86400000 &&
    new Set(latest.map((r) => r.code)).size === latest.length &&
    latest.every(
      (r) =>
        !r.known &&
        r.target === head.target &&
        r.cutoff === head.cutoff &&
        Number.isFinite(r.threshold) &&
        Number.isFinite(r.risk) &&
        r.risk >= 0 &&
        r.risk <= 1,
    ) &&
    !db.prepare('SELECT 1 FROM ' + runsTable + ' WHERE target=?').get(head.target)
  ) {
    const source = new Map(records.map((r) => [r.link, r]))
    const cohort = latest.map((r) => {
      const entity = source.get(r.source)
      if (
        !entity ||
        entity.revised ||
        entity.code !== r.code ||
        !entity.isin ||
        !(Date.parse(entity.published) <= r.cutoff)
      )
        throw Error('Invalid forward cohort')
      return {
        code: r.code,
        ticker: entity.ticker,
        isin: entity.isin,
        version: shadow ? '4.2' : '4.1',
        ...(shadow
          ? {
              rankChallenge: r.ranks.challenge,
              originMargin: r.originMargin,
              originSales: r.originSales,
              adjustment: r.adjustment,
            }
          : {}),
        target: r.target,
        cutoff: new Date(r.cutoff).toISOString(),
        captured: new Date(now).toISOString(),
        risk: r.risk,
        legacyRisk: r.legacyRisk,
        threshold: r.threshold,
        training: r.training,
        rankModel: r.ranks.risk,
        rankLegacy: r.ranks.legacy,
        rankFlat: r.ranks.flat,
        rankRepeat: r.ranks.repeat,
        source: r.source,
        reference: r.reference,
      }
    })
    db.prepare('INSERT OR IGNORE INTO ' + runsTable + ' VALUES(?,?,?)').run(
      head.target,
      now,
      JSON.stringify(cohort),
    )
  }
  const runs = db.prepare('SELECT * FROM ' + runsTable + ' ORDER BY target DESC').all()
  const outcomes = new Map(
    db
      .prepare('SELECT * FROM ' + outcomesTable)
      .all()
      .map((r) => [r.target + r.code, JSON.parse(r.body)]),
  )
  const filings = new Map(firstReports(records, now).map((r) => [r.end + r.code, r]))
  const rows = [],
    summary = []
  const log = db.prepare('INSERT OR IGNORE INTO ' + outcomesTable + ' VALUES(?,?,?)')
  for (const run of runs) {
    const cohort = JSON.parse(run.body)
    let known = 0,
      hits = 0,
      reviewed = 0,
      events = 0
    const budget = Math.ceil(cohort.length / 5)
    for (const entry of cohort) {
      const key = entry.target + entry.code
      let actual = outcomes.get(key)
      const result = filings.get(key)
      if (
        !actual &&
        result &&
        result.ticker === entry.ticker &&
        result.isin === entry.isin &&
        Date.parse(result.published) > run.at
      ) {
        actual = {
          result: result.link,
          published: result.published,
          collectedAt: new Date(now).toISOString(),
          margin: result.margin,
          observed: result.margin <= entry.threshold,
        }
        log.run(run.target, entry.code, JSON.stringify(actual))
      }
      if (actual) {
        known++
        events += Number(actual.observed)
        if ((shadow ? entry.rankChallenge : entry.rankModel) <= budget) {
          reviewed++
          hits += Number(actual.observed)
        }
      }
      rows.push({ ...entry, ...actual })
    }
    summary.push({
      at: run.at,
      target: run.target,
      eligible: cohort.length,
      known,
      hits,
      reviewed,
      events,
      budget,
    })
  }
  return { rows, summary }
}
export function forwardCSV(rows, shadow = false) {
  const cols = [
    'version',
    'captured',
    'target',
    'cutoff',
    'code',
    'ticker',
    'isin',
    'training',
    'threshold',
    'risk',
    'legacyRisk',
    'rankModel',
    ...(shadow ? ['rankChallenge', 'originMargin', 'originSales'] : []),
    'rankLegacy',
    'rankFlat',
    'rankRepeat',
    'source',
    'reference',
    'published',
    'margin',
    'observed',
    'result',
  ]
  const cell = (x) =>
    '"' +
    (typeof x === 'string' && /^\s*[=+\-@]/.test(x) ? "'" : '') +
    String(x ?? '').replaceAll('"', '""') +
    '"'
  return [cols.join(','), ...rows.map((r) => cols.map((k) => cell(r[k])).join(','))].join('\r\n')
}
