import { pdfPages } from './guidance.mjs'
import { day, readRemote } from './signal-store.mjs'
import { digest } from './exchange.mjs'
const pages = [
  '5d903e848db1d1b83e0ec8f744e55570-0350012021',
  '18675f1d1639c7a34d463f59263ba0a2-0050012025',
  '74e8be41ceb20fa0da750cda2f6b9e4e-0050012026',
]
const wb = 'https://thedocs.worldbank.org/en/doc/'
const matches = (s) => [
  ...new Set(
    s.match(
      /https:\/\/thedocs\.worldbank\.org\/en\/doc\/[a-f0-9-]+\/related\/CMO-Pink-Sheet-[a-z]+-20\d\d\.pdf/gi,
    ) || [],
  ),
]
export async function pinkQueue(db, archive = false) {
  const src = await readRemote('https://www.worldbank.org/en/research/commodity-markets', 3e6)
  const list = new Set(matches(src.toString()))
  if (archive)
    for (const k of pages)
      for (const u of matches((await readRemote(wb + k + '/', 3e6)).toString())) list.add(u)
  const seen = new Set(
    db
      .prepare('SELECT url FROM pink')
      .all()
      .map((r) => r.url),
  )
  return [...list].filter((u) => !seen.has(u) && Number(u.slice(-8, -4)) >= 2022)
}
export function parseSheet(pages, url) {
  const all = pages.flat()
  if (!all.some((x) => /World Bank Commodities Price Data/i.test(x)))
    throw Error('Missing World Bank header')
  const date = all.find((x) => /^(?:[A-Za-z]+ \d{1,2}, 20\d\d|\d{1,2}-[A-Za-z]+-20\d\d)$/.test(x))
  const stamp = Date.parse(date + ' 00:00:00 UTC') + day
  if (!Number.isFinite(stamp)) throw Error('No release date')
  const prior = new Date(stamp - day)
  prior.setUTCDate(1)
  prior.setUTCMonth(prior.getUTCMonth() - 1)
  const month = prior.toISOString().slice(0, 7)
  const check = prior.toLocaleDateString('en', { month: 'short', timeZone: 'UTC' })
  const products = {}
  for (const [k, lines] of pages.entries()) {
    if (!lines.some((l) => l.split(/\s+/).at(-1).startsWith(check) && l.split(/\s+/).length >= 3))
      continue
    for (const line of lines) {
      const m = line.match(
        /^(Crude oil, Brent|Coal, Australia|Palm oil|Sugar, World|Rubber, TSR20|Cotton|Aluminum|Copper|Zinc|Iron ore|Gold|Liquefied natural gas, Japan|Urea, E\. Europe|Wheat, U\.S\. HRW|Maize|Soybean oil|Nickel|Silver)\s+(?:\*+ )?(\$\/\S+)\s+(.+)$/i,
      )
      if (!m) continue
      const prices = m[3].replaceAll(',', '').trim().split(/\s+/).slice(-3).map(Number)
      if (prices.length !== 3 || !prices.every((x) => Number.isFinite(x) && x > 0)) continue
      const [base, previous, price] = prices
      products[m[1].toLowerCase()] = {
        name: m[1],
        unit: m[2],
        base,
        price,
        previous,
        move: 100 * (price / base - 1),
        page: k + 1,
      }
    }
  }
  if (Object.keys(products).length < 5) throw Error('Monthly columns did not reconcile')
  return { month, stamp, date, url, products }
}
export async function sheet(db, url) {
  const bytes = await readRemote(url, 6e6)
  const p = parseSheet(await pdfPages(bytes, 2, true), url)
  db.prepare('INSERT OR IGNORE INTO pink VALUES(?,?,?)').run(
    url,
    p.stamp,
    JSON.stringify({ ...p, hash: digest(bytes) }),
  )
  return p.month
}
