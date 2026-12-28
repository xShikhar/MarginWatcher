import { archiveDb, discover, lastEnd, period } from './nse.mjs'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as pause } from 'node:timers/promises'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
const dir = process.env.MW_STATE || 'var/live'
mkdirSync(dir, { recursive: true })
const file = process.env.MW_PRICE_DB || join(dir, 'desk.sqlite')
const market = new DatabaseSync(file, { readOnly: true })
const order = market
  .prepare(
    "SELECT symbol FROM prices WHERE day IN (SELECT day FROM sessions ORDER BY day DESC LIMIT 21) GROUP BY symbol ORDER BY sum(json_extract(info,'$.value')) DESC",
  )
  .all()
  .map((x) => x.symbol)
market.close()
const nse = archiveDb(join(dir, 'nse.sqlite'))
const max = Number(process.env.MW_HISTORY_LIMIT || 3000)
const end = lastEnd()
const depth = Number(process.env.MW_QUARTERS || 28)
const log = (...args) => console.log(new Date().toISOString(), ...args)
let total = 0,
  paused = false,
  slow = 0
const failures = {}
async function load(q) {
  if (
    nse.db
      .prepare('SELECT count FROM batches WHERE period=? AND count>0 AND checked>?')
      .get(q, Date.now() - 86400000)
  )
    return
  try {
    const list = await discover(q)
    log(q, 'found', list.length, 'added', nse.insert(q, list))
  } catch (e) {
    log(q, e.message)
    if (/429|403/.test(e.message)) paused = true
  }
}
try {
  for (let i = 0; i < depth && !paused; i++) {
    await load(period(end, -i))
    await pause(550)
  }
  const groups = Map.groupBy(nse.pending(), (x) => x.symbol)
  const symbols = order.filter((s) => groups.has(s))
  const tasks = []
  for (const s of symbols) {
    const docs = groups.get(s)
    const chosen = new Set()
    for (const x of docs) {
      if (chosen.has(x.end) || x.revised) continue
      chosen.add(x.end)
      tasks.push(x)
    }
  }
  log('eligible', symbols.length, tasks.length)
  const first = [],
    remainder = [],
    seq = new Set()
  for (const x of tasks) {
    if (!seq.has(x.symbol) && seq.size < 260) {
      first.push(x)
      seq.add(x.symbol)
    } else remainder.push(x)
  }
  const queue = [...first, ...remainder].slice(0, max)
  const active = new Set()
  for (const item of queue) {
    if (paused) break
    if (active.size >= 3) await Promise.race(active)
    if (!nse.claim(item)) continue
    const job = nse
      .collect(item)
      .then((result) => {
        total++
        if (result !== 'ready') failures[result] = (failures[result] || 0) + 1
        if (/HTTP 429|HTTP 403/.test(result)) paused = true
        slow = /HTTP 5|timed out|fetch failed|timeout/.test(result) ? slow + 1 : 0
        if (slow >= 6) paused = true
        if (total === 1 || total % 100 === 0) log(total, nse.stats(), failures)
      })
      .finally(() => active.delete(job))
    active.add(job)
    await pause(550)
  }
  await Promise.all(active)
  log('Completed', total, nse.stats(), failures, paused ? 'Source paused' : '')
} finally {
  nse.close()
}
