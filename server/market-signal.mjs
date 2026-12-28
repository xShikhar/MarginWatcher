import { dateIST, day, readRemote } from './signal-store.mjs'
import { exchangeDate, iso } from './nse.mjs'
export const priceUrl = (d) =>
  'https://nsearchives.nseindia.in/products/content/sec_bhavdata_full_' +
  d.split('-').reverse().join('') +
  '.csv'
export function importTape(db, d, body, now = Date.now()) {
  const [head, ...rows] = body.toString().trim().split(/\r?\n/)
  if (
    !head.startsWith('SYMBOL, SERIES, DATE1') ||
    !head.includes('CLOSE_PRICE') ||
    !head.includes('TURNOVER_LACS')
  )
    throw Error('Unexpected bhavcopy')
  const add = db.prepare('INSERT OR IGNORE INTO tape VALUES(?,?,?,?)')
  let n = 0
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const row of rows) {
      const a = row.split(',').map((x) => x.trim())
      if (a[1] !== 'EQ' || exchangeDate(a[2]) !== d || !(+a[8] > 0) || !(+a[11] >= 0)) continue
      add.run(d, a[0], Number(a[8]), Number(a[11]))
      n++
    }
    if (n < 200) throw Error('Incomplete bhavcopy')
    db.prepare('INSERT OR REPLACE INTO jobs VALUES(?,?,?,?)').run('tape/' + d, now, 'ok', n)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  return n
}
export function tapeQueue(db, now = Date.now()) {
  const done = new Set(
    db
      .prepare("SELECT key FROM jobs WHERE key LIKE 'tape/%' AND (state='ok' OR stamp>?)")
      .all(now - 7 * day)
      .map((r) => r.key),
  )
  const list = []
  const today = Date.parse(dateIST(now))
  for (let t = today - day; t >= Date.parse('2022-07-01'); t -= day) {
    const weekday = new Date(t).getUTCDay(),
      d = iso(new Date(t))
    if (
      (weekday === 5 || (today - t <= 7 * day && weekday >= 1 && weekday <= 5)) &&
      !done.has('tape/' + d)
    )
      list.push(d)
  }
  return list
}
export async function tapeDay(db, d) {
  try {
    return importTape(db, d, await readRemote(priceUrl(d), 3e6))
  } catch (e) {
    if (!/HTTP 404|Unexpected bhavcopy|Incomplete bhavcopy/.test(e.message)) throw e
    db.prepare('INSERT OR REPLACE INTO jobs VALUES(?,?,?,0)').run('tape/' + d, Date.now(), 'unavailable')
    return 0
  }
}
