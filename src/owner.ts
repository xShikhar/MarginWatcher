let account: string | null = null
let view: string | undefined
export const setOwner = (name: string | null, login?: string) => {
  account = name
  view = login
}
export const storageKey = (key: string) => (account ? 'mw-user:' + account + ':' + key : key)

export const privateWorkspace = () => !!account
export const liveEventsUrl = () =>
  '/api/v1/live/events' + (view ? '?view=' + encodeURIComponent(view) : '')

// A tab must not read or update a different workspace after the browser's
// cookie changes. The view identifier alone cannot authorize a request.
export async function workspaceFetch(url: string, init?: RequestInit) {
  if (!view) return fetch(url, init)
  const current = view
  const headers = new Headers(init?.headers)
  headers.set('x-mw-view', current)
  const res = await fetch(url, { ...init, headers })
  if (current !== view) throw Error('Workspace changed')
  if (res.status === 401) window.dispatchEvent(new Event('mw-session-ended'))
  return res
}
