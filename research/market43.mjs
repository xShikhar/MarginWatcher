import { signalDB } from '../server/signal-store.mjs'
import { tapeQueue, tapeDay } from '../server/market-signal.mjs'
import { setTimeout as wait } from 'node:timers/promises'
const db = signalDB('var/signals43.sqlite'),
  list = tapeQueue(db)
try {
  console.log('Sessions', list.length)
  let i = 0,
    n = 0
  for (const d of list) {
    n += await tapeDay(db, d)
    if (++i % 40 === 0) console.log(d, n)
    await wait(1750)
  }
} finally {
  db.close()
}
