import { archiveDb } from './nse.mjs'
import { setTimeout as wait } from 'node:timers/promises'
import { join } from 'node:path'
// Recheck legacy contexts from parser v1 once. Never relax conflicting dates.
const archive = archiveDb(join(process.env.MW_STATE || 'var/live', 'nse.sqlite'))
const until = Date.now() + Math.max(0, Number(process.env.MW_REPAIR_MINUTES || 0)) * 60000
const attempted = new Set()
let success = 0
try {
  outer: while (true) {
    const rows = archive.db
      .prepare(
        "SELECT meta FROM filings WHERE status='review' AND error='Multiple quarterly contexts require review' AND attempts=1 ORDER BY rowid",
      )
      .all()
    for (const { meta } of rows) {
      const item = JSON.parse(meta)
      if (attempted.has(item.link)) continue
      attempted.add(item.link)
      const result = await archive.collect(item)
      if (result === 'ready') success++
      if (/HTTP (403|429|5)|timeout|timed out|fetch failed/i.test(result)) break outer
      if (attempted.size % 100 === 0) console.log(attempted.size, 'checked,', success, 'accepted')
      await wait(930)
    }
    if (Date.now() >= until) break
    await wait(15000)
  }
} finally {
  console.log(attempted.size, 'rechecked,', success, 'accepted', archive.stats())
  archive.close()
}
