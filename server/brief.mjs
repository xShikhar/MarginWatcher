import { retrieve } from './wire.mjs'
import { answer } from './analyst.mjs'
const topics = [
  [
    'volume',
    'Which stocks traded unusually high volume of shares versus their historical median? unusual activity spikes anomalies',
  ],
  ['quiet', 'Unusual high volume activity but little change in price, flat or quiet closes'],
  ['up', 'Who were the top stock gainers with the biggest price increases?'],
  ['down', 'Which stocks had the biggest price declines? Biggest losers'],
  [
    'pressure',
    'Which companies have growing revenue, shrinking annual profit margins and high trading activity?',
  ],
  ['breadth', 'Market summary, breadth, how many stocks advanced or declined today?'],
  [
    'wire',
    'New orders, penalty, takeover, dividend, management change, corporate announcements or other filings',
  ],
].map(([key, body]) => ({ key, body }))
const signed = (n) => (n > 0 ? '+' : '') + n.toFixed(2)
const price = (x) =>
  '₹' + x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const change = (x) => signed(x) + '%'
export async function marketAnswer(desk, store, brain, q, scope) {
  const { items, days } = desk.snapshot()
  const empty = (text) => ({ text, rows: [], clips: [], model: 'Local MiniLM · BSE' })
  if (!days.length) return empty('No verified closing report is available yet.')
  const day = days[0],
    words = q.toLowerCase()
  if (
    /\b(buy|sell|recommend|forecast|predict|target price|tomorrow|guarantee|dividend yield|intraday|live price|right now)\b/.test(
      words,
    )
  )
    return empty(
      'This view uses BSE closing reports and captured disclosures. Ask about a past session, volume or a filing.',
    )
  const tokens = new Set(q.toUpperCase().match(/[A-Z0-9&-]+/g) || [])
  const hits =
    scope === 'MARKET'
      ? items.filter(
          (x) =>
            tokens.has(x.code) ||
            (x.symbol.length >= 4 &&
              ![
                'MORE',
                'BEST',
                'GROW',
                'MARKET',
                'STAR',
                'HIGH',
                'INDIA',
                'LIFE',
                'REAL',
                'VALUE',
                'WELL',
                'NOVA',
                'GOLD',
                'SILVER',
                'FINE',
                'TIME',
                'IDEA',
                'COST',
              ].includes(x.symbol) &&
              tokens.has(x.symbol)),
        )
      : items.filter((x) => x.code === scope.slice(3))
  if (hits.length > 1)
    return empty('More than one ticker matched. Select one stock to inspect its close and disclosures.')
  if (scope !== 'MARKET' && !hits.length)
    return empty('This security has no eligible price in the current closing report.')
  const stock = hits[0]
  const { companies, stocks } = store.catalog()
  const filings = new Map()
  for (const c of [...companies, ...stocks])
    if (!filings.has(c.bse || c.bseCode)) filings.set(c.bse || c.bseCode, c)
  const company = stock && filings.get(stock.code)
  if (
    stock &&
    /\b(margin|revenue|costs?|profit|pricing|sales|finance|earnings call)\b/.test(words) &&
    !/volume/.test(words)
  ) {
    if (company) return answer(store, brain, q, company.symbol)
    return empty(
      'A verified quarterly statement for ' +
        stock.symbol +
        ' is not available. You can still inspect its market activity and disclosures.',
    )
  }
  if (
    /announcement|disclos|filing|news|contract|new order|dividend|management|penalt|merger|leadership|appointment|resign|acquisition/.test(
      words,
    )
  ) {
    const pool = desk.wire({ limit: 1500, codes: stock ? [stock.code] : [] }).items
    const matches = await retrieve(brain, pool, q)
    return {
      ...empty(
        matches.length
          ? 'Relevant exchange notices from ' +
              pool.length +
              ' captured documents. Check the source for timing and context.'
          : 'No matching notice in the captured documents.',
      ),
      rows: matches.map((x) => ({
        symbol: 'SC:' + x.code,
        id: x.id,
        company: x.name,
        basis: x.category,
        period: x.published
          ? new Date(x.published).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })
          : 'Publication date unknown',
        source: x.link,
        text: x.description.slice(0, 215) + (x.description.length > 215 ? '…' : ''),
      })),
    }
  }
  const ranked = await brain.run({ q, docs: topics })
  const best = ranked.passages[0]
  const source = (x) => ({
    symbol: 'SC:' + x.code,
    company: x.symbol,
    basis: 'BSE close',
    period: day.day,
    source: day.url,
  })
  const explain = (x) =>
    price(x.close) +
    ' · ' +
    change(x.move) +
    ' · ' +
    x.vol.toLocaleString('en-IN') +
    ' shares' +
    (x.relative == null
      ? ''
      : ', ' + x.relative.toFixed(2) + '× median volume across ' + x.observations + ' prior sessions.')
  if (stock) {
    const notes = desk.wire({ codes: [stock.code], limit: 2 }).items
    return {
      ...empty(
        'Closing report for ' +
          stock.name.replace(/\.$/, '') +
          '. The price move was ' +
          signed(stock.move - day.center) +
          ' pp versus the median stock. A notice can precede or follow this session and cannot establish cause.',
      ),
      rows: [
        { ...source(stock), text: explain(stock) },
        ...notes.map((x) => ({
          id: x.id,
          symbol: 'SC:' + stock.code,
          company: x.name,
          source: x.link,
          basis: x.category,
          period: x.published
            ? new Date(x.published).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })
            : 'Date unavailable',
          text: x.description.slice(0, 180),
        })),
      ],
    }
  }
  if (
    /\b(what is|price of|close of|volume of|how did|why did)\b/.test(words) &&
    !/breadth|market/.test(words)
  )
    return empty('Enter an exact BSE ticker or six-digit code, or open a stock from the scanner.')
  if (/\d+\s*[%×x]/i.test(words))
    return empty(
      'For custom thresholds, use Signals on the Market tab. The quick screens use fixed definitions.',
    )
  const intent = /quiet|flat|barely|little change|small move/.test(words)
    ? 'quiet'
    : /margin|squeeze/.test(words)
      ? 'pressure'
      : /loser|declin.*most|biggest falls/.test(words)
        ? 'down'
        : /gainer|rose.*most/.test(words)
          ? 'up'
          : /volume|abnormal|unusual/.test(words)
            ? 'volume'
            : /breadth|summary|overview/.test(words)
              ? 'breadth'
              : best.score >= 0.45
                ? best.key
                : null
  const candidates = items.filter((x) => x.value >= 1e7 && x.trades >= 100)
  if (intent === 'breadth') {
    const up = items.filter((x) => x.move > 0).length,
      down = items.filter((x) => x.move < 0).length
    return {
      ...empty(
        day.day +
          ' · ' +
          up +
          ' stocks advanced, ' +
          down +
          ' declined and ' +
          (items.length - up - down) +
          ' were flat. Median move ' +
          change(day.center) +
          '. The three highest-turnover shares follow.',
      ),
      rows: candidates
        .sort((a, b) => b.value - a.value)
        .slice(0, 3)
        .map((x) => ({ ...source(x), text: explain(x) })),
    }
  }
  const label = {
    quiet: 'at least twice median volume and an absolute close move below 1%',
    volume: 'at least twice median volume',
    pressure: 'at least twice median volume, annual sales growth and a decline in the margin proxy',
    up: 'positive daily moves, largest first',
    down: 'negative daily moves, largest declines first',
  }[intent]
  if (!label)
    return empty(
      'I could not match a supported screen. Try market breadth, high volume, quiet closes or a disclosure topic.',
    )
  const passing = candidates
    .filter((x) => {
      const c = filings.get(x.code)
      if (intent === 'up') return x.move > 0
      if (intent === 'down') return x.move < 0
      if (!(x.relative >= 2)) return false
      if (intent === 'pressure') return c?.growth > 0 && c?.change_pp < 0 && c.mode !== 'q'
      return intent !== 'quiet' || Math.abs(x.move) < 1
    })
    .sort((a, b) =>
      intent === 'up' ? b.move - a.move : intent === 'down' ? a.move - b.move : b.relative - a.relative,
    )
  return {
    ...empty(
      day.day +
        ' · ' +
        passing.length +
        (passing.length === 1 ? ' match for ' : ' matches for ') +
        label +
        '. Minimum ₹1 Cr turnover and 100 trades. Showing ' +
        Math.min(8, passing.length) +
        (passing.length === 1 ? ' result.' : ' results.'),
    ),
    rows: passing.slice(0, 8).map((x) => {
      const c = filings.get(x.code)
      return {
        ...source(x),
        text:
          explain(x) +
          (intent === 'pressure'
            ? ' ' +
              (c.periodLabel || 'Sep 2026') +
              ' · ' +
              (c.basis || 'consolidated') +
              ' · Sales ' +
              change(c.growth) +
              ' and margin ' +
              signed(c.change_pp) +
              ' pp YoY.'
            : ''),
        financial: intent === 'pressure' ? c.source : undefined,
      }
    }),
  }
}
