import { createTerminal, indices } from './terminal.mjs'
import { DatabaseSync } from 'node:sqlite'
import { streamFeed } from './stream.mjs'
import { brokerSecret } from './upstox-setup.mjs'
import { download, digest, scrips } from './exchange.mjs'
export const bhavUrl = (day) =>
  'https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_' +
  day.replaceAll('-', '') +
  '_F_0000.CSV'
const stamp = () => new Date().toISOString()
const india = (ms) => new Date(ms + 19800000)
const isoDate = (ms) => india(ms).toISOString().slice(0, 10)
const weekday = (d) => ![0, 6].includes(d.getUTCDay())
const round = (x) => Math.round(x * 100) / 100
const median = (a) => {
  const v = a.slice().sort((a, b) => a - b)
  return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2
}
export function candidates(ms) {
  const days = []
  for (let i = 0; i < 43; i++) {
    const t = ms - i * 86400000,
      d = india(t)
    if (!weekday(d) || (!i && d.getUTCHours() * 60 + d.getUTCMinutes() < 960)) continue
    days.push(isoDate(t))
  }
  return days
}
function split(line) {
  if (!line.includes('"')) return line.split(',')
  let field = '',
    out = [],
    quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        field += '"'
        i++
      } else quoted = !quoted
    } else if (c === ',' && !quoted) {
      out.push(field)
      field = ''
    } else field += c
  }
  if (quoted) throw Error('Malformed CSV')
  return [...out, field]
}
export function parseClose(raw, day, min = 1000) {
  const lines = raw.trim().split(/\r?\n/)
  const columns = split(lines.shift()).map((s) => s.trim())
  const pick = [
    'TradDt',
    'Sgmt',
    'Src',
    'FinInstrmTp',
    'FinInstrmId',
    'ISIN',
    'TckrSymb',
    'SctySrs',
    'FinInstrmNm',
    'OpnPric',
    'HghPric',
    'LwPric',
    'ClsPric',
    'PrvsClsgPric',
    'TtlTradgVol',
    'TtlTrfVal',
    'TtlNbOfTxsExctd',
  ].map((s) => columns.indexOf(s))
  if (pick.includes(-1)) throw Error('Unrecognized BSE closing report')
  const entries = [],
    seen = new Set()
  let rejected = 0
  for (const line of lines) {
    if (!line.trim()) continue
    const fields = split(line)
    if (fields.length !== columns.length) throw Error('Invalid daily file columns')
    const [date, segment, venue, kind, code, isin, symbol, series, name, ...values] = pick.map(
      (i) => fields[i].trim(),
    )
    if (date !== day || venue !== 'BSE' || segment !== 'CM') throw Error('Unexpected BSE session')
    if (
      kind !== 'STK' ||
      !/^INE[A-Z0-9]{9}$/.test(isin) ||
      !['A', 'B', 'X', 'XT', 'T', 'Z', 'M', 'MT', 'MS', 'TS'].includes(series)
    )
      continue
    if (!/^\d{6}$/.test(code) || !name || !symbol || seen.has(code))
      throw Error('Ambiguous security identity')
    const [open, high, low, close, prev, vol, value, trades] = values.map(Number)
    if (
      values.some((x) => !Number.isFinite(Number(x)) || Number(x) <= 0) ||
      low > Math.min(close, open) ||
      high < Math.max(close, open) ||
      !Number.isSafeInteger(vol) ||
      !Number.isSafeInteger(trades)
    ) {
      rejected++
      continue
    }
    seen.add(code)
    entries.push({
      code,
      isin,
      symbol,
      name,
      series,
      open,
      high,
      low,
      close,
      prev,
      vol,
      value,
      trades,
      move: round((close / prev - 1) * 100),
    })
  }
  if (entries.length < min || rejected > entries.length * 0.08)
    throw Error('Closing file coverage check failed')
  return { entries, rejected }
}
export function categorize(item) {
  const s = item.description.toLowerCase()
  if (item.kind === 'scheduled') return 'Meeting'
  if (item.kind) return 'Earnings'
  if (
    /trading window|postal ballot|voting|newspaper|share certificate|book closure|scrutiniz|scrutinis/.test(
      s,
    )
  )
    return 'Routine'
  if (
    /\b(orders?|contract|tender|bidder|letter of (?:award|intent)|project won|capacity expansion|commissioning)\b/.test(
      s,
    ) &&
    !/court|tribunal|penalty|regulatory|assessment order|adjudicat/.test(s)
  )
    return 'Business'
  if (
    /litigat|penalt|demand notice|demand order|tax order|default|fraud|insolven|regulatory action|credit rating|rating agency|suspension|tribunal|dispute/.test(
      s,
    )
  )
    return 'Risk'
  if (/acqui[rs]|merger|subsidiar|divest|joint venture|amalgamat|sale of stake/.test(s))
    return 'Deals'
  if (
    /dividend|allotment|buy.back|buyback|bonus|split|fund rais|rights issue|debenture|pledge|convertible|record date/.test(
      s,
    )
  )
    return 'Capital'
  if (
    /resign|appointed|appointment|relinquish|director|chief |management|auditor|cessation|secretary/.test(
      s,
    )
  )
    return 'Leadership'
  return 'Other'
}
export function scoreSession(x, history) {
  const comparable = history.filter((y) => y.isin === x.isin).slice(0, 20)
  const base = comparable.length >= 5 ? median(comparable.map((h) => h.vol)) : null
  const logs = comparable.map((y) => Math.log(y.vol))
  const mid = logs.length >= 15 ? median(logs) : null
  const mad = mid != null ? median(logs.map((v) => Math.abs(v - mid))) : 0
  return {
    ...x,
    volumeZ: mid != null && mad > 1e-6 ? round((0.67448975 * (Math.log(x.vol) - mid)) / mad) : null,
    relative: base ? round(x.vol / base) : null,
    observations: comparable.length,
    median: base,
    spark: [
      ...comparable
        .slice(0, 9)
        .reverse()
        .map((h) => h.close),
      x.close,
    ],
  }
}
export function validQuotes(raw, keys, now) {
  const points = []
  for (const p of Object.values(raw?.data || {})) {
    const code = keys.get(p.instrument_token),
      price = p.last_price,
      prev = Number.isFinite(p.net_change) ? price - p.net_change : p.ohlc?.close,
      at = Number(p.last_trade_time)
    if (
      !code ||
      !Number.isFinite(price) ||
      price <= 0 ||
      !Number.isFinite(prev) ||
      prev <= 0 ||
      !Number.isFinite(at) ||
      at > now + 5000 ||
      at < now - 120000
    )
      continue
    points.push({ code, price, at, move: round((price / prev - 1) * 100) })
  }
  return points
}
export function createDesk(
  file,
  {
    notify = () => {},
    request = download,
    token = process.env.MW_UPSTOX_TOKEN,
    localSecrets,
    watch = () => [],
    onTrades = () => {},
    onTerminal = () => {},
    onBulletins = () => {},
    extra = process.env.MW_QUOTE_CODES || '',
  } = {},
) {
  const db = new DatabaseSync(file)
  db.exec(
    'PRAGMA journal_mode=WAL; PRAGMA busy_timeout=4000; CREATE TABLE IF NOT EXISTS sessions(day TEXT PRIMARY KEY,hash TEXT,count INTEGER,skipped INTEGER,checked TEXT,center REAL);CREATE TABLE IF NOT EXISTS prices(code TEXT,day TEXT,isin TEXT,symbol TEXT,close REAL,vol INTEGER,move REAL,info TEXT,PRIMARY KEY(code,day));CREATE INDEX IF NOT EXISTS price_date ON prices(day);CREATE TABLE IF NOT EXISTS bulletins(seq INTEGER PRIMARY KEY,id TEXT UNIQUE,code TEXT,category TEXT,stamp TEXT,body TEXT);CREATE INDEX IF NOT EXISTS wire_time ON bulletins(stamp DESC);CREATE INDEX IF NOT EXISTS by_issuer ON bulletins(code,stamp DESC);CREATE TABLE IF NOT EXISTS retry(day TEXT PRIMARY KEY,at INTEGER,reason TEXT,attempts INTEGER)',
  )
  const transaction = (fn) => {
    db.exec('BEGIN IMMEDIATE')
    try {
      const r = fn()
      db.exec('COMMIT')
      return r
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  let revision = Number(db.prepare('SELECT coalesce(max(seq),0) n FROM bulletins').get().n),
    cache,
    stopped = false,
    task,
    timer,
    quoteTask,
    nextQuote = 0,
    lastCheck = null
  const provision = localSecrets && !token
  if (provision) token = brokerSecret(localSecrets)
  let checkSecret = 0
  let broker = { enabled: !!token, points: [], at: null, error: null }
  let publishTimer,
    lastTick = 0
  const mergeQuotes = (updates, source) => {
    if (stopped) return
    const now = Date.now()
    const current = new Map(
      broker.points.filter((x) => now - x.at <= 120000).map((x) => [x.code, x]),
    )
    const fresh = []
    for (const p of updates) {
      const prior = current.get(p.code)
      if (
        prior &&
        (prior.at > p.at ||
          (prior.at === p.at &&
            prior.price === p.price &&
            prior.move === p.move &&
            prior.source === source))
      )
        continue
      current.set(p.code, { ...p, source })
      fresh.push(p)
    }
    if (!fresh.length) return
    broker = { enabled: true, points: [...current.values()], at: now, source, error: null }
    if (source === 'WebSocket') lastTick = now
    onTrades(fresh)
    publishTimer ??= setTimeout(() => {
      publishTimer = null
      notify()
    }, 850)
  }
  const pendingPrices = new Map(),
    pendingBooks = new Map()
  let flush,
    refocus,
    activeUntil = 0,
    watchCodes = []
  const focused = new Map()
  function cancelPending() {
    clearTimeout(flush)
    flush = undefined
    pendingPrices.clear()
    pendingBooks.clear()
  }
  // Keep the UI responsive under bursts. The alert engine still sees every valid trade.
  function publish(points, books = []) {
    mergeQuotes(
      points.filter((p) => !p.code.startsWith('@')),
      'WebSocket',
    )
    if (stopped || Date.now() >= activeUntil) return
    for (const p of points)
      if ((pendingPrices.get(p.code)?.at ?? 0) <= p.at) pendingPrices.set(p.code, p)
    for (const b of books)
      if (focused.has(b.code) && (pendingBooks.get(b.code)?.at ?? 0) <= b.at)
        pendingBooks.set(b.code, b)
    if (!pendingPrices.size && !pendingBooks.size) return
    flush ??= setTimeout(() => {
      const packet = {
        at: Date.now(),
        points: [...pendingPrices.values()],
        books: [...pendingBooks.values()],
      }
      cancelPending()
      if (!stopped && packet.at < activeUntil) onTerminal(packet)
    }, 150)
  }
  const createStream = () => streamFeed({ token, update: publish })
  let stream = createStream()
  function refreshSecret(ms) {
    if (!provision || ms < checkSecret) return
    checkSecret = ms + 10000
    let next
    try {
      next = brokerSecret(localSecrets)
    } catch {
      next = ''
    }
    if (next === token) return
    stream.close()
    cancelPending()
    focused.clear()
    token = next
    broker = { enabled: !!token, points: [], at: null, error: null }
    stream = createStream()
    lastTick = 0
    nextQuote = 0
    notify()
  }
  let days = db.prepare('SELECT * FROM sessions ORDER BY day DESC LIMIT 21').all()
  if (days[0]) lastCheck = { at: days[0].checked, day: days[0].day, error: null }
  const wireStats = () => db.prepare('SELECT count(*) n, max(stamp) latest FROM bulletins').get()
  let info = wireStats()
  function add(items, imported = false) {
    const insert = db.prepare(
      'INSERT OR IGNORE INTO bulletins(id,code,category,stamp,body) VALUES(?,?,?,?,?)',
    )
    const seen = stamp()
    const accepted = []
    const added = transaction(() => {
      let n = 0
      for (const x of [...items].reverse()) {
        const category = categorize(x)
        const { id, code, name, description, link, published } = x
        const body = {
          id,
          code,
          name,
          description: description.slice(0, 850),
          link,
          published,
          seen,
          imported,
          category,
        }
        const changed = Number(
          insert.run(id, code, category, published || seen, JSON.stringify(body)).changes,
        )
        if (changed && !imported) accepted.push(body)
        n += changed
      }
      return n
    })
    if (added) {
      revision += added
      info = wireStats()
      if (accepted.length) onBulletins(accepted)
    }
    return added
  }
  function ingest(bytes, day, min) {
    const { entries, rejected } = parseClose(bytes.toString('utf8'), day, min)
    const hash = digest(bytes)
    const insert = db.prepare('INSERT INTO prices VALUES(?,?,?,?,?,?,?,?)')
    transaction(() => {
      db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)').run(
        day,
        hash,
        entries.length,
        rejected,
        stamp(),
        median(entries.map((x) => x.move)),
      )
      for (const p of entries)
        insert.run(p.code, day, p.isin, p.symbol, p.close, p.vol, p.move, JSON.stringify(p))
      db.prepare('DELETE FROM retry WHERE day=?').run(day)
    })
    days = db.prepare('SELECT * FROM sessions ORDER BY day DESC LIMIT 21').all()
    cache = null
  }
  function snapshot() {
    if (cache) return cache
    if (!days.length) return { items: [], days: [] }
    const latest = days[0].day
    const map = Map.groupBy(
      db
        .prepare('SELECT code,isin,close,vol FROM prices WHERE day<? AND day>=? ORDER BY day DESC')
        .all(latest, days.at(-1).day),
      (x) => x.code,
    )
    const items = db
      .prepare('SELECT info FROM prices WHERE day=? ORDER BY code')
      .all(latest)
      .map(({ info }) => {
        const x = JSON.parse(info)
        return scoreSession(x, map.get(x.code) || [])
      })
    cache = { items, days: days.map((d) => ({ ...d, url: bhavUrl(d.day) })) }
    return cache
  }
  function history(code) {
    return db
      .prepare('SELECT day,info FROM prices WHERE code=? ORDER BY day DESC LIMIT 60')
      .all(code)
      .map((r) => ({ day: r.day, ...JSON.parse(r.info) }))
      .reverse()
  }
  function wire({ category = '', codes = [], search = '', page = 1, limit = 25, after = 0 } = {}) {
    const args = [after],
      where = ['seq>?']
    if (codes.length) {
      where.push('code IN (' + codes.map(() => '?').join(',') + ')')
      args.push(...codes)
    }
    if (category) {
      where.push('category=?')
      args.push(category)
    }
    if (search) {
      where.push(
        "instr(lower(json_extract(body,'$.name')||' '||code||' '||json_extract(body,'$.description')),?)>0",
      )
      args.push(search.trim().toLowerCase())
    }
    const sql = ' FROM bulletins WHERE ' + where.join(' AND ')
    const total = db.prepare('SELECT count(*) n' + sql).get(...args).n
    page = Math.max(1, Math.min(page, Math.ceil(total / limit)))
    const items = db
      .prepare('SELECT seq,body' + sql + ' ORDER BY stamp DESC,seq DESC LIMIT ? OFFSET ?')
      .all(...args, limit, (page - 1) * limit)
      .map((x) => ({ ...JSON.parse(x.body), seq: x.seq }))
    return { items, total, page, size: limit, revision }
  }
  function status() {
    return {
      session: days[0]?.day || null,
      count: days[0]?.count || 0,
      sessions: days.length,
      version: days.map((x) => x.day).join('.'),
      wire: revision,
      bulletins: info.n,
      latest: info.latest,
      lastCheck,
      broker: { ...broker, ...stream.status() },
    }
  }
  async function poll(ms = Date.now()) {
    const options = candidates(ms).filter((day) => days.length < 21 || day > days.at(-1).day)
    const day = options.find(
      (d) =>
        !days.some((t) => t.day === d) &&
        !(db.prepare('SELECT at FROM retry WHERE day=?').get(d)?.at > ms),
    )
    if (!day) return false
    try {
      const { bytes } = await request(bhavUrl(day), { max: 5e6, timeout: 24000 })
      ingest(bytes, day)
      lastCheck = { day, at: stamp(), error: null }
    } catch (e) {
      const attempts =
        (db.prepare('SELECT attempts FROM retry WHERE day=?').get(day)?.attempts || 0) + 1
      const missing = /HTTP 404/.test(e.message)
      const delay = missing
        ? day === isoDate(ms)
          ? 20 * 60000
          : 86400000
        : Math.min(3600000, 90000 * 2 ** Math.min(5, attempts - 1))
      const error = missing ? 'No report published' : String(e.message).slice(0, 98)
      db.prepare('INSERT OR REPLACE INTO retry VALUES(?,?,?,?)').run(
        day,
        ms + delay,
        error,
        attempts,
      )
      lastCheck = { day, at: stamp(), error }
    }
    notify()
    return true
  }
  const latestIsin = db.prepare('SELECT isin FROM prices WHERE day=? AND code=?')

  const terminal = createTerminal({
    credential: () => token,
    lookup: (code) => days[0] && latestIsin.get(days[0].day, code)?.isin,
    focus: (code, list) => {
      const changed =
        !focused.has(code) || watchCodes.join() !== list.join() || Date.now() >= activeUntil
      // Support a few concurrent chart tabs without flapping between subscriptions.
      focused.delete(code)
      focused.set(code, Date.now() + 18000)
      if (focused.size > 4) focused.delete(focused.keys().next().value)
      watchCodes = list
      activeUntil = Date.now() + 95000
      if (changed) {
        clearTimeout(refocus)
        refocus = setTimeout(() => {
          if (!stopped && session(Date.now())) subscribe(instruments())
        }, 75)
      }
    },
  })
  function instruments() {
    for (const [code, until] of focused) if (until <= Date.now()) focused.delete(code)
    const codes = [
      ...new Set([
        ...focused.keys(),
        ...watch(),
        ...(Date.now() < activeUntil ? watchCodes : []),
        ...Object.values(scrips),
        ...extra
          .split(',')
          .map((s) => s.trim())
          .filter((x) => /^\d{6}$/.test(x)),
      ]),
    ].slice(0, 300)
    const keys = new Map(
      db
        .prepare(
          'SELECT code,isin FROM prices WHERE day=? AND code IN (' +
            codes.map(() => '?').join(',') +
            ')',
        )
        .all(days[0].day, ...codes)
        .map((p) => ['BSE_EQ|' + p.isin, p.code]),
    )
    return keys
  }
  function session(ms) {
    const d = india(ms),
      minutes = d.getUTCHours() * 60 + d.getUTCMinutes()
    return token && days.length && weekday(d) && minutes >= 555 && minutes <= 930
  }
  function subscribe(keys) {
    if (Date.now() >= activeUntil) return void stream.ensure(keys)
    const combined = new Map(keys),
      full = new Set()
    for (const [key, code] of keys) if (focused.has(code)) full.add(key)
    for (const [key, name] of indices) combined.set(key, '@' + name)
    void stream.ensure(combined, full)
  }
  async function quotes(ms, keys) {
    if (!keys.size) return
    const active = stream
    const url = new URL('https://api.upstox.com/v2/market-quote/quotes')
    url.searchParams.set('instrument_key', [...keys.keys()].join(','))
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(9000),
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      })
      if (!res.ok) {
        await res.body?.cancel()
        throw Error('Quote provider HTTP ' + res.status)
      }
      const points = validQuotes(await res.json(), keys, Date.now())
      if (active !== stream || stopped) return
      if (points.length) mergeQuotes(points, 'Snapshot')
      else if (!broker.points.length) broker.error = 'No recent trades returned'
    } catch (e) {
      if (active !== stream || stopped) return
      if (!broker.points.length)
        broker.error = e.message.startsWith('Quote provider HTTP')
          ? e.message
          : 'Quote service unavailable'
      nextQuote = ms + 300000
    }
    notify()
  }
  function tick() {
    const ms = Date.now()
    if (stopped) return
    refreshSecret(ms)
    if (!task)
      task = poll(ms)
        .catch((e) => console.error('Daily file', e.message))
        .finally(() => (task = null))
    if (session(ms)) {
      const keys = instruments()
      const was = stream.status().connected
      subscribe(keys)
      if (!quoteTask && ms >= nextQuote && (!was || ms - lastTick > 30000)) {
        nextQuote = ms + 30000
        quoteTask = quotes(ms, keys)
          .catch(() => {})
          .finally(() => (quoteTask = null))
      }
    } else if (token) {
      stream.close()
      if (broker.points.length) {
        broker.points = []
        notify()
      }
    }
    const recent = broker.points.filter((p) => ms - p.at <= 120000)
    if (recent.length !== broker.points.length) {
      broker.points = recent
      notify()
    }
  }
  return {
    terminal,
    ranking: (codes = []) => {
      const tracked = new Set(codes)
      const rows = db
        .prepare(
          "SELECT code,symbol FROM prices WHERE day IN (SELECT day FROM sessions ORDER BY day DESC LIMIT 21) GROUP BY code,symbol ORDER BY sum(json_extract(info,'$.value')) DESC",
        )
        .all()
      return [
        ...new Set(
          rows
            .sort((a, b) => Number(tracked.has(b.code)) - Number(tracked.has(a.code)))
            .map((x) => x.symbol),
        ),
      ]
    },
    ingest,
    history,
    wire,
    add,
    status,
    poll,
    snapshot,
    start() {
      tick()
      timer = setInterval(tick, 4000)
      timer.unref()
    },
    async close() {
      stopped = true
      clearTimeout(publishTimer)
      clearTimeout(refocus)
      cancelPending()
      stream.close()
      clearInterval(timer)
      await Promise.allSettled([task, quoteTask])
      db.close()
    },
  }
}
