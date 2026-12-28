import { pdfPages } from './guidance.mjs'
import { readRemote, isTranscriptUrl, day } from './signal-store.mjs'
import { digest } from './exchange.mjs'

// A slide lead is separate from speaker-attributed call guidance.
export function outlookSlide(pages) {
  for (const [i, page] of pages.entries()) {
    if (
      /safe harbour|disclaimer|forward.looking statements|actual results may|no obligation to update/i.test(
        page,
      )
    )
      continue
    for (const match of page.matchAll(
      /\b(?:guidance|target(?:ing|s|ed)?|expect(?:s|ed)?|outlook|aim(?:s|ing)?)\b/gi,
    )) {
      const words = page.slice(Math.max(0, match.index - 80), match.index + 190)
      if (
        !/\b(?:margin|ebitda|revenue|growth|volume|capex|capacity|sales|costs?)\b/i.test(words) ||
        !/\b(?:FY\s*['’]?(?:20)?\d{2}|next (?:year|quarter)|coming quarter|H[12]FY)/i.test(words) ||
        !/\d\s*(?:%|bps|crores?|cr\b|mn\b|bn\b)/i.test(words) ||
        /target market|our expectations may|past performance|no guidance/i.test(words)
      )
        continue
      return { page: i + 1, body: words.trim() }
    }
  }
  return null
}
export function deckQueue(db, targets) {
  const q = db.prepare(
    "SELECT * FROM decks44 WHERE symbol=? AND stamp BETWEEN ? AND ? AND (state IS NULL OR (state='retry' AND checked<?)) ORDER BY stamp DESC",
  )
  const out = []
  for (const t of targets) {
    const x = q
      .all(t.ticker, t.reported, t.cutoff, Date.now() - day)
      .find((r) => isTranscriptUrl(r.link) && (r.isin === t.isin || r.isin === t.alias))
    if (x) out.push(x)
  }
  return out
}
export async function readDeck(db, row, request = readRemote) {
  if (!isTranscriptUrl(row.link)) return
  const set = db.prepare('UPDATE decks44 SET state=?,checked=?,payload=? WHERE link=?')
  try {
    const bytes = await request(row.link, 14e6, 35000)
    const pages = await pdfPages(bytes, 45)
    const lead = outlookSlide(pages)
    const state = lead
      ? 'possible target'
      : pages.join('').length < 350
        ? 'unreadable'
        : 'no target'
    set.run(state, Date.now(), JSON.stringify({ lead, hash: digest(bytes) }), row.link)
    return state
  } catch (e) {
    const state = /size limit|not a pdf/i.test(e.message) ? 'manual review' : 'retry'
    set.run(state, Date.now(), '{}', row.link)
    if (/HTTP (403|429|5)|fetch failed/.test(e.message)) throw e
    return state
  }
}
