import Fastify, { LogController } from 'fastify'
import helmet from '@fastify/helmet'
import compress from '@fastify/compress'
import files from '@fastify/static'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { mountLive } from './live.mjs'
import { mountVault } from './vault.mjs'
const resolve = (path) => fileURLToPath(new URL('../' + path, import.meta.url))
const methods = ['Last margin', 'Repeat prior YoY change', 'Logistic model']
const archive = (r, k = '') =>
  'https://www.sec.gov/Archives/edgar/data/' +
  r.cik +
  '/' +
  r['adsh' + k].replaceAll('-', '') +
  '/' +
  r['adsh' + k] +
  '-index.htm'
const line = (items) =>
  items
    .map(
      (v) =>
        '"' +
        (typeof v === 'string' && /^\s*[=+@\-\r\t]/.test(v) ? "'" : '') +
        String(v ?? '').replaceAll('"', '""') +
        '"',
    )
    .join(',') + '\r\n'
function* csv(rows, q, meta) {
  const fields = ['cik', 'ticker1', 'name1', 'file1', 'file4', 'm1', 'm4', 'm5']
  if (q.reveal) fields.push('file', 'm', 'drop', 'sales', 'bill', 'sales4', 'bill4')
  yield (
    '\uFEFF' +
    line([
      'period',
      'cutoff',
      'method',
      'budget_pct',
      'rank',
      'shortlisted',
      ...fields,
      'latest_filing',
      'prior_filing',
      ...(q.reveal ? ['actual_filing'] : []),
      'source',
    ])
  )
  for (const r of rows) {
    yield line([
      meta.end,
      meta.cut,
      methods[q.method],
      q.budget,
      r.rank,
      r.chosen,
      ...fields.map((k) => r[k]),
      archive(r, '1'),
      archive(r, '4'),
      ...(q.reveal ? [archive(r)] : []),
      'Derived from ttchopper/openfundex CC BY 4.0 https://huggingface.co/datasets/ttchopper/openfundex',
    ])
  }
}

