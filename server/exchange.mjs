import { checkFinance } from './quality.mjs'
import { DOMParser } from '@xmldom/xmldom'
import { createHash } from 'node:crypto'
import { connect } from 'node:http2'
import { once } from 'node:events'

export const transcript =
  'https://corporate.apollotyres.com/content/dam/orbit/apollo-corporate/investors/shareholding-information/investors-call-transcript/2026-27/Q2FY2027-Analyst%20Call%20Transcript.pdf'
export const sources = {
  results: 'https://www.bseindia.com/Data/XML/FinancialResultsFeed.aspx',
  notices: 'https://www.bseindia.com/data/xml/announcements.xml',
}
export const scrips = {
  APOLLOTYRE: '500877',
  ASIANPAINT: '500820',
  BERGEPAINT: '509480',
  BRITANNIA: '500825',
  TATACONSUM: '500800',
  INDIGO: '539448',
  INFY: '500209',
  JSWSTEEL: '500228',
  MARUTI: '532500',
  PIDILITIND: '500331',
  RELIANCE: '500325',
  ULTRACEMCO: '532538',
}
export const digest = (data) => createHash('sha256').update(data).digest('hex')
export const randId = (s) => digest(s).slice(0, 24)
const clean = (s) =>
  s
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
function xml(raw, feed = false) {
  raw = raw.trim()
  if (!raw || raw.length > (feed ? 12e6 : 8e6) || /<!DOCTYPE|<!ENTITY/i.test(raw))
    throw Error('Invalid XML document')
  // Apply the larger bound only to RSS. Count tags before constructing the DOM.
  const limit = feed ? 190000 : 55000
  let count = 0
  for (const _ of raw.matchAll(/<[a-z_:]/gi))
    if (++count > limit) throw Error('Unexpected XML size')
  const d = new DOMParser({
    onError: (level) => {
      if (level !== 'warning') throw Error('Malformed XML')
    },
  }).parseFromString(raw, 'application/xml')
  if (!d.documentElement || d.getElementsByTagName('*').length > limit)
    throw Error('Unexpected XML size')
  return d
}
function text(node, tag) {
  return node.getElementsByTagNameNS('*', tag)[0]?.textContent?.trim() || ''
}
function date(raw) {
  const d = raw.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4}) (\d\d:\d\d:\d\d)$/)
  if (!d) return null
  const at = Date.parse(d[1] + ' ' + d[2] + ' ' + d[3] + ' ' + d[4] + ' GMT+0530')
  return Number.isFinite(at) ? new Date(at).toISOString() : null
}
export function documentUrl(s) {
  let u
  try {
    u = new URL(s)
  } catch {
    return null
  }
  if (
    u.origin !== 'https://www.bseindia.com' ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    !/^\/(?:XBRLFILES\/[a-zA-Z0-9_-]+\/[\w.-]+\.(?:html?|xml)|xml-data\/corpfiling\/(?:AttachLive|AttachHis)\/[a-z0-9-]+\.pdf)$/i.test(
      u.pathname,
    )
  )
    return null
  return u.href
}
export function classify(description) {
  const d = description.toLowerCase()
  if (
    /trading[- ]?window|window closure|closure (?:of )?trading|postal ballot|voting results?|scrutini[sz]|insider trading|loss of share certificate|newspaper (?:publication|advertisement)|newspaper clipping|corrigendum to notice/.test(
      d,
    )
  )
    return null
  if (
    !/(?:financial|quarterly|audited|results? of the company|earning[s]?)\s*(?:\w+\s*){0,2}results?\b|results? for the quarter|earnings (?:call|release|update)|investor presentation|earnings (?:conference|presentation)|quarterly performance|transcript of (?:the )?(?:conference|earnings)/.test(
      d,
    )
  )
    return null
  if (
    /will be held|to be held|is scheduled|shall be held|to consider|prior intimation|schedule of|invitation|conference call invite/.test(
      d,
    )
  )
    return 'scheduled'
  if (/transcript|presentation|conference call|earnings call/.test(d)) return 'commentary'
  return 'announcement'
}
export function parseFeed(raw, type) {
  const d = xml(raw, type === 'notices'),
    channel = d.getElementsByTagName('channel')[0]
  if (
    !channel ||
    !text(channel, 'title')
      .toUpperCase()
      .includes(type === 'results' ? 'FINANCIAL RESULT' : 'ANNOUNCEMENT')
  )
    throw Error('Unrecognized BSE response')
  const items = Array.from(channel.getElementsByTagName('item')),
    seen = new Map()
  const bulletins = []
  let invalid = 0,
    outside = 0
  for (const n of items) {
    const title = clean(text(n, 'title')),
      desc = clean(text(n, 'description')).slice(0, 1800)
    const code = text(n, 'scripcode') || title.match(/\((\d{6})\)\s*$/)?.[1]
    if (type === 'notices' && /^\d{7,}$/.test(code)) {
      outside++
      continue
    }
    const link = documentUrl(text(n, 'link')),
      kind = type === 'results' ? 'result' : classify(desc)
    if (!link || !/^\d{6}$/.test(code)) {
      invalid++
      continue
    }
    const name = title
      .replace(/\s*\(\d{6}\)\s*$/, '')
      .replace(/-?\$$/, '')
      .trim()
      .slice(0, 160)
    const xmlURL =
      kind === 'result' && /\.html?$|\.xml$/i.test(link) ? link.replace(/\.html?$/i, '.xml') : null
    const id = randId(code + '|' + (xmlURL || link))
    const item = {
      id,
      kind,
      code,
      name,
      link,
      xmlURL,
      description: desc,
      published: date(text(n, 'pubDate')),
      basisHint: desc.match(/Standalone|Consolidated/i)?.[0]?.toLowerCase() || '',
    }
    // Only one download for a filing with both a quarterly and cumulative feed item.
    if (type === 'notices') bulletins.push(item)
    if (!kind) continue
    if (!seen.has(id)) seen.set(id, item)
  }
  if (invalid && invalid === items.length) throw Error('No recognized result document links')
  return { entries: [...seen.values()], bulletins, rawCount: items.length, invalid, outside }
}
const tags = {
  sales: ['RevenueFromOperations'],
  expenses: ['Expenses', 'TotalExpenses'],
  finance: ['FinanceCosts', 'FinanceCost'],
  materials: ['CostOfMaterialsConsumed'],
  staff: ['EmployeeBenefitExpense', 'EmployeeBenefitsExpense'],
  purchases: ['PurchasesOfStockInTrade', 'PurchaseOfStockInTrade'],
  other: ['OtherExpenses'],
  inventory: ['ChangesInInventoriesOfFinishedGoodsWorkInProgressAndStockInTrade'],
  depreciation: [
    'DepreciationDepletionAndAmortisationExpense',
    'DepreciationAndAmortisationExpense',
  ],
  fuel: ['AircraftFuelExpenses', 'AircraftFuelExpense', 'AircraftFuel'],
  power: ['PowerAndFuel', 'PowerAndFuelExpense', 'PowerAndFuelExpenses'],
  income: ['Income', 'TotalIncome'],
  otherIncome: ['OtherIncome'],
  before: ['ProfitBeforeExceptionalItemsAndTax', 'ProfitLossBeforeExceptionalItemsAndTax'],
  exceptional: ['ExceptionalItemsBeforeTax'],
  pat: ['ProfitLossForPeriod'],
  pbt: ['ProfitBeforeTax', 'ProfitLossBeforeTax'],
}
export const lines = {
  materials: 'Materials',
  staff: 'Employee benefits',
  purchases: 'Trade purchases',
  other: 'Other expenses',
  fuel: 'Aircraft fuel',
  power: 'Power and fuel',
  depreciation: 'Depreciation',
}
export function parseResult(raw, item) {
  const root = xml(raw).documentElement
  if (root.localName !== 'xbrl') throw Error('Expected XBRL instance')
  const nodes = Array.from(root.childNodes).filter((n) => n.nodeType === 1)
  const moneyUnits = new Set(
    nodes
      .filter(
        (n) =>
          n.localName === 'unit' &&
          !text(n, 'unitDenominator') &&
          /(^|:)INR$/.test(text(n, 'measure')),
      )
      .map((n) => n.getAttribute('id')),
  )
  const contexts = new Map(),
    periodEnds = new Map()
  for (const n of nodes.filter((n) => n.localName === 'context')) {
    if (
      ['explicitMember', 'typedMember', 'segment', 'scenario'].some(
        (t) => n.getElementsByTagNameNS('*', t).length,
      )
    )
      continue
    const start = text(n, 'startDate'),
      end = text(n, 'endDate')
    if (
      ![start, end].every(
        (s) =>
          /^\d{4}-\d\d-\d\d$/.test(s) &&
          Number.isFinite(Date.parse(s)) &&
          new Date(s).toISOString().slice(0, 10) === s,
      )
    )
      continue
    periodEnds.set(n.getAttribute('id'), end)
    const duration = (Date.parse(end) - Date.parse(start)) / 86400000 + 1
    if (duration >= 85 && duration <= 99)
      contexts.set(n.getAttribute('id'), { start, end, rows: [] })
  }
  // In the legacy NSE web template the primary OneD reference can have no
  // context element. Only accept explicit, unique, matching statement facts.
  const fallback =
    item.nseIdentity &&
    !nodes.some((n) => n.localName === 'context' && n.getAttribute('id') === 'OneD')
  if (fallback) {
    const one = nodes.filter((n) => n.getAttribute('contextRef') === 'OneD')
    const field = (key) => {
      const a = one.filter((n) => n.localName === key)
      return a.length === 1 ? a[0].textContent.trim() : null
    }
    const start = field('DateOfStartOfReportingPeriod'),
      end = field('DateOfEndOfReportingPeriod')
    if (
      end === item.nseIdentity.end &&
      /^\d{4}-\d{2}-\d{2}$/.test(end) &&
      start === end.slice(0, 5) + String(Number(end.slice(5, 7)) - 2).padStart(2, '0') + '-01' &&
      ['03-31', '06-30', '09-30', '12-31'].includes(end.slice(5)) &&
      field('Symbol')?.toUpperCase() === item.nseIdentity.symbol &&
      field('DescriptionOfPresentationCurrency') === 'INR' &&
      field('NatureOfReportStandaloneConsolidated')?.toLowerCase() === 'consolidated'
    ) {
      contexts.set('OneD', { start, end, rows: [] })
      periodEnds.set('OneD', end)
    }
  }
  const global = new Map()
  let latestPeriod = ''
  for (const n of nodes) {
    const ref = n.getAttribute('contextRef')
    if (!ref || n.getAttributeNS('http://www.w3.org/2001/XMLSchema-instance', 'nil') === 'true')
      continue
    const value = n.textContent.trim()
    if (!value) continue
    if (n.localName === 'RevenueFromOperations' && periodEnds.get(ref) > latestPeriod)
      latestPeriod = periodEnds.get(ref)
    if (
      [
        'NameOfTheCompany',
        'Symbol',
        'ScripCode',
        'ISIN',
        'DateOfBoardMeetingWhenFinancialResultsWereApproved',
        'DescriptionOfPresentationCurrency',
      ].includes(n.localName)
    )
      global.set(n.localName, value)
    contexts.get(ref)?.rows.push(n)
  }
  const code =
    global.get('ScripCode') ||
    (item.nseIdentity && global.get('Symbol')?.toUpperCase() === item.nseIdentity.symbol
      ? item.nseIdentity.code
      : null)
  if (code !== item.code) throw Error('Issuer code does not match the BSE item')
  if (
    global.get('DescriptionOfPresentationCurrency') &&
    global.get('DescriptionOfPresentationCurrency') !== 'INR'
  )
    throw Error('Currency is not INR')
  const reports = [],
    errors = []
  for (const [context, { start, end, rows }] of contexts) {
    const val = (k) => rows.find((x) => x.localName === k)?.textContent.trim()
    const basis = val('NatureOfReportStandaloneConsolidated')?.toLowerCase()
    // Some legacy annual/YTD contexts reuse the quarter's dates. Require agreement
    // with the dates inside the statement before considering either context.
    if (
      (val('DateOfStartOfReportingPeriod') && val('DateOfStartOfReportingPeriod') !== start) ||
      (val('DateOfEndOfReportingPeriod') && val('DateOfEndOfReportingPeriod') !== end)
    )
      continue
    if (end !== latestPeriod || !rows.some((n) => n.localName === 'RevenueFromOperations')) continue
    try {
      if (
        !['standalone', 'consolidated'].includes(basis) ||
        (item.basisHint && basis !== item.basisHint)
      )
        throw Error('Reporting basis is missing or inconsistent')
      if (val('DateOfEndOfReportingPeriod') && val('DateOfEndOfReportingPeriod') !== end)
        throw Error('Period does not match its context')
      const facts = {},
        evidence = {}
      for (const [k, aliases] of Object.entries(tags)) {
        for (const n of rows.filter((n) => aliases.includes(n.localName))) {
          const value = n.textContent.trim()
          if (
            !moneyUnits.has(n.getAttribute('unitRef')) ||
            !/^[-+]?\d+(\.\d+)?$/.test(value) ||
            n.hasAttribute('scale')
          )
            throw Error('Invalid INR units or value for ' + k)
          const amount = Number(value) / 1e7
          if (
            !Number.isFinite(amount) ||
            Math.abs(amount) > 1e12 ||
            (k in facts && facts[k] !== amount)
          )
            throw Error('Conflicting or out-of-range ' + k)
          facts[k] = amount
          evidence[k] = n.localName
        }
      }
      const { sales, expenses, finance, income, otherIncome, before } = facts
      if (!(
        sales > 0 &&
        checkFinance(facts) &&
        expenses >= finance &&
        income != null &&
        otherIncome != null &&
        before != null
      ))
        throw Error('Incomplete quarterly operating statement')
      if (finance < 0) evidence.signedFinance = 'Reconciled to seven reported expense lines'
      const tolerance = Math.max(0.001, sales * 0.0001)
      if (
        Math.abs(income - sales - otherIncome) > tolerance ||
        Math.abs(income - expenses - before) > tolerance
      )
        throw Error('Income or expense reconciliation failed')
      const profit = sales - expenses + finance
      const available = Object.keys(lines)
        .filter((k) => facts[k] > 0 && facts[k] <= expenses - finance + 0.00001)
        .sort((a, b) => facts[b] - facts[a])
      if (!available.length) throw Error('No comparable operating cost')
      reports.push({
        basis,
        context,
        ...(fallback && context === 'OneD' ? { periodSource: 'Explicit NSE statement dates' } : {}),
        start,
        end,
        code,
        issuer: global.get('NameOfTheCompany') || item.name,
        isin: global.get('ISIN') || '',
        ticker: global.get('Symbol') || '',
        approved: global.get('DateOfBoardMeetingWhenFinancialResultsWereApproved') || null,
        audit: val('WhetherResultsAreAuditedOrUnaudited') || '',
        facts,
        evidence,
        profit,
        margin: (100 * profit) / sales,
        available,
      })
    } catch (e) {
      errors.push(e.message)
    }
  }
  if (!reports.length)
    throw Error(
      errors[0] || 'No supported three-month income statement. Cumulative figures excluded.',
    )
  const expected = item.description?.match(/PERIOD END DATE\s*:\s*(\d\d)-(\d\d)-(\d{4})/i)
  if (expected && [expected[3], expected[2], expected[1]].join('-') !== latestPeriod)
    throw Error('Reporting period does not match the BSE item')
  reports.sort((a, b) => b.end.localeCompare(a.end))
  if (reports[1]?.end === reports[0].end) throw Error('Multiple quarterly contexts require review')
  return reports[0]
}
// Some BSE replies have HTTP/1.1 header whitespace that strict clients reject.
// Negotiate HTTP/2 with the same origin and keep the normal TLS verification.
const agentName = 'MarginWatch/3.0 (personal financial results RSS reader)'
async function exchangeRequest(url, etag, max, signal) {
  const u = new URL(url)
  const client = connect(u.origin)
  let req
  const abort = () => client.destroy(signal.reason)
  client.on('error', (e) => req?.destroy(e))
  signal.addEventListener('abort', abort, { once: true })
  try {
    await once(client, 'connect', { signal })
    if (client.alpnProtocol !== 'h2') return null
    req = client.request({
      ':path': u.pathname,
      'user-agent': agentName,
      ...(etag ? { 'if-none-match': etag } : {}),
    })
    const headers = once(req, 'response', { signal })
    req.end()
    const [h] = await headers
    const status = h[':status']
    if (status === 304) return { unchanged: true }
    if (status !== 200) throw Error('BSE HTTP ' + status)
    if (Number(h['content-length']) > max) throw Error('File exceeds download limit')
    const bytes = await collectBytes(req, max)
    if (!req.endAfterHeaders && !req.readableEnded) throw Error('Incomplete source response')
    return { bytes, etag: h.etag || null }
  } finally {
    signal.removeEventListener('abort', abort)
    req?.close()
    client.destroy()
  }
}
export async function download(
  url,
  {
    etag,
    max = url === sources.notices ? 12e6 : 6e6,
    timeout = 18000,
    compressed = url === sources.notices,
  } = {},
) {
  if (
    url !== transcript &&
    !Object.values(sources).includes(url) &&
    !documentUrl(url) &&
    !/^https:\/\/www\.bseindia\.com\/download\/BhavCopy\/Equity\/BhavCopy_BSE_CM_0_0_0_\d{8}_F_0000\.CSV$/.test(
      url,
    )
  )
    throw Error('Unrecognized source')
  const signal = AbortSignal.timeout(timeout)
  if (url !== transcript && !compressed) {
    try {
      const reply = await exchangeRequest(url, etag, max, signal)
      if (reply) return reply
    } catch (e) {
      if (
        ![
          'ERR_HTTP2_ERROR',
          'ERR_HTTP2_STREAM_CANCEL',
          'ERR_HTTP2_STREAM_ERROR',
          'ECONNRESET',
        ].includes(e.code) ||
        signal.aborted
      )
        throw e
    }
  }
  const res = await fetch(url, {
    signal,
    redirect: 'error',
    headers: {
      'User-Agent': agentName,
      ...(etag ? { 'If-None-Match': etag } : {}),
    },
  })
  if (res.status === 304) return { unchanged: true }
  if (!res.ok) {
    await res.body?.cancel()
    throw Error('BSE HTTP ' + res.status)
  }
  if (Number(res.headers.get('content-length')) > max) {
    await res.body.cancel()
    throw Error('File exceeds download limit')
  }
  return { bytes: await collectBytes(res.body, max), etag: res.headers.get('etag') }
}
async function collectBytes(stream, max) {
  const chunks = []
  let size = 0
  for await (const block of stream) {
    size += block.length
    if (size > max) throw Error('File exceeds download limit')
    chunks.push(block)
  }
  return Buffer.concat(chunks)
}
