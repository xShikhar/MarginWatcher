// The proxy must preserve Host. Forwarded headers are deliberately not
// trusted for authorisation, origin checks or login throttling.
export function configuredOrigin(value) {
  if (!value) return null
  let url
  try {
    url = new URL(value)
  } catch {}
  if (
    !url ||
    url.protocol !== 'https:' ||
    !/^https:\/\/[^\s\\/?#@]+\/?$/i.test(value) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw Error('MW_PUBLIC_ORIGIN must be one HTTPS origin without credentials, path or query')
  return url
}

export function allowedRequest(req, { origin, required, secure }) {
  const host = req.headers.host
  if (!host || /[\s\\/?#@,]/.test(host)) return false
  let target
  try {
    target = new URL((secure ? 'https://' : 'http://') + host)
  } catch {
    return false
  }
  if (origin && target.origin !== origin.origin) return false
  if (!required && !origin && !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname))
    return false
  const site = req.headers['sec-fetch-site']
  if (site && !['same-origin', 'none'].includes(site)) return false
  const from = req.headers.origin
  return !from || from === target.origin
}

// One pair of small buckets per configured user, independent of query text,
// IP headers, or session tokens. An established SSE stream never consumes a token.
export function requestBudget(clock = Date.now) {
  const users = new Map()
  return (owner, resource) => {
    const ai = resource === '/api/v1/analyst' || resource === '/api/v1/wire/search'
    const key = owner + (ai ? '/ai' : '/api')
    const capacity = ai ? 12 : 120,
      interval = ai ? 3000 : 200
    const now = clock()
    const bucket = users.get(key) ?? { at: now, tokens: capacity }
    bucket.tokens = Math.min(capacity, bucket.tokens + Math.max(0, now - bucket.at) / interval)
    bucket.at = now
    users.set(key, bucket)
    if (bucket.tokens < 1) return false
    bucket.tokens--
    return true
  }
}
