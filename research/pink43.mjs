import { pinkQueue, sheet } from '../server/pink.mjs'
import { signalDB } from '../server/signal-store.mjs'
import { setTimeout as wait } from 'node:timers/promises'
const db = signalDB('var/signals43.sqlite')
try {
  const list = await pinkQueue(db, true)
  console.log('Dated reports', list.length)
  for (const url of list) {
    try {
      await sheet(db, url)
    } catch (e) {
      console.log(url.split('/').pop(), e.message)
      if (/HTTP (403|429|5)/.test(e.message)) break
    }
    await wait(800)
  }
  console.log(db.prepare('select count(*) n from pink').get())
} finally {
  db.close()
}
