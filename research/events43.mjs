import { signalDB, getRange, pendingRanges } from '../server/signal-store.mjs'
import { setTimeout as wait } from 'node:timers/promises'
const db = signalDB('var/signals43.sqlite')
const queue = pendingRanges(db)
console.log('NSE date windows', queue.length)
let n = 0,
  i = 0
try {
  for (const [a, b] of queue) {
    try {
      n += await getRange(db, a, b)
    } catch (e) {
      console.log('Gap', a, e.message)
      if (/403|429|timeout|fetch failed|HTTP 5/.test(e.message)) break
    }
    if (++i % 20 === 0) console.log(i, a, n)
    await wait(1400)
  }
} finally {
  db.close()
}
