import test from 'node:test'
import assert from 'node:assert/strict'
import { collector } from '../server/collector.mjs'
import { parseFeed } from '../server/exchange.mjs'
const item =
  '<item><title>Issuer (500001)</title><link>https://www.bseindia.com/xml-data/corpfiling/AttachLive/123.pdf</link><description>Financial results</description><pubDate>28-Dec-2026 12:00:00</pubDate><guid>123</guid><category>test</category></item>'
const xml = (n) =>
  '<rss><channel><title>Announcements</title>' + item.repeat(n) + '</channel></rss>'
test('A large announcement day is valid RSS. Filings keep their original budget', () => {
  const raw = xml(10341)
  const result = parseFeed(raw, 'notices')
  assert.equal(result.rawCount, 10341)
  assert.equal(result.entries.length, 1)
  assert.throws(() => parseFeed(raw, 'results'), /XML size/)
  assert.throws(() => parseFeed(xml(27200), 'notices'), /XML size/)
})
function setup(request) {
  const meta = new Map()
  return collector({
    store: { meta: (k) => meta.get(k), put: (k, m) => meta.set(k, m), add: (rows) => rows.length },
    request,
    notify() {},
  })
}
test('Separate seven-digit fund disclosures from unsupported company documents', () => {
  const feed = parseFeed(
    xml(1).replace(
      '</channel>',
      item.replace('500001', '9000012').replace('<item>', '<item><scripcode>9000012</scripcode>') +
        '</channel>',
    ),
    'notices',
  )
  assert.equal(feed.outside, 1)
  assert.equal(feed.invalid, 0)
  assert.equal(feed.entries.length, 1)
})
test('Retry one broken connection, persist the validator, and retain last success on rejection', async () => {
  const attempts = []
  const c = setup(async (_, options) => {
    attempts.push(options)
    if (attempts.length === 1) throw Error('fetch failed')
    if (attempts.length === 2) return { bytes: Buffer.from(xml(1)), etag: 'v1' }
    if (attempts.length === 3) return { unchanged: true }
    throw Error('BSE HTTP 429')
  })
  const read = () => c.health().find((f) => f.id === 'notices')
  await c.poll('notices')
  assert.deepEqual(
    attempts.map((a) => a.compressed),
    [true, false],
  )
  assert.equal(read().retried, true)
  assert.equal(read().newest, '2026-12-28T06:30:00.000Z')
  await c.poll('notices')
  const last = read().success
  assert.equal(attempts[2].etag, 'v1')
  assert.equal(read().rawCount, 1)
  await c.poll('notices')
  assert.equal(attempts.length, 4)
  assert.equal(read().success, last)
  assert.equal(read().error, 'BSE HTTP 429')
  assert.ok(read().next > Date.now() + 1700000)
})
test('Recheck a header-only BSE reply once, then keep the previous nonempty check visible', async () => {
  const responses = [0, 1, 0, 0, 0]
  const modes = []
  const c = setup(async (_, o) => {
    modes.push(o.compressed)
    return { bytes: Buffer.from(xml(responses.shift())) }
  })
  const read = () => c.health().find((f) => f.id === 'notices')
  await c.poll('notices')
  const last = read().success
  assert.equal(read().rawCount, 1)
  assert.equal(read().retried, true)
  await c.poll('notices')
  await c.poll('notices')
  assert.equal(read().rawCount, 0)
  assert.equal(read().lastPopulated, last)
  assert.deepEqual(modes, [true, false, true, false, true])
})
test('A hung notices request does not delay the results feed', async () => {
  let release
  const stall = new Promise((r) => {
    release = r
  })
  const c = setup(async (url) =>
    url.includes('announcements')
      ? stall
      : { bytes: Buffer.from(xml(1).replace('Announcements', 'Financial results')) },
  )
  const waiting = c.poll('notices')
  await c.poll('results')
  assert.equal(c.health().find((f) => f.id === 'results').matched, 1)
  release({ bytes: Buffer.from(xml(1)) })
  await waiting
})
