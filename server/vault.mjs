import { allowedRequest, configuredOrigin, requestBudget } from './protection.mjs'
import { DatabaseSync } from 'node:sqlite'
import { triggerText } from './monitor42.mjs'
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
const encode = (secret, salt) =>
  promisify(scrypt)(secret, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 })
const digest = (s) => createHash('sha256').update(s).digest('hex')
const token = (req) =>
  digest((req.headers.cookie || '').match(/(?:^|;\s*)mw_session=([a-f0-9]{64})(?:;|$)/)?.[1] || '')
export const publicHost = () =>
  Boolean(
    process.env.RAILWAY_ENVIRONMENT_ID ||
    process.env.MW_PUBLIC_ORIGIN ||
    process.env.MW_REQUIRE_AUTH === '1' ||
    (process.env.HOST &&
      !['127.0.0.1', 'localhost', '::1'].includes(process.env.HOST) &&
      process.env.MW_LOCAL_ONLY !== '1'),
  )
export async function mountVault(
  app,
  home,
  {
    users,
    required = publicHost(),
    secure = required,
    quoteUser = process.env.MW_QUOTE_USER,
    publicOrigin = process.env.MW_PUBLIC_ORIGIN,
  } = {},
) {
  const origin = configuredOrigin(publicOrigin)
  if (origin && (!required || !secure))
    throw Error('A public origin requires secure authentication')
  const budget = requestBudget()
  if (users === undefined) {
    try {
      users = JSON.parse(process.env.MW_USERS_JSON || '{}')
    } catch {
      throw Error('Invalid MW_USERS_JSON')
    }
  }
  if (!users || Array.isArray(users) || typeof users !== 'object' || Object.keys(users).length > 30)
    throw Error('Invalid account directory')
  const accounts = new Map()
  if (new Set(Object.values(users)).size !== Object.keys(users).length)
    throw Error('Each account requires a different password')
  for (const [name, secret] of Object.entries(users)) {
    if (name === 'local') throw Error('The offline account name is reserved')
    if (
      !/^[A-Za-z0-9_.@-]{1,64}$/.test(name) ||
      typeof secret !== 'string' ||
      secret.length < 16 ||
      secret.length > 256
    )
      throw Error('Use valid usernames and unique passwords of 16–256 characters')
    const salt = randomBytes(24)
    accounts.set(name, { salt, hash: await encode(secret, salt) })
  }
  const enabled = accounts.size > 0
  if (required && !enabled) throw Error('Public server requires MW_USERS_JSON')
  if (quoteUser && enabled && !accounts.has(quoteUser))
    throw Error('MW_QUOTE_USER must name a configured account')
  const permitted = enabled
    ? quoteUser || (accounts.size === 1 ? [...accounts.keys()][0] : null)
    : 'local'
  if (home !== ':memory:') mkdirSync(home, { recursive: true })
  const db = new DatabaseSync(home === ':memory:' ? home : join(home, 'alerts.sqlite'))
  db.exec(
    'PRAGMA journal_mode=WAL;PRAGMA busy_timeout=4000;CREATE TABLE IF NOT EXISTS rules(owner TEXT PRIMARY KEY,config TEXT);CREATE TABLE IF NOT EXISTS alerts(seq INTEGER PRIMARY KEY AUTOINCREMENT,owner TEXT,event TEXT,code TEXT,title TEXT,body TEXT,at INTEGER,seen INTEGER DEFAULT 0,UNIQUE(owner,event));CREATE INDEX IF NOT EXISTS inbox ON alerts(owner,seq);',
  )
  const sessions = new Map(),
    streams = new Map(),
    failures = new Map()
  const prefs = new Map(
    db
      .prepare('SELECT * FROM rules')
      .all()
      .filter((r) => (enabled ? accounts.has(r.owner) : r.owner === 'local'))
      .map((r) => [r.owner, JSON.parse(r.config)]),
  )
  const ttl = 12 * 3600
  let verifying = 0,
    evaluate = () => {},
    changed = () => {},
    queued = false
  const expire = (id) => {
    sessions.delete(id)
    for (const out of streams.get(id) || []) out.end()
    streams.delete(id)
  }
  const cleanup = setInterval(() => {
    for (const [id, s] of sessions) if (s.until <= Date.now()) expire(id)
    for (const [ip, s] of failures) if (s.until <= Date.now()) failures.delete(ip)
  }, 15000)
  cleanup.unref()
  app.addHook('onClose', async () => {
    clearInterval(cleanup)
    db.close()
  })
  app.decorateRequest('account', null)
  app.addHook('onRequest', async (req, res) => {
    const path = req.url.split('?')[0]
    if (
      path === '/' ||
      path === '/index.html' ||
      path === '/appearance.js' ||
      /^\/assets\/[\w.-]+$/.test(path) ||
      path === '/health/live' ||
      path === '/health/ready' ||
      /^\/[\w.-]+\.(svg|ico|png)$/.test(path)
    )
      return
    res.header('cache-control', 'private, no-store')
    if (!allowedRequest(req, { origin, required, secure }))
      return res.code(403).send({ message: 'Same origin required' })
    const key = token(req)
    let s = sessions.get(key)
    if (s && s.until <= Date.now()) {
      expire(key)
      s = null
    }
    req.account = enabled ? (s?.name ?? null) : 'local'
    // This identifier only binds a tab to its login. The HttpOnly cookie
    // remains the sole credential. EventSource cannot set custom headers.
    const view =
      req.headers['x-mw-view'] ?? (path === '/api/v1/live/events' ? req.query?.view : undefined)
    if (view !== undefined && view !== s?.view)
      return res.code(401).send({ message: 'Workspace session changed' })
    if (path !== '/api/session' && !req.account)
      return res.code(401).send({ message: 'Sign in required' })
    if (
      enabled &&
      req.account &&
      path !== '/api/session' &&
      !budget(req.account, req.routeOptions?.url ?? path)
    )
      return res
        .header('retry-after', '3')
        .code(429)
        .send({ message: 'Too many requests. Please retry shortly.' })
  })
  app.addHook('onSend', async (req, res, body) => {
    if (enabled && req.account) res.header('cache-control', 'private, no-store')
    return body
  })
  const session = (name) => ({ enabled, account: name, authenticated: !!name })
  app.get('/api/session', async (req) => ({
    ...session(req.account),
    view: sessions.get(token(req))?.view,
  }))
  const cookie = (value, seconds) =>
    'mw_session=' +
    value +
    '; Path=/; Max-Age=' +
    seconds +
    '; HttpOnly; SameSite=Strict' +
    (secure ? '; Secure' : '')
  app.post('/api/session', async (req, res) => {
    if (req.headers['x-mw-action'] !== 'session' || !enabled) return res.code(403).send({})
    const { name, password } = req.body || {}
    if (
      typeof name !== 'string' ||
      typeof password !== 'string' ||
      password.length > 256 ||
      name.length > 64
    )
      return res.code(400).send({})
    const now = Date.now(),
      ip = req.ip
    const f = failures.get(ip)
    if (verifying >= 2 || (f && f.until > now && f.count >= 8) || (!f && failures.size >= 2048))
      return res.header('retry-after', '60').code(429).send({})
    const account = accounts.get(name),
      ref = account || accounts.values().next().value
    verifying++
    try {
      const actual = await encode(password, ref.salt)
      if (!timingSafeEqual(ref.hash, actual) || !account) {
        const recent = failures.get(ip)
        failures.set(ip, {
          count: recent && recent.until > now ? recent.count + 1 : 1,
          until: now + 60000,
        })
        return res.code(401).send({})
      }
    } finally {
      verifying--
    }
    failures.delete(ip)
    expire(token(req))
    // Limit concurrent sessions, ending the oldest session's event streams too.
    const existing = [...sessions].filter(([, s]) => s.name === name)
    if (existing.length >= 8) expire(existing[0][0])
    const id = randomBytes(32).toString('hex')
    const view = randomBytes(16).toString('hex')
    sessions.set(digest(id), { name, view, until: Date.now() + ttl * 1000 })
    return res.header('set-cookie', cookie(id, ttl)).send({ ...session(name), view })
  })
  app.delete('/api/session', async (req, res) => {
    if (req.headers['x-mw-action'] !== 'session') return res.code(403).send({})
    expire(token(req))
    return res.header('set-cookie', cookie('', 0)).send({})
  })
  function inbox(owner) {
    const items = db
      .prepare(
        'SELECT seq,code,title,body,at,seen FROM alerts WHERE owner=? ORDER BY seq DESC LIMIT 100',
      )
      .all(owner)
    const unread = db.prepare('SELECT count(*) n FROM alerts WHERE owner=? AND seen=0').get(owner).n
    return { ...session(owner), items, unread, rules: prefs.get(owner) || null }
  }
  // A change to a rule or a read receipt can leave max(seq) unchanged.
  // Track revisions per owner, including when no new alert is inserted.
  const started = Date.now()
  const revisions = new Map()
  const version = (owner) => revisions.get(owner) ?? started
  const touch = (owner) => revisions.set(owner, Math.max(Date.now(), version(owner) + 1))
  const insert = db.prepare(
    'INSERT OR IGNORE INTO alerts(owner,event,code,title,body,at) VALUES(?,?,?,?,?,?)',
  )
  function record(owner, id, code, title, body) {
    if (!insert.run(owner, id, code, title, body, Date.now()).changes) return
    db.prepare(
      'DELETE FROM alerts WHERE owner=? AND seq<(SELECT seq FROM alerts WHERE owner=? ORDER BY seq DESC LIMIT 1 OFFSET 999)',
    ).run(owner, owner)
    touch(owner)
    if (!queued) {
      queued = true
      queueMicrotask(() => {
        queued = false
        changed()
      })
    }
  }
  app.get('/api/v1/inbox', async (req) => inbox(req.account))
  app.post('/api/v1/inbox', async (req, res) => {
    if (req.headers['x-mw-action'] !== 'inbox') return res.code(403).send({})
    const owner = req.account,
      r = req.body || {}
    if (r.action === 'read' && Number.isSafeInteger(r.through)) {
      db.prepare('UPDATE alerts SET seen=1 WHERE owner=? AND seq<=?').run(owner, r.through)
    } else if (r.action === 'pause') {
      db.prepare('DELETE FROM rules WHERE owner=?').run(owner)
      prefs.delete(owner)
    } else if (
      r.action === 'save' &&
      Array.isArray(r.codes) &&
      r.codes.length > 0 &&
      r.codes.length <= 200 &&
      r.codes.every((c) => typeof c === 'string' && /^\d{6}$/.test(c)) &&
      Number.isFinite(r.move) &&
      r.move >= 0.1 &&
      r.move <= 100 &&
      Number.isFinite(r.volume) &&
      r.volume >= 1 &&
      r.volume <= 100
    ) {
      const config = {
        codes: [...new Set(r.codes)],
        volume: r.volume,
        move: r.move,
        saved: Date.now(),
      }
      db.prepare('INSERT OR REPLACE INTO rules VALUES(?,?)').run(owner, JSON.stringify(config))
      prefs.set(owner, config)
      evaluate()
    } else return res.code(400).send({ message: 'Invalid watchlist or threshold' })
    touch(owner)
    changed()
    return inbox(owner)
  })
  let sessionDay = ''
  function scan(desk, force = false) {
    const day = desk.status().session
    if (!day || (!force && sessionDay === day) || !prefs.size) return
    sessionDay = day
    const stocks = new Map(desk.snapshot().items.map((s) => [s.code, s]))
    for (const [name, r] of prefs)
      for (const code of r.codes) {
        const s = stocks.get(code)
        if (!s || s.value < 1e7 || s.trades < 100) continue
        const label = s.symbol + ' · ' + day
        if (Math.abs(s.move) >= r.move)
          record(
            name,
            'close/' + code + day,
            code,
            label,
            'Closing move ' + s.move.toFixed(2) + '% · limit ±' + r.move + '%',
          )
        if (s.relative >= r.volume)
          record(
            name,
            'volume/' + code + day,
            code,
            label,
            'Volume ' + s.relative.toFixed(2) + '× its prior median · limit ' + r.volume + '×',
          )
      }
  }
  return {
    attach(desk, notify) {
      evaluate = () => scan(desk, true)
      changed = notify
      evaluate()
    },
    scan,
    subscribe(req, out) {
      if (!enabled) return
      const key = token(req)
      if (!streams.has(key)) streams.set(key, new Set())
      const set = streams.get(key)
      set.add(out)
      out.once('close', () => {
        set.delete(out)
        if (!set.size) streams.delete(key)
      })
    },
    watch: () => prefs.get(permitted)?.codes || [],
    allCodes: () => [...new Set([...prefs.values()].flatMap((r) => r.codes))].sort(),
    authenticated: enabled,
    allows: (name) => name === permitted,
    version,
    signalUpdates(rows) {
      for (const [owner, rule] of prefs) {
        for (const r of rows) {
          if (!rule.codes.includes(r.code)) continue
          for (const x of r.since) {
            if (x.stamp < rule.saved) continue
            const key = createHash('sha256')
              .update([r.code, x.kind, x.stamp, x.link, x.body].join('|'))
              .digest('hex')
              .slice(0, 24)
            record(
              owner,
              'signal/' + key,
              r.code,
              r.ticker + ' · NSE ' + x.kind,
              x.body.slice(0, 260),
            )
            if (x.quote)
              record(
                owner,
                'outlook/' + key,
                r.code,
                r.ticker + ' · verify outlook on page ' + x.quote.page,
                x.quote.body.slice(0, 260),
              )
          }
          const p = r.currentProxy
          if (p && p.stamp >= rule.saved && p.stamp > r.cutoff && Math.abs(p.move) >= 10) {
            record(
              owner,
              'proxy/' + r.code + '/' + p.month,
              r.code,
              r.ticker + ' · ' + p.name + ' proxy',
              p.move.toFixed(1) +
                '% across three monthly prices. Industry proxy only. Check the issuer’s contracts.',
            )
          }
        }
      }
    },
    bulletins(items) {
      for (const [name, r] of prefs)
        for (const item of items) {
          if (r.codes.includes(item.code) && Date.parse(item.published || item.seen) >= r.saved)
            record(
              name,
              'wire/' + item.id,
              item.code,
              item.name + ' · ' + item.category,
              item.description,
            )
        }
    },
    result(report, id, published, entry, origin = 'NSE') {
      for (const [name, r] of prefs)
        if (r.codes.includes(report.code) && (!published || Date.parse(published) >= r.saved))
          record(
            name,
            'filing/' + id,
            report.code,
            report.ticker + ' · ' + report.end,
            report.basis +
              ' margin ' +
              report.margin.toFixed(2) +
              '%' +
              (entry
                ? triggerText(entry, report) +
                  (origin === 'BSE' ? ' · provisional BSE' : ' · NSE original')
                : ' · newly validated result'),
          )
    },
    trades(points) {
      const r = prefs.get(permitted)
      if (!r) return
      for (const p of points)
        if (r.codes.includes(p.code) && Math.abs(p.move) >= r.move && p.at >= r.saved) {
          const day = new Date(p.at + 19800000).toISOString().slice(0, 10)
          record(
            permitted,
            'trade/' + p.code + day + Math.sign(p.move),
            p.code,
            'Trade move · ' + day,
            '₹' +
              p.price +
              ' · ' +
              p.move.toFixed(2) +
              '% vs previous close · limit ±' +
              r.move +
              '%',
          )
        }
    },
  }
}
