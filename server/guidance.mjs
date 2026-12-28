import { digest } from './exchange.mjs'
import { readRemote, isTranscriptUrl } from './signal-store.mjs'

export async function pdfPages(bytes, max = 32, layout = false) {
  if (!bytes.subarray(0, 900).includes(Buffer.from('%PDF-'))) throw Error('Not a PDF')
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = getDocument({
    data: new Uint8Array(bytes),
    verbosity: 0,
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    maxImageSize: 2000000,
  })
  try {
    const pdf = await task.promise,
      out = []
    for (let i = 1; i <= Math.min(max, pdf.numPages); i++) {
      const page = await pdf.getPage(i)
      const text = await page.getTextContent()
      const lines = new Map()
      for (const token of text.items)
        if (token.str?.trim()) {
          const y = Math.round(token.transform[5])
          lines.set(y, (lines.get(y) || '') + ' ' + token.str)
        }
      out.push(
        layout
          ? [...lines.values()].map((x) => x.trim().replace(/\s+/g, ' '))
          : text.items
              .map((x) => x.str)
              .join(' ')
              .replace(/\s+/g, ' ')
              .slice(0, 20000),
      )
      page.cleanup()
    }
    return out
  } finally {
    await task.destroy()
  }
}
export function extractGuidance(pages) {
  const candidates = []
  pages.forEach((page, i) => {
    for (const t of page.split(/(?<=[.?!])\s+/)) {
      const body = t.trim()
      if (
        body.length < 38 ||
        body.length > 560 ||
        /\?|disclaimer|forward.look|as an analyst|(?:could|can) you|safe harbo|what (?:are|is)|my (?:first|second) question|do you expect/i.test(
          body,
        )
      )
        continue
      if (
        !/\b(?:we (?:are |have |will |would |do |still |continue to )?(?:expect|maintain|reiterat|target|guid|anticipat|aim|believe|see|project|look|rais|revis|reduc|plan)|our (?:margin |revenue |growth |sales |ebitda )?(?:guidance|target|outlook|expectation|aim|plan))/i.test(
          body,
        )
      )
        continue
      const topic = /ebitda|margin|profita/i.test(body)
        ? 'margin'
        : /input cost|raw material|commodity|freight/i.test(body)
          ? 'cost'
          : /volume|growth|sales|revenue|demand|order book/i.test(body)
            ? 'demand'
            : /capacity|capex/i.test(body)
              ? 'investment'
              : null
      if (!topic) continue
      const direction =
        /(?:cut|lower|reduc|revis\w* down|compress|declin|weaker|decreas|soften|contract|fall)/i.test(
          body,
        )
          ? -1
          : /(?:increas|upgrad|rais|improv|expand|strengthen|ris[ei]|grow by|higher)/i.test(body)
            ? 1
            : 0
      const numeric = /\d[\d,.]*\s*(?:%|percent|basis points|bps|crores?)/i.test(body)
      const horizon =
        /(?:FY\s*['’]?\d|next (?:year|quarter)|coming (?:quarter|year)|second half|this (?:quarter|year)|going forward)/i.test(
          body,
        )
      const score =
        Number(numeric) * 2 +
        Number(horizon) +
        Number(topic === 'margin') * 3 +
        Number(/guidance/i.test(body)) * 2
      candidates.push({
        topic,
        body,
        page: i + 1,
        direction: /\b(?:no|not|never|without)\b/i.test(body) ? 0 : direction,
        numeric,
        horizon,
        score,
      })
    }
  })
  return candidates.sort((a, b) => b.score - a.score || a.page - b.page).slice(0, 3)
}
export async function collectQuote(db, row) {
  if (!isTranscriptUrl(row.link)) return
  let payload
  try {
    const bytes = await readRemote(row.link, 7e6, 22000)
    const items = extractGuidance(await pdfPages(bytes))
    payload = { state: items.length ? 'candidate' : 'no match', items, hash: digest(bytes) }
  } catch (e) {
    if (/HTTP (429|403|5)|timeout|fetch failed|timed out/i.test(e.message)) throw e
    payload = { state: 'review', items: [] }
  }
  db.prepare('INSERT OR IGNORE INTO quotes VALUES(?,?,?)').run(
    row.id,
    Date.now(),
    JSON.stringify(payload),
  )
  return payload.state
}
export function quoteQueue(db, after = 0) {
  return db
    .prepare(
      "SELECT s.id,s.link,s.symbol,s.stamp,s.isin FROM signals s LEFT JOIN quotes q ON s.id=q.id WHERE s.kind='transcript' AND q.id IS NULL AND s.stamp>=? ORDER BY s.stamp DESC,s.id",
    )
    .all(after)
    .filter((r) => isTranscriptUrl(r.link))
}
