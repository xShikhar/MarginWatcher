import { pdfPages } from './guidance.mjs'
import { digest } from './exchange.mjs'
import { readRemote } from './signal-store.mjs'

export const materials = [
  [/\bnatural rubber\b/i, 'rubber, tsr20'],
  [/\bcotton\b/i, 'cotton'],
  [/\bcoal\b/i, 'coal, australia'],
  [/\bpalm oil\b/i, 'palm oil'],
  [/\bcrude oil\b/i, 'crude oil, brent'],
  [/\bcopper\b/i, 'copper'],
  [/\balumini?um\b/i, 'aluminum'],
  [/\biron ore\b/i, 'iron ore'],
  [/\bcocoa\b/i, 'cocoa'],
  [/\blead (?:metal|ingots?|prices?|costs?|acid batteries)\b/i, 'lead'],
  [/\bcoconut oil\b/i, 'coconut oil'],
  [/\bzinc\b/i, 'zinc'],
  [/\bnickel\b/i, 'nickel'],
  [/\bmaize\b/i, 'maize'],
  [/\bwheat\b/i, 'wheat, u.s., hrw'],
  [/\bgold\b/i, 'gold'],
  [/\bsilver\b/i, 'silver'],
  [/\b(?:natural gas|LNG)\b/, 'liquefied natural gas, japan'],
  [/\brobusta\b/i, 'coffee, robusta'],
  [/\barabica\b/i, 'coffee, arabica'],
  [/\bsoybean oil\b/i, 'soybean oil'],
]
// Industry demand or what customers consume is not evidence of the issuer's own costs.
export function ownInput(body) {
  return (
    /\b(?:we|our|us)\b/i.test(body) &&
    /\b(?:raw material|feedstock|purchas|procure|input cost|fuel cost|our consumption|material cost|our costs|cost of (?:\w+ )?(?:copper|oil|cotton|zinc|gold|coal|gas|alumini?um))/i.test(
      body,
    ) &&
    !/\?|customer|selling price|no exposure|we sell|forward.looking|market demand|cost of handling|industry demand|permitted feedstock|export demand|we do not (?:buy|use)/i.test(
      body,
    )
  )
}
export function findInput(pages, identify) {
  for (const [i, page] of pages.entries()) {
    for (const part of page.split(/(?<=[.!?])\s+/)) {
      const body = part.split(':').at(-1).trim()
      if (
        body.length < 35 ||
        body.length > 460 ||
        /\?|customer price|selling price|no exposure|we sell|forward.looking/i.test(body)
      )
        continue
      const material = materials.filter(([re]) => re.test(body))
      if (material.length !== 1 || !ownInput(body)) continue
      const info = identify(pages, { page: i + 1, body })
      if (info.matched) return { page: i + 1, body, key: material[0][1], speaker: info.speaker }
    }
  }
  return null
}

export function extraPrices(pages, month) {
  const stamp = new Date(month + '-01').toLocaleDateString('en', {
    month: 'short',
    timeZone: 'UTC',
  })
  const out = {}
  for (const [i, page] of pages.entries()) {
    if (!page.some((t) => t.split(/\s+/).length >= 3 && t.split(/\s+/).at(-1).startsWith(stamp)))
      continue
    for (const text of page) {
      const m = text.match(
        /^(Lead|Cocoa|Coconut oil|Coffee, Robusta|Coffee, Arabica|Wheat, U\.S\., HRW)\s+(?:\*+ )?(\$\/\S+)\s+(.+)$/i,
      )
      if (!m) continue
      const prices = m[3].replaceAll(',', '').split(/\s+/).slice(-3).map(Number)
      if (prices.length !== 3 || prices.some((x) => !Number.isFinite(x) || x <= 0)) continue
      const [base, previous, price] = prices
      out[m[1].toLowerCase()] = {
        price,
        base,
        previous,
        move: 100 * (price / base - 1),
        page: i + 1,
        name: m[1],
        unit: m[2],
      }
    }
  }
  return out
}
export async function extendSheet(db, cutoff) {
  const row = db
    .prepare(
      'SELECT p.url,p.payload FROM pink p LEFT JOIN products44 a ON a.url=p.url WHERE p.stamp<=? AND p.stamp>=? AND a.url IS NULL ORDER BY p.stamp DESC LIMIT 1',
    )
    .get(cutoff, cutoff - 58 * 86400000)
  if (!row) return false
  const file = JSON.parse(row.payload)
  const bytes = await readRemote(row.url, 6e6)
  if (!file.hash || digest(bytes) !== file.hash)
    throw Error('Commodity sheet changed. Supplemental prices withheld.')
  const prices = extraPrices(await pdfPages(bytes, 2, true), file.month)
  db.prepare('INSERT OR IGNORE INTO products44 VALUES(?,?)').run(row.url, JSON.stringify(prices))
  return true
}
