import { citationCheck, excerpt } from './citation.mjs'
import { scrips } from './exchange.mjs'
const fmt = (x) => x.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 })
const rupees = (x) => '₹' + fmt(x) + ' crore'
const delta = (x) => (x > 0 ? '+' : '') + fmt(x) + ' pp'
const pct = (x) => fmt(x) + '%'
const dateOf = (r) => r.periodLabel || 'Sep 2026'
export const prompts = [
  'Which firms grew sales but lost margin?',
  'What drove the change in margin?',
  'How much revenue did the company report?',
  'Which expense absorbs the most sales?',
  'What did management say about raw material inflation?',
  'How much pricing offsets a 5% cost shock?',
]
export function snippets(docs, q) {
  const terms = new Set(q.toLowerCase().match(/[a-z]{4,}/g) || [])
  return docs
    .flatMap((doc) =>
      doc.clips.map((t) => ({
        ...t,
        source: doc.link,
        description: doc.description,
        lexical: [...terms].filter((x) => t.body.toLowerCase().includes(x)).length,
      })),
    )
    .sort((a, b) => b.lexical - a.lexical)
    .slice(0, 28)
}
export async function answer(store, brain, q, symbol) {
  const { companies, stocks } = store.catalog()
  const list = [...companies, ...stocks]
  const mentioned = symbol
    ? []
    : list.filter((c) =>
        [c.company, c.symbol, c.bse, c.bseCode].some(
          (name) => name && name.length >= 4 && q.toLowerCase().includes(name.toLowerCase()),
        ),
      )
  const r = symbol
    ? list.find((c) => c.symbol === symbol)
    : mentioned.length === 1
      ? mentioned[0]
      : null
  if (symbol && !r)
    return {
      text: 'This company is not in the current snapshot. Refresh and select a company.',
      rows: [],
    }
  const ticker = r?.bse || scrips[r?.symbol]
  const docs = r ? snippets(store.findDocs(ticker), q) : []
  const hit = await brain.run({ q, docs: docs.map(({ body }, key) => ({ body, key })) })
  const best = hit.labels[0],
    words = q.toLowerCase()
  const intent = /management|transcript|guidance|conference call|outlook|commentary/.test(words)
    ? 'notes'
    : /exceptional|one.time|impairment/.test(words)
      ? 'exceptions'
      : /finance costs?|interest expense|borrowing/.test(words)
        ? 'finance'
        : /price hike|pricing|cost shock|raise prices|pass.through|offset.*cost/.test(words)
          ? 'pricing'
          : /grow|grew|rising/.test(words) &&
              /lost|compress|shrink|fell|fall|down|lower/.test(words)
            ? 'pressure'
            : /why|drove|explain|change in margin/.test(words)
              ? 'change'
              : /absorb|largest (cost|expense)|materials? cost/.test(words)
                ? 'costs'
                : best.key
  const supported = citationCheck(q, r)
  const raw = hit.passages.filter((t) => t.score > 0.27 && supported(docs[t.key]?.body)).slice(0, 2)
  const clips = raw.map(({ key }) => {
    const { body, page, source, description } = docs[key]
    return {
      page,
      body: excerpt(body),
      source: source.split('#')[0] + '#page=' + page,
      description,
    }
  })
  const info = { model: 'MiniLM · local retrieval', intent, clips, rows: [] }
  if (mentioned.length > 1)
    return {
      ...info,
      clips: [],
      text: 'Several statements match. Select one company and reporting basis in the dropdown.',
    }
  if (
    intent !== 'notes' &&
    /\b(?:buy|sell|recommend|recommendation|forecast|predict|eps|ebitda|dividend|valuation|share price|stock price|target price|pe ratio|gross margin|cash flow|market cap)\b/.test(
      words,
    )
  )
    return {
      ...info,
      clips: [],
      text: 'This question is outside the supported calculations. I can check operating revenue, the profit proxy, expenses, pricing scenarios and indexed commentary.',
    }
  if (
    !words.match(
      /margin|operat|income|price|pricing|material|cost|sale|revenue|gross|ebit|earning|guidance|inflation|finance|profit|impair|tax|staff|fuel|debt|payroll|expense|wage|transcript|business|management|input|spend|commodity|growth|company|firm|price|outlook|exceptional|rubber|demand/,
    ) &&
    best.score < 0.4
  )
    return {
      ...info,
      clips: [],
      text: 'I could not match this question to the available financial evidence. Ask about a cost line, revenue, profit or margin.',
    }
  const row = (c, text) => ({
    symbol: c.symbol,
    company: c.company,
    basis: c.basis || 'consolidated',
    text,
    period: dateOf(c),
    source: c.source,
    prior: c.priorSource,
  })
  const annual = (c) => !c.mode || c.mode === 'y'
  if (!r) {
    const rows = companies
      .filter((c) => annual(c) && c.growth > 0 && c.change_pp < 0)
      .sort((a, b) => a.change_pp - b.change_pp)
    const all = companies.filter(annual).length
    if (intent === 'pressure' || intent === 'change')
      return {
        ...info,
        text:
          rows.length +
          ' of ' +
          all +
          ' comparable watchlist companies grew revenue while losing margin year over year. The periods on each row identify the comparison.',
        rows: rows.map((c) =>
          row(c, 'Sales +' + pct(c.growth) + ' · margin ' + delta(c.change_pp)),
        ),
      }
    if (intent === 'profit' || intent === 'revenue' || intent === 'costs') {
      const metric =
        intent === 'profit'
          ? (c) => c.margin
          : intent === 'revenue'
            ? (c) => c.sales
            : (c) => (100 * c.driver) / c.sales
      return {
        ...info,
        text:
          'Latest consolidated statements in the original watchlist, ranked by ' +
          { profit: 'margin proxy', revenue: 'operating revenue', costs: 'selected cost share' }[
            intent
          ] +
          '. Periods and cost definitions may differ.',
        rows: [...companies]
          .sort((a, b) => metric(b) - metric(a))
          .map((c) =>
            row(
              c,
              intent === 'revenue'
                ? rupees(c.sales)
                : intent === 'profit'
                  ? pct(c.margin) + ' margin'
                  : c.line + ' · ' + pct(metric(c)) + ' of sales',
            ),
          ),
      }
    }
    return { ...info, text: 'Select one company to check this question against its filings.' }
  }
  const latest = r.releaseId ? store.get(r.releaseId)?.report : null
  const f = latest?.facts
  let text
  const prefix = r.company + ' · ' + dateOf(r)
  const yoy = r.mode === 'q' ? 'quarter over quarter' : 'year over year'
  if (intent === 'notes')
    return {
      ...info,
      text: clips.length
        ? 'These passages mention the requested terms. Check who spoke, the period and the context on the linked pages.'
        : 'No relevant passage could be verified for this question. Check the original filing before drawing a conclusion.',
      rows: [row(r, 'Source financial statement')],
    }
  if (intent === 'revenue')
    text =
      'Operating revenue was ' +
      rupees(r.sales) +
      (r.growth != null
        ? ', ' + pct(Math.abs(r.growth)) + (r.growth < 0 ? ' lower ' : ' higher ') + yoy
        : '') +
      '.'
  if (intent === 'profit')
    text =
      'Operating profit under the project definition was ' +
      rupees(r.profit) +
      ' at a ' +
      pct(r.margin) +
      ' margin.' +
      (f?.pat != null ? ' Reported profit for the period was ' + rupees(f.pat) + '.' : '')
  if (intent === 'finance')
    text =
      f?.finance != null
        ? 'Reported finance costs were ' +
          rupees(f.finance) +
          ', equivalent to ' +
          pct((100 * f.finance) / r.sales) +
          ' of sales.'
        : 'A separate finance cost is not available in the indexed facts. Check the source statement.'
  if (intent === 'exceptions')
    text =
      f?.exceptional != null
        ? 'The exceptional items line before tax was ' +
          rupees(f.exceptional) +
          '. See the notes for interpretation.'
        : 'This statement has no indexed exceptional items line. Absence of the field does not mean zero.'
  if (intent === 'costs')
    text =
      'The tracked line, ' +
      r.line.toLowerCase() +
      ', accounted for ' +
      rupees(r.driver) +
      ' or ' +
      pct((100 * r.driver) / r.sales) +
      ' of sales. Other nonfinance expenses totaled ' +
      rupees(r.rest) +
      '.'
  if (intent === 'pricing') {
    const rates = [...words.matchAll(/(-?\d+(?:\.\d+)?)\s*(?:%|percent)/g)]
    const rate = rates.length ? Number(rates[0][1]) : 5
    if (
      rates.length > 1 ||
      rate <= 0 ||
      rate > 100 ||
      /decrease|decline|drop|fall|lower/.test(words)
    )
      return {
        ...info,
        clips: [],
        text: 'Use a single positive cost shock up to 100%, or adjust the assumptions in Pricing simulator.',
      }
    const x = (rate / 100) * r.driver
    text =
      'Example with a ' +
      rate +
      '% shock across the full ' +
      r.line.toLowerCase() +
      ' bill and a one-month delay. Extra cost is ' +
      rupees(x) +
      '. To hold the ' +
      pct(r.margin) +
      ' margin, remaining sales need a ' +
      pct((150 * x) / (r.driver + r.rest)) +
      ' increase at fixed volume and mix. Use the simulator for other assumptions.'
  }
  if (intent === 'change' || intent === 'pressure')
    text =
      r.change_pp == null
        ? 'No comparable quarter with the same reporting basis and cost line has been indexed yet.'
        : 'The margin moved ' +
          delta(r.change_pp) +
          ' ' +
          yoy +
          ' to ' +
          pct(r.margin) +
          '. ' +
          r.line +
          ' contributed ' +
          delta(r.selected_pp) +
          ' and the remaining expenses contributed ' +
          delta(r.remaining_pp) +
          '. This split measures expense shares and cannot establish causation.'
  return {
    ...info,
    text: prefix,
    rows: [row(r, text || 'No supporting fact found for this question.')],
  }
}
