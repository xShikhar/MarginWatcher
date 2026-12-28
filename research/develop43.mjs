import { signalDB } from '../server/signal-store.mjs'
import { evaluate43, compare43, coverage } from '../server/rank43.mjs'
import { readRecords } from '../server/panel.mjs'
import { DatabaseSync } from 'node:sqlite'
const dev = new DatabaseSync('var/research-v43-train.sqlite', { readOnly: true })
const data = readRecords({ db: dev })
dev.close()
const s = signalDB('var/signals43.sqlite')
console.time('score')
const { settled, open } = evaluate43(data, s, Date.parse('2026-12-27T13:07:00Z'))
console.timeEnd('score')
console.log(coverage(settled), coverage(open))
for (const weight of [0, 0.5, 1]) {
  const test = compare43(settled, weight)
  console.log(
    weight,
    [5, 10, 20, 30].map((p) => {
      const r = test[p].all
      const v = (k) => ((r.summary[k].hits * 100) / r.summary[k].reviewed).toFixed(1)
      return v('risk') + '/' + v('flat') + ' ' + r.paired.flat.wins + 'w' + r.paired.flat.losses + 'l'
    }),
  )
}
s.close()
