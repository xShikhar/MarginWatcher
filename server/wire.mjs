const categories = [
  'Business',
  'Capital',
  'Deals',
  'Risk',
  'Leadership',
  'Earnings',
  'Meeting',
  'Routine',
  'Other',
]
const groups = [
  /order|contract|customer|tender|client|supply|bidder|capacity|commission|commercial/,
  /resign|leader|executive|appointment|relinquish|ceo|chief|director|management|officer/,
  /default|rating|penalt|insolvency|legal|tax|court|dispute|fine|litigation|tribunal|regulat/,
  /allot|split|dividend|capital|debt|stake|equity|fund|bonus|buyback/,
  /earning|result|quarter|profit|loss|margin|meeting|presentation|conference/,
  /acqui|invest|merg|deal|ventur|res truc|divest|subsidiar/,
]
export async function retrieve(brain, records, q) {
  const lower = q.toLowerCase(),
    terms = [...new Set(lower.match(/[a-z0-9]{3,}/g) || [])].filter(
      (x) =>
        ![
          'the',
          'any',
          'are',
          'which',
          'what',
          'who',
          'from',
          'with',
          'companies',
          'company',
          'show',
          'about',
          'has',
          'were',
          'that',
          'this',
          'and',
        ].includes(x),
    )
  const active = groups.filter((g) => g.test(lower))
  const ranked = records
    .map((r, i) => {
      const body = (r.name + ' ' + r.code + ' ' + r.description).toLowerCase()
      const lexical = terms.reduce((s, t) => s + (body.includes(t) ? 1 : 0), 0)
      return { body, key: i, weight: lexical + active.filter((g) => g.test(body)).length * 0.8 }
    })
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 32)
  if (!ranked.length) return []
  const match = await brain.run({ q, docs: ranked })
  return match.passages
    .filter((x) => x.score > 0.28)
    .slice(0, 8)
    .map((x) => records[x.key])
}
export function mountWire(app, desk, brain) {
  const output = (res, data) => res.header('Cache-Control', 'no-store').send(data)
  app.get('/api/v1/directory', async (_, res) =>
    output(
      res,
      desk.snapshot().items.map(({ code, symbol, name }) => ({ code, symbol, name })),
    ),
  )
  app.get('/api/v1/market', async (req, res) => output(res, desk.snapshot()))
  app.get(
    '/api/v1/market/:code',
    {
      schema: {
        params: { type: 'object', properties: { code: { type: 'string', pattern: '^[0-9]{6}$' } } },
      },
    },
    async (req, res) => {
      const code = req.params.code
      return output(res, { prices: desk.history(code), news: desk.wire({ codes: [code], limit: 20 }) })
    },
  )
  const codes = { type: 'string', pattern: '^(?:[0-9]{6}(?:,[0-9]{6}){0,199})?$' }
  const parse = (s) => (s ? s.split(',') : [])
  app.get(
    '/api/v1/wire',
    {
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            category: { type: 'string', enum: ['', ...categories] },
            codes,
            search: { type: 'string', maxLength: 100 },
            page: { type: 'integer', minimum: 1, maximum: 100000 },
            after: { type: 'integer', minimum: 0 },
            limit: { type: 'integer', minimum: 1, maximum: 50 },
            version: { type: 'integer', minimum: 0 },
          },
        },
      },
    },
    async (req, res) => output(res, desk.wire({ ...req.query, codes: parse(req.query.codes) })),
  )
  app.post(
    '/api/v1/wire/search',
    {
      schema: {
        body: {
          type: 'object',
          required: ['q'],
          additionalProperties: false,
          properties: {
            q: { type: 'string', minLength: 3, maxLength: 160 },
            after: { type: 'integer', minimum: 0 },
            codes,
            category: { type: 'string', enum: ['', ...categories] },
          },
        },
      },
    },
    async (req, res) => {
      if (!brain.ready) return res.code(503).send({ message: 'Model unavailable' })
      const { q, codes, category, after } = req.body
      const records = desk.wire({ category, codes: parse(codes), limit: 1500, after }).items
      try {
        return output(res, { items: await retrieve(brain, records, q), scanned: records.length })
      } catch {
        return res.code(503).send({ message: 'Local inference queue busy' })
      }
    },
  )
}
