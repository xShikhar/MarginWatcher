import { digest } from './exchange.mjs'
import { readRemote, isTranscriptUrl } from './signal-store.mjs'
import { pdfPages } from './guidance.mjs'

// This is a post-capture review annotation, never an input to the sealed model.
export function speakerFor(pages, quote) {
  const page = pages[quote.page - 1] || ''
  const pos = page.indexOf(quote.body)
  if (pos < 0) return { state: 'text mismatch' }
  const tail = (pages[quote.page - 2] || '').slice(-1600) + ' ' + page.slice(0, pos + quote.body.length)
  const start = tail.length - quote.body.length
  const labels = [
    ...tail.matchAll(
      /(?:^|[\s.!?])(?:Mr\. |Ms\. |Dr\. )?([A-Z][A-Za-z'-]+(?:\s+(?:[A-Z][A-Za-z'-]+|[A-Z]\.)){1,3})\s*:/g,
    ),
  ].filter((m) => m.index <= start + 1)
  const last = labels.at(-1)
  if (!last || start - last.index > 1600) return { state: 'unresolved' }
  const who = last[1].trim()
  const preceding = tail.slice(last.index, start)
  if (
    /(?:moderator|participant|analyst|operator)\s*:/i.test(preceding) ||
    quote.body.slice(8).match(/\b[A-Z][a-z]+ [A-Z][a-z]+:/)
  )
    return { state: 'unresolved' }
  const intro = pages.slice(0, 4).join(' ').replace(/\s+/g, ' ')
  const literal = who.replace(/[.*+?^$()|[\]\\]/g, '\\$&')
  const role = new RegExp(
    '\\b' +
      literal +
      '\\b\\s*(?:[,–:-]|\\bis\\b|\\bthe\\b|\\s){0,5}(?:the )?(chief (?:executive|operating|financial|technical|technology) officer|managing director|executive director|president|chairman|CEO|MD|JMD|CFO|CTO|COO|director)\\b',
    'i',
  ).exec(intro)
  const context = tail.slice(Math.max(0, start - 200), start).trim()
  if (role) return { state: 'roster match', speaker: who, title: role[1], context }
  return { state: 'unverified speaker', speaker: who, context }
}
export function speakerQueue(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS attribution(k TEXT PRIMARY KEY,review TEXT); CREATE INDEX IF NOT EXISTS signal_link ON signals(link)',
  )
  const exists = db.prepare('SELECT review FROM attribution WHERE k=?')
  const hash = db.prepare(
    "SELECT json_extract(q.payload,'$.hash') hash FROM signals s JOIN quotes q ON s.id=q.id WHERE s.link=? AND s.stamp=? LIMIT 1",
  )
  const write = db.prepare('INSERT OR IGNORE INTO attribution VALUES(?,?)')
  const key = (g) => digest(g.link + '|' + g.stamp + '|' + g.page + '|' + g.body)
  const lookup = (g) => (g ? JSON.parse(exists.get(key(g))?.review || 'null') : null)
  return {
    lookup,
    async next(rows) {
      const quote = rows
        .map((x) => x.factors.guidance)
        .find((g) => g && isTranscriptUrl(g.link) && !lookup(g))
      if (!quote) return false
      let review
      try {
        const original = hash.get(quote.link, quote.stamp)?.hash
        const pdf = await readRemote(quote.link, 7e6, 22000)
        review =
          original && original === digest(pdf)
            ? speakerFor(await pdfPages(pdf, Math.max(4, quote.page)), quote)
            : { state: 'source changed' }
      } catch (e) {
        if (/HTTP (429|403|5)|timeout|fetch failed|timed out/i.test(e.message)) throw e
        review = { state: 'manual review' }
      }
      write.run(key(quote), JSON.stringify(review))
      return true
    },
  }
}
