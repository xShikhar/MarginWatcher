// Conservative lexical grounding after semantic ranking. Restrict checks to
// the words readers actually see. A match is a candidate, never a speaker claim.
const filler = new Set(
  'a an the of and in for from or to through about at over under by on is are was were would will can could should might how when where who which why what did does do has have had been we you they their its our this that any there please tell me show give find explain say said discuss discussed mention mentioned commentary management company firm call transcript outlook guidance result quarter expectation expect forecast statement plan target change recent latest during next last report impact effect projected it with as new additional future previous expected outlook'.split(
    ' ',
  ),
)
const tokens = (s) =>
  (
    s
      .normalize('NFKC')
      .toLowerCase()
      .match(/\p{L}[\p{L}\p{N}]*|\d+(?:\.\d+)?%?/gu) || []
  ).map((w) => (w.length > 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w))
const groups = [
  ['revenue', 'sales', 'turnover', 'realisations', 'realizations'],
  ['cost', 'expense', 'expenditure', 'spending', 'spend', 'capex', 'price', 'pricing'],
  [
    'growth',
    'grow',
    'grew',
    'growing',
    'increase',
    'increased',
    'improved',
    'higher',
    'stronger',
    'rising',
    'up',
    'expand',
    'expansion',
  ],
  ['demand', 'order', 'offtake', 'volume'],
  ['raw', 'input', 'material', 'commodity'],
  ['inflation', 'inflationary'],
  ['capacity', 'capex', 'expansion'],
  ['operating', 'operational', 'ebit', 'ebitda'],
  ['margin', 'profitability'],
]
const aliases = new Map()
for (const g of groups) for (const w of tokens(g.join(' '))) aliases.set(w, tokens(g.join(' ')))
export function excerpt(body) {
  const words = body.trim().split(/\s+/)
  return words.slice(0, 36).join(' ') + (words.length > 36 ? '…' : '')
}
export function citationCheck(question, company) {
  const issuer = new Set(
    tokens([company?.symbol, company?.company, company?.bse].filter(Boolean).join(' ')),
  )
  const required = [...new Set(tokens(question).filter((w) => !filler.has(w) && !issuer.has(w)))]
  return (body) => {
    if (
      !body ||
      body.includes('?') ||
      /^(?:analyst|moderator|operator|question)\s*[:–-]/i.test(body.trim())
    )
      return false
    const visible = new Set(tokens(excerpt(body)))
    return required.every((w) => (aliases.get(w) || [w]).some((term) => visible.has(term)))
  }
}