export async function buildApp({ serve = true, logger = false, live = false, auth } = {}) {
  const app = Fastify({
    logger,
    bodyLimit: 8192,
    logController: new LogController({ disableRequestLogging: true }),
    requestTimeout: 15000,
    keepAliveTimeout: 15000,
    maxRequestsPerSocket: 1000,
    onProtoPoisoning: 'error',
    onConstructorPoisoning: 'error',
    ajv: { customOptions: { removeAdditional: false } },
  })
  app.server.headersTimeout = 12000
  app.server.maxHeadersCount = 80
  const file = readFileSync(resolve('var/current'), 'utf8').trim()
  if (!/^[a-f0-9]{12}\.sqlite$/.test(file)) throw Error('Missing snapshot')
  const db = new DatabaseSync(resolve('var/' + file), { readOnly: true })
  db.exec('PRAGMA query_only=ON')
  app.addHook('onClose', async () => db.close())
  const read = (k) => JSON.parse(db.prepare('SELECT value FROM resources WHERE key=?').get(k).value)
  const overview = read('overview'),
    evidence = read('evidence'),
    metrics = read('metrics')
  const periods = Object.fromEntries(overview.periods.map((p) => [p.end, p]))
  const offline = readFileSync(resolve('research/MarginWatch.html'))
  await app.register(helmet, {
    referrerPolicy: { policy: 'no-referrer' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        connectSrc: ["'self'"],
        frameSrc: ["'none'"],
        workerSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
        upgradeInsecureRequests: null,
      },
    },
  })
  await app.register(compress, { threshold: 1024, encodings: ['gzip', 'deflate'] })
  app.addHook('onRequest', async (_req, res) => {
    res.header('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()')
  })
  const vault = await mountVault(
    app,
    live ? live.dir || process.env.MW_STATE || 'var/live' : ':memory:',
    auth,
  )
  app.get('/health/live', async () => ({ status: 'ok' }))
  const ping = db.prepare('SELECT 1 FROM resources WHERE key=?')
  app.get('/health/ready', async (_, res) =>
    ping.get('overview')
      ? { status: 'ready', snapshot: overview.version }
      : res.code(503).send({ status: 'loading' }),
  )
  const send = (r, obj) =>
    r
      .header('Cache-Control', 'public, max-age=0, must-revalidate')
      .header('X-Snapshot', overview.version)
      .send(obj)
  const pulse = live ? mountLive(app, overview, live === true ? {} : live, vault) : null
  if (pulse) app.decorate('pulse', pulse)
  app.get('/api/v1/overview', async (_, res) =>
    send(res, { ...overview, monitoring: Boolean(pulse) }),
  )
  app.get('/api/v1/evidence', async (_, res) => send(res, evidence))
  app.get('/api/v1/offline', async (_, res) =>
    res
      .header('Content-Disposition', 'attachment; filename="MarginWatch-offline.html"')
      .type('application/octet-stream')
      .send(offline),
  )
  const schema = {
    querystring: {
      type: 'object',
      additionalProperties: false,
      required: ['period'],
      properties: {
        period: { type: 'string', enum: Object.keys(periods) },
        budget: { type: 'integer', enum: overview.budgets, default: 20 },
        method: { type: 'integer', enum: [0, 1, 2], default: 0 },
        reveal: { type: 'boolean', default: false },
        filter: {
          type: 'string',
          enum: ['queue', 'all', 'miss', 'false', 'pairs'],
          default: 'queue',
        },
        search: { type: 'string', maxLength: 80, default: '' },
        page: { type: 'integer', minimum: 1, maximum: 10000, default: 1 },
      },
    },
  }
  const cache = new Map()
  function statement(sql) {
    if (!cache.has(sql)) cache.set(sql, db.prepare(sql))
    return cache.get(sql)
  }
  for (const download of [false, true]) {
    app.get('/api/v1/replay' + (download ? '.csv' : ''), { schema }, async (req, res) => {
      const q = req.query
      if (!q.reveal && !['queue', 'all'].includes(q.filter))
        return res.code(400).send({ message: 'Reveal results before using outcome filters.' })
      const meta = periods[q.period],
        summary = metrics[[q.period, q.budget, q.method]]
      const rank = ['rank0', 'rank1', 'rank2'][q.method],
        pick = rank + '<=?'
      const condition = {
        queue: pick,
        all: '1',
        miss: 'hit=1 AND ' + rank + '>?',
        false: 'hit=0 AND ' + pick,
        pairs: 'paired=1',
      }[q.filter]
      const args = [
        q.period,
        q.search.trim().toLowerCase(),
        ...(condition.includes('?') ? [summary.reviews] : []),
      ]
      const where = ' FROM events WHERE period=? AND instr(search,?)>0 AND ' + condition
      const total = statement('SELECT count(*) n' + where).get(...args).n
      const size = 12,
        page = Math.max(1, Math.min(q.page, Math.ceil(total / size)))
      const query =
        'SELECT ' +
        rank +
        ' as rank,prior' +
        (q.reveal ? ',outcome' : '') +
        where +
        ' ORDER BY ' +
        rank +
        ' LIMIT ? OFFSET ?'
      const records = statement(query).all(
        ...args,
        download ? total : size,
        download ? 0 : (page - 1) * size,
      )
      const items = records.map((r) => ({
        ...JSON.parse(r.prior),
        rank: r.rank,
        chosen: r.rank <= summary.reviews,
        ...(q.reveal ? JSON.parse(r.outcome) : {}),
      }))
      res.header('Cache-Control', 'no-store').header('X-Snapshot', overview.version)
      if (download)
        return res
          .header('Content-Disposition', 'attachment; filename="MarginWatch-' + q.period + '.csv"')
          .type('text/csv; charset=utf-8')
          .send(Readable.from(csv(items, q, meta), { objectMode: false }))
      return {
        items,
        total,
        page,
        size,
        reviews: summary.reviews,
        ...(q.reveal
          ? {
              summary,
              all: metrics[q.budget],
              curve: overview.budgets.map((b) => ({ b, stats: metrics[b] })),
              wins: overview.periods.filter(
                (p) => metrics[[p.end, q.budget, 2]].hits > metrics[[p.end, q.budget, 0]].hits,
              ).length,
            }
          : {}),
      }
    })
  }
  if (serve) {
    await app.register(files, {
      root: resolve('dist'),
      setHeaders(res, path) {
        res.header(
          'Cache-Control',
          path.includes('assets') ? 'public, max-age=31536000, immutable' : 'no-cache',
        )
      },
    })
  }
  app.setErrorHandler((error, req, res) => {
    const status = error.statusCode >= 400 && error.statusCode < 500 ? error.statusCode : 500
    if (status === 500) req.log.error({ message: error.message }, 'request failed')
    res.code(status).send({
      message: status === 500 ? 'Unable to load the snapshot.' : 'Invalid request parameters.',
    })
  })
  return app
}
