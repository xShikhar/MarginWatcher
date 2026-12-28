import {
  sources,
  download,
  parseFeed,
  parseResult,
  randId,
  digest,
  transcript,
} from './exchange.mjs'
import { tembo } from './bootstrap.mjs'
const now = () => new Date().toISOString()
const pause = (ms) => new Promise((r) => setTimeout(r, ms))
const concise = (e) =>
  e.name === 'TimeoutError'
    ? 'BSE request timed out'
    : String(e.message || 'Source unavailable').slice(0, 130)

// URLs actually observed in the 26 December feed. Re-fetch original documents
// on first launch so even a new installation first opened at night has a history.
export function archive() {
  const item = (code, name, link, description, kind, published = null) => {
    const xmlURL = kind === 'result' ? link.replace(/\.html$/, '.xml') : null
    return {
      id: randId(code + '|' + (xmlURL || link)),
      code,
      name,
      kind,
      link,
      description,
      published,
      xmlURL,
      basisHint: xmlURL ? 'standalone' : '',
      archive: true,
    }
  }
  const root =
    'https://www.bseindia.com/XBRLFILES/IFIndasDuplicateUploadDocument/Integrated_Finance_Ind_As_'
  return [
    item(
      '544987',
      'Tembo Global Industries Ltd',
      root + '544987_26122026030903_IFIndAs.html',
      'Standalone quarterly results for September 2026.',
      'result',
    ),
    item(
      '544498',
      'Oval Projects Engineering Ltd',
      root + '544498_26122026173541_IFIndAs.html',
      'Standalone six-month results to September 2026.',
      'result',
    ),
    item(
      '532795',
      'Siti Networks Ltd',
      'https://www.bseindia.com/xml-data/corpfiling/AttachLive/3396c9fa-1b84-4753-8d1d-992ec2a1d1dd.pdf',
      'Follow-up to a previously submitted financial result.',
      'announcement',
      '2026-12-26T16:19:40.000Z',
    ),
    item(
      '523411',
      'ADC India Communications Ltd',
      'https://www.bseindia.com/xml-data/corpfiling/AttachLive/5820003c-569c-47ca-9819-8147eb75c8ac.pdf',
      'Board meeting scheduled for 12 February 2027 to consider results.',
      'scheduled',
      '2026-12-26T07:36:27.000Z',
    ),
    item(
      '500877',
      'Apollo Tyres',
      transcript,
      'Management and analyst discussion of Q2 FY27 earnings, including raw materials and pricing.',
      'commentary',
    ),
  ]
}
export function collector({
  store,
  brain,
  notify,
  interval = 90,
  request = download,
  desk,
  onResult,
}) {
  let stopping = false,
    timer,
    work,
    ticking = false
  const polling = Object.keys(sources),
    ms = interval * 1000
  const active = new Map()
  const health = () => polling.map((id) => ({ id, url: sources[id], ...store.meta('feed:' + id) }))
  async function poll(id) {
    const prev = store.meta('feed:' + id) || {}
    let meta
    try {
      const began = Date.now()
      const opts = id === 'notices' ? { max: 12e6, timeout: 26000, compressed: true } : {}
      let reply,
        retried = false
      try {
        reply = await request(sources[id], { etag: prev.etag, ...opts })
      } catch (e) {
        const reason = [e.name, e.message, e.code, e.cause?.code].join(' ')
        if (
          id !== 'notices' ||
          /HTTP \d+/.test(reason) ||
          !/timeout|timed out|fetch failed|ECONNRESET|ETIMEDOUT|UND_ERR|Z_DATA_ERROR/i.test(reason)
        )
          throw e
        // A fresh transport, once. Never repeat a rejection or a malformed feed.
        retried = true
        reply = await request(sources[id], {
          ...opts,
          etag: prev.etag,
          compressed: false,
          timeout: 30000,
        })
      }
      let feed = !reply.unchanged && parseFeed(reply.bytes.toString('utf8'), id)
      // A healthy HTTP response can contain just the channel header. Check once
      // on cold start or on the transition from a populated feed to an empty one.
      // Honour a confirmed empty interval without doubling every overnight poll.
      if (
        id === 'notices' &&
        feed &&
        !feed.rawCount &&
        !retried &&
        (prev.rawCount !== 0 ||
          !prev.emptyConfirmedAt ||
          Date.now() - prev.emptyConfirmedAt >= 3600000)
      ) {
        retried = true
        reply = await request(sources[id], { ...opts, compressed: false, timeout: 30000 })
        feed = parseFeed(reply.bytes.toString('utf8'), id)
      }
      if (feed && id === 'notices') desk?.add(feed.bulletins)
      const inserted = feed ? store.add(feed.entries) : 0
      const last = now()
      meta = {
        ...prev,
        rawCount: feed ? feed.rawCount : prev.rawCount,
        matched: feed ? feed.entries.length : prev.matched,
        invalid: feed ? feed.invalid : prev.invalid,
        outside: feed ? feed.outside : prev.outside,
        success: last,
        checked: last,
        failures: 0,
        duration: Date.now() - began,
        retried,
        emptyConfirmedAt: feed
          ? feed.rawCount
            ? null
            : retried
              ? Date.now()
              : prev.emptyConfirmedAt
          : prev.emptyConfirmedAt,
        lastPopulated:
          feed && feed.rawCount
            ? last
            : (prev.lastPopulated ?? (prev.rawCount ? prev.success : null)),
        bytes: reply.bytes?.length ?? prev.bytes,
        newest: feed
          ? [...feed.bulletins, ...feed.entries].reduce(
              (a, x) => (x.published && (!a || x.published > a) ? x.published : a),
              null,
            )
          : prev.newest,
        added: inserted,
        etag: reply.unchanged ? prev.etag : reply.etag,
        error: null,
        next: Date.now() + ms,
      }
    } catch (e) {
      const failures = (prev.failures || 0) + 1
      meta = {
        ...prev,
        failures,
        checked: now(),
        added: 0,
        error: concise(e),
        next:
          Date.now() +
          (/HTTP (429|403)/.test(e.message)
            ? 1800000
            : Math.min(600000, ms * 2 ** Math.min(failures - 1, 6))),
      }
    }
    store.put('feed:' + id, meta)
    notify()
  }
  async function processOne(item) {
    let downloaded = false
    try {
      const result = item.kind === 'result'
      if (result && !item.xmlURL) throw Error('No supported XBRL link in this announcement.')
      const url = result ? item.xmlURL : item.link
      let reply
      try {
        reply = await request(url, { max: result ? 6e6 : 12e6, timeout: 20000 })
      } catch (e) {
        if (!result && url.includes('/AttachLive/') && e.message.includes('404'))
          reply = await request(url.replace('/AttachLive/', '/AttachHis/'), { max: 12e6 })
        else throw e
      }
      const { bytes } = reply
      const hash = digest(bytes)
      if (result) {
        if (!bytes.subarray(0, 500).toString().includes('<'))
          throw Error('No XML document received')
        downloaded = true
        const report = parseResult(bytes.toString('utf8'), item)
        store.save(item.id, report, hash)
        if (!item.archive && store.get(item.id)?.stage === 'ready')
          onResult?.(report, item.id, item.published)
      } else {
        if (!bytes.subarray(0, 1024).includes(Buffer.from('%PDF-')))
          throw Error('No readable PDF at the source link')
        downloaded = true
        const clips = await brain.run({ mode: 'pdf', bytes })
        store.documents(item.id, clips, hash)
      }
    } catch (e) {
      if (!downloaded && item.archive && item.id === archive()[0].id) {
        store.save(item.id, tembo.report, tembo.hash)
      } else store.fail(item.id, concise(e), !downloaded)
    }
    notify()
  }
  // A single, rate-limited consumer drains durable jobs independently of feed polling.
  async function drain() {
    while (!stopping) {
      const entry = store.next()
      if (!entry) break
      await processOne(JSON.parse(entry))
      await pause(600)
    }
  }
  async function tick() {
    if (stopping || ticking) return
    ticking = true
    try {
      const due = polling.filter((id) => (store.meta('feed:' + id)?.next || 0) <= Date.now())
      for (const id of due)
        if (!active.has(id)) {
          active.set(
            id,
            poll(id)
              .catch((e) => console.error('Feed refresh', concise(e)))
              .finally(() => active.delete(id)),
          )
        }
      if (!work && store.next())
        work = drain()
          .catch((e) => console.error('Filing queue', concise(e)))
          .finally(() => (work = null))
    } finally {
      ticking = false
    }
  }
  function start() {
    store.add(archive())
    for (const id of polling) {
      const prev = store.meta('feed:' + id)
      if (
        prev?.error &&
        /timeout|timed out|Unexpected XML size|fetch failed/i.test(prev.error) &&
        Date.now() - Date.parse(prev.checked) > ms
      )
        store.put('feed:' + id, { ...prev, next: Date.now() })
    }
    tick()
    timer = setInterval(tick, 1500)
    timer.unref()
  }
  return {
    start,
    health,
    poll,
    processOne,
    async close() {
      stopping = true
      clearInterval(timer)
      await Promise.allSettled([...active.values(), work])
    },
  }
}
