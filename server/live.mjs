import { mountMarks } from './marks.mjs'
import { mountTerminal } from './terminal.mjs'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { ledger } from './ledger.mjs'
import { publicHost } from './vault.mjs'
import { inference } from './inference.mjs'
import { collector } from './collector.mjs'
import { answer } from './analyst.mjs'
import { marketAnswer } from './brief.mjs'
import { createDesk } from './market.mjs'
import { mountWire } from './wire.mjs'
import { mountPanel } from './panel.mjs'
import { mountBriefing } from './briefing.mjs'
import { resultBoard, matchesLocked } from './monitor42.mjs'
import { mountSignals } from './signal-agent.mjs'

export function mountLive(app, overview, options = {}, vault) {
  const home = options.dir || process.env.MW_STATE || 'var/live'
  if (home !== ':memory:') mkdirSync(home, { recursive: true })
  // A private quote feed must never be inherited by a shared deployment.
  const privateDesk = !publicHost() && !vault.authenticated
  const brain = inference()
  mountSignals(
    app,
    home,
    options.signals ?? options.start !== false,
    vault.signalUpdates,
    options.start === false,
    brain,
  )
  const store = ledger(
    home === ':memory:' ? home : path.join(home, 'filings.sqlite'),
    overview.companies,
    () => panel.records(),
  )
  const listeners = new Set()
  const interval = Math.min(1800, Math.max(60, Number(process.env.MW_POLL_SECONDS) || 90))
  const desk = createDesk(home === ':memory:' ? home : path.join(home, 'desk.sqlite'), {
    notify: () => notify(),
    token: privateDesk ? options.token : null,
    request: options.request,
    watch: vault.watch,
    localSecrets:
      process.env.MW_LOCAL_ONLY === '1' && privateDesk && home === '/data' ? home : null,
    onTrades: vault.trades,
    onTerminal: (packet) => {
      const event = 'event: terminal\ndata: ' + JSON.stringify(packet) + '\n\n'
      for (const target of listeners) {
        if (
          vault.allows(target.owner) &&
          !target.destroyed &&
          !target.writableEnded &&
          !target.writableNeedDrain
        )
          target.write(event)
      }
    },
    onBulletins: vault.bulletins,
  })
  const historyEnabled = options.history ?? options.start !== false
  const panel = mountPanel(
    app,
    home === ':memory:' ? home : path.join(home, 'nse.sqlite'),
    historyEnabled,
    () => desk.ranking(vault.allCodes()),
    (changed) => {
      if (changed) store.put('version', (store.meta('version') || 0) + 1)
      notify()
    },
    vault.result,
  )
  let rankKey = desk.status().session + '|' + vault.allCodes().join()
  mountWire(app, desk, brain)
  mountTerminal(app, desk, vault)
  mountMarks(app, home)
  mountBriefing(app, panel, historyEnabled && home !== ':memory:' ? store : undefined)
  const status = (owner) => ({
    desk: vault.allows(owner)
      ? desk.status()
      : { ...desk.status(), broker: { enabled: false, points: [] } },
    inbox: vault.version(owner),
    history: panel.status(),
    version: store.meta('version') || 0,
    feeds: monitor.health(),
    ai: brain.ready,
    interval,
    stats: store.stats(),
    at: new Date().toISOString(),
  })
  const notify = () => {
    vault.scan(desk)
    const key = desk.status().session + '|' + vault.allCodes().join()
    if (key !== rankKey) {
      rankKey = key
      panel.refresh()
    }
    const msgs = new Map()
    for (const target of listeners)
      if (!target.destroyed && !target.writableEnded) {
        if (!msgs.has(target.owner))
          msgs.set(target.owner, 'data: ' + JSON.stringify(status(target.owner)) + '\n\n')
        if (!target.writableNeedDrain) target.write(msgs.get(target.owner))
      }
  }
  const monitor = collector({
    store,
    brain,
    notify,
    interval,
    request: options.request,
    desk,
    onResult: (report, id, published) => {
      const entry = panel.locked().find((x) => x.code === report.code && x.target === report.end)
      vault.result(report, id, published, matchesLocked(entry, store.get(id)) ? entry : null, 'BSE')
    },
  })
  vault.attach(desk, notify)
  if (options.start !== false) {
    monitor.start()
    desk.start()
  }
  const heartbeat = setInterval(() => {
    for (const x of listeners) {
      if (x.writableNeedDrain) {
        // Close a stalled connection instead of buffering heartbeats forever.
        if (x.mwStalled) x.destroy()
        else x.mwStalled = true
      } else if (!x.destroyed && !x.writableEnded) {
        x.mwStalled = false
        x.write(': heartbeat\n\n')
      }
    }
  }, 20000)
  heartbeat.unref()
  app.addHook('preClose', async () => {
    clearInterval(heartbeat)
    for (const x of listeners) x.end()
    listeners.clear()
  })
  app.addHook('onClose', async () => {
    await Promise.all([monitor.close(), desk.close(), panel.close()])
    await brain.close()
    store.close()
  })
  const noCache = (res) => res.header('cache-control', 'no-store')
  const issue = {
    params: {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string', pattern: '^[0-9a-f]{24}$' } },
    },
  }
  app.get('/api/v1/live', async (req, res) => noCache(res).send(status(req.account)))
  app.get('/api/v1/results-monitor', async (_, res) =>
    noCache(res).send(resultBoard(panel.locked(), store.originals)),
  )
  app.get('/api/v1/live/events', { config: { compress: false } }, (req, res) => {
    if (listeners.size >= 150) return res.code(503).send()
    if ([...listeners].filter((x) => x.owner === req.account).length >= 12)
      return res.header('retry-after', '10').code(429).send()
    res.hijack()
    const stream = res.raw
    stream.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Accel-Buffering': 'no',
    })
    stream.owner = req.account
    vault.subscribe(req, stream)
    stream.write('retry: 8000\ndata: ' + JSON.stringify(status(req.account)) + '\n\n')
    listeners.add(stream)
    stream.on('close', () => listeners.delete(stream))
  })
  app.get('/api/v1/india', async (_, res) => {
    const { companies, stocks } = store.catalog()
    return noCache(res).send({ companies, stocks, version: store.meta('version') || 0 })
  })
  const schema = {
    querystring: {
      type: 'object',
      additionalProperties: false,
      properties: {
        filter: {
          type: 'string',
          enum: ['all', 'notices', 'results', 'scheduled', 'review'],
          default: 'all',
        },
        search: { type: 'string', maxLength: 80, default: '' },
        page: { type: 'integer', minimum: 1, maximum: 100000, default: 1 },
        version: { type: 'integer', minimum: 0 },
      },
    },
  }
  app.get('/api/v1/filings', { schema }, async (req, res) => {
    const { filter, search, page } = req.query
    return noCache(res).send(store.list(filter, search, page))
  })
  app.get('/api/v1/filings/:id', { schema: issue }, async (req, res) => {
    const x = store.detail(req.params.id)
    return x
      ? noCache(res).send({ ...x, clips: x.clips.slice(0, 4) })
      : res.code(404).send({ message: 'Filing not found' })
  })
  app.post(
    '/api/v1/analyst',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['question', 'symbol'],
          properties: {
            question: { type: 'string', minLength: 3, maxLength: 240 },
            symbol: { type: 'string', maxLength: 40 },
          },
        },
      },
    },
    async (req, res) => {
      if (!brain.ready) return res.code(503).send({ message: 'Local model is still loading.' })
      try {
        const { question, symbol } = req.body
        if (
          (/^SC:\d{6}$/.test(symbol) || symbol === 'MARKET') &&
          /\b(margin risk|compression risk|earnings risk|margin forecast|margin threshold|risk of margin|margin drop risk)\b/i.test(
            question,
          ) &&
          !/\b(buy|sell|recommend|target price)\b/i.test(question)
        ) {
          const company = panel.folder(symbol.slice(3))
          const picks = company ? [company] : symbol === 'MARKET' ? panel.top() : []
          const rows = picks
            .filter((f) => f.score)
            .map((f) => {
              const s = f.score,
                feature = s.effects[0]
              return {
                symbol: 'SC:' + f.code,
                company: f.ticker,
                period: s.target,
                basis:
                  'Consolidated · cutoff ' +
                  new Date(s.cutoff + 19800000).toISOString().slice(0, 10) +
                  ' IST',
                source: s.source,
                prior: s.reference,
                text:
                  (s.risk * 100).toFixed(1) +
                  '% estimated risk of margin at or below ' +
                  s.threshold.toFixed(2) +
                  '%. Training rate ' +
                  (s.base * 100).toFixed(1) +
                  '%. ' +
                  feature.name +
                  ' is the largest contributor and ' +
                  (feature.effect > 0 ? 'raises' : 'lowers') +
                  ' the estimated log odds relative to the training baseline. ' +
                  'At unchanged sales, the trigger implies ₹' +
                  ((s.threshold * s.originSales) / 100).toFixed(2) +
                  ' crore in operating profit. The experimental rank is ' +
                  s.ranks.challenge +
                  ' of ' +
                  s.eligible +
                  ' versus ' +
                  s.ranks.flat +
                  ' using the last margin.' +
                  (s.known ? ' This result has already been filed.' : ''),
              }
            })
          return noCache(res).send({
            rows,
            clips: [],
            model: 'India · logistic regression and boosted trees',
            text: rows.length
              ? 'A 2 percentage point annual decline triggers the event. Check the earnings lab for past errors and coverage.'
              : 'No eligible quarterly risk estimate yet. Check the earnings lab for quarter coverage.',
          })
        }
        return noCache(res).send(
          symbol === 'MARKET' || /^SC:\d{6}$/.test(symbol)
            ? await marketAnswer(desk, store, brain, question, symbol)
            : await answer(store, brain, question, symbol),
        )
      } catch {
        return res.code(503).send({ message: 'Analyst is busy. Try again shortly.' })
      }
    },
  )
  return { store, monitor, brain, desk }
}
