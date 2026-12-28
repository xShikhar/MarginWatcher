import { DatabaseSync } from 'node:sqlite'
import { readRecords } from '../server/panel.mjs'
import { firstReports, cohorts } from '../server/indian-model.mjs'
import { variants } from '../server/challenger.mjs'
import { budgetStudy } from '../server/review-budget.mjs'
const db = new DatabaseSync('var/research-v42-train.sqlite', { readOnly: true })
const now = Date.parse('2026-12-27T12:36:00Z')
const records = readRecords({ db })
db.close()
const rows = cohorts(firstReports(records, now), now)
const methods = {}
console.time('research')
for (const [cutoff, batch] of Map.groupBy(rows, (r) => r.cutoff)) {
  const train = rows.filter((r) => r.cutoff < cutoff && r.labelAt <= cutoff)
  if (train.length < 40 || !batch.some((r) => r.y !== null)) continue
  const scores = batch.map(variants(train))
  const rank = (k) =>
    new Map(
      [...batch.keys()]
        .sort((a, b) => scores[b][k] - scores[a][k] || batch[a].code.localeCompare(batch[b].code))
        .map((i, j) => [i, j + 1]),
    )
  const base = rank('flat')
  for (const k of Object.keys(scores[0])) {
    const order = rank(k)
    const list = (methods[k] ??= [])
    batch.forEach((r, i) =>
      list.push({
        target: r.target,
        code: r.code,
        observed: r.y,
        ranks: { risk: order.get(i), flat: base.get(i) },
      }),
    )
  }
}
console.timeEnd('research')
for (const [k, list] of Object.entries(methods)) {
  const study = budgetStudy(list),
    report = []
  for (const pct of [5, 10, 20, 30]) {
    const { all, recent } = study[pct]
    const fmt = ({ summary: { risk: r } }) => ((100 * r.hits) / r.reviewed).toFixed(1)
    report.push(
      fmt(all) +
        ' ' +
        (pct >= 20
          ? all.summary.risk.hits +
            ' ' +
            all.paired.flat.wins +
            '/' +
            all.paired.flat.losses +
            ' ' +
            fmt(recent)
          : ''),
    )
  }
  console.log(k.padEnd(13), report.join(' | '))
}
